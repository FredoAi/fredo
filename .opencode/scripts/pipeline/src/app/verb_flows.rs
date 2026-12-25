//! The `app::` flows for the ten small verbs ST-2 extracts out of the dispatcher
//! (AC2: no guard, phase decision, evidence check or GitHub call is ever an arm body).
//!
//! Each function is the arm body MOVED VERBATIM; the only edits are
//! `phase_of(a)?` -> `current_phase(req_issue(a)?)?` (the dispatcher's closure is not
//! reachable from a module) and turning the arm's trailing `()` into `Ok(())`. The
//! actor gate is NOT here — it lives in `app::actor_gate` and the thin command module
//! applies it exactly as the inline block did.

use crate::prelude::*;


/// `tests-commit` — moved VERBATIM out of the dispatcher (ST-6 / AC2).
pub(crate) fn tests_commit_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let feature = a.feature.as_deref()
        .map(str::trim)
        .filter(|f| !f.is_empty() && f.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_'))
        .ok_or_else(|| anyhow::anyhow!("tests-commit: --feature <name> required (lowercase-kebab, ascii) — resolves .opencode/tests/<feature>/"))?;
    let dir = project_root()?.join(".opencode").join("tests").join(feature);
    if !dir.is_dir() {
        anyhow::bail!("tests-commit: no test suite at {} (create .opencode/tests/<feature>/ first)", dir.display());
    }
    let phase = current_phase(issue)?;
    let report = persist_tests(feature)?;
    // Zero writes AND zero already-current paths: the directory is empty, or every
    // path in it is excluded by the repository's ignore rules. Either way nothing
    // was delivered — keep the loud bail.
    if report.written == 0 && report.unchanged == 0 {
        anyhow::bail!("tests-commit: {} is empty — the whole feature directory (markdown, `scripts/**`, `fixtures/**`) is persisted, so seed at least one file. (If it is NOT empty, every path in it is excluded by the repository's ignore rules — the action's `IGNORED` line names them, and an ignored file is deliberately not persisted.)", dir.display());
    }
    let summary = if report.written > 0 {
        format!("feature '{}' ({} file(s)) -> main", feature, report.written)
    } else {
        // written == 0 && unchanged > 0: every included path already equals `main`,
        // so ZERO commits were added — report the suite already current.
        format!("feature '{}' ({} path(s) already current) -> main", feature, report.unchanged)
    };
    append_event(issue, "tests-commit", &a.actor, phase.as_str(), "success", &summary)?;
    Ok(())
}


/// `set-permission` — moved VERBATIM out of the dispatcher (ST-6 / AC2). The G2 gate
/// (print only, no event) is applied by the command module.
pub(crate) fn set_permission_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let role = a.role.as_deref().ok_or_else(|| anyhow::anyhow!("set-permission requires --role <agent>"))?;
    let tool = a.tool.as_deref().ok_or_else(|| anyhow::anyhow!("set-permission requires --tool <action>"))?;
    // `--pattern` is the V2 rule resource. With it, the exact
    // `(action, resource)` rule is set/removed; without it, a set uses
    // resource `*` and a remove drops every rule for that action.
    let pattern = a.pattern.as_deref();
    let decision = a.decision.as_deref().ok_or_else(|| anyhow::anyhow!("set-permission requires --decision allow|ask|deny|remove"))?;
    let path = match a.config_file.as_deref() {
        Some(p) => PathBuf::from(p),
        None => project_root()?.join("opencode.json"),
    };
    let summary = set_agent_permission(&path, role, tool, pattern, decision)?;
    println!("{}", summary);
    if let Some(issue) = a.issue {
        append_event(issue, "set-permission", &a.actor, "unknown", "success", &summary)?;
    }
    Ok(())
}


/// `link-revision` — backfill a revision link the PO missed at intake.
pub(crate) fn link_revision(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let rev = a.revises.ok_or_else(|| anyhow::anyhow!("link-revision requires --revises <N>"))?;
    if !issue_exists(rev) {
        anyhow::bail!("link-revision --revises {}: target issue does not exist or is unreadable", rev);
    }
    let rev_str = rev.to_string();
    let already = read_issue_events(issue).iter().any(|e| {
        e.event_name == "feature.revised"
            && e.attributes.get("revises").map(|v| v == &rev_str).unwrap_or(false)
    });
    if already {
        println!("ALREADY LINKED: #{} already revises #{}", issue, rev);
        return Ok(());
    }
    let phase = current_phase(issue)?.as_str().to_string();
    let intent = a.intent.as_deref().unwrap_or("unspecified");
    append_event_attrs(issue, "feature.revised", &a.actor, &phase, "success", &format!("revises #{} (backfilled)", rev), &[("revises", rev_str.as_str()), ("intent", intent), ("backfilled", "true")])?;
    println!("LINKED: #{} revises #{}", issue, rev);
    Ok(())
}


/// `post-comments` — UNGATED (G4): the drift is preserved, not fixed.
pub(crate) fn run_post_comments(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?.as_str().to_string();
    recover_missing_triage_plan(issue, &a.actor, &phase);
    post_pending_comments(issue, &a.actor, &phase, None, None)?;
    Ok(())
}


/// `block` — label the issue + post the `## Status` blocked comment.
pub(crate) fn block_issue(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
    let reason = a.reason.as_deref().ok_or_else(|| anyhow::anyhow!("block requires --reason"))?;
    let blocked_label = load_config()?.blocked.label.clone();
    run_gh(&["issue", "edit", &issue.to_string(), "--add-label", &blocked_label])?;
    let tmp = project_root()?.join(".opencode").join("tmp").join(format!("block-{}.md", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(tmp.parent().unwrap())?;
    std::fs::write(&tmp, ensure_author_footer(&format!("## Status\n\nBlocked: {}", reason), &a.actor))?;
    run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
    clear_comment_cache(issue);
    let _ = std::fs::remove_file(&tmp);
    println!("BLOCKED: #{} ({})", issue, reason);
    append_event_attrs(issue, "block", &a.actor, phase.as_str(), "success", &format!("blocked: {}", reason), &[("reason", reason)])?;
    Ok(())
}


/// `unblock` — remove the blocked label; no comment (the block comment already
/// recorded the reason).
pub(crate) fn unblock_issue(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
    let blocked_label = load_config()?.blocked.label.clone();
    run_gh(&["issue", "edit", &issue.to_string(), "--remove-label", &blocked_label])?;
    println!("UNBLOCKED: #{}", issue);
    append_event(issue, "unblock", &a.actor, phase.as_str(), "success", "unblocked")?;
    Ok(())
}


/// `update-plan` — replace one `##` section of the `## Triage Plan` timeline draft.
pub(crate) fn update_plan(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
    let section_key = a.section.as_deref().ok_or_else(|| anyhow::anyhow!("update-plan requires --section <key>"))?;
    const PLAN_SECTIONS: &[&str] = &[
        "software-architect", "ui-ux", "qa", "summary", "staffing", "deployment", "risks",
    ];
    if !PLAN_SECTIONS.contains(&section_key) {
        anyhow::bail!("invalid --section: {} (expected one of {})", section_key, PLAN_SECTIONS.join(", "));
    }
    let draft = a.body_file.as_deref().ok_or_else(|| anyhow::anyhow!("update-plan requires --body-file <draft>"))?;
    let raw_text = std::fs::read_to_string(draft)
        .map_err(|e| anyhow::anyhow!("cannot read draft {}: {}", draft, e))?;
    // Strip a UTF-8 BOM so `- [ ]` checkboxes keep their line-anchored shape.
    let new_text = raw_text.strip_prefix('\u{feff}').unwrap_or(&raw_text).trim();
    let draft_path = project_root()?
        .join(".opencode").join("tmp").join(issue.to_string()).join("triage-plan.md");
    let body = std::fs::read_to_string(&draft_path)
        .map_err(|_| anyhow::anyhow!("triage-plan draft missing at {} — run the triage → implementation transition first", draft_path.display()))?;
    // Strip a UTF-8 BOM so heading matching isn't broken on the first line.
    let body = body.strip_prefix('\u{feff}').unwrap_or(&body);
    let new_body = replace_section(body, section_key, new_text)?;
    std::fs::write(&draft_path, &new_body)?;
    println!("PLAN UPDATED: {} section '{}' replaced", draft_path.display(), section_key);
    append_event(issue, "update-plan", &a.actor, phase.as_str(), "success", &format!("replaced section '{}' of triage-plan draft", section_key))?;
    Ok(())
}


/// `human.review` — record the operator's accept/reject at the done window. Records
/// NO `blocked` event on refusal (G2).
pub(crate) fn human_review(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let decision = a.decision.as_deref().unwrap_or("").trim().to_ascii_lowercase();
    if !matches!(decision.as_str(), "accept" | "reject") {
        anyhow::bail!("human.review requires --decision accept|reject");
    }
    let phase = current_phase(issue)?.as_str().to_string();
    let note = a.note.as_deref().unwrap_or("").trim().to_string();
    let reviewer = a.reviewer.as_deref().unwrap_or("").trim().to_string();
    let outcome = if decision == "accept" { "success" } else { "failed" };
    append_event_attrs(issue, "human.review", &a.actor, &phase, outcome,
        &format!("human review: {} at the done window", decision),
        &[("decision", decision.as_str()), ("note", note.as_str()), ("reviewer", reviewer.as_str())])?;
    println!(
        "HUMAN REVIEW RECORDED: {} on #{} (reviewer: {})",
        decision, issue, if reviewer.is_empty() { "unspecified" } else { reviewer.as_str() }
    );
    Ok(())
}


/// `interaction-limit` — set the repo interaction limit to `collaborators_only`.
pub(crate) fn interaction_limit(a: &ActionArgs) -> anyhow::Result<()> {
    let repo = gh_repo()?;
    set_repo_interaction_limit(&repo)?;
    println!("INTERACTION LIMIT SET: collaborators_only (six_months) on {}", repo);
    append_event(req_issue(a).unwrap_or(0), "interaction-limit", &a.actor, "unknown", "success",
        &format!("repo interaction limit set to collaborators_only (six_months) on {}", repo))?;
    Ok(())
}


/// `hardening-lock-open-issues` — lock every OPEN pipeline issue (an issue whose
/// RECORDED phase is present in `.opencode/state/issues/<N>.jsonl`; never a label match).
pub(crate) fn hardening_lock_open_issues(a: &ActionArgs) -> anyhow::Result<()> {
    let repo = gh_repo()?;
    let json = run_gh(&["issue", "list", "--state", "open", "--json", "number,labels,title"])?;
    let parsed: serde_json::Value = serde_json::from_str(&json)?;
    let mut locked = 0u32;
    let mut skipped = 0u32;
    let mut failed = 0u32;
    if let Some(arr) = parsed.as_array() {
        for item in arr {
            let number = item.get("number").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            if number == 0 { skipped += 1; continue; }
            let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("");
            // The validation harness creates scratch issues titled `temp: <test>`,
            // which must stay commentable (they need comment + close during a run).
            if title.trim_start().to_ascii_lowercase().starts_with("temp:") { skipped += 1; continue; }
            // A "pipeline issue" is one that HAS A RECORDED PHASE (#3590 R-5.3): the
            // enumeration predicate is a `.opencode/state/issues/<N>.jsonl` phase anchor,
            // never a phase label (the retired labels are no longer consulted).
            let is_pipeline = recorded_phase(number).is_some();
            if !is_pipeline { skipped += 1; continue; }
            match lock_issue(&repo, number) {
                Ok(()) => {
                    locked += 1;
                    println!("LOCKED: #{} ({})", number, title);
                }
                Err(e) => {
                    failed += 1;
                    println!("LOCK FAILED: #{} ({}) — {}", number, title, e);
                }
            }
        }
    }
    println!("HARDENING: locked {} open pipeline issue(s); skipped {} non-pipeline/temp issue(s); failed {}", locked, skipped, failed);
    append_event(req_issue(a).unwrap_or(0), "hardening.lock-open-issues", &a.actor, "unknown", "success",
        &format!("locked {} open pipeline issue(s); skipped {} non-pipeline/temp; failed {}", locked, skipped, failed))?;
    Ok(())
}


/// `close-dependabot-prs` — close every OPEN Dependabot-authored pull request.
pub(crate) fn close_dependabot_prs(a: &ActionArgs) -> anyhow::Result<()> {
    let repo = gh_repo()?;
    let json = gh_api_raw(&[format!("repos/{}/pulls?state=open&per_page=100", repo)])?;
    let parsed: serde_json::Value = serde_json::from_str(&json)?;
    let mut closed = 0u32;
    let mut skipped = 0u32;
    let mut failed = 0u32;
    if let Some(arr) = parsed.as_array() {
        for item in arr {
            let number = item.get("number").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            if number == 0 { skipped += 1; continue; }
            let author = item.get("user").and_then(|u| u.get("login")).and_then(|v| v.as_str()).unwrap_or("");
            let is_dependabot = author == "dependabot[bot]" || author == "app/dependabot";
            if !is_dependabot { skipped += 1; continue; }
            match close_pr(&repo, number) {
                Ok(()) => {
                    closed += 1;
                    println!("CLOSED: #{} (app/dependabot)", number);
                }
                Err(e) => {
                    let es = e.to_string();
                    if es.contains("404") {
                        anyhow::bail!("close-dependabot-prs: contract defect (G-097) — 404 wrong method/route on #{}: {}", number, es);
                    }
                    if es.contains("422") {
                        anyhow::bail!("close-dependabot-prs: contract defect (G-097) — 422 bad enum on #{}: {}", number, es);
                    }
                    failed += 1;
                    println!("CLOSE FAILED: #{} — {}", number, e);
                }
            }
        }
    }
    println!("DEPENDABOT PRS: closed {} open dependabot PR(s); skipped {} non-dependabot/unknown PR(s); failed {}", closed, skipped, failed);
    append_event(req_issue(a).unwrap_or(0), "close-dependabot-prs", &a.actor, "unknown", "success",
        &format!("closed {}, skipped {}, failed {}", closed, skipped, failed))?;
    Ok(())
}


/// `remove-worktree` — remove a worktree after the developer pushed.
pub(crate) fn run_remove_worktree(a: &ActionArgs) -> anyhow::Result<()> {
    guard_worktree_simulation("remove-worktree")?;
    let issue = req_issue(a)?;
    let path_arg = match a.worktree_path.as_deref() {
        Some(p) => p.to_string(),
        None => format!(".worktrees/{}", issue),
    };
    // Symmetric with create-worktree: anchor a relative path at the repo root so
    // the same argument always names the same tree (#3197).
    let path = resolve_worktree_path(&path_arg)?;
    match remove_worktree_robust(&path) {
        Ok(()) => {
            println!("WORKTREE REMOVED: {}", path);
            append_event(issue, "remove-worktree", &a.actor, current_phase(issue)?.as_str(), "success", &format!("removed worktree {}", path))?;
        }
        Err(e) => {
            append_event(issue, "remove-worktree", &a.actor, current_phase(issue)?.as_str(), "failed", &format!("remove-worktree failed: {}", e))?;
            anyhow::bail!("remove-worktree failed: {}", e);
        }
    }
    Ok(())
}

//! `run_action` — the verb dispatcher, moved VERBATIM.
//!
//! SPEC-2b (#3203) dissolves this function. Until then every verb whose handler is
//! already a standalone function is a one-line call, and every other verb's arm
//! stays INLINE in this body — extracting an inline arm now would BE the
//! dissolution this spec forbids.
//!
//! VERB CENSUS — every shipped `--action`, and where its handler is defined:
//!
//!   context                       commands/context.rs        (print_context)
//!   create-issue                  INLINE (this file)          [app/issues.rs, adapters/gh_cli.rs]
//!   edit-issue                    INLINE (this file)          [app/issues.rs, app/comments.rs]
//!   link-revision                 INLINE (this file)          [app/issues.rs, app/metrics.rs]
//!   comment                       INLINE (this file)          [app/comments.rs]
//!   post-comments                 INLINE (this file)          [app/comments.rs]
//!   reconcile-verdict             INLINE (this file)          [app/comments.rs, domain/round.rs]
//!   record-improvement            INLINE (this file)          [app/comments.rs, app/improvement.rs]
//!   transition                    INLINE (this file)          [app/transitions.rs, domain/guards.rs]
//!   block                         INLINE (this file)          [app/metrics.rs]
//!   unblock                       INLINE (this file)          [app/metrics.rs]
//!   close-issue                   INLINE (this file)          [app/comments.rs, app/branches.rs]
//!   create-worktree               INLINE (this file)          [app/worktree.rs, adapters/fs_workspace.rs]
//!   remove-worktree               INLINE (this file)          [app/worktree.rs, adapters/fs_workspace.rs]
//!   update-plan                   INLINE (this file)          [domain/doc.rs]
//!   triage-init                   commands/triage_init.rs     (ensure_triage_a2a)
//!   tests-commit                  commands/tests_commit.rs    (persist_tests)
//!   prune                         INLINE (this file)          [app/branches.rs, app/worktree.rs]
//!   metrics                       commands/metrics.rs         (metrics_per_issue / metrics_aggregate)
//!   audit                         app/audit.rs                (audit_evidence)
//!   audit-record                  INLINE (this file)          [app/comments.rs, app/transitions.rs]
//!   upload-evidence               INLINE (this file)          [adapters/gh_cli.rs]
//!   health                        commands/health.rs          (health_report)
//!   trunk-bypass                  commands/trunk_bypass.rs    (trunk_bypass_text)
//!   improvement                   commands/improvement.rs     (improvement_report)
//!   verify                        commands/verify.rs          (verify_integrity)
//!   hardening-lock-open-issues    INLINE (this file)          [adapters/gh_cli.rs]
//!   interaction-limit             INLINE (this file)          [adapters/gh_cli.rs]
//!   close-dependabot-prs          INLINE (this file)          [adapters/gh_cli.rs]
//!   set-permission                commands/set_permission.rs  (set_agent_permission)
//!   human.review                  INLINE (this file)          [app/metrics.rs, app/comments.rs]
//!   dispatch                      commands/dispatch.rs        (record_dispatch)
//!   dispatch-superseded           commands/dispatch.rs        (record_dispatch_superseded)
//!   maint-pr-waive                commands/maint_pr.rs        (waive_maint_pr)
//!   maint-pr                      commands/maint_pr.rs        (post_audit_maint_pr)
//!   land-machine-pr               commands/land_machine_pr.rs (land_machine_pr)
//!   sync-spec-branch              commands/sync_spec_branch.rs (sync_spec_branch)
//!   align-root                    commands/align_root.rs      (align_root)
//!   help                          commands/help.rs            (print_action_help)
//!
//! The actor gate each verb enforces is `ACTION_SPECS` in `commands/help.rs` — the
//! same table `--action help` enumerates, so enforcement and enumeration cannot
//! drift.

use crate::prelude::*;


pub(crate) fn run_action(a: &ActionArgs) -> anyhow::Result<()> {
    // phase is computed lazily per-arm (only per-issue actions need it).
    let phase_of = |a: &ActionArgs| -> anyhow::Result<Phase> { current_phase(req_issue(a)?) };
    match a.action.as_str() {
        "create-issue" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let title = a.title.as_deref().ok_or_else(|| anyhow::anyhow!("create-issue requires --title"))?;
            let issue_type = a.issue_type.as_deref().ok_or_else(|| anyhow::anyhow!("create-issue requires --issue-type"))?;
            let label = load_config()?
                .issue_types
                .get(issue_type)
                .map(|t| t.label.clone())
                .ok_or_else(|| anyhow::anyhow!("invalid --issue-type: {}", issue_type))?;
            // Body source: an explicit --body-file, or (impl-plan only) the machine-
            // seeded triage template when none is given. The template carries an
            // `<issue>` placeholder that is patched with the real number post-create.
            let seeded = if a.body_file.is_none() && issue_type == "impl-plan" {
                Some(seed_triage_plan_body(title)?)
            } else {
                None
            };
            let body_path: String = match a.body_file.as_deref() {
                Some(f) => f.to_string(),
                None => match &seeded {
                    Some(body) => {
                        let tmp = project_root()?.join(".opencode").join("tmp").join(format!("impl-plan-seed-{}.md", uuid::Uuid::new_v4()));
                        std::fs::create_dir_all(tmp.parent().unwrap())?;
                        std::fs::write(&tmp, body)?;
                        tmp.to_str().unwrap().to_string()
                    }
                    None => anyhow::bail!("create-issue requires --body-file (impl-plan accepts the machine-seeded triage template)"),
                },
            };
            // Fold-in of po-intake: for backlog intakes, validate required sections.
            if issue_type == "backlog" {
                let body = std::fs::read_to_string(&body_path)
                    .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_path, e))?;
                let missing = intake_missing_sections(&body);
                if !missing.is_empty() {
                    anyhow::bail!("INTAKE INVALID: missing section(s): {}", missing.join(", "));
                }
            }
            // Revision linkage: validate the target BEFORE creating so a bad link
            // cannot mint a new issue. The link is stored FORWARD on the new issue;
            // the revised issue is never reopened or kept open.
            if let Some(rev) = a.revises {
                if !issue_exists(rev) {
                    anyhow::bail!("create-issue --revises {}: target issue does not exist or is unreadable", rev);
                }
            }
            let out = run_gh(&[
                "issue", "create", "--title", title, "--body-file", &body_path, "--label", &label,
            ])?;
            println!("CREATED: {}", out);
            // Log the metric event under the real new issue number (from the created
            // issue URL's trailing id), not phantom issue 0.
            let new_issue = out
                .trim()
                .rsplit('/')
                .next()
                .and_then(|seg| seg.parse::<u32>().ok());
            match new_issue {
                Some(n) => {
                    // ST-2 lock-on-create (AC4 / REQ-04): a newly created pipeline issue is
                    // comment-safe at birth without a manual follow-up. NON-GOALS:
                    //   - do NOT lock `temp:` harness issues (they need comment + close
                    //     during a test run — the validation harness creates them) —
                    //   - the lock is best-effort (a failure is surfaced, never fatal to
                    //     creation; the one-shot `hardening-lock-open-issues` action is the
                    //     reconciling path).
                    // Reuses the issue number already parsed from the create URL.
                    if !title.trim_start().to_ascii_lowercase().starts_with("temp:") {
                        match lock_issue(&gh_repo()?, n) {
                            Ok(()) => println!("LOCKED ON CREATE: #{}", n),
                            Err(e) => {
                                let _ = append_event_attrs(n, "guard.fired", &a.actor, "unknown", "blocked",
                                    &format!("lock-on-create failed for #{}: {}", n, e),
                                    &[("guardId", "lock_on_create"), ("guardKey", "lock_on_create_failed"), ("failureClass", "issue_born_unlocked"), ("site", "create-issue")]);
                                println!("WARNING: lock-on-create failed for #{}: {}", n, e);
                            }
                        }
                    }
                    // Record the start phase from the issue type's label so
                    // sub-issues (implementation) and tester issues (testing) get
                    // correct phase anchors instead of a blanket "backlog".
                    let start_phase = load_config()?.label_to_phase.get(&label).cloned().unwrap_or_else(|| "backlog".into());
                    // Coverage: EVERY create records the linkage decision (`--revises N`
                    // or `none`), so "what share of specs declared a revision or new"
                    // is measurable instead of silently missing.
                    let revises_attr = a.revises.map(|r| r.to_string()).unwrap_or_else(|| "none".into());
                    append_event_attrs(n, "create-issue", &a.actor, &start_phase, "success", &format!("created {} {}", issue_type, out), &[("revises", revises_attr.as_str())])?;
                    append_event(n, "phase.started", &a.actor, &start_phase, "success", &format!("started {}", start_phase))?;
                    if let Some(rev) = a.revises {
                        let intent = a.intent.as_deref().unwrap_or("unspecified");
                        append_event_attrs(n, "feature.revised", &a.actor, &start_phase, "success", &format!("revises #{}", rev), &[("revises", &rev.to_string()), ("intent", intent)])?;
                        println!("REVISES: #{} (intent {})", rev, intent);
                    }
                    // Mirror the start phase onto the GitHub project Status field
                    // (best-effort; adds the issue to the project on first sync).
                    let _ = sync_project_status(n, &start_phase);
                    // The template cannot know its own issue number at seed time;
                    // patch the `<issue>` placeholder with the real number now.
                    if let Some(body) = &seeded {
                        if body.contains("<issue>") || body.contains("{{issue}}") {
                            let patched = body
                                .replace("{{issue}}", &n.to_string())
                                .replace("<issue>", &n.to_string());
                            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("impl-plan-issue-{}.md", uuid::Uuid::new_v4()));
                            std::fs::create_dir_all(tmp.parent().unwrap())?;
                            std::fs::write(&tmp, &patched)?;
                            run_gh(&["issue", "edit", &n.to_string(), "--body-file", tmp.to_str().unwrap()])?;
                            let _ = std::fs::remove_file(&tmp);
                        }
                    }
                    // The agent now has an issue number; print its context block so it
                    // can proceed without a second --issue invocation. This is how Intake
                    // bridges the "no issue at wake" gap at the machine level.
                    // Single-issue deterministic PO output (PO feedback, #2688): the issue
                    // BODY is the single PO Backlog — no `## PO Backlog` comment is derived
                    // or posted (it duplicated the body).
                    println!();
                    print_context(n, &a.actor, false)?;
                }
                None => {
                    println!("WARNING: could not parse new issue number from '{}'; create-issue metric event skipped", out);
                }
            }
            // The seeded body lives in a temp file; drop it after creation.
            if seeded.is_some() {
                let _ = std::fs::remove_file(&body_path);
            }
        }
        "edit-issue" => {
            // Correct a live issue's BODY. The issue body IS the single PO backlog,
            // so a scope change recorded only in a comment leaves the parent gating
            // itself on clauses it no longer owns (#3210's human-approved split
            // deadlocked here: `create-issue` existed, every `gh issue edit` was
            // denied, and the parent kept its moved ACs). The correction REPLACES
            // the body — ONE event, never a history rewrite (GitHub keeps the prior
            // body in its own timeline).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            // Explicit-body-file only: an implicit default could republish a draft
            // left on disk by an earlier, withdrawn amendment.
            let body_file = a.body_file.as_deref().ok_or_else(|| anyhow::anyhow!(
                "edit-issue requires --body-file <path> — the replacement body must be named explicitly (there is no implicit default)"
            ))?;
            let new_body = std::fs::read_to_string(body_file)
                .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_file, e))?;
            let current = get_issue(issue)?
                .ok_or_else(|| anyhow::anyhow!("edit-issue: issue #{} does not exist or is unreadable", issue))?;
            let phase = current.labels.iter()
                .find_map(|l| phase_from_label(&l.name))
                .unwrap_or(Phase::Backlog);
            // A closed spec (done = label on an OPEN issue awaiting human close;
            // canceled = CLOSED) is revised by a NEW issue linked with `--revises`,
            // never by editing history.
            if phase == Phase::Done || current.state.eq_ignore_ascii_case("CLOSED") {
                let msg = if phase == Phase::Done {
                    "issue is done — a closed spec is revised by a NEW issue with --revises, never by editing this one"
                } else {
                    "issue is canceled — a closed spec is revised by a NEW issue with --revises, never by editing this one"
                };
                append_event(issue, "edit-issue", &a.actor, phase.as_str(), "blocked", msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // Triage must not silently rewrite the plan's contract mid-round: once a
            // round is live (implementation/testing/audit) ONLY the Product Owner —
            // the contract's author — may replace the body.
            if matches!(phase, Phase::Implementation | Phase::Testing | Phase::Audit) && a.actor != "product-owner" {
                let msg = format!(
                    "edit-issue is refused in the {} phase for actor {} — only product-owner may replace the body once a round is live (triage must not rewrite the plan's contract mid-round)",
                    phase.as_str(), a.actor
                );
                append_event(issue, "edit-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // The replacement is still a PO backlog draft, so the SAME template gate
            // `create-issue` applies runs here: an invalid draft names its missing
            // sections and is never written.
            let missing = intake_missing_sections(&new_body);
            if !missing.is_empty() {
                anyhow::bail!("INTAKE INVALID: missing section(s): {}", missing.join(", "));
            }
            // Idempotent: identical content records nothing (EOL/trailing-space
            // insensitive so a CRLF round-trip is not mistaken for an edit).
            if normalize_body(&current.body) == normalize_body(&new_body) {
                println!("NO-OP: #{} body is unchanged (identical content); nothing recorded", issue);
                return Ok(());
            }
            let hash = body_hash_hex(&normalize_body(&new_body));
            run_gh(&["issue", "edit", &issue.to_string(), "--body-file", body_file])?;
            append_event_attrs(issue, "issue.edited", &a.actor, phase.as_str(), "success",
                &format!("replaced issue body (body hash {})", hash),
                &[("issue", &issue.to_string()), ("body_hash", hash.as_str())])?;
            println!("EDITED: #{} body replaced (body hash {})", issue, hash);
        }
        "link-revision" => link_revision::run(a)?,
        "comment" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let prefix = a.prefix.as_deref().ok_or_else(|| anyhow::anyhow!("comment requires --prefix"))?;
            // Prefix simplification (PO decision, #2756 data): the agent-facing
            // comment surface is `Status` ONLY (blockers/escalations/state changes).
            // - `Evidence` was removed earlier: the canonical verdict is the
            //   `## Tests Runs` timeline draft (machine round-stamped); screenshots
            //   go through `upload-evidence` (upload-only).
            // - `Question` is removed: genuine ambiguity IS a blocker until answered
            //   — use the `block` action (label + SLA + Status reason) instead of a
            //   parallel Q/A channel nobody reads (workers get answers via their
            //   re-dispatch briefs, never by scanning threads).
            // - `Decision` is MACHINE-ONLY: the `audit-record` action posts the
            //   `## Audit Verdict` comment internally. Free-form Decision comments
            //   are refused — a decision reaches the record through `audit-record`
            //   or a PO amendment via `Status`, never as agent prose.
            if prefix == "Evidence" {
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", "refused --prefix Evidence (removed; verdict goes via tests-runs.md draft)", &[("guardId", "G-064"), ("guardKey", "evidence_prefix_removed"), ("failureClass", "removed_prefix_used"), ("site", "comment")]);
                anyhow::bail!(
                    "the `Evidence` comment prefix is removed — post the verdict via the `.opencode/tmp/<issue>/tests-runs.md` draft (the machine posts it round-stamped as `## Tests Runs (round N)`); upload screenshots via `upload-evidence` and paste the raw URLs into the draft"
                );
            }
            if prefix == "Question" {
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", "refused --prefix Question (removed; ambiguity = block action)", &[("guardId", "G-065"), ("guardKey", "question_prefix_removed"), ("failureClass", "removed_prefix_used"), ("site", "comment")]);
                anyhow::bail!(
                    "the `Question` comment prefix is removed — ambiguity blocks work until answered: request the `block` action with `--reason` (label + SLA + recorded reason), and the orchestrator resolves and re-dispatches with the answer inlined in the brief"
                );
            }
            if prefix == "Decision" {
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", "refused free-form Decision (machine-only via audit-record)", &[("guardId", "decision_prefix_machine_only"), ("guardKey", "decision_prefix_machine_only"), ("failureClass", "machine_only_prefix_used"), ("site", "comment")]);
                anyhow::bail!(
                    "`Decision` comments are machine-only — the audit verdict is the machine-posted `## Audit Verdict` comment (via `audit-record`); decisions reach the record via `audit-record` or a PO amendment through `--prefix Status`"
                );
            }
            if !["Status"].contains(&prefix) {
                anyhow::bail!("invalid --prefix: {} (the only agent-facing prefix is `Status`)", prefix);
            }
            // RULE: **explicit `--body-file` only.** The implicit
            // `.opencode/tmp/<issue>/status.md` default is RETIRED: a draft left on
            // disk from an earlier (often withdrawn) amendment could be published by
            // a later `comment` that never named its body — a retracted decision was
            // republished exactly that way. The caller must name the body it authored
            // for THIS call, so the machine can never pick up a foreign draft.
            let body_file = match a.body_file.as_deref() {
                Some(f) => f.to_string(),
                None => anyhow::bail!(
                    "comment requires --body-file <path> — the implicit `.opencode/tmp/{}/status.md` default is retired (explicit-body-file rule) so a withdrawn/foreign draft can never be republished by accident; pass the draft you authored for this comment",
                    issue
                ),
            };
            let body = std::fs::read_to_string(&body_file)?;
            // A2A triage-file guard: the `.opencode/tmp/<issue>/triage.md` A2A
            // deliberation file is NEVER a comment body. Triage planners draft the
            // plan in that file (each under their own `## <Agent>` section); the
            // orchestrator assembles and posts the plan. An agent that posts the raw
            // A2A file as a Status/Question comment pollutes the issue timeline with
            // the unfilled template (observed on #2694: 3 duplicate boilerplate
            // comments). Reject basename `triage.md` AND the A2A header marker so a
            // renamed/copied file is also caught.
            let body_file_name = std::path::Path::new(&body_file)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let is_a2a_triage_file = body_file_name == "triage.md"
                || body.contains("A2A working file for the triage cluster");
            if is_a2a_triage_file {
                anyhow::bail!(
                    "refusing to post the A2A triage file as a comment — planners edit `.opencode/tmp/{}/triage.md` under their own section; the orchestrator assembles and posts the plan",
                    issue
                );
            }
            // Reject the `upload-pending` placeholder (a tester wrote it instead of
            // the real raw URL returned by `upload-evidence`; the image never renders
            // — observed #2717, where the per-AC table showed `![AC1](upload-pending)`).
            if body.contains("upload-pending") {
                anyhow::bail!(
                    "refusing to post a comment containing the literal 'upload-pending' placeholder — use the real raw URL returned by the `upload-evidence` action (or `n/a` for non-visual ACs)"
                );
            }
            // Content validation per prefix (fail fast with a clear message so a
            // malformed comment never reaches GitHub).
            // G-020: ONE verdict-carrying comment per round — now prefix-independent
            // (the `Evidence` alias is gone; verdicts arrive via the tests-runs.md
            // draft). A second `Verdict:`-bearing comment in the same round is a
            // duplicate (observed on #2707, #2717, #2728).
            if has_verdict_line(&body) {
                let (round, _) = retry_state(issue);
                if count_verdict_comments_in_round(issue, round) > 0 {
                    let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", "G-020: refusing a second verdict-carrying comment in this round", &[("guardId", "G-020"), ("guardKey", "timeline_dedup"), ("failureClass", "tester_duplicate_verdict_posting"), ("site", "comment")]);
                    anyhow::bail!(
                        "refusing a second verdict-carrying comment in round {} — one `## Tests Runs` verdict per round; fold ALL receipts into the single verdict comment (G-020)",
                        round
                    );
                }
            }
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("comment-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            // Header selection. Normally the machine owns the `## <prefix>` heading
            // (skip the prepend when the drafted body already starts with it — a
            // duplicate header produced `## Status\n\n## Status\n\n...` on #2734's
            // closing comment). G-405: the per-developer verification comment's
            // DOCUMENTED header is `## Developer <ST-id> — verification`, which the
            // Status-only prefix cannot produce — so honour it when the drafted body
            // already carries a `## Developer …` heading, OR derive it from a
            // `dev-verify-<ST-id>.md` body file. The prefix gate is UNCHANGED
            // (arbitrary prose still gets `## Status`; a non-`Status` prefix is still
            // refused) — only this one documented header bypasses the prepend.
            let header = format!("## {}", prefix);
            // G-405 no-double-head: the documented `## Developer …` header may
            // already be present — at the body start (the developer authored it)
            // OR nested (a legacy draft whose top line is `## Status`). Detect it
            // on ANY line so the machine never prepends a second copy.
            let has_dev_header = body.lines().any(|l| l.trim_start().starts_with("## Developer "));
            let starts_status = body.trim_start().starts_with(&header);
            let dev_title = dev_verify_title(&body_file_name);
            let content = if has_dev_header {
                body
            } else if let Some(t) = dev_title {
                format!("## {}\n\n{}", t, body)
            } else if starts_status {
                body
            } else {
                format!("## {}\n\n{}", prefix, body)
            };
            std::fs::write(&tmp, content)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            println!("COMMENTED: {} on #{}", prefix, issue);
            append_event(issue, "comment", &a.actor, phase.as_str(), "success", &format!("posted {} comment from {}", prefix, body_file))?;
        }
        "post-comments" => post_comments::run(a)?,
        "reconcile-verdict" => {
            // SANCTIONED SUPERSEDE (#3152). The record can reach a state where a
            // round's verdict is posted but WRONG — e.g. a stale-by-head verdict, or a
            // verdict that landed under an advanced round because a refused draft let
            // the counter advance — and G-020 then refuses the corrected verdict
            // forever (`a verdict-carrying ## Tests Runs comment already exists for
            // round N`), with no amend/edit path (single writer, no history rewrite).
            // This action posts a NEW verdict comment for the CURRENT round carrying
            // the machine-owned `RECONCILE_MARKER`; `latest_evidence_comment` already
            // selects the latest verdict-carrying comment by timestamp, so the new one
            // becomes authoritative WITHOUT rewriting history — both verdicts stay on
            // the timeline (audit trail) and the supersede is recorded as an event.
            // Non-gameable by construction: role-gated (tester/orchestrator), requires
            // a `--reason`, requires an EXISTING verdict in the round (a first verdict
            // is the normal draft flush, not a supersede), permits exactly ONE
            // supersede per round, and passes the SAME verdict content gate as the
            // draft flush (G-013/G-104) so it can never post an unparseable verdict or
            // unviewable evidence.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?.as_str().to_string();
            let reason = a.reason.as_deref().unwrap_or("").trim().to_string();
            if reason.is_empty() {
                anyhow::bail!("reconcile-verdict requires --reason \"<why the existing verdict must be superseded>\" — the supersede is audited");
            }
            let (round, _) = retry_state(issue);
            let existing = count_verdict_comments_in_round(issue, round);
            if existing == 0 {
                anyhow::bail!(
                    "no verdict-carrying `## Tests Runs` comment exists for round {} — post the first verdict through the normal channel (write `.opencode/tmp/{}/tests-runs.md` with a `Verdict:` line, then `post-comments`); reconcile-verdict only SUPERSEDES an existing verdict",
                    round, issue
                );
            }
            if count_supersede_verdicts_in_round(issue, round) > 0 {
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, &phase, "blocked",
                    "G-020 preserved: a reconciled (superseding) verdict already exists in this round",
                    &[("guardId", "G-020"), ("guardKey", "timeline_dedup"), ("failureClass", "tester_duplicate_verdict_posting"), ("site", "reconcile-verdict")]);
                anyhow::bail!(
                    "round {} already carries a reconciled verdict — exactly ONE supersede per round (G-020 is not weakened into unlimited verdicts); a further correction needs a new round",
                    round
                );
            }
            // Body: `--body-file`, else the conventional reconcile draft (never the
            // pending `tests-runs.md` — that draft belongs to the normal flush and
            // consuming it here would silently double-post or lose it).
            let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("reconcile-verdict.md");
            let raw = match a.body_file.as_deref() {
                Some(f) => std::fs::read_to_string(f)
                    .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
                None if conventional.exists() => std::fs::read_to_string(&conventional)?,
                None => anyhow::bail!(
                    "reconcile-verdict requires --body-file <verdict draft> (or `.opencode/tmp/{}/reconcile-verdict.md`) — the corrected `## Tests Runs` body, with a literal `Verdict:` line",
                    issue
                ),
            };
            // The SAME content gate the draft flush applies — the supersede path is
            // never a bypass of the verdict-line or evidence-renderability guards.
            if let Some((gid, gkey, fclass, msg)) = tests_runs_content_refusal(&raw) {
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, &phase, "blocked", msg,
                    &[("guardId", gid), ("guardKey", gkey), ("failureClass", fclass), ("site", "reconcile-verdict")]);
                anyhow::bail!("{} — the superseding verdict must pass the same content gate", msg);
            }
            let stripped = strip_leading_heading(&raw, "## Tests Runs");
            let body = ensure_author_footer(
                &format!(
                    "## Tests Runs (round {})\n\n<!-- {} round {} -->\n\nSupersedes the earlier verdict for round {} of this issue.\n\nReason: {}\n\n{}",
                    round, RECONCILE_MARKER, round, round, reason, stripped
                ),
                &a.actor,
            );
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("reconcile-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, &body)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            if a.body_file.is_none() { let _ = std::fs::remove_file(&conventional); }
            println!("RECONCILED: superseding `## Tests Runs (round {})` verdict posted on #{} (previous verdict kept on the timeline)", round, issue);
            let round_s = round.to_string();
            append_event_attrs(issue, "verdict.reconciled", &a.actor, &phase, "success",
                &format!("superseded the round-{} verdict: {}", round, reason),
                &[("round", round_s.as_str()), ("reason", reason.as_str())])?;
        }
        "record-improvement" => {
            // The Curator records a pipeline improvement — posts the ONE structured
            // `## Pipeline Improvement` comment on the feature issue immediately (the
            // timeline shows the improvement at the moment it happened, not only at
            // audit; ONE comment per curation pass, never one per guardrail),
            // records a `pipeline.improvement` metric event (tracked in the event
            // log + metrics), and allocates the next free `### G-NNN` id (stamped as
            // `guardrailId` on the event and printed for the Curator). The machine
            // does NOT author the `### G-` record — the guardrail records are
            // Curator-authored (principle 6); the Curator writes the record in the
            // same pass with the allocated id. The structured body comes from
            // `--body-file` (the `pipeline-improvement.md` template draft); a bare
            // `--reason` is the fallback. One of the two is required.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let reason = a.reason.as_deref().unwrap_or("").trim().to_string();
            let body_file = a.body_file.as_deref();
            // The structured body source: `--body-file`, else the conventional
            // `.opencode/tmp/<issue>/pipeline-improvement.md` draft, else a bare
            // `--reason`. At least one of `--reason`/`--body-file` is required; the
            // conventional draft is only consulted when `--body-file` is absent.
            let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("pipeline-improvement.md");
            if reason.is_empty() && body_file.is_none() && !conventional.exists() {
                anyhow::bail!("record-improvement requires --reason \"<what was improved>\" or --body-file <structured draft>");
            }
            let phase = phase_of(a)?.as_str().to_string();
            let (round, _) = retry_state(issue);
            // 1) Post the ONE `## Pipeline Improvement` comment on the issue. The
            //    machine owns the header + footer (anti-spoofing); the Curator owns
            //    the structured body.
            let (raw_body, from_conventional) = match body_file {
                Some(f) => (std::fs::read_to_string(f)
                    .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?, false),
                None if conventional.exists() => (std::fs::read_to_string(&conventional)?, true),
                None => (reason.clone(), false),
            };
            let body = ensure_author_footer(
                &format!("## Pipeline Improvement\n\n{}", strip_leading_heading(&raw_body, "## Pipeline Improvement")),
                "curator",
            );
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("improvement-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, &body)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            if from_conventional {
                let _ = std::fs::remove_file(&conventional);
            }
            println!("IMPROVEMENT COMMENTED: round {} on #{}", round, issue);
            // 2) Allocate the next free guardrail id (deterministic) so it can be
            //    stamped on the metric event — making `pipeline.improvement` /
            //    `guard.fired` / `### G-NNN` joinable (guardrail identity for
            //    effectiveness work). The machine allocates the id only; the
            //    Curator authors the `### G-` record in the same pass.
            let guard_id = allocate_guardrail_id(issue).ok().flatten();
            // 3) Record the metric event (with guardrailId when an id was allocated).
            let round_s = round.to_string();
            let gid = guard_id.map(|g| format!("G-{:03}", g)).unwrap_or_default();
            let mut attrs: Vec<(&str, &str)> = vec![("round", round_s.as_str())];
            if !gid.is_empty() { attrs.push(("guardrailId", gid.as_str())); }
            let msg = if reason.is_empty() { "pipeline improvement (structured body)".to_string() } else { reason };
            append_event_attrs(issue, "pipeline.improvement", &a.actor, &phase, "success", &msg, &attrs)?;
        }
        "transition" => transition::run(a)?,
        "block" => block::run(a)?,
        "unblock" => unblock::run(a)?,
        "close-issue" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let to_str = a.to_phase.as_deref().ok_or_else(|| anyhow::anyhow!("close-issue requires --to-phase done|canceled"))?;
            if to_str != "done" && to_str != "canceled" {
                anyhow::bail!("close-issue --to-phase must be done|canceled");
            }
            if to_str == "done" {
                // A feature closes as done from the Cleanup phase (teardown complete;
                // the SI's success audit verdict was already recorded as the audit →
                // post-audit gate, and the post-audit ran before cleanup). Sub-issues
                // were removed — the plan issue is closed alongside
                // the feature by the cleanup close only (it never holds a phase label).
                if phase != Phase::Cleanup {
                    let msg = format!("issue is in {}, only cleanup-phase features can close as done", phase.as_str());
                    append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                let (ok, reason) = exit_guard_passes(Phase::Cleanup, issue);
                if !ok {
                    append_event(issue, "close-issue", &a.actor, "cleanup", "blocked", &reason)?;
                    println!("BLOCKED: {}", reason);
                    return Ok(());
                }
                // Guardrail (Spec #1499 false-PASS): the `done` close path must not
                // bypass the verification checks that audit-record enforces.
                let (_, _, _, _, verification_ok, vreason, vnotes) = verification_status_with_notes(issue);
                if !verification_ok {
                    let msg = format!("cannot close as done: {}", vreason);
                    append_event(issue, "close-issue", &a.actor, "cleanup", "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                // A tolerance that passes SILENTLY is indistinguishable from a check
                // that never ran (#3243): state the acceptance in the output.
                for n in &vnotes {
                    println!("NOTE: {}", n);
                }
            } else if phase == Phase::Done {
                // canceled: allowed from any phase except done.
                let msg = "issue is in done, cannot cancel a completed issue".to_string();
                append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            let reason = if to_str == "done" { "completed" } else { "not planned" };
            if to_str == "done" {
                // Swap cleanup → done so the issue carries the `done` label, and
                // record the phase transition (cleanup → done). The issue is NOT
                // closed by the machine — the human closes it manually after human
                // review (done = pipeline-complete + awaiting human close).
                swap_phase_label(issue, Phase::Cleanup, Phase::Done)?;
                // M1 ROOT LEASE: the spec closed — release (never inferred).
                if release_root_lease(issue) {
                    println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (closed as done)", issue);
                }
                append_event_attrs(issue, "phase.completed", &a.actor, "cleanup", "success", "completed cleanup", &[("phase", "cleanup"), ("to", "done")])?;
                append_event_attrs(issue, "phase.started", &a.actor, "done", "success", "started done", &[("phase", "done"), ("from", "cleanup")])?;
                // Deterministic ad-hoc-script surfacing (#3077): re-run at the close
                // so the printed list + the `ad-hoc-scripts` event reflect the final
                // scratch tree even when the cleanup entry predates it. Additive and
                // best-effort — it never blocks the close.
                surface_adhoc_scripts(issue, &a.actor, phase.as_str());
                // Post the ONE `## Final Status` closing comment: the Orchestrator's
                // outcome/doc-sync draft (`--body-file`) + the machine's final metrics.
                let _ = post_final_status(issue, a.body_file.as_deref());
                // G2: prune the issue's scratch dir at the done close (the final
                // status already consumed the ad-hoc inventory). Best-effort.
                if let Ok(root) = project_root() {
                    let _ = std::fs::remove_dir_all(root.join(".opencode").join("tmp").join(issue.to_string()));
                }
                // Mirror the done status onto the project Status field (issue stays OPEN).
                let _ = sync_project_status(issue, "done");
                println!("CLEANUP -> DONE: #{} labeled done (issue left OPEN for human close)", issue);
                // Log the phase transition event; no `gh issue close` — the human closes manually.
                append_event_attrs(issue, "close-issue", &a.actor, phase.as_str(), "success", &format!("labeled done, awaiting human close ({})", to_str), &[("closed_as", to_str)])?;
                return Ok(());
            }
            // canceled: the machine closes the issue (a canceled feature is not
            // awaiting human review — it is abandoned).
            let _ = sync_project_status(issue, "canceled");
            // M1 ROOT LEASE: the spec closed — release (never inferred).
            if release_root_lease(issue) {
                println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (closed as canceled)", issue);
            }
            run_gh(&["issue", "close", &issue.to_string(), "--reason", reason])?;
            println!("CLOSED: #{} as {}", issue, to_str);
            // Log the event under the issue's actual phase (canceled is an outcome,
            // not a phase — it would pollute the per-phase aggregates otherwise).
            append_event_attrs(issue, "close-issue", &a.actor, phase.as_str(), "success", &format!("closed as {}", to_str), &[("closed_as", to_str)])?;
        }
        "create-worktree" => {
            // Creates a worktree **detached at the tip of the spec integration
            // branch** (no per-developer branch): git allows many detached
            // worktrees at the same commit, so parallel developers each get one.
            // The developer commits on the detached HEAD and pushes with
            // `git push origin HEAD:spec/<N>`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            guard_worktree_simulation("create-worktree")?;
            let issue = req_issue(a)?;
            let path_arg = match a.worktree_path.as_deref() {
                Some(p) => p.to_string(),
                None => format!(".worktrees/{}", issue),
            };
            // #3197: anchor a relative path at the REPO ROOT so the worktree is
            // created (and later removed) where the developer will actually `cd`.
            let path = resolve_worktree_path(&path_arg)?;
            let (base, base_commit) = resolve_base(issue)?;
            let (ok, reason) = branch_guard(issue)?;
            if !ok {
                append_event(issue, "create-worktree", &a.actor, "triage", "blocked", &reason)?;
                println!("BLOCKED: {}", reason);
                return Ok(());
            }
            // The resolved commit IS the handover: a worktree cannot be created from
            // a ref that does not resolve, and an empty sha would make a success line
            // lie about what the developer received.
            if base_commit.is_empty() {
                let reason = format!(
                    "cannot resolve `{}` to a commit after `git fetch origin` — push the spec branch before creating a worktree",
                    base
                );
                report_worktree_failure(issue, a, "create-worktree", &path, &reason)?;
                anyhow::bail!("create-worktree: {}", reason);
            }
            // G-201: idempotent on an existing path. `git worktree prune` clears
            // stale registrations (a prior run removed the dir without
            // deregistering, or deregistered without reaping the dir). Then:
            //  - an existing REAL worktree (a `.git` marker inside) is REUSED so
            //    a re-run is a no-op instead of failing "path already exists";
            //  - an existing non-worktree leftover dir (a crashed run) is swept —
            //    it is gitignored scratch, and any tracked work would already be
            //    committed + pushed.
            let _ = run_cmd("git", &["worktree", "prune"]);
            let wt = std::path::Path::new(&path);
            if wt.join(".git").exists() {
                // Even a "reuse" must be a real worktree: a `.git` file pointing at
                // nothing would hand the developer the enclosing checkout (#3197).
                if let Err(e) = verify_worktree(&path) {
                    report_worktree_failure(issue, a, "create-worktree", &path, &e)?;
                    anyhow::bail!("create-worktree: existing path at {} is not a usable worktree: {}", path, e);
                }
                let wt_head = run_cmd("git", &["-C", &path, "rev-parse", "HEAD"])
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                println!("WORKTREE EXISTS (reused): {} @ {}", path, wt_head);
                append_event_attrs(issue, "create-worktree", &a.actor, phase_of(a)?.as_str(), "success",
                    &format!("reused existing worktree {} at {}", path, wt_head),
                    &[("worktree_path", &path), ("commit", wt_head.as_str()), ("base", base.as_str()), ("verified", "git-marker+toplevel")])?;
            } else {
                if wt.exists() {
                    // H3: a non-empty leftover is only swept on an explicit
                    // `--force-clean` (it may be someone's uncommitted scratch).
                    let non_empty = std::fs::read_dir(wt)
                        .map(|mut d| d.next().is_some())
                        .unwrap_or(false);
                    if non_empty && !a.force_clean {
                        anyhow::bail!("refusing to sweep a non-empty leftover dir at {} — pass --force-clean if it is disposable scratch", path);
                    }
                    std::fs::remove_dir_all(wt)?;
                }
                let added = match run_cmd("git", &["worktree", "add", "--detach", &path, &base]) {
                    Ok(_) => Ok(()),
                    Err(e) => {
                        // A stubborn leftover (pnpm junction remnants, a race) —
                        // sweep with the robust remover and retry ONCE.
                        let _ = remove_worktree_robust(&path);
                        run_cmd("git", &["worktree", "add", "--detach", &path, &base]).map(|_| ()).map_err(|retry_err| {
                            anyhow::anyhow!(
                                "worktree add failed at {}: {} (after sweep retry: {})",
                                path, e, retry_err
                            )
                        })
                    }
                };
                if let Err(e) = added {
                    report_worktree_failure(issue, a, "create-worktree", &path, &e.to_string())?;
                    anyhow::bail!("{}", e);
                }
                // #3197: NEVER print success / record the event on git's exit code
                // alone. Verify the worktree actually exists and that git agrees the
                // path is its own checkout root.
                if let Err(reason) = verify_worktree(&path) {
                    report_worktree_failure(issue, a, "create-worktree", &path, &reason)?;
                    anyhow::bail!(
                        "create-worktree verified nothing after git reported success: {} (base {}). \
                         Do NOT work in the repo root — re-run create-worktree (add --force-clean \
                         if a leftover directory blocks the retry).",
                        reason, base
                    );
                }
                println!("WORKTREE CREATED (detached at {} @ {}): {}", base, base_commit, path);
                append_event_attrs(issue, "create-worktree", &a.actor, phase_of(a)?.as_str(), "success",
                    &format!("detached worktree {} at {} ({})", path, base, base_commit),
                    &[("worktree_path", &path), ("base", &base), ("commit", base_commit.as_str()), ("verified", "git-marker+toplevel")])?;
            }
        }
        "remove-worktree" => remove_worktree::run(a)?,
        "update-plan" => update_plan::run(a)?,
        "triage-init" => {
            // Creates the ephemeral A2A working file for the triage cluster at
            // `.opencode/tmp/<issue>/triage.md` (gitignored scratch) by seeding
            // the triage-plan template with the issue number/title. The triage
            // planners write under their own sections and converse in `##
            // Discussion` instead of GitHub comments; the converged result is
            // assembled into the plan by the `triage → implementation` transition.
            // Also an auto side-effect of `intake → triage`. Gated to orchestrator.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            ensure_triage_a2a(issue, &a.actor)?;
        }
        "tests-commit" => {
            // Persists the durable, reusable per-feature test suite
            // `.opencode/tests/<feature>/` to `main` (NOT a spec branch — tests
            // are per-feature-domain and accumulate across specs, so they ride
            // main as the regression asset; unique paths keep concurrent specs
            // conflict-free). Also an auto side-effect of `triage → implementation`
            // (feature names come from the QA Expert's `**Feature tests:**` line).
            // Gated to orchestrator and tester.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let feature = a.feature.as_deref()
                .map(str::trim)
                .filter(|f| !f.is_empty() && f.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_'))
                .ok_or_else(|| anyhow::anyhow!("tests-commit: --feature <name> required (lowercase-kebab, ascii) — resolves .opencode/tests/<feature>/"))?;
            let dir = project_root()?.join(".opencode").join("tests").join(feature);
            if !dir.is_dir() {
                anyhow::bail!("tests-commit: no test suite at {} (create .opencode/tests/<feature>/ first)", dir.display());
            }
            let phase = phase_of(a)?;
            let count = persist_tests(feature)?;
            if count == 0 {
                anyhow::bail!("tests-commit: {} is empty — the whole feature directory (markdown, `scripts/**`, `fixtures/**`) is persisted, so seed at least one file. (If it is NOT empty, every path in it is excluded by the repository's ignore rules — the action's `IGNORED` line names them, and an ignored file is deliberately not persisted.)", dir.display());
            }
            append_event(issue, "tests-commit", &a.actor, phase.as_str(), "success", &format!("feature '{}' ({} file(s)) -> main", feature, count))?;
        }
        "prune" => {
            // Branch + worktree hygiene after merges. Idempotent. Gated to the
            // orchestrator. Local by default; `--remote` also deletes `origin/spec/<N>`
            // for every CLOSED spec (merged PRs auto-delete via the repo setting;
            // this sweep catches abandoned/cancelled specs and stragglers).
            // Local deletes: any local `spec/*`/`feat/*` whose remote counterpart is
            // gone (already deleted upstream), plus legacy merged `feat/*`.
            if a.actor != "orchestrator" {
                println!("BLOCKED: actor {} not allowed to prune", a.actor);
                return Ok(());
            }
            prune_logs();
            // Refresh remote-tracking so the remote head set is current.
            let _ = run_cmd("git", &["fetch", "--prune", "origin"]);
            // One network call: the current remote head set.
            let remote_heads_raw = run_cmd("git", &["ls-remote", "--heads", "origin"]).unwrap_or_default();
            let remote_set: std::collections::HashSet<String> = remote_heads_raw.lines()
                .filter_map(|l| l.split_whitespace().nth(1))
                .filter_map(|r| r.strip_prefix("refs/heads/"))
                .map(|s| s.to_string())
                .collect();
            // Remote sweep (opt-in): delete origin/spec/<N> for every spec whose issue
            // is NOT open. FAIL-SAFE: a failed OR unparseable open-issue read skips the
            // sweep entirely (never delete blind).
            let mut pruned_remote: Vec<String> = Vec::new();
            if a.remote {
                match run_gh(&["issue", "list", "--state", "open", "--limit", "500", "--json", "number"]) {
                    Ok(out) => {
                        let parsed = serde_json::from_str::<serde_json::Value>(&out).ok()
                            .and_then(|v| v.as_array().cloned());
                        match parsed {
                            Some(arr) => {
                                let open: std::collections::HashSet<u64> = arr.iter()
                                    .filter_map(|i| i.get("number").and_then(|n| n.as_u64()))
                                    .collect();
                                let mut specs: Vec<String> = remote_set.iter()
                                    .filter(|n| n.starts_with("spec/"))
                                    .cloned()
                                    .collect();
                                specs.sort();
                                for branch in specs {
                                    let Ok(num) = branch.trim_start_matches("spec/").parse::<u64>() else { continue; };
                                    if open.contains(&num) { continue; }
                                    if run_cmd("git", &["push", "origin", "--delete", &branch]).is_ok() {
                                        pruned_remote.push(branch);
                                    }
                                }
                            }
                            None => println!("WARNING: could not parse the open-issue list — skipping the remote sweep (never delete blind)"),
                        }
                    }
                    Err(e) => println!("WARNING: could not read open issues ({}) — skipping the remote sweep (never delete blind)", e),
                }
            }
            // Local sweep: delete local `spec/*`/`feat/*` whose upstream is gone (not
            // in the remote set, or just deleted by the sweep above) — plus legacy
            // `feat/*` merged into main or a spec branch. Never main/master/other.
            let branches = run_cmd("git", &["for-each-ref", "--format=%(refname:short)", "refs/heads"])?;
            let local: Vec<String> = branches.lines().map(|l| l.trim().to_string()).filter(|n| !n.is_empty()).collect();
            let spec_branches: Vec<String> = local.iter().filter(|n| n.starts_with("spec/")).cloned().collect();
            let mut pruned_local: Vec<String> = Vec::new();
            for name in &local {
                if name == "main" || name == "master" { continue; }
                if !(name.starts_with("spec/") || name.starts_with("feat/")) { continue; }
                let gone = !remote_set.contains(name) || pruned_remote.iter().any(|b| b == name);
                let merged_legacy = name.starts_with("feat/") && (
                    run_cmd("git", &["merge-base", "--is-ancestor", name, "main"]).is_ok()
                    || spec_branches.iter().any(|sb| run_cmd("git", &["merge-base", "--is-ancestor", name, sb]).is_ok())
                );
                if (gone || merged_legacy) && run_cmd("git", &["branch", "-D", name]).is_ok() {
                    pruned_local.push(name.clone());
                }
            }
            run_cmd("git", &["worktree", "prune"])?;
            // Sweep orphaned worktree DIRECTORIES that `git worktree prune` leaves
            // behind — prune clears the git metadata only, never the directory
            // (observed: .worktrees/2688 lingered after its registration was pruned).
            // Only pure debris is auto-removed: an unregistered `.worktrees/*` entry
            // with NO `.git` marker (a real worktree always carries one). Anything
            // with a `.git` marker is left for manual cleanup (it may hold work),
            // with a warning. Registered worktrees are never touched.
            let wt_root = project_root()?.join(".worktrees");
            if wt_root.is_dir() {
                let registered: std::collections::HashSet<String> = run_cmd("git", &["worktree", "list", "--porcelain"])
                    .unwrap_or_default()
                    .lines()
                    .filter_map(|l| l.trim().strip_prefix("worktree "))
                    .map(|p| std::path::Path::new(p.trim()).canonicalize()
                        .map(|c| c.to_string_lossy().to_string())
                        .unwrap_or_else(|_| p.trim().to_string()))
                    .collect();
                let mut swept: Vec<String> = Vec::new();
                for entry in std::fs::read_dir(&wt_root)? {
                    let entry = entry?;
                    if !entry.path().is_dir() { continue; }
                    let dir = entry.path();
                    let canon = dir.canonicalize().unwrap_or_else(|_| dir.clone()).to_string_lossy().to_string();
                    if registered.contains(&canon) { continue; }
                    if dir.join(".git").exists() {
                        println!("WARNING: orphaned worktree {} still has a .git marker — leaving for manual cleanup (may hold work)", dir.display());
                        continue;
                    }
                    std::fs::remove_dir_all(&dir)?;
                    swept.push(dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default());
                }
                if !swept.is_empty() {
                    println!("SWEPT: orphaned worktree dirs removed: {}", swept.join(", "));
                }
            }
            println!(
                "PRUNED: local=[{}] remote=[{}]",
                if pruned_local.is_empty() { "none".to_string() } else { pruned_local.join(", ") },
                if pruned_remote.is_empty() { "none".to_string() } else { pruned_remote.join(", ") }
            );
        }
        "metrics" => {
            // Fold-in of pipeline-metrics.rs
            if a.all {
                metrics_aggregate(a.json)?
            } else {
                match a.issue {
                    Some(issue) => metrics_per_issue(issue, a.json)?,
                    None => metrics_aggregate(a.json)?,
                }
            }
        }
        "audit" => {
            // Fold-in of pipeline-audit.rs. The SI's judgment must never rest on a
            // tampered record — always run the integrity gate as part of the bundle.
            //
            // FAIL CLOSED (#3243 harness defect (c)). This arm used to PRINT the
            // tamper verdict and then fall straight through to `audit_evidence`,
            // emitting a bundle (and, in `--json`, an `audit_ok` field) for a reader
            // to consume. That is inverted: the one action whose stated purpose is
            // "the SI's judgment must never rest on a tampered record" was the action
            // that did not stop. Both refusal arms exit non-zero and emit NO bundle,
            // so no downstream reader can consume a green result over a record the
            // gate could not vouch for.
            //
            // TRI-STATE: `Unverified` (the scan could not complete) fails closed too.
            // It is NOT "tampered" — the message says which it was, because
            // "unreadable" and "altered" call for different operator responses.
            let issue = req_issue(a)?;
            match log_integrity_state() {
                IntegrityState::Clean => {}
                IntegrityState::Tampered(problems) => {
                    println!("RECORD INTEGRITY: TAMPER DETECTED ({}) — refusing the audit bundle", problems.len());
                    for p in &problems { println!("  {}", p); }
                    println!("FAILED CLOSED: no audit bundle was emitted. An audit must never rest on a tampered record — resolve the record (see REPORT) before re-running.");
                    append_event(issue, "audit", &a.actor, phase_of(a).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate refused the audit bundle: tamper detected")?;
                    std::process::exit(3);
                }
                IntegrityState::Unverified(why) => {
                    println!("RECORD INTEGRITY: COULD NOT VERIFY — refusing the audit bundle");
                    println!("  {}", why);
                    println!("FAILED CLOSED: no audit bundle was emitted. This is a MEASUREMENT failure, not evidence of tampering — an unreadable record is not a clean one. Restore the read (a concurrent writer, a lock, or a missing record dir) and retry; do NOT treat this as a tamper verdict.");
                    append_event(issue, "audit", &a.actor, phase_of(a).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate could not complete the scan; audit bundle refused")?;
                    std::process::exit(3);
                }
            }
            audit_evidence(issue, a.json)?;
        }
        "audit-record" => {
            // SI verdict: posts the `## Audit Verdict` comment AND records the metric
            // event — one write path, one event, no separate `comment` step.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let verdict = a.verdict.as_deref().ok_or_else(|| anyhow::anyhow!("audit-record requires --verdict success|restart"))?;
            // Guardrail (Spec #1499 false-PASS): `--verdict success` fails CLOSED
            // unless the tester evidence substantiates a PASS under the plan's
            // verification policy. A static-only PASS, a FAIL, or no Evidence
            // comment cannot close a feature as done — the SI must restart instead.
            if verdict == "success" {
                // Spec #2944 CU-G (R-5.2): env-tagged evidence must be attributable
                // to the intended environment — a forged/mismatched record blocks the
                // success verdict (reject, never delete). Evaluated first so the
                // rejection is surfaced independently of the comment verdict.
                let env_check = check_env_evidence(req_issue(a)?);
                if env_check.present && !env_check.valid {
                    let msg = format!("cannot record success: env evidence rejected — {}", env_check.reason);
                    append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                let (_, _, _, _, verification_ok, reason, vnotes) = verification_status_with_notes(req_issue(a)?);
                if !verification_ok {
                    let msg = format!("cannot record success: {}", reason);
                    append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                for n in &vnotes {
                    println!("NOTE: {}", n);
                }
            }
            // `phase` is derived from --phase for the Audit Verdict comment / event
            // message — it is the RECORDED restart target (the phase the post-audit
            // will exit to once the specialists have run). "audit" (the default)
            // means a success verdict.
            let phase = a.to_phase.as_deref().unwrap_or("audit");
            let reason = a.reason.as_deref().unwrap_or("");
            // Validate the restart target before any write: only the four real restart
            // phases are legal, and they are the exits of the POST-AUDIT phase (the
            // restart now routes audit → post-audit → <phase>; the Orchestrator runs
            // the post-audit → <phase> transition after the specialists ran). `done`
            // is rejected explicitly (a close, not a restart) — otherwise
            // `--verdict restart --phase done` would leave the issue open in `done`
            // with no close.
            // Structured root cause (SI-decision data): restarts MUST classify WHY —
            // defect (product code), technique (evidence/test method), environment
            // (wedges/wedges-adjacent), scope (AC ambiguity/PO decision) — as an
            // event attribute so improvement trends per category are queryable.
            let mut root_cause_attr: Option<(&str, &str)> = None;
            let restart_to = if verdict == "restart" {
                let to = Phase::from_str(phase)
                    .ok_or_else(|| anyhow::anyhow!("audit-record restart requires --phase <backlog|planning|implementation|testing>"))?;
                if to == Phase::Done {
                    anyhow::bail!("illegal restart phase: done");
                }
                if !is_legal_transition(Phase::PostAudit, to) {
                    anyhow::bail!("illegal restart phase: {}", phase);
                }
                if let Some(rc) = a.root_cause.as_deref() {
                    if !["defect", "technique", "environment", "scope"].contains(&rc) {
                        anyhow::bail!("invalid --root-cause: {} (expected defect|technique|environment|scope)", rc);
                    }
                    root_cause_attr = Some(("rootCause", rc));
                }
                Some(to)
            } else {
                None
            };
            // The Audit Verdict comment implies a label swap (audit → post-audit) —
            // refuse to post it unless the issue is actually in the audit phase, so a
            // failed label swap can never leave a posted verdict behind (no half-state).
            let current = phase_of(a)?;
            if current != Phase::Audit {
                let msg = format!("audit-record requires the issue to be in the audit phase (current: {})", current.as_str());
                append_event(issue, "audit-record", &a.actor, current.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // Machine-stamped round: the restart names the round the next dispatch is
            // completing, so the timeline is round-tagged and the reason (missed-AC
            // list) is scoped to that round.
            let (round, _) = retry_state(issue);
            // The Auditor's structured body: `--body-file` (the `## Audit Verdict`
            // template draft, `.opencode/tmp/<issue>/audit-verdict.md`) if given, else
            // the conventional draft path, else a machine-synthesized default. The
            // machine owns the `## Audit Verdict` header + the `Verdict:` line +
            // the footer (anti-spoofing); the Auditor owns the per-AC detail. The
            // verdict is machine-known (`--verdict`), never parsed from the prose.
            let default_body = if verdict == "success" {
                format!("Verdict: **SUCCESS**\n\n{}", reason)
            } else {
                let rc_line = match a.root_cause.as_deref() {
                    Some(rc) => format!("Root cause: **{}**.\n\n", rc),
                    None => String::new(),
                };
                format!("Verdict: **RESTART → {} (round {})**\n\n{}Missed ACs to complete in round {}:\n{}", phase, round, rc_line, round, reason)
            };
            let raw_body = match a.body_file.as_deref() {
                Some(f) => std::fs::read_to_string(f)
                    .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
                None => {
                    let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("audit-verdict.md");
                    if conventional.exists() { std::fs::read_to_string(&conventional)? } else { default_body }
                }
            };
            let detail = strip_leading_heading(&raw_body, "## Audit Verdict");
            // Guarantee a machine-parseable verdict line (the template's first content
            // line) so the audit/cleanup exit guards can read the verdict from the
            // posted comment even when the Auditor's draft omitted it.
            let detail = if detail.lines().any(line_has_audit_verdict) {
                detail
            } else {
                let verdict_line = if verdict == "success" {
                    "Verdict: **SUCCESS**".to_string()
                } else {
                    format!("Verdict: **RESTART → {} (round {})**", phase, round)
                };
                if detail.trim().is_empty() { verdict_line } else { format!("{}\n\n{}", verdict_line, detail) }
            };
            let body = ensure_author_footer(&format!("## Audit Verdict\n\n{}", detail), "auditor");
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("audit-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, body)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            let mut verdict_attrs: Vec<(&str, &str)> = vec![("verdict", verdict), ("phase", phase)];
            if let Some(rc) = root_cause_attr { verdict_attrs.push(rc); }
            // Spec size (best-effort): parsed from the posted plan's Effort line so
            // rounds/rework can be normalized by size in trend analysis.
            let sp = if verdict == "success" { parse_story_points(issue) } else { None };
            let sp_str = sp.map(|pts| pts.to_string());
            if let Some(s) = &sp_str {
                verdict_attrs.push(("storyPoints", s.as_str()));
                println!("SPEC SIZE RECORDED: {} story points", s);
            } else if verdict == "success" {
                println!("NOTE: no 'Effort: N story points' line found in the ## Triage Plan comment — spec size not recorded for trend normalization");
            }
            append_event_attrs(issue, "audit.verdict", &a.actor, phase,
                if verdict == "success" { "passed" } else { "failed" },
                reason, &verdict_attrs)?;
            // Post any pending timeline-comment drafts (a restart's authored
            // `fix-plan.md`, ...) BEFORE the destination
            // `phase.started` is appended below. The plan-comment decision counts
            // prior `implementation` `phase.started` entries to stamp
            // `## Fix Plan (round N)`; flushing AFTER the destination entry
            // double-counted it and stamped an off-by-one round (#2974). Mirror the
            // `transition` handler's ordering.
            post_pending_comments(issue, &a.actor, "audit", None, None)?;
            // The verdict IS the decision — drive the audit → post-audit handoff.
            // The post-audit phase is where the pipeline's self-improvement + the gate
            // merge run: the Curator records the durable lesson (record-improvement),
            // the specialists' pipeline edits are committed with the product-doc sync,
            // and the product docs are synced. The RECORDED verdict (success, or
            // restart + target phase — stamped on the `audit.verdict` event above and
            // in the Audit Verdict comment) tells the Orchestrator where the post-audit
            // exits to once the specialists have run: `transition post-audit →
            // cleanup` on success, or `transition post-audit → <phase>` on a restart.
            swap_phase_label(issue, Phase::Audit, Phase::PostAudit)?;
            append_event(issue, "transition", &a.actor, "post-audit", "success", "audit -> post-audit (audit verdict recorded)")?;
            append_event_attrs(issue, "phase.completed", &a.actor, "audit", "success", "completed audit", &[("phase", "audit"), ("to", "post-audit")])?;
            append_event_attrs(issue, "phase.started", &a.actor, "post-audit", "success", "started post-audit", &[("phase", "post-audit"), ("from", "audit")])?;
            if verdict == "success" {
                println!("AUDIT PASS -> POST-AUDIT (auto): #{} entered post-audit", issue);
            } else if let Some(to) = restart_to {
                println!("AUDIT RESTART -> POST-AUDIT (auto): #{} entered post-audit (recorded target: {})", issue, to.as_str());
            }
            println!("AUDIT RECORDED: {} on #{}", verdict, issue);
        }
        "upload-evidence" => {
            // Uploads a screenshot to GitHub as a `user-attachments` asset via the
            // `gh-image` extension and prints the resulting
            // `https://github.com/user-attachments/...` URL for the tester to embed in
            // the SINGLE `## Tests Runs` comment. Nothing is written to the repo, so
            // evidence never bloats `main` or the spec branch. Upload-ONLY: no comment
            // is posted per upload. Gated to the tester (and orchestrator).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let image = a.image.as_deref().ok_or_else(|| anyhow::anyhow!("upload-evidence requires --image <path>"))?;
            // `--body-file` is accepted for backward-compat (validated to exist) but
            // is no longer required and is never posted.
            if let Some(body_file) = a.body_file.as_deref() {
                let _ = std::fs::read_to_string(body_file)
                    .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_file, e))?;
            }
            if !std::path::Path::new(image).exists() {
                anyhow::bail!("upload-evidence: screenshot not found: {}", image);
            }
            let repo = gh_repo()?;
            // ── Evidence upload: FIX THE PRECEDENCE, NOT THE ERROR TEXT ────────────
            //
            // SIX consecutive live rounds across two specs (#3243 rounds 2–5, #3201
            // rounds 1–2) failed IDENTICALLY at step 0:
            //   `step 0 (get upload token): uploadToken not found on repo page`
            // — and the action then reported the extension as "required", which is
            // FALSE (it is installed) and misdirects the reader to SAML/write access.
            //
            // The mechanism, established by direct test on this host (#3145, then
            // #3144): `gh-image` resolves an upload credential by PRECEDENCE —
            // `--token`, then `GH_SESSION_TOKEN` in the environment, then the
            // browser's cookie store. A STALE ambient `GH_SESSION_TOKEN` therefore
            // SHADOWS a perfectly good signed-in Firefox session, and the extension
            // reports the shadowed failure as if the repo page carried no token.
            // Reproduced both ways in ONE shell: variable present → failure;
            // variable cleared → a live `user-attachments` URL.
            //
            // So the child is spawned with the ambient session credential REMOVED,
            // making the readable browser session authoritative. This is #3144's
            // surviving machine half: stop the stale copy taking PRECEDENCE — never
            // handle, store or print the credential itself.
            //
            // DIAGNOSTICS, not guesswork: a pre-flight asks the extension to validate
            // the credential it would actually use, so a refusal NAMES THE REAL CAUSE
            // (no readable browser session; Chrome/Edge cookies are app-bound-
            // encrypted by design) and never repeats the SAML hint. The blanket
            // "extension is required" text is gone — it was wrong every time.
            // Both calls go through the `gh` port, which owns the GH_SESSION_TOKEN
            // strip (#3144), so this arm holds no spawn of its own (SM-2).
            if !ports().gh.is_simulated() {
                if let Err(e) = ports().gh.raw_unshadowed(&["image", "check-token"]) {
                    let why = e.to_string();
                    let why = if why.trim().is_empty() { "(no output)".to_string() } else { why };
                    anyhow::bail!(
                        "upload-evidence: NO USABLE UPLOAD CREDENTIAL — the evidence channel is unavailable, so NO image URL can be produced.\n\
                         \x20 `gh image check-token` refused: {}\n\
                         \x20 Cause (measured, not inferred): `gh-image` uploads on a credential resolved by PRECEDENCE — \
                         `--token`, then `GH_SESSION_TOKEN`, then a browser session. Any ambient GH_SESSION_TOKEN is stripped \
                         for this call, so the remaining requirement is a GitHub web session the extension can READ BY ITSELF \
                         — on this host a signed-in github.com session in FIREFOX (its cookie store is plaintext). Chrome/Edge \
                         CANNOT supply one: their cookies are app-bound-encrypted BY DESIGN.\n\
                         \x20 This is NOT an extension-presence problem and NOT SAML SSO. Do not retry: a retry costs a round \
                         and cannot change the reading.\n\
                         \x20 PROCEED WITH DOM RECEIPTS. A live `tauri_webview_*` DOM/screenshot receipt, a store-query result, \
                         \x20 or a rendered-geometry measurement satisfies the live policy — the gate accepts them. Record the \
                         \x20 failure ONCE, name it as a blocker on the EVIDENCE CHANNEL, and never fabricate a URL.",
                        why
                    );
                }
            }
            // `gh image` (drogers0/gh-image) prints `![name](https://github.com/user-attachments/...)`.
            // Routed through the `gh` port: the credential strip (#3144's surviving half)
            // is the ADAPTER's, so this phase decision cannot reach a raw spawn (SM-2).
            let out = ports().gh.raw_unshadowed(&["image", image, "--repo", &repo]).map_err(|e| anyhow::anyhow!(
                "gh image failed ({}). See the credential note: the upload route needs a GitHub web session \
                 `gh-image` can read by itself (a signed-in github.com session in FIREFOX); Chrome/Edge cookie \
                 stores are app-bound-encrypted by design and cannot supply one. This is NOT an extension-presence \
                 or SAML-SSO problem. Carry the row on live DOM/store receipts and name this ONCE as a blocker on \
                 the evidence channel — do not retry per round.",
                e
            ))?;
            let url = out
                .split("](").nth(1)
                .and_then(|s| s.split(')').next())
                .filter(|u| u.starts_with("https://"))
                .map(|u| u.to_string())
                .or_else(|| out.split_whitespace().find(|t| t.starts_with("https://")).map(|t| t.to_string()))
                .ok_or_else(|| anyhow::anyhow!("gh image produced no upload URL (output: {})", out))?;
            // Upload-ONLY: the user-attachment URL is printed for the tester to embed
            // in the SINGLE `## Tests Runs` comment (one consolidated verdict comment
            // per round — never a per-screenshot comment).
            println!("EVIDENCE UPLOADED: #{} -> {} ({})", issue, url, image);
            append_event(issue, "upload-evidence", &a.actor, "testing", "success", &format!("uploaded evidence {} for {}", image, issue))?;
        }
        "health" => {
            // Fold-in of pipeline-health.rs
            health_report(a.json)?;
        }
        "trunk-bypass" => {
            // Read-only: "how many commits reached the trunk without arriving through
            // a squash-merged PR?" — the measurement the 2026-11-27/28 direct-commit
            // class made invisible. Never a gate (a hotfix, a rotation and a human's
            // own change are all lawful trunk commits); `--hours` widens the window.
            let hours = a.hours.unwrap_or(TRUNK_BYPASS_WINDOW_HOURS);
            if hours == 0 {
                anyhow::bail!("--hours must be a positive number of hours (got 0)");
            }
            let measured = trunk_bypass_commits(hours);
            if a.json {
                let payload = match &measured {
                    Measured::Unknown(why) => serde_json::json!({
                        "window_hours": hours, "unknown": true, "reason": why,
                    }),
                    Measured::Known(v) => serde_json::json!({
                        "window_hours": hours, "unknown": false, "count": v.len(),
                        "commits": v.iter().map(|c| serde_json::json!({
                            "short": c.short, "author": c.author, "subject": c.subject,
                        })).collect::<Vec<_>>(),
                        "sanctioned_non_pr_writers": ["tests(<feature>): update <path> (tests-commit, Contents API)"],
                        "boundary": "detects ACCIDENTAL bypass (no squash-merge `(#N)` suffix); a spoofed suffix is invisible by design — the permission map is the control against evasion",
                    }),
                };
                println!("{}", serde_json::to_string_pretty(&payload)?);
            } else {
                match &measured {
                    Measured::Unknown(why) => println!("TRUNK BYPASS: UNKNOWN — {}", why),
                    Measured::Known(v) if v.is_empty() => println!(
                        "TRUNK BYPASS: none — no commit in the last {}h reached `{}` outside a squash-merged PR ({} is the remote-tracking ref, not the local `main`)",
                        hours, TRUNK_REF, TRUNK_REF
                    ),
                    Measured::Known(v) => {
                        println!(
                            "TRUNK BYPASS: {} commit(s) in the last {}h reached `{}` WITHOUT arriving through a squash-merged PR:",
                            v.len(), hours, TRUNK_REF
                        );
                        for c in v {
                            println!("  {} {} — {}", c.short, c.author, c.subject);
                        }
                        println!(
                            "  Boundary: this detects ACCIDENTAL bypass (a subject lacking the `(#N)` squash suffix). \
A hand-committed change titled to look like a merge is invisible — the permission map, not this \
detector, is the control against evasion. A hotfix or a human's own deliberate commit is LAWFUL: \
this is a measurement, not a verdict."
                        );
                        println!("  Sanctioned non-PR trunk writer by this machine: `tests(<feature>): update <path>` (tests-commit).");
                    }
                }
            }
        }
        "improvement" => {
            // The honest self-improvement signal: acceptance rate (specs not later
            // revised) with an interval + a half-vs-half change test.
            improvement_report(a.json)?;
        }
        "verify" => {
            // Anti-tamper gate: the record is append-only and must never be rewritten.
            verify_integrity(a.json)?;
        }
        "hardening-lock-open-issues" => hardening_lock_open_issues::run(a)?,
        "interaction-limit" => interaction_limit::run(a)?,
        "close-dependabot-prs" => close_dependabot_prs::run(a)?,
        "set-permission" => {
            // The SI-owned writer for `opencode.json` agent permission rules in
            // the V2 ordered `agents.<role>.permissions` array (the rest of the
            // config stays human-owned). Grants/revokes one rule for one role,
            // text-surgically, order-preserving (V2 is last-match-wins). No issue
            // is required — a sandbox gap is pipeline infrastructure, not spec work.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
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
        }
        "human.review" => human_review::run(a)?,
        "dispatch" => {
            // Record the commit a role was dispatched against, BEFORE it runs
            // (#3201): "the role is working" and "the dispatch never started" used
            // to be the same observed state — no verdict, no draft, no file. See
            // `record_dispatch`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            record_dispatch(issue, &a.actor, a)?;
        }
        "dispatch-superseded" => {
            // Declare a recorded dispatch VOID and place the marker in
            // `.opencode/tmp/<issue>/`, so an empty directory means "never started"
            // rather than "maybe running" (#3201). See
            // `record_dispatch_superseded`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            record_dispatch_superseded(issue, &a.actor, a)?;
        }
        "maint-pr-waive" => {
            // Waive the post-audit gate for a spec that owes NO post-audit work of its
            // own (#3201 gate 3). See `waive_maint_pr` — the waiver is DECLARED, not
            // measured, and is refused unless the machine itself measures the
            // product-doc diff EMPTY.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            waive_maint_pr(issue, &a.actor, a)?;
        }
        "maint-pr" => {
            // The post-audit gate merge (replaces the orchestrator's direct
            // `git push origin main`): open ONE `maint/<N>` SPEC MAINT PR off main
            // carrying ALL post-audit paths (the pipeline's own edits + the product
            // docs), FORCE-merge it as the privileged writer (`--admin`, skipping the
            // required check), and record the `maint-pr` event only once it MERGED.
            // See `state-machine.md`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?.as_str().to_string();
            post_audit_maint_pr(issue, &a.actor, &phase, a.title.as_deref(), a.body_file.as_deref())?;
        }
        "land-machine-pr" => {
            // The REVIEWED machine landing: stages ONLY a declared path set, merges
            // only on a green required check with the specific legs actually run, and
            // verifies the PR's STATE. No spec branch, no phase, no `--admin`.
            // See `land_machine_pr` and `state-machine.md`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            // NOT a spec phase: the machine is not a spec. `machine` is an honest
            // value for the event's `phase` field rather than a borrowed spec phase.
            land_machine_pr(&a.actor, "machine", a)?;
        }
        "sync-spec-branch" => {
            // Spec branch ⇄ trunk sync (#3198): the trunk advanced under a live spec
            // branch, so its PR is CONFLICTING. No agent's sandbox grants `git
            // merge`, and grants are restart-inert — the machine performs the merge
            // itself (throwaway worktree, merge commit, abort-and-report on
            // conflict). See `sync_spec_branch`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            sync_spec_branch(issue)?;
        }
        "align-root" => {
            // Put the repo root ON the spec tip so `implementation → testing` can
            // pass its serving-currency guard (G-052). The Orchestrator holds no
            // `git checkout` grant, so the machine performs the safe move itself:
            // refuse if any uncommitted path would be overwritten, never `-f`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            align_root(issue, &a.actor)?;
        }
        other => anyhow::bail!("unknown action: {}", other),
    }
    Ok(())
}

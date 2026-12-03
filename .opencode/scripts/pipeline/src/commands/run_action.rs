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
        "audit" => audit::run(a)?,
        "audit-record" => audit_record::run(a)?,
        "upload-evidence" => upload_evidence::run(a)?,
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

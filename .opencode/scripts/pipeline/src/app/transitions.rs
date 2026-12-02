//! The transition flow — phase labels, plan assembly, project status sync, and
//! the tests-commit root-checkout follow-up.

use crate::prelude::*;


/// Swap an issue's phase label from `from` to `to` (removes the source label,
/// adds the target label, keeping any non-phase labels).
pub(crate) fn swap_phase_label(issue: u32, from: Phase, to: Phase) -> anyhow::Result<()> {
    let issue_str = issue.to_string();
    let from_label = phase_label(from);
    let to_label = phase_label(to);
    let mut edit_args: Vec<&str> = vec!["issue", "edit", &issue_str, "--add-label", &to_label];
    if from_label != to_label {
        edit_args.push("--remove-label");
        edit_args.push(&from_label);
    }
    run_gh(&edit_args)?;
    Ok(())
}


pub(crate) fn current_phase(issue: u32) -> anyhow::Result<Phase> {
    match get_issue(issue)? {
        Some(issue) => {
            for label in &issue.labels {
                if let Some(p) = phase_from_label(&label.name) {
                    return Ok(p);
                }
            }
            Ok(Phase::Backlog)
        }
        None => Ok(Phase::Backlog),
    }
}


/// Find the open issue that is the Implementation Plan **for feature `issue`**.
/// Single-issue model: the plan is a `## Triage Plan` comment on the feature
/// issue — NO separate plan issue is created — so this always returns `None`.
/// Kept as a legacy fallback only (pre-refactor specs that still carry a plan
/// issue retain evidence resolution); new specs never have one.
pub(crate) fn find_impl_plan(issue: u32) -> Option<u32> {
    let _ = issue;
    None
}


/// Assemble the plan at the `triage → implementation` transition into the
/// `## Triage Plan` timeline-comment draft (`.opencode/tmp/<issue>/triage-plan.md`),
/// which the transition's `post_pending_comments` then auto-posts ON the feature
/// issue. Single-issue model: no separate Implementation Plan issue is created —
/// the feature issue is the only issue per spec and carries the plan as a comment.
/// Returns `Some(())` when the draft was written (idempotent).
pub(crate) fn assemble_impl_plan(issue: u32, actor: &str) -> anyhow::Result<Option<()>> {
    let a2a_path = triage_a2a_path(issue)?;
    let a2a = std::fs::read_to_string(&a2a_path)
        .map_err(|_| anyhow::anyhow!("A2A file missing at {} — run triage-init (or transition intake→triage) first", a2a_path.display()))?;
    let title = get_issue(issue)?
        .map(|i| i.title)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| anyhow::anyhow!("cannot resolve the title of #{}", issue))?;
    let mut body = seed_triage_plan_body(&title)?
        .replace("#<TBD>", &format!("#{}", issue))
        .replace("{{issue}}", &issue.to_string())
        .replace("<issue>", &issue.to_string());
    let mut filled: Vec<String> = Vec::new();
    for key in PLAN_KEYS {
        let content = section(&a2a, plan_heading(key));
        if !content.trim().is_empty() {
            body = replace_section(&body, key, &content.trim_end())?;
            filled.push(key.to_string());
        }
    }
    // The `## Triage Plan` timeline draft must carry the agent footer (anti-spoofing).
    if !body.to_lowercase().contains("*authored by") {
        body.push_str("\n\n*Authored by Orchestrator*");
    }
    let draft_dir = project_root()?.join(".opencode").join("tmp").join(issue.to_string());
    std::fs::create_dir_all(&draft_dir)?;
    let draft = draft_dir.join("triage-plan.md");
    std::fs::write(&draft, &body)?;
    let filled_note = if filled.is_empty() { "none".to_string() } else { filled.join(", ") };
    println!("TRIAGE PLAN DRAFTED: {} (sections: {})", draft.display(), filled_note);
    append_event(issue, "assemble-plan", actor, "implementation", "success", &format!("triage plan drafted (sections: {})", filled_note))?;
    Ok(Some(()))
}



/// GitHub project (v2) Status sync (PO feedback, #2688): alongside the phase labels,
/// mirror the issue's phase onto the configured project's Status single-select field
/// (Backlog → Planning → Coding → E2E → Reviewing; `done` stays at `Reviewing` —
/// awaiting human review — and only `canceled` reaches `Done`). The issue is added to the
/// project on first sync if it is not already there. **Best-effort and fail-safe:** any
/// failure (no project access, missing item, an unsupported mock) is recorded as a
/// `state_machine.failure` event and logged as a `[project-status]` note, but is never
/// fatal to the create/transition/close it runs alongside. The issue stays OPEN on
/// `done` (manual human close) with Status "Reviewing"; only `canceled` becomes "Done".
///
/// **Every id is passed with `-f` (raw string), never `-F`** (#3071): `gh` coerces an
/// all-digit `-F` value to an Int, and GitHub rejects an Int against a GraphQL `String!`
/// variable (`Could not coerce value 98236657 to String`). The `canceled` option
/// id (`98236657`) is all digits, so `-F o=…` failed the whole canceled leg silently; `-f`
/// sends the value as a raw string and the mutation is accepted.
pub(crate) fn sync_project_status(issue: u32, phase: &str) -> anyhow::Result<()> {
    match sync_project_status_inner(issue, phase) {
        Ok(()) => Ok(()),
        Err(e) => {
            // Best-effort, never fatal — but never SILENT either (#3071): a failed
            // sync is recorded in the event log so a stalled Status transition is
            // visible in the log/metrics instead of vanishing into a println.
            let reason = e.to_string();
            let _ = append_event_attrs(
                issue,
                "state_machine.failure",
                "pipeline-state",
                phase,
                "failure",
                &format!("project-status sync failed ({}): {}", phase, reason),
                &[("site", "sync-project-status"), ("phase", phase), ("reason", reason.as_str())],
            );
            println!("[project-status] #{} → '{}' sync failed ({}) — skipping", issue, phase, reason);
            Ok(())
        }
    }
}


/// The fallible body of `sync_project_status`. Every failure returns `Err` so the
/// caller can record it; the only `Ok` early-returns are the legitimate no-ops
/// (no project configured / no Status mapping for the phase).
pub(crate) fn sync_project_status_inner(issue: u32, phase: &str) -> anyhow::Result<()> {
    let cfg = load_config()?;
    let project = match cfg.project.as_ref() {
        Some(p) => p,
        None => return Ok(()), // no project configured — status sync is a no-op
    };
    let entry = match project.phases.get(phase) {
        Some(e) => e,
        None => return Ok(()), // no Status mapping for this phase — skip
    };
    let owner_repo = gh_repo()?;
    // Resolve the issue's GraphQL node id (REST exposes it as `node_id`).
    let node_id = run_gh(&["api", &format!("repos/{}/issues/{}", owner_repo, issue), "--jq", ".node_id"])?
        .trim()
        .to_string();
    if node_id.is_empty() {
        anyhow::bail!("empty node_id for #{}", issue);
    }

    // Find the project item for this issue. `-f` (raw string) for every variable —
    // see the `-F` coercion note on `sync_project_status`.
    let q_find = "query($p:ID!){ node(id:$p){ ... on ProjectV2 { items(first:100){ nodes{ id content{ ... on Issue { number } } } } } } }";
    let find = run_gh(&["api", "graphql", "-f", &format!("query={}", q_find), "-f", &format!("p={}", project.id)])?;
    let item_id: String = serde_json::from_str::<serde_json::Value>(&find)
        .ok()
        .and_then(|v| v["data"]["node"]["items"]["nodes"]
            .as_array()
            .and_then(|a| a.iter()
                .find(|it| it["content"]["number"].as_i64() == Some(issue as i64))
                .and_then(|it| it["id"].as_str().map(|s| s.to_string()))))
        .unwrap_or_default();

    // Not in the project yet — add it, then capture the new item id.
    let item_id = if item_id.is_empty() {
        let q_add = "mutation($p:ID!,$c:ID!){ addProjectV2ItemById(input:{projectId:$p,contentId:$c}){ item{ id } } }";
        let s = run_gh(&["api", "graphql", "-f", &format!("query={}", q_add), "-f", &format!("p={}", project.id), "-f", &format!("c={}", node_id)])?;
        serde_json::from_str::<serde_json::Value>(&s)
            .ok()
            .and_then(|v| v["data"]["addProjectV2ItemById"]["item"]["id"].as_str().map(|x| x.to_string()))
            .unwrap_or_default()
    } else {
        item_id
    };
    if item_id.is_empty() {
        anyhow::bail!("no project item id for #{}", issue);
    }

    // Set the Status field to the phase's option.
    let q_upd = "mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){ updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){ projectV2Item{ id } } }";
    run_gh(&["api", "graphql", "-f", &format!("query={}", q_upd), "-f", &format!("p={}", project.id), "-f", &format!("i={}", item_id), "-f", &format!("f={}", project.status_field_id), "-f", &format!("o={}", entry.option_id)])?;
    println!("[project-status] #{} → Status '{}'", issue, entry.status);
    Ok(())
}


/// Extract the feature issue number from an impl-plan's title
/// (`Implementation Plan #<N> — …` or `Implementation Plan #<N> - …`) so the
/// manual `generate-work` can build a correct spec branch reference
/// (`spec/<feature>`, not `spec/<plan>`). Parses the leading digits directly —
/// robust to both dash styles and to hyphens inside the feature name.
pub(crate) fn plan_feature(plan_issue: u32) -> Option<u32> {
    let title = get_issue(plan_issue).ok().flatten().map(|i| i.title)?;
    let rest = title.strip_prefix("Implementation Plan #")?;
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { digits.parse().ok() }
}


/// Return `bytes` with CRLF (`\r\n`) normalized to LF (`\n`) when the content is
/// TEXT, or the bytes unchanged when it is BINARY.
///
/// WHY: `persist_tests` writes the RAW working-tree bytes to `main` through the
/// GitHub Contents API, which bypasses git's clean filter. On a Windows checkout
/// (`core.autocrlf` set globally) the working tree materialises CRLF, while every
/// commit made through git stores LF (the clean filter normalizes CRLF→LF on
/// `git add`/`commit`). Without this normalization a `tests-commit` write puts CRLF
/// blobs on `main` for text that the spec branch stores as LF, and `sync-spec-branch`
/// then reports a CONFLICT on files that are byte-identical modulo CR — a whole-file
/// EOL artefact, never a content difference (#3145). Normalizing here makes the
/// Contents-API write equivalent to what git itself would have stored.
///
/// Heuristic (small + conservative): a file is TEXT unless its first 8 KiB contain a
/// NUL byte — the classic binary sniff. Binary content is returned byte-exact. Only
/// the CRLF pair is collapsed (a lone CR is preserved), matching git's own
/// `crlf_to_git` clean filter.
pub(crate) fn normalize_line_endings(bytes: Vec<u8>) -> Vec<u8> {
    let sniff_len = bytes.len().min(8192);
    if bytes[..sniff_len].contains(&0u8) {
        return bytes;
    }
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' && bytes.get(i + 1) == Some(&b'\n') {
            out.push(b'\n');
            i += 2;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    out
}


/// Which of the suite's repo-relative paths the repository's OWN ignore rules exclude.
///
/// THE DEFECT THIS CLOSES (#3237). The machine persists suite files through the GitHub
/// Contents API, which never consults git — so `tests-commit` walked the feature directory
/// and published whatever it found, `.gitignore` or not. Measured: three ~2 MB
/// `console.log` llama.cpp transcripts under
/// `.opencode/tests/companion/kv-cache/verify/<arm>/` (correctly covered by the repo's
/// `*.log`) were committed to `main` while the SAME action's local-sync leg then reported
/// `git add … failed: The following paths are ignored` — the rules were visible to git and
/// bypassed by the action's own directory walk.
///
/// The persisted set must therefore be the set `git add` would accept, so the question is
/// asked OF GIT (`check-ignore`) rather than re-implemented here: a second copy of git's
/// ignore semantics would drift, and a drifted predicate silently changes what ships.
///
/// THREE STATES, never two (G-523): exit `0` = at least one path is ignored (stdout names
/// them), exit `1` = a MEASURED ZERO (the rules exclude none of them), anything else (a
/// signal kill reports `-1`) = the question could not be answered. "Could not ask" must
/// never read as "nothing is ignored" — that collapse is precisely the bug — so it is an
/// `Err` the caller fails closed on, naming the failed step.
///
/// Paths are BATCHED: `check-ignore` is invoked once per chunk, because a fixture-heavy
/// suite can exceed the platform's argv limit, and a truncated argv would silently leave
/// the tail of the set unmeasured.
pub(crate) fn git_ignored_paths(root: &Path, rel_paths: &[String]) -> anyhow::Result<Vec<String>> {
    const CHUNK: usize = 200;
    let mut ignored: Vec<String> = Vec::new();
    for chunk in rel_paths.chunks(CHUNK) {
        let mut owned: Vec<String> = vec![
            "-C".to_string(),
            root.to_string_lossy().to_string(),
            "check-ignore".to_string(),
            "--".to_string(),
        ];
        owned.extend(chunk.iter().cloned());
        let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
        let (code, out, err) = run_cmd_exit("git", &refs).map_err(|e| {
            anyhow::anyhow!("`git check-ignore` could not be run ({}), so the persistable suite set is UNKNOWN", e)
        })?;
        match code {
            0 => {
                for line in out.lines() {
                    let p = line.trim().replace('\\', "/");
                    if !p.is_empty() && !ignored.iter().any(|i| *i == p) {
                        ignored.push(p);
                    }
                }
            }
            // 1 = a MEASURED ZERO: the repository's rules exclude none of these paths.
            1 => {}
            other => anyhow::bail!(
                "`git check-ignore` exited {} ({}), so whether the repository excludes these suite paths is UNKNOWN — refusing to persist rather than committing files the repo excludes",
                other,
                err.trim()
            ),
        }
    }
    Ok(ignored)
}


/// G-200: reconcile the ROOT checkout after a `tests-commit` write to
/// `origin/main` (Contents API) so a later branch switch does not abort on the
/// now-persisted suite files. The served root is frequently on `spec/<N>` during
/// testing (not `main`), so this is NOT limited to `main`.
///
/// SAFETY (deliberately narrow; never discards work; no-op in mock mode so the
/// harness never mutates the real repo; no-op in a linked worktree — this is a
/// root-checkout concern only):
///
/// - **on `main`**: fetch, then `--mixed` reset onto `origin/main` — HEAD + index
///   move, working tree preserved — but ONLY when local `main` is
///   fast-forwardable to `origin/main`, so no local commits are ever discarded.
///   The just-persisted suite files (content now equals `origin/main`) become
///   clean and unrelated uncommitted work survives.
/// - **on any other branch** (typically the served `spec/<N>`): STAGE the
///   just-persisted paths (`git add`) so their content equals `origin/main`. HEAD
///   is untouched, so serving-currency (`root HEAD == spec tip`,
///   `serving_currency_ok`) is preserved; the staged entries clear on the next
///   `git checkout`. This removes the "untracked/modified would be overwritten"
///   block the final switch back to `main` hit.
pub(crate) fn sync_root_checkout_after_tests_commit(paths: &[std::path::PathBuf]) -> anyhow::Result<()> {
    if ports().git.is_simulated() {
        return Ok(());
    }
    let root = project_root()?;
    // Linked worktrees carry a `.git` FILE; only the root checkout has a `.git`
    // dir. Never touch a worktree's refs from here.
    if root.join(".git").is_file() {
        return Ok(());
    }
    let _ = run_cmd("git", &["fetch", "origin", "main"]);
    let branch = run_cmd("git", &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap_or_default();
    let branch = branch.trim().to_string();
    if branch == "main" {
        if run_cmd("git", &["merge-base", "--is-ancestor", "main", "origin/main"]).is_err() {
            println!("NOTE: local `main` has commits not on origin/main — leaving the ref untouched");
            return Ok(());
        }
        run_cmd("git", &["reset", "--mixed", "origin/main"])?;
        println!("SYNCED: local `main` fast-forwarded to origin/main (working tree preserved)");
        return Ok(());
    }
    if paths.is_empty() {
        return Ok(());
    }
    // Stage the persisted paths by ABSOLUTE path (CWD-independent). `--` guards
    // against a path being read as an option.
    let mut owned: Vec<String> = vec!["add".to_string(), "--".to_string()];
    for path in paths {
        if path.exists() {
            owned.push(path.to_string_lossy().to_string());
        }
    }
    if owned.len() <= 2 {
        return Ok(());
    }
    let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
    run_cmd("git", &refs)?;
    println!(
        "STAGED: reconciled {} persisted suite path(s) on '{}' (HEAD untouched; clears on next checkout)",
        refs.len() - 2,
        branch
    );
    Ok(())
}


/// Seed the Implementation Plan issue body from the triage-plan template when the
/// orchestrator creates an impl-plan without a
/// `--body-file`. Substitutes the title and a backlog marker; the `<issue>`
/// placeholder cannot be filled until the issue number is known, so it is patched
/// by the caller after creation.
pub(crate) fn seed_triage_plan_body(title: &str) -> anyhow::Result<String> {
    let root = project_root()?;
    let path = root.join("docs").join("agentic-pipeline").join("templates").join("triage-plan-template.md");
    let raw = std::fs::read_to_string(&path).map_err(|_| {
        anyhow::anyhow!("triage template not found — create docs/agentic-pipeline/templates/triage-plan-template.md")
    })?;
    // The template line is `> Backlog: #<backlog>`. Replace the WHOLE token (with
    // its leading `#`) so the final plan reads `> Backlog: #<issue>` — a single
    // hash that `find_impl_plan`'s body marker can match.
    Ok(raw
        .replace("{{title}}", title)
        .replace("<title>", title)
        .replace("#<backlog>", "#<TBD>")
        .replace("{{backlog}}", "#<TBD>")
        .replace("<backlog>", "#<TBD>"))
}

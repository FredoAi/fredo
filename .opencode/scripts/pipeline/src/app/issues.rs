//! Issue reads and writes (`gh issue`) plus the trusted-author rules.

use crate::prelude::*;


/// Parse the parent spec number from an issue body's `Parent: Implementation Plan #N`
/// line (dev sub-issues and tester issues all carry it).
pub(crate) fn parent_spec(issue: u32) -> anyhow::Result<u32> {
    let body = run_gh(&["issue", "view", &issue.to_string(), "--json", "body", "--jq", ".body"])?;
    for line in body.lines() {
        let t = line.trim();
        let lower = t.to_ascii_lowercase();
        if !lower.starts_with("parent:") { continue; }
        if let Some(plan) = lower.find("implementation plan") {
            let rest = &t[plan + "implementation plan".len()..];
            for tok in rest.split(|c: char| !c.is_ascii_digit()) {
                if !tok.is_empty() {
                    if let Ok(n) = tok.parse::<u32>() {
                        return Ok(n);
                    }
                }
            }
        }
    }
    anyhow::bail!("no 'Parent: Implementation Plan #N' reference found in #{}", issue)
}


/// Resolve the base branch for sub-issue work: the spec integration branch
/// `spec/<parent>` when the issue references a parent, otherwise `main`.
///
/// Returns `(remote-tracking ref, resolved commit sha)` so `create-worktree`
/// always checks out the freshest pushed tip AND reports the exact commit it
/// handed over. The local `spec/<N>` branch ref lags the remote whenever the
/// branch was created before the developer pushed (evidence uploads and dev
/// pushes land on the remote only) — checking out the local ref silently produces
/// a stale-base worktree (G-031: #2728, #2743).
///
/// A stale **remote-tracking** ref (`origin/spec/<N>` not refreshed since the last
/// push) is just as harmful: the developer got a worktree at the stale tip and its
/// push was rejected. The action therefore runs `git fetch origin` (bounded by
/// `run_cmd`'s command timeout) BEFORE it resolves the ref, then reports the
/// post-fetch commit sha.
pub(crate) fn resolve_base(issue: u32) -> anyhow::Result<(String, String)> {
    // The developer works directly on the FEATURE issue (sub-issues were removed).
    // If the issue references a plan (a legacy sub-issue), map plan → feature;
    // otherwise the issue IS the feature and its branch is `spec/<issue>`.
    let branch = match parent_spec(issue) {
        Ok(plan) => {
            // The sub-issue references the PLAN; the integration branch is named
            // after the FEATURE — map plan → feature (falling back to the plan
            // number) so `spec/<feature>` resolves instead of a phantom `spec/<plan>`.
            format!("spec/{}", plan_feature(plan).unwrap_or(plan))
        }
        Err(_) => format!("spec/{}", issue),
    };
    // Refresh the remote-tracking refs BEFORE resolving (both bounded). Without the
    // full `fetch origin`, a remote-tracking `origin/spec/<N>` that predates the
    // developer's push is handed out as the worktree base — the stale-base defect
    // that produced a rejected push and a lineage repair.
    let _ = run_cmd("git", &["fetch", "origin"]);
    let _ = run_cmd("git", &["fetch", "origin", &branch]);
    let base = format!("origin/{}", branch);
    let commit = run_cmd("git", &["rev-parse", &base])
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    Ok((base, commit))
}


/// Upsert a file (base64 content) on `branch` via the Contents API.
pub(crate) fn upsert_file(repo: &str, branch: &str, path: &str, content_b64: &str, message: &str) -> anyhow::Result<()> {
    let url = format!("repos/{}/contents/{}", repo, path);
    // The Contents API is eventually consistent: a PUT that lands immediately
    // after a previous commit on the same branch can race a stale tip and fail
    // with HTTP 409 ("Update is not a fast forward" / sha conflict). Re-read the
    // file sha and retry the PUT a bounded number of times (observed on #2743 —
    // back-to-back upload-evidence calls: 2 of 5 landed, 3 hit 409).
    for attempt in 0..3 {
        let existing = gh_api_raw_opt(&[format!("{}?ref={}", url, branch)])?;
        let sha = existing
            .and_then(|v| serde_json::from_str::<serde_json::Value>(&v).ok())
            .and_then(|v| v["sha"].as_str().map(|s| s.to_string()));
        let mut payload = serde_json::json!({ "message": message, "content": content_b64, "branch": branch });
        if let Some(s) = sha {
            payload["sha"] = serde_json::Value::String(s);
        }
        let tmp = project_root()?.join(".opencode").join("tmp").join(format!("content-{}.json", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(tmp.parent().unwrap())?;
        std::fs::write(&tmp, serde_json::to_string(&payload)?)?;
        let put = gh_api_raw(&["-X".to_string(), "PUT".to_string(), url.clone(), "--input".to_string(), tmp.to_str().unwrap().to_string()]);
        let _ = std::fs::remove_file(&tmp);
        match put {
            Ok(_) => return Ok(()),
            Err(e) => {
                let msg = format!("{}", e);
                if msg.contains("409") && attempt < 2 {
                    std::thread::sleep(std::time::Duration::from_millis(2000 * (attempt + 1)));
                    continue;
                }
                return Err(e);
            }
        }
    }
    unreachable!("bounded retry loop exits by return")
}


#[derive(Deserialize)]
pub(crate) struct GhLabel {
    pub(crate) name: String,
}


#[derive(Deserialize)]
pub(crate) struct GhIssue {
    pub(crate) labels: Vec<GhLabel>,
    /// GitHub's `OPEN`/`CLOSED` state. `done` is a LABEL on an OPEN issue (it waits
    /// for the human close); `canceled` is a CLOSED issue. `edit-issue` needs both
    /// to refuse a closed spec, so the state is read alongside the labels.
    #[serde(default)]
    pub(crate) state: String,
    #[serde(default)]
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) body: String,
}


pub(crate) fn get_issue(issue: u32) -> anyhow::Result<Option<GhIssue>> {
    let json = run_gh(&[
        "issue", "view", &issue.to_string(), "--json", "state,labels,title,body",
    ])?;
    Ok(serde_json::from_str(&json).ok())
}


/// Trusted (write-capable) comment-author roles. The pipeline's own posting
/// principal appears as `OWNER`/`MEMBER`/`COLLABORATOR` (the maintainer token) or
/// `BOT`/`MANNEQUIN` (a GitHub App / org integration) — all trusted. Untrusted
/// roles (`NONE`/`CONTRIBUTOR`/`FIRST_TIME_CONTRIBUTOR`/`FIRST_TIMER`) are
/// excluded from every context/verdict read path (AC5 / REQ-05).
pub(crate) const TRUSTED_COMMENT_ROLES: &[&str] = &["OWNER", "MEMBER", "COLLABORATOR", "BOT", "MANNEQUIN"];


pub(crate) fn is_trusted_comment_author(assoc: &str) -> bool {
    TRUSTED_COMMENT_ROLES.contains(&assoc)
}


/// Comment-author flagging dedupe. The trusted-author filter surfaces a `guard.fired`
/// event + printed note per UNIQUE flagged comment body per issue so a single
/// flagged comment (read from several verdict/context paths in one invocation)
/// is not recorded repeatedly.
pub(crate) static FLAGGED_COMMENTS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();


pub(crate) fn flagged_comments_set() -> &'static Mutex<HashSet<String>> {
    FLAGGED_COMMENTS.get_or_init(|| Mutex::new(HashSet::new()))
}


/// The trusted-author comment funnel (ST-4 / AC5): returns comment BODIES for
/// every read path (audit/cleanup gates, orchestration snapshot) but ONLY those
/// authored by a write-capable role. Untrusted comments are excluded AND surfaced
/// via `flag_untrusted_comments` so no comment is silently fed to agent context.
pub(crate) fn get_issue_comments(issue: u32) -> Vec<String> {
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    comments
        .iter()
        .filter_map(|c| c.get("body").and_then(|b| b.as_str()).map(String::from))
        .collect()
}


/// G2 housekeeping: cap `.opencode/logs` (a runaway stdout once reached 2.87 GB and
/// dominated disk/scan cost). Deletes `.log` files older than 7 days or larger than
/// 200 MB. Best-effort — pruning is hygiene, never a gate.
pub(crate) fn prune_logs() {
    let Ok(root) = project_root() else { return; };
    let logs = root.join(".opencode").join("logs");
    let Ok(entries) = std::fs::read_dir(&logs) else { return; };
    let cutoff = std::time::SystemTime::now()
        .checked_sub(std::time::Duration::from_secs(7 * 24 * 3600));
    const MAX_LOG_BYTES: u64 = 200 * 1024 * 1024;
    let mut removed = 0u32;
    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(md) = entry.metadata() else { continue };
        if !md.is_file() { continue; }
        let is_log = p.extension().map(|e| e.eq_ignore_ascii_case("log")).unwrap_or(false);
        if !is_log { continue; }
        let old = match (md.modified(), cutoff) {
            (Ok(m), Some(c)) => m < c,
            _ => false,
        };
        if old || md.len() > MAX_LOG_BYTES {
            if std::fs::remove_file(&p).is_ok() { removed += 1; }
        }
    }
    if removed > 0 {
        println!("PRUNED LOGS: {} file(s) (older than 7d or >200MB)", removed);
    }
}

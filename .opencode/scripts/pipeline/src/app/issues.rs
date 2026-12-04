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


/// The outcome of an [`upsert_file_if_changed`] call.
pub(crate) enum UpsertOutcome {
    /// The remote copy already equals the local content — NO PUT was issued and
    /// NO commit was created.
    Unchanged,
    /// A PUT was issued (the file was created, or its bytes differ from the
    /// remote copy).
    Written,
}


/// Decode the base64 `content` of a Contents-API GET payload into the remote
/// bytes used as the comparison operand.
///
/// Returns `None` when the payload CANNOT be compared — a missing `content`
/// field, an EMPTY `content`, a present-but-non-`base64` `encoding` (GitHub
/// reports `"encoding": "none"` with an empty `content` for a file over 1 MB),
/// or a base64 decode failure. A `None` is a fail-SAFE "cannot compare ⇒ WRITE":
/// it must never be read as "unchanged".
///
/// An ABSENT `encoding` field is treated as comparable (the `content` still has
/// to decode): GitHub's documented response always carries `"encoding":
/// "base64"` for an inlinable file, so an absent field is a payload the model
/// does not attribute a non-base64 meaning to.
fn remote_content_bytes(v: &serde_json::Value) -> Option<Vec<u8>> {
    let encoding = v.get("encoding").and_then(|e| e.as_str());
    if encoding.is_some() && encoding != Some("base64") {
        return None;
    }
    let b64 = v.get("content").and_then(|c| c.as_str())?;
    // GitHub wraps the base64 body at ~60 columns with newlines; the STANDARD
    // engine rejects embedded whitespace, so strip it before decoding.
    let cleaned: String = b64.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.is_empty() {
        return None;
    }
    base64::engine::general_purpose::STANDARD.decode(cleaned.as_bytes()).ok()
}


/// Upsert `content` to `path` on `branch` via the Contents API, writing ONLY when
/// the remote copy differs. `content` is the caller's LF-normalized bytes.
///
/// The GET is BOTH the comparison operand and the source of the PUT's `sha`, so
/// the `Unchanged` case costs exactly ONE request (the GET) — no PUT and no
/// commit. The comparison is fail-SAFE: a remote copy that is missing (404),
/// empty, non-base64, or carries an `encoding` other than `base64` cannot be
/// compared, and an uncomparable copy is always WRITTEN (never a silent skip).
///
/// The Contents API is eventually consistent: a PUT that lands immediately after
/// a previous commit on the same branch can race a stale tip and fail with HTTP
/// 409 ("Update is not a fast forward" / sha conflict). Each attempt re-GETs and
/// re-decides; the loop is bounded at 3 attempts (observed on #2743 —
/// back-to-back upload-evidence calls: 2 of 5 landed, 3 hit 409).
pub(crate) fn upsert_file_if_changed(
    repo: &str, branch: &str, path: &str, content: &[u8], message: &str,
) -> anyhow::Result<UpsertOutcome> {
    let url = format!("repos/{}/contents/{}", repo, path);
    let content_b64 = base64::engine::general_purpose::STANDARD.encode(content);
    for attempt in 0..3 {
        let existing = gh_api_raw_opt(&[format!("{}?ref={}", url, branch)])?;
        let parsed = existing
            .as_deref()
            .and_then(|v| serde_json::from_str::<serde_json::Value>(v).ok());
        // `sha` updates an existing file; it is absent for a create.
        let sha = parsed.as_ref().and_then(|v| v["sha"].as_str().map(|s| s.to_string()));
        // The comparison operand. `None` = cannot compare ⇒ fall through to the PUT.
        if let Some(remote) = parsed.as_ref().and_then(remote_content_bytes) {
            if remote == content {
                return Ok(UpsertOutcome::Unchanged);
            }
        }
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
            Ok(_) => return Ok(UpsertOutcome::Written),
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


/// `create-issue` — moved VERBATIM out of the dispatcher (ST-4 / AC2). The command
/// module applies the actor gate; this is the flow body.
pub(crate) fn create_issue_flow(a: &ActionArgs) -> anyhow::Result<()> {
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
    Ok(())
}


/// `edit-issue` — moved VERBATIM out of the dispatcher (ST-4 / AC2).
pub(crate) fn edit_issue_flow(a: &ActionArgs) -> anyhow::Result<()> {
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
    Ok(())
}

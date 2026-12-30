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
    /// GitHub's `OPEN`/`CLOSED` state. Phase is NOT derived from labels (#3590); it
    /// comes from the event log. `edit-issue` uses the state (with the phase) to
    /// refuse a closed spec: `canceled` is a CLOSED issue.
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


/// Render a config-ORDER, `prefix:`-prefixed allowed list for a refusal message —
/// e.g. `area:pipeline, area:telemetry, …` / `feature:backlog-classification`. The
/// message renders FROM config, so it can never drift from the predicate that
/// enforces it (the closed-vocabulary NFR of #3591).
fn render_label_list(prefix: &str, slugs: &[String]) -> String {
    slugs.iter().map(|s| format!("{}:{}", prefix, s)).collect::<Vec<_>>().join(", ")
}


/// Read the created issue's NATIVE Issue Type back through `gh api` (R-1.4/R-1.5)
/// and render the observed value for the mismatch literal: the native name, the
/// literal `null` (a present-but-null `type`), or the literal `absent` (the `type`
/// key is missing). Any failure to perform the read renders `unreadable` — an
/// extension beyond R-1.4's three arms, kept LOUD rather than silent.
fn read_issued_native_type(repo: &str, n: u32) -> String {
    let raw = match run_gh(&["api", &format!("repos/{}/issues/{}", repo, n)]) {
        Ok(s) => s,
        Err(_) => return "unreadable".to_string(),
    };
    let v: serde_json::Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return "unreadable".to_string(),
    };
    match v.get("type") {
        None => "absent".to_string(),
        Some(serde_json::Value::Null) => "null".to_string(),
        Some(t) => t.get("name").and_then(|x| x.as_str()).map(|s| s.to_string()).unwrap_or_else(|| "absent".to_string()),
    }
}


/// `create-issue` — the Product Owner's intake seam. Sets the created issue's NATIVE
/// GitHub Issue Type (#3591 AC1), applies exactly one `area:*` label plus any
/// supplied `feature:*` labels (AC2) and the `revision:fix`/`revision:enhancement`
/// label when the create names a revision intent (AC3). The command module applies
/// the actor gate; this is the flow body.
///
/// Refusals are raised BEFORE any tracker write, in the FIXED order the plan binds:
/// `--issue-type` presence/validity → `--area` presence/validity →
/// `--feature-label` validity → `--intent`/`--revises` coherence → `--revises`
/// target existence → body intake. Type precedes area (R-1.2/R-1.3 edge) and the
/// intent coherence precedes the `--revises` target read (R-3.4/R-3.5 edge).
pub(crate) fn create_issue_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let title = a.title.as_deref().ok_or_else(|| anyhow::anyhow!("create-issue requires --title"))?;
    let cfg = load_config()?;

    // ── 0. `--profile` / `--spike-type` (run profile; #3541) ───────────────────────
    // The activation key is a create-time ATTRIBUTE on the `create-issue` event —
    // never an issue type and never a label. Every refusal runs BEFORE any tracker
    // write, so an invalid profile / spike-type mints nothing. A STANDARD create
    // (the default, or an explicit `--profile standard`) records NEITHER attribute,
    // so its event stays byte-unchanged. The allowed sets render FROM config.
    let profile_allowed = std::iter::once(DEFAULT_PROFILE.to_string())
        .chain(cfg.profiles.keys().cloned())
        .collect::<Vec<_>>()
        .join(", ");
    let profile = a.profile.as_deref().unwrap_or(DEFAULT_PROFILE);
    let profile_cfg = if profile == DEFAULT_PROFILE {
        None
    } else {
        match cfg.profiles.get(profile) {
            Some(p) => Some(p),
            None => anyhow::bail!("invalid --profile: {} (allowed: {})", profile, profile_allowed),
        }
    };
    let spike_type: Option<&str> = match profile_cfg {
        Some(p) => {
            let types_allowed = p.author_by_type.keys().cloned().collect::<Vec<_>>().join(", ");
            let st = a.spike_type.as_deref().ok_or_else(|| anyhow::anyhow!(
                "create-issue --profile {} requires --spike-type (allowed: {})", profile, types_allowed))?;
            if !p.author_by_type.contains_key(st) {
                anyhow::bail!("invalid --spike-type: {} (allowed: {})", st, types_allowed);
            }
            Some(st)
        }
        None => {
            if let Some(st) = a.spike_type.as_deref() {
                anyhow::bail!(
                    "create-issue --spike-type is only valid with a non-standard profile (--spike-type {} supplied with --profile {})",
                    st, profile);
            }
            None
        }
    };

    // ── 1. `--issue-type`: presence + validity (native Issue Types; legacy retired) ─
    let raw_type = a.issue_type.as_deref().ok_or_else(|| {
        anyhow::anyhow!("create-issue requires --issue-type (allowed: Feature, Bug, Task)")
    })?;
    // Case-insensitive accept, CANONICAL store: the token selects the config entry,
    // the entry's `native` name is what is written and recorded. `backlog`/`impl-plan`
    // no longer resolve, so they fall to the invalid arm below (retired VALUES).
    let (native, start_phase) = cfg.issue_types
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(raw_type))
        .map(|(_, t)| (t.native.clone(), t.start_phase.clone()))
        .ok_or_else(|| anyhow::anyhow!("invalid --issue-type: {} (allowed: Feature, Bug, Task)", raw_type))?;

    // ── 2. `--area`: presence + validity (exactly ONE area per item) ───────────────
    let area_allowed = render_label_list("area", &cfg.labels.areas);
    let area = a.area.as_deref().ok_or_else(|| anyhow::anyhow!(
        "create-issue requires --area (one area per issue; allowed: {})", area_allowed))?;
    if !cfg.labels.areas.iter().any(|s| s == area) {
        anyhow::bail!("invalid --area: {} (allowed: {})", area, area_allowed);
    }

    // ── 3. `--feature-label`: validity (repeatable; a repeated value is not duplicated) ─
    let features_allowed = render_label_list("feature", &cfg.labels.features);
    let mut feature_slugs: Vec<&str> = Vec::new();
    for f in &a.feature_labels {
        if !cfg.labels.features.iter().any(|s| s == f) {
            anyhow::bail!("invalid --feature-label: {} (allowed: {})", f, features_allowed);
        }
        let s = f.as_str();
        if !feature_slugs.contains(&s) {
            feature_slugs.push(s);
        }
    }

    // ── 4. `--intent` / `--revises` coherence ─────────────────────────────────────
    if let Some(intent) = a.intent.as_deref() {
        if intent != "fix" && intent != "enhancement" {
            anyhow::bail!("invalid --intent: {} (allowed: fix, enhancement)", intent);
        }
        if a.revises.is_none() {
            anyhow::bail!("create-issue --intent requires --revises <N>");
        }
    }

    // ── 5. `--revises` target existence (pre-create; a bad link never mints one) ────
    if let Some(rev) = a.revises {
        if !issue_exists(rev) {
            anyhow::bail!("create-issue --revises {}: target issue does not exist or is unreadable", rev);
        }
    }

    // ── 6. Body source + intake validation (backlog-phase bodies) ──────────────────
    // `--body-file` is required for EVERY type (the `impl-plan` seeded-template path
    // was retired with the legacy value). Every accepted native type maps to the
    // `backlog` phase, so the PO intake template is validated for each of them.
    let body_path = a.body_file.as_deref()
        .ok_or_else(|| anyhow::anyhow!("create-issue requires --body-file"))?;
    let mut intake_body = String::new();
    if start_phase == "backlog" {
        let body = std::fs::read_to_string(body_path)
            .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_path, e))?;
        let missing = intake_missing_sections(&body);
        if !missing.is_empty() {
            anyhow::bail!("INTAKE INVALID: missing section(s): {}", missing.join(", "));
        }
        intake_body = body;
    }

    // ── The classification label set: one `area:*`, 0..n `feature:*`, 0..1 `revision:*` ─
    let mut labels: Vec<String> = vec![format!("area:{}", area)];
    for s in &feature_slugs {
        labels.push(format!("feature:{}", s));
    }
    let revision_label: Option<String> = match (a.revises, a.intent.as_deref()) {
        (Some(_), Some(intent)) => cfg.labels.revision_intent.get(intent).cloned(),
        _ => None,
    };
    if let Some(r) = &revision_label {
        labels.push(r.clone());
    }
    // R-2.6 — type is a NATIVE Issue Type, never a `type:*` label. The set above can
    // only ever hold the three families, so a `type:*` here is a code defect: fail
    // loudly rather than write it.
    if let Some(bad) = labels.iter().find(|l| l.starts_with("type:")) {
        anyhow::bail!(
            "internal error: create-issue would apply a `type:*` label ({}) — type is a native Issue Type, never a label",
            bad
        );
    }

    // ── The ONE create invocation: native type + classification labels ─────────────
    let mut argv: Vec<&str> = vec![
        "issue", "create", "--title", title, "--body-file", body_path, "--type", native.as_str(),
    ];
    for l in &labels {
        argv.push("--label");
        argv.push(l.as_str());
    }
    let out = run_gh(&argv)?;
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
            let repo = gh_repo()?;
            // Read the created issue's native type back BEFORE the events, so a
            // matching read-back can be recorded as `issueType=<native>` on the
            // create event (R-1.5). A disagreement is LOUD and non-fatal (R-1.4).
            let observed = read_issued_native_type(&repo, n);
            let matched = observed == native;
            // ST-2 lock-on-create (AC4 / REQ-04): a newly created pipeline issue is
            // comment-safe at birth without a manual follow-up. NON-GOALS:
            //   - do NOT lock `temp:` harness issues (they need comment + close
            //     during a test run — the validation harness creates them) —
            //   - the lock is best-effort (a failure is surfaced, never fatal to
            //     creation; the one-shot `hardening-lock-open-issues` action is the
            //     reconciling path).
            // Reuses the issue number already parsed from the create URL.
            if !title.trim_start().to_ascii_lowercase().starts_with("temp:") {
                match lock_issue(&repo, n) {
                    Ok(()) => println!("LOCKED ON CREATE: #{}", n),
                    Err(e) => {
                        let _ = append_event_attrs(n, "guard.fired", &a.actor, "unknown", "blocked",
                            &format!("lock-on-create failed for #{}: {}", n, e),
                            &[("guardId", "lock_on_create"), ("guardKey", "lock_on_create_failed"), ("failureClass", "issue_born_unlocked"), ("site", "create-issue")]);
                        println!("WARNING: lock-on-create failed for #{}: {}", n, e);
                    }
                }
            }
            // Record the create under the issue type's START PHASE so every pipeline
            // issue gets a correct phase anchor (the event log is the phase authority).
            // Coverage: EVERY create records the linkage decision (`--revises N` or
            // `none`) AND the classification (type, area, feature labels, and the
            // revision label when applied), so the taxonomy is readable from the
            // record without a GitHub read.
            let revises_attr = a.revises.map(|r| r.to_string()).unwrap_or_else(|| "none".into());
            let feature_attr = feature_slugs.join(",");
            let mut attrs: Vec<(&str, &str)> = vec![("revises", revises_attr.as_str())];
            if matched {
                attrs.push(("issueType", native.as_str()));
            }
            attrs.push(("area", area));
            if !feature_attr.is_empty() {
                attrs.push(("featureLabels", feature_attr.as_str()));
            }
            if let Some(r) = &revision_label {
                attrs.push(("revisionLabel", r.as_str()));
            }
            // Run profile (#3541): recorded ONLY for a non-standard profile, so a
            // standard create's event carries neither `profile` nor `spikeType`.
            if profile != DEFAULT_PROFILE {
                attrs.push(("profile", profile));
            }
            if let Some(st) = spike_type {
                attrs.push(("spikeType", st));
            }
            append_event_attrs(n, "create-issue", &a.actor, &start_phase, "success", &format!("created {} {}", native, out), &attrs)?;
            append_event(n, "phase.started", &a.actor, &start_phase, "success", &format!("started {}", start_phase))?;
            if let Some(rev) = a.revises {
                let intent = a.intent.as_deref().unwrap_or("unspecified");
                append_event_attrs(n, "feature.revised", &a.actor, &start_phase, "success", &format!("revises #{}", rev), &[("revises", &rev.to_string()), ("intent", intent)])?;
                println!("REVISES: #{} (intent {})", rev, intent);
            }
            // The read-back disagreement arm (R-1.4): LOUD, non-fatal — the issue was
            // created, and the failure is recorded with the site for the record.
            if !matched {
                let msg = format!("CLASSIFICATION MISMATCH: #{} expected {}, read {}", n, native, observed);
                println!("{}", msg);
                let _ = append_event_attrs(n, "state_machine.failure", "pipeline-state", &start_phase, "failure", &msg,
                    &[("site", "create-issue-classification"), ("expected", native.as_str()), ("read", observed.as_str())]);
            }
            // Mirror the start phase onto the GitHub project Status field
            // (best-effort; adds the issue to the project on first sync).
            let _ = sync_project_status(n, &start_phase);
            // Mirror the issue's RECORDED Priority onto the Project `Priority` field
            // (#3600 ST-3, R-1.1 / R-1.4). Placement AFTER the Status sync is
            // load-bearing: that sync mints the project ITEM
            // (`addProjectV2ItemById`), so a Priority write running first would have
            // to mint it itself. An absent P0–P3 value prints the byte-exact absence
            // line and issues NO project write.
            let _ = sync_project_priority(n, &start_phase, &intake_body);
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
    Ok(())
}


/// `edit-issue` — DUAL CHANNEL. A call carries `--title`, `--body-file`, or both,
/// and the system writes only the channel(s) whose content differs:
///
/// * a **title-only** call corrects the record's identity — it is exempt from the
///   PO-template gate, from the live-round PO-only lock and from the
///   done/canceled refusal, because a title is the record's identity, not its
///   scope (AC-1/AC-3/AC-6);
/// * a call that **supplies a body** keeps every body rule, and the stricter rule
///   governs the WHOLE call (a `done`/CLOSED issue refuses both fields, never
///   half the call — AC-6);
/// * at least one channel is required and a supplied title must be non-blank;
///   both refusals are named and run BEFORE any tracker read, so "writes
///   nothing" is true by construction (AC-5);
/// * idempotency is judged PER FIELD — title by exact string equality (no trim,
///   no normalization: a title is written as supplied), body by `normalize_body`
///   equality — and an unchanged call is a printed `NO-OP` that writes nothing
///   (AC-4).
///
/// A call that changes something issues exactly ONE `gh issue edit` invocation
/// carrying ONLY the changed channels (`--title` then `--body-file`) and appends
/// exactly ONE `issue.edited` naming the changed `fields` in the fixed order
/// `title,body`, carrying `title` iff the title changed and `body_hash` iff the
/// body was rewritten (AC-2).
pub(crate) fn edit_issue_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let title = a.title.as_deref();
    let body_file = a.body_file.as_deref();
    // Channel presence + blank-title refusals, evaluated BEFORE any tracker read
    // so a refused call writes nothing by construction.
    if title.is_none() && body_file.is_none() {
        anyhow::bail!(
            "edit-issue requires at least one channel: --title <text> and/or --body-file <path> — name what to change (there is no implicit default)"
        );
    }
    if let Some(t) = title {
        if t.trim().is_empty() {
            anyhow::bail!(
                "edit-issue --title is blank (whitespace-only): supply the corrected title text, or omit --title to edit only the body"
            );
        }
    }
    // The body is read only when supplied: a title-only call never touches it.
    let new_body = match body_file {
        Some(f) => Some(
            std::fs::read_to_string(f)
                .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", f, e))?,
        ),
        None => None,
    };
    let current = get_issue(issue)?
        .ok_or_else(|| anyhow::anyhow!("edit-issue: issue #{} does not exist or is unreadable", issue))?;
    let phase = current_phase(issue)?;
    // The BODY channel's three rules, scoped to a call that supplies a body. A
    // title-only call skips all three; a combined call keeps them for the WHOLE
    // call (the stricter rule governs).
    if let Some(body) = &new_body {
        // A closed spec (done; canceled = CLOSED) is revised by a NEW issue linked
        // with `--revises`, never by editing history.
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
        let missing = intake_missing_sections(body);
        if !missing.is_empty() {
            anyhow::bail!("INTAKE INVALID: missing section(s): {}", missing.join(", "));
        }
    }
    // Per-field change detection. The title is compared EXACTLY (no trim, no
    // normalization: a title is written as supplied); the body keeps the
    // EOL/trailing-space-insensitive `normalize_body` comparison so a CRLF
    // round-trip is not mistaken for an edit.
    let title_changed = title.map(|t| t != current.title).unwrap_or(false);
    let body_changed = new_body
        .as_deref()
        .map(|b| normalize_body(&current.body) != normalize_body(b))
        .unwrap_or(false);
    if !title_changed && !body_changed {
        // The body-only arm's wording is byte-identical to the pre-title-channel
        // message (R-8).
        match (title.is_some(), new_body.is_some()) {
            (true, true) => println!("NO-OP: #{} title and body are unchanged; nothing recorded", issue),
            (true, false) => println!("NO-OP: #{} title is unchanged; nothing recorded", issue),
            _ => println!("NO-OP: #{} body is unchanged (identical content); nothing recorded", issue),
        }
        return Ok(());
    }
    // ONE invocation carrying ONLY the changed channels, `--title` before
    // `--body-file`.
    let issue_s = issue.to_string();
    let mut argv: Vec<&str> = vec!["issue", "edit", issue_s.as_str()];
    if title_changed {
        argv.push("--title");
        argv.push(title.unwrap_or_default());
    }
    if body_changed {
        argv.push("--body-file");
        argv.push(body_file.unwrap_or_default());
    }
    run_gh(&argv)?;
    // ONE record naming exactly the changed fields, in the fixed order `title,body`.
    let hash = new_body
        .as_deref()
        .filter(|_| body_changed)
        .map(|b| body_hash_hex(&normalize_body(b)));
    let fields = {
        let mut f: Vec<&str> = Vec::new();
        if title_changed { f.push("title"); }
        if body_changed { f.push("body"); }
        f.join(",")
    };
    let new_title = title.unwrap_or_default();
    let mut attrs: Vec<(&str, &str)> = vec![("issue", issue_s.as_str()), ("fields", fields.as_str())];
    if title_changed { attrs.push(("title", new_title)); }
    if let Some(h) = &hash { attrs.push(("body_hash", h.as_str())); }
    let message = match (title_changed, body_changed) {
        (true, true) => format!(
            "replaced issue title and body (body hash {})",
            hash.as_deref().unwrap_or_default()
        ),
        (true, false) => "replaced issue title".to_string(),
        _ => format!(
            "replaced issue body (body hash {})",
            hash.as_deref().unwrap_or_default()
        ),
    };
    append_event_attrs(issue, "issue.edited", &a.actor, phase.as_str(), "success", &message, &attrs)?;
    match (title_changed, body_changed) {
        (true, true) => println!(
            "EDITED: #{} title and body replaced (title \"{}\", body hash {})",
            issue, new_title, hash.as_deref().unwrap_or_default()
        ),
        (true, false) => println!("EDITED: #{} title replaced", issue),
        _ => println!(
            "EDITED: #{} body replaced (body hash {})",
            issue, hash.as_deref().unwrap_or_default()
        ),
    }
    Ok(())
}

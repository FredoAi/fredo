//! The comment surface — the timeline drafts, author attribution, comments cache
//! and the final record.

use crate::prelude::*;


/// Fetch the issue's comments carrying `authorAssociation` and partition them into
/// (trusted, flagged). Trusted = the pipeline's write-capable roles; flagged =
/// any comment whose author is not a write role. The flagged set is surfaced and
/// recorded via `flag_untrusted_comments` so an untrusted comment is NEVER silently
/// treated as agent context (AC5 / REQ-05).
///
/// NOTE: `gh issue view`'s `--json` accepted fields do NOT include `authorAssociation`
/// at the issue level, but each comment object in the `comments` array already
/// carries `authorAssociation` (GitHub's comment shape), so we request
/// `--json comments` and read the field per comment. Requesting
/// `--json comments,authorAssociation` would fail real gh with "unknown field".
/// NEVER also pass `--comments`: real gh rejects the combination outright
/// ("specify only one of --comments or --json", exit 1) and the error was swallowed
/// into an EMPTY timeline, so the testing exit gate saw no tester verdict (#3304).
/// `--json comments` alone returns the comments AND their `authorAssociation`.
/// Process-level comment cache (F2): one action can read the timeline several
/// times (phase, entry, verification, verdict round). Cache the raw list per
/// issue and invalidate it after any comment post (see `clear_comment_cache`).
pub(crate) static COMMENT_CACHE: std::sync::OnceLock<std::sync::Mutex<HashMap<u32, Vec<serde_json::Value>>>> = std::sync::OnceLock::new();


pub(crate) fn comment_cache() -> &'static std::sync::Mutex<HashMap<u32, Vec<serde_json::Value>>> {
    COMMENT_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}


/// Drop the cached timeline for an issue after a write (post/close).
pub(crate) fn clear_comment_cache(issue: u32) {
    comment_cache().lock().unwrap_or_else(|p| p.into_inner()).remove(&issue);
}


/// The issue's comments from the READ-side cache, with the read FAILURE PROPAGATED.
///
/// `issue_comments_partitioned` deliberately folds an unreadable timeline to an EMPTY
/// one (every evidence reader must still answer), but a DECIDING caller may not: the
/// machine-close proof must distinguish "no comment names this commit" from "the
/// comments could not be read" (G-523), so this helper keeps the third state. One gh
/// invocation per process either way — the cache is shared.
pub(crate) fn read_issue_comments(issue: u32) -> anyhow::Result<Vec<serde_json::Value>> {
    {
        let cache = comment_cache();
        if let Some(v) = cache.lock().unwrap_or_else(|p| p.into_inner()).get(&issue).cloned() {
            return Ok(v);
        }
    }
    // `--json comments` ONLY (#3304): gh rejects `--comments` together
    // with `--json` ("specify only one of --comments or --json"), and the
    // swallowed error read the whole timeline as empty.
    let json = run_gh(&["issue", "view", &issue.to_string(), "--json", "comments"])?;
    let parsed: serde_json::Value = serde_json::from_str(&json)
        .map_err(|e| anyhow::anyhow!("the issue comments payload was not parseable JSON: {}", e))?;
    let arr = parsed.get("comments").and_then(|c| c.as_array()).cloned().unwrap_or_default();
    comment_cache().lock().unwrap_or_else(|p| p.into_inner()).insert(issue, arr.clone());
    Ok(arr)
}


pub(crate) fn issue_comments_partitioned(issue: u32) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    let comments = read_issue_comments(issue).unwrap_or_default();
    let mut trusted = Vec::new();
    let mut flagged = Vec::new();
    for c in &comments {
        let assoc = c.get("authorAssociation").and_then(|a| a.as_str()).unwrap_or("");
        // Fail-closed: an absent/unknown authorAssociation is treated as untrusted.
        if is_trusted_comment_author(assoc) {
            trusted.push(c.clone());
        } else {
            flagged.push(c.clone());
        }
    }
    (trusted, flagged)
}


/// Record + surface a flagged untrusted comment (AC5). Emits a `guard.fired` metric
/// event and prints a surfaced note for each unique flagged comment, so the
/// exclusion from agent context is never silent. The machine's own posting
/// principal is trusted, so a legit pipeline comment is never flagged here.
pub(crate) fn flag_untrusted_comments(issue: u32, flagged: &[serde_json::Value]) {
    let mut seen = flagged_comments_set().lock().unwrap_or_else(|p| p.into_inner());
    for c in flagged {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        let assoc = c.get("authorAssociation").and_then(|a| a.as_str()).unwrap_or("NONE");
        let key = format!("{}:{}", issue, body);
        if !seen.insert(key.clone()) {
            continue;
        }
        let _ = append_event_attrs(issue, "guard.fired", "pipeline-state", "unknown", "blocked",
            &format!("untrusted comment author ({}) excluded from agent context", assoc),
            &[("guardId", "untrusted_comment_filter"), ("guardKey", "untrusted_comment_filter"), ("failureClass", "untrusted_comment_excluded_from_context"), ("site", "comment-read")]);
        println!("GUARD.FIRED: #{} comment by {} excluded from agent context (author not write-capable)", issue, assoc);
    }
}


/// Title-case a hyphenated agent name for the `*Authored by <Agent>*` footer
/// (`orchestrator` → `Orchestrator`, `software-architect` → `Software Architect`).
pub(crate) fn agent_title(agent: &str) -> String {
    agent
        .split('-')
        .filter(|s| !s.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}


/// Anti-spoofing (G-223): ensure a machine-posted comment carries its
/// `*Authored by <Agent>*` footer. Idempotent — a body that already carries a
/// footer is returned unchanged (the machine is the single writer; the footer
/// attributes the post to the agent the machine posted it for, never the human
/// whose `gh` auth was used).
pub(crate) fn ensure_author_footer(body: &str, agent: &str) -> String {
    if body.to_lowercase().contains("*authored by") {
        body.to_string()
    } else {
        format!("{}\n\n*Authored by {}*", body.trim_end(), agent_title(agent))
    }
}


/// Strip a leading machine-owned `## <heading>` header (and the blank lines after
/// it) from an agent-authored draft, so the machine can prepend its own header
/// without duplicating one the agent included.
pub(crate) fn strip_leading_heading(body: &str, heading: &str) -> String {
    let text = body.strip_prefix('\u{feff}').unwrap_or(body).trim();
    match text.strip_prefix(heading) {
        Some(rest) => rest.trim_start().to_string(),
        None => text.to_string(),
    }
}


/// Post the ONE `## Final Status` closing comment for a completed issue (the
/// `close-issue --to-phase done` path). It folds the Orchestrator's outcome/doc-sync
/// draft (`--body-file`, else the conventional `.opencode/tmp/<issue>/final-status.md`)
/// and the machine's final metrics into a single message — replacing the former
/// separate metrics `## Status` comment. The machine owns the header + the metrics
/// block + the footer (anti-spoofing); the Orchestrator owns the outcome/doc-sync prose.
pub(crate) fn post_final_status(issue: u32, body_file: Option<&str>, token_export: Option<&str>) -> anyhow::Result<()> {
    let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("final-status.md");
    let raw = match body_file {
        Some(f) => std::fs::read_to_string(f)
            .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
        None => {
            if conventional.exists() { std::fs::read_to_string(&conventional)? } else { String::new() }
        }
    };
    let mut content = strip_leading_heading(&raw, "## Final Status");
    // #3593: the machine computes the whole `## Metrics` block (per-spec KPI table +
    // feature-family cost table) from the ONE `issue_kpis` derivation and the ONE
    // `family_rollup`/`family_of` computation. The optional token-export path (the
    // widened `close-issue --token-export`) lets a spec close render measured token
    // cells; absent, every token cell reads `absent`.
    //
    // The close is TERMINAL, so the export read must NEVER abort the fold: a MISSING
    // flag / UNREADABLE path already reads `absent` (`load_token_export` returns
    // `Measured::Unknown`), and a readable-but-MALFORMED artifact — the ONLY arm
    // `load_token_export` refuses — also falls back to `absent` HERE. The failure is
    // printed to stdout ONLY (never folded into the comment, whose `## Metrics` shape
    // the QA rows assert), so `## Final Status` and its AC1/AC4 per-spec table are
    // ALWAYS posted. `load_token_export` and the `families` verb keep the strict
    // refusal for a READ (a read may fail loudly; a terminal close may not).
    let export = match load_token_export(token_export) {
        Ok(e) => e,
        Err(e) => {
            println!("WARNING: --token-export could not be read ({e}); token cells will read `absent`");
            Measured::Unknown(format!("--token-export unreadable: {e}"))
        }
    };
    let metrics = final_kpi::final_kpi_block(issue, &export);
    // Fold the machine metrics into the single `## Metrics` section: replace the
    // Orchestrator's (template) section in place when present, else append it.
    if content.lines().any(|l| l.trim() == "## Metrics") {
        content = replace_section(&content, "metrics", &metrics)?;
    } else if content.trim().is_empty() {
        content = format!("## Metrics\n\n{}", metrics);
    } else {
        content = format!("{}\n\n## Metrics\n\n{}", content.trim_end(), metrics);
    }
    // Machine-computed ad-hoc-script inventory (#3077): a deterministic closing note
    // listing scripts improvised under the issue's scratch dir. Folded in place when
    // the Orchestrator's draft already carries the section, else appended.
    let adhoc = final_adhoc_text(issue);
    if content.lines().any(|l| l.trim() == "## Ad-hoc Scripts") {
        content = replace_section(&content, "ad-hoc-scripts", &adhoc)?;
    } else {
        content = format!("{}\n\n## Ad-hoc Scripts\n\n{}", content.trim_end(), adhoc);
    }
    let body = ensure_author_footer(&format!("## Final Status\n\n{}", content), "orchestrator");
    let tmp = project_root()?.join(".opencode").join("tmp").join(format!("final-status-{}.md", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(tmp.parent().unwrap())?;
    std::fs::write(&tmp, body)?;
    run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
    let _ = std::fs::remove_file(&tmp);
    // Consume the conventional draft so a re-run never re-posts it.
    if body_file.is_none() && conventional.exists() {
        let _ = std::fs::remove_file(&conventional);
    }
    println!("FINAL STATUS POSTED: #{}", issue);
    Ok(())
}


/// Verification status of a feature's tester evidence, shared by the testing exit
/// gate, the audit bundle, `audit-record`, and the `done` close path (Spec #1499
/// false-PASS hardening). Returns:
///   (has_evidence, verdict_is_pass, policy, live_evidence, ok, reason)
/// Rules:
///   - Only `## Tests Runs` comments count (a Status/Question comment must never be
///     able to plant the `telemetry_spans` token; the legacy `## Evidence` alias was
///     removed — G-006/G-029 bug class).
///   - The verdict must be a clear PASS (a FAIL evidence never advances to audit).
///   - Under the plan's verification policy (default LIVE), live evidence means a
///     `## Tests Runs` comment that references `telemetry_spans` (a live query).
///     `ok` is false unless ALL three hold.
/// The LATEST `## Tests Runs` comment across the feature issue AND
/// its plan issue, ordered by GitHub `created_at` (comments arrive oldest-first;
/// explicit timestamp sort makes the two issues comparable). Returns the body and
/// the round parsed from a `## Tests Runs (round N)` header (1 when untagged), or
/// None when no evidence comment exists on either issue. Fixes the cross-issue
/// stale-mask: a newer FAIL on one issue always beats an older PASS on the other.
/// Round-aware: the caller (verification_status) uses the round to reject stale
/// prior-round evidence.
///
/// Selection rule: prefer the LATEST comment that carries a `Verdict:` line.
/// A newer FAIL still beats an older PASS because both carry verdict lines.
/// When no evidence comment carries a verdict line, fall back to the literal
/// latest (so the "no `Verdict: PASS` line" fail-closed error still fires).
pub(crate) fn latest_evidence_comment(issue: u32, plan: Option<u32>) -> Option<(String, u32)> {
    let mut items: Vec<(String, String, u32)> = Vec::new();
    let mut issues: Vec<u32> = vec![issue];
    if let Some(p) = plan { issues.push(p); }
    for id in issues {
        // Trusted-author filter (ST-4 / AC5): only write-capable authors can be a
        // `## Tests Runs` verdict or the latest evidence — an untrusted comment is
        // excluded (and flagged) so it never becomes trusted input.
        let (comments, flagged) = issue_comments_partitioned(id);
        flag_untrusted_comments(id, &flagged);
        for c in comments {
            let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
            // ONE header parser (audit fix C3): match the `## Tests Runs` header on
            // ANY line, BOM- and leading-whitespace tolerant — mirroring the flush's
            // already-headed check. Requiring the header at the very start made a
            // posted verdict invisible to the reader while the flush considered it
            // headed, which deadlocked the round-advance on #3152.
            let header = body.lines().find(|l| {
                l.trim_start_matches('\u{feff}').trim_start().starts_with("## Tests Runs")
            });
            if let Some(header) = header {
                // `## Tests Runs (round N)` → round N; anything else → 1.
                let round = header.split("round").nth(1)
                    .and_then(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok())
                    .unwrap_or(1);
                let ts = c.get("createdAt").and_then(|x| x.as_str()).unwrap_or("").to_string();
                items.push((ts, body.to_string(), round));
            }
        }
    }
    items.sort_by(|a, b| a.0.cmp(&b.0));
    // Latest verdict-carrying comment wins. Fallback to the literal latest
    // preserves fail-closed when NO comment has a verdict line.
    items.iter().rev()
        .find(|(_, b, _)| has_verdict_line(b))
        .or_else(|| items.last())
        .map(|(_, b, r)| (b.clone(), *r))
}


/// Post any pending timeline-comment drafts in `.opencode/tmp/<issue>/` as GitHub
/// comments. Each draft file maps to a titled comment (the triage plan, the
/// Architect-authored fix plan, the development summary, the tests runs). The file
/// is consumed (deleted) after posting so a draft is
/// never posted twice. Runs as a transition side-effect and via the `post-comments`
/// action. **Best-effort:** a failed comment post is logged, never fatal — a comment
/// failure must not undo an already-applied phase transition or issue close.
/// True when a `## Fix Plan (round N)` comment for the CURRENT rework round already
/// exists on the issue. Makes the retry-compaction idempotent so a manual
/// `post-comments` flush (or any repeated flush) never posts a SECOND fallback
/// Fix Plan for a round whose Fix Plan was already authored + posted (G-344).
pub(crate) fn fix_plan_round_posted(issue: u32, round: u32) -> bool {
    let needle = format!("## Fix Plan (round {})", round);
    get_issue_comments(issue).iter().any(|b| b.trim_start().starts_with(&needle))
}


/// True when the feature issue already carries its governing `## Triage Plan`
/// comment. Used to recover a plan comment that was lost when the
/// `planning → implementation` transition's comment write failed (e.g. a GitHub
/// API outage) — the machine must never compact a rework-shaped draft into a
/// `## Fix Plan` when no governing plan exists to fix (G-259 family; observed
/// on #3036).
pub(crate) fn triage_plan_posted(issue: u32) -> bool {
    get_issue_comments(issue)
        .iter()
        .any(|b| b.trim_start().starts_with("## Triage Plan"))
}


/// Recovery for a LOST `## Triage Plan` comment. The plan comment can vanish when
/// the `planning → implementation` transition's comment write fails during an API
/// outage, and its assembled `triage-plan.md` draft is then consumed by a manual
/// `post-comments` flush — which compacts a rework-shaped draft into a spurious
/// `## Fix Plan`, losing the plan entirely (#3036). When the governing plan comment
/// is ABSENT and no `triage-plan.md` draft remains, re-assemble it from the
/// CONVERGED A2A file and post the FULL plan, restoring the issue's single plan
/// artifact. Idempotent: a present plan comment or a present draft (owned by the
/// generic flush) short-circuits; a non-converged A2A is never posted. Never fatal
/// — a recovery failure is surfaced as a warning only.
pub(crate) fn recover_missing_triage_plan(issue: u32, actor: &str, phase: &str) {
    if triage_plan_posted(issue) {
        return;
    }
    let dir = match project_root() {
        Ok(r) => r.join(".opencode").join("tmp").join(issue.to_string()),
        Err(_) => return,
    };
    let draft = dir.join("triage-plan.md");
    if draft.exists() {
        return; // a present draft is owned by the generic flush
    }
    let a2a = std::fs::read_to_string(triage_a2a_path(issue).unwrap_or_default()).unwrap_or_default();
    if !a2a.contains("## Convergence: agreed") {
        return; // never re-post a non-converged plan
    }
    if assemble_impl_plan(issue, actor).is_err() {
        return;
    }
    let body = match std::fs::read_to_string(&draft) {
        Ok(b) => b,
        Err(_) => return,
    };
    match post_one_timeline_comment(issue, actor, phase, &draft, "Triage Plan", &body, 0) {
        Ok(()) => println!("RECOVERY: re-posted the missing `## Triage Plan` comment on #{}", issue),
        Err(e) => println!("WARNING: could not re-post the missing Triage Plan on #{}: {}", issue, e),
    }
}


/// The per-developer verification draft convention: a file named
/// `dev-verify-<ST-id>.md` maps to the comment title
/// `Developer <ST-id> — verification`. Shared by the transition flush AND the
/// `comment` action so both documented channels produce the SAME documented
/// top-level header (G-405 — the `comment` action's Status-only prefix gate
/// cannot otherwise reach it). `None` when `name` is not a dev-verify draft.
pub(crate) fn dev_verify_title(name: &str) -> Option<String> {
    name.strip_prefix("dev-verify-")
        .and_then(|s| s.strip_suffix(".md"))
        .filter(|st| !st.is_empty())
        .map(|st| format!("Developer {} — verification", st))
}


/// Discover the per-developer verification drafts
/// (`.opencode/tmp/<issue>/dev-verify-<ST-id>.md`) for the timeline flush. The
/// `<ST-id>` varies per developer, so the flush list cannot be a static const;
/// the comment title is DERIVED from the filename (`dev_verify_title`). Sorted by
/// filename so the flush order is deterministic (and therefore idempotent across
/// repeated flushes).
pub(crate) fn dev_verify_drafts(dir: &std::path::Path) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return out,
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if let Some(title) = dev_verify_title(&name) {
            out.push((name, title));
        }
    }
    out.sort();
    out
}


/// True when the issue already carries a per-developer verification comment with
/// this title. Makes the `dev-verify-*.md` flush idempotent against a draft
/// already posted through the documented `comment` action — the two channels
/// never double-post the same developer's record (G-405).
///
/// The match is LINE-ANCHORED, not only at the body start: an older
/// `## Status`-headed verification carries the documented header NESTED on its
/// own line below `## Status` (observed on #3080, where the `comment` action
/// prepended `## Status` and the developer's
/// `## Developer <ST-id> — verification` heading sat under it). A body-start-only
/// check would miss it and re-post the stale draft as a duplicate.
pub(crate) fn dev_verify_posted(issue: u32, title: &str) -> bool {
    let needle = format!("## {}", title);
    get_issue_comments(issue)
        .iter()
        .any(|b| b.lines().any(|l| l.trim_start().starts_with(&needle)))
}


pub(crate) fn post_pending_comments(issue: u32, actor: &str, phase: &str, from: Option<&str>, dest: Option<&str>) -> anyhow::Result<()> {
    let dir = project_root()?.join(".opencode").join("tmp").join(issue.to_string());
    if !dir.is_dir() {
        return Ok(());
    }
    // ONE round authority (audit fix B1): `round_authority` derives both the ending
    // round (Tests Runs) and the entering round (Fix Plan + Development Summary)
    // from a single event-log read, so the artifacts can never disagree (G-427).
    let (ending_round, entering_round) = round_authority(issue);
    // The flush work list: the static phase drafts in fixed order, with the
    // per-developer verification drafts (`dev-verify-<ST-id>.md`, discovered
    // dynamically — the `<ST-id>` varies) inserted BEFORE the assembled roll-up so
    // each developer's record precedes `## Development Summary`. G-405: the
    // `comment` action posts the per-developer verification at implementation
    // (the primary channel), and this flush is the transition-time safety net —
    // both produce the documented `## Developer <ST-id> — verification` header,
    // and `dev_verify_posted` keeps them idempotent (never a duplicate).
    let mut work: Vec<(String, String)> = vec![
        ("triage-plan.md".to_string(), "Triage Plan".to_string()),
        ("fix-plan.md".to_string(), "Fix Plan".to_string()),
    ];
    work.extend(dev_verify_drafts(&dir));
    work.push(("dev-summary.md".to_string(), "Development Summary".to_string()));
    work.push(("tests-runs.md".to_string(), "Tests Runs".to_string()));
    for (fname, title) in &work {
        let fname = fname.as_str();
        let title = title.as_str();
        let p = dir.join(fname);
        if !p.exists() {
            continue;
        }
        let body = match std::fs::read_to_string(&p) {
            Ok(b) => b,
            Err(e) => { println!("WARNING: could not read {} ({}) — skipping", fname, e); continue; }
        };
        // Anti-spoofing: a timeline draft must carry the template's `*Authored by
        // <Agent>*` footer, else it is never auto-posted as a bot comment.
        if !body.to_lowercase().contains("*authored by") {
            let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked", &format!("anti-spoofing: {} lacks an '*Authored by <Agent>*' footer — not posting", fname), &[("guardId", "G-223"), ("guardKey", "draft_author_footer_absent"), ("failureClass", "unattributed_draft_posted"), ("site", "post-comments")]);
            println!("WARNING: {} lacks an '*Authored by <Agent>*' footer — not posting (anti-spoofing)", fname);
            continue;
        }
        // G-405 idempotency: a per-developer draft already posted through the
        // documented `comment` action is consumed, never re-posted as a duplicate.
        if fname.starts_with("dev-verify-") && dev_verify_posted(issue, title) {
            let _ = std::fs::remove_file(&p);
            println!("SKIPPED: {} — the `{}` comment is already posted", fname, title);
            continue;
        }
        // PO feedback (#2688) + evidence renderability (#2756, second mode #3368):
        // a `## Tests Runs` draft MUST carry a literal `Verdict:` line, and every
        // screenshot must either be an `https://` URL that already renders or a
        // RELATIVE reference to a real file under the draft's own directory, which
        // the post uploads with it through the ordinary `gh` credential. REFUSED
        // (draft kept for the tester to fix) so the timeline never receives an
        // unparseable verdict or unviewable evidence. The gate is shared with
        // `reconcile-verdict` (one implementation, no bypass).
        if fname == "tests-runs.md" {
            // The second evidence mode (#3368) resolves a relative image reference
            // against the draft body's OWN directory — the same directory the
            // fail-closed pre-check (`pending_tests_runs_content_refusal`) passes.
            let draft_dir = p.parent().unwrap_or(dir.as_path());
            if let Some((gid, gkey, fclass, msg)) = tests_runs_content_refusal(&body, draft_dir) {
                let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked", msg, &[("guardId", gid), ("guardKey", gkey), ("failureClass", fclass), ("site", "post-comments")]);
                if gid == "G-013" {
                    println!("WARNING: tests-runs.md lacks a `Verdict:` line — not posting (template format). Fix the draft, then re-run post-comments.");
                } else {
                    println!("WARNING: tests-runs.md references a screenshot in a shape that cannot render — not posting (unviewable evidence). Supply the screenshot WITH the post: save it under the draft's own directory (e.g. `.opencode/tmp/<issue>/e2e/ac1.png`) and reference it by a RELATIVE path with a directory component (`![AC1](e2e/ac1.png)`) — the machine uploads it with the verdict through the ordinary `gh` credential. A bare filename, an absolute or `.opencode/` scratch path, a `..` segment, a missing file, or an image token outside a markdown image ref is refused. (`upload-evidence` + an https:// user-attachment URL remains the fallback.) Write `n/a — not visually observable` for backend-only ACs. Then re-run post-comments.");
                }
                continue;
            }
        }
        // Retry-round compaction (PO feedback, #2688; Architect-authored Fix Plan,
        // #2756): a rework re-entry into implementation (prior `phase.started` for
        // implementation exists) does NOT re-post the full plan. The Software
        // Architect authors `.opencode/tmp/<issue>/fix-plan.md` (root-cause +
        // fix scope from the tester's FAIL verdict) and the machine posts it as the
        // round's `## Fix Plan (round N)`; only when no authored draft exists does
        // the machine fall back to compacting the plan draft (checklist + risks).
        // The full `## Triage Plan` is posted once at the first triage →
        // implementation. A RESCOPE re-entry (`implementation → planning →
        // implementation`, source phase `planning`) re-posts the FULL re-converged
        // plan — the scope changed, so the old plan comment is superseded, not
        // "unchanged" (the Fix Plan preamble says the full plan is unchanged, which
        // is false after a rescope). Manual flushes (`from == None`) keep the
        // prior-implementation behavior.
        // The rework re-entry into implementation: a tester-FAIL rework
        // (`testing → implementation`) or an audit restart
        // (`audit → post-audit → implementation`). `post-audit` is a rework source
        // too — the fix plan authored during the post-audit is posted on the
        // post-audit → implementation transition. A manual flush (`from == None`)
        // or the `audit-record` flush keeps the prior-implementation heuristic.
        // B2: when the source phase is known (a transition flush), require the
        // DESTINATION to be implementation — a `testing -> audit` PASS leg shares
        // `from == testing` and must not post a stray Fix Plan (G-095/G-339). A
        // manual / audit-record flush (`from == None`) keeps the prior-implementation
        // heuristic.
        let is_rework_reentry = match from {
            Some(src) => dest == Some("implementation") && (src == "testing" || src == "post-audit"),
            None => prior_phase_entries(issue, "implementation") > 0, // manual flush / audit-record flush
        };
        let authored_fix_plan = dir.join("fix-plan.md").exists();
        let (post_title, post_body) =         if fname == "fix-plan.md" {
            if !is_rework_reentry {
                let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked", "stray fix-plan.md on a first implementation entry — not posting", &[("guardId", "G-339"), ("guardKey", "stray_fix_plan_first_entry"), ("failureClass", "spurious_fix_plan_posted"), ("site", "post-comments")]);
                println!("WARNING: fix-plan.md present but this is not a rework re-entry — not posting (kept on disk)");
                continue;
            }
            // Per-round root-cause classification (audit follow-up): the Architect
            // MUST declare `Root cause class: defect|technique|environment|scope` in
            // the fix plan — the tester-FAIL loop is where most rounds burn, and
            // without this line the SI cannot trend WHY. Fail-closed: an unclassified
            // draft is kept (never posted) until the Architect classifies it.
            match parse_root_cause_class(&body) {
                None => {
                    let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked", "fix-plan refused: missing/invalid 'Root cause class:' line", &[("guardId", "fix_plan_unclassified"), ("guardKey", "fix_plan_root_cause_class"), ("failureClass", "unclassified_rework_round"), ("site", "post-comments")]);
                    println!("WARNING: fix-plan.md lacks a valid 'Root cause class: defect|technique|environment|scope' line — not posting. The Architect must classify this round's failure; fix the draft, then re-run.");
                    continue;
                }
                Some(class) => {
                    append_event_attrs(issue, "rework.rootcause", actor, phase, "success",
                        &format!("fix plan classifies this round's root cause as {}", class),
                        &[("rootCause", class)])?;
                }
            }
            (format!("Fix Plan (round {})", entering_round), body)
        } else if fname == "triage-plan.md" {
            if is_rework_reentry {
                // H2: ONE fix-plan channel. A rework round's scope must be the
                // Architect-authored `fix-plan.md`; the machine no longer derives a
                // Fix Plan from the plan draft. Consume the stale plan draft when the
                // authored Fix Plan exists; otherwise keep it and warn.
                if authored_fix_plan || fix_plan_round_posted(issue, entering_round) {
                    let _ = std::fs::remove_file(&p);
                    println!("SKIPPED: triage-plan.md compaction — the authored Fix Plan replaces it");
                } else {
                    println!("WARNING: triage-plan.md present on a rework re-entry — not posting. The Software Architect must author `.opencode/tmp/{}/fix-plan.md` (root-cause classified) for round {} (H2: fallback compaction removed).", issue, entering_round);
                }
                continue;
            }
            (title.to_string(), body)
        } else {
            (title.to_string(), body)
        };
        let stamp_round = if post_title == "Tests Runs" {
            ending_round
        } else if post_title == "Development Summary" {
            entering_round
        } else {
            0
        };
        match post_one_timeline_comment(issue, actor, phase, &p, &post_title, &post_body, stamp_round) {
            Ok(()) => {}
            Err(e) => {
                // A failed timeline post must be OBSERVABLE, not silent: a lost
                // plan/verdict comment is otherwise invisible until an agent
                // notices the gap (observed #3036 — the `## Triage Plan` post
                // failed during an API outage and the loss was never surfaced).
                let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked",
                    &format!("timeline comment post failed for {}: {}", fname, e),
                    &[("guardId", "G-359"), ("guardKey", "timeline_post_failed"), ("failureClass", "timeline_comment_lost"), ("site", "post-comments")]);
                println!("WARNING: could not post {} comment ({}): {}", post_title, fname, e);
            }
        }
    }
    Ok(())
}


/// Post ONE verdict comment together with the screenshots its evidence gate
/// accepted (#3368, ST-2). Shared by BOTH verdict post paths — the timeline
/// flush (`post_one_timeline_comment` when `title == "Tests Runs"`) and the
/// supersede path (`reconcile_verdict_flow`).
///
/// The post reproduces the probed mechanism exactly (2026-12-03 throwaway-repo
/// measurement): the body and every accepted image are copied into a fresh
/// `.opencode/tmp/<issue>/post-<uuid>/` tree, preserving each reference's
/// relative path, and `gh issue comment <issue> --body-file <stage>/body.md
/// --attach <rel>#<alt> ...` runs with `cwd` = that tree. So the three plausible
/// path interpretations — process cwd, `--body-file`'s directory, and a
/// raw-string match — coincide by construction. The stage lives INSIDE the repo,
/// so `gh` still resolves the repository.
///
/// The stage tree is disposable and is removed after the post, success OR
/// failure. The SOURCE draft directory is never written to and the draft is
/// never deleted here: a failed post must leave the tester's evidence intact.
fn post_verdict_with_attachments(issue: u32, attach: &[Attach], content: &str) -> anyhow::Result<()> {
    let stage = project_root()?
        .join(".opencode").join("tmp").join(issue.to_string())
        .join(format!("post-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&stage)
        .map_err(|e| anyhow::anyhow!("cannot create the evidence stage {}: {}", stage.display(), e))?;
    let posted = (|| -> anyhow::Result<()> {
        let body_file = stage.join("body.md");
        std::fs::write(&body_file, content)
            .map_err(|e| anyhow::anyhow!("cannot write the staged verdict body: {}", e))?;
        let body_arg = body_file.to_str()
            .ok_or_else(|| anyhow::anyhow!("the staged verdict body path is not valid UTF-8"))?
            .to_string();
        let mut args: Vec<String> = vec![
            "issue".to_string(), "comment".to_string(), issue.to_string(),
            "--body-file".to_string(), body_arg,
        ];
        for a in attach {
            // Byte-identical copy at the reference's own relative path, so the
            // `--attach` argument and the body's reference name the same file.
            let dest = stage.join(&a.rel);
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| anyhow::anyhow!("cannot create the stage directory for `{}`: {}", a.rel, e))?;
            }
            std::fs::copy(&a.abs, &dest)
                .map_err(|e| anyhow::anyhow!("cannot stage the attachment `{}` from {}: {}", a.rel, a.abs.display(), e))?;
            args.push("--attach".to_string());
            args.push(a.to_string());
        }
        let argv: Vec<&str> = args.iter().map(String::as_str).collect();
        ports().gh.raw_in_dir(&stage, &argv)?;
        Ok(())
    })();
    let _ = std::fs::remove_dir_all(&stage);
    posted?;
    if !attach.is_empty() {
        let refs: Vec<String> = attach.iter().map(|a| a.rel.clone()).collect();
        println!("ATTACHED: {} screenshot(s) with the verdict post on #{}: {}", attach.len(), issue, refs.join(", "));
    }
    Ok(())
}


/// Post a single timeline-comment draft (writes `## <title>` + body, posts it,
/// consumes the file). Retry-relevant timeline comments (Development Summary,
/// Tests Runs) get a machine-stamped `(round N)` header — the round is
/// derived from the event log (`retry_state` / the testing-entry count), never
/// written by the drafting agent, so the GitHub timeline is unambiguously
/// round-tagged and round-1/round-2 verdicts never collide. The Development
/// Summary stamps the round whose testing entry is being created (count + 1);
/// Tests Runs stamps the round that is ending. Triage Plan is a round-1-only
/// artifact and stays untagged.
pub(crate) fn post_one_timeline_comment(issue: u32, actor: &str, phase: &str, p: &std::path::Path, title: &str, body: &str, round: u32) -> anyhow::Result<()> {
    const ROUND_TAGGED: &[&str] = &["Development Summary", "Tests Runs"];
    // G-020 on the timeline path (audit fix): the `comment` action refuses a second
    // verdict-carrying comment per round, but this path bypassed it — two
    // tests-runs.md flushes in one round BOTH posted. A verdict-carrying
    // `## Tests Runs` post is refused when the round already has one (the draft is
    // KEPT so the tester can reconcile, mirroring the other draft-refusal guards).
    if title == "Tests Runs" && has_verdict_line(body) {
        if count_verdict_comments_in_round(issue, round) > 0 {
            append_event_attrs(issue, "guard.fired", actor, phase, "blocked", "G-020 timeline dedup: refusing a second verdict-carrying ## Tests Runs post in this round", &[("guardId", "G-020"), ("guardKey", "timeline_dedup"), ("failureClass", "tester_duplicate_verdict_posting"), ("site", "post-comments")])?;
            println!("WARNING: a verdict-carrying ## Tests Runs comment already exists for round {} — not posting (G-020). Reconcile into the existing verdict, then re-run.", round);
            return Ok(());
        }
    }
    let header = if ROUND_TAGGED.contains(&title) {
        // The round is supplied by the caller (ONE round authority, B1) — never
        // re-derived here. Tests Runs receives the ending round; Development Summary
        // receives the round being entered.
        format!("{} (round {})", title, round)
    } else {
        title.to_string()
    };
    // G-405 no-double-head: never prepend a header the draft already carries on
    // its own line. A `dev-verify-<ST-id>.md` draft may include the documented
    // `## Developer <ST-id> — verification` heading itself; unconditionally
    // prepending it produced a doubled header on #3080
    // (`## Developer ST-1 — verification` twice).
    let already_headed = body.lines().any(|l| l.trim_start().starts_with(&format!("## {}", header)));
    let content = if already_headed { body.to_string() } else { format!("## {}\n\n{}", header, body) };
    if title == "Tests Runs" {
        // #3368 ST-2: a verdict post carries its accepted screenshots with it.
        // The attach set comes from the ONE resolver the content gate consumed —
        // `evidence_plan` on the SAME body and draft directory — so "accepted but
        // not attached" is unrepresentable: the same value that decided the gate
        // decides the upload.
        let draft_dir = p.parent().map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
        let plan = evidence_plan(body, &draft_dir);
        if let Some((gid, gkey, fclass, msg)) = plan.refusal {
            // The flush's content gate already accepted this body; a refusal here
            // means the two halves of ONE pure resolver disagreed. Refuse loudly
            // rather than post an unattached verdict (the draft is kept).
            append_event_attrs(issue, "guard.fired", actor, phase, "blocked", msg,
                &[("guardId", gid), ("guardKey", gkey), ("failureClass", fclass), ("site", "post-comments")])?;
            anyhow::bail!("refusing to post a verdict whose evidence plan changed after the content gate accepted it: {}", msg);
        }
        post_verdict_with_attachments(issue, &plan.attach, &content)?;
    } else {
        let tmp = project_root()?.join(".opencode").join("tmp").join(format!("timeline-{}.md", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(tmp.parent().unwrap())?;
        std::fs::write(&tmp, content)?;
        run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        let _ = std::fs::remove_file(&tmp);
    }
clear_comment_cache(issue);
    let _ = std::fs::remove_file(p);
    println!("COMMENTED: {} on #{}", header, issue);
    append_event(issue, "comment", actor, phase, "success", &format!("posted {} comment", header))?;
    Ok(())
}


/// `comment` — moved VERBATIM out of the dispatcher (ST-4 / AC2). The command module
/// applies the actor gate; this is the flow body.
pub(crate) fn comment_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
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
    Ok(())
}


/// `reconcile-verdict` — moved VERBATIM out of the dispatcher (ST-4 / AC2).
pub(crate) fn reconcile_verdict_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?.as_str().to_string();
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
    // never a bypass of the verdict-line or evidence-renderability guards. The
    // second evidence mode (#3368) resolves a relative image reference against
    // the body file's own directory, so the draft_dir is that file's parent.
    let draft_dir = match a.body_file.as_deref() {
        Some(f) => Path::new(f).parent().map(Path::to_path_buf),
        None => conventional.parent().map(Path::to_path_buf),
    };
    let draft_dir = draft_dir.unwrap_or_else(|| PathBuf::from("."));
    if let Some((gid, gkey, fclass, msg)) = tests_runs_content_refusal(&raw, &draft_dir) {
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
    // #3368 ST-2: the supersede path carries its evidence too, from the ONE
    // resolver the content gate above consumed (`raw` + its own `draft_dir`). A
    // refusal here would mean the two halves disagreed after the gate accepted —
    // refuse loudly rather than post an unattached verdict.
    let plan = evidence_plan(&raw, &draft_dir);
    if let Some((gid, gkey, fclass, msg)) = plan.refusal {
        let _ = append_event_attrs(issue, "guard.fired", &a.actor, &phase, "blocked", msg,
            &[("guardId", gid), ("guardKey", gkey), ("failureClass", fclass), ("site", "reconcile-verdict")]);
        anyhow::bail!("{} — refusing to post a superseding verdict whose evidence plan changed after the content gate accepted it", msg);
    }
    post_verdict_with_attachments(issue, &plan.attach, &body)?;
clear_comment_cache(issue);
    if a.body_file.is_none() { let _ = std::fs::remove_file(&conventional); }
    println!("RECONCILED: superseding `## Tests Runs (round {})` verdict posted on #{} (previous verdict kept on the timeline)", round, issue);
    let round_s = round.to_string();
    append_event_attrs(issue, "verdict.reconciled", &a.actor, &phase, "success",
        &format!("superseded the round-{} verdict: {}", round, reason),
        &[("round", round_s.as_str()), ("reason", reason.as_str())])?;
    Ok(())
}


/// `record-improvement` — moved VERBATIM out of the dispatcher (ST-4 / AC2).
pub(crate) fn record_improvement_flow(a: &ActionArgs) -> anyhow::Result<()> {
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
    let phase = current_phase(issue)?.as_str().to_string();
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
    Ok(())
}


/// Does `body` name the commit `commit`?
///
/// "Names" is a 7–40-character ASCII-hex RUN at a token boundary, where either side is a
/// prefix of the other — so a comment quoting the SHORT sha names a commit declared in
/// full (and vice versa), while a digit run inside prose, a PR number, or a word that
/// merely CONTAINS a sha never counts. Case-insensitive: git's hex is case-blind.
fn body_names_commit(body: &str, commit: &str) -> bool {
    let commit = commit.to_ascii_lowercase();
    let mut run = String::new();
    for ch in body.chars().chain(std::iter::once(' ')) {
        if ch.is_ascii_hexdigit() {
            run.push(ch.to_ascii_lowercase());
        } else {
            if (7..=40).contains(&run.len()) && (commit.starts_with(&run) || run.starts_with(&commit)) {
                return true;
            }
            run.clear();
        }
    }
    false
}


/// The MACHINE-CLOSE proof, half 1: the declared commit is ON THE TRUNK.
///
/// `done` is not earned by a role asserting the work is finished; it is earned by a
/// commit that actually landed. The ancestry read is the measurement, and it FAILS
/// CLOSED: an unreadable/unknown object takes the same refusal arm as an off-trunk
/// commit, because neither is a landed change (the refusal names the commit and the
/// remedy — land it through `land-machine-pr`).
fn machine_landing_commit_on_trunk(commit: &str) -> Result<(), String> {
    if !(7..=40).contains(&commit.len()) || !commit.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!(
            "`--maint {}` is not a commit sha — a machine close must DECLARE the landed commit as a bare 7–40 hex-character sha, so the record names what it closes on",
            commit
        ));
    }
    // Refresh the trunk ref best-effort: a failed fetch is not evidence the commit is
    // off-trunk, and the ancestry read below is the measurement that decides.
    let _ = run_cmd("git", &["fetch", "origin", "main"]);
    match run_cmd("git", &["merge-base", "--is-ancestor", commit, "origin/main"]) {
        Ok(_) => Ok(()),
        Err(_) => Err(format!(
            "the declared landing commit `{}` is NOT reachable from `origin/main`, so the work it claims to record is not on the trunk. A machine close is earned by a landed commit, never by a role asserting the work is finished — if it is not on `main` yet, land it through `land-machine-pr` first, then close on the merged commit",
            commit
        )),
    }
}


/// The MACHINE-CLOSE proof, half 2: a POSTED landing-evidence comment names the commit.
///
/// `Ok(Some(body))` = the evidence comment; `Ok(None)` = a MEASURED absence (the
/// timeline was read and no trusted comment names it); `Err` = the timeline could not be
/// read, which is NEVER folded into "no evidence" (G-523) — the caller refuses naming
/// the unmeasured read.
fn machine_landing_evidence(issue: u32, commit: &str) -> anyhow::Result<Option<String>> {
    // Prove READABILITY first, so an unreadable timeline takes the measurement-failure
    // arm instead of reading as an empty evidence set.
    read_issue_comments(issue).map_err(|e| anyhow::anyhow!(
        "could not read #{}'s comments to verify the landing-evidence precondition, so the evidence set is UNMEASURED: {}",
        issue, e
    ))?;
    let (trusted, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    Ok(trusted.iter().find_map(|c| {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        if body_names_commit(body, commit) { Some(body.trim().to_string()) } else { None }
    }))
}


/// `close-issue` — moved VERBATIM out of the dispatcher (ST-5 / AC2). The command
/// module applies the actor gate; this is the flow body.
pub(crate) fn close_issue_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
    let to_str = a.to_phase.as_deref().ok_or_else(|| anyhow::anyhow!("close-issue requires --to-phase done|canceled"))?;
    if to_str != "done" && to_str != "canceled" {
        anyhow::bail!("close-issue --to-phase must be done|canceled");
    }
    // TWO DISJOINT CHANNELS, ONE ACTION. `ACTION_SPECS` admits both roles because it
    // gates the ACTION, never its arguments, so the role/argument pairing is enforced
    // HERE in both directions: the orchestrator closes a completed SPEC (cleanup, the
    // spec's gates); the machinist closes a LANDED MACHINE EDIT (any phase, NO spec
    // gate, earned by the two proofs below). Neither role may use the other's channel.
    //
    // WHY THIS EXISTS: a machine edit belongs to no spec, and the doctrine is that it
    // must not ride a spec's gate. Before this channel the only `done` path ran through
    // cleanup ← post-audit ← audit ← testing ← implementation ← planning, so a landed,
    // verified machine edit could never be closed and accumulated forever as an open
    // `backlog` issue with its evidence comment sitting on the timeline.
    let maint_supplied = a.maint.is_some();
    let maint_commit: Option<String> = a.maint.as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let machine_close = maint_commit.is_some();
    if maint_supplied && !machine_close {
        let msg = "`--maint` requires the landed commit it declares (a bare 7–40 hex-character sha) — a blank declaration names nothing".to_string();
        append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    if machine_close && a.actor != "machinist" {
        let msg = format!(
            "`--maint` closes a LANDED MACHINE EDIT and is machinist-only (actor `{}` may not use it) — a completed spec is closed by the orchestrator from cleanup",
            a.actor
        );
        append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    if !machine_close && a.actor == "machinist" {
        let msg = "the machinist closes a machine edit ONLY with `--maint <commit>` (the landed-commit proof) — the spec close is the orchestrator's, from cleanup".to_string();
        append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    if machine_close && to_str != "done" {
        let msg = "`--maint` closes as done only — the declared landing commit proves a DONE close; a machine edit is not abandoned through it".to_string();
        append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    if to_str == "done" {
        if let Some(commit) = &maint_commit {
            // MACHINE CLOSE — NO spec gate. The change belongs to no spec, so it must
            // not ride one; the phase is irrelevant (a machine edit is not on a phase
            // chain). The two proofs ARE the gate, and both must hold.
            if phase == Phase::Done {
                let msg = "issue is already in done — nothing to close".to_string();
                append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            if let Err(reason) = machine_landing_commit_on_trunk(commit) {
                append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &reason)?;
                println!("BLOCKED: {}", reason);
                return Ok(());
            }
            match machine_landing_evidence(issue, commit) {
                Ok(Some(_)) => {}
                Ok(None) => {
                    let msg = format!(
                        "no posted landing-evidence comment names the declared commit `{}`. The second proof is the record: post ONE comment naming the landing (the PR / merged commit and the paths it carried — `--action comment --prefix Status`) and re-run. A machine close is earned by a commit on the trunk AND a comment that names it, never by a role asserting the work is finished",
                        commit
                    );
                    append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                Err(e) => {
                    append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &e.to_string())?;
                    println!("BLOCKED: {}", e);
                    return Ok(());
                }
            }
        } else {
            // SPEC CLOSE. A feature closes as done from the Cleanup phase (teardown
            // complete; the SI's success audit verdict was already recorded as the
            // audit → post-audit gate, and the post-audit ran before cleanup).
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
        if let Some(commit) = &maint_commit {
            // MACHINE CLOSE tail — the spec's teardown/outcome artefacts do not apply.
            // The terminal event is the SAME `close-issue` record every reader already
            // understands (health / improvement / cycle), carrying `closed_as: done`
            // plus the declared landing `maint` commit, so a later reader can join the
            // close to the trunk commit it was earned by.
            // R-4.1 close-at-done order: Final Status, the phase events (anchor last),
            // Status `Done`, `gh issue close --reason completed`, then `close-issue`.
            let _ = post_final_status(issue, None, None);
            if release_root_lease(issue) {
                println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (closed as done)", issue);
            }
            append_event_attrs(issue, "phase.completed", &a.actor, phase.as_str(), "success",
                &format!("completed {}", phase.as_str()), &[("phase", phase.as_str()), ("to", "done")])?;
            append_event_attrs(issue, "phase.started", &a.actor, "done", "success",
                "started done", &[("phase", "done"), ("from", phase.as_str())])?;
            // Mirror the done status onto the project Status field.
            let sync_outcome = sync_project_status(issue, "done");
            if let Some(reason) = sync_failure_reason(&sync_outcome) {
                println!("[project-status] machine close sync failure for #{}: {}", issue, reason);
            }
            // R-4.1: the machine CLOSES the issue itself — no manual human close step.
            run_gh(&["issue", "close", &issue.to_string(), "--reason", "completed"])?;
            println!("MACHINE CLOSE -> DONE: #{} closed on landed commit {} (Status 'Done')", issue, commit);
            append_event_attrs(issue, "close-issue", &a.actor, phase.as_str(), "success",
                &format!("closed on landed commit {} (done, Status 'Done')", commit),
                &[("closed_as", to_str), ("maint", commit)])?;
            return Ok(());
        }
        // SPEC CLOSE tail. The machine posts the ONE `## Final Status` closing comment,
        // mirrors the phase to Status `Done`, and CLOSES the issue itself (R-4.1 — no
        // manual human close step), then records the terminal `close-issue`.
        let _ = post_final_status(issue, a.body_file.as_deref(), a.token_export.as_deref());
        // Deterministic ad-hoc-script surfacing (#3077): re-run at the close
        // so the printed list + the `ad-hoc-scripts` event reflect the final
        // scratch tree even when the cleanup entry predates it. Additive and
        // best-effort — it never blocks the close.
        surface_adhoc_scripts(issue, &a.actor, phase.as_str());
        // M1 ROOT LEASE: the spec closed — release (never inferred).
        if release_root_lease(issue) {
            println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (closed as done)", issue);
        }
        append_event_attrs(issue, "phase.completed", &a.actor, phase.as_str(), "success", &format!("completed {}", phase.as_str()), &[("phase", phase.as_str()), ("to", "done")])?;
        append_event_attrs(issue, "phase.started", &a.actor, "done", "success", "started done", &[("phase", "done"), ("from", phase.as_str())])?;
        // G2: prune the issue's scratch dir at the done close (the final
        // status already consumed the ad-hoc inventory). Best-effort.
        if let Ok(root) = project_root() {
            let _ = std::fs::remove_dir_all(root.join(".opencode").join("tmp").join(issue.to_string()));
        }
        // Mirror the done status onto the project Status field.
        let sync_outcome = sync_project_status(issue, "done");
        if let Some(reason) = sync_failure_reason(&sync_outcome) {
            println!("[project-status] cleanup close sync failure for #{}: {}", issue, reason);
        }
        // R-4.1: the machine CLOSES the issue itself — no manual human close step.
        run_gh(&["issue", "close", &issue.to_string(), "--reason", "completed"])?;
        println!("CLEANUP -> DONE: #{} closed (Status 'Done', Final Status posted)", issue);
        append_event_attrs(issue, "close-issue", &a.actor, phase.as_str(), "success", "closed as done (Status 'Done', Final Status posted)", &[("closed_as", to_str)])?;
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
    Ok(())
}

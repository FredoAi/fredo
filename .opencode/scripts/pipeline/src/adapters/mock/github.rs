//! The mock `gh` store — issues, PRs, API, GraphQL and `jq`.

use crate::prelude::*;
use crate::adapters::mock::{mock_ensure_dir, mock_file, mock_next_counter, mock_read, mock_repo_name, mock_write};


pub(crate) fn mock_issue_path(n: u32) -> PathBuf {
    mock_file(&["issues", &format!("{}.json", n)])
}


pub(crate) fn mock_issue_exists(n: u32) -> bool {
    mock_issue_path(n).exists()
}


pub(crate) fn mock_read_issue(n: u32) -> serde_json::Value {
    let mut v = mock_read(&mock_issue_path(n))
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    // PS 5.1 ConvertTo-Json collapses empty arrays to `{}` and single-element
    // arrays to a bare object; normalize both so the machine always sees real
    // arrays for `labels` and `comments`.
    for key in ["labels", "comments"] {
        if let Some(val) = v.get_mut(key) {
            if !val.is_array() {
                *val = serde_json::json!([]);
            }
        }
    }
    // #3590 (ST-2): every mock issue exposes a GraphQL node id as `node_id`
    // (`NODE_<n>`), the REST shape `gh api repos/<r>/issues/<n> --jq .node_id`
    // reads. Injected ON READ so an issue written directly on disk by a harness
    // fixture (`Mock-IssueCreate`) resolves the same node id a created issue does.
    let has_node_id = v.get("node_id").and_then(|x| x.as_str()).map(|s| !s.is_empty()).unwrap_or(false);
    if !has_node_id {
        v["node_id"] = serde_json::json!(format!("NODE_{}", n));
    }
    v
}


pub(crate) fn mock_write_issue(n: u32, issue: &serde_json::Value) -> anyhow::Result<()> {
    mock_write(&mock_issue_path(n), &serde_json::to_string(issue)?)
}


pub(crate) fn mock_pr_path(n: u32) -> PathBuf {
    mock_file(&["prs", &format!("{}.json", n)])
}


pub(crate) fn mock_read_pr(n: u32) -> serde_json::Value {
    mock_read(&mock_pr_path(n))
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}


pub(crate) fn mock_write_pr(n: u32, pr: &serde_json::Value) -> anyhow::Result<()> {
    mock_write(&mock_pr_path(n), &serde_json::to_string(pr)?)
}


pub(crate) fn mock_ref_exists(branch: &str) -> bool {
    mock_file(&["refs", branch]).exists()
}


pub(crate) fn mock_ref_write(branch: &str) -> anyhow::Result<()> {
    mock_write(&mock_file(&["refs", branch]), "")
}


pub(crate) fn mock_ref_delete(branch: &str) -> anyhow::Result<()> {
    let _ = std::fs::remove_file(mock_file(&["refs", branch]));
    Ok(())
}


/// Local-branch refs (`refs/heads/*`) are stored separately from remote refs
/// (`refs/*`) so the mock can represent a local branch whose upstream is GONE —
/// the state `prune` must clean. `git branch`/`checkout -b` write here; `git push`
/// writes the remote store; `git push origin --delete` removes the remote only.
pub(crate) fn mock_local_ref_path(branch: &str) -> PathBuf {
    mock_file(&["local-refs", branch])
}


pub(crate) fn mock_local_ref_exists(branch: &str) -> bool {
    mock_local_ref_path(branch).exists()
}


pub(crate) fn mock_local_ref_write(branch: &str) -> anyhow::Result<()> {
    mock_write(&mock_local_ref_path(branch), "")
}


pub(crate) fn mock_local_ref_delete(branch: &str) -> anyhow::Result<()> {
    let _ = std::fs::remove_file(mock_local_ref_path(branch));
    Ok(())
}


/// Resolve a ref for the mock. A remote-tracking ref (`origin/...` or
/// `refs/remotes/...`) resolves to `remote-tracking-sha` when that marker is
/// present — the refresh model behind the stale-base harness leg: `git fetch`
/// copies `remote-tip-sha` into it, so a pre-fetch resolve sees the stale value
/// and a post-fetch resolve sees the fresh one. Every other ref is `mock-sha`.
pub(crate) fn mock_tracking_sha(raw: &str) -> String {
    if raw.starts_with("origin/") || raw.starts_with("refs/remotes/") {
        if let Some(sha) = mock_read(&mock_file(&["remote-tracking-sha"])) {
            let sha = sha.trim().to_string();
            if !sha.is_empty() {
                return sha;
            }
        }
    }
    "mock-sha".to_string()
}


/// Recursively list ref files under a store dir, returning `a/b`-joined names
/// (the store nests `spec/5` as `spec/5` on disk).
pub(crate) fn mock_list_refs(dir: &Path) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for e in entries.flatten() {
            let p = e.path();
            let name = p.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()).unwrap_or_default();
            if name.is_empty() { continue; }
            if p.is_dir() {
                for sub in mock_list_refs(&p) {
                    out.push(format!("{}/{}", name, sub));
                }
            } else {
                out.push(name);
            }
        }
    }
    out.sort();
    out
}


pub(crate) fn mock_commits_ahead(branch: &str) -> u64 {
    mock_read(&mock_file(&["commits", branch]))
        .and_then(|c| c.trim().parse::<u64>().ok())
        .unwrap_or(0)
}


pub(crate) fn mock_set_commits_ahead(branch: &str, count: u64) -> anyhow::Result<()> {
    mock_write(&mock_file(&["commits", branch]), &count.to_string())
}


// ── Mock branch PROVENANCE (#3243) ───────────────────────────────────────────
// The ownership guard asks git two questions that the mock's placeholder refs
// cannot answer: which paths a branch's tip carries, and which blob it stores for
// one of them. `branch-paths/<branch>` declares a synthetic tree (one path per
// line), and every derived id is a function of (branch, path) — so two branches
// holding the SAME bytes still produce different ids, and "the blob equals that
// branch's copy" is a discriminating reading rather than a tautology (G-520).

/// `origin/spec/3201` / `refs/remotes/origin/spec/3201` / `spec/3201` → `spec/3201`.
pub(crate) fn mock_normalize_branch(rev: &str) -> String {
    rev.strip_prefix("refs/remotes/")
        .or_else(|| rev.strip_prefix("refs/heads/"))
        .or_else(|| rev.strip_prefix("origin/"))
        .unwrap_or(rev)
        .to_string()
}


/// Split a `<rev>:<path>` spec. A Windows drive letter (`C:/…`) is not a rev, but
/// nothing here is ever handed one — rev specs are repo-relative paths only.
pub(crate) fn mock_split_rev_path(spec: &str) -> (String, String) {
    match spec.split_once(':') {
        Some((rev, path)) => (mock_normalize_branch(rev), path.to_string()),
        None => (String::new(), spec.to_string()),
    }
}


/// The synthetic tree `branch` carries (from `branch-paths/<branch>`); empty when
/// the harness never declared one — i.e. that branch carries nothing.
pub(crate) fn mock_branch_paths(branch: &str) -> Vec<String> {
    mock_read(&mock_file(&["branch-paths", branch]))
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}


pub(crate) fn mock_branch_carries(branch: &str, path: &str) -> bool {
    if branch.is_empty() {
        return false;
    }
    if mock_branch_paths(branch).iter().any(|p| p == path) {
        return true;
    }
    // A BRANCH CARRIES THE WHOLE TREE, NOT ITS DELTA (the model fix). Real git answers
    // `cat-file -e <rev>:<path>` TRUE for every tracked path on every branch, which is
    // why a trunk path must never be read as an ownership signal. The mock previously
    // modelled a branch as exactly the paths its fixture CHANGED, so it could not
    // produce that reading at all — a pin built on it would have "measured" a branch
    // that git never produces (G-539: the instrument, not the subject). `branch-paths/main`
    // is the modelled trunk; its path set is on every other branch.
    branch != "main" && mock_branch_paths("main").iter().any(|p| p == path)
}


/// The blob id `branch` stores for `path` — a function of the PAIR, so two
/// branches holding the same path never share an id unless the harness says so.
pub(crate) fn mock_branch_blob(branch: &str, path: &str) -> Option<String> {
    if !mock_branch_carries(branch, path) {
        return None;
    }
    Some(mock_synth_tip_sha(&format!("{}:{}", branch, path)))
}


/// A deterministic 40-hex id derived from `seed` (FNV-1a, repeated to length).
pub(crate) fn mock_synth_tip_sha(seed: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    let mut out = String::new();
    while out.len() < 40 {
        for b in seed.as_bytes() {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
        out.push_str(&format!("{:016x}", h));
        h = h.wrapping_add(0x9e3779b97f4a7c15);
    }
    out.truncate(40);
    out
}


pub(crate) fn mock_contents_path(branch: &str, path: &str) -> PathBuf {
    mock_file(&["contents", branch, path])
}


/// Emulate the `gh` CLI surface the state machine uses, against the mock store.
/// Returns exactly what `gh` would print (URLs, JSON) so the machine's parsers
/// (`rsplit('/')` on created-issue URLs, `--jq`-style field reads, array length
/// counts) work unchanged.
pub(crate) fn mock_gh(args: &[&str]) -> anyhow::Result<String> {
    let sub = args.first().copied().unwrap_or("");
    match sub {
        "repo" => {
            if args[1..].iter().any(|a| *a == "nameWithOwner") {
                Ok(mock_repo_name())
            } else {
                Ok(String::new())
            }
        }
        "issue" => mock_gh_issue(args),
        "pr" => mock_gh_pr(args),
        "api" => mock_gh_api(args),
        "image" => mock_gh_image(args),
        _ => anyhow::bail!("mock gh: unsupported subcommand `{}` ({})", sub, args.join(" ")),
    }
}


/// Emulate `gh image <file> [--repo owner/repo]` (the gh-image extension) — returns
/// the same reference shape it prints for an image so `upload-evidence` can parse the
/// `user-attachments` URL offline without touching the network.
pub(crate) fn mock_gh_image(args: &[&str]) -> anyhow::Result<String> {
    let file = args.get(1).copied().unwrap_or("image.png");
    let name = std::path::Path::new(file).file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image.png".to_string());
    let n = mock_next_counter("asset");
    Ok(format!("![{}](https://github.com/user-attachments/assets/mock-{})", name, n))
}


/// Emulate `gh issue comment ... --attach <rel>#<alt> ...` with the child's cwd
/// set to `dir` (#3368, ST-3).
///
/// Real `gh` resolves each `--attach <rel>#<alt>` against the process cwd,
/// uploads the file, and REWRITES a matching relative body reference IN PLACE to
/// a `user-attachments` URL, keeping the body's own alt text. AC1's offline
/// receipt must observe that REWRITE — an assertion about argv text proves
/// nothing about what lands on the timeline — so this arm reproduces it:
///
/// - resolves each attach against `dir` and ERRORS on a missing file;
/// - rewrites the `![alt](rel)` construct whose target equals `rel` in place to
///   `![alt](https://github.com/user-attachments/assets/mock-<n>)`, preserving the
///   body's own alt;
/// - appends an image reference when no construct matches;
/// - records the attach list on the comment record (`attachments`, each
///   `{ rel, alt, url }`) so the harness can assert the SET that was attached.
///
/// Every other `gh` call ignores the directory exactly as the pre-seam simulator
/// did. The body-file read path and `mock_gh_image` are unchanged, and this
/// function never contacts the network.
pub(crate) fn mock_gh_in_dir(dir: &Path, args: &[&str]) -> anyhow::Result<String> {
    let is_issue_comment = args.first() == Some(&"issue") && args.get(1) == Some(&"comment");
    if !is_issue_comment {
        // Only the verdict post needs cwd-relative attach resolution.
        return mock_gh(args);
    }
    let n = args.get(2).and_then(|a| a.parse::<u32>().ok()).ok_or_else(|| anyhow::anyhow!("mock gh issue comment: no issue number"))?;
    let body_file = args.windows(2).find(|w| w[0] == "--body-file").and_then(|w| w.get(1)).copied();
    let mut body = body_file.map(|f| mock_read(&PathBuf::from(f)).unwrap_or_default()).unwrap_or_default();
    let mut attachments: Vec<serde_json::Value> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        if args[i] != "--attach" {
            i += 1;
            continue;
        }
        if let Some(spec) = args.get(i + 1).copied() {
            let (rel, alt) = match spec.split_once('#') {
                Some((r, a)) => (r, a),
                None => (spec, ""),
            };
            let path = dir.join(rel);
            if !path.is_file() {
                anyhow::bail!("mock gh issue comment --attach: no such file `{}` (resolved against `{}`)", rel, dir.display());
            }
            let url = format!("https://github.com/user-attachments/assets/mock-{}", mock_next_counter("asset"));
            body = rewrite_or_append_ref(&body, rel, &url, alt);
            attachments.push(serde_json::json!({ "rel": rel, "alt": alt, "url": url }));
        }
        i += 2;
    }
    let author = env::var("FREDO_MOCK_COMMENT_AUTHOR").unwrap_or_else(|_| "OWNER".into());
    let mut issue = mock_read_issue(n);
    let mut comments = issue.get("comments").cloned().unwrap_or_else(|| serde_json::json!([]));
    // A post with NO attach keeps the pre-#3368 record shape byte-identical, so
    // every existing pin reads the same store it always did.
    let mut record = serde_json::json!({ "body": body, "authorAssociation": author });
    if !attachments.is_empty() {
        record["attachments"] = serde_json::json!(attachments);
    }
    if let Some(a) = comments.as_array_mut() {
        a.push(record);
    }
    issue["comments"] = comments;
    mock_write_issue(n, &issue)?;
    Ok(String::new())
}


/// Rewrite the `![alt](rel)` construct whose target equals `rel` to `![alt](url)`,
/// keeping the body's OWN alt text (real gh rewrites in place and keeps it).
/// When no construct matches, append a fresh image reference so the upload is
/// still observable in the posted body. Byte spans are taken at ASCII
/// delimiters (`![`, `]`, `(`, `)`), so no slice can split a UTF-8 character.
fn rewrite_or_append_ref(body: &str, rel: &str, url: &str, alt: &str) -> String {
    let bytes = body.as_bytes();
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        if bytes[i] == b'!' && bytes[i + 1] == b'[' {
            if let Some(close_alt) = body[i + 2..].find(']').map(|o| i + 2 + o) {
                if bytes.get(close_alt + 1) == Some(&b'(') {
                    if let Some(close_t) = body[close_alt + 2..].find(')').map(|o| close_alt + 2 + o) {
                        if &body[close_alt + 2..close_t] == rel {
                            let mut out = String::with_capacity(body.len() + url.len());
                            out.push_str(&body[..close_alt + 2]);
                            out.push_str(url);
                            out.push_str(&body[close_t..]);
                            return out;
                        }
                        i = close_t + 1;
                        continue;
                    }
                }
            }
        }
        i += 1;
    }
    let sep = if body.ends_with('\n') { "" } else { "\n" };
    format!("{}{}![{}]({})\n", body, sep, alt, url)
}


pub(crate) fn mock_gh_issue(args: &[&str]) -> anyhow::Result<String> {
    let op = args.get(1).copied().unwrap_or("");
    match op {
        "create" => {
            let mut title = String::new();
            let mut body = String::new();
            // The label surface is REPEATABLE (#3591 ST-8): the machine applies one
            // `--label area:<slug>` plus one `--label <family>:<slug>` per value, so
            // every occurrence is KEPT. The single `label` variable this arm used to
            // carry silently overwrote each earlier `--label` with the next, dropping
            // every label but the last — a one-entry reading is a FAILED INSTRUMENT,
            // not a pass (the R-2.4 two-label drive reddens on exactly this shape).
            let mut labels: Vec<String> = Vec::new();
            let mut issue_type: Option<String> = None;
            let mut i = 2;
            while i < args.len() {
                match args[i] {
                    "--title" => { title = args.get(i + 1).copied().unwrap_or("").to_string(); i += 2; }
                    "--body-file" => {
                        if let Some(f) = args.get(i + 1) {
                            body = mock_read(&PathBuf::from(f)).unwrap_or_default();
                        }
                        i += 2;
                    }
                    "--label" => {
                        if let Some(l) = args.get(i + 1) {
                            labels.push(l.to_string());
                        }
                        i += 2;
                    }
                    // The native Issue Type (#3591 ST-3): `gh issue create --type
                    // <canonical name>`. Stored in the REST `IssueType` object shape
                    // so the `gh api repos/<r>/issues/<n>` read, the `view --json
                    // issueType` projection and `Mock-IssueType <N>` all resolve the
                    // SAME `type.name` the machine asked for.
                    "--type" => {
                        if let Some(t) = args.get(i + 1) {
                            issue_type = Some(t.to_string());
                        }
                        i += 2;
                    }
                    // The caller set is CLOSED: `--title`, `--body-file`, `--label`
                    // and `--type` are the only flags any caller passes. The former
                    // `_ => { i += 1; }` skipped an unmodelled flag and still returned
                    // success — the "an unknown flag reads as success" shape this
                    // simulator exists to catch (the edit arm's #3355 fix, applied to
                    // this arm). Fail loudly and NAME the flag.
                    other => anyhow::bail!("mock gh issue create: unsupported flag `{}`", other),
                }
            }
            let n = mock_next_counter("issue");
            let label_objs: Vec<serde_json::Value> =
                labels.iter().map(|l| serde_json::json!({ "name": l })).collect();
            let mut issue = serde_json::json!({
                "number": n,
                "node_id": format!("NODE_{}", n),
                "title": title,
                "body": body,
                "state": "OPEN",
                "labels": label_objs,
                "comments": [],
            });
            if let Some(t) = issue_type {
                issue["type"] = serde_json::json!({ "name": t });
            }
            mock_write_issue(n, &issue)?;
            Ok(format!("https://github.com/{}/issues/{}", mock_repo_name(), n))
        }
        "view" => {
            let n = args.get(2).and_then(|a| a.parse::<u32>().ok()).ok_or_else(|| anyhow::anyhow!("mock gh issue view: no issue number"))?;
            // Unknown issue numbers (e.g. the harness fixture #633, which exists on
            // real GitHub but not in a fresh mock store) resolve to a default OPEN
            // issue with no labels — mirrors gh's behavior for a real-but-empty issue.
            let issue = if mock_issue_exists(n) { mock_read_issue(n) } else {
                serde_json::json!({ "number": n, "title": "", "body": "", "state": "OPEN", "labels": [], "comments": [] })
            };
            let with_comments = args.iter().any(|a| *a == "--comments");
            let json_fields = args.windows(2).find(|w| w[0] == "--json").and_then(|w| w.get(1)).copied();
            let jq = args.windows(2).find(|w| w[0] == "--jq").and_then(|w| w.get(1)).copied();
            // FIDELITY (#3304): real gh REJECTS `--comments` together with `--json`
            // ("specify only one of --comments or --json", exit 1). This simulator
            // accepted the pair and answered with the comments, so the bad shape read
            // as a healthy timeline here while every REAL read came back empty and the
            // testing exit gate refused a verdict that was actually posted. Reproduce
            // the refusal: the harness must see what the host's gh sees.
            if with_comments && json_fields.is_some() {
                return Err(anyhow::anyhow!("specify only one of --comments or --json"));
            }
            // A comments read is `--comments`, or the `comments` field of `--json`
            // (real gh answers `{"comments": [...]}` either way; the machine uses the
            // `--json comments` form, #3304).
            let wants_comments = json_fields.map(|f| f.split(',').any(|x| x.trim() == "comments")).unwrap_or(false);
            if with_comments || wants_comments {
                let comments = issue.get("comments").cloned().unwrap_or_else(|| serde_json::json!([]));
                let out = serde_json::json!({ "comments": comments });
                if let Some(q) = jq {
                    return Ok(mock_jq(&out, q));
                }
                return Ok(serde_json::to_string(&out)?);
            }
            let fields: Vec<&str> = json_fields.map(|f| f.split(',').collect()).unwrap_or_default();
            if fields.iter().any(|f| *f == "body") && fields.len() == 1 {
                return Ok(issue.get("body").and_then(|b| b.as_str()).unwrap_or("").to_string());
            }
            let mut out = serde_json::json!({});
            for f in fields {
                match f {
                    "state" => { out["state"] = issue.get("state").cloned().unwrap_or_else(|| serde_json::json!("OPEN")); }
                    "labels" => { out["labels"] = issue.get("labels").cloned().unwrap_or_else(|| serde_json::json!([])); }
                    "title" => { out["title"] = issue.get("title").cloned().unwrap_or_else(|| serde_json::json!("")); }
                    "body" => { out["body"] = issue.get("body").cloned().unwrap_or_else(|| serde_json::json!("")); }
                    // The native Issue Type (#3591 ST-8): the field `gh issue view
                    // --json issueType` returns — the REST `IssueType` object, or
                    // `null` when the issue carries no type (P6b's live payload).
                    "issueType" => { out["issueType"] = issue.get("type").cloned().unwrap_or(serde_json::Value::Null); }
                    _ => {}
                }
            }
            if let Some(q) = jq {
                return Ok(mock_jq(&out, q));
            }
            Ok(serde_json::to_string(&out)?)
        }
        "comment" => {
            let n = args.get(2).and_then(|a| a.parse::<u32>().ok()).ok_or_else(|| anyhow::anyhow!("mock gh issue comment: no issue number"))?;
            let body_file = args.windows(2).find(|w| w[0] == "--body-file").and_then(|w| w.get(1)).copied();
            let body = body_file.map(|f| mock_read(&PathBuf::from(f)).unwrap_or_default()).unwrap_or_default();
            // The pipeline's posting principal is a write-access role (`OWNER` in the
            // mock — the real machine runs as the maintainer / bot-mannequin). Each
            // comment carries its `authorAssociation` so the trusted-author filter
            // (ST-4) can distinguish the pipeline's own comments from external ones.
            let author = env::var("FREDO_MOCK_COMMENT_AUTHOR").unwrap_or_else(|_| "OWNER".into());
            let mut issue = mock_read_issue(n);
            let mut comments = issue.get("comments").cloned().unwrap_or_else(|| serde_json::json!([]));
            comments.as_array_mut().map(|a| a.push(serde_json::json!({ "body": body, "authorAssociation": author })));
            issue["comments"] = comments;
            mock_write_issue(n, &issue)?;
            Ok(String::new())
        }
        "edit" => {
            let n = args.get(2).and_then(|a| a.parse::<u32>().ok()).ok_or_else(|| anyhow::anyhow!("mock gh issue edit: no issue number"))?;
            let mut issue = mock_read_issue(n);
            let mut labels: Vec<serde_json::Value> = issue.get("labels").cloned().unwrap_or_else(|| serde_json::json!([]))
                .as_array().cloned().unwrap_or_default();
            // Which channels THIS invocation carried. The journal below records it so
            // a pin can distinguish ONE invocation from two and a title-only call
            // from one that also re-sent the body. The mock deliberately implements
            // NO idempotency: a mock that suppressed a re-sent body would hide the
            // very defect (a silent re-send) the journal exists to catch.
            let mut title_sent = false;
            let mut body_sent = false;
            let mut type_sent = false;
            let mut i = 3;
            while i < args.len() {
                match args[i] {
                    "--add-label" => {
                        if let Some(l) = args.get(i + 1) {
                            if !labels.iter().any(|x| x["name"].as_str() == Some(*l)) {
                                labels.push(serde_json::json!({ "name": l }));
                            }
                        }
                        i += 2;
                    }
                    "--remove-label" => {
                        if let Some(l) = args.get(i + 1) {
                            labels.retain(|x| x["name"].as_str() != Some(*l));
                        }
                        i += 2;
                    }
                    "--title" => {
                        if let Some(t) = args.get(i + 1) {
                            issue["title"] = serde_json::json!(*t);
                        }
                        title_sent = true;
                        i += 2;
                    }
                    "--body-file" => {
                        if let Some(f) = args.get(i + 1) {
                            issue["body"] = serde_json::json!(mock_read(&PathBuf::from(f)).unwrap_or_default());
                        }
                        body_sent = true;
                        i += 2;
                    }
                    // The native Issue Type write/clear (#3591 ST-8): `gh issue edit
                    // <n> --type <name>` sets it, `--remove-type` clears it (a
                    // boolean, no value). Modelled so the flag is never a hard
                    // failure, and the store keeps the REST `IssueType` object shape
                    // the read paths resolve.
                    "--type" => {
                        if let Some(t) = args.get(i + 1) {
                            issue["type"] = serde_json::json!({ "name": *t });
                        }
                        type_sent = true;
                        i += 2;
                    }
                    "--remove-type" => {
                        if let Some(o) = issue.as_object_mut() {
                            o.remove("type");
                        }
                        type_sent = true;
                        i += 1;
                    }
                    // The `gh issue edit` caller set is CLOSED: `--add-label`,
                    // `--remove-label`, `--title`, `--body-file`, `--type` and
                    // `--remove-type` are the only flags any caller passes. This arm
                    // used to skip an unmodeled flag and still return success — the
                    // "an unknown flag reads as success" shape this simulator exists
                    // to catch, so it fails loudly and names the flag instead
                    // (#3355 / R-7).
                    other => anyhow::bail!("mock gh issue edit: unsupported flag `{}`", other),
                }
            }
            issue["labels"] = serde_json::json!(labels);
            mock_write_issue(n, &issue)?;
            // ONE journal line per `gh issue edit` invocation, written AFTER the
            // store update so a line can only exist for a write that happened. The
            // channel record is EXTENDED (never re-shaped): `type` joins the
            // existing `title`/`body` booleans, so a pin can distinguish a type-only
            // edit from a label-only one, and every pin that reads `title`/`body` or
            // counts the lines keeps reading the same values.
            let journal = mock_file(&["state", "gh-issue-edits", &format!("{}.jsonl", n)]);
            if let Some(parent) = journal.parent() {
                mock_ensure_dir(parent);
            }
            let line = format!(
                "{}\n",
                serde_json::to_string(&serde_json::json!({ "title": title_sent, "body": body_sent, "type": type_sent }))?
            );
            {
                use std::io::Write as _;
                let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&journal)?;
                f.write_all(line.as_bytes())?;
            }
            Ok(String::new())
        }
        "close" => {
            let n = args.get(2).and_then(|a| a.parse::<u32>().ok()).ok_or_else(|| anyhow::anyhow!("mock gh issue close: no issue number"))?;
            let mut issue = mock_read_issue(n);
            issue["state"] = serde_json::json!("CLOSED");
            mock_write_issue(n, &issue)?;
            Ok(String::new())
        }
        "list" => {
            // gh issue list --state open --label blocked --json number
            // gh issue list --state open --search "Parent: Implementation Plan #N" --json number
            // gh issue list --state open --json number,labels,title   (hardening enumeration, ST-1)
            let state = args.windows(2).find(|w| w[0] == "--state").and_then(|w| w.get(1)).copied().unwrap_or("");
            let label = args.windows(2).find(|w| w[0] == "--label").and_then(|w| w.get(1)).copied();
            let search = args.windows(2).find(|w| w[0] == "--search").and_then(|w| w.get(1)).copied();
            let json_fields: Vec<String> = args.windows(2).find(|w| w[0] == "--json")
                .and_then(|w| w.get(1))
                .map(|v| v.split(',').map(|s| s.trim().to_string()).collect())
                .unwrap_or_default();
            let mut items: Vec<serde_json::Value> = Vec::new();
            let dir = mock_file(&["issues"]);
            if let Ok(entries) = std::fs::read_dir(&dir) {
                for e in entries.flatten() {
                    let file = e.path();
                    let Some(name) = file.file_stem().and_then(|s| s.to_str()) else { continue; };
                    let Ok(n) = name.parse::<u32>() else { continue; };
                    let issue = mock_read_issue(n);
                    let is_open = issue.get("state").and_then(|s| s.as_str()).unwrap_or("") == "OPEN";
                    let has_label = label.map(|l| issue.get("labels").and_then(|v| v.as_array()).map(|a| a.iter().any(|x| x["name"].as_str() == Some(l))).unwrap_or(false)).unwrap_or(true);
                    let matches_search = search.map(|q| {
                        let q = q.trim_matches('"');
                        let q = q.trim_start_matches("Parent: Implementation Plan #");
                        let haystack = format!("{} {}", issue.get("title").and_then(|v| v.as_str()).unwrap_or(""), issue.get("body").and_then(|v| v.as_str()).unwrap_or(""));
                        haystack.contains(q)
                    }).unwrap_or(true);
                    if state == "open" && is_open && has_label && matches_search {
                        // The native Issue Type (#3591 ST-8) joins the list item so
                        // `--json issueType` projects it, exactly as `view` does.
                        let full = serde_json::json!({
                            "number": n,
                            "title": issue.get("title").cloned().unwrap_or_else(|| serde_json::json!("")),
                            "labels": issue.get("labels").cloned().unwrap_or_else(|| serde_json::json!([])),
                            "body": issue.get("body").cloned().unwrap_or_else(|| serde_json::json!("")),
                            "issueType": issue.get("type").cloned().unwrap_or(serde_json::Value::Null),
                        });
                        items.push(full);
                    }
                }
            }
            if args.iter().any(|a| *a == "--json") {
                // Project each item onto the requested `--json` fields (default: number).
                let frame: Vec<serde_json::Value> = items.iter().map(|it| {
                    let mut out = serde_json::json!({});
                    for f in &json_fields {
                        if let Some(v) = it.get(f.as_str()) {
                            out[f.as_str()] = v.clone();
                        }
                    }
                    out
                }).collect();
                Ok(serde_json::to_string(&serde_json::json!(frame))?)
            } else {
                Ok(items.iter().map(|n| n["number"].as_u64().unwrap_or(0).to_string()).collect::<Vec<_>>().join("\n"))
            }
        }
        _ => anyhow::bail!("mock gh issue: unsupported op `{}`", op),
    }
}


pub(crate) fn mock_gh_pr(args: &[&str]) -> anyhow::Result<String> {
    let op = args.get(1).copied().unwrap_or("");
    match op {
        "list" => {
            // gh pr list --head spec/N --state open|merged --json number
            let head = args.windows(2).find(|w| w[0] == "--head").and_then(|w| w.get(1)).copied().unwrap_or("");
            let state = args.windows(2).find(|w| w[0] == "--state").and_then(|w| w.get(1)).copied().unwrap_or("open");
            // MEASUREMENT-FAILURE MODEL (#3241) — the sibling defect lives HERE, in
            // how an unreadable response is turned into a count:
            //   `gh-list-garbage`   → a 2xx with an unparseable payload (a truncated/
            //                         garbled response). MUST become a measurement
            //                         error, never "no merged PR".
            //   `gh-list-not-array` → valid JSON of the wrong shape (an object where
            //                         an array was promised).
            //   `gh-list-fail`      → a hard `gh` failure (non-zero exit).
            // State-scoped so a test can break ONE read without breaking the other.
            let marker = |name: &str| -> bool {
                let base = mock_file(&[name]);
                if !base.exists() {
                    return false;
                }
                // Content (optional) narrows the marker to one --state value.
                match mock_read(&base) {
                    Some(c) if !c.trim().is_empty() => c.trim() == state,
                    _ => true,
                }
            };
            if marker("gh-list-fail") {
                anyhow::bail!("gh pr list failed: HTTP 502: Bad Gateway");
            }
            if marker("gh-list-garbage") {
                return Ok("<<< not json: the connection was reset mid-response".to_string());
            }
            if marker("gh-list-not-array") {
                return Ok("{\"message\":\"Bad credentials\"}".to_string());
            }
            let mut nums = Vec::new();
            let dir = mock_file(&["prs"]);
            if let Ok(entries) = std::fs::read_dir(&dir) {
                for e in entries.flatten() {
                    let file = e.path();
                    let Some(name) = file.file_stem().and_then(|s| s.to_str()) else { continue; };
                    let Ok(n) = name.parse::<u32>() else { continue; };
                    let pr = mock_read_pr(n);
                    let pr_head = pr.get("head").and_then(|v| v.as_str()).unwrap_or("");
                    let pr_state = pr.get("state").and_then(|v| v.as_str()).unwrap_or("");
                    let match_state = if state == "merged" { pr_state == "MERGED" } else { pr_state == "OPEN" };
                    if pr_head == head && match_state {
                        // `headRefOid` is gh's durable record of the branch tip that
                        // was merged — the anchor `verification_status` falls back to
                        // when `prune` already deleted the `spec/<N>` ref (#3197).
                        let oid = pr.get("headRefOid").and_then(|v| v.as_str()).unwrap_or("mock-sha");
                        // `url` is what `maint-pr`'s merged-PR reconciliation records
                        // on the `maint-pr` event (#3192).
                        nums.push(serde_json::json!({
                            "number": n,
                            "headRefOid": oid,
                            "url": format!("https://github.com/{}/pull/{}", mock_repo_name(), n),
                        }));
                    }
                }
            }
            Ok(serde_json::to_string(&serde_json::json!(nums))?)
        }
        "view" => {
            let p = args.get(2).ok_or_else(|| anyhow::anyhow!("mock gh pr view: no pr number"))?.to_string();
            let n = p.trim_start_matches('#').parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh pr view: bad pr `{}`", p))?;
            if !mock_pr_path(n).exists() {
                anyhow::bail!("mock gh pr view #{}: not found", n);
            }
            let pr = mock_read_pr(n);
            // `mergeable` follows the `spec-merge-conflict` marker so the
            // `sync-spec-branch` post-merge verification is exercisable offline.
            let mergeable = if mock_file(&["spec-merge-conflict"]).exists() { "CONFLICTING" } else { "MERGEABLE" };
            // CHECK ROLLUP (`land-machine-pr`, Delta 3). The stored rollup is the
            // DEFAULT; the `validate-check` marker overrides it so a pin can drive every
            // arm — and the DEFAULT is the EMPTY rollup, never a synthetic green. A mock
            // whose default were "validate: SUCCESS" would make the green pin
            // indistinguishable from an always-true branch (G-520).
            //
            // Content: `success` | `failure` | `pending` | `skipped` | `absent` |
            // `all-skipped` | `empty`. `all-skipped` is the Delta-3 shape that must
            // REDDEN: the aggregate `validate` is SUCCESS while every leg SKIPPED.
            let rollup = if let Some(raw) = mock_read(&mock_file(&["validate-check"])) {
                let mode = raw.trim();
                let entry = |name: &str, status: &str, conclusion: &str| serde_json::json!({
                    "name": name, "status": status, "conclusion": conclusion
                });
                match mode {
                    "absent" | "empty" => serde_json::json!([]),
                    "success" => serde_json::json!([
                        entry("validate", "COMPLETED", "SUCCESS"),
                        entry("docs-validate", "COMPLETED", "SUCCESS"),
                    ]),
                    "failure" => serde_json::json!([
                        entry("validate", "COMPLETED", "FAILURE"),
                        entry("docs-validate", "COMPLETED", "FAILURE"),
                    ]),
                    "pending" => serde_json::json!([
                        entry("validate", "IN_PROGRESS", ""),
                        entry("docs-validate", "IN_PROGRESS", ""),
                    ]),
                    "skipped" => serde_json::json!([
                        entry("validate", "COMPLETED", "SUCCESS"),
                        entry("docs-validate", "COMPLETED", "SKIPPED"),
                    ]),
                    "all-skipped" => serde_json::json!([
                        entry("validate", "COMPLETED", "SUCCESS"),
                        entry("paths", "COMPLETED", "SUCCESS"),
                        entry("docs-validate", "COMPLETED", "SKIPPED"),
                        entry("rust-validate", "COMPLETED", "SKIPPED"),
                        entry("ui-validate", "COMPLETED", "SKIPPED"),
                    ]),
                    _ => pr.get("statusCheckRollup").cloned().unwrap_or_else(|| serde_json::json!([])),
                }
            } else {
                pr.get("statusCheckRollup").cloned().unwrap_or_else(|| serde_json::json!([]))
            };
            let out = serde_json::json!({
                "state": pr.get("state").cloned().unwrap_or_else(|| serde_json::json!("OPEN")),
                "mergeable": mergeable,
                "mergeStateStatus": pr.get("mergeStateStatus").cloned().unwrap_or_else(|| serde_json::json!("CLEAN")),
                "statusCheckRollup": rollup,
            });
            Ok(serde_json::to_string(&out)?)
        }
        "create" => {
            // gh pr create --base main --head spec/N --title T --body B
            let mut base = "main";
            let mut head = "";
            let mut title = "";
            let mut body = "";
            let mut i = 2;
            while i < args.len() {
                match args[i] {
                    "--base" => { base = args.get(i + 1).copied().unwrap_or("main"); i += 2; }
                    "--head" => { head = args.get(i + 1).copied().unwrap_or(""); i += 2; }
                    "--title" => { title = args.get(i + 1).copied().unwrap_or(""); i += 2; }
                    "--body" => { body = args.get(i + 1).copied().unwrap_or(""); i += 2; }
                    _ => { i += 1; }
                }
            }
            let n = mock_next_counter("pr");
            // `headRefOid` mirrors what mock git reports for the branch tip
            // (`mock-sha`) — the merged-PR anchor for the #3197 close-guard fallback.
            // `pr-head-sha` overrides it so a test can model a superseded head.
            let head_oid = mock_read(&mock_file(&["pr-head-sha"]))
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "mock-sha".to_string());
            let pr = serde_json::json!({
                "number": n,
                "head": head,
                "headRefOid": head_oid,
                "base": base,
                "title": title,
                "body": body,
                "state": "OPEN",
                "mergeStateStatus": "CLEAN",
                "statusCheckRollup": [],
            });
            mock_write_pr(n, &pr)?;
            Ok(format!("https://github.com/{}/pull/{}", mock_repo_name(), n))
        }
        "close" => {
            // gh pr close <n> — the maint-pr failed-attempt recovery path closes a
            // stale OPEN `maint/<N>` PR before recreating it (#3075).
            let p = args.get(2).ok_or_else(|| anyhow::anyhow!("mock gh pr close: no pr number"))?.to_string();
            let n = p.trim_start_matches('#').parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh pr close: bad pr `{}`", p))?;
            if !mock_pr_path(n).exists() {
                anyhow::bail!("mock gh pr close #{}: not found", n);
            }
            let mut pr = mock_read_pr(n);
            pr["state"] = serde_json::json!("CLOSED");
            mock_write_pr(n, &pr)?;
            Ok(String::new())
        }
        "merge" => {
            let p = args.get(2).ok_or_else(|| anyhow::anyhow!("mock gh pr merge: no pr number"))?.to_string();
            let n = p.trim_start_matches('#').parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh pr merge: bad pr `{}`", p))?;
            // The mock models BOTH merge shapes. A FORCED merge (`--admin`/`--auto`) is
            // retained as a CONTROL (and for any legacy caller): the pipeline's
            // maintenance gates now merge through the reviewed plain `--squash` route
            // (no `--admin`), so a regression to a force-merge is still caught. The
            // forced arm's markers drive its failure branches deterministically:
            // `maint-merge-closed` → CLOSED (verification errors) and `maint-merge-pending`
            // → OPEN (the poll times out); the non-forced arm honours `pr-merge-*` below.
            let forced = args.iter().any(|a| *a == "--admin" || *a == "--auto");
            // The MERGE ARGV is recorded so a pin can assert the ABSENCE of `--admin`
            // — the property that makes `land-machine-pr` reviewed. Reading it off the
            // source text instead would be a grep, not a measurement of what ran.
            let _ = mock_write(&mock_file(&["last-pr-merge-args"]), &args.join(" "));
            let mut pr = mock_read_pr(n);
            if forced {
                if mock_file(&["maint-merge-closed"]).exists() {
                    pr["state"] = serde_json::json!("CLOSED");
                } else if mock_file(&["maint-merge-pending"]).exists() {
                    pr["state"] = serde_json::json!("OPEN");
                } else {
                    pr["state"] = serde_json::json!("MERGED");
                }
            } else {
                // A non-forced merge (the reviewed route) honours its OWN markers, so a
                // pin can drive "the merge did not land" without touching the forced
                // path's levers.
                if mock_file(&["pr-merge-closed"]).exists() {
                    pr["state"] = serde_json::json!("CLOSED");
                } else if mock_file(&["pr-merge-pending"]).exists() {
                    pr["state"] = serde_json::json!("OPEN");
                } else {
                    pr["state"] = serde_json::json!("MERGED");
                }
            }
            mock_write_pr(n, &pr)?;
            // #3192: model the exact live shape — the merge LANDED remotely but the
            // command still exited non-zero on its LOCAL post-merge step (gh's
            // `--delete-branch` checkout refused). The machine must verify the PR's
            // STATE, not trust the exit code.
            if mock_file(&["maint-merge-command-error"]).exists() {
                anyhow::bail!(
                    "failed to run git: error: Your local changes to the following files would be overwritten by checkout:\n\tapps/tauri/src-tauri/Cargo.toml"
                );
            }
            Ok(String::new())
        }
        _ => anyhow::bail!("mock gh pr: unsupported op `{}`", op),
    }
}


pub(crate) fn mock_gh_api(args: &[&str]) -> anyhow::Result<String> {
    // gh api repos/owner/repo/contents/PATH?ref=B   (GET, returns {sha} or 404)
    // gh api -X PUT repos/.../contents/PATH --input F (upsert)
    // gh api repos/owner/repo/git/ref/heads/B       (GET, returns {ref,object.sha} or 404)
    let mut rest = &args[1..];
    let mut method = "GET";
    if rest.first().map(|a| *a == "-X").unwrap_or(false) {
        method = rest.get(1).copied().unwrap_or("GET");
        rest = &rest[2..];
    }
    let url = rest.first().map(|s| s.to_string()).unwrap_or_default();
    let repo = mock_repo_name();
    // Normalize the URL: repos/<owner>/<repo>/<api-path>
    let api = url.strip_prefix(&format!("repos/{}/", repo)).unwrap_or(&url);
    // `gh api graphql …` (the project-status sync). Emulated so the harness can
    // exercise the real query/mutation shapes offline AND enforce `gh`'s `-F`
    // type inference (#3071) — see `mock_gh_graphql`.
    if api == "graphql" {
        return mock_gh_graphql(rest.get(1..).unwrap_or(&[]));
    }
    if api.starts_with("contents/") {
        let path_and_branch = &api["contents/".len()..];
        // path may carry `?ref=<branch>`
        let (path, branch) = match path_and_branch.split_once("?ref=") {
            Some((p, b)) => (p.to_string(), b.to_string()),
            None => (path_and_branch.to_string(), "main".to_string()),
        };
        let cp = mock_contents_path(&branch, &path);
        if method == "GET" {
            if !cp.exists() {
                anyhow::bail!("HTTP 404 (Not Found): {}", path);
            }
            let content = mock_read(&cp).unwrap_or_default();
            let sha = format!("mock{}", path.len());
            let encoded = base64::engine::general_purpose::STANDARD.encode(content);
            return Ok(serde_json::json!({ "sha": sha, "content": encoded }).to_string());
        }
        if method == "PUT" {
            // payload JSON: { message, content (b64), branch, sha? } from --input
            let input = rest.windows(2).find(|w| w[0] == "--input").and_then(|w| w.get(1)).map(|s| PathBuf::from(s));
            let payload: serde_json::Value = input
                .and_then(|p| mock_read(&p))
                .and_then(|c| serde_json::from_str(&c).ok())
                .unwrap_or_else(|| serde_json::json!({}));
            let content_b64 = payload.get("content").and_then(|c| c.as_str()).unwrap_or("");
            let content = base64::engine::general_purpose::STANDARD.decode(content_b64).unwrap_or_default();
            mock_write(&cp, &String::from_utf8_lossy(&content))?;
            return Ok(serde_json::json!({ "content": { "sha": format!("mock{}", path.len()), "name": path } }).to_string());
        }
        if method == "DELETE" {
            let _ = std::fs::remove_file(&cp);
            return Ok(String::new());
        }
    }
    if api.starts_with("git/ref/heads/") {
        let branch = &api["git/ref/heads/".len()..];
        if method == "GET" {
            if !mock_ref_exists(branch) {
                anyhow::bail!("HTTP 404 (Not Found): {}", api);
            }
            return Ok(serde_json::json!({ "ref": format!("refs/heads/{}", branch), "object": { "sha": "mock1" } }).to_string());
        }
    }
    if api.starts_with("git/refs/heads/") {
        let branch = &api["git/refs/heads/".len()..];
        if method == "DELETE" {
            mock_ref_delete(branch)?;
            return Ok(String::new());
        }
    }
    // `-F`/`-f key=value` form fields (used by the lock + interaction-limit calls).
    let mut form = HashMap::new();
    {
        let mut i = 0;
        while i < rest.len() {
            if rest[i] == "-f" || rest[i] == "-F" {
                if let Some(kv) = rest.get(i + 1) {
                    if let Some((k, v)) = kv.split_once('=') {
                        form.insert(k.to_string(), v.to_string());
                    }
                }
                i += 2;
            } else {
                i += 1;
            }
        }
    }
    // Per-conversation lock (ST-1/ST-2): PUT repos/<r>/issues/<n>/lock
    // gh: gh api -X PUT repos/<r>/issues/<n>/lock -f lock_reason=off-topic
    // The GitHub "Lock an issue" endpoint is PUT-only (DELETE unlocks); POST 404s.
    // `lock_reason` is one of GitHub's enum values with a HYPHEN: off-topic, too
    // heated, resolved, spam. `off_topic` (underscore) is rejected with HTTP 422.
    // Gates on PUT in LOCKSTEP with `lock_issue` — a mismatch falls through to the
    // `unsupported path` bail below and silently never exercises the corrected path.
    if let Some(prefix) = api.strip_prefix("issues/") {
        let parts: Vec<&str> = prefix.split('/').collect();
        if parts.len() == 2 && parts[1] == "lock" && method == "PUT" {
            let n = parts[0].parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh api: bad issue number `{}`", parts[0]))?;
            let reason = form.get("lock_reason").cloned().unwrap_or_else(|| "off-topic".into());
            let mut issue = mock_read_issue(n);
            issue["locked"] = serde_json::json!(true);
            issue["active_lock_reason"] = serde_json::json!(reason);
            mock_write_issue(n, &issue)?;
            return Ok(serde_json::json!({ "locked": true, "active_lock_reason": reason }).to_string());
        }
        // Read lock state (ST-1/AC verification): GET repos/<r>/issues/<n>
        if parts.len() == 1 && method == "GET" {
            let n = parts[0].parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh api: bad issue number `{}`", parts[0]))?;
            let mut issue = if mock_issue_exists(n) { mock_read_issue(n) } else {
                serde_json::json!({ "number": n, "title": "", "body": "", "state": "OPEN", "labels": [], "comments": [], "locked": false, "active_lock_reason": serde_json::Value::Null })
            };
            // #3590 (ST-2): the REST issue carries `node_id`, and `--jq` is
            // honoured so `gh api repos/<r>/issues/<n> --jq .node_id` returns
            // `NODE_<n>` (the sync resolves the item by node id, never a
            // project-wide scan).
            if issue.get("node_id").and_then(|x| x.as_str()).map(|s| s.is_empty()).unwrap_or(true) {
                issue["node_id"] = serde_json::json!(format!("NODE_{}", n));
            }
            // ── FREDO_MOCK_ISSUE_TYPE_READ (#3591 ST-8) — the R-1.4 LEVER ────────
            // A fault-injection env seam in the mock's own SHIPPED idiom
            // (`FREDO_MOCK_COMMENT_AUTHOR`, `FREDO_MOCK_GRAPHQL_FAIL`). It plants the
            // `type` payload THIS GET RETURNS, so the machine's read-back of the
            // created issue's `.type.name` DISAGREES with the canonical name it asked
            // for — while the mock issue's STORED `type` (what the machine actually
            // sent) stays exactly as asked. Bound BY VALUE:
            //
            //   <name>  -> {"type":{"name":"<name>"}}  MISMATCH arm
            //   null    -> {"type":null}               PRESENT-BUT-NULL arm
            //   none    -> the `type` key is OMITTED   ABSENT-FIELD arm
            //   unset, or empty -> the mock issue's STORED `type` — the CONTROL arm,
            //                      today's behaviour byte-identical (no override).
            //
            // SCOPE: this GET RESPONSE object ONLY — never `create`, `edit`, `view`,
            // `list`, the lock path or the STORED issue. `Mock-IssueType <N>` keeps
            // reading the store, so ONE pin proves both halves: the write was correct
            // AND the read-back disagreed (a lever that leaked into the create path
            // is caught by the same reading).
            match env::var("FREDO_MOCK_ISSUE_TYPE_READ") {
                Ok(v) if !v.is_empty() => match v.as_str() {
                    "null" => issue["type"] = serde_json::Value::Null,
                    "none" => {
                        if let Some(o) = issue.as_object_mut() {
                            o.remove("type");
                        }
                    }
                    name => issue["type"] = serde_json::json!({ "name": name }),
                },
                // Unset or empty: NO override — the response is exactly what the
                // store answers (the control arm).
                _ => {}
            }
            if let Some(q) = rest.windows(2).find(|w| w[0] == "--jq").and_then(|w| w.get(1)).copied() {
                return Ok(mock_jq(&issue, q));
            }
            return Ok(serde_json::to_string(&issue)?);
        }
    }
    // Repo interaction limit (ST-3): PUT repos/<r>/interaction-limits
    // gh: gh api -X PUT repos/<r>/interaction-limits -f limit=collaborators_only -f expiry=six_months
    // GitHub's `expiry` enum is one_day/three_days/one_week/one_month/six_months;
    // `6_months` is rejected with HTTP 422.
    if api.starts_with("interaction-limits") {
        if method == "PUT" {
            let limit = form.get("limit").cloned().unwrap_or_default();
            let expiry = form.get("expiry").cloned().unwrap_or_default();
            mock_write(&mock_file(&["interaction-limit.json"]), &serde_json::json!({ "limit": limit, "expiry": expiry }).to_string())?;
            return Ok(serde_json::json!({ "limit": limit, "expiry": expiry }).to_string());
        }
        if method == "GET" {
            let v = mock_read(&mock_file(&["interaction-limit.json"]))
                .and_then(|c| serde_json::from_str::<serde_json::Value>(&c).ok())
                .unwrap_or_else(|| serde_json::json!({ "limit": "", "expiry": "" }));
            return Ok(serde_json::to_string(&v)?);
        }
    }
    // Pull requests (ST-2 close-dependabot-prs):
    //   GET   repos/<r>/pulls?state=open&per_page=100  -> list open PRs (author filter is
    //                                                     applied client-side by the action)
    //   PATCH repos/<r>/pulls/<n> -f state=closed       -> close one PR (state enum open|closed)
    // Gates on GET for the list and PATCH for the close in LOCKSTEP with the action's
    // `close_pr` helper so a method regression falls through to the bail below.
    if api == "pulls" || api.starts_with("pulls?") {
        if method != "GET" {
            anyhow::bail!("mock gh api: pulls list requires GET, got `{}`", method);
        }
        let query = api.split_once('?').map(|(_, q)| q).unwrap_or("");
        let state_filter: String = query.split('&').find_map(|kv| kv.strip_prefix("state=")).unwrap_or("open").to_string();
        let mut out = Vec::new();
        let dir = mock_file(&["prs"]);
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for e in entries.flatten() {
                let file = e.path();
                let Some(name) = file.file_stem().and_then(|s| s.to_str()) else { continue; };
                let Ok(n) = name.parse::<u32>() else { continue; };
                let pr = mock_read_pr(n);
                let pr_state = pr.get("state").and_then(|v| v.as_str()).unwrap_or("");
                let state_ok = if state_filter == "merged" { pr_state == "MERGED" } else { pr_state == "OPEN" };
                if !state_ok { continue; }
                out.push(pr);
            }
        }
        return Ok(serde_json::to_string(&out)?);
    }
    if let Some(n_str) = api.strip_prefix("pulls/") {
        if method != "PATCH" {
            anyhow::bail!("mock gh api: pulls/<n> close requires PATCH, got `{}`", method);
        }
        let n = n_str.parse::<u32>().map_err(|_| anyhow::anyhow!("mock gh api: bad PR number `{}`", n_str))?;
        let state = form.get("state").cloned().unwrap_or_default();
        let mut pr = mock_read_pr(n);
        let new_state = if state == "closed" { "CLOSED" } else { "OPEN" };
        pr["state"] = serde_json::json!(new_state);
        mock_write_pr(n, &pr)?;
        return Ok(serde_json::to_string(&pr)?);
    }
    anyhow::bail!("mock gh api: unsupported path `{}`", url)
}


/// Emulate `gh api graphql -f query=… [-f k=v | -F k=v]…` against the mock.
///
/// The one behavior that matters here is `gh`'s **`-F` type inference** (#3071):
/// `-F k=v` coerces an all-digit `v` to a JSON Int, while `-f k=v` always sends a
/// raw string. GitHub then validates each value against its GraphQL variable's
/// declared type — an Int against a `String!` variable is rejected
/// (`Could not coerce value 98236657 to String`). The `canceled` Status
/// option id (`98236657`) is all digits, so passing it with `-F o=` failed the
/// whole canceled leg silently; the machine now passes every id with `-f`. This mock
/// enforces the rule so the regression test FAILS if the machine regresses to `-F`
/// and PASSES with `-f`. It also returns the JSON shape each project-status query
/// parses, so the full sync runs offline.
pub(crate) fn mock_gh_graphql(rest: &[&str]) -> anyhow::Result<String> {
    // Test hook (#3071 Change 2): force every project-status graphql call to fail
    // so the harness can exercise the best-effort + failure-recording path.
    if std::env::var("FREDO_MOCK_GRAPHQL_FAIL").map(|v| v == "1").unwrap_or(false) {
        anyhow::bail!("mock gh api graphql forced failure (FREDO_MOCK_GRAPHQL_FAIL=1)");
    }
    let mut query = String::new();
    // (variable name, value, passed-via-`-F`) — `-F` values get type inference.
    let mut vars: Vec<(String, String, bool)> = Vec::new();
    let mut i = 0;
    while i < rest.len() {
        let flag = rest[i];
        if flag == "-f" || flag == "-F" {
            if let Some(kv) = rest.get(i + 1) {
                if let Some((k, v)) = kv.split_once('=') {
                    if k == "query" {
                        query = v.to_string();
                    } else if k != "operationName" {
                        vars.push((k.to_string(), v.to_string(), flag == "-F"));
                    }
                }
            }
            i += 2;
        } else {
            i += 1;
        }
    }

    // Simulate `gh -F` coercion: an all-digit value becomes a JSON number, and a
    // number against a `String` (or `[String]`) variable is what GitHub rejects.
    for (name, value, inferred) in &vars {
        if !*inferred || value.is_empty() || !value.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let needle = format!("${}:", name);
        if let Some(pos) = query.find(&needle) {
            let base: String = query[pos + needle.len()..]
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '!' || *c == '[' || *c == ']')
                .filter(|c| *c != '[' && *c != ']' && *c != '!')
                .collect();
            if base == "String" {
                anyhow::bail!("Could not coerce value {} to String", value);
            }
        }
    }

    // ── Project Status sync shapes (#3590, ST-2) ─────────────────────────────
    // Resolve the configured project + Status field id so the mock answers with
    // the SAME ids the machine's config expects (the sync asserts the field id).
    let cfg = crate::domain::config::load_config().ok();
    let project = cfg.and_then(|c| c.project.as_ref());
    let project_id = project.map(|p| p.id.clone()).unwrap_or_default();
    let status_field_id = project.map(|p| p.status_field_id.clone()).unwrap_or_default();
    let var = |name: &str| -> String {
        vars.iter().find(|(k, _, _)| k == name).map(|(_, v, _)| v.clone()).unwrap_or_default()
    };

    // Mutation 0 (#3624 ST-2) — PROVISION the Status field's option list
    // (`updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[ … ]}){ … }`).
    // Matched FIRST in the dispatch chain — BEFORE the `projectItems` arm, and
    // therefore BEFORE the Status-field read whose `ProjectV2SingleSelectField`
    // disjunction ALSO matches this mutation's response selection and would
    // otherwise swallow it (the same hazard the `field(name:$n)` arm below records
    // for its own two inline fragments) — and before `updateProjectV2ItemFieldValue`.
    // The provisioning query carries none of `projectItems`, `field(name:$n)` or
    // `field(name:"Status")`, so matching it first steals no other arm's query.
    if query.contains("updateProjectV2Field") {
        // Forced-failure marker: THIS mutation fails while the field read before it
        // still answers — the scoped lever `FREDO_MOCK_GRAPHQL_FAIL=1`, which fails
        // EVERY graphql call, cannot isolate this arm.
        if mock_file(&["project-status-provision-fail"]).exists() {
            anyhow::bail!("mock gh api graphql: updateProjectV2Field forced failure (project-status-provision-fail)");
        }
        // Parse the inlined `singleSelectOptions:[ … ]` document literal with a
        // string-aware scanner, in payload order.
        let payload = mock_provision_payload(&query);
        // Mint ids for id-less entries — `opt-<lowercased name, non-alphanumerics
        // -> '-'>`, suffixed `-2`, `-3`… on collision with an id the payload already
        // carries (an existing option's echoed id or an earlier minted one).
        let mut used_ids: std::collections::HashSet<String> =
            payload.iter().filter_map(|e| e.id.clone()).collect();
        let mut options: Vec<serde_json::Value> = Vec::new();
        let mut response_options: Vec<serde_json::Value> = Vec::new();
        let mut added: Vec<String> = Vec::new();
        for entry in &payload {
            let id = match &entry.id {
                Some(existing) => existing.clone(),
                None => {
                    let base = mock_option_id_slug(&entry.name);
                    let mut candidate = base.clone();
                    let mut suffix = 2;
                    while used_ids.contains(&candidate) {
                        candidate = format!("{}-{}", base, suffix);
                        suffix += 1;
                    }
                    used_ids.insert(candidate.clone());
                    added.push(entry.name.clone());
                    candidate
                }
            };
            response_options.push(serde_json::json!({ "id": id.clone(), "name": entry.name }));
            options.push(serde_json::json!({
                "id": id,
                "name": entry.name,
                "description": entry.description,
                "color": entry.color,
            }));
        }
        // Noop marker: the mutation is ANSWERED OK and JOURNALED while the store is
        // left UNTOUCHED — the lying server, where the re-read still lacks the
        // mapped option.
        if !mock_file(&["project-status-provision-noop"]).exists() {
            // REPLACE semantics: the payload becomes the WHOLE option list — an
            // existing option the payload omitted is genuinely dropped and an
            // id-less entry mints a fresh id (what reddens the preservation pin).
            let store = serde_json::json!({ "fieldId": status_field_id, "options": options });
            mock_write(
                &mock_file(&["project-status-options.json"]),
                &serde_json::to_string(&store).unwrap_or_default(),
            )?;
        }
        // ONE project-LEVEL journal row — no `issue` key, so it never leaks into
        // the per-issue `Mock-ProjectStatusJournal <N>` projection.
        let names: Vec<String> = payload.iter().map(|e| e.name.clone()).collect();
        mock_graphql_journal(serde_json::json!({
            "op": "provision",
            "field": "Status",
            "fieldId": status_field_id,
            "options": names,
            "added": added,
        }));
        return Ok(serde_json::json!({
            "data": {
                "updateProjectV2Field": {
                    "projectV2Field": { "id": status_field_id, "options": response_options }
                }
            }
        }).to_string());
    }

    // Query 1 — the ISSUE-SCOPED project item lookup, resolved by node id
    // (`node(id:$id){ … on Issue { projectItems(first:100){ … } } }`). The
    // project-wide `items(first:100)` scan is RETIRED with ST-1: it is NOT
    // recognised here, so a regression to it falls through to the `bail` below
    // and the sync fails loudly instead of silently skipping.
    if query.contains("projectItems") {
        let node_id = var("id");
        let nodes = match mock_project_item(&node_id, &project_id) {
            Some(item_id) => serde_json::json!([{ "id": item_id, "project": { "id": project_id } }]),
            None => serde_json::json!([]),
        };
        mock_graphql_journal(serde_json::json!({
            "op": "project-items",
            "issue": node_id.strip_prefix("NODE_").unwrap_or(""),
        }));
        return Ok(serde_json::json!({
            "data": { "node": { "projectItems": { "nodes": nodes } } }
        }).to_string());
    }

    // Query 3 (#3600 ST-4) — a project field resolved BY NAME (`field(name:$n)`) for
    // the Priority/Size/Estimate writers. Matched BEFORE the Status arm's disjunction
    // below: the C1 query ALSO carries `ProjectV2SingleSelectField` (its two inline
    // fragments) and would otherwise be swallowed by the Status arm and answered with
    // the STATUS field's id + options. The discriminator is the `field(name:$n)` token,
    // which the Status query does not carry. The field is resolved from
    // `<store>/project-fields.json`; a store OMITTING the field answers an EMPTY node,
    // so the machine's C1 parse fails LOUDLY naming the field (never a silent skip).
    if query.contains("field(name:$n)") {
        let name = var("n");
        mock_graphql_journal(serde_json::json!({ "op": "field-lookup", "field": name }));
        let field = mock_project_field(&name).unwrap_or(serde_json::Value::Null);
        return Ok(serde_json::json!({
            "data": { "node": { "field": field } }
        }).to_string());
    }

    // Query 2 — the Status single-select field + its options, resolved by NAME
    // (`field(name:"Status"){ … on ProjectV2SingleSelectField { id options { id name } } }`).
    if query.contains("ProjectV2SingleSelectField") || query.contains("field(name:\"Status\")") {
        let (field_id, options) = mock_status_field(&status_field_id);
        mock_graphql_journal(serde_json::json!({ "op": "status-field" }));
        return Ok(serde_json::json!({
            "data": { "node": { "field": { "id": field_id, "options": options } } }
        }).to_string());
    }

    // Mutation 1 — set an item field value. Two families share this query TEXT: the
    // #3590 Status write (journaled `op: update`, keyed by `status`) and the #3600
    // Priority/Size/Estimate writes (journaled `op: field-update`, keyed by
    // `field`/`value`). Discriminate on the FIELD ID resolved against
    // `project-fields.json`: the Status field is NOT a store field, so the shipped
    // `update` rows stay byte-identical while the new writes are drivable offline.
    if query.contains("updateProjectV2ItemFieldValue") {
        let item_id = var("i");
        let option_id = var("o");
        let issue = mock_issue_for_item(&item_id);
        if let Some(field_name) = mock_field_name_by_id(&var("f")) {
            // The written VALUE: a single-select write carries `o` (the option id →
            // its NAME); a number write carries none — its value is the `value:{number:N}`
            // document literal.
            let value: serde_json::Value = if option_id.is_empty() {
                serde_json::json!(mock_number_literal(&query).parse::<u64>().unwrap_or(0))
            } else {
                serde_json::json!(mock_project_field(&field_name)
                    .and_then(|f| f.get("options").and_then(|o| o.as_array()).cloned())
                    .and_then(|a| a.iter().find(|o| o["id"].as_str() == Some(option_id.as_str())).and_then(|o| o["name"].as_str()).map(|s| s.to_string()))
                    .unwrap_or_default())
            };
            mock_graphql_journal(serde_json::json!({
                "op": "field-update",
                "issue": issue,
                "itemId": item_id,
                "field": field_name,
                "value": value,
            }));
            return Ok(serde_json::json!({
                "data": { "updateProjectV2ItemFieldValue": { "projectV2Item": { "id": item_id } } }
            }).to_string());
        }
        let status = mock_status_field(&status_field_id)
            .1
            .iter()
            .find(|o| o["id"].as_str() == Some(option_id.as_str()))
            .and_then(|o| o["name"].as_str())
            .unwrap_or("")
            .to_string();
        mock_graphql_journal(serde_json::json!({
            "op": "update",
            "issue": issue,
            "itemId": item_id,
            "status": status,
            "optionId": option_id,
        }));
        return Ok(serde_json::json!({
            "data": { "updateProjectV2ItemFieldValue": { "projectV2Item": { "id": item_id } } }
        }).to_string());
    }

    // Mutation 2 — add the issue to the project, returning the item id. When
    // `project-items.json` already maps the content id, THAT seeded id is
    // returned (no `add` on the lookup path is the AC3 reddening property);
    // otherwise a deterministic id is minted and the mapping recorded so the
    // following update resolves back to the issue.
    if query.contains("addProjectV2ItemById") {
        let content_id = var("c");
        let issue = content_id.strip_prefix("NODE_").unwrap_or("").to_string();
        let item_id = match mock_project_item(&content_id, &project_id) {
            Some(id) => id,
            None => {
                let id = format!("PVTI_mock_{}", issue);
                mock_set_project_item(&content_id, &id);
                id
            }
        };
        mock_graphql_journal(serde_json::json!({
            "op": "add",
            "issue": issue,
            "itemId": item_id,
        }));
        return Ok(serde_json::json!({
            "data": { "addProjectV2ItemById": { "item": { "id": item_id } } }
        }).to_string());
    }

    anyhow::bail!("mock gh api graphql: unrecognized query")
}


/// The `project-items.json` mapping for a GraphQL node id — the item id when the
/// store maps it AND that mapping belongs to the CONFIGURED project, else `None`
/// (the item is absent, i.e. the add path).
///
/// The documented default form is `{ "NODE_<n>": "PVTI_<item>" }`; an object form
/// `{ "NODE_<n>": { "id": "PVTI_<item>", "project": "<project id>" } }` lets a
/// pin seed a mapping to ANOTHER project, which reads as absent (the sync's
/// node lookup filters on the configured project id).
fn mock_project_item(node_id: &str, project_id: &str) -> Option<String> {
    if node_id.is_empty() {
        return None;
    }
    let items = mock_project_items();
    let entry = items.get(node_id)?;
    if let Some(id) = entry.as_str() {
        return Some(id.to_string());
    }
    let id = entry.get("id").and_then(|x| x.as_str())?;
    match entry.get("project").and_then(|x| x.as_str()) {
        Some(owner) if owner != project_id => None,
        _ => Some(id.to_string()),
    }
}


/// The raw `<store>/project-items.json` object (empty when absent/unreadable).
fn mock_project_items() -> serde_json::Value {
    mock_read(&mock_file(&["project-items.json"]))
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}


/// Record the `NODE_<n>` -> item-id mapping (the freshly added item belongs to
/// the issue now), so a mutation that carries only the ITEM id can be attributed
/// back to its issue.
fn mock_set_project_item(node_id: &str, item_id: &str) {
    if node_id.is_empty() {
        return;
    }
    let mut items = mock_project_items();
    if !items.is_object() {
        items = serde_json::json!({});
    }
    items[node_id] = serde_json::json!(item_id);
    let _ = mock_write(&mock_file(&["project-items.json"]), &serde_json::to_string(&items).unwrap_or_default());
}


/// The issue number a project ITEM belongs to, reverse-mapped from
/// `project-items.json` (`NODE_<n>` -> item id). Empty when unknown.
fn mock_issue_for_item(item_id: &str) -> String {
    if item_id.is_empty() {
        return String::new();
    }
    if let Some(obj) = mock_project_items().as_object() {
        for (node_id, entry) in obj {
            let mapped = entry.as_str().map(|s| s.to_string()).or_else(|| {
                entry.get("id").and_then(|x| x.as_str()).map(|s| s.to_string())
            });
            if mapped.as_deref() == Some(item_id) {
                return node_id.strip_prefix("NODE_").unwrap_or(node_id).to_string();
            }
        }
    }
    String::new()
}


/// The Status single-select field id + options. `<store>/project-status-options.json`
/// (`{ "fieldId": "...", "options": [ { "id": "...", "name": "...", "description": "...", "color": "..." }, … ] }`) wins;
/// the default is the configured `status_field_id` and the nine binding Status
/// names with deterministic ids `opt-backlog` … `opt-canceled`. Every option is
/// emitted as `{ id, name, description, color }` (#3624 ST-2 — the machine reads the
/// extended `options { id name description color }` selection): the default nine
/// carry `description: ""` and `color: "GRAY"`, and a seeded override that omits
/// either is FILLED with the same defaults.
fn mock_status_field(default_field_id: &str) -> (String, Vec<serde_json::Value>) {
    const DEFAULT: [(&str, &str); 9] = [
        ("opt-backlog", "Backlog"),
        ("opt-planning", "Planning"),
        ("opt-implementation", "Implementation"),
        ("opt-testing", "Testing"),
        ("opt-audit", "Audit"),
        ("opt-post-audit", "Post-audit"),
        ("opt-cleanup", "Cleanup"),
        ("opt-done", "Done"),
        ("opt-canceled", "Canceled"),
    ];
    let defaults = || -> Vec<serde_json::Value> {
        DEFAULT
            .iter()
            .map(|(id, name)| {
                serde_json::json!({ "id": id, "name": name, "description": "", "color": "GRAY" })
            })
            .collect()
    };
    let override_val = mock_read(&mock_file(&["project-status-options.json"]))
        .and_then(|c| serde_json::from_str::<serde_json::Value>(&c).ok());
    match override_val {
        Some(raw) => {
            let field_id = raw.get("fieldId").and_then(|x| x.as_str()).unwrap_or(default_field_id).to_string();
            let options = raw.get("options").and_then(|o| o.as_array()).cloned().unwrap_or_default();
            if options.is_empty() {
                (field_id, defaults())
            } else {
                (field_id, options.into_iter().map(mock_status_option_filled).collect())
            }
        }
        None => (default_field_id.to_string(), defaults()),
    }
}


/// Fill an option's `description` (default `""`) and `color` (default `"GRAY"`)
/// when a seeded `project-status-options.json` override omits them, so a legacy
/// seed still answers the extended `options { id name description color }`
/// selection the machine reads (#3624 ST-2).
fn mock_status_option_filled(option: serde_json::Value) -> serde_json::Value {
    match option {
        serde_json::Value::Object(mut map) => {
            if !map.contains_key("description") {
                map.insert("description".to_string(), serde_json::json!(""));
            }
            if !map.contains_key("color") {
                map.insert("color".to_string(), serde_json::json!("GRAY"));
            }
            serde_json::Value::Object(map)
        }
        other => other,
    }
}


/// One parsed entry of an `updateProjectV2Field` `singleSelectOptions:[ … ]`
/// document literal (#3624 ST-2): `id` is present iff the payload echoed an
/// existing option; a literal that omits `description`/`color` defaults them to
/// `""`/`"GRAY"`.
struct MockOptionInput {
    id: Option<String>,
    name: String,
    description: String,
    color: String,
}


/// The minted id for an id-less provisioning entry: `opt-<lowercased name, every
/// non-alphanumeric -> '-'>` (#3624 ST-2).
fn mock_option_id_slug(name: &str) -> String {
    let mut slug = String::from("opt-");
    for c in name.chars() {
        if c.is_alphanumeric() {
            slug.extend(c.to_lowercase());
        } else {
            slug.push('-');
        }
    }
    slug
}


/// A cursor over the graphql query text that reads JSON string literals
/// ESCAPE-AWARE and bare scalars — the string-aware scanner the provisioning
/// document literal needs so a quote or backslash in an option name cannot break
/// the parse (#3624 ST-2).
struct MockLiteralScan<'a> {
    src: &'a str,
    pos: usize,
}

impl MockLiteralScan<'_> {
    fn peek(&self) -> Option<char> {
        self.src[self.pos..].chars().next()
    }
    fn bump(&mut self) {
        if let Some(c) = self.peek() {
            self.pos += c.len_utf8();
        }
    }
    fn skip_ws(&mut self) {
        while matches!(self.peek(), Some(c) if c.is_whitespace()) {
            self.bump();
        }
    }
    fn at(&self, c: char) -> bool {
        self.peek() == Some(c)
    }
    /// Read an object KEY: a GraphQL input-object field name is a BARE identifier
    /// (`{id:"…", name:"…"}`), and a quoted JSON key is accepted too.
    fn read_key(&mut self) -> String {
        if self.at('"') {
            return self.read_value();
        }
        let start = self.pos;
        while let Some(c) = self.peek() {
            if c == ':' || c == ',' || c == '}' || c.is_whitespace() {
                break;
            }
            self.bump();
        }
        self.src[start..self.pos].trim().to_string()
    }
    /// Read ONE value: a quoted JSON string (decoded through `serde_json`, so
    /// `\"`/`\\`/`\uXXXX` round-trip) or a bare token up to `,`/`}`/`]`.
    fn read_value(&mut self) -> String {
        if self.at('"') {
            let start = self.pos;
            self.bump();
            while let Some(c) = self.peek() {
                if c == '\\' {
                    self.bump();
                    self.bump();
                    continue;
                }
                self.bump();
                if c == '"' {
                    break;
                }
            }
            return serde_json::from_str::<String>(&self.src[start..self.pos]).unwrap_or_default();
        }
        let start = self.pos;
        while let Some(c) = self.peek() {
            if c == ',' || c == '}' || c == ']' {
                break;
            }
            self.bump();
        }
        self.src[start..self.pos].trim().to_string()
    }
}


/// Parse the inlined `singleSelectOptions:[ … ]` document literal of an
/// `updateProjectV2Field` query into its entries, in payload order (#3624 ST-2).
/// An absent token or an empty list yields no entries.
fn mock_provision_payload(query: &str) -> Vec<MockOptionInput> {
    let Some(needle) = query.find("singleSelectOptions") else { return Vec::new() };
    let mut scan = MockLiteralScan { src: query, pos: needle + "singleSelectOptions".len() };
    // Advance to the list opener.
    loop {
        match scan.peek() {
            Some('[') => {
                scan.bump();
                break;
            }
            Some(_) => scan.bump(),
            None => return Vec::new(),
        }
    }
    let mut entries = Vec::new();
    while let Some(c) = scan.peek() {
        if c == ']' {
            break;
        }
        if c == ',' || c.is_whitespace() {
            scan.bump();
            continue;
        }
        if c != '{' {
            // Not an object entry — stop rather than mis-read.
            break;
        }
        scan.bump(); // consume `{`
        let mut id: Option<String> = None;
        let mut name = String::new();
        let mut description = String::new();
        let mut color = String::from("GRAY");
        loop {
            scan.skip_ws();
            match scan.peek() {
                Some(',') => scan.bump(),
                Some('}') => {
                    scan.bump();
                    break;
                }
                Some(_) => {
                    let key = scan.read_key();
                    scan.skip_ws();
                    if scan.at(':') {
                        scan.bump();
                    }
                    scan.skip_ws();
                    let value = scan.read_value();
                    match key.as_str() {
                        "id" => id = if value.is_empty() || value == "null" { None } else { Some(value) },
                        "name" => name = value,
                        "description" => description = value,
                        "color" => color = value,
                        _ => {}
                    }
                }
                None => break,
            }
        }
        entries.push(MockOptionInput { id, name, description, color });
    }
    entries
}


/// The `<store>/project-fields.json` field store (#3600 ST-4): field NAME ->
/// `{ "id": …, "name": …, "dataType": …, "options": [ { "id": …, "name": … }, … ] }`.
/// An override file wins; the default is the PROVISIONED world (the human prerequisite
/// MET). A store OMITTING a field is the MISSING-FIELD arm (the prerequisite UNMET).
pub(crate) fn mock_project_fields() -> serde_json::Value {
    let override_val = mock_read(&mock_file(&["project-fields.json"]))
        .and_then(|c| serde_json::from_str::<serde_json::Value>(&c).ok());
    override_val.unwrap_or_else(default_project_fields)
}


/// The provisioned default field world: `Priority` options `P0`..`P3`; `Size` options
/// `XS`,`S`,`M`,`L`,`XL`; `Estimate` a NUMBER field. Each entry is answered VERBATIM by
/// the field-by-name arm, which is also why the `Estimate` entry carries NO `options`
/// key — the C1 parse must not require `options` on the number field.
fn default_project_fields() -> serde_json::Value {
    serde_json::json!({
        "Priority": {
            "id": "PVTSSF_mock_priority",
            "name": "Priority",
            "dataType": "SINGLE_SELECT",
            "options": [
                { "id": "opt-p0", "name": "P0" },
                { "id": "opt-p1", "name": "P1" },
                { "id": "opt-p2", "name": "P2" },
                { "id": "opt-p3", "name": "P3" }
            ]
        },
        "Size": {
            "id": "PVTSSF_mock_size",
            "name": "Size",
            "dataType": "SINGLE_SELECT",
            "options": [
                { "id": "opt-xs", "name": "XS" },
                { "id": "opt-s", "name": "S" },
                { "id": "opt-m", "name": "M" },
                { "id": "opt-l", "name": "L" },
                { "id": "opt-xl", "name": "XL" }
            ]
        },
        "Estimate": {
            "id": "PVTF_mock_estimate",
            "name": "Estimate",
            "dataType": "NUMBER"
        }
    })
}


/// The field object for a field NAME, or `None` when the store OMITS it (the
/// missing-field arm, where the machine then fails LOUDLY naming the field).
pub(crate) fn mock_project_field(name: &str) -> Option<serde_json::Value> {
    mock_project_fields().get(name).cloned()
}


/// The field NAME whose `id` equals `field_id` in the field store, or `None` when
/// `field_id` is not a store field (e.g. the Status field) — the discriminator between
/// a #3600 `field-update` row and the #3590 Status `update` row.
fn mock_field_name_by_id(field_id: &str) -> Option<String> {
    if field_id.is_empty() {
        return None;
    }
    let fields = mock_project_fields();
    fields.as_object()?.iter().find_map(|(name, f)| {
        (f.get("id").and_then(|x| x.as_str()) == Some(field_id)).then(|| name.clone())
    })
}


/// The decimal `N` of a `value:{number:N}` document literal, or empty when the query
/// carries none (a single-select write).
fn mock_number_literal(query: &str) -> String {
    let needle = "number:";
    let Some(pos) = query.find(needle) else { return String::new() };
    query[pos + needle.len()..].chars().take_while(|c| c.is_ascii_digit()).collect()
}


/// Append ONE line to `<store>/project-graphql-journal.jsonl` for a graphql op,
/// so the harness accessor `Mock-ProjectStatusJournal <N>` can read what the sync
/// did (ops `project-items`, `status-field`, `add`, `update`).
fn mock_graphql_journal(entry: serde_json::Value) {
    let path = mock_file(&["project-graphql-journal.jsonl"]);
    if let Some(parent) = path.parent() {
        mock_ensure_dir(parent);
    }
    let line = format!("{}\n", entry);
    use std::io::Write as _;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = f.write_all(line.as_bytes());
    }
}


/// Minimal `--jq` support for the handful of selectors the machine/harness use.
pub(crate) fn mock_jq(v: &serde_json::Value, query: &str) -> String {
    match query {
        ".body" => v.get("body").and_then(|b| b.as_str()).unwrap_or("").to_string(),
        ".state" => v.get("state").and_then(|s| s.as_str()).unwrap_or("").to_string(),
        ".node_id" => v.get("node_id").and_then(|s| s.as_str()).unwrap_or("").to_string(),
        ".nameWithOwner" => mock_repo_name(),
        ".comments[].body" => v.get("comments").and_then(|c| c.as_array()).map(|a| a.iter().filter_map(|c| c["body"].as_str()).collect::<Vec<_>>().join("\n")).unwrap_or_default(),
        ".labels[].name" => v.get("labels").and_then(|l| l.as_array()).map(|a| a.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join("\n")).unwrap_or_default(),
        _ => v.to_string(),
    }
}


#[cfg(test)]
mod mock_attach_tests {
    //! Executed coverage for the `--attach` fidelity of the offline `gh`
    //! simulator (Spec #3368, ST-3). The harness (ST-6) drives the whole post
    //! path against the store; these pins run wherever the crate is
    //! test-compiled, so a regression in the rewrite reddens without a
    //! PowerShell host. Each pin is paired with the reading its defect world
    //! would produce (G-476/G-520).
    use super::*;

    const URL: &str = "https://github.com/user-attachments/assets/mock-1";

    #[test]
    fn rewrite_in_place_keeps_the_bodys_own_alt() {
        // Real gh rewrites the TARGET and keeps the alt it found. A pin that only
        // asserted the URL would stay green on an implementation that replaced the
        // alt with the `--attach` alt — the rewrite is what is under test.
        let body = "Verdict: PASS\n\n![AC1 proof shot](e2e/ac1.png)\n";
        let out = rewrite_or_append_ref(body, "e2e/ac1.png", URL, "ignored alt");
        assert_eq!(out, format!("Verdict: PASS\n\n![AC1 proof shot]({})\n", URL));
        assert!(out.contains("![AC1 proof shot]"), "the body's own alt must survive: {}", out);
    }

    #[test]
    fn rewrite_picks_the_matching_ref_not_the_first() {
        // Two refs in one body: only the one whose target matches is rewritten.
        // A first-match implementation would rewrite ac1 while attaching ac2.
        let body = "![a](e2e/ac1.png)\n![b](e2e/ac2.png)\n";
        let out = rewrite_or_append_ref(body, "e2e/ac2.png", URL, "");
        assert!(out.contains("![a](e2e/ac1.png)"), "the non-matching ref must be untouched: {}", out);
        assert!(out.contains(&format!("![b]({})", URL)), "the matching ref must be rewritten: {}", out);
    }

    #[test]
    fn a_non_matching_target_appends_a_reference() {
        // The append arm: an attach whose ref the body does not carry still has to
        // be observable in the posted body (real gh appends it).
        let body = "Verdict: PASS\nno image here";
        let out = rewrite_or_append_ref(body, "e2e/ac1.png", URL, "AC1 proof");
        assert!(out.starts_with("Verdict: PASS\nno image here"), "the body is preserved: {}", out);
        assert!(out.contains(&format!("![AC1 proof]({})", URL)), "the upload must be appended: {}", out);
    }

    #[test]
    fn a_similar_but_different_target_is_not_rewritten() {
        // Green-green control for the matcher: a target that merely PREFIXES the
        // attach path (`e2e/ac1.png.bak`) is a different reference and must not be
        // rewritten as if it matched.
        let body = "![x](e2e/ac1.png.bak)\n";
        let out = rewrite_or_append_ref(body, "e2e/ac1.png", URL, "AC1");
        assert!(out.contains("![x](e2e/ac1.png.bak)"), "an unequal target is not a match: {}", out);
        assert!(out.contains(&format!("![AC1]({})", URL)), "no match -> append: {}", out);
    }

    #[test]
    fn a_missing_attach_file_is_refused() {
        // The simulator must ERROR on a missing file (never post a body that names
        // evidence it did not receive). This path bails before any store access,
        // so the pin needs no mock store and no global state.
        let dir = std::env::temp_dir().join(format!("fredo-mock-attach-absent-{}", std::process::id()));
        let args = ["issue", "comment", "1", "--attach", "e2e/missing.png#AC1"];
        let Err(err) = mock_gh_in_dir(&dir, &args) else {
            panic!("a missing attach file must be refused, not posted");
        };
        assert!(err.to_string().contains("no such file"), "unexpected error: {}", err);
    }
}


/// ONE crate-level lock for every test module that points `FREDO_MOCK_STORE` at
/// a scratch directory: the env seam is process-wide, so two modules with their
/// own mutexes can still race each other's store names under parallel test
/// threads. Every such module serialises on THIS mutex.
#[cfg(test)]
static MOCK_ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());


#[cfg(test)]
mod issue_classification_mock_tests {
    //! Executed coverage for the RETAINED create/edit/read surface (#3591 ST-8):
    //! the repeatable `--label`, the native `--type` write, the `view --json
    //! issueType` / `gh api …/issues/<n>` reads, and the R-1.4 INDUCTION LEVER
    //! `FREDO_MOCK_ISSUE_TYPE_READ` with its CONTROL arm. These pins run wherever
    //! the crate is test-compiled, so a regression reddens without a PowerShell
    //! host; the harness pins that drive the same surface are ST-9a's. Each pin is
    //! paired with the reading its defect world would produce (G-476/G-520).
    use super::*;

    /// `FREDO_MOCK_STORE` names ONE store per process and the env seam is global,
    /// so every pin that sets it serialises on the ONE crate-level lock, shared
    /// with `mock_provision_tests` (which points the same env name at its scratch dir).
    use super::MOCK_ENV_LOCK as ENV_LOCK;

    /// A scratch mock store, pointed at `FREDO_MOCK_STORE` for its lifetime and
    /// swept on drop. Every pin declares it AFTER the lock guard, so its `Drop`
    /// (which un-sets the env names) runs while the lock is still held.
    struct Scratch {
        dir: std::path::PathBuf,
    }

    impl Scratch {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir()
                .join(format!("fredo-mock-classify-{}-{}", tag, std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(dir.join("issues")).expect("scratch issues dir");
            std::env::set_var("FREDO_MOCK_STORE", &dir);
            Scratch { dir }
        }

        fn write_issue(&self, n: u32, issue: &serde_json::Value) {
            std::fs::write(
                self.dir.join("issues").join(format!("{}.json", n)),
                serde_json::to_string(issue).unwrap(),
            )
            .expect("seed a stored issue");
        }

        fn body_file(&self, name: &str, body: &str) -> String {
            let p = self.dir.join(name);
            std::fs::write(&p, body).expect("scratch body file");
            p.to_string_lossy().to_string()
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            std::env::remove_var("FREDO_MOCK_ISSUE_TYPE_READ");
            std::env::remove_var("FREDO_MOCK_STORE");
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn lock() -> std::sync::MutexGuard<'static, ()> {
        ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// A stored issue in the shape `mock_gh_issue create` writes.
    fn stored_issue(n: u32, ty: Option<&str>, labels: &[&str]) -> serde_json::Value {
        let labels: Vec<serde_json::Value> =
            labels.iter().map(|l| serde_json::json!({ "name": l })).collect();
        let mut v = serde_json::json!({
            "number": n,
            "node_id": format!("NODE_{}", n),
            "title": "t",
            "body": "b",
            "state": "OPEN",
            "labels": labels,
            "comments": [],
        });
        if let Some(t) = ty {
            v["type"] = serde_json::json!({ "name": t });
        }
        v
    }

    fn label_names(issue: &serde_json::Value) -> Vec<String> {
        issue["labels"]
            .as_array()
            .map(|a| a.iter().filter_map(|l| l["name"].as_str().map(|s| s.to_string())).collect())
            .unwrap_or_default()
    }

    /// The `gh api repos/<r>/issues/<n>` GET response, as the machine parses it.
    fn api_get(n: u32) -> serde_json::Value {
        let url = format!("repos/{}/issues/{}", mock_repo_name(), n);
        let out = mock_gh_api(&["api", url.as_str()]).expect("mock gh api GET");
        serde_json::from_str(&out).expect("the GET payload is JSON")
    }

    // ── create: the REPEATABLE `--label` and the native `--type` ─────────────

    #[test]
    fn create_keeps_every_label_and_stores_the_native_type() {
        let _g = lock();
        let s = Scratch::new("create");
        let body = s.body_file("body.md", "hello");
        mock_gh_issue(&[
            "issue", "create", "--title", "T", "--body-file", body.as_str(),
            "--type", "Feature",
            "--label", "area:pipeline",
            "--label", "feature:backlog-classification",
        ])
        .expect("create");
        let issue = mock_read_issue(1);
        // TWO labels. The single-`label` overwrite this arm used to carry reads ONE
        // here — a one-entry reading is a FAILED INSTRUMENT, not a pass.
        assert_eq!(
            label_names(&issue),
            vec!["area:pipeline".to_string(), "feature:backlog-classification".to_string()],
            "both `--label` values must survive: {}",
            issue
        );
        // The native type is stored in the REST `IssueType` object shape.
        assert_eq!(issue["type"]["name"], "Feature", "the native type must be stored: {}", issue);
    }

    #[test]
    fn create_refuses_an_unmodelled_flag_by_name() {
        let _g = lock();
        let s = Scratch::new("create-refuse");
        let body = s.body_file("body.md", "hello");
        let err = mock_gh_issue(&[
            "issue", "create", "--title", "T", "--body-file", body.as_str(), "--milestone", "3",
        ])
        .expect_err("an unmodelled flag must FAIL, never read as success");
        assert!(err.to_string().contains("--milestone"), "the flag must be NAMED: {}", err);
        assert!(!mock_issue_exists(1), "a refused create must not have written an issue");
    }

    // ── the view / list projections ───────────────────────────────────────────

    #[test]
    fn view_projects_issue_type_or_null() {
        let _g = lock();
        let s = Scratch::new("view");
        s.write_issue(900, &stored_issue(900, Some("Feature"), &["area:pipeline"]));
        s.write_issue(901, &stored_issue(901, None, &[]));
        let typed = mock_gh_issue(&["issue", "view", "900", "--json", "issueType,labels"]).expect("view");
        let typed: serde_json::Value = serde_json::from_str(&typed).expect("json");
        assert_eq!(typed["issueType"]["name"], "Feature", "the stored type must project: {}", typed);
        let untyped = mock_gh_issue(&["issue", "view", "901", "--json", "issueType"]).expect("view");
        let untyped: serde_json::Value = serde_json::from_str(&untyped).expect("json");
        assert!(untyped["issueType"].is_null(), "an untyped issue reads null: {}", untyped);
    }

    #[test]
    fn list_projects_issue_type() {
        let _g = lock();
        let s = Scratch::new("list");
        s.write_issue(902, &stored_issue(902, Some("Bug"), &["area:pipeline"]));
        let out = mock_gh_issue(&["issue", "list", "--state", "open", "--json", "number,issueType"])
            .expect("list");
        let out: serde_json::Value = serde_json::from_str(&out).expect("json");
        let item = out
            .as_array()
            .and_then(|a| a.iter().find(|i| i["number"] == 902))
            .expect("the seeded open issue must be listed");
        assert_eq!(item["issueType"]["name"], "Bug", "list must project the type: {}", out);
    }

    // ── edit: `--type` / `--remove-type` in the CLOSED flag set ───────────────

    #[test]
    fn edit_sets_and_clears_the_type_and_journals_the_channel() {
        let _g = lock();
        let s = Scratch::new("edit");
        s.write_issue(910, &stored_issue(910, None, &["area:pipeline"]));

        mock_gh_issue(&["issue", "edit", "910", "--type", "Task"]).expect("edit --type");
        assert_eq!(mock_read_issue(910)["type"]["name"], "Task", "--type must write the store");

        mock_gh_issue(&["issue", "edit", "910", "--remove-type"]).expect("edit --remove-type");
        assert!(mock_read_issue(910).get("type").is_none(), "--remove-type must clear the type");

        // The journal is EXTENDED, never re-shaped: `title`/`body` keep their
        // readings and the new `type` channel is recorded beside them.
        let path = mock_file(&["state", "gh-issue-edits", "910.jsonl"]);
        let journal = mock_read(&path).expect("the edit journal exists");
        let lines: Vec<serde_json::Value> = journal
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| serde_json::from_str(l).expect("journal line is JSON"))
            .collect();
        assert_eq!(lines.len(), 2, "ONE journal line per edit invocation: {}", journal);
        assert_eq!(lines[0]["title"].as_bool(), Some(false), "a type-only edit sends no title: {}", journal);
        assert_eq!(lines[0]["body"].as_bool(), Some(false), "a type-only edit sends no body: {}", journal);
        assert_eq!(lines[0]["type"].as_bool(), Some(true), "the type channel is recorded: {}", journal);
    }

    // ── the R-1.4 INDUCTION LEVER: every arm AND the control ─────────────────

    #[test]
    fn issue_type_read_lever_arms_and_control_leave_the_store_untouched() {
        let _g = lock();
        let s = Scratch::new("lever");
        s.write_issue(903, &stored_issue(903, Some("Feature"), &["area:pipeline"]));

        // CONTROL (unset): the GET returns the STORED type, so the read-back agrees.
        std::env::remove_var("FREDO_MOCK_ISSUE_TYPE_READ");
        let control = api_get(903);
        assert_eq!(control["type"]["name"], "Feature", "unset must return the STORED type: {}", control);

        // CONTROL (empty): byte-identical to unset — no override.
        std::env::set_var("FREDO_MOCK_ISSUE_TYPE_READ", "");
        let empty = api_get(903);
        assert_eq!(empty["type"]["name"], "Feature", "empty must return the STORED type: {}", empty);

        // MISMATCH arm: a DIFFERENT name.
        std::env::set_var("FREDO_MOCK_ISSUE_TYPE_READ", "Bug");
        let mismatch = api_get(903);
        assert_eq!(mismatch["type"]["name"], "Bug", "the <name> arm plants the name: {}", mismatch);
        // …and the SCOPE LIMIT: the lever does NOT touch `view`, which reads the store.
        let view = mock_gh_issue(&["issue", "view", "903", "--json", "issueType"]).expect("view");
        let view: serde_json::Value = serde_json::from_str(&view).expect("json");
        assert_eq!(view["issueType"]["name"], "Feature", "the lever must not leak into `view`: {}", view);

        // PRESENT-BUT-NULL arm: the key is PRESENT and null (never absent).
        std::env::set_var("FREDO_MOCK_ISSUE_TYPE_READ", "null");
        let present_null = api_get(903);
        assert!(
            present_null.get("type").map(|t| t.is_null()).unwrap_or(false),
            "the `null` arm must carry a PRESENT null `type`: {}",
            present_null
        );

        // ABSENT-FIELD arm: the key is GONE — `absent` is not `null`.
        std::env::set_var("FREDO_MOCK_ISSUE_TYPE_READ", "none");
        let absent = api_get(903);
        assert!(absent.get("type").is_none(), "the `none` arm must OMIT the key: {}", absent);

        // ONE reading proves both halves: every arm left the STORE exactly as it was.
        let after = mock_read_issue(903);
        assert_eq!(after["type"]["name"], "Feature", "the stored type is unchanged by every arm: {}", after);
        assert_eq!(
            label_names(&after),
            vec!["area:pipeline".to_string()],
            "the stored labels are unchanged too: {}",
            after
        );
        assert_eq!(after["node_id"], "NODE_903", "the stored issue is otherwise intact: {}", after);
    }
}

#[cfg(test)]
mod mock_provision_tests {
    //! Executed coverage for the offline provisioning emulation (#3624 ST-2, R-5.2):
    //! the `updateProjectV2Field` arm's replace-semantics store write, id minting,
    //! both store markers, the ONE project-level `provision` journal row, the
    //! response shape, the string-aware `singleSelectOptions` scanner, and the
    //! `description`/`color` emission (with legacy-override defaults). These pins
    //! run wherever the crate is test-compiled; the harness pins that drive the
    //! same surface end-to-end are ST-3's PS-1..PS-6. Every pin that sets the
    //! process-global `FREDO_MOCK_STORE` serialises on the crate-level
    //! `MOCK_ENV_LOCK`.
    use super::*;

    struct ProvisionScratch(std::path::PathBuf);

    impl ProvisionScratch {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir()
                .join(format!("fredo-mock-provision-{}-{}", tag, std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).expect("scratch store dir");
            std::env::set_var("FREDO_MOCK_STORE", &dir);
            ProvisionScratch(dir)
        }
    }

    impl Drop for ProvisionScratch {
        fn drop(&mut self) {
            std::env::remove_var("FREDO_MOCK_STORE");
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn status_field_id() -> String {
        crate::domain::config::load_config()
            .ok()
            .and_then(|c| c.project.as_ref().map(|p| p.status_field_id.clone()))
            .unwrap_or_default()
    }

    fn journal_lines() -> Vec<serde_json::Value> {
        mock_read(&mock_file(&["project-graphql-journal.jsonl"]))
            .unwrap_or_default()
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| serde_json::from_str(l).expect("journal line JSON"))
            .collect()
    }

    #[test]
    fn the_provision_arm_replaces_the_store_mints_ids_and_journals() {
        let _g = MOCK_ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _s = ProvisionScratch::new("provision");
        let sfid = status_field_id();
        assert!(!sfid.is_empty(), "config must carry a status_field_id for the probe");
        let q = r#"mutation($f:ID!){ updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[{id:"opt-backlog",name:"Backlog",description:"the backlog",color:PURPLE},{name:"QA Ready",description:"",color:GRAY},{name:"Foo Bar",description:"",color:GRAY},{name:"foo-bar",description:"",color:BLUE},{name:"A\"B\\C",description:"q\"uote",color:GRAY}]}){ projectV2Field{ ... on ProjectV2SingleSelectField { id options { id name } } } } }"#;
        let out = mock_gh_graphql(&["api", "graphql", "-f", &format!("query={}", q), "-f", "f=PVTSSF_status"])
            .expect("provision arm answers");
        let v: serde_json::Value = serde_json::from_str(&out).expect("json response");
        assert_eq!(v["data"]["updateProjectV2Field"]["projectV2Field"]["id"].as_str(), Some(sfid.as_str()));
        let resp_opts = v["data"]["updateProjectV2Field"]["projectV2Field"]["options"]
            .as_array()
            .expect("response options");
        let resp_pairs: Vec<(String, String)> = resp_opts
            .iter()
            .map(|o| {
                (
                    o["id"].as_str().unwrap_or_default().to_string(),
                    o["name"].as_str().unwrap_or_default().to_string(),
                )
            })
            .collect();
        assert_eq!(
            resp_pairs,
            vec![
                ("opt-backlog".to_string(), "Backlog".to_string()),
                ("opt-qa-ready".to_string(), "QA Ready".to_string()),
                ("opt-foo-bar".to_string(), "Foo Bar".to_string()),
                ("opt-foo-bar-2".to_string(), "foo-bar".to_string()),
                ("opt-a-b-c".to_string(), "A\"B\\C".to_string()),
            ],
            "response options: {:?}",
            resp_pairs
        );

        let store: serde_json::Value = serde_json::from_str(
            &mock_read(&mock_file(&["project-status-options.json"])).expect("store written"),
        )
        .expect("store json");
        assert_eq!(store["fieldId"].as_str(), Some(sfid.as_str()));
        let opts = store["options"].as_array().expect("store options");
        assert_eq!(opts.len(), 5, "replace semantics: the payload is the WHOLE list: {}", store);
        assert_eq!(opts[0]["id"].as_str(), Some("opt-backlog"));
        assert_eq!(opts[0]["description"].as_str(), Some("the backlog"));
        assert_eq!(opts[0]["color"].as_str(), Some("PURPLE"));
        assert_eq!(opts[1]["id"].as_str(), Some("opt-qa-ready"));
        assert_eq!(opts[1]["description"].as_str(), Some(""));
        assert_eq!(opts[1]["color"].as_str(), Some("GRAY"));
        assert_eq!(opts[2]["id"].as_str(), Some("opt-foo-bar"));
        assert_eq!(opts[3]["id"].as_str(), Some("opt-foo-bar-2"));
        assert_eq!(opts[3]["name"].as_str(), Some("foo-bar"));
        assert_eq!(opts[3]["color"].as_str(), Some("BLUE"));
        assert_eq!(opts[4]["id"].as_str(), Some("opt-a-b-c"));
        assert_eq!(opts[4]["name"].as_str(), Some("A\"B\\C"));
        assert_eq!(opts[4]["description"].as_str(), Some("q\"uote"));

        let lines = journal_lines();
        assert_eq!(lines.len(), 1, "ONE journal row: {:?}", lines);
        let row = &lines[0];
        assert_eq!(row["op"].as_str(), Some("provision"));
        assert_eq!(row["field"].as_str(), Some("Status"));
        assert_eq!(row["fieldId"].as_str(), Some(sfid.as_str()));
        assert!(row.get("issue").is_none(), "project-level row carries no issue key: {}", row);
        let names: Vec<&str> = row["options"]
            .as_array()
            .expect("options")
            .iter()
            .map(|x| x.as_str().unwrap_or_default())
            .collect();
        assert_eq!(names, vec!["Backlog", "QA Ready", "Foo Bar", "foo-bar", "A\"B\\C"]);
        let added: Vec<&str> = row["added"]
            .as_array()
            .expect("added")
            .iter()
            .map(|x| x.as_str().unwrap_or_default())
            .collect();
        assert_eq!(added, vec!["QA Ready", "Foo Bar", "foo-bar", "A\"B\\C"]);

        // the re-read answers the newly written store
        let (fid, reread) = mock_status_field(&sfid);
        assert_eq!(fid, sfid);
        assert_eq!(reread.len(), 5);
        assert_eq!(reread[1]["name"].as_str(), Some("QA Ready"));
        assert_eq!(reread[1]["id"].as_str(), Some("opt-qa-ready"));
    }

    #[test]
    fn the_noop_marker_journals_but_leaves_the_store_untouched() {
        let _g = MOCK_ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _s = ProvisionScratch::new("noop");
        let sfid = status_field_id();
        let seeded = r#"{"fieldId":"PVTSSF_seed","options":[{"id":"opt-backlog","name":"Backlog"}]}"#;
        std::fs::write(mock_file(&["project-status-options.json"]), seeded).expect("seed");
        std::fs::write(mock_file(&["project-status-provision-noop"]), "1").expect("noop marker");
        let q = r#"mutation($f:ID!){ updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[{id:"opt-backlog",name:"Backlog",description:"",color:GRAY},{name:"Done",description:"",color:GRAY}]}){ projectV2Field{ ... on ProjectV2SingleSelectField { id options { id name } } } } }"#;
        let out = mock_gh_graphql(&["api", "graphql", "-f", &format!("query={}", q), "-f", "f=PVTSSF_status"])
            .expect("noop answers OK");
        let v: serde_json::Value = serde_json::from_str(&out).expect("json");
        assert_eq!(v["data"]["updateProjectV2Field"]["projectV2Field"]["options"].as_array().map(|a| a.len()), Some(2));
        let after = mock_read(&mock_file(&["project-status-options.json"])).expect("seed still present");
        assert_eq!(after, seeded, "noop marker must not write the store");
        let (_, opts) = mock_status_field(&sfid);
        assert_eq!(opts.len(), 1, "the re-read still lacks the mapped option: {:?}", opts);
        let lines = journal_lines();
        assert_eq!(lines.len(), 1, "the mutation IS journaled on noop: {:?}", lines);
        assert_eq!(lines[0]["op"].as_str(), Some("provision"));
        assert_eq!(lines[0]["added"][0].as_str(), Some("Done"));
    }

    #[test]
    fn the_fail_marker_refuses_the_mutation() {
        let _g = MOCK_ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _s = ProvisionScratch::new("fail");
        std::fs::write(mock_file(&["project-status-provision-fail"]), "1").expect("fail marker");
        let q = r#"mutation($f:ID!){ updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[{name:"Done",description:"",color:GRAY}]}){ projectV2Field{ ... on ProjectV2SingleSelectField { id options { id name } } } } }"#;
        let err = mock_gh_graphql(&["api", "graphql", "-f", &format!("query={}", q), "-f", "f=PVTSSF_status"])
            .expect_err("fail marker must bail");
        assert!(
            err.to_string().contains("updateProjectV2Field forced failure (project-status-provision-fail)"),
            "unexpected error: {}",
            err
        );
        assert!(journal_lines().is_empty(), "a failed mutation journals nothing");
        assert!(mock_read(&mock_file(&["project-status-options.json"])).is_none(), "no store write on failure");
    }

    #[test]
    fn the_parser_tolerates_whitespace_quoted_keys_and_empty_list() {
        let q = "mutation($f:ID!){ updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[\n  { id: \"opt-a\", name: \"Alpha\", description: \"d\", color: GRAY },\n  {\"name\": \"Beta\", \"description\": \"\", \"color\": \"BLUE\"},\n]}){ projectV2Field{ ... on ProjectV2SingleSelectField { id options { id name } } } } }";
        let entries = mock_provision_payload(q);
        assert_eq!(entries.len(), 2, "two entries in payload order");
        assert_eq!(entries[0].id.as_deref(), Some("opt-a"));
        assert_eq!(entries[0].name, "Alpha");
        assert_eq!(entries[0].description, "d");
        assert_eq!(entries[0].color, "GRAY");
        assert_eq!(entries[1].id.as_deref(), None);
        assert_eq!(entries[1].name, "Beta");
        assert_eq!(entries[1].description, "");
        assert_eq!(entries[1].color, "BLUE");

        let empty = "mutation($f:ID!){ updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[]}){ projectV2Field{ id } } }";
        assert!(mock_provision_payload(empty).is_empty(), "an empty list yields no entries");
    }

    #[test]
    fn the_status_field_emits_description_and_color_with_defaults() {
        let _g = MOCK_ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _s = ProvisionScratch::new("field");
        let (_, opts) = mock_status_field("PVTSSF_default");
        assert_eq!(opts.len(), 9);
        for o in &opts {
            assert_eq!(o["description"].as_str(), Some(""), "default description: {}", o);
            assert_eq!(o["color"].as_str(), Some("GRAY"), "default color: {}", o);
        }
        let seeded = r#"{"fieldId":"PVTSSF_seed","options":[{"id":"opt-a","name":"Alpha"},{"id":"opt-b","name":"Beta","description":"has one","color":"PURPLE"}]}"#;
        std::fs::write(mock_file(&["project-status-options.json"]), seeded).expect("seed");
        let (fid, opts) = mock_status_field("PVTSSF_default");
        assert_eq!(fid, "PVTSSF_seed");
        assert_eq!(opts.len(), 2);
        assert_eq!(opts[0]["description"].as_str(), Some(""));
        assert_eq!(opts[0]["color"].as_str(), Some("GRAY"));
        assert_eq!(opts[1]["description"].as_str(), Some("has one"));
        assert_eq!(opts[1]["color"].as_str(), Some("PURPLE"));
    }
}

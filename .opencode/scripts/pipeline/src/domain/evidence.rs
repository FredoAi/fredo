//! Environment + serving evidence — `EnvLease`, the serving checkout record and
//! the env-evidence attribution an audit decides on.

use crate::prelude::*;


/// Per-issue env lease (Spec #2944 Names Block) at
/// `.opencode/state/env-leases/<issue>.json` — the machine's serving record.
/// Written by `dev-env.ps1 -Action Up` when an environment is started; the state
/// machine reads it to learn the per-issue serving checkout, surface the lease in
/// the context block, and (CU-G) validate env-tagged evidence. The `pid` field
/// lets a caller reclaim a lease whose process is dead (R-3.4). Mock mode never
/// reads the real state dir, so the offline harness stays deterministic.
#[derive(Debug, Clone, Deserialize)]
pub(crate) struct EnvLease {
    #[serde(default)]
    pub(crate) issue: u32,
    #[serde(rename = "envId", default)]
    pub(crate) env_id: String,
    #[serde(rename = "servingCheckout", default)]
    pub(crate) serving_checkout: String,
    #[serde(default)]
    pub(crate) pid: u32,
    #[serde(rename = "startedAt", default)]
    pub(crate) started_at: String,
}


/// Absolute path of the per-issue env-lease record.
///
/// Routed through `state_dir()` so the offline harness cannot write LIVE env leases:
/// the harness drives the machine with synthetic issue numbers, and a lease written
/// into the real `.opencode/state/env-leases/` would claim a serving environment for
/// an issue that has none (an absence-with-two-meanings defect one layer down).
/// Live direction is unchanged — with no `FREDO_MOCK_STORE`, `state_dir()` is
/// `project_root()/.opencode/state`, byte-identical to the previous construction.
pub(crate) fn env_lease_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("env-leases").join(format!("{}.json", issue)))
}


/// Human-facing (repo-relative) label of the per-issue env-lease record.
pub(crate) fn env_lease_display(issue: u32) -> String {
    format!(".opencode/state/env-leases/{}.json", issue)
}


/// Read the per-issue env lease (`None` when absent, unparseable, or carrying a
/// mismatched `issue` — a foreign/forged record is never trusted).
pub(crate) fn read_env_lease(issue: u32) -> Option<EnvLease> {
    if ports().ws.is_simulated() {
        return None;
    }
    let raw = std::fs::read_to_string(env_lease_path(issue).ok()?).ok()?;
    let lease: EnvLease = serde_json::from_str(&raw).ok()?;
    if lease.issue != 0 && lease.issue != issue {
        return None;
    }
    Some(lease)
}


/// The serving checkout for an issue: the per-issue `.serve/<issue>` checkout
/// recorded in the env lease when it exists on disk, else the repo root. The
/// repo-root fallback keeps the legacy single-env behavior byte-identical when
/// no lease is present (Names Block: `dev-env.ps1 -ServingCheckout` default repo
/// root).
pub(crate) fn serving_checkout_root(issue: u32) -> anyhow::Result<PathBuf> {
    let root = project_root()?;
    if ports().ws.is_simulated() {
        return Ok(root);
    }
    if let Some(lease) = read_env_lease(issue) {
        let sc = lease.serving_checkout.trim();
        if !sc.is_empty() {
            let p = PathBuf::from(sc);
            let abs = if p.is_absolute() { p } else { root.join(p) };
            if abs.exists() {
                return Ok(abs);
            }
        }
    }
    Ok(root)
}


/// Human-facing label for the serving checkout: the lease's recorded
/// `servingCheckout` (e.g. `.serve/2944`) when present, else `repo root`. The
/// repo root — recorded absolutely, or as `.` — normalizes to `repo root` so the
/// legacy default is reported identically to the no-lease case.
pub(crate) fn serving_checkout_label(issue: u32) -> String {
    if ports().ws.is_simulated() {
        return "repo root".to_string();
    }
    match read_env_lease(issue) {
        Some(l) => {
            let sc = l.serving_checkout.trim();
            if sc.is_empty() {
                return "repo root".to_string();
            }
            if let Ok(root) = project_root() {
                let p = PathBuf::from(sc);
                let abs = if p.is_absolute() { p } else { root.join(p) };
                let abs = abs.canonicalize().unwrap_or(abs);
                let rootc = root.canonicalize().unwrap_or(root);
                if abs == rootc {
                    return "repo root".to_string();
                }
                if let Ok(rel) = abs.strip_prefix(&rootc) {
                    return rel.to_string_lossy().replace('\\', "/");
                }
            }
            sc.to_string()
        }
        None => "repo root".to_string(),
    }
}


/// Serving-currency guard (testing entry; harness fix for the G-052 drift class).
/// The app is served from the issue's serving checkout: the per-issue
/// `.serve/<issue>` worktree recorded in the env lease when one is leased, else
/// the repo root (legacy). The transition into testing is BLOCKED unless that
/// checkout's HEAD equals `origin/spec/<N>` — a stale or wrong-branch checkout
/// can never reach the tester. A per-issue serving worktree may be checked out
/// on `spec/<N>` or detached at its tip, so the branch-name check applies to the
/// repo-root (legacy) path only; the HEAD==tip check always applies.
pub(crate) fn serving_currency_ok(issue: u32) -> anyhow::Result<()> {
    // POST-MERGE restart (`post-audit → testing` after the spec PR merged): the spec
    // PR is squash-merged and `delete_branch_on_merge` removed `spec/<N>`, so there
    // is no remote tip to compare against — and the transition's own side-effect
    // recreates the branch from `origin/main` (`maybe_recreate_merged_spec_branch`).
    // The tested tree IS main's tree (a squash merge copies the tree), so the
    // precondition holds; the Orchestrator must re-serve the root at the recreated
    // tip (G-032) before the tester runs — the recreate note says so.
    //
    // BOTH terms of this bypass are MEASURED (#3241), and neither may collapse into
    // the other. The block is deliberately FAIL-OPEN — its own comment below says
    // why — and that DIRECTION is correct: unknown must not become a hard error
    // here, or the post-merge dead-end it exists to remove comes back. What was
    // wrong is the SILENCE: a bare `a && b` of two unknown-able predicates reads
    // identically whichever side failed, so the reader cannot tell which term was
    // unknown. The unknown is therefore NAMED in an emitted line and the strict
    // check below still runs — outcome unchanged, legibility restored.
    let branch_absent = || -> Measured<bool> {
        match remote_branch_state(&format!("spec/{}", issue)) {
            Measured::Known(present) => Measured::Known(!present),
            Measured::Unknown(why) => Measured::Unknown(why),
        }
    };
    let merged_pr = || -> Measured<bool> {
        match merged_spec_pr_count(issue) {
            Ok(Measured::Known(n)) => Measured::Known(n > 0),
            Ok(Measured::Unknown(why)) => Measured::Unknown(why),
            Err(e) => Measured::Unknown(format!("`gh pr list` failed: {}", e)),
        }
    };
    // One reporter for a fail-open unknown: names WHICH term was unreadable, says
    // the fallback it used, and states the fail-open is intentional so a later
    // reader does not "fix" the direction.
    let report_unknown = |term: &str, why: &str| {
        println!(
            "SERVING CURRENCY: could not read {} for spec/{} ({}) — treating the post-merge bypass as not-satisfied and continuing to the strict check (fail-open by design: failing closed here would re-create the post-merge dead-end this bypass exists to remove)",
            term, issue, why
        );
    };
    if ports().git.is_simulated() {
        // The simulated "root" is on `spec/<issue>` once the mock refs carry
        // commits; the mock ref MODEL lives in the adapter module (AC4) while the
        // fallback and its fail-open reporting stay here, in one place.
        if let crate::adapters::mock::SpecRefState::Present = crate::adapters::mock::spec_ref_state(issue) {
            return Ok(());
        }
        match merged_pr() {
            Measured::Known(true) => return Ok(()),
            Measured::Known(false) => {}
            Measured::Unknown(why) => report_unknown("the merged-PR state", &why),
        }
        anyhow::bail!("repo root is not on spec/{} — checkout the spec branch and start the dev instance: dev-env.ps1 -Action Up -Spec {}", issue, issue);
    }
    let repo_root = project_root()?;
    // Post-merge restart (see the doc above): no `spec/<N>` on origin, but a merged
    // spec PR proves the tested tree IS main's tree. The transition's own side-effect
    // recreates the branch from `origin/main`; serving currency is then satisfied by
    // re-serving the root at the recreated tip (G-032) before the tester runs. Fail
    // OPEN here — failing closed would re-create the very dead-end this fix removes,
    // and there is no tip to compare against until the branch exists again.
    //
    // The conjunction is resolved ONE TERM AT A TIME so an unknown is attributed:
    // a bare `absent && merged` hides which side was unmeasured. Evaluation stays
    // SHORT-CIRCUITING exactly as before — the merged-PR read is only issued when
    // the branch really is absent — so this legibility fix adds no API call on the
    // common (branch present) path.
    let post_merge = match branch_absent() {
        Measured::Known(false) => false,
        Measured::Unknown(why) => {
            report_unknown("whether `spec/<N>` is absent on origin", &why);
            false
        }
        Measured::Known(true) => match merged_pr() {
            Measured::Known(true) => true,
            Measured::Known(false) => false,
            Measured::Unknown(why) => {
                report_unknown("the merged-PR state", &why);
                false
            }
        },
    };
    if post_merge {
        println!(
            "SERVING CURRENCY: spec/{} is absent (merged + branch deleted) — the machine recreates it from origin/main; re-serve the root at the recreated tip (G-032) before the tester runs",
            issue
        );
        return Ok(());
    }
    let checkout = serving_checkout_root(issue)?;
    let per_issue = checkout != repo_root;
    let branch = run_git_in(&checkout, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if !per_issue && branch != format!("spec/{}", issue) {
        anyhow::bail!("repo root is on '{}' — checkout spec/{} before testing (G-052): the tester drives the app served from the repo root", branch, issue);
    }
    let head = run_git_in(&checkout, &["rev-parse", "HEAD"])
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    // Spec tip: the remote ref is authoritative; fall back to the local branch
    // for offline runs.
    let tip = run_git_in(&checkout, &["rev-parse", "--verify", "--quiet", &format!("refs/remotes/origin/spec/{}", issue)])
        .or_else(|_| run_git_in(&checkout, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/spec/{}", issue)]))
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if head.is_empty() || tip.is_empty() {
        anyhow::bail!("cannot resolve the serving checkout HEAD or the spec/{} tip — serving currency unverifiable; git fetch and retry", issue);
    }
    if head != tip {
        anyhow::bail!(
            "serving checkout is STALE: HEAD {} but spec/{} tip is {} — sync (G-032) then restart: dev-env.ps1 -Action Up -Spec {}",
            &head[..head.len().min(8)], issue, &tip[..tip.len().min(8)], issue
        );
    }
    Ok(())
}


/// Serving state for the tester's context block (best-effort): returns
/// `(checkout_label, branch, head)` for the issue's serving checkout — the
/// per-issue `.serve/<issue>` checkout recorded in the env lease when present,
/// else the repo root (legacy). `None` when the repo-root path does not sit on
/// `spec/<issue>` or no HEAD resolves.
pub(crate) fn serving_record(issue: u32) -> Option<(String, String, String)> {
    if ports().git.is_simulated() {
        return crate::adapters::mock::serving_record(issue);
    }
    let repo_root = project_root().ok()?;
    let checkout = serving_checkout_root(issue).ok()?;
    let per_issue = checkout != repo_root;
    let branch = run_git_in(&checkout, &["rev-parse", "--abbrev-ref", "HEAD"]).ok()?.trim().to_string();
    if !per_issue && branch != format!("spec/{}", issue) {
        return None;
    }
    let head = run_git_in(&checkout, &["rev-parse", "HEAD"]).ok()?.trim().to_string();
    if head.is_empty() {
        return None;
    }
    let label = if per_issue {
        checkout
            .strip_prefix(&repo_root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| checkout.to_string_lossy().to_string())
    } else {
        "repo root".to_string()
    };
    Some((label, branch, head))
}


/// Env-tagged evidence record written by `dev-env.ps1 -Action Up` (Spec #2944
/// Names Block, R-5.1). Every named field is defaulted so a partial/forged record
/// still parses and is then rejected by the required-field check rather than
/// crashing the audit. Unknown fields are ignored.
#[derive(Debug, Clone, Deserialize, Default)]
pub(crate) struct EnvEvidence {
    #[serde(rename = "envId", default)]
    pub(crate) env_id: String,
    #[serde(rename = "servingCheckout", default)]
    pub(crate) serving_checkout: String,
    #[serde(rename = "servedCommit", default)]
    pub(crate) served_commit: String,
    #[serde(rename = "dbPath", default)]
    pub(crate) db_path: String,
    #[serde(rename = "manifestPath", default)]
    pub(crate) manifest_path: String,
    #[serde(rename = "appIdentity", default)]
    pub(crate) app_identity: String,
    #[serde(default)]
    pub(crate) endpoints: serde_json::Value,
}


/// Outcome of validating the env evidence record against the intended
/// environment (R-5.2). `present == false` means no env-tagged evidence was
/// evaluated (legacy single-env runs write none) — that is NOT a rejection; the
/// audit only rejects, never deletes.
pub(crate) struct EnvEvidenceCheck {
    pub(crate) present: bool,
    pub(crate) valid: bool,
    pub(crate) reason: String,
    pub(crate) path: String,
}


impl EnvEvidenceCheck {
    pub(crate) fn absent(reason: &str) -> Self {
        Self { present: false, valid: true, reason: reason.to_string(), path: String::new() }
    }
}


/// Absolute path of the env evidence record. Precedence: explicit
/// `FREDO_EVIDENCE_FILE` (Names Block override), else `<env-root>/evidence.json`
/// where the env root is `FREDO_ENV_ROOT` (resolved against the repo root) or the
/// default `<repo>/.opencode/tmp/envs/<envId>`, and `<envId>` is the per-issue
/// lease's env id (fallback `spec<issue>`). Returns `None` when neither an
/// explicit evidence file nor an active env indicator (lease / FREDO_ENV_ROOT /
/// FREDO_ENV_ID) is present, so stale leftover evidence is never mis-validated.
pub(crate) fn env_evidence_path(issue: u32) -> Option<PathBuf> {
    let root = project_root().ok()?;
    let explicit = std::env::var("FREDO_EVIDENCE_FILE")
        .ok()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    if let Some(p) = explicit {
        let pb = PathBuf::from(&p);
        return Some(if pb.is_absolute() { pb } else { root.join(pb) });
    }
    let lease = read_env_lease(issue);
    let env_root_env = std::env::var("FREDO_ENV_ROOT")
        .ok()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    let env_id_env = std::env::var("FREDO_ENV_ID")
        .ok()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    if lease.is_none() && env_root_env.is_none() && env_id_env.is_none() {
        return None;
    }
    let env_id = lease
        .as_ref()
        .map(|l| l.env_id.clone())
        .filter(|s| !s.trim().is_empty())
        .or(env_id_env)
        .unwrap_or_else(|| format!("spec{}", issue));
    let env_root = match env_root_env {
        Some(r) => {
            let pb = PathBuf::from(&r);
            if pb.is_absolute() { pb } else { root.join(pb) }
        }
        None => root.join(".opencode").join("tmp").join("envs").join(env_id),
    };
    Some(env_root.join("evidence.json"))
}


/// The commit the environment is intended to serve: the serving checkout's HEAD
/// when it resolves, else the `spec/<issue>` tip (remote first, then local).
pub(crate) fn intended_served_commit(issue: u32) -> String {
    if let Some((_, _, head)) = serving_record(issue) {
        if !head.is_empty() { return head; }
    }
    let root = match project_root() { Ok(r) => r, Err(_) => return String::new() };
    run_git_in(&root, &["rev-parse", "--verify", "--quiet", &format!("refs/remotes/origin/spec/{}", issue)])
        .or_else(|_| run_git_in(&root, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/spec/{}", issue)]))
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}


/// Validate the env-tagged evidence record against the intended environment
/// (R-5.2): the per-issue lease's env id + serving checkout, and the serving
/// checkout's HEAD commit. A present record whose env id / serving checkout /
/// served commit disagrees (or which is missing a required named field) is
/// REJECTED with a reason. An absent record is not a rejection.
pub(crate) fn check_env_evidence(issue: u32) -> EnvEvidenceCheck {
    if ports().ws.is_simulated() {
        return EnvEvidenceCheck::absent("mock mode — env evidence not read");
    }
    let path = match env_evidence_path(issue) {
        Some(p) => p,
        None => return EnvEvidenceCheck::absent("no active environment — env evidence not evaluated"),
    };
    let display = path.to_string_lossy().replace('\\', "/");
    if !path.exists() {
        return EnvEvidenceCheck::absent(&format!("no env evidence record at {}", display));
    }
    let raw = match std::fs::read_to_string(&path) {
        Ok(r) => r,
        Err(e) => return EnvEvidenceCheck { present: true, valid: false, reason: format!("env evidence unreadable: {}", e), path: display },
    };
    let ev: EnvEvidence = match serde_json::from_str(&raw) {
        Ok(e) => e,
        Err(e) => return EnvEvidenceCheck { present: true, valid: false, reason: format!("env evidence unparseable: {}", e), path: display },
    };
    let root = match project_root() {
        Ok(r) => r,
        Err(e) => return EnvEvidenceCheck { present: true, valid: false, reason: format!("cannot resolve repo root: {}", e), path: display },
    };

    // Required named fields (R-5.1): a record missing any of these cannot be
    // attributed to the intended environment (R-5.2).
    let mut missing: Vec<&str> = Vec::new();
    if ev.env_id.trim().is_empty() { missing.push("envId"); }
    if ev.serving_checkout.trim().is_empty() { missing.push("servingCheckout"); }
    if ev.served_commit.trim().is_empty() { missing.push("servedCommit"); }
    if ev.db_path.trim().is_empty() { missing.push("dbPath"); }
    if ev.manifest_path.trim().is_empty() { missing.push("manifestPath"); }
    if ev.app_identity.trim().is_empty() { missing.push("appIdentity"); }
    if ev.endpoints.get("mcp").and_then(|v| v.as_i64()).is_none() { missing.push("endpoints.mcp"); }
    if !missing.is_empty() {
        return EnvEvidenceCheck { present: true, valid: false, reason: format!("env evidence missing required field(s): {}", missing.join(", ")), path: display };
    }

    // Intended environment: the per-issue lease, else the derived default.
    let lease = read_env_lease(issue);
    let lease_env_id = lease
        .as_ref()
        .map(|l| l.env_id.clone())
        .filter(|s| !s.trim().is_empty());
    let intended_env_id = lease_env_id.clone().unwrap_or_else(|| format!("spec{}", issue));
    // C5: with no lease, accept the documented per-round ids (`spec<N>`, `wf<N>-a`,
    // `qa<N>-a`) instead of only the derived `spec<N>`. An id-shape mismatch blocked
    // green testing rounds purely on the identifier.
    let env_id_ok = ev.env_id.eq_ignore_ascii_case(&intended_env_id)
        || (lease_env_id.is_none() && {
            let id = ev.env_id.to_lowercase();
            id.starts_with(&format!("spec{}", issue))
                || id.starts_with(&format!("wf{}", issue))
                || id.starts_with(&format!("qa{}", issue))
        });
    if !env_id_ok {
        return EnvEvidenceCheck { present: true, valid: false, reason: format!("env id mismatch: evidence '{}' != intended '{}'", ev.env_id, intended_env_id), path: display };
    }

    let intended_checkout_raw = lease
        .as_ref()
        .map(|l| l.serving_checkout.clone())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| ".".to_string());
    let intended_checkout = normalize_path_for_compare(&intended_checkout_raw, &root);
    let ev_checkout = normalize_path_for_compare(&ev.serving_checkout, &root);
    if intended_checkout.is_empty() || !ev_checkout.eq_ignore_ascii_case(&intended_checkout) {
        return EnvEvidenceCheck { present: true, valid: false, reason: format!("serving checkout mismatch: evidence '{}' != intended '{}'", ev.serving_checkout, intended_checkout_raw), path: display };
    }

    let intended_commit = intended_served_commit(issue);
    let commit_matches = !intended_commit.is_empty() && ev.served_commit.eq_ignore_ascii_case(&intended_commit);
    // C1: a docs/pipeline-only commit after the serve does not invalidate PRODUCT
    // evidence. Accept a served commit whose product subtree (apps + manifests) is
    // byte-identical to the intended tip; a product change still requires a re-serve.
    //
    // The predicate is `product_subtree_unchanged` — the SAME function the close
    // guard uses, so a tolerance can never exist in one consumer and not the other
    // (#3243: C1 tolerated a docs-only post-serve commit, the close guard did not,
    // and a completed spec could not close). Its pathspec, its
    // `GENERATED_SCHEMA_ARTEFACTS` exemption and its exit-code mapping live there,
    // documented once.
    //
    // DIRECTION IS UNCHANGED (G-522): this check was fail-CLOSED on an unreadable
    // diff (`is_ok()` was false for any error) and must stay closed — an unproved
    // product tree is not an accepted one. What changes is legibility (G-523): the
    // two refusals are now distinguishable, so "the product really changed" is
    // readable apart from "the measurement never completed".
    if !commit_matches {
        match product_subtree_unchanged(&ev.served_commit, &intended_commit) {
            Measured::Known(true) => {}
            Measured::Known(false) => {
                return EnvEvidenceCheck { present: true, valid: false, reason: format!("served commit mismatch: evidence '{}' != intended '{}' (product subtree changed — re-serve)", short_sha(&ev.served_commit), short_sha(&intended_commit)), path: display };
            }
            Measured::Unknown(why) => {
                return EnvEvidenceCheck { present: true, valid: false, reason: format!("cannot prove the served product tree for '{}' vs intended '{}' — the product-subtree measurement did not complete, and an unproved tree is not an accepted one; re-serve and retry. Cause: {}", short_sha(&ev.served_commit), short_sha(&intended_commit), why), path: display };
            }
        }
    }

    EnvEvidenceCheck { present: true, valid: true, reason: "env evidence matches the intended environment".to_string(), path: display }
}

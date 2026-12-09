//! `GhCliApi` — the `gh` CLI as the `GithubApi` port.

use crate::prelude::*;


/// The live `gh` CLI.
pub(crate) struct GhCliApi;


impl GithubApi for GhCliApi {
    fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
        let mut cmd = Command::new("gh");
        cmd.args(args);
        run_with_timeout(cmd, &format!("gh {}", args.join(" ")))
    }

    fn raw_unshadowed(&self, args: &[&str]) -> anyhow::Result<String> {
        // #3144's surviving machine half, owned by the ADAPTER rather than a
        // per-call branch: the `gh image` upload resolves its credential by
        // PRECEDENCE (`--token`, then `GH_SESSION_TOKEN`, then a browser session),
        // so an ambient GH_SESSION_TOKEN SHADOWS a working browser session and the
        // extension then reports the shadowed failure at step 0. Stripping it here
        // keeps the readable browser session authoritative for the upload paths
        // without any call site handling, storing or printing the credential.
        let mut cmd = Command::new("gh");
        cmd.args(args);
        cmd.env_remove("GH_SESSION_TOKEN");
        run_with_timeout(cmd, &format!("gh {}", args.join(" ")))
    }

    fn raw_in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String> {
        // #3368: the `--attach` evidence route resolves a RELATIVE image path
        // against the process cwd, so the verdict post runs with cwd = the staged
        // body's directory. Deliberately NO `GH_SESSION_TOKEN` strip here — the
        // strip is scoped to `raw_unshadowed` (the `gh image` upload route), and
        // this route uses the ordinary `gh` credential by design (REQ-7).
        let mut cmd = Command::new("gh");
        cmd.args(args);
        cmd.current_dir(dir);
        run_with_timeout(cmd, &format!("gh {}", args.join(" ")))
    }

    fn raw_opt(&self, args: &[&str]) -> anyhow::Result<Option<String>> {
        let out = Command::new("gh").args(args).output()?;
        if out.status.success() {
            Ok(Some(String::from_utf8_lossy(&out.stdout).trim().to_string()))
        } else {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            if err.contains("404") || err.contains("Not Found") {
                Ok(None)
            } else {
                anyhow::bail!("gh api {} failed: {}", args.join(" "), err)
            }
        }
    }

    fn is_simulated(&self) -> bool {
        false
    }
}


/// Resolve the GitHub repository as `owner/name` (from the `gh` context).
pub(crate) fn gh_repo() -> anyhow::Result<String> {
    let out = run_gh(&["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"])?;
    if out.is_empty() {
        anyhow::bail!("unable to resolve the GitHub repository");
    }
    Ok(out)
}


/// Run `gh api <args...>` and return stdout.
pub(crate) fn gh_api_raw(args: &[String]) -> anyhow::Result<String> {
    let owned: Vec<&str> = std::iter::once("api").chain(args.iter().map(|s| s.as_str())).collect();
    ports().gh.raw(&owned)
}


/// Run `gh api <args...>`; `Ok(None)` means the resource was not found (404).
pub(crate) fn gh_api_raw_opt(args: &[String]) -> anyhow::Result<Option<String>> {
    let owned: Vec<&str> = std::iter::once("api").chain(args.iter().map(|s| s.as_str())).collect();
    ports().gh.raw_opt(&owned)
}


/// Pipeline-enumeration label set. An issue the state machine tracks carries one of
/// these phase labels; `temp:` harness issues (which also may carry a label) are
/// excluded by title, never by this set.
pub(crate) const PIPELINE_ISSUE_LABELS: &[&str] = &[
    "backlog", "planning", "ready-for-dev",
    "testing", "audit", "post-audit", "cleanup", "done",
];


/// Lock an issue's conversation (durable per-conversation comment restriction).
/// `lock_reason: off-topic` is the triage-chosen value — informational metadata
/// (it does NOT gate who may comment; the lock itself does). Reached through
/// `gh api -X PUT repos/<repo>/issues/<n>/lock -f lock_reason=off-topic` via the
/// machine's `run_gh` seam (NFR-DETERMINISTIC-1 — never an agent playbook step).
/// NOTE: the GitHub "Lock an issue" endpoint is a **PUT** (`DELETE` unlocks); POST
/// returns HTTP 404 on this PUT-only path (a permissions failure is 403). Round-2
/// defect: the round-1 code used `-X POST`, so `hardening-lock-open-issues` and
/// lock-on-create both 404'd. `lock_reason` must be one of GitHub's enum values,
/// which use a HYPHEN — `off-topic` (NOT `off_topic`, which GitHub rejects with
/// HTTP 422).
pub(crate) fn lock_issue(repo: &str, issue: u32) -> anyhow::Result<()> {
    let url = format!("repos/{}/issues/{}/lock", repo, issue);
    let args = vec![
        "-X".to_string(), "PUT".to_string(), url,
        "-f".to_string(), "lock_reason=off-topic".to_string(),
    ];
    gh_api_raw(&args)?;
    Ok(())
}


/// Set the repo interaction limit to `collaborators_only` for the configured window.
/// This is a TEMPORAL belt-and-suspenders (GitHub `expiry` enum max is `six_months`,
/// must be re-applied) — the durable guard is per-conversation lock-on-create (ST-2).
/// NOTE: GitHub's `expiry` enum is `[one_day, three_days, one_week, one_month,
/// six_months]` — the literal `6_months` is rejected with HTTP 422 (round-2 defect).
pub(crate) fn set_repo_interaction_limit(repo: &str) -> anyhow::Result<()> {
    let url = format!("repos/{}/interaction-limits", repo);
    let args = vec![
        "-X".to_string(), "PUT".to_string(), url,
        "-f".to_string(), "limit=collaborators_only".to_string(),
        "-f".to_string(), "expiry=six_months".to_string(),
    ];
    gh_api_raw(&args)?;
    Ok(())
}


/// Close one pull request via the GitHub REST API (G-097-verified contract):
/// `PATCH /repos/{owner}/{repo}/pulls/{pull_number}` with `{"state":"closed"}`.
/// `state` enum is `open|closed` — GH closes an OPEN PR; `merged` is NOT a valid
/// PATCH value (it returns 422). Returns the GitHub response body on success.
/// Failure classification (G-097): 404 = wrong method/route defect, 422 = bad enum
/// value — both are CONTRACT defects (the code is wrong), NOT an environment wedge.
/// `gh_api_raw` surfaces 404/422 as an `Err`, so callers distinguish them from a
/// 403 permissions wedge by inspecting the error text.
pub(crate) fn close_pr(repo: &str, pull: u32) -> anyhow::Result<()> {
    let url = format!("repos/{}/pulls/{}", repo, pull);
    let args = vec![
        "-X".to_string(), "PATCH".to_string(), url,
        "-f".to_string(), "state=closed".to_string(),
    ];
    gh_api_raw(&args)?;
    Ok(())
}

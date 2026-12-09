//! The simulated world — the ONE world predicate (`mock_mode`), the mock
//! `GithubApi` / `Git` / `Workspace` implementations, and the ONE `select()`
//! point that wires them. Harness plumbing only: no production behaviour.

pub(crate) mod github;
pub(crate) mod git;

use crate::prelude::*;


/// The offline-simulator predicate. The ONLY definition.
pub(crate) fn mock_mode() -> bool {
    std::env::var("FREDO_MOCK_GH").map(|v| v == "1").unwrap_or(false)
}


/// The offline `gh` simulator (store-backed).
pub(crate) struct MockGithubApi;


impl GithubApi for MockGithubApi {
    fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
        mock_gh(args)
    }

    fn raw_unshadowed(&self, args: &[&str]) -> anyhow::Result<String> {
        // The simulator has no credential to shadow; the method exists so the
        // offline harness exercises the same call path the live adapter does.
        mock_gh(args)
    }

    fn raw_in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String> {
        // #3368: the verdict post runs with cwd = the staged body's directory so
        // `--attach <rel>#<alt>` resolves. The simulator reproduces that
        // resolution (and the in-place body rewrite real gh performs) rather than
        // ignoring the directory, so AC1's offline receipt observes the REWRITE.
        mock_gh_in_dir(dir, args)
    }

    fn raw_opt(&self, args: &[&str]) -> anyhow::Result<Option<String>> {
        // The mock raises a 404 as an Err; anything else that succeeds is Some.
        match mock_gh(args) {
            Ok(s) => Ok(Some(s)),
            Err(e) if e.to_string().contains("404") => Ok(None),
            Err(e) => Err(e),
        }
    }

    fn is_simulated(&self) -> bool {
        true
    }
}


/// The offline `git` simulator (store-backed).
pub(crate) struct MockGit;


impl Git for MockGit {
    fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
        mock_git(args)
    }

    fn in_dir(&self, _dir: &Path, args: &[&str]) -> anyhow::Result<String> {
        // The mock store has no checkout directories, so the `-C <dir>` prefix
        // is dropped and the emulation runs as usual — byte-identical to the
        // pre-seam branch in `run_git_in`.
        mock_git(args)
    }

    fn exit_status(&self, args: &[&str]) -> anyhow::Result<(i32, String, String)> {
        // The mock's verdict is exit-code shaped for `diff --quiet` and stdout
        // shaped otherwise; it returns both, so the tuple contract holds either
        // way.
        mock_git_status(args)
    }

    fn is_simulated(&self) -> bool {
        true
    }
}


/// The offline filesystem. It has no store of its own: the mock's state files
/// live in the mock store, and the repository root is resolved through real git
/// exactly as it was before the seam (mock mode never simulated the root).
pub(crate) struct MockWorkspace;


impl Workspace for MockWorkspace {
    fn root(&self) -> anyhow::Result<PathBuf> {
        workspace_root()
    }

    fn state_path(&self, rel: &str) -> anyhow::Result<PathBuf> {
        let name = rel.rsplit('/').next().unwrap_or(rel);
        Ok(mock_file(&[name]))
    }

    fn is_simulated(&self) -> bool {
        true
    }
}


/// The selection: THE single world-selecting read in the machine.
pub(crate) fn select() -> Ports {
    if mock_mode() {
        Ports {
            gh: &MockGithubApi,
            git: &MockGit,
            ws: &MockWorkspace,
            clock: &crate::adapters::SystemClock,
        }
    } else {
        Ports {
            gh: &crate::adapters::GhCliApi,
            git: &crate::adapters::GitCli,
            ws: &crate::adapters::FsWorkspace,
            clock: &crate::adapters::SystemClock,
        }
    }
}


/// The simulated serving-currency verdict, as a PREDICATE the caller interprets:
/// the simulated "root" is on `spec/<issue>` once the mock refs exist with
/// commits, mirroring a root checkout at the spec tip. Returned as data so the
/// caller's fail-open reporting (`report_unknown`) stays in one place and the
/// mock module needs no access to the trailing closure.
pub(crate) enum SpecRefState {
    /// `spec/<issue>` exists in the simulated world.
    Present,
    /// `spec/<issue>` is absent — the caller's merged-PR fallback applies.
    Absent,
}


pub(crate) fn spec_ref_state(issue: u32) -> SpecRefState {
    let branch = format!("spec/{}", issue);
    if mock_commits_ahead(&branch) > 0 || mock_ref_exists(&branch) || mock_local_ref_exists(&branch) {
        SpecRefState::Present
    } else {
        SpecRefState::Absent
    }
}


/// The simulated serving record: the root "sits on" `spec/<issue>` only while
/// the mock refs exist. Without this gate the mock ALWAYS reported a served
/// HEAD, so the "the spec ref is gone" close path (#3197) could never be
/// exercised offline.
pub(crate) fn serving_record(issue: u32) -> Option<(String, String, String)> {
    let branch = format!("spec/{}", issue);
    if !mock_ref_exists(&branch) && !mock_local_ref_exists(&branch) {
        return None;
    }
    Some(("repo root".to_string(), branch, "mock-sha".to_string()))
}


// ── Mock GitHub (FREDO_MOCK_GH=1) ────────────────────────────────────────────
//
// The validation harness runs the state machine against a local mock repo instead
// of the real GitHub, so the 50+ `gh issue create`/PR/Contents-API writes per run
// never touch the tracker. When `FREDO_MOCK_GH=1`, every `gh`/`git` call the
// machine makes is emulated against a JSON-file store under
// `.opencode/tmp/mock-repo/` (gitignored). The store mirrors the exact shapes the
// machine parses (issue `labels` as `[{name}]`, `state` OPEN/CLOSED, comments
// `[{body}]`; PR `state`/`mergeStateStatus`/`statusCheckRollup`; Contents API
// `{sha}`). `FREDO_MOCK_STORE` overrides the store root (the harness points it at
// its own scratch dir).

pub(crate) fn mock_root() -> PathBuf {
    std::env::var("FREDO_MOCK_STORE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| project_root().map(|r| r.join(".opencode").join("tmp").join("mock-repo")).unwrap_or_else(|_| PathBuf::from("mock-repo")))
}


pub(crate) fn mock_repo_name() -> String {
    std::env::var("FREDO_MOCK_REPO").unwrap_or_else(|_| "fredo/mock".into())
}


pub(crate) fn mock_file(parts: &[&str]) -> PathBuf {
    let mut p = mock_root();
    for part in parts {
        p = p.join(part);
    }
    p
}


pub(crate) fn mock_ensure_dir(dir: &Path) {
    let _ = std::fs::create_dir_all(dir);
}


pub(crate) fn mock_read(path: &Path) -> Option<String> {
    std::fs::read_to_string(path).ok()
}


pub(crate) fn mock_write(path: &Path, content: &str) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        mock_ensure_dir(parent);
    }
    std::fs::write(path, content)?;
    Ok(())
}


pub(crate) fn mock_next_counter(kind: &str) -> u32 {
    let path = mock_file(&["counters.json"]);
    let mut counters: serde_json::Value = mock_read(&path)
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    let next = counters.get(kind).and_then(|v| v.as_u64()).unwrap_or(0) + 1;
    counters[kind] = serde_json::json!(next);
    let _ = mock_write(&path, &serde_json::to_string(&counters).unwrap_or_default());
    next as u32
}

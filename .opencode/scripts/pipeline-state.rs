#!/usr/bin/env rust-script
//! ```cargo
//! [dependencies]
//! anyhow = "1"
//! serde = { version = "1", features = ["derive"] }
//! serde_json = "1"
//! chrono = { version = "0.4", features = ["serde"] }
//! uuid = { version = "1", features = ["v4"] }
//! base64 = "0.22"
//! ```

// pipeline-state.rs — the deterministic state machine for the Fredo agentic pipeline.
// Cross-platform (Windows/macOS/Linux). Owns the phase model, transitions, guards,
// GitHub writes (via the `gh` CLI), the context block, and metric events.
//
// Contract: docs/agentic-pipeline/state-machine.md
// Invocation: documented in the `pipeline-state` skill (loaded at agent wake).

use std::collections::{BTreeMap, HashMap, HashSet};
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use base64::Engine as _;

// ── Pipeline config (loaded from .opencode/pipeline.json) ────────────────────

static CONFIG: OnceLock<PipelineConfig> = OnceLock::new();

#[derive(Deserialize)]
struct PipelineConfig {
    phases: BTreeMap<String, PhaseConfig>,
    transitions: HashMap<String, bool>,
    label_to_phase: HashMap<String, String>,
    issue_types: HashMap<String, IssueTypeConfig>,
    blocked: BlockedConfig,
    project: Option<ProjectConfig>,
    agents: HashMap<String, AgentConfig>,
}

#[derive(Deserialize)]
struct PhaseConfig {
    order: u32,
    label: String,
    exit_guard: String,
    owner: String,
}

#[derive(Deserialize)]
struct IssueTypeConfig {
    label: String,
}

#[derive(Deserialize)]
struct BlockedConfig {
    label: String,
}

/// GitHub project (v2) Status-field sync config (PO feedback, #2688): the machine
/// mirrors the phase onto the project's Status single-select alongside the phase
/// labels. `phases` maps a phase/canceled key to its Status option name + option id.
#[derive(Deserialize)]
struct ProjectConfig {
    id: String,
    status_field_id: String,
    phases: HashMap<String, ProjectPhaseStatus>,
}

#[derive(Deserialize)]
struct ProjectPhaseStatus {
    status: String,
    option_id: String,
}

#[derive(Deserialize)]
struct AgentConfig {
    playbook: String,
}

fn load_config() -> anyhow::Result<&'static PipelineConfig> {
    if let Some(c) = CONFIG.get() {
        return Ok(c);
    }
    let root = project_root()?;
    let path = root.join(".opencode").join("pipeline.json");
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| anyhow::anyhow!("cannot read {}: {}", path.display(), e))?;
    let cfg: PipelineConfig = serde_json::from_str(&raw)
        .map_err(|e| anyhow::anyhow!("invalid pipeline.json: {}", e))?;
    Ok(CONFIG.get_or_init(|| cfg))
}

fn phase_label(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.label.clone())
        .unwrap_or_else(|| phase.as_str().to_string())
}

fn phase_exit_guard(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.exit_guard.clone())
        .unwrap_or_default()
}

/// The agent responsible for a phase (from pipeline.json `phases.<p>.owner`).
fn phase_owner(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.owner.clone())
        .unwrap_or_default()
}

/// The phase immediately before `phase` (by pipeline.json `order`), used for the
/// context block's "Previous phase" field. Returns `phase` itself at the start.
fn previous_phase(phase: Phase) -> Phase {
    let cfg = load_config().ok();
    let cur_order = cfg.as_ref()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.order)
        .unwrap_or(0);
    if cur_order == 0 { return phase; }
    let prev_order = cur_order - 1;
    Phase::ORDER.iter()
        .find(|p| cfg.as_ref()
            .and_then(|c| c.phases.get(p.as_str()))
            .map(|pc| pc.order == prev_order)
            .unwrap_or(false))
        .copied()
        .unwrap_or(phase)
}

fn is_legal_transition(from: Phase, to: Phase) -> bool {
    load_config()
        .ok()
        .and_then(|c| c.transitions.get(&format!("{}:{}", from.as_str(), to.as_str())))
        .copied()
        .unwrap_or(false)
}

/// The unique legal next phase, when exactly one transition exists from `phase`.
fn next_phase(phase: Phase) -> Option<Phase> {
    let cfg = load_config().ok()?;
    let mut nexts: Vec<Phase> = cfg
        .transitions
        .iter()
        .filter(|(k, &v)| v && k.starts_with(&format!("{}:", phase.as_str())))
        .filter_map(|(k, _)| k.split(':').nth(1))
        .filter_map(|s| Phase::from_str(s))
        .collect();
    if nexts.len() == 1 {
        nexts.pop()
    } else {
        None
    }
}

fn phase_from_label(label: &str) -> Option<Phase> {
    let cfg = load_config().ok()?;
    cfg.label_to_phase.get(label).and_then(|p| Phase::from_str(p))
}

// ── Phase model (canonical set; data lives in pipeline.json) ─────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
enum Phase {
    Backlog,
    Planning,
    Implementation,
    Testing,
    Audit,
    PostAudit,
    Cleanup,
    Done,
}

impl Phase {
    const ORDER: [Phase; 8] = [
        Phase::Backlog,
        Phase::Planning,
        Phase::Implementation,
        Phase::Testing,
        Phase::Audit,
        Phase::PostAudit,
        Phase::Cleanup,
        Phase::Done,
    ];

    fn as_str(&self) -> &'static str {
        match self {
            Phase::Backlog => "backlog",
            Phase::Planning => "planning",
            Phase::Implementation => "implementation",
            Phase::Testing => "testing",
            Phase::Audit => "audit",
            Phase::PostAudit => "post-audit",
            Phase::Cleanup => "cleanup",
            Phase::Done => "done",
        }
    }

    fn from_str(s: &str) -> Option<Phase> {
        match s {
            "backlog" => Some(Phase::Backlog),
            "planning" => Some(Phase::Planning),
            "implementation" => Some(Phase::Implementation),
            "testing" => Some(Phase::Testing),
            "audit" => Some(Phase::Audit),
            "post-audit" => Some(Phase::PostAudit),
            "cleanup" => Some(Phase::Cleanup),
            "done" => Some(Phase::Done),
            _ => None,
        }
    }
}

// ── GitHub reads/writes (via `gh` CLI) ───────────────────────────────────────

/// Upper bound for a spawned `gh`/`git` command. A hung command must fail with a
/// typed error instead of stalling the whole action forever (audit fix F1).
/// Override with `FREDO_CMD_TIMEOUT_SECS` in unusually slow environments.
fn command_timeout() -> std::time::Duration {
    let secs = std::env::var("FREDO_CMD_TIMEOUT_SECS")
        .ok()
        .and_then(|s| s.trim().parse::<u64>().ok())
        .filter(|n| *n > 0)
        .unwrap_or(120);
    std::time::Duration::from_secs(secs)
}

fn run_gh(args: &[&str]) -> anyhow::Result<String> {
    ports().gh.raw(args)
}

/// Run `git <args>` and return stdout.
///
/// Kept as a free function with its original signature so all 76 call sites keep
/// their shape; `bin` is always `"git"` (the only binary ever passed) and the
/// spawn itself lives in the `Git` adapter.
fn run_cmd(_bin: &str, args: &[&str]) -> anyhow::Result<String> {
    ports().git.raw(args)
}

/// Run `git <args>` and return `(exit_code, stdout, stderr)` — the exit status is
/// DATA, never collapsed into an error.
///
/// **Why this exists, and why `run_cmd` is wrong for it.** `run_with_timeout`
/// bails on ANY non-zero exit. That is right for a caller whose only question is
/// "did it work". It is wrong for `git diff --quiet`, whose exit code IS the
/// answer: `0` = trees identical, `1` = trees differ, and `128+` = git could not
/// answer at all (bad revision, broken object, no repo). Folding those into one
/// `Err` is precisely the G-523 collapse — "could not measure" and "measured,
/// differs" would share an arm, and a transient git failure would be reported as
/// a confident "the product changed".
///
/// A process killed by a signal reports `code() == None`; that is mapped to `-1`,
/// which is neither 0 nor 1 and therefore lands in the "could not measure" arm —
/// the fail-closed direction.
///
/// This runner decides NOTHING: interpretation belongs to the caller that knows
/// what the code means. The one such caller today is
/// `product_subtree_unchanged`, which documents the `0 / 1 / else` contract once.
fn run_cmd_exit(_bin: &str, args: &[&str]) -> anyhow::Result<(i32, String, String)> {
    ports().git.exit_status(args)
}

// ── Ports: the named seams to everything outside this process ────────────────
//
// Every outward dependency of this machine — the `gh` CLI, `git`, the filesystem
// and the wall clock — reaches the world through one of the four traits declared
// here. The mock is no longer a branch inside a call; it is another
// IMPLEMENTATION, selected ONCE per process by `ports()`. A phase decision that
// reaches `gh` does so by naming `GithubApi::raw`, so the complete set of
// external effects is the trait method list — readable in one place, instead of
// every `run_gh(` call site each of which might silently hit the simulator.
//
// WHY THE SEAM IS NARROW (one `raw`/`exit_status`/`root` method per dependency)
// rather than one method per `gh`/`git` subcommand: the call sites keep building
// the SAME argv they always built, so the frozen stdout contract holds by
// construction and the ONLY thing that moves is the spawn itself. That is what
// makes the verification attributable to the seam: no raw process construction
// and no world selection may appear anywhere except in the adapter modules below.

/// The GitHub seam. `raw` is the ordinary spawn; `raw_opt` is the 404-shaped read.
pub trait GithubApi: Sync {
    /// Run `gh <args>` (the FULL argv, subcommand included) and return stdout,
    /// trailing whitespace trimmed.
    fn raw(&self, args: &[&str]) -> anyhow::Result<String>;
    /// Run `gh <args>`; `Ok(None)` means the resource was not found (404).
    fn raw_opt(&self, args: &[&str]) -> anyhow::Result<Option<String>>;
    /// Run `gh <args>` with the ambient `GH_SESSION_TOKEN` REMOVED (#3144's surviving
    /// machine half). The `gh image` upload resolves its credential by PRECEDENCE —
    /// `--token`, then `GH_SESSION_TOKEN`, then a browser session — so a stale ambient
    /// token SHADOWS a working browser session and the extension reports the shadowed
    /// failure at step 0. Owning the strip HERE is what keeps the call site free of a
    /// spawn (SM-2) while still guaranteeing no path can shadow the credential.
    fn raw_unshadowed(&self, args: &[&str]) -> anyhow::Result<String>;
    /// True when this adapter is the offline simulator.
    fn is_simulated(&self) -> bool;
}

/// The git seam — both the result-shaped and the exit-code-shaped runner.
pub trait Git: Sync {
    /// Run `git <args>` and return stdout (trailing whitespace trimmed).
    fn raw(&self, args: &[&str]) -> anyhow::Result<String>;
    /// Run `git` against a specific checkout root: `git -C <dir> <args>` live. The
    /// offline simulator has no checkout directories, so it runs the args as-is —
    /// a behaviour of the ADAPTER, not a branch at the call site.
    fn in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String>;
    /// Run `git <args>` and return `(exit_code, stdout, stderr)`. The exit status
    /// is DATA, never collapsed into an error: `0` = unchanged, `1` = changed,
    /// `2` = the measurement itself failed, `-1` = signal-terminated (no code).
    fn exit_status(&self, args: &[&str]) -> anyhow::Result<(i32, String, String)>;
    fn is_simulated(&self) -> bool;
}

/// The filesystem seam.
pub trait Workspace: Sync {
    /// The repository root. Resolved at most ONCE per process (AC3), never cached
    /// on failure, and NEVER inferred from the root lease — the lease answers a
    /// different question ("which spec may MOVE the checkout", not "where is it"),
    /// and reading it here would make a filesystem port depend on phase policy and
    /// transitively the network.
    fn root(&self) -> anyhow::Result<PathBuf>;
    /// An absolute state path: `<root>/<rel>` live, the mock store offline.
    fn state_path(&self, rel: &str) -> anyhow::Result<PathBuf>;
    fn is_simulated(&self) -> bool;
}

/// The clock seam — the event log's ordering key.
pub trait Clock: Sync {
    /// RFC-3339 with a `+00:00` offset (never `Z`, never a local offset).
    fn now_rfc3339(&self) -> String;
}

/// The four ports, resolved once per process.
pub struct Ports {
    pub gh: &'static dyn GithubApi,
    pub git: &'static dyn Git,
    pub ws: &'static dyn Workspace,
    pub clock: &'static dyn Clock,
}

static PORTS: OnceLock<Ports> = OnceLock::new();

/// The ONE selection point. The initialiser (`mock_adapters::select`) holds the
/// only world-selecting read in the machine; every call site just reads the lock,
/// so it has no knowledge of mock vs real.
fn ports() -> &'static Ports {
    PORTS.get_or_init(mock_adapters::select)
}

// ── Real adapters ────────────────────────────────────────────────────────────
//
// THE ONLY PLACE IN THIS FILE THAT SPAWNS A PROCESS. Both worlds share the same
// argv shape, so `GhCliApi`/`GitCli` are also AC2's proof surface: the argv a
// call site builds today is the argv it built before the seam existed.

mod adapters {
    use super::*;

    /// Run a prepared command with a bounded timeout, capturing stdout. The child
    /// is killed on timeout so no action can hang forever on `gh`/`git` (F1).
    /// Reader threads drain the pipes concurrently, so a large stdout cannot
    /// deadlock. This is the ONE result-shaped spawn in the machine.
    pub fn run_with_timeout(mut cmd: std::process::Command, label: &str) -> anyhow::Result<String> {
        use std::io::Read;
        cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| anyhow::anyhow!("{} spawn failed: {}", label, e))?;
        let mut stdout = child.stdout.take().ok_or_else(|| anyhow::anyhow!("{} stdout unavailable", label))?;
        let mut stderr = child.stderr.take().ok_or_else(|| anyhow::anyhow!("{} stderr unavailable", label))?;
        let out_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stdout.read_to_end(&mut b); b });
        let err_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stderr.read_to_end(&mut b); b });
        let started = std::time::Instant::now();
        let timeout = command_timeout();
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let out = out_reader.join().unwrap_or_default();
                    let err = err_reader.join().unwrap_or_default();
                    if !status.success() {
                        anyhow::bail!("{} failed: {}", label, String::from_utf8_lossy(&err).trim());
                    }
                    // `trim_end()` — NOT `trim()`. A porcelain status line's FIRST column is
                    // significant (` M <path>`; a leading SPACE is a valid status char), and
                    // `trim()` stripped it from the FIRST line of a multi-line result: the
                    // line became `M <path>`, `porcelain_path`'s fixed `l[3..]` then ate the
                    // path's first character (`.gitattributes` → `gitattributes`), and the
                    // mis-parsed, non-existent path was silently classified as HEAD-equal
                    // (#3145). Preserve every line's leading column; trailing whitespace only.
                    return Ok(String::from_utf8_lossy(&out).trim_end().to_string());
                }
                Ok(None) => {
                    if started.elapsed() > timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        let _ = out_reader.join();
                        let _ = err_reader.join();
                        anyhow::bail!("{} timed out after {}s", label, timeout.as_secs());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(e) => anyhow::bail!("{} wait failed: {}", label, e),
            }
        }
    }

    /// The live `gh` CLI.
    pub struct GhCliApi;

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

    /// The live `git` CLI.
    pub struct GitCli;

    impl Git for GitCli {
        fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
            let mut cmd = Command::new("git");
            cmd.args(args);
            run_with_timeout(cmd, &format!("git {}", args.join(" ")))
        }

        fn in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String> {
            let mut owned: Vec<String> = vec!["-C".to_string(), dir.to_string_lossy().to_string()];
            owned.extend(args.iter().map(|a| (*a).to_string()));
            let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
            self.raw(&refs)
        }

        fn exit_status(&self, args: &[&str]) -> anyhow::Result<(i32, String, String)> {
            use std::io::Read;
            let label = format!("git {}", args.join(" "));
            let mut cmd = Command::new("git");
            cmd.args(args);
            cmd.stdin(std::process::Stdio::null());
            cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
            let mut child = cmd.spawn().map_err(|e| anyhow::anyhow!("{} spawn failed: {}", label, e))?;
            let mut stdout = child.stdout.take().ok_or_else(|| anyhow::anyhow!("{} stdout unavailable", label))?;
            let mut stderr = child.stderr.take().ok_or_else(|| anyhow::anyhow!("{} stderr unavailable", label))?;
            let out_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stdout.read_to_end(&mut b); b });
            let err_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stderr.read_to_end(&mut b); b });
            let started = std::time::Instant::now();
            let timeout = command_timeout();
            loop {
                match child.try_wait() {
                    Ok(Some(status)) => {
                        let out = out_reader.join().unwrap_or_default();
                        let err = err_reader.join().unwrap_or_default();
                        // A signal-terminated child has no exit code — `-1` keeps it
                        // out of both the 0 and the 1 arm, so it can only be read as
                        // unmeasurable.
                        return Ok((
                            status.code().unwrap_or(-1),
                            String::from_utf8_lossy(&out).trim_end().to_string(),
                            String::from_utf8_lossy(&err).trim_end().to_string(),
                        ));
                    }
                    Ok(None) => {
                        if started.elapsed() > timeout {
                            let _ = child.kill();
                            let _ = child.wait();
                            let _ = out_reader.join();
                            let _ = err_reader.join();
                            anyhow::bail!("{} timed out after {}s", label, timeout.as_secs());
                        }
                        std::thread::sleep(std::time::Duration::from_millis(50));
                    }
                    Err(e) => anyhow::bail!("{} wait failed: {}", label, e),
                }
            }
        }

        fn is_simulated(&self) -> bool {
            false
        }
    }

    /// The live filesystem.
    pub struct FsWorkspace;

    impl Workspace for FsWorkspace {
        fn root(&self) -> anyhow::Result<PathBuf> {
            resolve_root()
        }
        fn state_path(&self, rel: &str) -> anyhow::Result<PathBuf> {
            Ok(resolve_root()?.join(rel))
        }

        fn is_simulated(&self) -> bool {
            false
        }
    }

    /// The real wall clock.
    pub struct SystemClock;

    impl Clock for SystemClock {
        fn now_rfc3339(&self) -> String {
            chrono::Utc::now().to_rfc3339()
        }
    }

    /// The repository root, resolved at most once per process (AC3).
    ///
    /// Lifetime is PER-PROCESS and the value is never invalidated, because every
    /// re-pointing this pipeline can perform happens BETWEEN CLI invocations:
    /// `align-root` is one invocation and the lease release is another. Within an
    /// invocation `align-root` changes the BRANCH (`git checkout -B`), never the
    /// checkout DIRECTORY, so the cached path stays correct even mid-action.
    ///
    /// `Err` is NEVER cached — a `OnceLock<PathBuf>` structurally cannot hold one,
    /// so a git-absent or outside-a-repo run keeps failing identically on every
    /// call instead of freezing a transient failure. Do not "improve" this into a
    /// `OnceCell<Result<…>>`.
    static ROOT_CACHE: OnceLock<PathBuf> = OnceLock::new();

    pub(crate) fn resolve_root() -> anyhow::Result<PathBuf> {
        if let Some(root) = ROOT_CACHE.get() {
            return Ok(root.clone());
        }
        // Byte-identical to the pre-seam `project_root()`: `.output()`, not
        // `run_with_timeout`, so an unreadable root keeps returning the empty path
        // it returned before rather than becoming a new typed error (no behaviour
        // change, R-3b).
        let out = Command::new("git").args(["rev-parse", "--show-toplevel"]).output()?;
        let root = PathBuf::from(String::from_utf8_lossy(&out.stdout).trim().to_string());
        let _ = ROOT_CACHE.set(root.clone());
        Ok(root)
    }
}

/// The cached root, exposed to the mock adapter module (which does not simulate a
/// root: mock mode resolved a REAL root before the seam and still does).
pub(crate) use adapters::resolve_root as workspace_root;

// ── Mock adapters ────────────────────────────────────────────────────────────
//
// AC4's grep target. Every world-selecting predicate lives HERE — this module
// plus the three named survivors (`guard_worktree_simulation`, `is_hex_sha`,
// `main`'s mock-verb gate), which the spec's forbidden-changes list protects.
// The 42 `mock_*` store helpers stay at file scope: none of them decides WHICH
// world we are in, so none of them is a branch.

mod mock_adapters {
    use super::*;

    /// The offline-simulator predicate. The ONLY definition.
    pub fn mock_mode() -> bool {
        std::env::var("FREDO_MOCK_GH").map(|v| v == "1").unwrap_or(false)
    }

    /// The offline `gh` simulator (store-backed).
    pub struct MockGithubApi;

    impl GithubApi for MockGithubApi {
        fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
            mock_gh(args)
        }

        fn raw_unshadowed(&self, args: &[&str]) -> anyhow::Result<String> {
            // The simulator has no credential to shadow; the method exists so the
            // offline harness exercises the same call path the live adapter does.
            mock_gh(args)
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
    pub struct MockGit;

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
    pub struct MockWorkspace;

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
    pub fn select() -> Ports {
        if mock_mode() {
            Ports {
                gh: &MockGithubApi,
                git: &MockGit,
                ws: &MockWorkspace,
                clock: &adapters::SystemClock,
            }
        } else {
            Ports {
                gh: &adapters::GhCliApi,
                git: &adapters::GitCli,
                ws: &adapters::FsWorkspace,
                clock: &adapters::SystemClock,
            }
        }
    }

    /// The simulated serving-currency verdict, as a PREDICATE the caller interprets:
    /// the simulated "root" is on `spec/<issue>` once the mock refs exist with
    /// commits, mirroring a root checkout at the spec tip. Returned as data so the
    /// caller's fail-open reporting (`report_unknown`) stays in one place and the
    /// mock module needs no access to the trailing closure.
    pub enum SpecRefState {
        /// `spec/<issue>` exists in the simulated world.
        Present,
        /// `spec/<issue>` is absent — the caller's merged-PR fallback applies.
        Absent,
    }

    pub fn spec_ref_state(issue: u32) -> SpecRefState {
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
    pub fn serving_record(issue: u32) -> Option<(String, String, String)> {
        let branch = format!("spec/{}", issue);
        if !mock_ref_exists(&branch) && !mock_local_ref_exists(&branch) {
            return None;
        }
        Some(("repo root".to_string(), branch, "mock-sha".to_string()))
    }
}

// ── Worktree identity (#3197) ────────────────────────────────────────────────
//
// A worktree action must reason about ONE tree, and must be able to prove which
// tree it is. #3197: `create-worktree` printed "WORKTREE CREATED" while nothing
// was on disk (no `.git` marker, no registration, `git rev-parse --show-toplevel`
// from inside it returned the MAIN checkout), so the developer's commits landed in
// the shared root checkout — and `remove-worktree` then refused because it had
// evaluated the MAIN checkout's dirt (another agent's in-flight edits). The root
// cause class is the same for both: the machine trusted an exit code and never
// asked git WHICH tree the path belongs to. `git -C <path>` on a plain directory
// answers for the ENCLOSING repo, so an unverified path silently aliases the
// shared checkout. Never trust exit status alone; resolve the root and compare.

/// Normalize a path for identity comparison: absolute, `/`-separated, no
/// `\\?\` verbatim prefix, no trailing slash, case-folded on Windows.
fn norm_path(p: &str) -> String {
    let abs = std::fs::canonicalize(p)
        .map(|c| c.to_string_lossy().to_string())
        .unwrap_or_else(|_| p.to_string());
    let s = abs.replace('\\', "/");
    let s = s.strip_prefix("//?/").map(|x| x.to_string()).unwrap_or(s);
    let s = s.trim_end_matches('/').trim().to_string();
    if cfg!(windows) { s.to_lowercase() } else { s }
}

/// The checkout root git resolves FROM `path` (`git -C <path> rev-parse
/// --show-toplevel`). For a plain directory inside a repo this is the ENCLOSING
/// checkout — which is exactly why it must never be used as "the worktree's state"
/// without an identity comparison.
fn git_toplevel(path: &str) -> Option<String> {
    run_cmd("git", &["-C", path, "rev-parse", "--show-toplevel"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// True only when `path` is a worktree ROOT: it exists, carries a `.git` marker
/// (file for a linked worktree, dir for a full checkout), and git resolves its
/// toplevel to that same path. A plain directory under the repo fails the identity
/// comparison (it resolves to the enclosing checkout) — the #3197 false positive.
fn is_worktree_root(path: &str) -> bool {
    let p = std::path::Path::new(path);
    if !p.is_dir() || !p.join(".git").exists() {
        return false;
    }
    match git_toplevel(path) {
        Some(t) => norm_path(&t) == norm_path(path),
        None => false,
    }
}

/// True when `path` lives under the pipeline's own `.worktrees/` root — the only
/// directory whose leftover debris the machine may sweep without a ceremony.
fn under_worktree_root(path: &str) -> bool {
    let root = match project_root() {
        Ok(r) => r.join(".worktrees"),
        Err(_) => return false,
    };
    let base = norm_path(&root.to_string_lossy());
    let target = norm_path(path);
    target == base || target.starts_with(&format!("{}/", base))
}

/// Resolve `--worktree-path` (or the default) against the REPO ROOT when relative.
/// A cwd-relative path is how a worktree can be created somewhere the developer
/// will never `cd` into; anchoring the argument makes create/verify/remove agree
/// no matter which directory the action was invoked from (#3197).
fn resolve_worktree_path(given: &str) -> anyhow::Result<String> {
    let p = std::path::Path::new(given);
    if p.is_absolute() {
        return Ok(given.to_string());
    }
    let root = project_root()?;
    Ok(root.join(p).to_string_lossy().to_string())
}

/// Post-condition gate for `create-worktree`: git exiting 0 is NOT evidence that a
/// usable worktree exists. Verify the directory, its `.git` marker, and that git
/// resolves the checkout root of that path to that path. Returns the failure
/// reason so the caller can surface git's own words and refuse to record success.
fn verify_worktree(path: &str) -> Result<(), String> {
    let p = std::path::Path::new(path);
    if !p.is_dir() {
        return Err(format!("no directory exists at {} — git reported success but created nothing", path));
    }
    if !p.join(".git").exists() {
        return Err(format!("{} carries no .git marker, so it is not a linked worktree of this repo", path));
    }
    match git_toplevel(path) {
        Some(t) if norm_path(&t) == norm_path(path) => Ok(()),
        Some(t) => Err(format!(
            "git resolves the checkout root for {} to {} — that is the ENCLOSING checkout, not the worktree",
            path, t
        )),
        None => Err(format!("git cannot resolve a checkout root from {} — it is not a usable worktree", path)),
    }
}

/// Surface a worktree post-condition failure the way an agent can act on it:
/// a non-zero exit (the caller bails) carrying a `BLOCKED:` line plus git's own
/// words, and a `failed` metric event so the record never claims a success that
/// did not happen (#3197: the event said success while nothing was on disk).
fn report_worktree_failure(issue: u32, a: &ActionArgs, action: &str, path: &str, reason: &str) -> anyhow::Result<()> {
    let phase = current_phase(issue).map(|p| p.as_str()).unwrap_or("unknown");
    let msg = format!("BLOCKED: {} at {} — {}", action, path, reason);
    eprintln!("{}", msg);
    append_event_attrs(issue, action, &a.actor, phase, "failed", &msg, &[("worktree_path", path)])?;
    Ok(())
}

/// #3197: a worktree action must never be satisfied by the OFFLINE SIMULATOR. In a
/// real developer session a stray `FREDO_MOCK_GH=1` would let `mock_git` "succeed"
/// while nothing usable exists on disk — the most likely mechanism behind a success
/// message with no worktree, and one the verification alone cannot catch because it
/// interrogates the same seam. Real developer sessions have no reason to run the
/// offline mock; the validation harness opts in explicitly.
fn guard_worktree_simulation(action: &str) -> anyhow::Result<()> {
    let opted_in = std::env::var("FREDO_MOCK_WORKTREE").map(|v| v == "1").unwrap_or(false);
    // NAMED SURVIVOR (AC4): this reads the simulated-world predicate to REFUSE, not
    // to route. The forbidden-changes list protects the #3197 refusal, so it stays a
    // predicate read rather than becoming an adapter selection.
    if mock_adapters::mock_mode() && !opted_in {
        anyhow::bail!(
            "{} refuses to run with FREDO_MOCK_GH=1 set — that is the OFFLINE VALIDATION mode and its git \
             is simulated, so it cannot create or inspect a real worktree (the #3197 hazard: a mocked \
             `git worktree add` reports success with nothing on disk). Unset FREDO_MOCK_GH and re-run",
            action
        );
    }
    Ok(())
}

/// Robust worktree removal. Plain `git worktree remove` refuses a worktree that
/// still carries gitignored build artifacts (`node_modules`/`dist` created by
/// pnpm install/build) with "Directory not empty" on Windows, and pnpm leaves
/// junction/symlink remnants in `node_modules` that `git clean -fdX` cannot
/// remove — so a single pre-clean + remove leaks a deregistered physical dir on
/// every pnpm-building developer worktree (G-018, #2808: all 4 devs). This retries
/// the pre-clean + remove, then sweeps the gitignored leftover debris directly and
/// retries. Tracked work is already committed+pushed, so sweeping a deregistered
/// worktree's physical dir is safe. Returns Ok when the worktree is gone.
///
/// #3197: the dirty check runs against THAT worktree (`git -C <path>`), and only
/// after `is_worktree_root` proved the path IS its own checkout root. For any other
/// path there is no per-worktree state to judge — a plain directory inside the repo
/// would otherwise report the MAIN checkout's dirt and block an unrelated teardown.
fn remove_worktree_robust(path: &str) -> anyhow::Result<()> {
    if !std::path::Path::new(path).exists() {
        // Already gone: drop a stale registration, never touch a physical dir.
        let _ = run_cmd("git", &["worktree", "prune"]);
        return Ok(());
    }
    if !is_worktree_root(path) {
        // Not a worktree root: there is no tracked work here to protect. Sweep only
        // inside the pipeline's own `.worktrees/` root (create-worktree debris from
        // a crashed run); refuse anywhere else so a mistyped path cannot delete an
        // unrelated directory.
        if !under_worktree_root(path) {
            anyhow::bail!(
                "refusing to remove {}: it is not a worktree root (no .git marker — it belongs to the enclosing checkout, whose state is NOT this path's state)",
                path
            );
        }
        std::fs::remove_dir_all(path)?;
        let _ = run_cmd("git", &["worktree", "prune"]);
        return Ok(());
    }
    // H3: never remove a worktree that still carries uncommitted changes. This is
    // THIS tree's status (the identity above guarantees it), never the shared root
    // checkout's.
    let status = run_cmd("git", &["-C", path, "status", "--porcelain"])?;
    if !status.trim().is_empty() {
        anyhow::bail!("refusing to remove worktree with uncommitted changes: {}", path);
    }
    // Pre-clean ignored files INSIDE this worktree (never from the main checkout).
    let _ = run_cmd("git", &["-C", path, "clean", "-fdX"]);
    match run_cmd("git", &["worktree", "remove", path]) {
        Ok(_) => Ok(()),
        Err(_) => {
            // The pre-clean did not clear the debris (pnpm junction remnants).
            // Sweep the gitignored build-artifact dirs directly, then retry once.
            for artifact in ["node_modules", "dist", "target"] {
                let _ = std::fs::remove_dir_all(std::path::Path::new(path).join(artifact));
            }
            match run_cmd("git", &["worktree", "remove", path]) {
                Ok(_) => Ok(()),
                Err(_) => {
                    // The worktree is deregistered but a physical dir remains (git
                    // could not reap it). SWEEP the whole leftover dir — it is
                    // gitignored scratch, and tracked work was already refused above
                    // by the dirty guard.
                    if std::path::Path::new(path).exists() {
                        std::fs::remove_dir_all(path)?;
                    }
                    if std::path::Path::new(path).exists() {
                        anyhow::bail!("worktree dir not fully swept: {}", path);
                    }
                    let _ = run_cmd("git", &["worktree", "prune"]);
                    Ok(())
                }
            }
        }
    }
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

fn mock_root() -> PathBuf {
    std::env::var("FREDO_MOCK_STORE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| project_root().map(|r| r.join(".opencode").join("tmp").join("mock-repo")).unwrap_or_else(|_| PathBuf::from("mock-repo")))
}

fn mock_repo_name() -> String {
    std::env::var("FREDO_MOCK_REPO").unwrap_or_else(|_| "fredo/mock".into())
}

fn mock_file(parts: &[&str]) -> PathBuf {
    let mut p = mock_root();
    for part in parts {
        p = p.join(part);
    }
    p
}

fn mock_ensure_dir(dir: &Path) {
    let _ = std::fs::create_dir_all(dir);
}

// ── Mock worktree registry (#3197) ───────────────────────────────────────────
// A real linked worktree is REGISTERED with the main checkout (`git worktree
// list`). The mock keeps the same bookkeeping in a `worktrees` file (one absolute
// path per line) so the harness can pin identity behaviour — reuse, removal and
// registration — instead of an empty dir that merely looks like a worktree.

fn mock_worktree_list() -> Vec<String> {
    std::fs::read_to_string(mock_file(&["worktrees"]))
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}

fn mock_worktree_write(entries: &[String]) -> anyhow::Result<()> {
    let path = mock_file(&["worktrees"]);
    if entries.is_empty() {
        let _ = std::fs::remove_file(&path);
        return Ok(());
    }
    mock_write(&path, &format!("{}\n", entries.join("\n")))
}

fn mock_worktree_register(dir: &Path) -> anyhow::Result<()> {
    let key = norm_path(&dir.to_string_lossy());
    let mut entries = mock_worktree_list();
    if !entries.iter().any(|e| norm_path(e) == key) {
        entries.push(dir.to_string_lossy().to_string());
        mock_worktree_write(&entries)?;
    }
    Ok(())
}

fn mock_worktree_deregister(dir: &Path) -> anyhow::Result<()> {
    let key = norm_path(&dir.to_string_lossy());
    let entries: Vec<String> = mock_worktree_list().into_iter().filter(|e| norm_path(e) != key).collect();
    mock_worktree_write(&entries)
}

/// `git worktree prune` — drop registrations whose directory is gone.
fn mock_worktree_prune() -> anyhow::Result<()> {
    let entries: Vec<String> = mock_worktree_list()
        .into_iter()
        .filter(|e| std::path::Path::new(e).is_dir())
        .collect();
    mock_worktree_write(&entries)
}

/// A registered mock worktree, or a dir that carries its own `.git` marker, is
/// its own checkout root. (The marker case keeps the "reuse an existing worktree"
/// path exercisable without a real gitdir to link to.)
fn mock_is_worktree_root(dir: &Path) -> bool {
    let key = norm_path(&dir.to_string_lossy());
    mock_worktree_list().iter().any(|e| norm_path(e) == key) || dir.join(".git").exists()
}

fn mock_read(path: &Path) -> Option<String> {
    std::fs::read_to_string(path).ok()
}

fn mock_write(path: &Path, content: &str) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        mock_ensure_dir(parent);
    }
    std::fs::write(path, content)?;
    Ok(())
}

fn mock_next_counter(kind: &str) -> u32 {
    let path = mock_file(&["counters.json"]);
    let mut counters: serde_json::Value = mock_read(&path)
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    let next = counters.get(kind).and_then(|v| v.as_u64()).unwrap_or(0) + 1;
    counters[kind] = serde_json::json!(next);
    let _ = mock_write(&path, &serde_json::to_string(&counters).unwrap_or_default());
    next as u32
}

fn mock_issue_path(n: u32) -> PathBuf {
    mock_file(&["issues", &format!("{}.json", n)])
}

fn mock_issue_exists(n: u32) -> bool {
    mock_issue_path(n).exists()
}

fn mock_read_issue(n: u32) -> serde_json::Value {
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
    v
}

fn mock_write_issue(n: u32, issue: &serde_json::Value) -> anyhow::Result<()> {
    mock_write(&mock_issue_path(n), &serde_json::to_string(issue)?)
}

fn mock_pr_path(n: u32) -> PathBuf {
    mock_file(&["prs", &format!("{}.json", n)])
}

fn mock_read_pr(n: u32) -> serde_json::Value {
    mock_read(&mock_pr_path(n))
        .and_then(|c| serde_json::from_str(&c).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

fn mock_write_pr(n: u32, pr: &serde_json::Value) -> anyhow::Result<()> {
    mock_write(&mock_pr_path(n), &serde_json::to_string(pr)?)
}

fn mock_ref_exists(branch: &str) -> bool {
    mock_file(&["refs", branch]).exists()
}

fn mock_ref_write(branch: &str) -> anyhow::Result<()> {
    mock_write(&mock_file(&["refs", branch]), "")
}

fn mock_ref_delete(branch: &str) -> anyhow::Result<()> {
    let _ = std::fs::remove_file(mock_file(&["refs", branch]));
    Ok(())
}

/// Local-branch refs (`refs/heads/*`) are stored separately from remote refs
/// (`refs/*`) so the mock can represent a local branch whose upstream is GONE —
/// the state `prune` must clean. `git branch`/`checkout -b` write here; `git push`
/// writes the remote store; `git push origin --delete` removes the remote only.
fn mock_local_ref_path(branch: &str) -> PathBuf {
    mock_file(&["local-refs", branch])
}

fn mock_local_ref_exists(branch: &str) -> bool {
    mock_local_ref_path(branch).exists()
}

fn mock_local_ref_write(branch: &str) -> anyhow::Result<()> {
    mock_write(&mock_local_ref_path(branch), "")
}

fn mock_local_ref_delete(branch: &str) -> anyhow::Result<()> {
    let _ = std::fs::remove_file(mock_local_ref_path(branch));
    Ok(())
}

/// Resolve a ref for the mock. A remote-tracking ref (`origin/...` or
/// `refs/remotes/...`) resolves to `remote-tracking-sha` when that marker is
/// present — the refresh model behind the stale-base harness leg: `git fetch`
/// copies `remote-tip-sha` into it, so a pre-fetch resolve sees the stale value
/// and a post-fetch resolve sees the fresh one. Every other ref is `mock-sha`.
fn mock_tracking_sha(raw: &str) -> String {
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
fn mock_list_refs(dir: &Path) -> Vec<String> {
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

fn mock_commits_ahead(branch: &str) -> u64 {
    mock_read(&mock_file(&["commits", branch]))
        .and_then(|c| c.trim().parse::<u64>().ok())
        .unwrap_or(0)
}

fn mock_set_commits_ahead(branch: &str, count: u64) -> anyhow::Result<()> {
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
fn mock_normalize_branch(rev: &str) -> String {
    rev.strip_prefix("refs/remotes/")
        .or_else(|| rev.strip_prefix("refs/heads/"))
        .or_else(|| rev.strip_prefix("origin/"))
        .unwrap_or(rev)
        .to_string()
}

/// Split a `<rev>:<path>` spec. A Windows drive letter (`C:/…`) is not a rev, but
/// nothing here is ever handed one — rev specs are repo-relative paths only.
fn mock_split_rev_path(spec: &str) -> (String, String) {
    match spec.split_once(':') {
        Some((rev, path)) => (mock_normalize_branch(rev), path.to_string()),
        None => (String::new(), spec.to_string()),
    }
}

/// The synthetic tree `branch` carries (from `branch-paths/<branch>`); empty when
/// the harness never declared one — i.e. that branch carries nothing.
fn mock_branch_paths(branch: &str) -> Vec<String> {
    mock_read(&mock_file(&["branch-paths", branch]))
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}

fn mock_branch_carries(branch: &str, path: &str) -> bool {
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
fn mock_branch_blob(branch: &str, path: &str) -> Option<String> {
    if !mock_branch_carries(branch, path) {
        return None;
    }
    Some(mock_synth_tip_sha(&format!("{}:{}", branch, path)))
}

/// A deterministic 40-hex id derived from `seed` (FNV-1a, repeated to length).
fn mock_synth_tip_sha(seed: &str) -> String {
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

fn mock_contents_path(branch: &str, path: &str) -> PathBuf {
    mock_file(&["contents", branch, path])
}

/// Emulate the `gh` CLI surface the state machine uses, against the mock store.
/// Returns exactly what `gh` would print (URLs, JSON) so the machine's parsers
/// (`rsplit('/')` on created-issue URLs, `--jq`-style field reads, array length
/// counts) work unchanged.
fn mock_gh(args: &[&str]) -> anyhow::Result<String> {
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
fn mock_gh_image(args: &[&str]) -> anyhow::Result<String> {
    let file = args.get(1).copied().unwrap_or("image.png");
    let name = std::path::Path::new(file).file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image.png".to_string());
    let n = mock_next_counter("asset");
    Ok(format!("![{}](https://github.com/user-attachments/assets/mock-{})", name, n))
}

fn mock_gh_issue(args: &[&str]) -> anyhow::Result<String> {
    let op = args.get(1).copied().unwrap_or("");
    match op {
        "create" => {
            let mut title = String::new();
            let mut body = String::new();
            let mut label = String::new();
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
                    "--label" => { label = args.get(i + 1).copied().unwrap_or("").to_string(); i += 2; }
                    _ => { i += 1; }
                }
            }
            let n = mock_next_counter("issue");
            let issue = serde_json::json!({
                "number": n,
                "title": title,
                "body": body,
                "state": "OPEN",
                "labels": if label.is_empty() { serde_json::json!([]) } else { serde_json::json!([{"name": label}]) },
                "comments": [],
            });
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
            if with_comments {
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
                    "--body-file" => {
                        if let Some(f) = args.get(i + 1) {
                            issue["body"] = serde_json::json!(mock_read(&PathBuf::from(f)).unwrap_or_default());
                        }
                        i += 2;
                    }
                    _ => { i += 1; }
                }
            }
            issue["labels"] = serde_json::json!(labels);
            mock_write_issue(n, &issue)?;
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
                        let full = serde_json::json!({
                            "number": n,
                            "title": issue.get("title").cloned().unwrap_or_else(|| serde_json::json!("")),
                            "labels": issue.get("labels").cloned().unwrap_or_else(|| serde_json::json!([])),
                            "body": issue.get("body").cloned().unwrap_or_else(|| serde_json::json!("")),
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

fn mock_gh_pr(args: &[&str]) -> anyhow::Result<String> {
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
            // The machine FORCE-merges the SPEC MAINT PR with `--admin` (the repo has
            // auto-merge disabled, so `--auto` is not used). A privileged merge applies
            // immediately; the markers drive the failure branches deterministically:
            // `maint-merge-closed` → CLOSED (verification errors) and `maint-merge-pending`
            // → OPEN (the poll times out). Plain `--squash` merges (spec PRs) always merge.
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

fn mock_gh_api(args: &[&str]) -> anyhow::Result<String> {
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
            let issue = if mock_issue_exists(n) { mock_read_issue(n) } else {
                serde_json::json!({ "number": n, "title": "", "body": "", "state": "OPEN", "labels": [], "comments": [], "locked": false, "active_lock_reason": serde_json::Value::Null })
            };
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
fn mock_gh_graphql(rest: &[&str]) -> anyhow::Result<String> {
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

    // Return the JSON shape each project-status query parses.
    if query.contains("updateProjectV2ItemFieldValue") {
        return Ok(serde_json::json!({
            "data": { "updateProjectV2ItemFieldValue": { "projectV2Item": { "id": "PVTI_mock_item" } } }
        }).to_string());
    }
    if query.contains("addProjectV2ItemById") {
        return Ok(serde_json::json!({
            "data": { "addProjectV2ItemById": { "item": { "id": "PVTI_mock_item" } } }
        }).to_string());
    }
    if query.contains("items(first:100)") {
        return Ok(serde_json::json!({
            "data": { "node": { "items": { "nodes": [] } } }
        }).to_string());
    }
    anyhow::bail!("mock gh api graphql: unrecognized query")
}

/// Minimal `--jq` support for the handful of selectors the machine/harness use.
fn mock_jq(v: &serde_json::Value, query: &str) -> String {
    match query {
        ".body" => v.get("body").and_then(|b| b.as_str()).unwrap_or("").to_string(),
        ".state" => v.get("state").and_then(|s| s.as_str()).unwrap_or("").to_string(),
        ".nameWithOwner" => mock_repo_name(),
        ".comments[].body" => v.get("comments").and_then(|c| c.as_array()).map(|a| a.iter().filter_map(|c| c["body"].as_str()).collect::<Vec<_>>().join("\n")).unwrap_or_default(),
        ".labels[].name" => v.get("labels").and_then(|l| l.as_array()).map(|a| a.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join("\n")).unwrap_or_default(),
        _ => v.to_string(),
    }
}

/// Emulate the `git` commands the state machine uses, against the mock store.
fn mock_git(args: &[&str]) -> anyhow::Result<String> {
    // `git -C <dir> <sub> ...` — the worktree actions resolve a tree's identity
    // through `-C`, so the mock must honour that context: a plain directory must
    // resolve to the ENCLOSING checkout, exactly like real git (that identity is
    // what #3197's honesty gate compares against).
    if args.first() == Some(&"-C") {
        let dir = args.get(1).copied().unwrap_or("");
        let start = args.len().min(2);
        return mock_git_in(dir, &args[start..]);
    }
    mock_git_in("", args)
}

/// The mock's status-shaped git surface — for the callers that read git's exit
/// status as a VERDICT rather than as success/failure: `git diff --quiet` over the
/// product subtree (0 = UNCHANGED, 1 = CHANGED, anything else = could not measure)
/// and `git check-ignore` over a suite's paths (0 = some are ignored, 1 = none is,
/// anything else = the question could not be answered — #3237).
///
/// `mock_git` answers in `Result`, which cannot express "the command ran fine and the
/// answer is NO" — folding "they differ" into an error is exactly the G-523 collapse
/// the production predicate exists to avoid. This returns `(code, stdout, stderr)`
/// so the offline harness exercises the SAME three-arm mapping the live path uses.
///
/// The `--quiet` verdict is modelled EXPLICITLY and the default is FAIL-CLOSED:
///
/// - `product-subtree-same` → 0 (UNCHANGED) — the docs/pipeline-only delta the
///   tolerance exists for (#3243).
/// - `diff-fail`            → 2 (the measurement did not complete).
/// - anything else          → 1 (CHANGED).
///
/// That default is what keeps the existing pins honest: the superseded-head leg
/// stamps `pr-head-sha` with a different oid and NO `product-subtree-same` marker,
/// so the close guard still refuses it. A tolerance that admitted everything would
/// turn that pin green and prove nothing (G-520). Every other command routes through
/// `mock_git` and reports its own outcome honestly.
fn mock_git_status(args: &[&str]) -> anyhow::Result<(i32, String, String)> {
    // A leading `-C <dir>` is resolved by the mock ADAPTER (the simulated world has no
    // checkout directories), so the MODELLED arms below must look at the effective
    // (dir-stripped) argv — otherwise `git -C <root> <sub>` never reaches them and the
    // answer would depend on whether the caller prefixed a directory. The full argv is
    // still what `mock_git` receives, so every other command keeps its routing.
    let eff: &[&str] = if args.first() == Some(&"-C") { &args[args.len().min(2)..] } else { args };
    let sub = eff.first().copied().unwrap_or("");
    if sub == "diff" && eff.iter().any(|a| *a == "--quiet") {
        if mock_file(&["diff-fail"]).exists() {
            // 2 = the probe itself failed (a bad revision / a ref that will not
            // resolve) — the third state the predicate must not collapse.
            return Ok((2, String::new(), "fatal: bad object (mock)".to_string()));
        }
        if mock_file(&["product-subtree-same"]).exists() {
            return Ok((0, String::new(), String::new()));
        }
        return Ok((1, String::new(), String::new()));
    }
    // `git check-ignore -- <paths>` (#3237): `tests-commit` asks the repository which
    // suite paths its ignore rules exclude. The simulated world answers from a store
    // file (`check-ignore`, one repo-relative path per line = the EXCLUDED set), and
    // models all THREE arms so the offline harness can drive both directions plus the
    // measurement failure:
    //   0 (stdout names the ignored subset) — at least one path is excluded;
    //   1 (empty stdout)                   — a MEASURED ZERO, nothing is excluded;
    //   2 (stderr)                         — the question could not be answered
    //                                        (`check-ignore-fail`), which must never
    //                                        read as "nothing is ignored".
    if sub == "check-ignore" {
        if mock_file(&["check-ignore-fail"]).exists() {
            return Ok((2, String::new(), "fatal: not a git repository (mock)".to_string()));
        }
        let requested = eff.iter().skip_while(|a| **a != "--").skip(1).copied().collect::<Vec<_>>();
        let excluded = mock_read(&mock_file(&["check-ignore"]))
            .map(|raw| {
                raw.lines()
                    .map(|l| l.trim().replace('\\', "/"))
                    .filter(|l| !l.is_empty())
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        let hits: Vec<String> = requested
            .iter()
            .map(|p| p.trim().replace('\\', "/"))
            .filter(|p| excluded.iter().any(|e| e == p))
            .collect();
        if hits.is_empty() {
            return Ok((1, String::new(), String::new()));
        }
        return Ok((0, hits.join("\n"), String::new()));
    }
    // Every other command: its own result, mapped. A modelled failure carries the
    // failure code so the caller's third arm sees it (never a false verdict).
    match mock_git(args) {
        Ok(out) => Ok((0, out, String::new())),
        Err(e) => Ok((-1, String::new(), e.to_string())),
    }
}

fn mock_git_in(cwd: &str, args: &[&str]) -> anyhow::Result<String> {
    let sub = args.first().copied().unwrap_or("");
    match sub {
        "fetch" => {
            // git fetch origin / git fetch origin spec/N — refresh the
            // remote-tracking ref model and record the attempt. `remote-tip-sha`
            // holds the freshly-pushed tip; a fetch copies it into
            // `remote-tracking-sha`, so the machine can prove its resolve happened
            // AFTER the fetch (the stale-base harness leg).
            //
            // MEASUREMENT-FAILURE MODEL (#3241). A transient fetch failure is the
            // exact live trigger of the failure-vs-zero defect, so the harness must
            // be able to produce one:
            //   `fetch-fail-main`  → `git fetch origin main` fails with a TRANSPORT
            //                        error (non-empty stderr), modelling a network blip.
            //   `fetch-fail-spec`  → `git fetch origin spec/<N>` fails likewise.
            //   `fetch-fail-bare`  → `git fetch origin` (the broad refresh) fails.
            // The stderr is non-empty on purpose: a real transport failure always
            // prints something, and the machine's absence-vs-failure split keys on
            // that (a genuine "no matching ref" is silent).
            let target = args.iter().skip(2).find(|a| !a.starts_with('-')).copied().unwrap_or("origin");
            let failed = match target {
                "main" => mock_file(&["fetch-fail-main"]).exists(),
                "origin" => mock_file(&["fetch-fail-bare"]).exists(),
                other => mock_file(&["fetch-fail-spec"]).exists() && other.starts_with("spec/"),
            };
            if failed {
                anyhow::bail!(
                    "git fetch origin {} failed: fatal: unable to access 'https://github.com/fredo/mock.git/': Could not resolve host: github.com",
                    target
                );
            }
            mock_write(&mock_file(&["last-fetch"]), target)?;
            if let Some(fresh) = mock_read(&mock_file(&["remote-tip-sha"])) {
                let fresh = fresh.trim().to_string();
                if !fresh.is_empty() {
                    mock_write(&mock_file(&["remote-tracking-sha"]), &fresh)?;
                }
            }
            Ok(String::new())
        }
        "rev-list" => {
            // git rev-list --count origin/main..FETCH_HEAD
            if args.iter().any(|a| *a == "--count") {
                // MEASUREMENT-FAILURE MODEL (#3241): `rev-list-fail` makes the count
                // itself fail (a corrupt object store / a ref that will not resolve),
                // and `rev-list-garbage` makes it succeed with an unparseable value —
                // the two ways step 3 of `spec_branch_ahead` can be unmeasurable.
                if mock_file(&["rev-list-fail"]).exists() {
                    anyhow::bail!("git rev-list --count failed: fatal: bad object origin/main");
                }
                if mock_file(&["rev-list-garbage"]).exists() {
                    return Ok("not-a-number".to_string());
                }
                let branch = mock_read(&mock_file(&["last-fetch"])).unwrap_or_default();
                let branch = branch.trim().trim_start_matches("origin/");
                return Ok(mock_commits_ahead(branch).to_string());
            }
            Ok(String::new())
        }
        "status" => {
            // git [-C <dir>] status --porcelain. When `-C` names a tree, the store
            // marker `worktree-dirty` (its content = the path, or `*` for any) makes
            // THAT tree report uncommitted changes — so the harness can prove the
            // removal guard judges the right tree (#3197). Without `-C` the marker
            // is irrelevant: a plain dir must never inherit a worktree's dirt.
            if !cwd.is_empty() {
                if let Some(marker) = mock_read(&mock_file(&["worktree-dirty"])) {
                    let m = marker.trim();
                    if m == "*" || norm_path(m) == norm_path(cwd) {
                        return Ok(" M dirty.txt".to_string());
                    }
                }
            }
            // git status --porcelain -- <paths>. The mock reports the named paths as
            // modified when the `maint-dirty` marker exists, so `maint-pr` can be
            // exercised offline (the test that drives it writes the marker).
            // `align-dirty` models the serving root's uncommitted set for align-root
            // (content = one path per line).
            if cwd.is_empty() && mock_file(&["align-dirty"]).exists() {
                let raw = mock_read(&mock_file(&["align-dirty"])).unwrap_or_default();
                let out: Vec<String> = raw.lines()
                    .map(|l| l.trim())
                    .filter(|l| !l.is_empty())
                    .map(|l| format!(" M {}", l))
                    .collect();
                return Ok(out.join("\n"));
            }
            if mock_file(&["maint-dirty"]).exists() {
                let mut out = String::new();
                let mut after = false;
                let mut specs: Vec<&str> = Vec::new();
                for a in args.iter().skip(1) {
                    if *a == "--" {
                        after = true;
                        continue;
                    }
                    if after {
                        specs.push(a);
                        out.push_str(&format!(" M {}\n", a));
                    }
                }
                // An UNTRACKED path is reported by a pathspec-scoped status too, when
                // its path falls under one of the pathspecs — real git unions them, and
                // a mock that dropped them made a declared set look stale (declared, not
                // dirty) for exactly the foreign-artefact shape this guard exists for.
                if let Some(raw) = mock_read(&mock_file(&["dirty-untracked"])) {
                    for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                        if specs.iter().any(|s| *s == l || l.strip_prefix(*s).map(|r| r.starts_with('/')).unwrap_or(false)) {
                            out.push_str(&format!("?? {}\n", l));
                        }
                    }
                }
                // Only a PATHSPEC-scoped call produces output; a full status falls
                // through to the union of the #3192 dirty markers below.
                if !out.is_empty() {
                    return Ok(out.trim_end().to_string());
                }
            }
            // #3192: the FULL working-tree dirty set (a `git status --porcelain` with
            // no pathspec) is modelled by two markers — `dirty-content` (REAL content
            // changes) and `dirty-eol-only` (EOL-only artefacts with no content
            // change). `maint-base-equal` (#3145) models a dirty path whose content
            // equals the PR base (`origin/main`) but not HEAD. All report as modified
            // here; `git diff --numstat` / `--ignore-cr-at-eol` tell them apart below.
            // `dirty-untracked` (#3243) declares newly created paths — the canonical
            // foreign-spec artefact shape.
            {
                let mut out = String::new();
                for marker in ["dirty-content", "dirty-eol-only", "maint-base-equal", "maint-base-idx-head"] {
                    if let Some(raw) = mock_read(&mock_file(&[marker])) {
                        for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                            out.push_str(&format!(" M {}\n", l));
                        }
                    }
                }
                if let Some(raw) = mock_read(&mock_file(&["dirty-untracked"])) {
                    for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                        out.push_str(&format!("?? {}\n", l));
                    }
                }
                // `status-trim-first` reproduces the #3145 ROOT bug offline: the real
                // `run_with_timeout` `.trim()`ed the whole result, stripping the FIRST
                // status line's leading space (a valid ` M` status char), which shifted
                // the first path by one byte and made `porcelain_path` return a WRONG
                // path (`.gitattributes` → `gitattributes`). Emit the same corruption
                // here so the parser's robustness is pinned by a test.
                if mock_file(&["status-trim-first"]).exists() && !out.is_empty() {
                    out = out[1..].to_string();
                }
                if !out.is_empty() {
                    return Ok(out.trim_end().to_string());
                }
            }
            Ok(String::new())
        }
        "add" | "commit" => Ok(String::new()),
        "ls-remote" => {
            // MEASUREMENT-FAILURE MODEL (#3241): `ls-remote-fail` makes the READ
            // itself fail (a transport/auth error) — the fact that used to be
            // indistinguishable from "the ref is absent". The presence probe below
            // must report that as UNKNOWN, never as "gone".
            if mock_file(&["ls-remote-fail"]).exists() {
                anyhow::bail!(
                    "git ls-remote origin failed: fatal: unable to access 'https://github.com/fredo/mock.git/': Could not resolve host: github.com"
                );
            }
            // git ls-remote --exit-code origin refs/heads/<branch> — a legacy form
            // kept for any caller still using it: absent FAILS (that is the
            // conflating shape, and nothing in the machine may rely on it).
            if args.iter().any(|a| *a == "--exit-code") {
                let branch = args.last().map(|s| s.to_string()).unwrap_or_default();
                let branch = branch.strip_prefix("refs/heads/").map(|s| s.to_string()).unwrap_or(branch);
                let branch = branch.strip_prefix("origin/").map(|s| s.to_string()).unwrap_or(branch);
                if mock_ref_exists(&branch) {
                    return Ok(String::new());
                }
                anyhow::bail!("git ls-remote --exit-code: branch `{}` not found", branch);
            }
            // git ls-remote origin refs/heads/<branch> — the UNAMBIGUOUS presence
            // probe `remote_branch_state` uses: one line when present, EMPTY output
            // when absent, error only when the read itself failed. An explicit
            // `refs/heads/...` refspec is what distinguishes it from the `--heads`
            // listing below.
            if let Some(refspec) = args.iter().skip(1).find(|a| a.starts_with("refs/heads/")) {
                let branch = refspec.strip_prefix("refs/heads/").unwrap_or(refspec);
                if mock_ref_exists(branch) {
                    return Ok(format!("{}\t{}", "0".repeat(40), refspec));
                }
                return Ok(String::new());
            }
            // git ls-remote --heads origin — every remote head, one line each:
            // `<40-hex-sha>\trefs/heads/<branch>`.
            if args.iter().any(|a| *a == "--heads") {
                // `ls-remote-empty` models a read that EXITS 0 and returns NO heads at
                // all. That is the shape the landing-population scan must read as
                // UNMEASURABLE, never as "no other work exists" (G-524): without a
                // lever for it the fail-closed arm is unreachable offline and the pin
                // would prove only that an always-true branch is always true.
                if mock_file(&["ls-remote-empty"]).exists() {
                    return Ok(String::new());
                }
                let mut out = String::new();
                // The TRUNK is a fact of `origin`, not a pushed ref: a repository with
                // no heads is not a repository, so an empty listing must mean "the read
                // failed", never "nobody pushed yet". Modelling `main` here is what
                // makes that distinction real instead of assumed.
                out.push_str(&format!("{}\trefs/heads/main\n", mock_synth_tip_sha("main")));
                for name in mock_list_refs(&mock_file(&["refs"])) {
                    // PROVENANCE (#3243): `branch-paths/<branch>` declares a synthetic
                    // tree for that head (one repo-relative path per line) so the
                    // ownership guard can attribute a dirty path to ANOTHER live spec
                    // offline. The line carries a DETERMINISTIC sha derived from the
                    // branch — otherwise every head shares the one placeholder id and
                    // "the blob is that branch's committed copy" is indistinguishable
                    // from "every branch has the same blob" (an assertion that cannot
                    // fail, G-520). `main` and the closing spec's branch are given
                    // different shas the same way, so the byte-identity predicate is
                    // exercised in the direction it is meant to discriminate.
                    let sha = mock_synth_tip_sha(&name);
                    out.push_str(&format!("{}\trefs/heads/{}\n", sha, name));
                }
                return Ok(out.trim_end().to_string());
            }
            Ok(String::new())
        }
        "cat-file" => {
            // git cat-file -e <rev>:<path> — does `rev` carry the path? (the
            // ownership guard's PRESENCE signal). Exit 0 when the synthetic tree
            // declared for that branch lists it, else the exact "does not exist"
            // failure. Without a declaration the branch carries nothing — so a
            // harness that never declares a tree cannot accidentally attribute.
            let spec = args.iter().skip(1).find(|a| !a.starts_with('-')).copied().unwrap_or("");
            let (branch, path) = mock_split_rev_path(spec);
            if mock_branch_carries(&branch, &path) {
                return Ok(String::new());
            }
            anyhow::bail!("fatal: path '{}' does not exist in '{}'", path, spec);
        }
        "hash-object" => {
            // git hash-object -- <path> — the blob id of the WORKING TREE bytes. The
            // mock cannot hash real content, so it uses the file's byte length and a
            // short content digest: enough to tell two DIFFERENT files apart (which
            // is all the byte-identity predicate discriminates), and never the
            // branch-derived `rev_blob` form, so "worktree equals that branch's
            // committed copy" cannot be true by construction.
            let path = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied().unwrap_or("");
            let full = project_root()?.join(path);
            let Ok(bytes) = std::fs::read(&full) else {
                anyhow::bail!("fatal: could not open '{}' for reading", path);
            };
            let mut h: u64 = 0xcbf29ce484222325;
            for b in &bytes {
                h ^= *b as u64;
                h = h.wrapping_mul(0x100000001b3);
            }
            // Under mock mode a store-declared blob wins, so the harness can express
            // "these bytes are exactly that spec's committed copy" without shipping
            // the file into the repo root (two specs are live; the root is theirs).
            if let Some(raw) = mock_read(&mock_file(&["wt-blobs"])) {
                for line in raw.lines() {
                    let Some((p, blob)) = line.split_once('\t') else { continue };
                    if p.trim() == path {
                        return Ok(blob.trim().to_string());
                    }
                }
            }
            Ok(format!("w{:016x}{:x}", h, bytes.len()))
        }
        "rev-parse" => {
            // MEASUREMENT-FAILURE MODEL (#3201): `rev-parse-fail` makes the ref read
            // itself fail (a corrupt object store / an unreadable repo), so a caller
            // that must distinguish "the tip did not move" from "I could not read
            // the tip" can be driven into the third arm. Without it the mock always
            // resolves something and the UNMEASURED arm is unreachable offline.
            if mock_file(&["rev-parse-fail"]).exists() {
                anyhow::bail!("git rev-parse failed: fatal: bad revision (simulated unreadable repository)");
            }
            // git -C <path> rev-parse --show-toplevel — the worktree identity probe
            // (#3197). A `.git`-marked dir is its own root; any other existing dir
            // resolves to the ENCLOSING checkout (the repo root), and a missing dir
            // fails exactly like real git.
            if args.iter().any(|a| *a == "--show-toplevel") {
                if cwd.is_empty() {
                    return Ok(project_root()?.to_string_lossy().to_string());
                }
                let dir = PathBuf::from(cwd);
                if !dir.is_dir() {
                    anyhow::bail!("git -C {} rev-parse: cannot change to '{}'", cwd, cwd);
                }
                if mock_is_worktree_root(&dir) {
                    return Ok(dir.to_string_lossy().to_string());
                }
                return Ok(project_root()?.to_string_lossy().to_string());
            }
            // git rev-parse --verify --quiet refs/heads/<branch> (or
            // `refs/remotes/origin/<branch>` / `origin/<branch>` — the forms the
            // align-root / serving guards use).
            if args.iter().any(|a| *a == "--verify") {
                let raw = args.last().copied().unwrap_or("");
                let branch = raw
                    .strip_prefix("refs/remotes/origin/")
                    .or_else(|| raw.strip_prefix("refs/heads/"))
                    .or_else(|| raw.strip_prefix("origin/"))
                    .unwrap_or(raw);
                if mock_ref_exists(branch) || mock_local_ref_exists(branch) {
                    return Ok(mock_tracking_sha(raw));
                }
                anyhow::bail!("git rev-parse --verify: branch `{}` not found", branch);
            }
            // git rev-parse --abbrev-ref HEAD → the simulated checkout branch.
            if args.iter().any(|a| *a == "--abbrev-ref") {
                return Ok("spec/mock".into());
            }
            // git rev-parse <rev>:<path> — the blob id `rev` stores for `path` (the
            // ownership guard's BYTE-IDENTITY signal). Checked BEFORE the bare-ref
            // arm below, which would otherwise swallow it and hand back `mock-sha`.
            if let Some(spec) = args.iter().skip(1).find(|a| !a.starts_with('-') && a.contains(':')) {
                let (branch, path) = mock_split_rev_path(spec);
                if let Some(blob) = mock_branch_blob(&branch, &path) {
                    return Ok(blob);
                }
                anyhow::bail!("fatal: path '{}' exists on disk, but not in '{}'", path, spec);
            }
            // Bare `git rev-parse <ref>` (e.g. `origin/main`, `origin/spec/N`, `HEAD`):
            // the mock has no commit graph, so every resolvable ref is the one
            // synthetic commit id the mock store reports (`remote-tracking-sha` for a
            // remote-tracking ref when the refresh model is armed).
            if args.iter().skip(1).any(|a| !a.starts_with('-')) {
                let raw = args.iter().skip(1).find(|a| !a.starts_with('-')).copied().unwrap_or("");
                return Ok(mock_tracking_sha(raw));
            }
            Ok(String::new())
        }
        "merge" => {
            // git merge --no-ff -m <msg> origin/main — the `sync-spec-branch` merge in
            // its throwaway worktree. `spec-merge-conflict` makes it conflict so the
            // abort-and-report path is exercised offline; `--abort` always no-ops.
            if args.iter().any(|a| *a == "--abort") {
                return Ok(String::new());
            }
            if mock_file(&["spec-merge-conflict"]).exists() {
                anyhow::bail!("merge conflict");
            }
            Ok(String::new())
        }
        "checkout" => {
            // git checkout <source> -- <path> — the RECONCILE of a provably-lossless
            // dirty path to the revision its content already equals (maint-pr, #3145).
            // The mock has no worktree, so the observable is the recorded path.
            if args.iter().any(|a| *a == "--") {
                if let Some(p) = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied() {
                    // Record `<source>\t<path>`: the reconcile makes the path equal that
                    // source on BOTH parts, which the diff model below reflects — so the
                    // reconcile's post-write verification passes.
                    let source = args.get(1).copied().unwrap_or("");
                    let entry = format!("{}\t{}", source, p);
                    let mut cur = mock_read(&mock_file(&["maint-reconciled"])).unwrap_or_default();
                    if !cur.lines().any(|l| l == entry) {
                        cur.push_str(&entry);
                        cur.push('\n');
                        mock_write(&mock_file(&["maint-reconciled"]), &cur)?;
                    }
                }
                return Ok(String::new());
            }
            // git checkout -b|-B <branch> [start] (create/reset a LOCAL ref).
            if args.iter().any(|a| *a == "-b" || *a == "-B") {
                // Real git REFUSES the switch when a tracked path is modified against
                // the current branch and would be overwritten — even when its WORKTREE
                // content already equals the target (a ` M` path: index still at HEAD).
                // `maint-base-equal` (worktree+index == base) and `maint-base-idx-head`
                // (worktree == base, index == HEAD) both model such a path, so the mock
                // refuses until each has been reconciled above (recorded in
                // `maint-reconciled`) — the exact live error (#3145).
                let reconciled = mock_read(&mock_file(&["maint-reconciled"])).unwrap_or_default();
                let is_reconciled = |p: &str| reconciled.lines().any(|l| l.split('\t').nth(1) == Some(p));
                let mut unreconciled: Vec<String> = Vec::new();
                for marker in ["maint-base-equal", "maint-base-idx-head"] {
                    if let Some(raw) = mock_read(&mock_file(&[marker])) {
                        for p in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                            if !is_reconciled(p) {
                                unreconciled.push(p.to_string());
                            }
                        }
                    }
                }
                if !unreconciled.is_empty() {
                    anyhow::bail!(
                        "error: Your local changes to the following files would be overwritten by checkout:\n\t{}\nPlease commit your changes or stash them before you switch branches.\nAborting",
                        unreconciled.join("\n\t")
                    );
                }
                let branch = args.get(2).copied().unwrap_or("");
                if !branch.is_empty() {
                    mock_local_ref_write(branch)?;
                }
                // Record the start point so the harness can assert the maint branch
                // was based on `origin/main` rather than the spec tip/HEAD (#3075).
                if let Some(start) = args.get(3) {
                    mock_write(&mock_file(&["checkout-base"]), start)?;
                }
            }
            Ok(String::new())
        }
        "diff" => {
            // git diff --name-only --diff-filter=U — the unmerged paths of a failed
            // merge (the `sync-spec-branch` conflict report). `spec-merge-conflict`
            // declares the conflict and its paths so the loud refusal is testable.
            if args.iter().any(|a| a.starts_with("--diff-filter")) {
                if mock_file(&["spec-merge-conflict"]).exists() {
                    return Ok("docs/SETUP.md\nFAQ.md".to_string());
                }
                return Ok(String::new());
            }
            // git diff --name-only HEAD origin/main -- <paths>: the mock does not
            // model commit trees, so an identical tree is the default. The
            // `maint-base-diverged` marker models main having moved a gate-edited
            // path, driving the loud-failure (G-1976) branch deterministically.
            if args.iter().any(|a| *a == "--name-only") {
                // #3192: the FULL HEAD↔origin/main changed set (`maint-pr`'s checkout
                // cleanliness check) — content = one path per line.
                if mock_file(&["head-diverged"]).exists() {
                    return Ok(mock_read(&mock_file(&["head-diverged"])).unwrap_or_default().trim().to_string());
                }
                // align-root: the paths whose content differs between HEAD and the
                // target commit (content = one path per line). Intersected with
                // `align-dirty`, this models the overwrite-conflict refusal.
                if mock_file(&["align-target-changed"]).exists() {
                    return Ok(mock_read(&mock_file(&["align-target-changed"])).unwrap_or_default().trim().to_string());
                }
                // PRODUCT-DOC path list (#3201 gate 3): the `maint-pr-waive` emptiness
                // measurement. Keyed on the PRODUCT-DOC pathspec so it cannot answer
                // for another spec's probe — and it MUST come before the
                // `maint-base-diverged` arm below, which returns
                // `docs/ARCHITECTURE.md` for ANY `--name-only` probe and would
                // otherwise make every waiver look owed (a false refusal that looks
                // like a working gate — G-524's dimension rule).
                // The discriminator must be the EXACT `PRODUCT_DOC_PATHS` set, not
                // "the pathspec happens to contain `docs/ARCHITECTURE.md`": `maint-pr`
                // passes its own ten-entry `PATHS`, which CONTAINS the five docs, so a
                // containment test answered for BOTH probes and shadowed the
                // `maint-base-diverged` arm below — making the G-1976 clobber refusal
                // unreachable and turning its pin red (arms that answer for a probe
                // they do not own: G-524's dimension rule).
                let doc_pathspec = args.iter().position(|a| *a == "--")
                    .map(|i| {
                        let mut spec: Vec<&str> = args[i + 1..].to_vec();
                        spec.sort_unstable();
                        let mut want: Vec<&str> = PRODUCT_DOC_PATHS.to_vec();
                        want.sort_unstable();
                        spec == want
                    })
                    .unwrap_or(false);
                if doc_pathspec {
                    // `waive-doc-diff` declares the paths the product-doc diff reports
                    // (one per line). Absent => EMPTY, which is the live #3201 state
                    // measured by command (`git diff origin/main -- <the five docs>`).
                    if let Some(raw) = mock_read(&mock_file(&["waive-doc-diff"])) {
                        return Ok(raw.trim().to_string());
                    }
                    return Ok(String::new());
                }
                // PRODUCT-SUBTREE path list (#3243): the close guard's CHANGED arm
                // names the product paths that differ. Keyed on the PRODUCT pathspec
                // (a `--`-delimited `apps` entry), so it cannot answer for an
                // unrelated `--name-only` probe — a marker that fires on every
                // `--name-only` would be indistinguishable from a real reading
                // (G-524's dimension rule).
                let product_pathspec = args.iter().position(|a| *a == "--")
                    .map(|i| args[i + 1..].iter().any(|a| *a == "apps"))
                    .unwrap_or(false);
                if product_pathspec {
                    if let Some(raw) = mock_read(&mock_file(&["product-subtree-paths"])) {
                        return Ok(raw.trim().to_string());
                    }
                    return Ok(String::new());
                }
                if mock_file(&["maint-base-diverged"]).exists() {
                    return Ok("docs/ARCHITECTURE.md".to_string());
                }
                return Ok(String::new());
            }
            // #3192 / #3145: the content-loss exemption. `git diff --numstat -- <path>`
            // and `git diff --ignore-cr-at-eol [--cached] <rev> -- <path>`: a path listed
            // in `dirty-eol-only` (EOL-only vs HEAD) or `align-redundant` (content equals
            // the align target) carries NO content change for the rev it models, so both
            // outputs are empty for ANY rev probe. `maint-base-equal` models the #3145
            // base-relative case: an uncommitted path whose content EQUALS the PR base
            // (`origin/main`) but DIFFERS from HEAD — empty ONLY for the base-relative
            // probe, a real change for every HEAD-equality probe (fail closed). Every
            // other path reports a real change — default-to-real is the fail-closed
            // direction.
            if args.iter().any(|a| *a == "--numstat" || *a == "--ignore-cr-at-eol") {
                let path = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied().unwrap_or("");
                // The revision the caller compares against, when it names one (the
                // `git diff --ignore-cr-at-eol <rev> -- <path>` form); the no-rev form
                // (worktree vs index) names none.
                let rev = args.iter().copied()
                    .skip(1)
                    .take_while(|a| *a != "--")
                    .find(|a| !a.starts_with('-'))
                    .unwrap_or("");
                let listed = |marker: &str| mock_read(&mock_file(&[marker]))
                    .map(|raw| raw.lines().any(|l| l.trim() == path))
                    .unwrap_or(false);
                // A path already RECONCILED to `rev` now equals it (both parts) — model
                // that so the reconcile's post-write verification passes.
                if mock_read(&mock_file(&["maint-reconciled"]))
                    .map(|raw| raw.lines().any(|l| l == format!("{}\t{}", rev, path)))
                    .unwrap_or(false)
                {
                    return Ok(String::new());
                }
                let eol_only = listed("dirty-eol-only");
                let redundant = listed("align-redundant");
                if eol_only || redundant {
                    return Ok(String::new());
                }
                if listed("maint-base-equal") && rev == "origin/main" {
                    return Ok(String::new());
                }
                // `maint-base-idx-head` (#3145, the `.gitattributes` shape): the WORKTREE
                // equals the PR base, the INDEX still equals HEAD — empty for the
                // worktree-vs-base and index-vs-HEAD probes, a real change for
                // worktree-vs-HEAD and index-vs-base. The classifier must still send it
                // to the BASE, and the reconcile asserts on BOTH parts.
                if listed("maint-base-idx-head") {
                    let cached = args.iter().any(|a| *a == "--cached");
                    if (!cached && rev == "origin/main") || (cached && rev == "HEAD") {
                        return Ok(String::new());
                    }
                }
                if args.iter().any(|a| *a == "--numstat") {
                    return Ok(format!("1\t0\t{}", path));
                }
                return Ok(format!(
                    "diff --git a/{p} b/{p}\n--- a/{p}\n+++ b/{p}\n@@ -1 +1 @@\n-a\n+b\n",
                    p = path
                ));
            }
            // git diff --quiet <branch> origin/main — the G-421 squash signature
            // check. Success (exit 0) means the trees are identical. Modelled from
            // the branch's ahead-count: a branch with round work on it differs.
            //
            // The PRODUCT-SUBTREE probe (`product_subtree_unchanged`, #3243) takes the
            // same `--quiet` shape but its verdict is an EXIT STATUS, not stdout — it
            // routes to `mock_git_exit` (armed by `product-subtree-same` /
            // `diff-fail`, default CHANGED). The C1 leg that runs offline is pinned in
            // `test-scripts.ps1` ("C1 generated-artefact exemption") against a
            // throwaway REAL repo, which is where the pathspec's behaviour is real.
            if args.iter().any(|a| *a == "--quiet") {
                let branch = args.iter().skip(1)
                    .find(|a| a.starts_with("spec/") || a.starts_with("feat/"))
                    .map(|s| s.to_string());
                match branch {
                    Some(b) if mock_commits_ahead(&b) > 0 => anyhow::bail!("git diff --quiet: trees differ"),
                    _ => return Ok(String::new()),
                }
            }
            Ok(String::new())
        }
        "update-ref" => {
            // git update-ref refs/heads/<branch> origin/main — move a LOCAL ref
            // without touching any worktree (the G-421 reseed / post-merge recreate).
            // A ref moved onto `main` carries no commits beyond it, so the ahead
            // counter resets (real git re-derives that from the commit graph).
            if let Some(target) = args.get(1) {
                let name = target.strip_prefix("refs/heads/").unwrap_or(target);
                if !name.is_empty() && !name.starts_with('-') {
                    mock_local_ref_write(name)?;
                    if args.get(2).map(|s| *s == "origin/main").unwrap_or(false) {
                        mock_set_commits_ahead(name, 0)?;
                    }
                }
            }
            Ok(String::new())
        }
        "push" => {
            // git push -u origin spec/N            → write the REMOTE ref
            // git push origin --delete spec/N      → remove the REMOTE ref (local stays,
            //                                         i.e. a GONE upstream)
            let deleting = args.iter().any(|a| *a == "--delete" || *a == "-d");
            if let Some(branch) = args.last() {
                let branch = branch.strip_prefix("origin/").map(|s| s.to_string()).unwrap_or_else(|| branch.to_string());
                if !branch.is_empty() && !branch.contains(':') && branch != "origin" {
                    if deleting {
                        mock_ref_delete(&branch)?;
                    } else {
                        mock_ref_write(&branch)?;
                        let _ = mock_local_ref_write(&branch);
                    }
                }
            }
            Ok(String::new())
        }
        "worktree" => {
            let op = args.get(1).copied().unwrap_or("");
            match op {
                "add" => {
                    // git worktree add --detach <path> <base>. Faithful shape: a real
                    // linked worktree ALWAYS carries a `.git` marker file and is
                    // registered with the main checkout — the mock writes both, so a
                    // post-condition check cannot pass against a fabricated empty dir
                    // (#3197). Harness levers (store markers, like `maint-dirty`):
                    //  - `worktree-add-noop`  → exit 0 without creating anything: the
                    //    exact #3197 symptom the action must refuse to call success.
                    //  - `worktree-add-fail`  → fail with git's own words.
                    let path = args.windows(2).find(|w| w[0] == "--detach").and_then(|w| w.get(1)).copied().unwrap_or("");
                    if mock_file(&["worktree-add-fail"]).exists() {
                        anyhow::bail!("git worktree add --detach {}: simulated failure", path);
                    }
                    if mock_file(&["worktree-add-noop"]).exists() {
                        return Ok(String::new());
                    }
                    if !path.is_empty() {
                        let dir = PathBuf::from(path);
                        mock_ensure_dir(&dir);
                        let _ = std::fs::write(dir.join(".git"), format!("gitdir: {}\n", dir.display()));
                        mock_worktree_register(&dir)?;
                    }
                    Ok(String::new())
                }
                "remove" => {
                    let path = args.get(2).copied().unwrap_or("");
                    if !path.is_empty() {
                        // Simulate real `git worktree remove`: it refuses a directory
                        // that still holds anything beyond the `.git` marker (the
                        // gitignored `node_modules`/`dist` "Directory not empty"
                        // failure from #2688/#633/#2700).
                        let p = PathBuf::from(path);
                        if p.is_dir() {
                            let entries = std::fs::read_dir(&p)
                                .map(|r| r.filter_map(|e| e.ok()).filter(|e| e.file_name() != ".git").count())
                                .unwrap_or(0);
                            if entries > 0 {
                                anyhow::bail!("git worktree remove: Directory not empty: {}", path);
                            }
                        }
                        let _ = std::fs::remove_dir_all(&p);
                        mock_worktree_deregister(&p)?;
                    }
                    Ok(String::new())
                }
                "prune" => {
                    mock_worktree_prune()?;
                    Ok(String::new())
                }
                "list" => {
                    // git worktree list --porcelain — one `worktree <abs path>` line
                    // per registration (the main checkout is always listed).
                    let mut out = format!("worktree {}\n", project_root()?.to_string_lossy());
                    for p in mock_worktree_list() {
                        out.push_str(&format!("worktree {}\n", p));
                    }
                    Ok(out.trim_end().to_string())
                }
                _ => Ok(String::new()),
            }
        }
        "clean" => {
            // git [(-C <dir>)] clean -fdX [<path>] — the remove-worktree pre-clean of
            // gitignored build artifacts. Simulated: wipe everything in the target
            // dir except the `.git` marker (ignored files only in reality), so the
            // subsequent `worktree remove` no longer fails.
            let target = if !cwd.is_empty() {
                Some(PathBuf::from(cwd))
            } else {
                args.last()
                    .filter(|a| !a.is_empty() && !a.starts_with('-'))
                    .map(PathBuf::from)
            };
            if let Some(p) = target {
                if p.is_dir() {
                    if let Ok(entries) = std::fs::read_dir(&p) {
                        for e in entries.filter_map(|e| e.ok()) {
                            if e.file_name() == ".git" {
                                continue;
                            }
                            let _ = if e.path().is_dir() {
                                std::fs::remove_dir_all(e.path())
                            } else {
                                std::fs::remove_file(e.path())
                            };
                        }
                    }
                }
            }
            Ok(String::new())
        }
        "for-each-ref" => {
            // git for-each-ref --format=%(refname:short) refs/heads → LOCAL branches
            let mut names = mock_list_refs(&mock_file(&["local-refs"]));
            names.sort();
            Ok(names.join("\n"))
        }
        "log" => {
            // `git log <ref> --since=… --format=%h|%an|%s` — the trunk-write bypass
            // detector's read. The mock has no commit graph, so the store declares the
            // LOG: `trunk-log` holds the `%h|%an|%s` lines the detector parses. Two
            // levers make both arms of the pin reachable offline:
            //   `trunk-log`       → the declared log (absent = an empty history).
            //   `log-fail`        → the READ itself fails, so the detector's
            //                        third state (UNKNOWN, never a clean zero) is
            //                        exercised rather than asserted.
            // The `--format` and `--since` arguments are validated rather than
            // ignored: a caller whose shape the mock silently accepted would pass a
            // pin that proves nothing about the real invocation (G-520).
            if mock_file(&["log-fail"]).exists() {
                anyhow::bail!(
                    "git log {} failed: fatal: your current branch does not have any commits (simulated unreadable history)",
                    TRUNK_REF
                );
            }
            if !args.iter().any(|a| a.starts_with("--format=%h|%an|%s")) {
                anyhow::bail!(
                    "mock git log: unsupported format (expected `--format=%h|%an|%s`): {}",
                    args.join(" ")
                );
            }
            if !args.iter().any(|a| a.starts_with("--since=")) {
                anyhow::bail!("mock git log: unsupported window (expected `--since=`): {}", args.join(" "));
            }
            Ok(mock_read(&mock_file(&["trunk-log"])).unwrap_or_default().trim_end().to_string())
        }
        "merge-base" => {
            // git merge-base --is-ancestor <name> main
            if args.iter().any(|a| *a == "--is-ancestor") {                // `spec-behind-main` declares a spec branch that does NOT descend from
                // the trunk (the #3198 shape: the trunk advanced under a live spec),
                // driving the G-421 descent re-check deterministically.
                if mock_file(&["spec-behind-main"]).exists() {
                    anyhow::bail!("git merge-base --is-ancestor: origin/main is not an ancestor");
                }
                return Ok(String::new());
            }
            Ok(String::new())
        }
        "branch" => {
            // git branch <name> <start> (create LOCAL ref) / git branch -D <name> (delete LOCAL)
            if args.iter().any(|a| *a == "-D" || *a == "-d") {
                if let Some(name) = args.get(2) {
                    if !name.is_empty() && !name.starts_with('-') {
                        mock_local_ref_delete(name)?;
                    }
                }
            } else if let Some(name) = args.get(1) {
                if !name.is_empty() && !name.starts_with('-') {
                    mock_local_ref_write(name)?;
                    // `git branch <name> origin/main` — a fresh ref at main carries no
                    // commits beyond it (a stale ahead-count from a deleted round must
                    // not survive the re-creation, G-421).
                    if args.get(2).map(|s| *s == "origin/main").unwrap_or(false) {
                        mock_set_commits_ahead(name, 0)?;
                    }
                }
            }
            Ok(String::new())
        }
        "ls-tree" => {
            // git ls-tree -r --name-only origin/main -- <path>
            let _ = args;
            Ok(String::new())
        }
        "prune" => Ok(String::new()),
        _ => anyhow::bail!("mock git: unsupported subcommand `{}` ({})", sub, args.join(" ")),
    }
}

/// Resolve the GitHub repository as `owner/name` (from the `gh` context).
fn gh_repo() -> anyhow::Result<String> {
    let out = run_gh(&["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"])?;
    if out.is_empty() {
        anyhow::bail!("unable to resolve the GitHub repository");
    }
    Ok(out)
}

/// Run `gh api <args...>` and return stdout.
fn gh_api_raw(args: &[String]) -> anyhow::Result<String> {
    let owned: Vec<&str> = std::iter::once("api").chain(args.iter().map(|s| s.as_str())).collect();
    ports().gh.raw(&owned)
}

/// Run `gh api <args...>`; `Ok(None)` means the resource was not found (404).
fn gh_api_raw_opt(args: &[String]) -> anyhow::Result<Option<String>> {
    let owned: Vec<&str> = std::iter::once("api").chain(args.iter().map(|s| s.as_str())).collect();
    ports().gh.raw_opt(&owned)
}

/// Pipeline-enumeration label set. An issue the state machine tracks carries one of
/// these phase labels; `temp:` harness issues (which also may carry a label) are
/// excluded by title, never by this set.
const PIPELINE_ISSUE_LABELS: &[&str] = &[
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
fn lock_issue(repo: &str, issue: u32) -> anyhow::Result<()> {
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
fn set_repo_interaction_limit(repo: &str) -> anyhow::Result<()> {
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
fn close_pr(repo: &str, pull: u32) -> anyhow::Result<()> {
    let url = format!("repos/{}/pulls/{}", repo, pull);
    let args = vec![
        "-X".to_string(), "PATCH".to_string(), url,
        "-f".to_string(), "state=closed".to_string(),
    ];
    gh_api_raw(&args)?;
    Ok(())
}

/// Parse the parent spec number from an issue body's `Parent: Implementation Plan #N`
/// line (dev sub-issues and tester issues all carry it).
fn parent_spec(issue: u32) -> anyhow::Result<u32> {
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
fn resolve_base(issue: u32) -> anyhow::Result<(String, String)> {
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

/// Extract the text under a `## Heading` in a markdown body (until the next heading).
fn section(body: &str, heading: &str) -> String {
    let mut out = String::new();
    let mut capture = false;
    for line in body.lines() {
        let t = line.trim_start();
        if t.starts_with("## ") {
            if t == heading {
                capture = true;
            } else if capture {
                break;
            }
        } else if capture {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}

/// The number of leading `#` on a markdown line (0 for non-heading lines).
fn heading_level(line: &str) -> usize {
    line.trim_start().chars().take_while(|&c| c == '#').count()
}

/// Normalize a section key / heading for case-insensitive matching: lowercase and
/// drop all non-alphanumerics, so `software-architect` matches `Software Architect`
/// and `ui-ux` matches `UI/UX Expert`.
fn normalize_section_key(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect()
}

/// Whether a heading (without the leading `#`) matches a normalized section key.
fn section_key_matches(heading: &str, key_norm: &str) -> bool {
    let h = normalize_section_key(heading);
    h == key_norm || h.starts_with(key_norm)
}

/// Replace the block under the first top-level `## <key>` heading (matched
/// case-insensitively) with `new_text`, keeping the heading line. The block runs
/// until the next same-or-higher-level heading (`# ` or `## `) — nested `###`
/// subsections are part of the block and are replaced too. Errors when no
/// matching heading exists. Idempotent: re-running replaces the same section.
fn replace_section(body: &str, key: &str, new_text: &str) -> anyhow::Result<String> {
    let key_norm = normalize_section_key(key);
    let mut out: Vec<String> = Vec::new();
    let mut found = false;
    let mut in_block = false;
    for line in body.lines() {
        let level = heading_level(line);
        if in_block {
            // Skip everything until the next same-or-higher-level heading.
            if level >= 1 && level <= 2 {
                in_block = false;
                out.push(line.to_string());
            }
            continue;
        }
        if !found && level == 2 {
            let heading = line.trim_start().trim_start_matches('#').trim();
            if section_key_matches(heading, &key_norm) {
                found = true;
                in_block = true;
                out.push(line.to_string());
                out.push(String::new());
                out.extend(new_text.lines().map(|l| l.to_string()));
                continue;
            }
        }
        out.push(line.to_string());
    }
    if !found {
        anyhow::bail!("update-plan: no '## ' section matching '{}' in the issue body", key);
    }
    if body.ends_with('\n') {
        out.push(String::new());
    }
    Ok(out.join("\n"))
}

/// Upsert a file (base64 content) on `branch` via the Contents API.
fn upsert_file(repo: &str, branch: &str, path: &str, content_b64: &str, message: &str) -> anyhow::Result<()> {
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
struct GhLabel {
    name: String,
}

#[derive(Deserialize)]
struct GhIssue {
    labels: Vec<GhLabel>,
    /// GitHub's `OPEN`/`CLOSED` state. `done` is a LABEL on an OPEN issue (it waits
    /// for the human close); `canceled` is a CLOSED issue. `edit-issue` needs both
    /// to refuse a closed spec, so the state is read alongside the labels.
    #[serde(default)]
    state: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    body: String,
}

fn get_issue(issue: u32) -> anyhow::Result<Option<GhIssue>> {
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
const TRUSTED_COMMENT_ROLES: &[&str] = &["OWNER", "MEMBER", "COLLABORATOR", "BOT", "MANNEQUIN"];

fn is_trusted_comment_author(assoc: &str) -> bool {
    TRUSTED_COMMENT_ROLES.contains(&assoc)
}

/// Comment-author flagging dedupe. The trusted-author filter surfaces a `guard.fired`
/// event + printed note per UNIQUE flagged comment body per issue so a single
/// flagged comment (read from several verdict/context paths in one invocation)
/// is not recorded repeatedly.
static FLAGGED_COMMENTS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

fn flagged_comments_set() -> &'static Mutex<HashSet<String>> {
    FLAGGED_COMMENTS.get_or_init(|| Mutex::new(HashSet::new()))
}

/// The trusted-author comment funnel (ST-4 / AC5): returns comment BODIES for
/// every read path (audit/cleanup gates, orchestration snapshot) but ONLY those
/// authored by a write-capable role. Untrusted comments are excluded AND surfaced
/// via `flag_untrusted_comments` so no comment is silently fed to agent context.
fn get_issue_comments(issue: u32) -> Vec<String> {
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    comments
        .iter()
        .filter_map(|c| c.get("body").and_then(|b| b.as_str()).map(String::from))
        .collect()
}

/// Fetch the issue's comments carrying `authorAssociation` and partition them into
/// (trusted, flagged). Trusted = the pipeline's write-capable roles; flagged =
/// any comment whose author is not a write role. The flagged set is surfaced and
/// recorded via `flag_untrusted_comments` so an untrusted comment is NEVER silently
/// treated as agent context (AC5 / REQ-05).
///
/// NOTE: `gh issue view`'s `--json` accepted fields do NOT include `authorAssociation`
/// at the issue level. With `--comments`, each comment object in the `comments`
/// array already carries `authorAssociation` (GitHub's comment shape), so we request
/// `--json comments` and read the field per comment. Requesting
/// `--json comments,authorAssociation` would fail real gh with "unknown field".
/// Process-level comment cache (F2): one action can read the timeline several
/// times (phase, entry, verification, verdict round). Cache the raw list per
/// issue and invalidate it after any comment post (see `clear_comment_cache`).
static COMMENT_CACHE: std::sync::OnceLock<std::sync::Mutex<HashMap<u32, Vec<serde_json::Value>>>> = std::sync::OnceLock::new();

fn comment_cache() -> &'static std::sync::Mutex<HashMap<u32, Vec<serde_json::Value>>> {
    COMMENT_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

/// Drop the cached timeline for an issue after a write (post/close).
fn clear_comment_cache(issue: u32) {
    comment_cache().lock().unwrap_or_else(|p| p.into_inner()).remove(&issue);
}

fn issue_comments_partitioned(issue: u32) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    let comments: Vec<serde_json::Value> = {
        let cache = comment_cache();
        let hit = cache.lock().unwrap_or_else(|p| p.into_inner()).get(&issue).cloned();
        match hit {
            Some(v) => v,
            None => {
                let json = run_gh(&[
                    "issue", "view", &issue.to_string(), "--comments", "--json", "comments",
                ])
                .unwrap_or_else(|_| "{\"comments\":[]}".to_string());
                let parsed: serde_json::Value = serde_json::from_str(&json).unwrap_or(serde_json::Value::Null);
                let arr = parsed.get("comments").and_then(|c| c.as_array()).cloned().unwrap_or_default();
                cache.lock().unwrap_or_else(|p| p.into_inner()).insert(issue, arr.clone());
                arr
            }
        }
    };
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
fn flag_untrusted_comments(issue: u32, flagged: &[serde_json::Value]) {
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

/// Guard for `create-worktree`: the issue must be actionable
/// (labeled `ready-for-dev`, or `testing` for the CI-fix path). Assignment is not
/// required — this is a single-developer pipeline, so routing value is nil.
fn branch_guard(issue: u32) -> anyhow::Result<(bool, String)> {
    let issue_data = match get_issue(issue)? {
        Some(i) => i,
        None => return Ok((false, format!("issue #{} not found", issue))),
    };
    let labels: Vec<String> = issue_data.labels.iter().map(|l| l.name.clone()).collect();
    // H1: the legacy `in-progress-dev` / `ready-for-test` labels were pruned; the
    // implementation phase label is `ready-for-dev`. `testing` is accepted for the
    // CI-fix path (G-164): when a check goes red on the open spec PR the remedy is a
    // scoped fix landed on the spec branch while the feature is in `testing`, so a
    // developer MUST be able to obtain a worktree then.
    let actionable = labels.iter().any(|l| l == "ready-for-dev" || l == "testing");
    if !actionable {
        return Ok((false, format!("issue #{} is not actionable (labels: {})", issue, labels.join(", "))));
    }
    Ok((true, String::new()))
}

/// Guard for `ensure_spec_pr_merged`: the PR must be open, mergeable
/// (mergeStateStatus CLEAN), and have no failing/pending CI checks.
/// Environmental runner-provisioning failures (a CI check that failed in under
/// 10s with no steps) are exempted — they are GitHub runner outages, not real
/// build/test failures, and must not block the spec-PR auto-merge indefinitely.
fn pr_merge_guard(pr: &str) -> anyhow::Result<(bool, String)> {
    let json = run_gh(&["pr", "view", pr, "--json", "state,mergeStateStatus,statusCheckRollup"])?;
    let v: serde_json::Value = serde_json::from_str(&json)?;
    let state = v.get("state").and_then(|s| s.as_str()).unwrap_or("");
    if state != "OPEN" {
        return Ok((false, format!("PR #{} is not open (state: {})", pr, state)));
    }
    // Evaluate the CI check rollup first: a non-exempt failing/pending check is a
    // hard block regardless of mergeStateStatus. Exempt env failures are noted.
    let mut env_failures = 0usize;
    if let Some(rollup) = v.get("statusCheckRollup").and_then(|r| r.as_array()) {
        for check in rollup {
            // CheckRun shape: `name` + `status` + `conclusion`.
            if let (Some(status), Some(conclusion)) = (
                check.get("status").and_then(|s| s.as_str()),
                check.get("conclusion").and_then(|c| c.as_str()),
            ) {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                if status != "COMPLETED" {
                    return Ok((false, format!("PR #{} CI check '{}' is not completed (status: {})", pr, name, status)));
                }
                if conclusion != "SUCCESS" && conclusion != "NEUTRAL" && conclusion != "SKIPPED" {
                    // Environmental runner-provisioning exemption: a FAILURE that
                    // completed in under 10s (the runner could not even start — the
                    // log zip is empty) is an infrastructure failure, NOT a real
                    // build/test failure. Real cargo/pnpm builds cannot fail that
                    // fast (they take minutes to reach compilation). A genuine
                    // build failure always takes longer and produces a log.
                    let env_failure = (|| {
                        let start = check.get("startedAt").and_then(|s| s.as_str())?;
                        let end = check.get("completedAt").and_then(|s| s.as_str())?;
                        let start_ts = chrono::DateTime::parse_from_rfc3339(start).ok()?;
                        let end_ts = chrono::DateTime::parse_from_rfc3339(end).ok()?;
                        let secs = (end_ts - start_ts).num_seconds();
                        Some(secs >= 0 && secs < 10)
                    })().unwrap_or(false);
                    if env_failure {
                        env_failures += 1;
                    } else {
                        return Ok((false, format!("PR #{} CI check '{}' failed: {}", pr, name, conclusion)));
                    }
                }
            } else if let (Some(context), Some(gh_state)) = (
                check.get("context").and_then(|s| s.as_str()),
                check.get("state").and_then(|s| s.as_str()),
            ) {
                // Legacy StatusContext shape: `context` + `state`.
                if gh_state != "SUCCESS" && gh_state != "NEUTRAL" {
                    return Ok((false, format!("PR #{} CI status '{}' is not success: {}", pr, context, gh_state)));
                }
            } else {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                return Ok((false, format!("PR #{} CI check '{}' is incomplete (unknown shape)", pr, name)));
            }
        }
    }
    // mergeStateStatus: CLEAN is fine; UNSTABLE is acceptable IF every failing
    // check was an exempt environmental runner failure (real check failures were
    // already rejected above). DIRTY/BLOCKED/BEHIND/UNKNOWN still hard-block.
    let mss = v.get("mergeStateStatus").and_then(|s| s.as_str()).unwrap_or("");
    match mss {
        "CLEAN" => {}
        "UNSTABLE" if env_failures > 0 => {
            // All CI-red is environmental (runner-provisioning) — allow the merge.
        }
        "UNSTABLE" => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {} — no exempt CI failures; the checks above block)", pr, mss)));
        }
        _ => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {})", pr, mss)));
        }
    }
    // No checks at all is allowed (repo without CI configured).
    Ok((true, String::new()))
}

/// Title-case a hyphenated agent name for the `*Authored by <Agent>*` footer
/// (`orchestrator` → `Orchestrator`, `software-architect` → `Software Architect`).
fn agent_title(agent: &str) -> String {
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
fn ensure_author_footer(body: &str, agent: &str) -> String {
    if body.to_lowercase().contains("*authored by") {
        body.to_string()
    } else {
        format!("{}\n\n*Authored by {}*", body.trim_end(), agent_title(agent))
    }
}

/// Strip a leading machine-owned `## <heading>` header (and the blank lines after
/// it) from an agent-authored draft, so the machine can prepend its own header
/// without duplicating one the agent included.
fn strip_leading_heading(body: &str, heading: &str) -> String {
    let text = body.strip_prefix('\u{feff}').unwrap_or(body).trim();
    match text.strip_prefix(heading) {
        Some(rest) => rest.trim_start().to_string(),
        None => text.to_string(),
    }
}

/// The machine-computed final-metrics block for the `## Final Status` comment
/// (durations, rework, blocked, failures, event count). The mechanical half of
/// the closing report.
fn final_metrics_text(issue: u32) -> String {
    let events = read_issue_events(issue);
    if events.is_empty() {
        return "no metric events recorded".to_string();
    }
    let mut phase_starts: BTreeMap<String, i64> = BTreeMap::new();
    let mut phase_completes: BTreeMap<String, i64> = BTreeMap::new();
    let mut rework = 0usize;
    let mut blocked = 0usize;
    let mut failures = 0usize;
    for e in &events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        match e.event_name.as_str() {
            "phase.started" => { phase_starts.entry(e.phase.clone()).or_insert(ts); }
            "phase.completed" => { phase_completes.insert(e.phase.clone(), ts); }
            "transition" => { if is_rework(e) { rework += 1; } }
            "block" => { blocked += 1; }
            _ => {}
        }
        if e.outcome == "blocked" { blocked += 1; }
        if e.outcome == "failure" { failures += 1; }
    }
    let mut durations: Vec<(String, f64)> = Vec::new();
    for (p, s) in &phase_starts {
        if let Some(en) = phase_completes.get(p) {
            durations.push((p.clone(), (en - s) as f64 / 60.0));
        }
    }
    durations.sort_by(|a, b| a.0.cmp(&b.0));
    let dur_text = if durations.is_empty() {
        "n/a".to_string()
    } else {
        durations.iter().map(|(p, m)| format!("{}:{:.0}m", p, m)).collect::<Vec<_>>().join(", ")
    };
    format!(
        "**{}** events · rework **{}** · blocked **{}** · failures **{}** · phase durations ({})",
        events.len(), rework, blocked, failures, dur_text
    )
}

/// Deterministically inventory the ad-hoc scripts an agent improvised under the
/// issue's scratch directory (the #3077 lesson: the tester wrote throwaway
/// `e2e/*.ps1` scripts and nothing ever surfaced them for promotion into the
/// tooling library).
///
/// Walks `.opencode/tmp/<issue>/**` and returns repo-relative, forward-slashed,
/// sorted paths of every `*.ps1` / `*.js` / `*.ts` file (`node_modules` is not
/// descended into — an improvised script may have installed one). Deterministic
/// and best-effort: a missing or unreadable directory/entry yields an empty list,
/// never an error, and surface never blocks a transition or a close.
fn adhoc_scripts(issue: u32) -> Vec<String> {
    let root = match project_root() {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };
    let mut out: Vec<String> = Vec::new();
    let mut stack: Vec<PathBuf> = vec![root.join(".opencode").join("tmp").join(issue.to_string())];
    while let Some(dir) = stack.pop() {
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(_) => continue,
        };
        for entry in entries.flatten() {
            let file_type = match entry.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            let path = entry.path();
            if file_type.is_dir() {
                if entry.file_name().to_string_lossy().eq_ignore_ascii_case("node_modules") {
                    continue;
                }
                stack.push(path);
            } else if file_type.is_file() {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(ext.as_str(), "ps1" | "js" | "ts") {
                    if let Ok(rel) = path.strip_prefix(&root) {
                        out.push(rel.to_string_lossy().replace('\\', "/"));
                    }
                }
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

/// Print + record the ad-hoc-script inventory for an issue. Prints the list (or a
/// `none` line) and appends an additive `ad-hoc-scripts` event carrying `count` and
/// the comma-joined `scripts` paths so the Orchestrator can route recurring ones to
/// the Toolsmith. Every failure is swallowed — surfacing is instrumentation, never a
/// gate.
fn surface_adhoc_scripts(issue: u32, actor: &str, phase: &str) {
    let scripts = adhoc_scripts(issue);
    if scripts.is_empty() {
        println!("AD-HOC SCRIPTS: none under .opencode/tmp/{}/ (no .ps1/.js/.ts to promote)", issue);
    } else {
        println!("AD-HOC SCRIPTS ({}): {}", scripts.len(), scripts.join(", "));
    }
    // G5: the inventory is surfaced at cleanup AND again at close; record it ONCE
    // per issue — a second event double-counted every ad-hoc script in the metrics.
    if read_issue_events(issue).iter().any(|e| e.event_name == "ad-hoc-scripts") {
        return;
    }
    let count = scripts.len().to_string();
    let paths = scripts.join(",");
    let message = format!("{} ad-hoc script(s) under .opencode/tmp/{}", scripts.len(), issue);
    let _ = append_event_attrs(
        issue,
        "ad-hoc-scripts",
        actor,
        phase,
        "success",
        &message,
        &[("count", count.as_str()), ("scripts", paths.as_str())],
    );
}

/// The machine-computed `## Ad-hoc Scripts` block for the `## Final Status`
/// comment: the deterministic closing inventory so a recurring improvised script is
/// visible at the end of the run (#3077) instead of vanishing with the scratch dir.
fn final_adhoc_text(issue: u32) -> String {
    let scripts = adhoc_scripts(issue);
    if scripts.is_empty() {
        return format!(
            "None — no `.ps1` / `.js` / `.ts` scripts under `.opencode/tmp/{}/`.",
            issue
        );
    }
    let mut text = format!(
        "{} ad-hoc script(s) under `.opencode/tmp/{}/` — promote recurring ones to the toolsmith's tooling library:\n",
        scripts.len(),
        issue
    );
    for s in &scripts {
        text.push_str(&format!("\n- `{}`", s));
    }
    text
}

/// Post the ONE `## Final Status` closing comment for a completed issue (the
/// `close-issue --to-phase done` path). It folds the Orchestrator's outcome/doc-sync
/// draft (`--body-file`, else the conventional `.opencode/tmp/<issue>/final-status.md`)
/// and the machine's final metrics into a single message — replacing the former
/// separate metrics `## Status` comment. The machine owns the header + the metrics
/// block + the footer (anti-spoofing); the Orchestrator owns the outcome/doc-sync prose.
fn post_final_status(issue: u32, body_file: Option<&str>) -> anyhow::Result<()> {
    let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("final-status.md");
    let raw = match body_file {
        Some(f) => std::fs::read_to_string(f)
            .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
        None => {
            if conventional.exists() { std::fs::read_to_string(&conventional)? } else { String::new() }
        }
    };
    let mut content = strip_leading_heading(&raw, "## Final Status");
    let metrics = final_metrics_text(issue);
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

// ── Measured: a measurement a gate DECIDES on ────────────────────────────────
//
// "Could not measure" and "measured zero" are DIFFERENT facts, and a semantic
// triage that reads them identically reaches an arm it never evaluated (#3241).
// `Option` cannot help: `x.unwrap_or(0)` collapses the third state into the
// second, which is exactly how a transient `git fetch` blip was reported as
// "the developer must push" — a confident, role-accusing diagnosis for a state
// whose measurement never completed. The type keeps the third state
// unrepresentable-as-a-default: every DECIDING caller must say what an unknown
// means, so the meaning is visible at the site instead of implied by a default.
//
// `Unknown` carries a message that NAMES the failed step and its stderr
// ("could not fetch `origin/spec/N`: <git stderr>") — never a bare `None`, so
// the operator can tell "nothing to deliver" from "could not check".
#[derive(Debug, Clone)]
enum Measured<T> {
    Known(T),
    Unknown(String),
}

impl<T> Measured<T> {
    /// The value, else the measurement error VERBATIM behind `context`. For a site
    /// whose only correct response to "could not measure" is to fail closed with
    /// the reason named (never to fall into a semantic arm).
    fn or_fail(self, context: &str) -> anyhow::Result<T> {
        match self {
            Measured::Known(v) => Ok(v),
            Measured::Unknown(why) => anyhow::bail!("{} — {}", context, why),
        }
    }
}

/// A short, single-line, quote-safe rendering of an external payload for an error
/// message: `<empty>` when blank, truncated to 120 chars. Never the whole blob.
fn summarise_payload(s: &str) -> String {
    let one = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.is_empty() {
        return "<empty>".to_string();
    }
    if one.chars().count() > 120 {
        let cut: String = one.chars().take(120).collect();
        return format!("`{}…`", cut);
    }
    format!("`{}`", one)
}

/// Does `branch` exist on `origin`? — TRI-STATE (#3241).
///
/// **Why not `git ls-remote --exit-code`:** its exit status conflates the two
/// facts this function exists to separate. It exits non-zero BOTH when the ref is
/// absent AND when the transport/credentials fail, so a bare bool reported a
/// transient outage as "the branch is gone" — and inside `ensure_spec_pr` "gone"
/// is the LOST-branch arm that tells the operator to restart to implementation.
/// Absence and unreadability are different facts.
///
/// The unambiguous probe is plain `git ls-remote origin <refspec>`, which prints
/// one `<sha>\t<ref>` line when the ref exists, prints NOTHING when it does not,
/// and fails (Err) when the read itself fails. Presence is therefore a non-empty
/// stdout, and a failure can never be mistaken for an absence.
fn remote_branch_state(branch: &str) -> Measured<bool> {
    let refspec = format!("refs/heads/{}", branch);
    match run_cmd("git", &["ls-remote", "origin", &refspec]) {
        Ok(out) => Measured::Known(!out.trim().is_empty()),
        Err(e) => Measured::Unknown(format!(
            "could not check whether `{}` exists on origin (`git ls-remote` failed): {}",
            branch, e
        )),
    }
}

/// Count the MERGED spec PRs whose head is `spec/<issue>`. A non-zero count is the
/// durable proof that the round's tested work already landed on `main`: the spec PR
/// is squash-merged at `testing → audit`, and the repo's `delete_branch_on_merge`
/// then removes the head branch. It distinguishes a legitimate POST-MERGE restart
/// (the branch is gone because the merge deleted it) from a genuinely LOST branch
/// (no branch AND no merged PR — the work is nowhere).
///
/// **TRI-STATE (#3241).** An unreadable `gh` payload is NOT "no merged PR": it is
/// the same failure-vs-zero conflation one layer in. `serde_json` returning `Err`
/// was routed through `.ok()` → `.unwrap_or(0)`, so a garbled/truncated response
/// read as a confident zero and every caller took the not-merged arm. A parse
/// failure is a measurement failure and is reported as `Unknown`, naming what was
/// unparseable. A hard `gh` failure (non-zero exit, no output) propagates as `Err`
/// — it was never swallowed here and must stay loud.
fn merged_spec_pr_count(issue: u32) -> anyhow::Result<Measured<usize>> {
    let head = format!("spec/{}", issue);
    let out = run_gh(&["pr", "list", "--head", &head, "--state", "merged", "--json", "number"])?;
    let parsed = serde_json::from_str::<serde_json::Value>(&out);
    let Ok(v) = parsed else {
        return Ok(Measured::Unknown(format!(
            "could not read the merged spec PR list for `{}` (`gh pr list` returned an unparseable payload): {}",
            head,
            summarise_payload(&out)
        )));
    };
    match v.as_array() {
        Some(a) => Ok(Measured::Known(a.len())),
        None => Ok(Measured::Unknown(format!(
            "could not read the merged spec PR list for `{}` (`gh pr list` returned JSON that is not an array): {}",
            head,
            summarise_payload(&out)
        ))),
    }
}

/// The head commit (`headRefOid`) of the MERGED spec PR whose head is
/// `spec/<issue>` — gh's durable record of the branch's last published tip.
///
/// This is the anchor the close/reach guard falls back to when the local
/// `spec/<N>` ref no longer resolves: `prune` deletes it once the squash merge
/// removed its remote counterpart, so re-reading the ref at `close-issue` time
/// found nothing and compared the verdict's `Tested commit:` against an empty
/// string (#3197: `BLOCKED: … is not the intended served commit ()`). `None` when
/// no merged PR records the tip (an unmerged/lost branch) or the read fails.
fn merged_spec_pr_head(issue: u32) -> Option<String> {
    let head = format!("spec/{}", issue);
    let out = run_gh(&["pr", "list", "--head", &head, "--state", "merged", "--json", "number,headRefOid"]).ok()?;
    serde_json::from_str::<serde_json::Value>(&out).ok()?
        .as_array()?
        .iter()
        .find_map(|p| p.get("headRefOid").and_then(|v| v.as_str()))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Commits reachable from `spec/<issue>` but not from `main` — TRI-STATE (#3241).
///
/// Shared by the implementation exit guard, the `→ testing` spec-PR side-effect and
/// the orchestrator snapshot, so all three read ONE signal.
///
/// Each of the four steps can fail for a DIFFERENT reason and the operator must be
/// told which: a transient fetch blip, a branch that does not exist, and a
/// `rev-list` that could not run are not the same fact, and none of them is
/// "0 commits ahead". The closure below therefore names the step in the message
/// instead of collapsing every failure to `None` — which `unwrap_or(0)` then read
/// as the confident "the developer must push" arm (observed live on #3241: the same
/// context block printed `Spec branch ahead: 3`, an immediate retry succeeded, and
/// the remedy the refusal named would have burned a whole round on a finished
/// branch).
fn spec_branch_ahead(issue: u32) -> Measured<u64> {
    let branch = format!("spec/{}", issue);
    // A fetch whose failure stderr says the REF DOES NOT EXIST is a COMPLETE
    // measurement, not a failed one: "zero commits on a branch that does not exist"
    // is a true fact, and BOTH the pre-creation state (`git fetch origin spec/N`
    // before `ensure_spec_branch` has ever run) and a deleted head report it this
    // way. Treating it as Unknown would answer a definite absence with "could not
    // measure — retry", which is the same class of misdiagnosis this fix removes,
    // only in the other direction. Only a TRANSIENT failure (transport, auth,
    // timeout) stays Unknown.
    enum FetchStep {
        Ok,
        /// The ref genuinely does not exist on origin — a known absence.
        Absent,
        /// The read itself failed — the measurement is unknown.
        Failed(String),
    }
    let fetch_step = |what: &str| -> FetchStep {
        match run_cmd("git", &["fetch", "origin", what]) {
            Ok(_) => FetchStep::Ok,
            Err(e) => {
                let msg = e.to_string();
                if msg.contains("couldn't find remote ref") || msg.contains("could not find remote ref") {
                    FetchStep::Absent
                } else {
                    FetchStep::Failed(format!(
                        "could not fetch `origin/{}` (a `git fetch` failed): {}", what, msg
                    ))
                }
            }
        }
    };
    match fetch_step("main") {
        FetchStep::Ok => {}
        // `origin/main` should always exist; if it does not, the trunk itself is
        // unreadable — that is never "0 commits ahead" of it.
        FetchStep::Absent => {
            return Measured::Unknown(
                "could not fetch `origin/main` (it does not exist on origin — the trunk is unreadable)".to_string(),
            )
        }
        FetchStep::Failed(why) => return Measured::Unknown(why),
    }
    match fetch_step(&branch) {
        // DEFINITE ABSENCE: the branch carries no commits beyond main. Known, not unknown.
        FetchStep::Absent => return Measured::Known(0),
        FetchStep::Failed(why) => return Measured::Unknown(why),
        FetchStep::Ok => {}
    }
    let out = match run_cmd("git", &["rev-list", "--count", "origin/main..FETCH_HEAD"]) {
        Ok(o) => o,
        Err(e) => {
            return Measured::Unknown(format!(
                "could not count the commits on `{}` beyond `main` (`git rev-list` failed): {}",
                branch, e
            ))
        }
    };
    match out.trim().parse::<u64>() {
        Ok(n) => Measured::Known(n),
        Err(_) => Measured::Unknown(format!(
            "could not read the commit count for `{}` (`git rev-list --count` returned {})",
            branch,
            summarise_payload(&out)
        )),
    }
}

// ── Trunk-write bypass detector ──────────────────────────────────────────────
//
// **The defect this instruments.** On 2026-11-27/28 seven commits reached `main`
// as direct hand-commits — `chore(permissions):`, `docs(pipeline):`, `fix(security):`,
// `chore(pipeline):` — each with a locally-true justification ("it'll be lost",
// "it's blocking a round", "it's security"). Every one bypassed the single-writer
// discipline (principle 2), each made the NEXT spec's base staler, the root went
// non-compiling with nothing surfacing it, and `maint-pr` swept another spec's work.
// **No gate detected any of it**: `git grep` over this file found no reference to
// trunk commits at all. The pattern was the defect, not any single commit.
//
// **What this counts.** Commits reachable from the trunk whose SUBJECT is not the
// shape a squash-merged pull request produces. A squash merge replaces the branch's
// history with ONE commit, and GitHub suffixes its subject with the PR reference:
// `… (#3264)` / `Spec #3243: maintenance sync (#3265)`. A commit WITHOUT that
// suffix did not arrive through a PR — it was written onto the trunk directly.
//
// **The boundary, stated rather than implied (this detects ACCIDENT, not EVASION).**
// An author who titles their commit `docs(x): y (#1234)` makes it indistinguishable
// from a squash merge, and this detector will not see it. That is a deliberate
// design limit, *not* an overclaim: the observed failure was an agent taking a
// locally-justified shortcut, and a shortcut announces itself in a commit subject a
// human can read. An adversary who spoofs the suffix is outside this instrument's
// reach, and the compensating control for that is the permission layer — a role that
// cannot `git push` the trunk at all leaves the spoof unavailable, which is why the
// grant audit (`permissions.md` §trunk) is the primary defence and this is the
// symptom-watcher beside it.
//
// **It does NOT forbid direct commits, and must not.** A hotfix, a credential
// rotation, and a human's own deliberate change are all legitimate trunk commits,
// and a guard that cannot tell them from a bypass would be disabled the first time
// it blocked something lawful. So this predicate produces a MEASUREMENT and names
// the commits; it reddens no gate. The only two sanctioned NON-PR trunk writers the
// machine itself performs are modelled as expected shapes — see
// `trunk_commit_is_sanctioned` — and everything else is reported for a human to
// judge with the evidence in hand.
//
// **TRI-STATE (G-523).** An unreadable `git log` is `Unknown`, never `Known(0)`.
// "No bypass happened" and "I could not read the trunk" are different facts, and a
// detector that reported the second as the first would be a confident clean bill
// purchased with an empty reading — the exact G-524 failure.

/// How far back the bypass window reaches. Six hours is wide enough to catch a
/// working session's shortcuts and narrow enough that a legitimate one-off (a
/// hotfix, a rotation) does not sit in the report for days.
const TRUNK_BYPASS_WINDOW_HOURS: u64 = 6;

/// The expected location of the trunk's remote-tracking ref. The window is measured
/// against `origin/main` (what actually landed), never the local `main`, because the
/// serving checkout is usually on `spec/<N>` and its local `main` can lag.
const TRUNK_REF: &str = "origin/main";

/// `… (#1234)` — the suffix GitHub appends to a squash-merged PR's subject. Anchored
/// at end-of-line so a bare `#1234` mid-subject (an issue reference in prose) does
/// not read as a merge marker: a squash merge's reference is always the trailing
/// token. `[0-9]+` only — a `(#abc)` is not a squash merge.
fn subject_is_pr_squash(subject: &str) -> bool {
    let s = subject.trim_end();
    if !s.ends_with(')') { return false; }
    let Some(open) = s.rfind(" (#") else { return false; };
    let inner = &s[open + 3..s.len() - 1];
    !inner.is_empty() && inner.chars().all(|c| c.is_ascii_digit())
}

/// The machine's OWN non-PR trunk commit shapes.
///
/// `tests-commit` persists a feature suite to `main` through the Contents API — one
/// commit per file, subject `tests(<feature>): update <path>`. That is a sanctioned
/// direct trunk write (the suite must be on `main` before `spec/<N>` exists), so it
/// is modelled here rather than reported as a bypass. Matching is the exact prefix
/// the machine emits, so a hand-written `tests(x): …` is still reported: this is an
/// allowlist of the machine's own writer, not a family exemption.
fn trunk_commit_is_sanctioned(subject: &str) -> bool {
    let s = subject.trim_end();
    s.starts_with("tests(") && s.contains("): update ")
}

/// One trunk commit that did not arrive through a squash-merged pull request.
#[derive(Debug, Clone)]
struct TrunkBypassCommit {
    short: String,
    author: String,
    subject: String,
}

/// Count the trunk commits in the window that are NOT a squash-merged PR and NOT one
/// of the machine's sanctioned writes. See the module note above for the boundary.
///
/// A commit carrying NO subject at all (an empty `%s`, e.g. a merge commit with no
/// message) cannot be shown to be a squash merge, so it is REPORTED rather than
/// silently dropped — the fail-closed direction for a detector.
fn trunk_bypass_commits(hours: u64) -> Measured<Vec<TrunkBypassCommit>> {
    // A bounded `--since` window keeps the read linear, and `%h|%an|%s` is a shape
    // this machine controls end to end. Note the separator is a character that
    // cannot occur in a git author name or subject: `|` is legal in a subject, so
    // the split below takes the FIRST two fields and keeps the remainder whole
    // rather than assuming exactly three.
    let since = format!("--since={} hours ago", hours);
    let out = match run_cmd("git", &["log", TRUNK_REF, &since, "--format=%h|%an|%s"]) {
        Ok(o) => o,
        Err(e) => {
            return Measured::Unknown(format!(
                "could not read the trunk's commit log (`git log {} {}` failed): {}",
                TRUNK_REF, since, e
            ))
        }
    };
    let mut found: Vec<TrunkBypassCommit> = Vec::new();
    for line in out.lines() {
        let line = line.trim_end_matches(['\r', '\n']);
        if line.trim().is_empty() { continue; }
        let mut parts = line.splitn(3, '|');
        let short = parts.next().unwrap_or("").trim().to_string();
        let author = parts.next().unwrap_or("").trim().to_string();
        let Some(subject) = parts.next() else {
            // A line that does not carry the three fields is an UNPARSEABLE record,
            // not a clean one: report it rather than count it as compliant.
            found.push(TrunkBypassCommit {
                short: if short.is_empty() { "<unparsed>".into() } else { short },
                author,
                subject: "<unparseable log line>".into(),
            });
            continue;
        };
        // Strip a leading UTF-8 BOM: the subjects in this repo are stored with one on
        // at least one writer's path (`﻿chore(pipeline): …`), and a BOM left on the
        // front would make a squash-merge test read a clean subject as a bypass.
        let subject = subject.trim_start_matches('\u{feff}').trim().to_string();
        if subject_is_pr_squash(&subject) || trunk_commit_is_sanctioned(&subject) {
            continue;
        }
        found.push(TrunkBypassCommit { short, author, subject });
    }
    Measured::Known(found)
}

/// Render the bypass set as one line for the context block / health report. The
/// MEASUREMENT FAILURE is rendered distinctly from a clean zero — the whole point of
/// the `Measured` carrier.
fn trunk_bypass_text(hours: u64, measured: &Measured<Vec<TrunkBypassCommit>>) -> String {
    match measured {
        Measured::Unknown(why) => format!("unknown ({})", why),
        Measured::Known(v) if v.is_empty() => format!("none in the last {}h", hours),
        Measured::Known(v) => {
            let mut s = format!(
                "{} commit(s) in the last {}h did NOT arrive through a squash-merged PR — this detects ACCIDENTAL bypass, not evasion (a spoofed `(#N)` suffix is invisible):",
                v.len(), hours
            );
            for c in v.iter().take(5) {
                s.push_str(&format!(" [{} {} — {}]", c.short, c.author, c.subject));
            }
            if v.len() > 5 {
                s.push_str(&format!(" … (+{} more)", v.len() - 5));
            }
            s
        }
    }
}

/// Recreate `spec/<issue>` AT `origin/main` for a POST-MERGE restart. The spec PR
/// already squash-merged and `delete_branch_on_merge` removed the head, so the
/// restart has no branch to test — but the tree it must test IS `main`'s tree (a
/// squash merge makes the tested tip tree-equal to main).
///
/// **G-421 (descent):** the recreated branch MUST descend from `origin/main`.
/// Seeding from a stale round tip re-creates a non-descendant branch whose next PR
/// lists the whole previous round as additions (observed #3117 round 2). The local
/// ref is therefore MOVED onto `origin/main` — via `update-ref` (plumbing), because
/// the post-audit doc-sync leaves the repo root checked out ON `spec/<N>`, where
/// `git branch -f` refuses to move the current branch. `update-ref` touches no
/// worktree and no index (G-038: never `git checkout -b` — the tree can be dirty
/// from planner-seeded suites), and because a squash merge leaves the trees equal,
/// the served files still match the new HEAD.
fn recreate_spec_branch_from_main(issue: u32) -> anyhow::Result<()> {
    let branch = format!("spec/{}", issue);
    run_cmd("git", &["fetch", "origin", "main"])?;
    let local_exists = run_cmd("git", &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{}", branch)]).is_ok();
    if local_exists {
        run_cmd("git", &["update-ref", &format!("refs/heads/{}", branch), "origin/main"])?;
    } else {
        run_cmd("git", &["branch", &branch, "origin/main"])?;
    }
    // The remote head is known ABSENT on this path (`maybe_recreate_merged_spec_branch`
    // only calls us when `remote_branch_state` reported it absent), so this is a
    // plain create — no force-push is needed on a delivery branch.
    run_cmd("git", &["push", "-u", "origin", &branch])?;
    // Refresh the remote-tracking ref so `origin/spec/<N>` (the base every
    // worktree/`resolve_base` reads) points at the recreated tip immediately.
    let _ = run_cmd("git", &["fetch", "origin", &branch]);
    Ok(())
}

/// The POST-MERGE restart path for `→ testing`: when `spec/<N>` is gone from origin
/// BUT a merged spec PR proves the tested work landed on `main`, recreate the
/// branch from `origin/main` and report a NO-PR round. Returns a note only when it
/// ACTED; a no-op (`None`) in every other state, so callers keep their normal
/// behaviour (a first `→ testing` still creates the branch and opens the PR).
///
/// **Why no PR:** after a SQUASH merge the branch content IS `main`, so `gh pr
/// create` can never succeed (`No commits between main and spec/<N>`) and there is
/// nothing left to merge. The restart tests the merged tree on a fresh branch. The
/// action is recorded as a `spec-branch.recreated` event so the Orchestrator and
/// the Auditor can see the round is PR-less.
fn maybe_recreate_merged_spec_branch(issue: u32) -> anyhow::Result<Option<String>> {
    let head = format!("spec/{}", issue);
    // Both shown predicates are MEASURED, not booleans (#3241). Neither may fall
    // into a semantic arm on an unreadable value: this function's `None` return
    // means "nothing to do — keep the caller's normal behaviour", so an unknown
    // read as `false` here would silently assert "the branch is present" and
    // "no merged PR", which is the LOST-branch arm asserted from no measurement.
    // Fail CLOSED with the failed step named.
    let branch_present = remote_branch_state(&head).or_fail(&format!(
        "cannot decide the post-merge recreate for `{}`", head))?;
    if branch_present {
        return Ok(None);
    }
    let merged = merged_spec_pr_count(issue)?.or_fail(&format!(
        "cannot decide whether `{}` was already merged", head))?;
    if merged == 0 {
        return Ok(None);
    }
    recreate_spec_branch_from_main(issue)?;
    append_event_attrs(
        issue,
        "spec-branch.recreated",
        "orchestrator",
        "testing",
        "success",
        &format!("recreated {} from origin/main; no spec PR opened (already merged)", head),
        &[("branch", head.as_str()), ("base", "origin/main"), ("pr", "none"), ("reason", "already-merged")],
    )?;
    println!(
        "SPEC BRANCH RECREATED from origin/main; no spec PR opened (already merged — nothing to merge): {} — re-serve the root at the recreated tip (G-032) before the tester runs",
        head
    );
    Ok(Some(format!("spec branch `{}` recreated from origin/main (NO-PR round — the spec PR already merged)", head)))
}

/// Transition side-effect: ensure the spec integration branch `spec/<issue>` exists
/// on origin (created from `main`). Idempotent. Returns a note if it created it.
fn ensure_spec_branch(issue: u32) -> anyhow::Result<Option<String>> {
    let branch = format!("spec/{}", issue);
    // MEASURED (#3241): "absent" here means the machine CREATES the branch and
    // pushes it. A read failure reported as "absent" would re-create a branch that
    // already exists and carries the round's work — so name the unknown and stop.
    let exists = remote_branch_state(&branch)
        .or_fail(&format!("cannot decide whether `{}` exists on origin", branch))?;
    if exists {
        return Ok(None);
    }
    let local_exists = run_cmd("git", &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{}", branch)]).is_ok();
    if local_exists {
        // G-421 (descent): the ONLY way a local `spec/<N>` exists while its remote
        // counterpart is gone is a previous round whose branch was deleted — a
        // merged spec PR (`delete_branch_on_merge`) or `prune`. Pushing that stale
        // ref re-creates a NON-descendant branch whose next PR lists the whole
        // previous round as additions (observed #3117 round 2). Reseed it onto
        // `origin/main` in that case: the round's work already landed (squash merge),
        // and any local commits it carries are not this round's delivery. A ref that
        // is merely contained in / tree-equal to `origin/main` is equally safe to
        // reseed. Only a branch whose round NEVER merged keeps its local commits —
        // that is genuine unpushed work and the pre-fix behaviour is preserved.
        // The merged-PR fact is MEASURED (#3241). It is a term of a decision that
        // chooses what gets PUSHED, so an unknown read as "not merged" is not safe
        // in either direction: it keeps commits that may be an already-merged
        // round (the G-421 non-descendant push below) while the git checks that
        // would catch it can themselves fail on the same transient. Name the
        // unknown and fail closed — the operator retries, no wrong ref lands.
        let merged_pr = merged_spec_pr_count(issue)?
            .or_fail(&format!("cannot decide how to reseed the stale local `{}`", branch))?
            > 0;
        let _ = run_cmd("git", &["fetch", "origin", "main"]);
        let already_in_main = merged_pr
            || run_cmd("git", &["merge-base", "--is-ancestor", &branch, "origin/main"]).is_ok()
            || run_cmd("git", &["diff", "--quiet", &branch, "origin/main"]).is_ok();
        if already_in_main {
            run_cmd("git", &["update-ref", &format!("refs/heads/{}", branch), "origin/main"])?;
            println!("SPEC BRANCH RESEEDED onto origin/main (the stale local ref held an already-merged round): {}", branch);
        }
    } else {
        // Fork from origin/main, not the local main ref: `persist_tests` (the
        // tests-commit side-effect) writes the QA-seeded suite to origin/main via
        // the GitHub Contents API, which does NOT advance the LOCAL main ref. A
        // fork from local main would carry a STALE `.opencode/tests/**` (G-038)
        // and make the spec PR conflict at merge time. Fetch first so origin/main
        // is at the post-tests-commit tip, then branch from it (G-032 idiom).
        //
        // Create the ref WITHOUT checking it out. The planners seed the suite
        // files into the main WORKING TREE, so after `persist_tests` pushes them to
        // origin/main the worktree is still dirty with those now-persisted files
        // while the local main ref lags. `git checkout -b` would abort with "local
        // changes would be overwritten" and fail the whole transition (observed
        // #2852). `git branch` touches no worktree, so the ref is created cleanly
        // regardless of local dirt; the main worktree is deliberately never reset
        // here (the machine must not discard uncommitted work).
        let _ = run_cmd("git", &["fetch", "origin", "main"]);
        run_cmd("git", &["branch", &branch, "origin/main"])?;
    }
    run_cmd("git", &["push", "-u", "origin", &branch])?;
    // The main worktree is already on `main` (the ref was created, never checked
    // out), so the spec branch stays free for a linked developer worktree — git
    // allows one worktree per branch.
    let _ = run_cmd("git", &["checkout", "main"]);
    println!("SPEC BRANCH CREATED: {}", branch);
    Ok(Some(format!("spec branch `{}` created", branch)))
}

/// Transition side-effect: ensure an open spec PR (`spec/<issue>` → `main`) exists.
/// Idempotent — skips if one is already open. Title/body default from the issue.
/// Returns a note if it created one.
///
/// **Post-merge restart (`post-audit → testing` after the spec PR merged):** the
/// head branch was deleted by `delete_branch_on_merge`, so there is nothing to open
/// a PR from and — after a squash merge — nothing left to merge (`No commits
/// between main and spec/<N>`). The branch is recreated from `origin/main`
/// (`maybe_recreate_merged_spec_branch`) and the round is a NO-PR round. If the
/// branch is GONE and no merged PR records the work, the transition fails CLOSED
/// rather than inventing a branch whose PR would show nothing or replay stale work.
fn ensure_spec_pr(issue: u32) -> anyhow::Result<Option<String>> {
    let head = format!("spec/{}", issue);
    let open_out = run_gh(&["pr", "list", "--head", &head, "--state", "open", "--json", "number"])?;
    // MEASURED (#3241): an unreadable open-PR list read as 0 asserts "no open spec
    // PR" and makes the machine open a SECOND one — the duplicate-delivery artefact
    // `ensure_spec_pr_merged` refuses to merge. Fail closed, naming the payload.
    let open_count = match serde_json::from_str::<serde_json::Value>(&open_out) {
        Ok(v) => match v.as_array() {
            Some(a) => a.len(),
            None => anyhow::bail!(
                "cannot read the open spec PR list for `{}` (`gh pr list` returned JSON that is not an array): {} — refusing to open a spec PR on an unreadable state",
                head, summarise_payload(&open_out)
            ),
        },
        Err(_) => anyhow::bail!(
            "cannot read the open spec PR list for `{}` (`gh pr list` returned an unparseable payload): {} — refusing to open a spec PR on an unreadable state",
            head, summarise_payload(&open_out)
        ),
    };
    if open_count > 0 {
        return Ok(None);
    }
    // POST-MERGE RESTART: recreate the deleted head branch from origin/main and open
    // NO PR (see the doc above). Idempotent — a no-op once the branch exists again.
    if let Some(note) = maybe_recreate_merged_spec_branch(issue)? {
        return Ok(Some(note));
    }
    // FOUR-ARM decision (#3241). The branch did not exist before that call, so it
    // exists now only if the merge recreate just ran (which returned early) — i.e.
    // it is still absent here unless an unrelated push landed meanwhile.
    //
    //   ahead > 0                      → open the spec PR
    //   ahead == 0 + merged PR         → NO-PR round (already merged)
    //   ahead == 0 + branch absent     → genuinely LOST branch (fail CLOSED)
    //   ahead == 0 + branch present    → nothing to deliver (fail CLOSED)
    //   ahead UNKNOWN, or merged UNKNOWN, or absence UNKNOWN
    //                                  → MEASUREMENT ERROR (fail CLOSED)
    //
    // The fourth arm is the one this fix exists for. Both measured terms feed the
    // SAME decision, so BOTH must be resolved before any semantic arm is taken: an
    // unknown joined to an arm it never reached is how a transient `git fetch` blip
    // was reported as "the developer must push" — a confident, role-accusing
    // diagnosis whose remedy would have burned a full round on a finished branch.
    // An unknown is NEVER a semantic state; it is reported as what it is: a failure
    // to measure, naming the failed step.
    let ahead = spec_branch_ahead(issue).or_fail(
        &format!("cannot decide the delivery state of `{}`", head))?;
    if ahead == 0 {
        let merged = merged_spec_pr_count(issue)?.or_fail(
            &format!("cannot decide whether `{}` was already merged", head))?;
        if merged > 0 {
            println!(
                "SPEC PR SKIPPED: {} has no commits beyond main (the spec PR already merged) — this is a NO-PR round; re-serve the root at the branch tip (G-032) before the tester runs",
                head
            );
            return Ok(Some(format!("spec PR skipped: `{}` carries no commits beyond main (NO-PR round — already merged)", head)));
        }
        let branch_present = remote_branch_state(&head).or_fail(
            &format!("cannot decide whether `{}` is missing on origin", head))?;
        if !branch_present {
            anyhow::bail!(
                "spec branch `{}` is missing on origin and no merged spec PR records the tested work — refusing to open a spec PR (creating a branch here would make the PR show nothing or replay stale work). Restart to implementation (`transition post-audit → implementation`) so `{}` is recreated from origin/main, or record the spec merge first",
                head, head
            );
        }
        anyhow::bail!(
            "spec branch `{}` has no commits beyond main and no merged spec PR — there is no round work to deliver (the developer must push before `implementation → testing`)",
            head
        );
    }
    let title = get_issue(issue)?
        .map(|i| i.title)
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| format!("Spec #{}", issue));
    let body = format!("#{}\n\n`{}` → `main`. All sub-issues are on the spec integration branch.", issue, head);
    let out = run_gh(&["pr", "create", "--base", "main", "--head", &head, "--title", &title, "--body", &body])?;
    println!("SPEC PR CREATED: {}", out);
    Ok(Some(format!("spec PR created: {}", out)))
}

/// Transition side-effect (`testing → audit`): merge the spec PR once the tester
/// passed. Idempotent — no open PR (already merged) is a no-op. The branch is
/// always kept so evidence URLs keep rendering. Returns a note if it merged one.
fn ensure_spec_pr_merged(issue: u32) -> anyhow::Result<Option<String>> {
    let head = format!("spec/{}", issue);
    let open_out = run_gh(&["pr", "list", "--head", &head, "--state", "open", "--json", "number"])?;
    // MEASURED (#3241, beyond the brief's five): an unreadable list read as EMPTY
    // asserts "no open PR", i.e. "already merged", and the `→ audit` leg returns
    // Ok(None) WITHOUT merging — a round silently reaches audit with its work
    // unmerged. That is the same failure-vs-zero conflation on a SEMANTIC arm (the
    // empty list here means "already merged", not "nothing to do"), so the parse
    // failure is named and fails the leg closed instead of asserting a merge.
    let numbers: Vec<String> = match serde_json::from_str::<serde_json::Value>(&open_out) {
        Ok(v) => match v.as_array() {
            Some(a) => a.iter().filter_map(|e| e["number"].as_u64().map(|n| n.to_string())).collect(),
            None => anyhow::bail!(
                "cannot read the open spec PR list for `{}` (`gh pr list` returned JSON that is not an array): {} — refusing to treat an unreadable state as 'already merged'",
                head, summarise_payload(&open_out)
            ),
        },
        Err(_) => anyhow::bail!(
            "cannot read the open spec PR list for `{}` (`gh pr list` returned an unparseable payload): {} — refusing to treat an unreadable state as 'already merged'",
            head, summarise_payload(&open_out)
        ),
    };
    if numbers.len() > 1 {
        // No-PR means "already merged", but duplicate PRs are a hard anomaly — the
        // delivery artifact is ambiguous and one would never be merged. Fail the
        // transition CLOSED instead of warn-and-continue into audit (audit fix):
        // the human must close all but one PR before the spec can merge.
        append_event_attrs(issue, "guard.fired", "orchestrator", "audit", "blocked", &format!("duplicate spec PRs: {} open {} PRs (#{}); refusing to merge", numbers.len(), head, numbers.join(", #")), &[("guardId", "duplicate_spec_pr"), ("guardKey", "duplicate_spec_pr"), ("failureClass", "ambiguous_delivery_artifact"), ("site", "ensure_spec_pr_merged")])?;
        anyhow::bail!(
            "{} open {} PRs (#{}) — expected exactly one; close the duplicates before transitioning to audit",
            numbers.len(), head, numbers.join(", #")
        );
    }
    if numbers.is_empty() {
        return Ok(None);
    }
    let pr = &numbers[0];
    let (ok, reason) = pr_merge_guard(pr)?;
    if !ok {
        anyhow::bail!("cannot merge spec PR #{}: {}", pr, reason);
    }
    // This repo is squash-merge-only (merge commits and rebase are disabled), so
    // the spec PR must be squash-merged — `--merge` fails with "Merge commits are
    // not allowed on this repository."
    run_gh(&["pr", "merge", pr, "--squash"])?;
    println!("SPEC PR MERGED: #{}", pr);
    Ok(Some(format!("spec PR #{} merged", pr)))
}

/// The number of the OPEN spec PR for `spec/<issue>` (`None` when there is none).
fn open_spec_pr_number(issue: u32) -> Option<String> {
    let head = format!("spec/{}", issue);
    let out = run_gh(&["pr", "list", "--head", &head, "--state", "open", "--json", "number"]).ok()?;
    serde_json::from_str::<serde_json::Value>(&out).ok()?
        .as_array()?.first()?
        .get("number")?.as_u64()
        .map(|n| n.to_string())
}

/// A PR's `mergeable` state (`gh pr view <n> --json mergeable`): `MERGEABLE` /
/// `CONFLICTING` / `UNKNOWN` (GitHub computes it asynchronously). `None` when the
/// read fails — a missing/unknown value never fails a sync on its own.
fn pr_mergeable(pr: &str) -> Option<String> {
    let out = run_gh(&["pr", "view", pr, "--json", "mergeable"]).ok()?;
    serde_json::from_str::<serde_json::Value>(&out).ok()?
        .get("mergeable")?.as_str()
        .map(|s| s.to_string())
}

/// G-421 descent RE-CHECK (#3198): refuse to enter `testing` when the trunk
/// advanced under a live spec branch.
///
/// `ensure_spec_branch` enforces descent only at CREATION (a stale *local* ref is
/// reseeded onto `origin/main`). Nothing re-checked it afterwards, so a spec cut
/// before a trunk merge walked into a test round with a `CONFLICTING` spec PR
/// (#3198: `spec/3198` was cut from `main@696f5a6`; #3197 then rewrote the same
/// OpenCode doc passages, leaving PR #3205 `mergeable: CONFLICTING`). Refuse with a
/// pointer to `sync-spec-branch` — the machine action that merges the trunk in.
fn spec_branch_descends_from_main(issue: u32) -> anyhow::Result<()> {
    let branch = format!("spec/{}", issue);
    // MEASURED (#3241): `false` means "no branch — the post-merge recreate path owns
    // this", which SKIPS the descent check. An unreadable `ls-remote` reported as
    // "absent" therefore skips the guard silently — the #3198 shape (a stale branch
    // entering a round with a CONFLICTING PR) asserted from no measurement.
    let present = remote_branch_state(&branch)
        .or_fail(&format!("cannot decide whether `{}` exists on origin", branch))?;
    if !present {
        // No branch on origin: the post-merge restart path (`ensure_spec_pr` →
        // `maybe_recreate_merged_spec_branch`) owns the recreate-or-refuse decision.
        return Ok(());
    }
    let _ = run_cmd("git", &["fetch", "origin", "main"]);
    let _ = run_cmd("git", &["fetch", "origin", &branch]);
    run_cmd("git", &["merge-base", "--is-ancestor", "origin/main", &format!("origin/{}", branch)])
        .map(|_| ())
        .map_err(|_| anyhow::anyhow!(
            "`{}` does not descend from `origin/main` — the trunk advanced under the spec branch, so its PR is CONFLICTING (or will be). \
Run `rust-script .opencode/scripts/pipeline-state.rs --issue {} --agent orchestrator --action sync-spec-branch` \
(it merges origin/main into the branch and fails loudly on conflicts), then re-serve the root (G-032) and retry",
            branch, issue
        ))
}

/// `sync-spec-branch` (#3198): merge `origin/main` into `spec/<issue>` in a
/// throwaway detached worktree so the open spec PR becomes mergeable again.
///
/// **Why the machine runs git:** the resolution path was closed to every agent. The
/// developer is explicitly denied `git merge main*`/`git merge master*` (and
/// `git merge origin/main` falls to the catch-all deny); the Orchestrator holds no
/// `git checkout`/`git merge` at all; and permission grants are restart-inert, so a
/// sandbox edit cannot unblock the run that needs it. `playbooks/orchestrator.md`
/// step 6 still instructs the `fetch && merge && push` sync — this action is its
/// executable form, and it works in the run that found the problem.
///
/// **Contract:**
/// - orchestrator-gated by `actor_allowed`; legal only in `implementation`/`testing`
///   and in the gate phases `post-audit`/`cleanup` — the descent guard (G-421) now
///   also refuses at the `post-audit → cleanup` gate (M5), so the remedy must be
///   callable there;
/// - `spec/<N>` must exist on `origin` (a merged+deleted branch is the post-merge
///   recreate path, not a sync);
/// - the merge is a MERGE (`--no-ff -m …`, published history preserved — never a
///   rebase, never a force-push), performed in a DETACHED throwaway worktree so the
///   repo root's HEAD/index/working tree are never moved (the served tree keeps
///   serving);
/// - nothing is auto-resolved: on conflict the merge is ABORTED, the published ref is
///   asserted unchanged, and the action fails loudly naming the conflicted paths;
/// - on a clean merge it pushes `HEAD:spec/<N>`, verifies PR `mergeable` is no longer
///   `CONFLICTING`, records `spec-branch.synced` (`branch`/`main`/`tip`), and tells
///   the caller to re-serve the root (G-032) before the tester runs.
fn sync_spec_branch(issue: u32) -> anyhow::Result<()> {
    let branch = format!("spec/{}", issue);
    let phase = current_phase(issue)?;
    // M5: the branch-motion remedy must be reachable in EXACTLY the phases where
    // the descent guard can refuse. The G-421 guard now also fires at the
    // `post-audit → cleanup` gate (a PASS round skips the `→ testing` leg the
    // deferral assumed), so a refusal there must name a remedy the addressed actor
    // can actually run — i.e. this action must not be phase-gated out of the gate.
    if !matches!(phase, Phase::Implementation | Phase::Testing | Phase::PostAudit | Phase::Cleanup) {
        anyhow::bail!(
            "sync-spec-branch is only valid while the issue is in implementation, testing, post-audit or cleanup (it is in {})",
            phase.as_str()
        );
    }
    // MEASURED (#3241): "absent" here refuses with "nothing to sync". A read
    // failure reported as absent would tell the operator the branch is gone while
    // it is present — name the unknown instead of asserting an absence.
    let present = remote_branch_state(&branch)
        .or_fail(&format!("cannot decide whether `{}` exists on origin", branch))?;
    if !present {
        anyhow::bail!(
            "`{}` does not exist on origin — nothing to sync (a post-merge restart recreates it from origin/main)",
            branch
        );
    }
    run_cmd("git", &["fetch", "origin", "main"])?;
    run_cmd("git", &["fetch", "origin", &branch])?;
    let main_sha = run_cmd("git", &["rev-parse", "origin/main"])?.trim().to_string();
    let pre_tip = run_cmd("git", &["rev-parse", &format!("origin/{}", branch)])?.trim().to_string();
    if run_cmd("git", &["merge-base", "--is-ancestor", "origin/main", &format!("origin/{}", branch)]).is_ok() {
        println!(
            "SPEC BRANCH IN SYNC: `{}` already contains origin/main ({}) — nothing to merge",
            branch, short_sha(&main_sha)
        );
        return Ok(());
    }
    let root = project_root()?;
    let wt = root.join(".worktrees").join(format!("sync-{}-{}", issue, uuid::Uuid::new_v4()));
    let wt_str = wt.to_string_lossy().to_string();
    run_cmd("git", &["worktree", "add", "--detach", &wt_str, &format!("origin/{}", branch)])
        .map_err(|e| anyhow::anyhow!("cannot create the sync worktree at {}: {}", wt_str, e))?;

    let merge_msg = format!("merge origin/main into {}", branch);
    let merge = run_git_in(&wt, &["merge", "--no-ff", "-m", &merge_msg, "origin/main"]);
    if let Err(e) = merge {
        // A machine must never invent a resolution: collect the unmerged paths,
        // abort, prove the published ref never moved, clean the worktree, and fail.
        let conflicted = run_git_in(&wt, &["diff", "--name-only", "--diff-filter=U"]).unwrap_or_default();
        let _ = run_git_in(&wt, &["merge", "--abort"]);
        let post_tip = run_cmd("git", &["rev-parse", &format!("origin/{}", branch)]).unwrap_or_default();
        let _ = remove_worktree_robust(&wt_str);
        if post_tip.trim() != pre_tip.trim() {
            anyhow::bail!(
                "sync ABORTED: the merge failed AND `origin/{}` moved ({} -> {}) — a human must inspect the branch before anything else runs",
                branch, short_sha(&pre_tip), short_sha(post_tip.trim())
            );
        }
        let paths: Vec<String> = conflicted.lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect();
        anyhow::bail!(
            "sync ABORTED — `{}` conflicts with origin/main ({}); the published branch is unchanged at {}. Conflicted path(s): {}. \
The machine never invents a conflict resolution: resolve these by hand on the spec branch, then re-run `--action sync-spec-branch` ({})",
            branch, short_sha(&main_sha), short_sha(&pre_tip),
            if paths.is_empty() {
                "(git reported a failed merge with no unmerged path list)".to_string()
            } else {
                paths.join(", ")
            },
            e
        );
    }

    let tip = run_git_in(&wt, &["rev-parse", "HEAD"]).map(|s| s.trim().to_string()).unwrap_or_default();
    run_git_in(&wt, &["push", "origin", &format!("HEAD:{}", branch)]).map_err(|e| {
        let _ = remove_worktree_robust(&wt_str);
        anyhow::anyhow!(
            "merged origin/main cleanly but pushing HEAD:{} failed: {} (the published branch is unchanged — nothing half-landed)",
            branch, e
        )
    })?;
    let _ = remove_worktree_robust(&wt_str);

    // Verify the PR actually became mergeable. A read failure or `UNKNOWN` (GitHub
    // computes mergeability asynchronously) is inconclusive, never fatal.
    if let Some(pr) = open_spec_pr_number(issue) {
        if let Some(state) = pr_mergeable(&pr) {
            if state.eq_ignore_ascii_case("CONFLICTING") {
                anyhow::bail!(
                    "merged origin/main into `{}` and pushed the new tip, but PR #{} still reports CONFLICTING — inspect it before the test round",
                    branch, pr
                );
            }
        }
    }
    append_event_attrs(
        issue,
        "spec-branch.synced",
        "orchestrator",
        phase.as_str(),
        "success",
        &format!("merged origin/main ({}) into {} -> tip {}", short_sha(&main_sha), branch, short_sha(&tip)),
        &[("branch", branch.as_str()), ("main", main_sha.as_str()), ("tip", tip.as_str())],
    )?;
    println!(
        "SPEC BRANCH SYNCED: merged origin/main ({}) into `{}` — new tip {}. Re-serve the root at this tip (G-032) before the tester runs: dev-env.ps1 -Action Up -Spec {}",
        short_sha(&main_sha), branch, short_sha(&tip), issue
    );
    Ok(())
}

/// Parse one `git status --porcelain` line into the path it names (v1 format:
/// `XY <path>`, or `XY <old> -> <new>` for a rename). Surrounding quotes from
/// git's path quoting are stripped; empty entries are ignored.
fn porcelain_path(line: &str) -> Option<String> {
    let l = line.trim_end();
    if l.len() < 4 {
        return None;
    }
    // Porcelain is `XY <path>` (path at byte 3). Defensive: a result whose leading
    // whitespace was trimmed (the #3145 runner bug) leaves the FIRST line as
    // `X <path>` — one column short — so if the separator is not at index 2, the path
    // starts at index 2. Without this a leading-` M` path parsed one byte long
    // (`.gitattributes` → `gitattributes`) and was silently mis-classified.
    //
    // The UNTRACKED shape (`?? path`) is the one place the two conventions collide:
    // the file is literally `?` + space, and the mock's trimmed variant `? path` is
    // the same bytes. Both must yield the WHOLE path — the canonical foreign-spec
    // artefact is a new, untracked file (#3243), so getting this wrong hides it.
    let start = if l.starts_with("??") {
        if l.as_bytes().get(2) == Some(&b' ') { 3 } else { 2 }
    } else if l.as_bytes().get(2) == Some(&b' ') {
        3
    } else {
        2
    };
    let rest = &l[start..];
    let path = match rest.find(" -> ") {
        Some(i) => &rest[i + 4..],
        None => rest,
    };
    let p = path.trim().trim_matches('"').trim();
    if p.is_empty() { None } else { Some(p.to_string()) }
}

/// The verdict on a dirty path for a `maint-pr` checkout: is writing the PR's base
/// (`origin/main`) over it lossless, and on which basis?
///
/// The hazard a `maint-pr` checkout poses is **content loss against the base it
/// writes**, not dirt against HEAD. The serving checkout stays on `spec/<N>`, which
/// can predate a human commit on `main`, so a path can be dirty against HEAD yet
/// byte-equal (EOL-insensitively) to the `origin/main` the checkout writes — the
/// #3145 false positive.
///
/// A checkout rewrites BOTH the worktree and the index; it loses nothing only when
/// each is either **what it will write** (`origin/main`) or **what is already
/// committed** (`HEAD`, recoverable). Expressed on the ONE predicate `align-root`
/// uses to call a dirty path **provably redundant** — `rev_content_matches`'s core,
/// `worktree_matches_rev` / `index_matches_rev` (EOL-insensitive) — the verdicts are:
///   - `HeadEqual` — worktree **and** index both equal `HEAD`: no uncommitted content
///     at all (the #3192 EOL-only / stat-only artefact); restored losslessly from HEAD.
///     This is the #3192 EOL exemption, **folded onto the same basis** as `BaseEqual`;
///   - `BaseEqual` — neither part would lose work: `(worktree == HEAD or origin/main)`
///     and `(index == HEAD or origin/main)`. The #3145 case (worktree == the base the
///     checkout writes, index still at HEAD) and the planning-time `tests-commit`
///     reconcile (index == the base) are both instances;
///   - `Real` — some part differs from BOTH `HEAD` and `origin/main`: real in-flight
///     work, never overwritten.
#[derive(PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
enum MaintDirty {
    BaseEqual,
    HeadEqual,
    Real,
}

fn classify_maint_dirty(dir: &std::path::Path, path: &str) -> MaintDirty {
    let wt_head = worktree_matches_rev(dir, "HEAD", path);
    let idx_head = index_matches_rev(dir, "HEAD", path);
    if wt_head && idx_head {
        return MaintDirty::HeadEqual;
    }
    let wt_base = worktree_matches_rev(dir, "origin/main", path);
    let idx_base = index_matches_rev(dir, "origin/main", path);
    // The WORKTREE picks the source revision — a reconcile must never write a revision
    // the on-disk content does not equal — and the index must hold nothing the write
    // would lose (it is at the base or at HEAD, recoverable). `.gitattributes` is the
    // exact case `wt_base && idx_head`: worktree == the base, index still at HEAD.
    if wt_base && (idx_base || idx_head) {
        return MaintDirty::BaseEqual;
    }
    MaintDirty::Real
}

/// True when `path`'s **working-tree** content equals `rev`'s copy (EOL-insensitive):
/// a checkout that writes `rev` over the worktree loses no worktree content. An
/// unreadable answer is `false` — callers treat "unknown" as real work (fail closed).
fn worktree_matches_rev(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    matches!(
        run_git_in(dir, &["diff", "--ignore-cr-at-eol", rev, "--", path]),
        Ok(out) if out.trim().is_empty()
    )
}

/// True when `path`'s **index** content equals `rev`'s copy (EOL-insensitive): a
/// checkout that rewrites the index with `rev` loses no staged content. Fail closed.
fn index_matches_rev(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    matches!(
        run_git_in(dir, &["diff", "--cached", "--ignore-cr-at-eol", rev, "--", path]),
        Ok(out) if out.trim().is_empty()
    )
}

/// True when `path`'s **uncommitted content equals `rev`'s copy** (EOL-insensitive),
/// so a checkout that writes `rev`'s copy over it would lose nothing. Both the
/// worktree and the index are compared: `git checkout` may refuse on either. An
/// unreadable or unresolvable answer is `false` — callers treat "unknown" as real
/// work (fail closed). The #3196-family contract `align-root` depends on.
fn rev_content_matches(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    worktree_matches_rev(dir, rev, path) && index_matches_rev(dir, rev, path)
}

/// The revision a **provably-lossless** dirty path is reconciled to before a switch:
/// the one its content already equals — `origin/main` for `BaseEqual`, `HEAD` for
/// `HeadEqual`. `Real` has no source (never reconciled). ONE mapping, driven by
/// `classify_maint_dirty`'s verdict (not a second, drift-prone branch).
fn reconcile_source(class: MaintDirty) -> Option<&'static str> {
    match class {
        MaintDirty::BaseEqual => Some("origin/main"),
        MaintDirty::HeadEqual => Some("HEAD"),
        MaintDirty::Real => None,
    }
}

/// Bring BOTH the index and the worktree of a provably-lossless dirty `path` to the
/// revision its content already equals, so `git checkout -B <branch> <base>` accepts
/// the switch. `git checkout` refuses a path that is modified against the current
/// branch and differs from the target **even when its worktree content already equals
/// the target** (a ` M` path: index at HEAD, worktree at the base) — the #3145 second
/// half; this reconcile clears git's own precondition for **every** such path,
/// including ones OUTSIDE the PR's committed set (e.g. `.gitattributes`).
///
/// **Never reconciles to a revision the content does not equal, and never fails
/// silently.** BEFORE the write the equality assertion is re-run with the SAME
/// predicate, judging **both** the worktree and the index and naming **both**
/// revisions considered (`HEAD` and `origin/main`); a failed assertion returns an
/// error naming the path, the expected revision and the actual diff, WITHOUT writing.
/// AFTER the write the index+worktree are verified to equal `source`. The reconcile is
/// content-neutral by construction (the content already equals `source`), so no work
/// is lost and it is NEVER written to a revision it does not equal — reconciling a
/// base-equal path to HEAD would silently disable the line-ending policy for this
/// checkout (#3145: invisible damage — no error, no diff in any artefact).
fn reconcile_lossless_path(dir: &std::path::Path, path: &str, class: MaintDirty) -> anyhow::Result<()> {
    let source = match reconcile_source(class) {
        Some(s) => s,
        None => return Ok(()),
    };
    // BEFORE the write — assert the content equals `source` on BOTH parts, naming both
    // revisions considered. The worktree must equal `source` (the on-disk content is
    // what the reconcile writes over); the index must be at `source` or at HEAD
    // (already committed), so the write loses nothing.
    let wt_head = worktree_matches_rev(dir, "HEAD", path);
    let idx_head = index_matches_rev(dir, "HEAD", path);
    let wt_base = worktree_matches_rev(dir, "origin/main", path);
    let idx_base = index_matches_rev(dir, "origin/main", path);
    let wt_src = if source == "HEAD" { wt_head } else { wt_base };
    let idx_src = if source == "HEAD" { idx_head } else { idx_base };
    if !(wt_src && (idx_src || idx_head)) {
        anyhow::bail!(
            "REFUSED to reconcile `{}` to `{}`: its content does not equal that revision. Considered `HEAD` [worktree={} index={}] and `origin/main` [worktree={} index={}]; actual diff vs `{}`: {}. A path is never reconciled to a revision its content does not equal.",
            path, source, wt_head, idx_head, wt_base, idx_base, source, diff_numstat(dir, source, path)
        );
    }
    // THE WRITE — restore index + worktree to `source` (content-neutral per the assertion).
    run_git_in(dir, &["checkout", source, "--", path])
        .map_err(|e| anyhow::anyhow!("reconcile `{}` to `{}` FAILED: {}", path, source, e))?;
    // AFTER the write — verify it took; a silent no-op is exactly what let
    // `.gitattributes` block the switch for three rounds (#3145).
    if !(worktree_matches_rev(dir, source, path) && index_matches_rev(dir, source, path)) {
        anyhow::bail!(
            "reconcile `{}` to `{}` DID NOT TAKE — the worktree/index still differ from `{}`: {}",
            path, source, source, diff_numstat(dir, source, path)
        );
    }
    Ok(())
}

/// The `--numstat` summary of `path` vs `rev`, for a reconcile failure message —
/// `added<TAB>deleted<TAB>path`, or `<no diff>` when empty/unreadable.
fn diff_numstat(dir: &std::path::Path, rev: &str, path: &str) -> String {
    run_git_in(dir, &["diff", "--numstat", rev, "--", path])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "<no diff>".to_string())
}

// ── Foreign-spec attribution (the two-spec sweep guard) ──────────────────────
//
// `maint-pr` stages dirty paths BY PATH, never by BRANCH AUTHORSHIP. Every prior
// guard on this action judges CONTENT LOSS (does the switch overwrite real work?),
// which is silent about OWNERSHIP: a path carrying another spec's unreviewed
// deliverable is not "work that would be lost", it is work that would be
// PUBLISHED. While a second spec holds the root lease (`align-root`), the serving
// checkout IS that spec's tree, so its artefacts are indistinguishable from the
// closing spec's post-audit edits — and this gate force-merges with `--admin`,
// skipping the required check. Three harms, in increasing severity:
//   1. unreviewed work lands on `main` before that spec's own audit;
//   2. the other spec's audit obligation is EMPTIED — its later merge is a no-op
//      over a diff that no longer contains the change it is owed (the G-521 class
//      one level up: the audit's subject delivered through another channel);
//   3. a doc can land describing code that exists only on the other branch
//      (`docs/ARCHITECTURE.md` naming a crate absent from `main`) — the
//      doc-before-code defect, arrived at by accident.
//
// Attribution is not a heuristic guess: it is read out of git. Two independent
// signals, cheapest and strongest first.
//
//   (1) BYTES. The file on disk is byte-identical to a blob carried by a live
//       spec branch's TIP, while differing from both `origin/main`'s copy and the
//       closing spec's own copy. Git cannot tell who edited a working-tree file,
//       but it can tell you the bytes are exactly someone's committed artifact.
//   (2) PRESENCE. The closing spec's tip does not carry the path at all, and a
//       live spec branch's tip does.
//
// **STATED LIMITS — the guard must not overclaim (an overclaiming guard is worse
// than one with a boundary):**
//   - Both signals are read from COMMITTED trees. A path that is on our own tip and
//     is not byte-identical to another landing branch's copy is not attributed by
//     this pass. Presence is per-PATH, not per-CONTENT: a path that exists on your
//     own tip is treated as yours whatever its bytes, which is why this pass is the
//     SECOND boundary and never the first — the declared-set gate below is what
//     bounds the landing set to this run's own work.
//   - A stash, another worktree, or a local-only branch that was never pushed is
//     invisible: git offers no committed evidence for it.
//   - When the closing spec's tip cannot be resolved (the routine post-audit state:
//     the squash merge + `delete_branch_on_merge` removed the head), every landing
//     path falls through to signal (2) — so a path present on any live landing
//     branch refuses. That is the fail-closed direction and it is deliberate.
//
// **NEITHER SIGNAL IS THE AUTHORSHIP RULE.** They can only say "these bytes are
// somebody's committed artifact" or "this path exists on someone else's tip". They
// cannot say "this run authored this dirty file". The positive claim that a path is
// THIS run's own post-audit work is `assert_declared_landing`, which requires the
// run to ENUMERATE what it is landing. This pass is the independent second opinion;
// the declaration is the boundary.
//
// The remedy is never a flag. A `--force`/`--ignore-ownership` switch would be a
// one-keystroke route to exactly the harm this exists to prevent, so the refusal
// names the paths, names the branch, and sends the caller back to the lease.

/// True when `path` is named by, or lives under, one of `set`'s entries. `PATHS`
/// mixes DIRECTORIES (`docs/agentic-pipeline`) with FILES (`opencode.json`), so
/// membership is prefix-aware — a basename compare would match
/// `apps/engine/opencode.json` and miss `.opencode/pipeline.json`.
fn path_in_set(path: &str, set: &[&str]) -> bool {
    set.iter().any(|e| *e == path || path.strip_prefix(e).map(|r| r.starts_with('/')).unwrap_or(false))
}

/// The LIVE landing branches other than our own, as full git revs
/// (`origin/<name>`), read from `git ls-remote --heads origin`.
///
/// **THE POPULATION IS BOTH NAMESPACES THE MACHINE CREATES** (`spec/*` and
/// `maint/*`). `maint/*` was previously invisible, and that gap is measurable in
/// the #3271 incident: the swept `pipeline-state.rs` / `test-scripts.ps1` deltas
/// had travelled through `maint/*` PRs (#3268) — a namespace this predicate never
/// looked at, so their committed bytes could never be attributed back to the branch
/// that published them. A scan that reads only half of the namespaces the machine
/// writes cannot answer "is this path some other landing's work?".
///
/// `own_spec` / `own_maint` are excluded because a failed attempt's own stale head
/// is not OTHER work — treating it as foreign would refuse this run's own paths.
///
/// **Tri-state by contract (#3241/G-523):** an unreadable listing is an `Err`
/// that NAMES the failed step, and **a listing with ZERO heads is an `Err` too**
/// (G-524). The attribution guard is a DECIDING caller, so neither "could not list
/// the branches" nor "the listing came back empty" may resolve to "no other work
/// exists" — that is precisely the arm that silently permits the sweep. A
/// successfully-read listing that contains heads but none of ours is a genuine
/// MEASURED EMPTY, and it says so.
///
/// The population is PRINTED on every call: a zero-denominator scan is
/// indistinguishable from a scan that visited nothing unless it names what it read.
fn live_landing_branches(own_spec: Option<&str>, own_maint: Option<&str>) -> anyhow::Result<Vec<String>> {
    let raw = run_cmd("git", &["ls-remote", "--heads", "origin"]).map_err(|e| {
        anyhow::anyhow!(
            "cannot attribute the working-tree change set: `git ls-remote --heads origin` failed, so the live landing branches are UNKNOWN — an unreadable listing must never read as `no other work exists`: {}",
            e
        )
    })?;
    let mut heads_total: usize = 0;
    let mut out: Vec<String> = Vec::new();
    for line in raw.lines() {
        let Some((_, refname)) = line.split_once('\t') else { continue };
        let Some(name) = refname.trim().strip_prefix("refs/heads/") else { continue };
        heads_total += 1;
        if own_spec.map(|o| o == name).unwrap_or(false) || own_maint.map(|o| o == name).unwrap_or(false) {
            continue;
        }
        if !(name.starts_with("spec/") || name.starts_with("maint/")) {
            continue;
        }
        let rev = format!("origin/{}", name);
        if !out.iter().any(|s| *s == rev) {
            out.push(rev);
        }
    }
    if heads_total == 0 {
        anyhow::bail!(
            "cannot attribute the working-tree change set: `git ls-remote --heads origin` exited successfully but returned ZERO heads, so the landing population is UNKNOWN. An EMPTY population is not evidence that no other work exists (G-524), and a zero-denominator scan must fail closed rather than report a clean sweep"
        );
    }
    out.sort();
    println!(
        "ATTRIBUTION population: {} remote head(s) visited; {} other landing branch(es) considered [spec/* + maint/*]{}{}",
        heads_total,
        out.len(),
        if out.is_empty() { " — measured EMPTY, not unreadable" } else { ": " },
        if out.is_empty() { String::new() } else { out.join(", ") }
    );
    Ok(out)
}

/// The closing spec's own tip — `origin/spec/<N>` when it is published (the
/// authoritative copy), else the local `spec/<N>` ref, else `None`.
///
/// `None` is the ROUTINE post-audit state, not an error: the spec PR is
/// squash-merged at `testing → audit` and `delete_branch_on_merge` removes the
/// head, so this spec's tree is already on `main` and no branch carries it any
/// more. Callers must therefore not treat `None` as "the spec carries nothing"
/// silently — see `attribute_landing_paths`.
fn closing_spec_tip(own: &str) -> Option<String> {
    for rev in [format!("origin/{}", own), own.to_string()] {
        if run_cmd("git", &["rev-parse", "--verify", &rev]).is_ok() {
            return Some(rev);
        }
    }
    None
}

/// Does `rev` carry a copy of `path`? (`git cat-file -e <rev>:<path>`.) A failure
/// is `false` — "absent" and "unreadable" collapse here on purpose, because the
/// caller's safety direction is the same for both (unproven ownership is not
/// evidence of ownership, and an absent path is not evidence of foreignness
/// either — the caller requires a POSITIVE foreign hit before refusing).
fn rev_has_path(root: &std::path::Path, rev: &str, path: &str) -> bool {
    run_git_in(root, &["cat-file", "-e", &format!("{}:{}", rev, path)]).is_ok()
}

/// The git blob id of `path`'s uncommitted bytes (`git hash-object`), or `None`
/// when the file cannot be read. Exact bytes, no EOL normalisation — an ownership
/// claim wants identity, and the lossless-checkout predicates
/// (`worktree_matches_rev`) deliberately stay EOL-insensitive because THERE the
/// question is whether content can be lost.
fn worktree_blob(root: &std::path::Path, path: &str) -> Option<String> {
    run_git_in(root, &["hash-object", "--", path])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// The blob id `rev` stores for `path` (`git rev-parse <rev>:<path>`), or `None`
/// when that revision does not carry the path.
fn rev_blob(root: &std::path::Path, rev: &str, path: &str) -> Option<String> {
    run_git_in(root, &["rev-parse", &format!("{}:{}", rev, path)])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Where a landing event is recorded. A SPEC landing belongs to its issue; a MACHINE
/// landing belongs to no spec, so it must reach the machine ledger instead of borrowing
/// a per-issue log (issue `0` is a harness fixture id — G1/G-540).
#[derive(Clone, Copy)]
enum EventSink {
    Issue(u32),
    Machine,
}

/// One writer for a landing event, resolving the sink (see `append_machine_event`).
fn append_landing_event(
    sink: EventSink,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    match sink {
        EventSink::Issue(n) => append_event_attrs(n, event_name, actor, phase, outcome, message, attrs),
        EventSink::Machine => append_machine_event(event_name, actor, phase, outcome, message, attrs),
    }
}

/// **The ownership gate.** Refuses to stage a path that belongs to another live
/// landing branch, NAMING the path and the branch it belongs to.
///
/// `landing` is exactly the set the PR would commit — the `Real`-classified dirty
/// paths under `PATHS` (plus untracked ones), because the provably-lossless paths
/// are reconciled to the revision their content already equals and therefore
/// contribute no change. Called BEFORE any reconcile or switch writes anything.
fn attribute_landing_paths(
    sink: EventSink,
    subject: &str,
    actor: &str,
    phase: &str,
    root: &std::path::Path,
    landing: &[String],
    own_spec: Option<&str>,
    own_maint: Option<&str>,
    declared: &[String],
) -> anyhow::Result<()> {
    if landing.is_empty() {
        return Ok(());
    }
    let live = live_landing_branches(own_spec, own_maint)?;
    let own_tip = own_spec.and_then(closing_spec_tip);
    let own_label = own_spec
        .map(|s| s.to_string())
        .or_else(|| own_maint.map(|m| m.to_string()))
        .unwrap_or_else(|| "<none>".to_string());
    // (path, [owner branch]) per signal, kept apart so the refusal can say WHY each
    // path was attributed — "byte-identical" and "absent from our tip" are
    // different evidence and a reader needs to know which was used.
    let mut byte_owners: Vec<(String, Vec<String>)> = Vec::new();
    let mut tip_owners: Vec<(String, Vec<String>)> = Vec::new();
    let mut unattributed: Vec<String> = Vec::new();
    for p in landing {
        let ours = own_tip.as_deref().and_then(|r| rev_blob(root, r, p));
        let wt = worktree_blob(root, p);
        // (1) BYTES — the on-disk bytes are another live branch's committed blob
        // verbatim, and are neither trunk content nor our own tip's copy.
        let mut hits: Vec<String> = Vec::new();
        if let Some(ref w) = wt {
            for s in &live {
                let Some(foreign) = rev_blob(root, s, p) else { continue };
                if foreign != *w {
                    continue;
                }
                if ours.as_deref() == Some(foreign.as_str()) {
                    continue;
                }
                if rev_blob(root, "origin/main", p).as_deref() == Some(foreign.as_str()) {
                    continue;
                }
                hits.push(s.clone());
            }
        }
        if !hits.is_empty() {
            byte_owners.push((p.clone(), hits));
            continue;
        }
        // (2) PRESENCE — our tip does not carry the path, a live branch's does.
        let on_own = own_tip.as_deref().map(|r| rev_has_path(root, r, p)).unwrap_or(false);
        if on_own {
            continue;
        }
        // A path the TRUNK already carries is present on EVERY branch: a branch stores
        // the WHOLE TREE, not its delta, so `git cat-file -e <rev>:<path>` is true for
        // every tracked path on every branch. Presence therefore says NOTHING about
        // ownership for a modified EXISTING file, and treating it as a hit attributes
        // every ordinary post-audit edit (a doc, `state-machine.md`, a script) to the
        // first stale `spec/*`/`maint/*` head in the queue. Only a path ABSENT from the
        // trunk and present on a live branch is a positive foreign hit. The byte arm
        // above already ran, so a trunk path still gets a real ownership verdict when
        // its bytes ARE another branch's committed copy; otherwise it falls through to
        // the DECLARATION arm, which is the correct disposition for an edited file the
        // run named.
        if rev_has_path(root, "origin/main", p) {
            continue;
        }
        let hits: Vec<String> = live.iter().filter(|s| rev_has_path(root, s, p)).cloned().collect();
        if hits.is_empty() {
            // (3) THE RUN'S OWN RECORD — the third attribution arm, and the only one
            // that can speak for NEW content. `landing` is bounded to what this run
            // DECLARED (`assert_declared_landing`), so "a record of this run names it"
            // is the positive claim for a path no branch carries. A path attributable
            // to NOTHING and named by NO record is not "probably ours": it is
            // unattributed, and it is REFUSED. This is the arm that used to `println!`
            // a NOTE and return `Ok(())` — the exact line that let three foreign files
            // ride #3271 onto `main` while the record said nothing was wrong.
            if declared.iter().any(|d| d == p) {
                continue;
            }
            unattributed.push(p.clone());
            continue;
        }
        tip_owners.push((p.clone(), hits));
    }
    if !unattributed.is_empty() {
        append_landing_event(
            sink,
            "staging.refused",
            actor,
            phase,
            "blocked",
            &format!(
                "refused to land {} UNATTRIBUTED path(s) for {}",
                unattributed.len(),
                subject
            ),
            &[
                ("paths", &unattributed.join(", ")),
                ("reason", "unattributed"),
            ],
        )?;
        anyhow::bail!(
            "REFUSED: {} path(s) in this landing are attributable to NO branch and are named by NO record of this run: {}.\n\
             Positive attribution is REQUIRED to land. A path participates only when (a) this run's own tip carries it, (b) the trunk carries it, or (c) a RECORD OF THIS RUN names it — the declared landing set (`--path`, or `.opencode/tmp/<issue>/staging-claim.txt`). Attribution could not answer for these paths, so they are not assumed to be ours: work belonging to a hand that is not a live `spec/*` (the Toolsmith, the Machinist, the human) is invisible to tip/byte attribution BY CONSTRUCTION, and treating that residual as ours is precisely how a foreign uncommitted file reaches `main`.\n\
             Remedy: if these paths ARE this run's own post-audit deliverable, DECLARE them (add each to the staging claim) and re-run; if they are another hand's work, leave them out of this landing and land them from their own reviewed PR. Nothing was staged, committed or pushed. REPORT the second case to the human — the operator owns the un-committed work no pipeline role may move.",
            unattributed.len(),
            unattributed.join(", ")
        );
    }
    if byte_owners.is_empty() && tip_owners.is_empty() {
        return Ok(());
    }
    let mut detail = String::new();
    for (p, owners) in &byte_owners {
        detail.push_str(&format!(
            "\n  - `{}` — its bytes are IDENTICAL to `{}`'s committed copy (and to neither `origin/main` nor this branch's own tip)",
            p,
            owners.join("`, `")
        ));
    }
    for (p, owners) in &tip_owners {
        detail.push_str(&format!(
            "\n  - `{}` — absent from `{}`, present on `{}`",
            p,
            own_tip.as_deref().unwrap_or(&own_label),
            owners.join("`, `")
        ));
    }
    let total = byte_owners.len() + tip_owners.len();
    // Record the DEFERRAL as its own fact (#3243): the landing set is not empty and
    // it is not this round's. Without this the later reader sees only "no changes",
    // which is the same absence-with-two-meanings shape this round's dispatch fix
    // removes one layer up. Append-only, before the bail — a refusal is an outcome
    // and must leave evidence it happened.
    let owners_flat: Vec<String> = byte_owners.iter().chain(tip_owners.iter())
        .flat_map(|(_, o)| o.iter().cloned())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();
    let landing_flat: Vec<String> = byte_owners.iter().chain(tip_owners.iter())
        .map(|(p, _)| p.clone())
        .collect();
    append_landing_event(
        sink,
        "staging.deferred",
        actor,
        phase,
        "blocked",
        &format!(
            "refused to land {} path(s) owned by {} into the SPEC MAINT PR for {}",
            landing_flat.len(),
            owners_flat.join(", "),
            subject
        ),
        &[
            ("paths", &landing_flat.join(", ")),
            ("owners", &owners_flat.join(", ")),
        ],
    )?;
    anyhow::bail!(
        "REFUSED: the landing for {} would carry {} path(s) belonging to ANOTHER live landing branch. Staging is BY PATH, not by branch authorship, so another hand's artefacts are indistinguishable from this round's post-audit edits until they are attributed:{}\n\
         Landing them would (a) publish that branch's UNREVIEWED deliverable on `main` before its own review, and (b) EMPTY that work's review obligation — its later merge becomes a no-op over a diff that no longer contains the change it is owed. Nothing was staged, committed or pushed.\n\
         Attribution is by TIP PRESENCE and BYTE IDENTITY over BOTH namespaces the machine creates (`spec/*` and `maint/*`), so its limits are real: presence is per-PATH (a path on our own tip is not attributed here whatever its bytes), and a stash / another worktree / an un-pushed branch carries no committed evidence at all. The DECLARED SET is the first boundary; this pass is the independent second opinion.\n\
         Remedy: nothing to move and nothing to force. The routine cause is the root leased to `{}` — wait for that round to end (its verdict posted, or its gate closed, which RELEASES the lease) and for the root to be back on its own branch, then re-run; or land these paths in their own round. REPORT this to the human.",
        subject,
        total,
        detail,
        tip_owners.iter().flat_map(|(_, o)| o.iter()).next().cloned()
            .or_else(|| byte_owners.iter().flat_map(|(_, o)| o.iter()).next().cloned())
            .unwrap_or_else(|| "another branch".to_string())
    );
}

// ── The DECLARED LANDING SET — the positive attribution arm ──────────────────
//
// Why a declaration and not a smarter predicate. `attribute_landing_paths` can read
// only what git committed: it can name an owner for bytes another branch carries, and
// it can name an owner for a path another branch's tip carries. Work belonging to a
// hand that is NOT a live `spec/*` — the Toolsmith, the Machinist, the human, an
// operator's uncommitted edit — has NO committed evidence anywhere, so it is
// invisible to both signals BY CONSTRUCTION and lands in the residual. The shipped
// code did the one thing the residual must never get: it printed a NOTE and returned
// `Ok(())`, and #3271 carried three foreign files that way.
//
// The repair is CLOSED-WORLD, not a wider search: the run STATES the path set it will
// land, and the gate proves set equality — nothing extra (no undeclared dirty path
// rides along) and nothing missing (no declared path silently fails to land). That
// makes "this run's own work" a positive claim the run must make, rather than an
// inference the machine must guess, and it turns a repository-wide attribution
// problem into a local set comparison.
//
// STATED LIMITS — do not overclaim:
//   - The declaration is a DECLARATION. It records what the run asserts it authored;
//     it is not proof of authorship. What it buys is that the assertion is explicit,
//     enumerable, and refusable — a run cannot sweep a path it never named.
//   - A run that declares a path it did not author is indistinguishable from one that
//     did, EXCEPT by the byte/tip arms above, which still refuse a path another live
//     branch owns. The two boundaries are independent on purpose.
//   - The set is compared against the working tree's dirt, so content already
//     committed to the branch does not appear. A re-run after the commit is a NO-OP
//     or a reconciliation, never a second landing.

/// The conventional per-issue claim, one repo-relative path per line. `#` starts a
/// comment; blank lines are ignored. Lives beside the round's other drafts so the
/// doc-sync step that authors the paths can also record them in one pass.
fn staging_claim_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("staging-claim.txt"))
}

/// One declared path, normalised for comparison: separators unified, `./` dropped,
/// surrounding whitespace trimmed. `None` for an empty entry. Absolute paths and any
/// entry containing a `..` segment are REJECTED (not silently rewritten) — a declared
/// path that can escape the repository is not a declared path.
fn normalize_declared_path(raw: &str) -> anyhow::Result<Option<String>> {
    let s = raw.trim();
    if s.is_empty() || s.starts_with('#') {
        return Ok(None);
    }
    let s = s.replace('\\', "/");
    let s = s.strip_prefix("./").unwrap_or(&s).trim_end_matches('/').to_string();
    if s.is_empty() {
        return Ok(None);
    }
    if s.starts_with('/') || (s.len() > 1 && s.as_bytes()[1] == b':') {
        anyhow::bail!("a declared path must be repo-relative, not absolute: `{}`", raw.trim());
    }
    if s.split('/').any(|seg| seg == "..") {
        anyhow::bail!("a declared path may not contain `..`: `{}`", raw.trim());
    }
    Ok(Some(s))
}

/// The declared landing set = the explicit `--path` arguments ∪ the claim file's
/// entries. Union (not intersection) so a caller may add paths for one invocation
/// without rewriting the round's manifest; both are normalised and deduped.
fn declared_staging_set(issue: u32, explicit: &[String]) -> anyhow::Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    if let Ok(path) = staging_claim_path(issue) {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            for line in raw.lines() {
                if let Some(p) = normalize_declared_path(line)? {
                    out.push(p);
                }
            }
        }
    }
    for raw in explicit {
        if let Some(p) = normalize_declared_path(raw)? {
            out.push(p);
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}

/// A declaration may only name paths inside the landing surface. Without this a caller
/// could declare `apps/ui/src/App.tsx` and sweep PRODUCT code into a pipeline landing —
/// the declared set would be doing the widening the allowlist exists to prevent.
///
/// The refusal is recorded through the CALLER'S sink (`EventSink`), because the two gates
/// record evidence in different stores: the SPEC gate's refusal belongs to its issue log,
/// while the MACHINE gate's belongs in the machine ledger. Passing an issue number made the
/// machine verb's refusal land in `issues/0.jsonl` — a declared harness FIXTURE id whose log
/// the validation run writes and sweeps (G-540 / G1) — so a real refusal could be erased by
/// the next harness run while the gate that refused left no durable trace (#3237).
fn assert_declared_in_domain(sink: EventSink, actor: &str, phase: &str, declared: &[String], pathspec: &[&str]) -> anyhow::Result<()> {
    let outside: Vec<String> = declared
        .iter()
        .filter(|p| !path_in_set(p, pathspec))
        .cloned()
        .collect();
    if outside.is_empty() {
        return Ok(());
    }
    append_landing_event(
        sink,
        "staging.refused",
        actor,
        phase,
        "blocked",
        &format!("refused a declared staging set with {} out-of-domain path(s)", outside.len()),
        &[("paths", &outside.join(", ")), ("reason", "out-of-domain")],
    )?;
    // A path that IS on the OTHER surface is the instructive case, and saying which one
    // turns a bare refusal into a route: `research/spikes/**` is a SPEC record (corrected
    // through `maint-pr`), while `.opencode/tests/**` belongs to the machine surface and
    // the sole test author. Naming the surface is what stops the reader from concluding
    // the path has no landing path at all (#3237's "no landing surface" finding).
    let spec_only: Vec<String> = outside
        .iter()
        .filter(|p| path_in_set(p, MAINT_LANDING_PATHS) && !path_in_set(p, pathspec))
        .cloned()
        .collect();
    let route = if spec_only.is_empty() {
        String::new()
    } else {
        format!(
            "\n{} of them sit on the SPEC post-audit surface but NOT on this gate's: {}. That family is landed by the SPEC gate (`maint-pr`) for the spec that owns the record — this gate deliberately cannot carry it, because its review contract covers only the paths its required CI legs measure.",
            spec_only.len(),
            spec_only.join(", ")
        )
    };
    anyhow::bail!(
        "REFUSED: {} declared path(s) sit OUTSIDE the landing surface ({}): {}.\n\
         A landing may only carry the pipeline's own edits and the product docs. Declaring a product path would make the DECLARATION the widening — the allowlist exists so no landing can reach product code, and it is not negotiable by naming the path.{}",
        outside.len(),
        pathspec.join(", "),
        outside.join(", "),
        route
    );
}

/// **The closed-world landing gate.** `declared` must equal the set of dirty in-domain
/// paths, exactly:
///   - EXTRA (dirty, not declared) — an undeclared change would ride along inside a
///     commit whose message describes this run's work. Refused BY NAME.
///   - MISSING (declared, not dirty) — the run claims to land something the tree does
///     not carry. Refused too, because a one-way "subset" check makes the declaration
///     a rubber stamp: it would admit a manifest written from memory rather than from
///     the diff, and the next reader could not tell a complete claim from a guess.
fn assert_declared_landing(
    issue: u32,
    actor: &str,
    phase: &str,
    declared: &[String],
    dirty_in_domain: &[String],
    pathspec: &[&str],
) -> anyhow::Result<()> {
    if dirty_in_domain.is_empty() && declared.is_empty() {
        return Ok(());
    }
    if declared.is_empty() {
        append_event_attrs(
            issue,
            "staging.refused",
            actor,
            phase,
            "blocked",
            &format!("refused a landing of {} path(s) with NO declared staging set", dirty_in_domain.len()),
            &[("paths", &dirty_in_domain.join(", ")), ("reason", "no-declaration")],
        )?;
        anyhow::bail!(
            "REFUSED: there is NO declared staging set for #{} and {} dirty in-domain path(s) would land: {}.\n\
             A landing carries only paths this run DECLARES — positive attribution is required, and an undeclared new artefact is unattributed. State the set and re-run: `--path <repo-relative>` (repeatable) or write `.opencode/tmp/{}/staging-claim.txt`, one path per line. A verb that stages 'every dirty in-domain path' is what swept three foreign files onto `main` in #3271.",
            issue,
            dirty_in_domain.len(),
            dirty_in_domain.join(", "),
            issue
        );
    }
    let extra: Vec<String> = dirty_in_domain.iter().filter(|p| !declared.iter().any(|d| d == *p)).cloned().collect();
    let missing: Vec<String> = declared.iter().filter(|d| !dirty_in_domain.iter().any(|p| p == *d)).cloned().collect();
    if extra.is_empty() && missing.is_empty() {
        println!(
            "STAGING SET DECLARED: {} path(s), set-equal to the dirty in-domain paths (nothing extra, nothing missing): {}",
            declared.len(),
            declared.join(", ")
        );
        return Ok(());
    }
    let mut reasons: Vec<&str> = Vec::new();
    if !extra.is_empty() { reasons.push("undeclared"); }
    if !missing.is_empty() { reasons.push("declared-but-not-dirty"); }
    append_event_attrs(
        issue,
        "staging.refused",
        actor,
        phase,
        "blocked",
        &format!("refused a landing whose declared set is not set-equal to the dirty in-domain paths ({} extra, {} missing)", extra.len(), missing.len()),
        &[
            ("paths", &extra.iter().chain(missing.iter()).cloned().collect::<Vec<_>>().join(", ")),
            ("reason", &reasons.join("+")),
        ],
    )?;
    anyhow::bail!(
        "REFUSED: the declared staging set for #{} is not SET-EQUAL to the dirty in-domain paths ({}).\n\
         - undeclared (dirty, would ride along inside this landing): {}\n\
         - declared but NOT dirty (the declaration does not describe this tree): {}\n\
         A landing is closed-world: the run states the paths it will land and the gate proves nothing extra and nothing missing. Undeclared work belongs to another hand or to another landing; a stale declaration is a manifest written from memory rather than from the diff. Allowed surface: {}. Nothing was staged, committed or pushed.",
        issue,
        pathspec.join(", "),
        if extra.is_empty() { "(none)".to_string() } else { extra.join(", ") },
        if missing.is_empty() { "(none)".to_string() } else { missing.join(", ") },
        pathspec.join(", ")
    );
}

/// The context block's rendering of a REFUSED staging set (the sibling of
/// `last_staging_deferral`). A refusal is an outcome and must be readable after the
/// fact without re-deriving it from a truncated shell buffer.
fn last_staging_refusal(issue: u32) -> Option<String> {
    read_issue_events(issue)
        .into_iter()
        .rev()
        .find(|e| e.event_name == "staging.refused")
        .map(|e| {
            let count = e.attributes.get("paths").map(|p| p.split(',').filter(|s| !s.trim().is_empty()).count()).unwrap_or(0);
            let reason = e.attributes.get("reason").cloned().unwrap_or_else(|| "refused".to_string());
            format!(
                "{} path(s) REFUSED ({}) — the landing set did not pass the ownership boundary. Re-run with a declared set that is set-equal to the dirty in-domain paths",
                count, reason
            )
        })
}

// ── The machine's landing surfaces ───────────────────────────────────────────
//
// TWO surfaces, COMPOSED rather than duplicated so they cannot drift:
//
//   * `MAINT_LANDING_PATHS` — the SPEC post-audit gate's surface (`maint-pr`): the
//     pipeline's own edits, `.opencode/scripts`/`.opencode/skills`/the pipeline
//     config, the five product docs, and the merged SPEC RECORD (`research/spikes`).
//   * the MACHINE landing surface (`machine_landing_paths()`, used by
//     `land-machine-pr`) = the SAME set plus the durable test suites
//     (`.opencode/tests`).
//
// WHY THE WIDENING IS MACHINE-ONLY. A suite row can assert a machine-owned guard
// (e.g. the seam guard's control count), so a machine landing must be able to carry
// that row — otherwise the next tester reads a false red against a correct guard. But
// suite persistence belongs to the sole test author and `tests-commit`, NOT to a
// spec's post-audit sweep: adding `.opencode/tests` to `MAINT_LANDING_PATHS` would
// widen the very gate the closed-world declaration exists to bound. The extra entry
// therefore lives in `machine_landing_paths()` and nowhere else, and `maint-pr`
// refuses a declared `.opencode/tests/**` path as out-of-domain.
//
// WHY `research/spikes` GOES THE OTHER WAY — SPEC SURFACE ONLY (#3237, audit F-1/R-1).
// `research/spikes/<N>-*.md` is the DELIVERABLE of a spike spec: it ships on the spec
// branch, merges at `testing → audit`, and then lives on `main` as a merged record. When
// the audit finds a wrong figure in it, NOTHING could land the correction: `MAINT_LANDING_PATHS`
// did not name `research/`, and `machine_landing_paths()` = that set + `.opencode/tests`,
// so BOTH gates refused by name and the erratum sat uncommittable. The correction a merged
// spec record needs is its OWN spec gate's business — so the family is added HERE, to the
// spec surface, and deliberately NOT to the machine surface.
//
// The machine surface is not merely a semantic mismatch for it, it is UNLANDABLE for it,
// and that is the decisive reason: `land-machine-pr` merges ONLY on a green required check
// and its `REQUIRED_LEGS` is `docs-validate`, which the `docs` path filter in
// `.github/workflows/validate.yml` triggers on `docs/**`, `.opencode/tests/**`, the guard
// scripts and `pipeline-state.rs` — NOT on `research/**`. A research-only machine landing
// therefore reaches the keep with `docs-validate: SKIPPED` and is refused as
// not-reviewable-green, correctly but uselessly: a surface that exists and cannot be
// landed is not a correction path. The spec gate carries no such dependency (it is the
// privileged writer, `--admin`, for the closing spec's own record).
//
// The widening stays BOUNDED: `maint-pr` still lands only a DECLARED set that must be
// SET-EQUAL to the dirty in-domain paths, and every path must still attribute to this run
// or to the trunk. Naming the family the spec actually produces — never `research/` as a
// class — is exactly the "enumerate the justified members" rule (G-522).

/// The in-domain allowlist for the SPEC post-audit gate (`maint-pr`), and the base set
/// of the machine landing surface. Directory entries are prefix matches
/// (`path_in_set`), file entries are exact.
const MAINT_LANDING_PATHS: &[&str] = &[
    "docs/agentic-pipeline",
    ".opencode/skills",
    ".opencode/scripts",
    ".opencode/pipeline.json",
    "opencode.json",
    "docs/ARCHITECTURE.md",
    "docs/CLI_GUIDE.md",
    "docs/SETUP.md",
    "docs/SECURITY.md",
    "docs/FAQ.md",
    // #3237: a merged SPEC RECORD — the spike document a spike spec produces — must be
    // correctable after the merge. Directory-prefix entry, so `research/spikes/<file>`
    // matches and a sibling research note does not. See the module note above for why
    // this rides the SPEC surface rather than the machine one.
    "research/spikes",
];

/// Spec-surface families the MACHINE gate must NOT inherit. A named SUBTRACTION, not a
/// second literal list, so the composition stays one-directional and an entry added to
/// `MAINT_LANDING_PATHS` cannot silently become a machine path as well.
///
/// `research/spikes` (#3237): the machine surface's review contract is that every path it
/// accepts is covered by the `docs` CI path filter, because its ONLY substantive required
/// leg is `docs-validate` and that leg is triggered by `docs/**`, `.opencode/tests/**`, the
/// guard scripts and `pipeline-state.rs` — **not** by `research/**`. Accepting a
/// research-only landing here would build a PR that reaches the keep with
/// `docs-validate: SKIPPED` and is then refused as not-reviewable-green, after minutes of
/// waiting and with a stray `maint/*` PR left open. The domain boundary is where that
/// refusal belongs: immediate, before any write, and naming the surface that DOES carry it.
const MACHINE_SURFACE_EXCLUSIONS: &[&str] = &["research/spikes"];

/// The MACHINE landing surface (`land-machine-pr`): `MAINT_LANDING_PATHS` minus
/// `MACHINE_SURFACE_EXCLUSIONS`, plus the durable test suites. Composed at run time from
/// the ONE spec list, never written as a second literal list, so an entry added there is
/// on the machine surface too (unless it is a named exclusion) and the two cannot drift.
fn machine_landing_paths() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = MAINT_LANDING_PATHS
        .iter()
        .copied()
        .filter(|p| !MACHINE_SURFACE_EXCLUSIONS.contains(p))
        .collect();
    v.push(".opencode/tests");
    v
}

/// The dirty/landing/exemption census one landing action needs, computed BEFORE any
/// write so a refusal leaves the tree exactly as it found it.
struct MaintScan {
    /// Paths that WOULD be published: dirty under `pathspec`, not provably lossless.
    landing: Vec<String>,
    /// Dirty ∩ changed-by-the-base paths whose content differs from BOTH revisions —
    /// real in-flight work that a switch would overwrite.
    real_dirty: Vec<String>,
    /// Dirty paths whose content provably equals a revision the switch may write.
    exempt: Vec<(String, MaintDirty)>,
    /// Every dirty path under `pathspec` (porcelain, tracked or untracked). The strict
    /// reading of "dirty in-domain": the set a declaration must be equal to.
    dirty_scoped: Vec<String>,
}

fn maint_scan(root: &std::path::Path, pathspec: &[&str]) -> anyhow::Result<MaintScan> {
    // Base the branch on the CURRENT `origin/main`, NOT `HEAD` (G-406 / #3075).
    //
    // The gate runs with the repo root on the spec branch (`doc-sync` Step 1), and
    // the spec PR is SQUASH-merged into main at `testing → audit`. A squash merge
    // creates a NEW commit whose tree equals the spec tip but which is NOT a
    // descendant of it. Building the branch at HEAD therefore replays the WHOLE spec
    // diff on the PR (PR #3095: +1639/−361 instead of the ~6 gate-edited docs) and
    // conflicts whenever both sides changed a file differently. Base on `origin/main`
    // so the PR carries ONLY the posted-audit paths.
    run_cmd("git", &["fetch", "origin", "main"])?;
    let changed_all_raw = run_cmd("git", &["diff", "--name-only", "HEAD", "origin/main"])?;
    let changed_all: Vec<String> = changed_all_raw
        .lines()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();
    // `git status --porcelain` lines are `XY <path>`; `porcelain_path` parses the
    // path robustly (a fixed column offset mis-read the FIRST line — #3145).
    let mut st: Vec<&str> = vec!["status", "--porcelain", "--"];
    st.extend(pathspec.iter().copied());
    let dirty_scoped: Vec<String> = run_cmd("git", &st)?
        .lines()
        .filter_map(porcelain_path)
        .collect();
    let dirty_all_raw = run_cmd("git", &["status", "--porcelain"])?;
    let dirty_all: Vec<(String, String)> = dirty_all_raw
        .lines()
        .filter(|line| line.len() >= 4)
        .map(|line| (line.get(..2).unwrap_or("").trim().to_string(), porcelain_path(line).unwrap_or_default()))
        .filter(|(_, p)| !p.is_empty())
        .collect();
    let mut real_dirty: Vec<String> = Vec::new();
    // The OWNERSHIP set: the `Real` paths filtered to the PR's committed path set.
    // Distinct from `real_dirty` — that one is "blocks the switch" (the full dirty ×
    // changed intersection, any path), this one is "would be PUBLISHED" (only what
    // `git add -- <pathspec>` will stage).
    let mut landing: Vec<String> = Vec::new();
    let mut exempt: Vec<(String, MaintDirty)> = Vec::new();
    for (code, path) in &dirty_all {
        // An untracked path has no committed copy at either rev, so a tree diff can
        // never prove it recoverable — and only a path the switch would rewrite can
        // block it, so gate on `changed_all`.
        if code.contains('?') {
            if changed_all.iter().any(|c| c == path) {
                real_dirty.push(path.clone());
            }
            // An untracked path under the pathspec is a NEW artefact this run would
            // publish. It is the canonical foreign shape — the harness's live case was
            // an untracked `verify-domain-boundary.ps1` from the other spec.
            if path_in_set(path, pathspec) {
                landing.push(path.clone());
            }
            continue;
        }
        match classify_maint_dirty(root, path) {
            MaintDirty::Real => {
                // Not every dirty path can block the switch — only one it would
                // rewrite. A Real path outside `changed_all` is neither refused nor
                // reconciled; it just rides along into the PR.
                if changed_all.iter().any(|c| c == path) {
                    real_dirty.push(path.clone());
                }
                if path_in_set(path, pathspec) {
                    landing.push(path.clone());
                }
            }
            cls => exempt.push((path.clone(), cls)),
        }
    }
    real_dirty.sort();
    real_dirty.dedup();
    landing.sort();
    landing.dedup();
    let mut dirty_scoped = dirty_scoped;
    dirty_scoped.sort();
    dirty_scoped.dedup();
    Ok(MaintScan { landing, real_dirty, exempt, dirty_scoped })
}

/// Refuse REAL content loss against the base. A path whose content differs from BOTH
/// `origin/main` and `HEAD` holds genuine in-flight work; the machine never forces a
/// checkout and never discards work, so it names the paths and reports to the human.
fn refuse_real_dirty(subject: &str, real_dirty: &[String]) -> anyhow::Result<()> {
    if real_dirty.is_empty() {
        return Ok(());
    }
    anyhow::bail!(
        "REFUSED: building the landing for {} on origin/main would overwrite uncommitted changes in {} path(s): {}. These carry REAL content changes — their content differs from BOTH the PR base (`origin/main`) and HEAD, so they hold genuine in-flight work. Do NOT expect to move them aside: no addressed role holds a grant to move a repo-root file (their file grants all target .opencode/**). REPORT this to the human (commit the work, or the human authorises a set-aside); the machine never forces a checkout and never discards work, so the gate stays blocked until it is reported. (A dirty path whose content equals the base `origin/main`, or equals HEAD EOL-insensitively, is exempt and never blocks.)",
        subject,
        real_dirty.len(),
        real_dirty.join(", ")
    );
}

/// RECONCILE every provably-lossless dirty path to the revision its content already
/// equals — ONE reconcile path, source parameterised by the verdict (#3145's second
/// half). `git checkout -B <branch> origin/main` refuses a ` M` path (index at HEAD,
/// worktree at the base) EVEN when its worktree content already equals the target, so
/// git's own precondition must be cleared for every such path — including ones OUTSIDE
/// the PR's committed set (e.g. `.gitattributes`).
fn reconcile_lossless_set(root: &std::path::Path, exempt: &[(String, MaintDirty)]) -> anyhow::Result<()> {
    if exempt.is_empty() {
        return Ok(());
    }
    let mut ordered = exempt.to_vec();
    ordered.sort();
    ordered.dedup();
    let exempt = ordered.as_slice();
    let base_equal: Vec<String> = exempt.iter().filter(|(_, c)| *c == MaintDirty::BaseEqual).map(|(p, _)| p.clone()).collect();
    let eol_only: Vec<String> = exempt.iter().filter(|(_, c)| *c == MaintDirty::HeadEqual).map(|(p, _)| p.clone()).collect();
    if !base_equal.is_empty() {
        println!(
            "NOTE: reconciling {} base-equal dirty path(s) to the PR base `origin/main` before the switch — uncommitted content already equals the base (EOL-insensitive), so the reconcile (index + worktree → the base) is content-neutral and loses nothing: {}.",
            base_equal.len(),
            base_equal.join(", ")
        );
    }
    if !eol_only.is_empty() {
        println!(
            "NOTE: reconciling {} EOL-only artefact path(s) to HEAD before the switch — uncommitted content equals HEAD (EOL-insensitive), so there is no content change to lose: {}.",
            eol_only.len(),
            eol_only.join(", ")
        );
    }
    for (p, cls) in exempt {
        reconcile_lossless_path(root, p, *cls)?;
    }
    Ok(())
}

/// The G-1976 guard: refuse when a pending edit under `pathspec` overlaps a path `main`
/// changed, unless the content is provably lossless. Uses the SAME content predicate as
/// the sweep (`classify_maint_dirty`), so a base-equal or HEAD-equal (EOL-only) path is
/// exempt and reconciled rather than refused.
fn pathspec_clobber_guard(root: &std::path::Path, pathspec: &[&str], dirty_scoped: &[String]) -> anyhow::Result<()> {
    let mut diff_args: Vec<&str> = vec!["diff", "--name-only", "HEAD", "origin/main", "--"];
    diff_args.extend(pathspec.iter().copied());
    let base_changed = run_cmd("git", &diff_args)?;
    let mut clobbered: Vec<String> = base_changed
        .lines()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty() && dirty_scoped.iter().any(|d| d == p))
        .collect();
    clobbered.sort();
    clobbered.dedup();
    let mut clobbered_real: Vec<String> = Vec::new();
    let mut clobbered_exempt: Vec<(String, MaintDirty)> = Vec::new();
    for p in clobbered {
        match classify_maint_dirty(root, &p) {
            MaintDirty::Real => clobbered_real.push(p),
            cls => clobbered_exempt.push((p, cls)),
        }
    }
    if !clobbered_exempt.is_empty() {
        println!(
            "NOTE: reconciling {} provably-lossless dirty path(s) on landing paths to the revision their content already equals (base `origin/main` or HEAD) — no work can be lost: {}",
            clobbered_exempt.len(),
            clobbered_exempt.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>().join(", ")
        );
        for (p, cls) in &clobbered_exempt {
            reconcile_lossless_path(root, p, *cls)?;
        }
    }
    if !clobbered_real.is_empty() {
        anyhow::bail!(
            "cannot base the landing on origin/main: pending edit(s) overlap path(s) changed on main: {}. These carry REAL content changes — their content differs from BOTH the base `origin/main` and HEAD. Preserve them and REPORT this to the human (commit the work, or the human authorises a set-aside) before re-running — refusing to discard them (G-1976); the landing failed. (Base-equal and EOL-only paths are exempt and never named here.)",
            clobbered_real.join(", ")
        );
    }
    Ok(())
}

/// Create/reset `branch` on the CURRENT `origin/main`, stage exactly `pathspec`, and
/// commit with `title` as the message. The message goes via a FILE (G-268: an inline
/// `-m` carrying a `#` reference is sandbox-denied for agents; the file form is
/// uniformly safe for the machine).
fn commit_paths_on_branch(branch: &str, pathspec: &[&str], title: &str) -> anyhow::Result<()> {
    run_cmd("git", &["checkout", "-B", branch, "origin/main"])?;
    let mut add: Vec<&str> = vec!["add", "--"];
    add.extend(pathspec.iter().copied());
    run_cmd("git", &add)?;
    let msg_file = project_root()?.join(".opencode").join("tmp").join(format!("maint-commit-{}.txt", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(msg_file.parent().unwrap())?;
    std::fs::write(&msg_file, title)?;
    run_cmd("git", &["commit", "-F", msg_file.to_str().unwrap()])?;
    let _ = std::fs::remove_file(&msg_file);
    Ok(())
}

/// Push `branch` and open a clean PR against `main`, replacing any stale OPEN PR for
/// the same head. Idempotency / failed-attempt recovery: a previous attempt can leave
/// an OPEN PR for the branch (e.g. its merge hit a conflict). Reusing it would replay
/// the stale commit and `gh pr create` would fail with "a pull request for branch …
/// already exists". Strategy: CLOSE the stale PR, delete the stale remote head, push
/// the freshly-based branch, open a clean PR. Closing before deleting keeps the PR from
/// dangling; because the old head is gone the new push is a plain create — no force-push
/// is needed. End state: the branch = origin/main + only this landing's paths.
fn open_or_replace_maint_pr(branch: &str, title: &str, body: &str) -> anyhow::Result<(String, String)> {
    let open = run_gh(&["pr", "list", "--head", branch, "--state", "open", "--json", "number"])?;
    let stale: Vec<String> = serde_json::from_str::<serde_json::Value>(&open)
        .ok()
        .and_then(|v| v.as_array().cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.get("number").and_then(|n| n.as_u64()).map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    if !stale.is_empty() {
        for n in &stale {
            run_gh(&["pr", "close", n])?;
        }
        println!("closed stale PR(s) {:?} for {}", stale, branch);
    }
    // Drop any stale remote head (an interrupted attempt can leave the branch pushed
    // without an open PR). Best-effort: an absent head is not an error.
    let _ = run_cmd("git", &["push", "origin", "--delete", branch]);
    run_cmd("git", &["push", "-u", "origin", branch])?;
    let url = run_gh(&["pr", "create", "--base", "main", "--head", branch, "--title", title, "--body", body])?;
    let url = url.trim().to_string();
    let pr_n = url.rsplit('/').next().unwrap_or("").to_string();
    Ok((pr_n, url))
}

// ── Root lease (M1) — the sequential handoff of THE repo root ────────────────
//
// The repo root is ONE resource: `align-root` puts it on `spec/<N>` so the
// `implementation → testing` serving-currency guard (G-052) passes. Nothing
// recorded that a SECOND spec must not move it, so an overlap coexisted only
// because the second spec *chose* not to touch the root — an unenforced
// invariant. The lease makes it enforced: ONE persisted record names the spec
// that holds the checkout, a second holder is REFUSED (never last-writer-wins),
// and the refusal NAMES the holder.
//
// Acquire/release is EXPLICIT, never implied by branch state:
//   - ACQUIRED by `align-root` — the action that takes the root; the holder is
//     the acquiring issue (a re-align by the holder is idempotent).
//   - RELEASED at the point the round ends: a verdict posted (any transition
//     leaving `testing`), or a gate closed (`maint-pr` merged / `close-issue`).
// A lease whose holder has left `implementation`/`testing` (its round ended, or
// the spec closed) is EXPIRED and reclaimable, so a stale lease can never
// deadlock the next spec.
//
// The record lives in the machine's own state dir — `.opencode/state/root-lease.json`
// (gitignored; a NEW mutable machine record beside `env-leases/`, NOT the
// append-only event log under `.opencode/state/issues/`). Offline it lives in the
// mock store so the harness stays deterministic.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct RootLease {
    holder: u32,
    #[serde(rename = "acquiredAt", default)]
    acquired_at: String,
    #[serde(default)]
    phase: String,
}

const ROOT_LEASE_REL: &str = ".opencode/state/root-lease.json";

/// Absolute path of the root-lease record (mock store offline, real state dir live).
///
/// The mock-vs-real choice is the `Workspace` adapter's, not a branch here: the
/// live adapter joins the repo-relative path onto the root, the offline adapter
/// joins the file name onto the store.
fn root_lease_path() -> anyhow::Result<PathBuf> {
    ports().ws.state_path(ROOT_LEASE_REL)
}

/// Human-facing (repo-relative) label of the root-lease record.
fn root_lease_display() -> &'static str {
    ROOT_LEASE_REL
}

/// Read the root lease (`None` when absent or unparseable — a forged/corrupt
/// record is never trusted; the next acquire simply re-writes it).
fn read_root_lease() -> Option<RootLease> {
    let raw = std::fs::read_to_string(root_lease_path().ok()?).ok()?;
    serde_json::from_str::<RootLease>(&raw).ok()
}

/// Persist the root lease under `issue` (the acquirer). Overwrites any lease — the
/// caller has already refused a LIVE foreign holder, so any lease reaching here is
/// absent or expired/held-by-us.
fn write_root_lease(issue: u32, phase: &str) -> anyhow::Result<()> {
    let lease = RootLease {
        holder: issue,
        acquired_at: ports().clock.now_rfc3339(),
        phase: phase.to_string(),
    };
    let path = root_lease_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&lease)?)?;
    Ok(())
}

/// Release the lease — but ONLY when it is held by `issue` (a spec never releases
/// another spec's lease). Returns true when a lease was actually removed.
fn release_root_lease(issue: u32) -> bool {
    if let Some(l) = read_root_lease() {
        if l.holder == issue {
            if let Ok(p) = root_lease_path() {
                let _ = std::fs::remove_file(p);
            }
            return true;
        }
    }
    false
}

/// True when the lease is still held by a spec that may legitimately hold the
/// root: the lease is ACQUIRED in `implementation`/`testing` and RELEASED when the
/// round ends, so only a holder still in one of those phases is live. A holder in
/// any other phase — the round ended, or the spec reached `done`/`canceled` — has
/// an EXPIRED lease the next spec may reclaim. An unresolvable holder resolves to
/// `backlog` (a missing issue), i.e. not live: a lease can never deadlock the next
/// spec on a vanished holder.
fn root_lease_is_live(lease: &RootLease) -> bool {
    matches!(current_phase(lease.holder), Ok(Phase::Implementation) | Ok(Phase::Testing))
}

/// **`align-root`** — put the repo root ON the spec tip, safely, so the
/// `implementation → testing` serving-currency guard (G-052) is satisfied without a
/// hand-run preserve/align/restore dance.
///
/// The Orchestrator holds no `git checkout` grant, so every `→ testing` transition
/// with the root on `main` used to cost a developer dispatch. This action performs
/// the same move the machine is trusted to make, but NEVER force:
/// - `git fetch origin` (bounded by `run_cmd`'s timeout), then resolve
///   `origin/spec/<N>`;
/// - judge the **at-risk** uncommitted paths — the dirty ∩ changed(HEAD, target)
///   set a checkout would rewrite — by **content, not dirt**:
///   - content equals the **target** (EOL-insensitive) ⇒ **redundant**: the
///     checkout restores it losslessly from the target (the planning-time
///     `tests-commit` reconcile is exactly this — it was committed to `origin/main`
///     and the spec branch was cut from that main), so allow and report it as
///     `discarded-redundant`;
///   - content equals **HEAD** but differs from the target ⇒ recoverable from HEAD,
///     so allow (restored from HEAD) and report it;
///   - differs from the target **and** from HEAD ⇒ real in-flight work: REFUSE,
///     naming every such path (the failure that bit repeatedly);
///   - an untracked path has no copy at either rev, so it always counts as real;
/// - otherwise `git checkout -B spec/<N> origin/spec/<N>` (no `-f`, no stash drop,
///   no commit), then report HEAD, the preserved dirty set, the discarded-redundant
///   set, and whether HEAD matches the tip;
/// - legal only while the issue is in `implementation` or `testing`; orchestrator
///   gated (see `actor_allowed`).
fn align_root(issue: u32, actor: &str) -> anyhow::Result<()> {
    let branch = format!("spec/{}", issue);
    let phase = current_phase(issue)?;
    if !matches!(phase, Phase::Implementation | Phase::Testing) {
        anyhow::bail!(
            "align-root is only valid while the issue is in implementation or testing (it is in {})",
            phase.as_str()
        );
    }
    // M1 ROOT LEASE — refuse to move the checkout while ANOTHER spec holds it. An
    // overlap is safe only because the second spec chose not to touch the root; the
    // lease makes that an enforced invariant, and the refusal NAMES the holder (an
    // unnamed refusal is the failure mode this pipeline keeps paying for). A lease
    // whose holder has left implementation/testing is expired and reclaimed here.
    if let Some(lease) = read_root_lease() {
        if lease.holder != issue && root_lease_is_live(&lease) {
            anyhow::bail!(
                "REFUSED: the repo root is held by spec #{} (root lease acquired {}; record {}). \
                 The checkout is ONE resource — a second holder is refused, never last-writer-wins. \
                 Wait for #{} to end its round (its verdict posted) or close its gate, then re-run align-root; \
                 a lease whose holder has left implementation/testing is expired and reclaimable.",
                lease.holder, lease.acquired_at, root_lease_display(), lease.holder
            );
        }
    }
    let root = project_root()?;
    // Refresh the remote-tracking refs first; the checkout below must be from the
    // freshest pushed tip, never a stale `origin/spec/<N>`.
    run_git_in(&root, &["fetch", "origin"])?;
    let target = run_git_in(&root, &["rev-parse", "--verify", "--quiet", &format!("refs/remotes/origin/{}", branch)])
        .or_else(|_| run_git_in(&root, &["rev-parse", "--verify", "--quiet", &format!("origin/{}", branch)]))
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if target.is_empty() {
        anyhow::bail!(
            "cannot resolve `origin/{}` after `git fetch origin` — is the spec branch pushed?",
            branch
        );
    }
    let head_before = run_git_in(&root, &["rev-parse", "HEAD"]).map(|s| s.trim().to_string()).unwrap_or_default();
    // The uncommitted paths in the serving working tree. Untracked (`??`) paths are
    // tracked separately: they have no committed copy at either rev, so their content
    // can never be proven recoverable by a tree diff — they always count as real work.
    let dirty_raw = run_git_in(&root, &["status", "--porcelain"])?;
    let dirty: Vec<String> = dirty_raw.lines().filter_map(porcelain_path).collect();
    let untracked: std::collections::HashSet<String> = dirty_raw.lines()
        .filter(|l| l.trim_start().starts_with("??"))
        .filter_map(porcelain_path)
        .collect();
    // The paths whose content differs between the current HEAD and the target: the
    // checkout rewrites exactly these, so only a dirty path in this set is at risk.
    let changed_raw = run_git_in(&root, &["diff", "--name-only", "HEAD", &target])?;
    let changed: Vec<String> = changed_raw.lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    // Classify each at-risk path by CONTENT (#3196-family): being dirty is not the
    // hazard — losing content is. A path whose content already equals the target is
    // provably redundant (the planning-time `tests-commit` reconcile committed the
    // SAME content to origin/main, and the spec branch was cut from it) and must not
    // cost a hand-run proof. A path equal to HEAD is recoverable from HEAD. Only a
    // path that differs from BOTH holds real in-flight work the checkout would drop.
    let mut redundant: Vec<String> = Vec::new();
    let mut restored_from_head: Vec<String> = Vec::new();
    let mut conflicts: Vec<String> = Vec::new();
    for path in dirty.iter().filter(|p| changed.iter().any(|c| c == *p)) {
        if !untracked.contains(path) {
            if rev_content_matches(&root, &target, path) {
                redundant.push(path.clone());
                continue;
            }
            if rev_content_matches(&root, "HEAD", path) {
                restored_from_head.push(path.clone());
                continue;
            }
        }
        conflicts.push(path.clone());
    }
    if !conflicts.is_empty() {
        anyhow::bail!(
            "REFUSED: aligning the repo root to `{}` ({}) would overwrite uncommitted work in {} path(s): {}. These paths differ from BOTH the target and HEAD — commit, stash, or move that work first. align-root never forces (-f), never drops a stash, and never commits.",
            branch,
            short_sha(&target),
            conflicts.len(),
            conflicts.join(", ")
        );
    }
    // No at-risk path holds unrecoverable content, so the checkout is lossless — and
    // still no `-f`.
    run_git_in(&root, &["checkout", "-B", &branch, &format!("origin/{}", branch)])?;
    let head_after = run_git_in(&root, &["rev-parse", "HEAD"]).map(|s| s.trim().to_string()).unwrap_or_default();
    let matches = !head_after.is_empty() && head_after.eq_ignore_ascii_case(&target);
    let preserved_set: Vec<String> = dirty.iter()
        .filter(|p| !redundant.contains(p) && !restored_from_head.contains(p))
        .cloned()
        .collect();
    let preserved = if preserved_set.is_empty() { "none".to_string() } else { preserved_set.join(", ") };
    let discarded = if redundant.is_empty() { "none".to_string() } else { redundant.join(", ") };
    let restored = if restored_from_head.is_empty() { "none".to_string() } else { restored_from_head.join(", ") };
    println!(
        "ROOT ALIGNED: {} -> HEAD {} ({} from {}). Preserved uncommitted path(s): {}. Discarded-redundant uncommitted path(s): {}. Restored from HEAD: {}. Tree matches {} tip: {}",
        branch,
        head_after,
        short_sha(&head_after),
        short_sha(&head_before),
        preserved,
        discarded,
        restored,
        branch,
        if matches { "yes" } else { "no" }
    );
    if !matches {
        anyhow::bail!(
            "ROOT ALIGNMENT INCOMPLETE: HEAD {} does not match the `{}` tip {}",
            head_after,
            branch,
            target
        );
    }
    // M1 ROOT LEASE: the successful align IS the acquire — one persisted record
    // names the holder, so a second spec's align-root is refused (naming it). The
    // lease is released when the round ends (verdict posted) or the gate closes.
    write_root_lease(issue, phase.as_str())?;
    append_event_attrs(
        issue,
        "root.aligned",
        actor,
        phase.as_str(),
        "success",
        &format!("aligned repo root to {} at {} (preserved: {}; discarded-redundant: {})", branch, head_after, preserved, discarded),
        &[
            ("branch", branch.as_str()),
            ("head", head_after.as_str()),
            ("target", target.as_str()),
            ("preserved", preserved.as_str()),
            ("discarded_redundant", discarded.as_str()),
            ("restored_from_head", restored.as_str()),
            ("tree_matches_tip", if matches { "true" } else { "false" }),
            ("root_lease", "acquired"),
        ],
    )?;
    println!(
        "ROOT LEASE ACQUIRED: #{} holds the repo root (record {}); released when the round ends (its verdict is posted) or its gate closes",
        issue, root_lease_display()
    );
    Ok(())
}

/// The post-audit **SPEC MAINT PR** — replaces the orchestrator's former direct
/// `git push origin main`. Opens ONE `maint/<N>` PR **based on the current
/// `origin/main`** (never HEAD — the spec PR was squash-merged, so the spec tip is
/// not a descendant of main and replaying it would carry the whole spec diff)
/// carrying ALL post-audit paths in a single commit:
///   - the pipeline's own edits — `docs/agentic-pipeline/`, `.opencode/skills/`,
///     `.opencode/scripts/`, `.opencode/pipeline.json`, `opencode.json`; and
///   - the product docs — ARCHITECTURE/CLI_GUIDE/SETUP/SECURITY/FAQ.
/// The PR is FORCE-merged as the privileged writer (`gh pr merge --admin --squash`)
/// — the repo has auto-merge DISABLED (`allow_auto_merge: false`), so `--auto` fails
/// outright, and the human chose the admin bypass (it SKIPS the required `validate`
/// status check). `--delete-branch` is deliberately NOT passed: gh implements it with
/// a LOCAL checkout of the base branch in the SERVING checkout, and when that
/// checkout refuses (an EOL-only artefact — #3192) gh exits non-zero AFTER the remote
/// merge already landed, reporting failure for a merge that succeeded. The remote
/// head is removed by the repo's `delete_branch_on_merge` and the local ref is swept
/// best-effort, so the merge step never moves the serving checkout.
///
/// **Fail-closed correctness (#3192):** the merge command's exit status is NOT the
/// verdict — the PR's STATE is. After any merge-command outcome the machine verifies
/// `gh pr view <n> --json state`; a MERGED PR records success (with
/// `merge_cmd_error: true` when the command complained), a PR that is not MERGED is
/// an ERROR (closed unmerged, or the bounded timeout). So a landed merge is never
/// reported as a failure and an unlanded one is never reported as success.
///
/// **Reconciliation / idempotency (#3192):** when there is nothing left to commit,
/// the machine first asks GitHub whether a `maint/<N>` PR is already MERGED — a merge
/// that landed but was never recorded must be recoverable, or the success gate can
/// never be satisfied and `done` is unreachable. A merged PR records the `maint-pr`
/// event (`merged: true`, `reconciled: true`, with the PR number/url). Only when
/// there is genuinely nothing to merge AND no merged maint PR is a NO-OP printed —
/// and a NO-OP records no event (it is not an outcome).
///
/// An already-open `maint/<N>` PR (a failed earlier attempt) is closed and its stale
/// head dropped before a clean PR is opened and merged (idempotent recovery).
///
/// **Checkout cleanliness (#3192, base-relative #3145):** `git checkout -B
/// maint/<N> origin/main` rewrites EVERY path that differs between HEAD and
/// `origin/main`, so the refusal set is the full dirty × changed intersection (not
/// just the post-audit paths). A dirty path is judged by **content loss against the
/// PR's base `origin/main`**, not by dirt against HEAD (the serving checkout stays
/// on `spec/<N>`, which can predate a human commit on `main`): a base-equal path
/// (content equals `origin/main` EOL-insensitively) and a HEAD-equal EOL-only path
/// are both exempt, and each is RECONCILED to the revision its content already
/// equals before the switch — `git checkout -B` refuses a ` M` path even when its
/// working tree already equals the target. Both use the ONE `align-root` predicate
/// (`rev_content_matches`), see `classify_maint_dirty` / `reconcile_lossless_path`.
/// A path whose content differs from BOTH still refuses, and is named.
fn post_audit_maint_pr(
    issue: u32,
    actor: &str,
    phase: &str,
    title: Option<&str>,
    body_file: Option<&str>,
) -> anyhow::Result<()> {
    // ALL post-audit SPEC paths ride the ONE PR: the pipeline's own edits + the
    // product docs + the merged SPEC RECORD (`research/spikes/**`, which #3237 gave a
    // correction path here — a spike document is the spec's own deliverable). This is the
    // SPEC surface (`MAINT_LANDING_PATHS`), deliberately WITHOUT `.opencode/tests`: a
    // suite change belongs to the sole test author / `tests-commit`, never to a spec's
    // post-audit sweep. The machine verb composes the extra entry itself
    // (`machine_landing_paths()`).
    let paths = MAINT_LANDING_PATHS;
    // Anything to commit at all?
    let mut st: Vec<&str> = vec!["status", "--porcelain", "--"];
    st.extend(paths.iter().copied());
    let dirty = run_cmd("git", &st)?;
    let branch = format!("maint/{}", issue);
    if dirty.trim().is_empty() {
        // Nothing left to commit. Two very different states reach this point:
        //
        //  - a `maint/<N>` PR already MERGED (#3192): the merge LANDED but the gate
        //    event was never recorded (the merge command failed on its local
        //    post-merge step AFTER the remote merge). Record the merge and satisfy
        //    the success gate — this is the reconciliation, and it must run BEFORE
        //    the NO-OP verdict or the gate is permanently unreachable.
        //  - genuinely nothing merged and nothing to merge: a NO-OP. It records NO
        //    event — a NO-OP is not an outcome, and recording one would claim a
        //    maintenance sync that never happened.
        if let Some((pr_n, pr_url)) = find_merged_maint_pr(issue)? {
            println!(
                "SPEC MAINT PR ALREADY MERGED: {} ({}) — no post-audit changes left to sync; recording the post-audit gate event (reconciled)",
                pr_url, branch
            );
            append_event_attrs(
                issue,
                "maint-pr",
                actor,
                phase,
                "success",
                &format!("reconciled already-merged SPEC MAINT PR {} for #{}", pr_url, issue),
                &[
                    ("branch", branch.as_str()),
                    ("pr", pr_n.as_str()),
                    ("url", pr_url.as_str()),
                    ("merged", "true"),
                    ("reconciled", "true"),
                ],
            )?;
            // M1 ROOT LEASE: the gate closed — release the lease (never inferred).
            if release_root_lease(issue) {
                println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (gate closed)", issue);
            }
            return Ok(());
        }
        println!(
            "NO-OP: no post-audit changes for #{} — nothing to open a SPEC MAINT PR for (no merged {} PR exists either, so the post-audit gate is NOT satisfied)",
            issue, branch
        );
        return Ok(());
    }
    // --- The census, the ownership boundary, and the content-loss guards ---------
    // All of it runs BEFORE any write, so a refusal leaves the tree exactly as it
    // found it. `maint_scan` fetches `origin/main`, computes the dirty/landing/
    // exemption census and never writes; the two boundaries below refuse; only then
    // are provably-lossless paths reconciled and the branch switched.
    let root = project_root()?;
    let scan = maint_scan(&root, paths)?;
    // --- THE DECLARED LANDING SET (the closed-world boundary) --------------------
    // Positive attribution is REQUIRED to land: a path participates only when this
    // run's tip carries it, the trunk carries it, or a RECORD OF THIS RUN names it.
    // The declared set is that record, and it must be SET-EQUAL to the dirty
    // in-domain paths — nothing extra, nothing missing. This is the arm that #3271
    // needed: three files that no declaration named, one of which was attributable to
    // no branch at all.
    let declared = declared_staging_set(issue, &[])?;
    assert_declared_in_domain(EventSink::Issue(issue), actor, phase, &declared, paths)?;
    // --- OWNERSHIP: never sweep ANOTHER live branch's deliverable into a merge -----
    // Independent of the declaration: content-loss is silent about authorship, and
    // this gate merges with `--admin`, skipping the required check. It also refuses an
    // UNATTRIBUTED path (no owner, no record) instead of noting it.
    attribute_landing_paths(
        EventSink::Issue(issue),
        &format!("#{}", issue),
        actor,
        phase,
        &root,
        &scan.landing,
        Some(&format!("spec/{}", issue)),
        Some(&branch),
        &declared,
    )?;
    assert_declared_landing(issue, actor, phase, &declared, &scan.dirty_scoped, paths)?;
    refuse_real_dirty(&format!("#{}", issue), &scan.real_dirty)?;
    reconcile_lossless_set(&root, &scan.exempt)?;
    // Safety (G-1976) on the landing paths specifically — the SAME content predicate,
    // so a base-equal or HEAD-equal (EOL-only) path is exempt and reconciled.
    pathspec_clobber_guard(&root, paths, &scan.dirty_scoped)?;
    let pr_title = title
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("Spec #{}: maintenance sync", issue));
    // Create/reset the branch on origin/main, carrying the working-tree edits.
    commit_paths_on_branch(&branch, paths, &pr_title)?;
    let body = match body_file {
        Some(f) => std::fs::read_to_string(f).unwrap_or_else(|_| format!("Post-audit maintenance sync for #{}.", issue)),
        None => format!("Post-audit maintenance sync for #{}.", issue),
    };
    // Idempotent recovery: a failed attempt leaves an OPEN `maint/<N>` PR whose head
    // replays the stale commit — close it, drop the stale head, push the freshly-based
    // branch, open a clean PR (see `open_or_replace_maint_pr`).
    let (pr_n, url) = open_or_replace_maint_pr(&branch, &pr_title, &body)?;
    // FORCE-merge as the privileged writer (`--admin`): the repo has auto-merge
    // DISABLED (`allow_auto_merge: false`), so `--auto` fails outright. The admin
    // bypass SKIPS the required `validate` status check — the human's call.
    //
    // NOT `--delete-branch` (#3192): gh implements that flag with a LOCAL `git
    // checkout` of the base branch in the SERVING checkout to delete the head ref.
    // When that checkout refuses — an EOL-only artefact (#3192:
    // `apps/tauri/src-tauri/Cargo.toml`) — gh exits non-zero AFTER the remote merge
    // already landed, so the step reported failure for a merge that SUCCEEDED. The
    // remote head is removed by the repo's `delete_branch_on_merge`; the local ref is
    // swept best-effort below. The merge step never moves the serving checkout.
    //
    // Fail-closed correctness: the command's exit status is NOT the verdict — the
    // PR's STATE is. `await_maint_pr_merged` verifies it; a MERGED PR records
    // success (flagged when the command complained), anything else errors.
    let merge_cmd = run_gh(&["pr", "merge", &pr_n, "--admin", "--squash"]);
    await_maint_pr_merged(&pr_n).map_err(|e| match &merge_cmd {
        Ok(_) => e,
        Err(me) => anyhow::anyhow!("{} (the merge command also failed: {})", e, me),
    })?;
    let merge_cmd_error = match merge_cmd {
        Ok(_) => false,
        Err(me) => {
            println!(
                "NOTE: `gh pr merge` reported an error but the PR is MERGED — the merge landed remotely; recording success ({})",
                me
            );
            true
        }
    };
    // Best-effort head hygiene — never fatal, never a checkout.
    let _ = run_cmd("git", &["push", "origin", "--delete", &branch]);
    let _ = run_cmd("git", &["branch", "-D", &branch]);
    let mut attrs: Vec<(&str, &str)> = vec![
        ("branch", branch.as_str()),
        ("pr", pr_n.as_str()),
        ("url", url.as_str()),
        ("merged", "true"),
    ];
    if merge_cmd_error {
        attrs.push(("merge_cmd_error", "true"));
    }
    append_event_attrs(
        issue,
        "maint-pr",
        actor,
        phase,
        "success",
        &format!("merged SPEC MAINT PR {} for #{}", url, issue),
        &attrs,
    )?;
    println!("SPEC MAINT PR MERGED: {} ({})", url, branch);
    // M1 ROOT LEASE: the gate closed — release the lease (never inferred).
    if release_root_lease(issue) {
        println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (gate closed)", issue);
    }
    Ok(())
}

/// Post-merge VERIFICATION: poll `gh pr view <pr> --json state,mergeStateStatus`
/// on a bounded interval until the SPEC MAINT PR is MERGED. With the forced
/// (`--admin`) merge this resolves on the FIRST poll; the loop + bounded timeout
/// remain as a safety net (an unmerged PR, a CLOSED PR, or a timeout errors the
/// gate). The attempt count + interval are env-overridable so the offline harness
/// can drive the timeout branch deterministically.
fn await_maint_pr_merged(pr: &str) -> anyhow::Result<()> {
    let attempts: u32 = std::env::var("FREDO_MAINT_MERGE_ATTEMPTS")
        .ok()
        .and_then(|v| v.parse().ok())
        .filter(|n| *n > 0)
        .unwrap_or(60);
    let interval_ms: u64 = std::env::var("FREDO_MAINT_MERGE_INTERVAL_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(10_000);
    let mut last = String::from("(no poll completed)");
    for i in 0..attempts {
        let json = run_gh(&["pr", "view", pr, "--json", "state,mergeStateStatus"])?;
        let v: serde_json::Value = serde_json::from_str(&json)?;
        let state = v.get("state").and_then(|s| s.as_str()).unwrap_or("");
        let mss = v.get("mergeStateStatus").and_then(|s| s.as_str()).unwrap_or("");
        if state == "MERGED" {
            return Ok(());
        }
        if state == "CLOSED" {
            anyhow::bail!("SPEC MAINT PR #{} closed unmerged (state CLOSED) — the post-audit gate failed", pr);
        }
        last = format!("state={}, mergeStateStatus={}", state, mss);
        if i + 1 < attempts {
            std::thread::sleep(std::time::Duration::from_millis(interval_ms));
        }
    }
    anyhow::bail!(
        "SPEC MAINT PR #{} did not merge within the timeout ({} poll(s); last: {}) — a failed/pending required check blocks the gate; the post-audit gate failed",
        pr, attempts, last
    )
}

/// The most recent **MERGED** SPEC MAINT PR already on GitHub for `issue`, as
/// `(pr_number, url)` — the anchor for `maint-pr`'s reconciliation (#3192).
///
/// A merge can LAND without its event being recorded: `gh pr merge --delete-branch`
/// merged remotely, then failed on its local post-merge checkout, and the action
/// errored — so the gate could never be satisfied and `done` was unreachable. The PR
/// record carries `headRefName` even after the head branch is deleted by
/// `delete_branch_on_merge`, so the merge stays discoverable.
fn find_merged_maint_pr(issue: u32) -> anyhow::Result<Option<(String, String)>> {
    find_pr_for_head(&format!("maint/{}", issue), "merged")
}

/// Every PR for `branch` in `state` (`merged` | `open`) as `(number, url)`, most recent
/// wins. ONE reader for both the spec gate and the machine landing — a second copy of
/// this parsing would be a second place for the "unparseable payload read as zero" bug
/// (#3241) to live.
fn find_pr_for_head(branch: &str, state: &str) -> anyhow::Result<Option<(String, String)>> {
    let out = run_gh(&["pr", "list", "--head", branch, "--state", state, "--json", "number,url"])?;
    let mut hits: Vec<(u64, String)> = serde_json::from_str::<serde_json::Value>(&out)
        .ok()
        .and_then(|v| v.as_array().cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|p| {
                    let n = p.get("number")?.as_u64()?;
                    let url = p.get("url").and_then(|u| u.as_str()).unwrap_or("").to_string();
                    Some((n, url))
                })
                .collect()
        })
        .unwrap_or_default();
    hits.sort_by_key(|(n, _)| *n);
    match hits.pop() {
        Some((n, url)) => {
            let url = if url.is_empty() {
                run_gh(&["pr", "view", &n.to_string(), "--json", "url"])
                    .ok()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .and_then(|v| v.get("url").and_then(|u| u.as_str()).map(|s| s.to_string()))
                    .unwrap_or_else(|| format!("#{}", n))
            } else {
                url
            };
            Ok(Some((n.to_string(), url)))
        }
        None => Ok(None),
    }
}

// ── `land-machine-pr` — the reviewed MACHINE landing ─────────────────────────
//
// WHY THIS EXISTS. Machine changes (the state machine, the skills, the harness, the
// pipeline docs) reach `main` today through the spec-scoped post-audit gate, which
// stages "every dirty in-domain path" and force-merges with `--admin`. That is correct
// for a spec's own deliverable and wrong for a machine edit that belongs to no spec:
// there is nothing to attribute it TO, so `maint-pr` can neither name its owner nor
// bound its set. Measured consequence (#3271): seven files, three of which were not
// the closing spec's, swept from an uncommitted tree onto `main` in a commit labelled
// "maintenance sync".
//
// This verb is the second route, and it is deliberately STRICTER rather than looser:
//   - it stages ONLY a declared path set (`--path`, repeatable) and REFUSES any dirty
//     in-domain path outside it — the same closed-world boundary as `maint-pr`, checked
//     FIRST so a refusal leaves the tree exactly as it found it;
//   - it merges ONLY on a green required check, never `--admin`. That is the whole
//     difference between "reviewed" and "the privileged writer said yes";
//   - it is not a rollup check on its own: `validate` accepts `skipped` for its legs,
//     so `validate == success` is ALSO satisfied when every substantive leg skipped.
//     The legs that should have run must have run (see `assert_required_legs_ran`);
//   - it needs no spec branch and no phase — the machine is not a spec;
//   - the verdict is the PR's STATE, not the merge command's exit status.
//
// ATTRIBUTION NOTE for the record: this verb was added after an operator-side defect —
// the human merged the #3268 wiring and the skill was not updated — so the stale
// "CI WIRING: NOT YET APPLIED" claim in `SKILL.md` is an OPERATOR-SIDE artefact, not a
// spec's.

/// One check in a PR's rollup, reduced to what the gate decides on.
#[derive(Debug, Clone)]
struct CheckEntry {
    name: String,
    /// `COMPLETED` / `IN_PROGRESS` / `QUEUED` / … (a CheckRun), or empty for a
    /// StatusContext.
    status: String,
    /// `SUCCESS` / `FAILURE` / `SKIPPED` / `NEUTRAL` / … — normalised upper-case.
    conclusion: String,
}

impl CheckEntry {
    fn is_success(&self) -> bool { self.conclusion == "SUCCESS" }
    fn is_skipped(&self) -> bool { self.conclusion == "SKIPPED" || self.conclusion == "NEUTRAL" }
    fn is_pending(&self) -> bool {
        matches!(self.status.as_str(), "IN_PROGRESS" | "QUEUED" | "PENDING") || self.conclusion.is_empty()
    }
}

/// The PR's whole check population, printed so a green is never read off an empty scan
/// (G-524). Garbage or a non-array rollup is an ERROR, never "no checks" — the state
/// that would otherwise read as a clean pass.
fn pr_checks(pr: &str) -> anyhow::Result<Vec<CheckEntry>> {
    let json = run_gh(&["pr", "view", pr, "--json", "statusCheckRollup,state"])?;
    let v: serde_json::Value = serde_json::from_str(&json)
        .map_err(|e| anyhow::anyhow!("PR #{} checks: the `gh pr view` payload is unparseable ({}), so the check state is UNKNOWN — never 'all green'", pr, e))?;
    let rollup = v.get("statusCheckRollup").and_then(|r| r.as_array()).ok_or_else(|| {
        anyhow::anyhow!("PR #{} checks: `statusCheckRollup` is absent or not an array, so the check state is UNKNOWN — never 'all green'", pr)
    })?;
    let mut out: Vec<CheckEntry> = Vec::new();
    for c in rollup {
        let name = c.get("name").and_then(|n| n.as_str()).unwrap_or("").trim().to_string();
        if name.is_empty() { continue; }
        let status = c.get("status").and_then(|s| s.as_str()).unwrap_or("").to_ascii_uppercase();
        let conclusion = c.get("conclusion").and_then(|s| s.as_str())
            .or_else(|| c.get("state").and_then(|s| s.as_str()))
            .unwrap_or("")
            .to_ascii_uppercase();
        out.push(CheckEntry { name, status, conclusion });
    }
    println!(
        "CHECK population: {} check(s) inspected on PR #{}: {}",
        out.len(),
        pr,
        if out.is_empty() { "(none — the scan is EMPTY)".to_string() } else {
            out.iter().map(|c| format!("{}={}{}", c.name, if c.conclusion.is_empty() { c.status.as_str() } else { c.conclusion.as_str() }, if c.is_skipped() { "(skipped)" } else { "" })).collect::<Vec<_>>().join(", ")
        }
    );
    Ok(out)
}

/// The legs that must have RUN for this landing. Every path `land-machine-pr` accepts is
/// inside its machine landing surface (`machine_landing_paths()` = the spec surface, MINUS
/// the named `MACHINE_SURFACE_EXCLUSIONS` it cannot review, plus `.opencode/tests`), and
/// every entry that survives that composition is the `docs` path filter's territory — so
/// `docs-validate` is the leg whose absence or skip means "the check said yes without
/// measuring anything". `research/spikes` is excluded from the surface for exactly this
/// reason: the `docs` filter does not cover it, so a landing carrying it could never be
/// reviewable-green (#3237).
const REQUIRED_LEGS: &[&str] = &["docs-validate"];

/// **A `skipped` leg is NOT a green.** `validate` is a rollup that explicitly accepts
/// `skipped` for its legs, so an overall `validate == success` can mean every
/// substantive leg skipped — `paths` decided nothing matched, `docs-validate` /
/// `rust-validate` / `ui-validate` all `skipped`, and the aggregate reports success.
/// The gate therefore asserts, per leg, that the legs whose filters cover this landing
/// RAN and SUCCEEDED. Anything else is refused with the leg names and conclusions
/// printed, and an EMPTY check population is "could not run", never a pass.
fn assert_required_legs_ran(pr: &str, checks: &[CheckEntry], legs: &[&str]) -> anyhow::Result<()> {
    if checks.is_empty() {
        anyhow::bail!(
            "REFUSED: PR #{} reports ZERO checks. An empty population is a could-not-run reading, not a clean one — a landing is never merged on a scan that inspected nothing (G-524).",
            pr
        );
    }
    let mut problems: Vec<String> = Vec::new();
    for leg in legs {
        match checks.iter().find(|c| c.name == *leg) {
            None => problems.push(format!("`{}` is ABSENT", leg)),
            Some(c) if c.is_success() => {}
            Some(c) if c.is_skipped() => problems.push(format!("`{}` SKIPPED (not run)", leg)),
            Some(c) => problems.push(format!("`{}` {}", leg, if c.conclusion.is_empty() { c.status.clone() } else { c.conclusion.clone() })),
        }
    }
    if problems.is_empty() {
        println!(
            "REQUIRED LEGS GREEN: {} all SUCCESS — this landing changed pipeline/docs paths, so the docs leg had to RUN, not skip",
            legs.join(", ")
        );
        return Ok(());
    }
    let population = checks.iter()
        .map(|c| format!("{}={}{}", c.name, if c.conclusion.is_empty() { c.status.as_str() } else { c.conclusion.as_str() }, if c.is_skipped() { "(skipped)" } else { "" }))
        .collect::<Vec<_>>()
        .join(", ");
    anyhow::bail!(
        "REFUSED: PR #{} is not reviewable-green. {}.\n\
         A `validate` rollup reading success is NOT sufficient: `validate` accepts `skipped` for its legs, so an all-skipped run satisfies the aggregate while measuring nothing. The legs whose filters cover this landing must have RUN and PASSED.\n\
         Check population inspected: {}.\n\
         Remedy: wait for the run to finish and re-run (the PR is left OPEN and reused), or fix the leg that failed. Nothing was merged.",
        pr,
        problems.join("; "),
        population
    );
}


/// The required-check poll. Bounded, env-overridable (so the offline harness can drive
/// every arm deterministically), and tri-state: SUCCESS is the only pass; a still-pending
/// or never-registered check at the end of the window is a REFUSAL naming which it was.
fn await_required_checks(pr: &str) -> anyhow::Result<()> {
    let attempts: u32 = std::env::var("FREDO_CHECK_ATTEMPTS")
        .ok()
        .and_then(|v| v.parse().ok())
        .filter(|n| *n > 0)
        .unwrap_or(60);
    let interval_ms: u64 = std::env::var("FREDO_CHECK_INTERVAL_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(10_000);
    let mut last: Vec<CheckEntry> = Vec::new();
    for i in 0..attempts {
        last = pr_checks(pr)?;
        let aggregate_ok = last.iter().find(|c| c.name == "validate").map(|c| c.is_success()).unwrap_or(false);
        let legs_ok = REQUIRED_LEGS.iter().all(|leg| last.iter().any(|c| c.name == *leg && c.is_success()));
        let any_failed = last.iter().any(|c| {
            !c.is_success() && !c.is_skipped() && !c.is_pending() && c.status == "COMPLETED"
        });
        if aggregate_ok && legs_ok {
            assert_required_legs_ran(pr, &last, REQUIRED_LEGS)?;
            return Ok(());
        }
        if any_failed {
            // A terminal failure is not a wait — refuse NOW with the leg detail.
            assert_required_legs_ran(pr, &last, REQUIRED_LEGS).ok();
            let population = last.iter()
                .map(|c| format!("{}={}", c.name, if c.conclusion.is_empty() { c.status.as_str() } else { c.conclusion.as_str() }))
                .collect::<Vec<_>>()
                .join(", ");
            anyhow::bail!(
                "REFUSED: a check on PR #{} has conclusively FAILED, so the landing can never be green without a fix: {}. The PR is left OPEN.",
                pr, population
            );
        }
        if !last.is_empty() && aggregate_ok && !legs_ok {
            // The rollup said yes while a required leg had not (yet) run. Keep waiting —
            // the leg may still be queued — but do NOT merge on the rollup alone.
        }
        if i + 1 < attempts {
            std::thread::sleep(std::time::Duration::from_millis(interval_ms));
        }
    }
    // Timed out. Say WHICH condition never became true — "absent" and "still pending"
    // are different facts and the remedy differs.
    let aggregate_ok = last.iter().find(|c| c.name == "validate").map(|c| c.is_success()).unwrap_or(false);
    let missing_legs: Vec<&str> = REQUIRED_LEGS.iter().copied()
        .filter(|leg| !last.iter().any(|c| c.name == *leg && c.is_success()))
        .collect();
    if last.is_empty() {
        anyhow::bail!(
            "REFUSED: PR #{} reported ZERO checks within the timeout ({} poll(s)). The required `validate` check never registered, so a landing here could not have been reviewed — an EMPTY population is a could-not-run reading, not a clean one (G-524).",
            pr, attempts
        );
    }
    if aggregate_ok && !missing_legs.is_empty() {
        // The rollup said yes while a required leg never RAN. That is the Delta-3
        // defect exactly, so it refuses with the per-leg detail rather than a generic
        // timeout — the leg had the whole window and did not run.
        return assert_required_legs_ran(pr, &last, REQUIRED_LEGS);
    }
    anyhow::bail!(
        "REFUSED: PR #{} did not reach a green required check within the timeout ({} poll(s); validate={}; legs still not SUCCESS: {}). A pending or skipped check is not a green — wait for the run to finish and re-run (the PR is left OPEN and reused), or fix what failed. Nothing was merged.",
        pr,
        attempts,
        if aggregate_ok { "SUCCESS" } else { "not SUCCESS" },
        if missing_legs.is_empty() { "(none)".to_string() } else { missing_legs.join(", ") }
    )
}

/// **Land a reviewed MACHINE PR.** See the block comment above for why the verb exists.
///
/// Refusal order is deliberate and load-bearing: the DECLARED-SET check runs before any
/// checkout, commit or push, so a refusal leaves the working tree byte-identical to how
/// it was found.
fn land_machine_pr(actor: &str, phase: &str, a: &ActionArgs) -> anyhow::Result<()> {
    // No issue: a machine landing belongs to NO spec, and it must not borrow one. Its
    // record goes to the MACHINE ledger (`machine-landings.jsonl`), never to a
    // per-issue log — issue `0` is a declared harness fixture id whose log the harness
    // writes and sweeps (G1 / G-540), so a real landing recorded there could be erased
    // by the next validation run. `--issue` is accepted only as a decorative anchor on
    // the event, never as the record's destination.
    let anchor = a.issue.map(|n| n.to_string()).unwrap_or_default();
    let branch = a.branch.as_deref().unwrap_or("").trim().to_string();
    if branch.is_empty() {
        anyhow::bail!(
            "land-machine-pr requires --branch maint/<name> — the head branch is never defaulted, because an unnamed PR is not an identifiable review subject"
        );
    }
    let tail = branch.strip_prefix("maint/").unwrap_or("");
    if !branch.starts_with("maint/") || tail.trim().is_empty() {
        anyhow::bail!(
            "land-machine-pr lands from the machine namespace only: --branch must be `maint/<name>` (got `{}`). A second namespace would be a second place to look for machine landings",
            branch
        );
    }
    if branch.chars().any(|c| c.is_whitespace()) {
        anyhow::bail!("--branch must not contain whitespace: `{}`", branch);
    }
    // The machine landing surface COMPOSES the spec surface plus the durable test
    // suites, MINUS the named `MACHINE_SURFACE_EXCLUSIONS` (spec records whose CI legs
    // this gate cannot run), so a suite row asserting a machine-owned guard can land
    // without widening the spec gate (`maint-pr` keeps `MAINT_LANDING_PATHS`).
    let machine_paths = machine_landing_paths();
    let paths: &[&str] = &machine_paths;
    // The declared set is `--path` (or a manifest keyed by the optional anchor).
    let declared = declared_staging_set(a.issue.unwrap_or(0), &a.paths)?;
    if declared.is_empty() {
        anyhow::bail!(
            "REFUSED: land-machine-pr stages ONLY a DECLARED path set and none was declared. Pass `--path <repo-relative>` once per path this PR carries (repeatable), or write `.opencode/tmp/<N>/staging-claim.txt`. A verb that stages 'every dirty in-domain path' is what swept three foreign files onto `main` in #3271."
        );
    }
    assert_declared_in_domain(EventSink::Machine, actor, phase, &declared, paths)?;
    let root = project_root()?;
    // GUARD A — FIRST, before any write: every dirty in-domain path must be declared.
    // A dirty tree contains paths this landing does not own, and committing them would
    // re-commit #3271's exact error through a new door.
    let scan = maint_scan(&root, paths)?;
    if scan.dirty_scoped.is_empty() {
        // Nothing to commit. Either a previous attempt already committed (a MERGED PR →
        // reconcile) or there is genuinely nothing to land.
        if let Some((n, url)) = find_pr_for_head(&branch, "merged")? {
            println!(
                "MACHINE PR ALREADY MERGED: {} ({}) — no dirty paths left; recording the landing event (reconciled)",
                url, branch
            );
            append_machine_event("land-machine-pr", actor, phase, "success",
                &format!("reconciled already-merged MACHINE PR {} ({})", url, branch),
                &[("branch", branch.as_str()), ("pr", n.as_str()), ("url", url.as_str()), ("merged", "true"), ("reconciled", "true"), ("issue", anchor.as_str())])?;
            return Ok(());
        }
        println!(
            "NO-OP: land-machine-pr: nothing dirty under the landing surface and no merged `{}` PR — nothing to land",
            branch
        );
        return Ok(());
    }
    let undeclared: Vec<String> = scan.dirty_scoped.iter().filter(|p| !declared.iter().any(|d| d == *p)).cloned().collect();
    if !undeclared.is_empty() {
        append_machine_event("staging.refused", actor, phase, "blocked",
            &format!("land-machine-pr refused {} undeclared dirty path(s) for `{}`", undeclared.len(), branch),
            &[("paths", &undeclared.join(", ")), ("reason", "undeclared"), ("branch", branch.as_str()), ("issue", anchor.as_str())])?;
        anyhow::bail!(
            "REFUSED: the working tree contains {} dirty in-domain path(s) that this landing does NOT declare: {}.\n\
             land-machine-pr lands ONLY the paths it is handed. An undeclared dirty path is somebody else's work-in-progress — the Toolsmith's, the Machinist's, the human's — and committing it inside a commit message that describes THIS landing is exactly the sweep this verb exists to prevent. Nothing was staged, committed or pushed; the tree is untouched.\n\
             Remedy: declare it (`--path {}`) if it is part of this landing, or leave the tree as-is and land from that hand's own reviewed PR.",
            undeclared.len(),
            undeclared.join(", "),
            undeclared.join(" --path ")
        );
    }
    // GUARD B — independent ownership: a declared path another live branch owns is still
    // refused, and a declared path attributable to nobody is refused unless the
    // declaration names it (which it does, by construction, from here on).
    attribute_landing_paths(EventSink::Machine, &format!("`{}`", branch), actor, phase, &root, &scan.landing, None, Some(&branch), &declared)?;
    refuse_real_dirty(&format!("`{}`", branch), &scan.real_dirty)?;
    reconcile_lossless_set(&root, &scan.exempt)?;
    pathspec_clobber_guard(&root, paths, &scan.dirty_scoped)?;
    let title = a.title.clone().unwrap_or_else(|| format!("Machine: {} files (reviewed PR)", declared.len()));
    commit_paths_on_branch(&branch, paths, &title)?;
    let body = match a.body_file.as_deref() {
        Some(f) => std::fs::read_to_string(f).unwrap_or_else(|_| format!("Reviewed machine landing on `{}`.", branch)),
        None => format!(
            "Reviewed machine landing on `{}`.\n\nDeclared paths ({}):\n{}\n",
            branch,
            declared.len(),
            declared.iter().map(|p| format!("- `{}`", p)).collect::<Vec<_>>().join("\n")
        ),
    };
    let (pr_n, url) = open_or_replace_maint_pr(&branch, &title, &body)?;
    // The reviewed merge: wait for the REQUIRED check to be green, then merge WITHOUT
    // `--admin`. That is the whole difference from `maint-pr`.
    await_required_checks(&pr_n)?;
    let merge_cmd = run_gh(&["pr", "merge", &pr_n, "--squash"]);
    await_maint_pr_merged(&pr_n).map_err(|e| match &merge_cmd {
        Ok(_) => e,
        Err(me) => anyhow::anyhow!("{} (the merge command also failed: {})", e, me),
    })?;
    let merge_cmd_error = match merge_cmd {
        Ok(_) => false,
        Err(me) => {
            println!(
                "NOTE: `gh pr merge` reported an error but the PR is MERGED — the merge landed; recording success ({})",
                me
            );
            true
        }
    };
    // Best-effort head hygiene — never fatal, never a checkout. The remote head goes via
    // `delete_branch_on_merge` (NOT `--delete-branch`, #3192).
    let _ = run_cmd("git", &["branch", "-D", &branch]);
    let declared_join = declared.join(", ");
    let mut attrs: Vec<(&str, &str)> = vec![
        ("branch", branch.as_str()),
        ("pr", pr_n.as_str()),
        ("url", url.as_str()),
        ("merged", "true"),
        ("check", "validate:SUCCESS"),
        ("paths", declared_join.as_str()),
    ];
    if merge_cmd_error {
        attrs.push(("merge_cmd_error", "true"));
    }
    append_machine_event("land-machine-pr", actor, phase, "success",
        &format!("merged reviewed MACHINE PR {} ({})", url, branch), &attrs)?;
    println!("MACHINE PR MERGED: {} ({})", url, branch);
    Ok(())
}

/// The success-only post-audit gate: leaving `post-audit` for `cleanup` (the road
/// to `done`) requires the SPEC MAINT PR to have MERGED. Ok iff the issue's event
/// log carries a `maint-pr` event with `merged: true`. A restart exit
/// (`post-audit → <phase>`) does NOT consult this — the run is not done, so the
/// maintenance PR is not required yet. Net effect: `done` is unreachable unless
/// the maintenance PR merged.
fn maint_pr_merged(issue: u32) -> anyhow::Result<()> {
    // THREE CAUSES, not two (#3201 gate 3). The question this gate asks is not
    // "did a merge happen" — it is "was the post-audit landing obligation DISCHARGED",
    // and there are three ways that can be true:
    //   1. the gate ran and merged (`maint-pr`, merged:true)         — measured
    //   2. the gate was correctly WAIVED (`maint-pr.waived`, waived:true) — DECLARED
    //   3. (not a cause) the gate was simply never run                — blocked
    //
    // **Deliberately NOT `Measured<bool>`.** A waiver is a DECLARED fact; no
    // measurement can produce it, so forcing it into the measurement carrier would
    // collapse `waived` into `Unknown` and destroy the very distinction the waiver
    // exists to create. A stated boundary beats a false generalisation.
    //
    // Why a waiver is needed at all: `post_audit_maint_pr` builds its change set from
    // the WHOLE working tree, so while another live spec holds the root its in-flight
    // work is what the gate would stage. For such a spec the honest outcome is "there
    // was none of MY work to land" — an outcome the machine could not express, so it
    // read a correct NO-OP as a failure and the only way out was a false `merged:true`.
    let events = read_issue_events(issue);
    let merged = events
        .iter()
        .any(|e| e.event_name == "maint-pr" && e.attributes.get("merged").map(|v| v == "true").unwrap_or(false));
    if merged {
        return Ok(());
    }
    // A waiver satisfies the gate ONLY in its own recorded shape. `waived: true` on a
    // `maint-pr.waived` event is the sole accepted spelling — a bare `merged: false`
    // is not a waiver, and neither is a `maint-pr` event claiming a waiver, so a
    // later reader can never mistake a waived gate for a passed one.
    let waived = events
        .iter()
        .filter(|e| e.event_name == "maint-pr.waived" && e.attributes.get("waived").map(|v| v == "true").unwrap_or(false))
        .count();
    if waived == 1 {
        return Ok(());
    }
    if waived > 1 {
        return Err(anyhow::anyhow!(
            "{} `maint-pr.waived` events are recorded — a waiver is SINGLE-USE (one per spec, like `reconcile-verdict`'s supersede). Multiple waivers mean the gate was waived, then something tried to waive it again; investigate the record rather than proceeding. Required before `post-audit → cleanup`",
            waived
        ));
    }
    Err(anyhow::anyhow!(
        "no merged SPEC MAINT PR recorded — run `maint-pr` (it opens ONE `maint/<N>` PR, force-merges it as the privileged writer (`--admin`), and records a `maint-pr` event with merged:true). When a `maint/<N>` PR already MERGED but its event was never recorded, re-running `maint-pr` reconciles it: nothing left to commit + a merged maint PR records the event instead of a NO-OP. **When this spec owes no post-audit work of its own** (the product-doc diff against `origin/main` is measurably EMPTY and the only dirty paths belong to another live spec), the gate is correctly WAIVED instead: `--action maint-pr-waive --reason \"<why>\"` records `maint-pr.waived` (waived:true, merged:false) after verifying that emptiness itself. Required before `post-audit → cleanup`"
    ))
}

/// The product-doc paths whose sync the post-audit gate exists to land. ONE list,
/// shared by the waiver's emptiness measurement and the docs it names.
const PRODUCT_DOC_PATHS: [&str; 5] = [
    "docs/ARCHITECTURE.md", "docs/CLI_GUIDE.md", "docs/SETUP.md", "docs/SECURITY.md", "docs/FAQ.md",
];

/// **Waive the post-audit SPEC MAINT gate** for a spec with nothing of its own to land
/// (#3201 gate 3).
///
/// `maint_pr_merged` could only express "a `maint-pr` event merged". A spec whose
/// post-audit work set is EMPTY — because the only dirty paths in the tree belong to
/// ANOTHER live spec holding the root — has no merge to record, so a correct NO-OP
/// read as a gate failure and the only route out was a FALSE `merged: true` over
/// someone else's unreviewed work. This action makes the correct outcome expressible.
///
/// **The waiver is non-gameable, on the run's own established pattern
/// (`reconcile-verdict`):**
/// - **orchestrator-only** (the role that runs the gate), via `ACTION_SPECS`;
/// - **`--reason` required and non-empty** — a waiver with no stated cause is an
///   unexplained bypass;
/// - **POSITIVE EVIDENCE REQUIRED, never a bare assertion** — the machine measures
///   `git diff origin/main -- <product docs>` ITSELF and refuses unless it is EMPTY.
///   A waiver claimable without measuring is worse than no waiver: it would be a
///   self-certified bypass, indistinguishable in the record from a real NO-OP;
/// - **single-use** — one waiver per spec, so it cannot become a habit;
/// - **recorded as its own event kind** (`maint-pr.waived`, `waived: true`,
///   `merged: false`) so no later reader can mistake a waived gate for a passed one.
///
/// **Deliberately NOT `Measured<bool>`** (see `maint_pr_merged`): a waiver is a
/// DECLARED fact that no measurement can produce. The emptiness measurement decides
/// whether the waiver is *permitted*; it does not *become* the waiver.
fn waive_maint_pr(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let phase = current_phase(issue)?;
    let reason = a.reason.as_deref().map(|s| s.trim().to_string()).unwrap_or_default();
    if reason.is_empty() {
        anyhow::bail!(
            "maint-pr-waive requires --reason \"<why this spec owes no post-audit work of its own>\" — an unexplained waiver is indistinguishable from a bypass, and the reason is what a later reader judges"
        );
    }
    // SINGLE-USE. A second waiver means something is wrong with the record or the
    // round's understanding of its own scope; it must be investigated, not accumulated.
    let prior = read_issue_events(issue)
        .iter()
        .filter(|e| e.event_name == "maint-pr.waived")
        .count();
    if prior > 0 {
        anyhow::bail!(
            "a `maint-pr.waived` event is ALREADY recorded for #{} — a waiver is single-use (like `reconcile-verdict`'s supersede). If the first waiver was wrong, that is a record question for the human, not a second waiver",
            issue
        );
    }
    // A merged gate needs no waiver, and silently allowing both would record a waiver
    // beside a real merge — two contradictory claims about one gate.
    if read_issue_events(issue).iter().any(|e| e.event_name == "maint-pr" && e.attributes.get("merged").map(|v| v == "true").unwrap_or(false)) {
        anyhow::bail!(
            "the SPEC MAINT PR for #{} already MERGED — there is nothing to waive. The gate is satisfied by the merge; a waiver beside a merge records two contradictory claims about one gate",
            issue
        );
    }
    // THE MEASUREMENT — the machine proves the emptiness itself, in the product-doc
    // dimension the gate is about. Three-state, and only a measured EMPTY permits.
    let mut args: Vec<&str> = vec!["diff", "--name-only", "origin/main", "--"];
    args.extend(PRODUCT_DOC_PATHS.iter().copied());
    let changed: Vec<String> = match run_cmd_exit("git", &args) {
        Ok((0, out, _)) => out.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect(),
        Ok((code, _, err)) => {
            let detail = err.trim();
            anyhow::bail!(
                "REFUSED: cannot waive — the product-doc emptiness measurement did not complete (`git diff --name-only origin/main -- <product docs>` exited {}{}). A waiver that cannot PROVE the emptiness is a self-certified bypass, which is worse than no waiver. Restore the git read and retry",
                code,
                if detail.is_empty() { String::new() } else { format!(": {}", summarise_payload(detail)) }
            );
        }
        Err(e) => anyhow::bail!(
            "REFUSED: cannot waive — the product-doc emptiness measurement could not run: {}. A waiver must be backed by a measurement the machine makes itself",
            e
        ),
    };
    if !changed.is_empty() {
        anyhow::bail!(
            "REFUSED: cannot waive #{} — the product-doc diff against `origin/main` is NOT empty. This spec DOES owe a post-audit doc sync ({} path(s): {}), so the gate must actually run (`maint-pr`), not be waived. A waiver is only for a spec with nothing of its own to land",
            issue,
            changed.len(),
            changed.join(", ")
        );
    }
    append_event_attrs(
        issue,
        "maint-pr.waived",
        actor,
        phase.as_str(),
        "success",
        &format!("post-audit SPEC MAINT gate WAIVED for #{}: {}", issue, reason),
        &[
            // The two flags are the contract `maint_pr_merged` reads. `merged: false`
            // is stated EXPLICITLY so a waiver can never be misread as a merge.
            ("waived", "true"),
            ("merged", "false"),
            ("reason", reason.as_str()),
            ("product_doc_diff", "empty"),
            ("measured_paths", PRODUCT_DOC_PATHS.join(", ").as_str()),
        ],
    )?;
    println!(
        "MAINT GATE WAIVED: #{} — the product-doc diff against `origin/main` is measurably EMPTY ({} checked), so this spec owes no post-audit doc sync of its own. Recorded as `maint-pr.waived` (waived:true, merged:false) — a WAIVER, never a merge. Reason: {}",
        issue,
        PRODUCT_DOC_PATHS.join(", "),
        reason
    );
    println!("NOTE: the `## Final Status` comment must carry this waiver and its reason, so a later reader cannot mistake a waived gate for a passed one.");
    Ok(())
}

// ── Dispatch markers (#3201 — absence with two meanings) ─────────────────────
//
// A dispatch to a subagent leaves NOTHING on disk. "The role is working" and "the
// dispatch never started" are therefore the SAME observed state: no verdict, no
// draft, no file. On #3201 a tester was dispatched against a commit, the branch
// moved before that dispatch produced anything, and the round would have waited on
// a verdict that could never arrive — a SILENT STALL, the worst failure mode
// because it looks exactly like patience.
//
// The fix turns the absence into a POSITIVE SIGNAL, in two halves:
//
//   1. `dispatch --role <role> [--target <sha>]` RECORDS the commit the role was
//      told to read, before the role runs. A dispatch can no longer be invisible,
//      so "not started" stops meaning "maybe running".
//   2. The CONTEXT BLOCK renders every recorded dispatch with a verdict of its own
//      — CURRENT / STALE / SUPERSEDED / UNMEASURED — and prints an explicit
//      `none recorded` line when there is no record at all. Staleness is thus a
//      REPORTED fact, never something a reader has to infer from silence.
//
// **What the machine can and cannot know (the boundary is the design).** The
// machine can DETECT a moved tip — it reads git — but a move landing after the
// target is equally consistent with "the dispatched role finished its own work"
// (the tester's suite commit is routine, G-357) and with "the dispatch never
// started", and no per-role git identity distinguishes them. Declaring a
// supersession on a moved tip alone would be a FALSE record, so the DECLARATION is
// an action the Orchestrator calls — `dispatch-superseded --role <role> --reason
// <why>` — which writes `.opencode/tmp/<issue>/dispatch-superseded-<role>.md`
// carrying the targeted commit and the reason. That marker is what makes an empty
// directory mean "never started" rather than "maybe running". The machine's own
// contribution is the two things it CAN do: keep the target (so the comparison
// exists at all) and render the comparison (so a stale dispatch is never silent).
//
// A re-dispatch OVERWRITES the role's record and CLEARS its marker (the
// supersession is resolved); the event log keeps both facts append-only.

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DispatchRecord {
    role: String,
    /// The commit the role was told to read.
    target: String,
    #[serde(default)]
    branch: String,
    #[serde(default)]
    phase: String,
    #[serde(default)]
    round: u32,
    #[serde(default, rename = "recordedAt")]
    recorded_at: String,
}

/// `.opencode/tmp/<issue>/` — the issue's scratch dir (same dir the timeline
/// drafts live in; the dispatch files are named so the draft flush never mistakes
/// one for a comment body — its set is a fixed list of filenames).
fn dispatch_dir(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()))
}

fn dispatch_record_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-{}.json", role)))
}

fn dispatch_marker_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-superseded-{}.md", role)))
}

fn read_dispatch_record(issue: u32, role: &str) -> Option<DispatchRecord> {
    let raw = std::fs::read_to_string(dispatch_record_path(issue, role).ok()?).ok()?;
    serde_json::from_str::<DispatchRecord>(&raw).ok()
}

/// Every recorded dispatch for `issue`, sorted by role. An unreadable record is
/// reported rather than dropped: a corrupt dispatch record is exactly the sort of
/// silence this mechanism exists to remove.
fn read_dispatch_records(issue: u32) -> Vec<DispatchRecord> {
    let Ok(dir) = dispatch_dir(issue) else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(&dir) else { return Vec::new() };
    let mut out: Vec<DispatchRecord> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let role = name.strip_prefix("dispatch-")?.strip_suffix(".json")?;
            if role.starts_with("superseded-") {
                return None;
            }
            let raw = std::fs::read_to_string(e.path()).ok()?;
            serde_json::from_str::<DispatchRecord>(&raw).ok()
        })
        .collect();
    out.sort_by(|a, b| a.role.cmp(&b.role));
    out
}

/// True when a supersession marker exists for `role`.
fn dispatch_superseded_marker(issue: u32, role: &str) -> Option<String> {
    std::fs::read_to_string(dispatch_marker_path(issue, role).ok()?).ok()
}

/// The commit dispatch comparison is against: the spec branch's published tip, its
/// local ref, else `HEAD` (the serving tree). TRI-STATE — an unresolvable tip is
/// `Unknown`, never a default, because "the tip did not move" must never be
/// inferred from a failed read.
fn current_dispatch_tip(issue: u32) -> Measured<String> {
    let branch = format!("spec/{}", issue);
    for rev in [format!("origin/{}", branch), branch.clone()] {
        if let Ok(out) = run_cmd("git", &["rev-parse", "--verify", &rev]) {
            let s = out.trim().to_string();
            if !s.is_empty() && s != rev {
                return Measured::Known(s);
            }
        }
    }
    match run_cmd("git", &["rev-parse", "HEAD"]) {
        Ok(out) => {
            let s = out.trim().to_string();
            if s.is_empty() {
                Measured::Unknown("`git rev-parse HEAD` returned nothing".to_string())
            } else {
                Measured::Known(s)
            }
        }
        Err(e) => Measured::Unknown(format!(
            "could not resolve the spec tip (`git rev-parse HEAD` failed): {}",
            e
        )),
    }
}

/// Two commit ids name the same commit. Git abbreviates (a recorded target may be
/// a 7-char prefix of the resolved tip), so a prefix relation counts — but only
/// once both sides are long enough to be a commit id at all.
fn same_commit(a: &str, b: &str) -> bool {
    let (a, b) = (a.trim(), b.trim());
    if a.is_empty() || b.is_empty() {
        return false;
    }
    if a == b {
        return true;
    }
    a.len().min(b.len()) >= 7 && (a.starts_with(b) || b.starts_with(a))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DispatchState {
    Current,
    Stale,
    Superseded,
    /// The tip could not be read — the dispatch is UNVERIFIED, never "current".
    Unmeasured,
}

impl DispatchState {
    fn as_str(self) -> &'static str {
        match self {
            DispatchState::Current => "current",
            DispatchState::Stale => "stale",
            DispatchState::Superseded => "superseded",
            DispatchState::Unmeasured => "unmeasured",
        }
    }
}

struct DispatchStatus {
    role: String,
    target: String,
    state: DispatchState,
    reason: String,
    tip: Option<String>,
    why: String,
    recorded_at: String,
}

/// Resolve each recorded dispatch against the CURRENT tip. A marker for a role
/// with no surviving record still yields a status — a supersession must never
/// disappear just because the record it superseded was cleaned up.
fn dispatch_statuses(issue: u32) -> Vec<DispatchStatus> {
    let tip = current_dispatch_tip(issue);
    let mut out: Vec<DispatchStatus> = Vec::new();
    for rec in read_dispatch_records(issue) {
        let marker = dispatch_superseded_marker(issue, &rec.role);
        let (state, reason) = match marker {
            Some(md) => (DispatchState::Superseded, marker_reason(&md)),
            None => match &tip {
                Measured::Known(t) if same_commit(&rec.target, t) => (DispatchState::Current, String::new()),
                Measured::Known(_) => (DispatchState::Stale, String::new()),
                Measured::Unknown(_) => (DispatchState::Unmeasured, String::new()),
            },
        };
        let (tip_sha, why) = match &tip {
            Measured::Known(t) => (Some(t.clone()), String::new()),
            Measured::Unknown(w) => (None, w.clone()),
        };
        out.push(DispatchStatus {
            role: rec.role,
            target: rec.target,
            state,
            reason,
            tip: tip_sha,
            why,
            recorded_at: rec.recorded_at,
        });
    }
    // A marker whose record is gone (scratch cleaned, or a role never re-dispatched).
    let known: Vec<String> = out.iter().map(|s| s.role.clone()).collect();
    if let Ok(dir) = dispatch_dir(issue) {
        let mut extra: Vec<(String, String)> = std::fs::read_dir(dir)
            .map(|entries| {
                entries
                    .flatten()
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().to_string();
                        let role = name.strip_prefix("dispatch-superseded-")?.strip_suffix(".md")?.to_string();
                        let md = std::fs::read_to_string(e.path()).ok()?;
                        Some((role, md))
                    })
                    .filter(|(role, _)| !known.iter().any(|k| k == role))
                    .collect()
            })
            .unwrap_or_default();
        extra.sort_by(|a, b| a.0.cmp(&b.0));
        for (role, md) in extra {
            out.push(DispatchStatus {
                role,
                target: marker_target(&md).unwrap_or_else(|| "(no recorded target)".to_string()),
                state: DispatchState::Superseded,
                reason: marker_reason(&md),
                tip: match &tip {
                    Measured::Known(t) => Some(t.clone()),
                    Measured::Unknown(_) => None,
                },
                why: match &tip {
                    Measured::Unknown(w) => w.clone(),
                    _ => String::new(),
                },
                recorded_at: String::new(),
            });
        }
    }
    out.sort_by(|a, b| a.role.cmp(&b.role));
    out
}

/// The `- reason: ` line of a supersession marker (empty when absent).
fn marker_reason(md: &str) -> String {
    marker_field(md, "- reason:").unwrap_or_default()
}

fn marker_target(md: &str) -> Option<String> {
    marker_field(md, "- targeted commit:")
}

fn marker_field(md: &str, key: &str) -> Option<String> {
    md.lines()
        .find_map(|l| l.trim().strip_prefix(key))
        .map(|v| v.trim().trim_matches('`').trim().to_string())
        .filter(|v| !v.is_empty())
}

/// The one-line renderings of every dispatch, as `(label, text)` pairs — derived
/// from ONE `dispatch_statuses` read so the text block and the JSON block can
/// never disagree about a role's state.
fn dispatch_lines(issue: u32, statuses: &[DispatchStatus]) -> Vec<(String, String)> {
    if statuses.is_empty() {
        return vec![(
            "Dispatch:".to_string(),
            format!(
                "none recorded (.opencode/tmp/{}/dispatch-<role>.json absent) — a dispatch is recorded with `--action dispatch --role <r>` BEFORE the role runs, so an empty directory means the role NEVER STARTED rather than 'maybe running'",
                issue
            ),
        )];
    }
    statuses
        .iter()
        .map(|s| {
            let text = match s.state {
                DispatchState::Current => format!(
                    "{} targeted {} — CURRENT (tip is {})",
                    s.role,
                    s.target,
                    s.tip.as_deref().unwrap_or(&s.target)
                ),
                DispatchState::Stale => format!(
                    "{} targeted {} — STALE: tip is now {}. The artifact this role was told to read may be gone, so a verdict may never arrive. Verify the artifact at the target before waiting; when nothing landed, declare it (`--action dispatch-superseded --role {} --reason \"<why>\"`) and re-dispatch against the current tip, stating in the brief what changed",
                    s.role,
                    s.target,
                    s.tip.as_deref().unwrap_or("<unresolved>"),
                    s.role
                ),
                DispatchState::Superseded => format!(
                    "{} targeted {} — SUPERSEDED{}. This dispatch is VOID, not pending: re-dispatch against the current tip{}",
                    s.role,
                    s.target,
                    if s.reason.is_empty() { String::new() } else { format!(" ({})", s.reason) },
                    if s.recorded_at.is_empty() { String::new() } else { format!(" (recorded {})", s.recorded_at) }
                ),
                DispatchState::Unmeasured => format!(
                    "{} targeted {} — UNMEASURED: {}. Treat this dispatch as unverified, never as current",
                    s.role, s.target, s.why
                ),
            };
            ("Dispatch:".to_string(), text)
        })
        .collect()
}

/// `dispatch` — record the commit a role was dispatched against, BEFORE it runs.
fn record_dispatch(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch")?;
    let phase = current_phase(issue)?;
    let (target, source) = match a.target.as_deref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(t) => {
            if !is_hex_sha(t) {
                anyhow::bail!(
                    "dispatch --target `{}` is not a commit sha (7–40 hex characters) — record the commit the role is being told to read, not a branch name or prose; a target the machine cannot compare against the tip re-creates the ambiguity this record exists to remove",
                    t
                );
            }
            (t.to_string(), "explicit --target".to_string())
        }
        None => match current_dispatch_tip(issue) {
            Measured::Known(t) => (t, "resolved spec tip".to_string()),
            Measured::Unknown(why) => anyhow::bail!(
                "cannot record a dispatch with no target: {} — pass `--target <sha>` naming the commit the role is told to read (a record with no target cannot be compared against the tip, so it would re-create the ambiguity it exists to remove)",
                why
            ),
        },
    };
    let branch = format!("spec/{}", issue);
    let (round, _) = retry_state(issue);
    let rec = DispatchRecord {
        role: role.clone(),
        target: target.clone(),
        branch: branch.clone(),
        phase: phase.as_str().to_string(),
        round,
        recorded_at: ports().clock.now_rfc3339(),
    };
    let path = dispatch_record_path(issue, &role)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&rec)?)?;
    // A re-dispatch RESOLVES any prior supersession for this role — the marker is
    // the record of a void dispatch, and this one is new work.
    let marker = dispatch_marker_path(issue, &role)?;
    let cleared = std::fs::remove_file(&marker).is_ok();
    append_event_attrs(
        issue,
        "dispatch.recorded",
        actor,
        phase.as_str(),
        "success",
        &format!("dispatch to {} recorded against {}", role, short_sha(&target)),
        &[
            ("role", role.as_str()),
            ("target", target.as_str()),
            ("branch", branch.as_str()),
            ("round", &round.to_string()),
            ("target_source", source.as_str()),
        ],
    )?;
    println!(
        "DISPATCH RECORDED: {} @ {} ({}) — round {}; the context block now compares this target against the tip, so a moved branch is a REPORTED fact, not a silence",
        role,
        short_sha(&target),
        source,
        round
    );
    if cleared {
        println!("NOTE: cleared a prior supersession marker for `{}` — this dispatch supersedes it", role);
    }
    Ok(())
}

/// `dispatch-superseded` — declare a recorded dispatch VOID and place the marker.
fn record_dispatch_superseded(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch-superseded")?;
    let reason = a.reason.as_deref().map(|s| s.trim().to_string()).unwrap_or_default();
    if reason.is_empty() {
        anyhow::bail!(
            "dispatch-superseded requires --reason \"<why this dispatch is void>\" — the marker's whole value is that a later reader can tell WHY the round carried no result"
        );
    }
    let Some(rec) = read_dispatch_record(issue, &role) else {
        anyhow::bail!(
            "no recorded dispatch for `{}` on #{} — nothing to supersede. A dispatch is recorded with `--action dispatch --role {}` before the role runs; declaring an UNRECORDED dispatch superseded would assert a fact the machine never had, and would make the marker indistinguishable from a fabricated one",
            role, issue, role
        );
    };
    let phase = current_phase(issue)?;
    let (tip_render, tip_attr) = match current_dispatch_tip(issue) {
        Measured::Known(t) => (format!("`{}`", t), t),
        Measured::Unknown(w) => (format!("could not measure ({})", w), String::new()),
    };
    let marker = dispatch_marker_path(issue, &role)?;
    if let Some(parent) = marker.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let body = format!(
        "# Dispatch superseded — {role}\n\n\
         - role: {role}\n\
         - targeted commit: `{target}`\n\
         - recorded at: {recorded}\n\
         - tip at supersession: {tip}\n\
         - reason: {reason}\n\
         - recorded: {now}\n\n\
         This dispatch produced nothing and will produce nothing: it is VOID, not pending. An empty\n\
         directory therefore means the role NEVER STARTED rather than 'maybe running'.\n\n\
         Re-dispatch against the current tip, and state in the new brief what changed since the\n\
         targeted commit so the role does not re-derive work already done.\n\n\
         *Recorded by the pipeline state machine (`dispatch-superseded`).*\n",
        role = role,
        target = rec.target,
        recorded = if rec.recorded_at.is_empty() { "(unknown)".to_string() } else { rec.recorded_at.clone() },
        tip = tip_render,
        reason = reason,
        now = ports().clock.now_rfc3339(),
    );
    std::fs::write(&marker, body)?;
    let marker_rel = format!(".opencode/tmp/{}/dispatch-superseded-{}.md", issue, role);
    let mut attrs: Vec<(&str, &str)> = vec![
        ("role", role.as_str()),
        ("target", rec.target.as_str()),
        ("reason", reason.as_str()),
        ("marker", marker_rel.as_str()),
    ];
    if !tip_attr.is_empty() {
        attrs.push(("tip", tip_attr.as_str()));
    }
    append_event_attrs(
        issue,
        "dispatch.superseded",
        actor,
        phase.as_str(),
        "success",
        &format!("dispatch to {} against {} declared VOID: {}", role, short_sha(&rec.target), reason),
        &attrs,
    )?;
    println!(
        "DISPATCH SUPERSEDED: {} — targeted {}; tip was {}; reason: {}",
        role,
        short_sha(&rec.target),
        tip_render,
        reason
    );
    println!(
        "MARKER WRITTEN: {} (an empty directory now means 'never started')",
        marker.display()
    );
    Ok(())
}

/// The `--role` for the dispatch actions: required, and a KNOWN pipeline agent —
/// a mistyped role would record a dispatch nobody can be held to, which is the same
/// absence-with-two-meanings one level in.
fn validated_role(a: &ActionArgs, action: &str) -> anyhow::Result<String> {
    let role = a.role.as_deref().unwrap_or("").trim().to_ascii_lowercase();
    if role.is_empty() {
        anyhow::bail!("{} requires --role <agent> (the dispatched role)", action);
    }
    let mut known: Vec<String> = load_config()?.agents.keys().cloned().collect();
    known.sort();
    if !known.iter().any(|k| *k == role) {
        anyhow::bail!(
            "{} --role `{}` is not a pipeline agent — known roles: {}. A mistyped role records a dispatch no agent can answer for",
            action, role, known.join(", ")
        );
    }
    Ok(role)
}

/// The most recent `staging.deferred` note for `issue`, as a one-line rendering
/// (`<N> path(s) held by <owners> — re-run after the round ends`), or `None` when
/// this round has never deferred a landing set.
///
/// A DEFERRED landing set and an EMPTY one are different facts (#3243): when
/// `maint-pr` refuses because another live spec owns the dirty paths, this round has
/// nothing of its OWN to land — not "no post-audit changes". Read from the
/// append-only record so the rendering cannot drift from what actually happened.
fn last_staging_deferral(issue: u32) -> Option<String> {
    read_issue_events(issue)
        .into_iter()
        .rev()
        .find(|e| e.event_name == "staging.deferred")
        .map(|e| {
            let count = e.attributes.get("paths").map(|p| p.split(',').filter(|s| !s.trim().is_empty()).count()).unwrap_or(0);
            let owners = e.attributes.get("owners").cloned().unwrap_or_else(|| "another spec".to_string());
            format!(
                "{} path(s) held by {} — this round has NOTHING OF ITS OWN to land (the landing set is DEFERRED, not empty). Re-run `maint-pr` once that round ends and releases the root, or land them in their own spec",
                count, owners
            )
        })
}

/// Swap an issue's phase label from `from` to `to` (removes the source label,
/// adds the target label, keeping any non-phase labels).
fn swap_phase_label(issue: u32, from: Phase, to: Phase) -> anyhow::Result<()> {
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

fn current_phase(issue: u32) -> anyhow::Result<Phase> {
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
fn find_impl_plan(issue: u32) -> Option<u32> {
    let _ = issue;
    None
}

/// Resolve the ephemeral A2A working file for a feature issue.
fn triage_a2a_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("triage.md"))
}

/// The heading-line marker the QA Expert uses in its A2A section to declare which
/// feature-domain test suites were seeded (`**Feature tests:** a, b`).
const FEATURE_TESTS_PREFIX: &str = "**Feature tests:**";

/// The raw tokens after the QA Expert's `**Feature tests:**` marker, wherever the
/// marker appears on a line (see `parse_feature_names` for the position rationale).
/// One token per comma-separated entry, backticks trimmed.
fn feature_test_marker_tokens(a2a: &str) -> Vec<String> {
    section(a2a, "## QA Expert")
        .lines()
        .map(|l| l.trim().trim_start_matches(|c: char| c == '>' || c == ' ').trim())
        .filter_map(|l| l.find(FEATURE_TESTS_PREFIX).map(|i| &l[i + FEATURE_TESTS_PREFIX.len()..]))
        .flat_map(|rest| rest.split(','))
        .map(|s| s.trim().trim_matches('`').trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// True when the token is the sanctioned **"no suites, deliberately"** declaration:
/// the literal `none`, case-insensitive, optionally parenthesised (`(none)`), with
/// optional surrounding backticks and trailing punctuation. A docs-only spec seeds
/// no durable suite, and without this form QA wrote bare `none`, which the token
/// parser read as a suite NAME and the G-240 shape warning then fired on (#3196).
fn feature_tests_none_token(token: &str) -> bool {
    let t = token.trim().trim_matches(|c: char| matches!(c, '(' | ')' | '`' | '.' | ';'));
    t.eq_ignore_ascii_case("none")
}

/// True when the QA declaration says this spec deliberately seeds NO feature suite.
/// Only an all-`none` declaration counts: `none, foo` is a genuinely mixed/malformed
/// declaration and keeps warning (the G-240 shape check) rather than discarding `foo`.
fn feature_tests_declared_none(a2a: &str) -> bool {
    let tokens = feature_test_marker_tokens(a2a);
    !tokens.is_empty() && tokens.iter().all(|t| feature_tests_none_token(t))
}

/// Parse feature-domain names from the QA Expert's A2A section so the
/// `planning → implementation` transition can persist each suite automatically.
fn parse_feature_names(a2a: &str) -> Vec<String> {
    // Accept the declaration wherever it appears on a line — inside a
    // blockquote (`> **Feature tests:** …`) AND appended after other prose on
    // the same line. Requiring the marker to LEAD the line silently skipped
    // EVERY suite in the planning -> implementation transition when the QA
    // Expert appended the declaration to the end of a paragraph (observed
    // #2877 for the blockquote case and #2897 for the mid-line case).
    feature_test_marker_tokens(a2a)
        .into_iter()
        .filter(|s| !feature_tests_none_token(s))
        .filter(|s| s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_'))
        .collect()
}

/// Idempotently seed the ephemeral A2A working file from the triage template.
/// Returns a note when created. Used by the `triage-init` action and as an auto
/// side-effect of `intake → triage`.
fn ensure_triage_a2a(issue: u32, actor: &str) -> anyhow::Result<Option<String>> {
    let path = triage_a2a_path(issue)?;
    if path.exists() {
        return Ok(None);
    }
    let root = project_root()?;
    let title = get_issue(issue)?
        .map(|i| i.title)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| anyhow::anyhow!("cannot resolve the title of #{} (pass --title)", issue))?;
    let template = root.join("docs").join("agentic-pipeline").join("templates").join("triage-plan-template.md");
    let raw = std::fs::read_to_string(&template)
        .map_err(|_| anyhow::anyhow!("triage template not found (create docs/agentic-pipeline/templates/triage-plan-template.md)"))?;
    let backlog = format!("#{}", issue);
    let seeded = raw
        .replace("{{issue}}", &issue.to_string())
        .replace("<issue>", &issue.to_string())
        .replace("{{title}}", &title)
        .replace("<title>", &title)
        .replace("{{backlog}}", &backlog)
        .replace("<backlog>", &backlog);
    let body = format!("{}{}\n## Discussion\n", TRIAGE_A2A_HEADER, seeded.trim_end());
    std::fs::create_dir_all(path.parent().unwrap())?;
    std::fs::write(&path, &body)?;
    println!("TRIAGE A2A FILE CREATED: {}", path.display());
    append_event(issue, "triage-init", actor, "triage", "success", &path.to_string_lossy().to_string())?;
    Ok(Some(format!("A2A file `{}` seeded", path.display())))
}

/// The `## ` heading each plan section key maps to in the A2A file / template.
fn plan_heading(key: &str) -> &'static str {
    match key {
        "software-architect" => "## Software Architect",
        "ui-ux" => "## UI/UX Expert",
        "qa" => "## QA Expert",
        "summary" => "## Summary",
        "staffing" => "## Staffing Plan",
        "deployment" => "## Deployment Notes",
        "risks" => "## Risks & Mitigations",
        _ => unreachable!("unknown plan key"),
    }
}

/// Plan section keys, in display order, matching the triage-plan template.
const PLAN_KEYS: &[&str] = &["software-architect", "ui-ux", "qa", "summary", "staffing", "deployment", "risks"];

/// Context-read loop guard (hardening after #2694): a triage planner spun on the
/// `context` command 177 times in ~2 minutes without producing any plan content.
/// An agent reads its context once at wake and then works; a streak of this many
/// consecutive `state_machine.call` reads with no intervening state-machine
/// activity means the agent is looping, not working. The `context` action refuses
/// the read once the streak reaches the limit, with a directive to stop and act.
///
/// The limit MUST exceed the largest same-role PARALLEL dispatch wave: a wave of N
/// agents of one role each begins with one context read, and no write event exists
/// until the first of them acts — so N consecutive reads accumulate and a limit ≤ N
/// falsely blocks the (N)th agent. Observed #2893 wave 1: the 4th concurrent
/// developer was blocked at limit 3; staffing runs up to `ceil(points/5)` (=6)
/// developers, so the limit is set above that ceiling. A genuine loop still trips
/// the guard quickly (the refusal is recorded and resets the streak).
const CONTEXT_READ_STREAK_LIMIT: usize = 8;

/// Assemble the plan at the `triage → implementation` transition into the
/// `## Triage Plan` timeline-comment draft (`.opencode/tmp/<issue>/triage-plan.md`),
/// which the transition's `post_pending_comments` then auto-posts ON the feature
/// issue. Single-issue model: no separate Implementation Plan issue is created —
/// the feature issue is the only issue per spec and carries the plan as a comment.
/// Returns `Some(())` when the draft was written (idempotent).
fn assemble_impl_plan(issue: u32, actor: &str) -> anyhow::Result<Option<()>> {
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

/// Count how many times the issue has previously STARTED a phase (from the event
/// log's `phase.started` events). Used to detect a retry re-entry into a phase —
/// the current transition's own `phase.started` is appended AFTER the
/// comment-posting side-effect, so a prior entry means this is a rework.
fn prior_phase_entries(issue: u32, phase: &str) -> u32 {
    read_issue_events(issue)
        .into_iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == phase)
        .count() as u32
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
fn sync_project_status(issue: u32, phase: &str) -> anyhow::Result<()> {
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
fn sync_project_status_inner(issue: u32, phase: &str) -> anyhow::Result<()> {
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
fn plan_feature(plan_issue: u32) -> Option<u32> {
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
fn normalize_line_endings(bytes: Vec<u8>) -> Vec<u8> {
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
fn git_ignored_paths(root: &Path, rel_paths: &[String]) -> anyhow::Result<Vec<String>> {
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

/// Persist one feature-domain test suite `.opencode/tests/<feature>/` to `main`.
/// Returns the number of files persisted (0 when the suite does not exist yet).
/// Reused by the `tests-commit` action and the transition side-effect.
///
/// The WHOLE feature directory is persisted — every regular file at any depth that the
/// REPOSITORY'S IGNORE RULES DO NOT EXCLUDE — not just top-level `*.md`. A QA suite
/// legitimately carries executable levers (`scripts/*.ps1`) and fixtures (`fixtures/**`);
/// persisting only markdown dropped them from `main` SILENTLY and forced a developer to
/// commit them on the spec branch instead (#3197). Silence is the defect: anything that
/// cannot be persisted is collected and the call REFUSES LOUDLY, naming every unpersisted
/// path.
///
/// **The ignore filter (#3237).** `git check-ignore` decides which paths are excluded
/// (`git_ignored_paths` documents why the question must be asked of git), and every
/// EXCLUDED path is NAMED in the action's output. Dropping them silently would make the
/// "the whole feature dir is persisted" claim untrue without saying so — an ignored
/// evidence log is a legitimate resident of the suite directory, so the set difference is
/// information, not noise. There is deliberately NO bypass switch: the persisted set is
/// the set `git add` would accept, and a flag that commits ignored files would restore the
/// exact defect (`main` tracking 2 MB transcripts the spec branch does not).
///
/// TEXT content is persisted LF-normalized (CRLF→LF) and BINARY content is persisted
/// byte-exact — `normalize_line_endings` documents why. The Contents API write bypasses
/// git's clean filter, so an un-normalized write of a Windows working tree (CRLF) put
/// CRLF blobs on `main` while every git-committed blob on `spec/<N>` carries LF, and
/// `sync-spec-branch` then conflicted on EOL alone across whole files (#3145).
fn persist_tests(feature: &str) -> anyhow::Result<usize> {
    let root = project_root()?;
    let dir = root.join(".opencode").join("tests").join(feature);
    if !dir.is_dir() {
        return Ok(0);
    }
    // Recursive, order-stable walk of the feature directory.
    fn walk(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out);
            } else if path.is_file() {
                out.push(path);
            }
        }
    }
    let mut files: Vec<std::path::PathBuf> = Vec::new();
    walk(&dir, &mut files);
    files.sort();
    if files.is_empty() {
        return Ok(0);
    }
    // (absolute path, repo-relative path) — the repo-relative form is what the Contents
    // API writes AND what `git check-ignore` must be asked about, so both derive from ONE
    // computation and cannot disagree.
    let entries: Vec<(std::path::PathBuf, String)> = files
        .iter()
        .map(|path| {
            let rel_suffix = path.strip_prefix(&dir).unwrap_or(path).to_string_lossy().replace('\\', "/");
            (path.clone(), format!(".opencode/tests/{}/{}", feature, rel_suffix))
        })
        .collect();
    // THE IGNORE FILTER: ask the repository which of these it excludes. A measurement
    // failure propagates (fail closed — see `git_ignored_paths`).
    let rels: Vec<String> = entries.iter().map(|(_, rel)| rel.clone()).collect();
    let ignored = git_ignored_paths(&root, &rels)?;
    let (excluded, included): (Vec<(std::path::PathBuf, String)>, Vec<(std::path::PathBuf, String)>) =
        entries.into_iter().partition(|(_, rel)| ignored.iter().any(|i| i == rel));
    if !excluded.is_empty() {
        println!(
            "IGNORED (NOT persisted — excluded by the repository's own ignore rules, as `git check-ignore` reports; named so the persisted set is never silently smaller than the directory): {}",
            excluded.iter().map(|(_, rel)| rel.as_str()).collect::<Vec<_>>().join(", ")
        );
    }
    if included.is_empty() {
        println!(
            "TESTS COMMITTED: feature '{}' (0 file(s)) to main — every path in the suite directory ({}) is excluded by the repository's ignore rules",
            feature,
            excluded.len()
        );
        return Ok(0);
    }
    let repo = gh_repo()?;
    let mut persisted: Vec<std::path::PathBuf> = Vec::with_capacity(included.len());
    let mut failed: Vec<String> = Vec::new();
    for (path, rel) in &included {
        let rel_suffix = rel
            .strip_prefix(&format!(".opencode/tests/{}/", feature))
            .unwrap_or(rel.as_str())
            .to_string();
        let bytes = match std::fs::read(path) {
            Ok(b) => b,
            Err(e) => { failed.push(format!("{} (read failed: {})", rel, e)); continue; }
        };
        let bytes = normalize_line_endings(bytes);
        let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
        match upsert_file(&repo, "main", rel, &encoded, &format!("tests({}): update {}", feature, rel_suffix)) {
            Ok(()) => persisted.push(path.clone()),
            Err(e) => failed.push(format!("{} ({})", rel, e)),
        }
    }
    if !failed.is_empty() {
        anyhow::bail!(
            "{} of {} suite path(s) under .opencode/tests/{} were NOT persisted to main — nothing below is on `main`: {}",
            failed.len(), included.len(), feature, failed.join(", ")
        );
    }
    println!("TESTS COMMITTED: feature '{}' ({} file(s)) to main", feature, included.len());
    // G-200: the Contents-API write advances `origin/main` while the ROOT
    // checkout keeps the seeded suite files dirty (and, on `main`, its local ref
    // lagging). A later branch switch then aborts with "Your local changes /
    // untracked working tree files would be overwritten" even when the content is
    // byte-identical upstream. Best-effort safe reconcile. Never fatal — the
    // upstream suite is already persisted.
    //
    // The note states BOTH facts in one clause: the delivery SUCCEEDED (the writes above
    // are already on `main`) and ONLY the local reconcile was skipped. The earlier
    // wording ("local checkout sync skipped: <git error>") read as a failure of the
    // delivery, one screen under a success line (#3237).
    if let Err(e) = sync_root_checkout_after_tests_commit(&persisted) {
        println!(
            "NOTE: delivery to `main` SUCCEEDED ({} file(s) persisted); only the best-effort local checkout sync was skipped: {}",
            persisted.len(), e
        );
    }
    Ok(included.len())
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
fn sync_root_checkout_after_tests_commit(paths: &[std::path::PathBuf]) -> anyhow::Result<()> {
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
fn seed_triage_plan_body(title: &str) -> anyhow::Result<String> {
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
#[allow(clippy::too_many_arguments)]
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
fn latest_evidence_comment(issue: u32, plan: Option<u32>) -> Option<(String, u32)> {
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

/// Does a comment body carry a `Verdict:` line? Bold- and blockquote-tolerant
/// (mirrors the policy-line parser below): `**Verdict: PASS**` and
/// `> Verdict: **PASS**` both count.
fn has_verdict_line(body: &str) -> bool {
    body.lines().any(line_has_verdict)
}

/// Single-line check: does this line start with a (bold/blockquote/BOM-tolerant)
/// `Verdict:` marker? (BOM: a UTF-8 BOM (U+FEFF) written at the start of a
/// comment body or draft would otherwise hide the verdict line and fail-closed
/// with a confusing "no `Verdict: PASS` line" — observed on #2700.)
fn line_has_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:")
}

/// Whether a line carries an audit-verdict marker — `Verdict: ...` (the
/// `## Audit Verdict` template's first content line) or the legacy
/// `Audit verdict: ...` phrasing. Case-insensitive; tolerant of a leading
/// BOM/blockquote/bold. Used by the audit/cleanup exit guards and by the
/// `audit-record` injection (so a draft written in either phrasing is read).
fn line_has_audit_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:") || t.starts_with("audit verdict:")
}

/// Whether a posted `## Audit Verdict` comment records a SUCCESS verdict (the
/// template's first content line `Verdict: **SUCCESS**`, or the machine's
/// synthesized default). Used by the cleanup exit guard. Tolerant of bolding —
/// the verdict word is matched case-insensitively, and a `restart` line is never
/// read as a success even if its prose mentions the word.
fn audit_verdict_is_success(body: &str) -> bool {
    body.lines().any(|l| {
        if !line_has_audit_verdict(l) {
            return false;
        }
        let t = l.to_lowercase();
        t.contains("success") && !t.contains("restart")
    })
}

/// Run `git` against a specific checkout root. After #2944 the served root may be
/// the per-issue `.serve/<issue>` checkout rather than the process CWD, so the
/// serving guards must resolve branch/HEAD from that checkout. The live adapter
/// prefixes `-C <dir>`; the offline adapter drops it (its store has no checkout
/// dirs) — that difference lives in the ADAPTER now, not in a branch here.
fn run_git_in(dir: &Path, args: &[&str]) -> anyhow::Result<String> {
    ports().git.in_dir(dir, args)
}

/// Per-issue env lease (Spec #2944 Names Block) at
/// `.opencode/state/env-leases/<issue>.json` — the machine's serving record.
/// Written by `dev-env.ps1 -Action Up` when an environment is started; the state
/// machine reads it to learn the per-issue serving checkout, surface the lease in
/// the context block, and (CU-G) validate env-tagged evidence. The `pid` field
/// lets a caller reclaim a lease whose process is dead (R-3.4). Mock mode never
/// reads the real state dir, so the offline harness stays deterministic.
#[derive(Debug, Clone, Deserialize)]
struct EnvLease {
    #[serde(default)]
    issue: u32,
    #[serde(rename = "envId", default)]
    env_id: String,
    #[serde(rename = "servingCheckout", default)]
    serving_checkout: String,
    #[serde(default)]
    pid: u32,
    #[serde(rename = "startedAt", default)]
    started_at: String,
}

/// Absolute path of the per-issue env-lease record.
///
/// Routed through `state_dir()` so the offline harness cannot write LIVE env leases:
/// the harness drives the machine with synthetic issue numbers, and a lease written
/// into the real `.opencode/state/env-leases/` would claim a serving environment for
/// an issue that has none (an absence-with-two-meanings defect one layer down).
/// Live direction is unchanged — with no `FREDO_MOCK_STORE`, `state_dir()` is
/// `project_root()/.opencode/state`, byte-identical to the previous construction.
fn env_lease_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("env-leases").join(format!("{}.json", issue)))
}

/// Human-facing (repo-relative) label of the per-issue env-lease record.
fn env_lease_display(issue: u32) -> String {
    format!(".opencode/state/env-leases/{}.json", issue)
}

/// Read the per-issue env lease (`None` when absent, unparseable, or carrying a
/// mismatched `issue` — a foreign/forged record is never trusted).
fn read_env_lease(issue: u32) -> Option<EnvLease> {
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
fn serving_checkout_root(issue: u32) -> anyhow::Result<PathBuf> {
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
fn serving_checkout_label(issue: u32) -> String {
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
fn serving_currency_ok(issue: u32) -> anyhow::Result<()> {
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
        if let mock_adapters::SpecRefState::Present = mock_adapters::spec_ref_state(issue) {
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
fn serving_record(issue: u32) -> Option<(String, String, String)> {
    if ports().git.is_simulated() {
        return mock_adapters::serving_record(issue);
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
struct EnvEvidence {
    #[serde(rename = "envId", default)]
    env_id: String,
    #[serde(rename = "servingCheckout", default)]
    serving_checkout: String,
    #[serde(rename = "servedCommit", default)]
    served_commit: String,
    #[serde(rename = "dbPath", default)]
    db_path: String,
    #[serde(rename = "manifestPath", default)]
    manifest_path: String,
    #[serde(rename = "appIdentity", default)]
    app_identity: String,
    #[serde(default)]
    endpoints: serde_json::Value,
}

/// Outcome of validating the env evidence record against the intended
/// environment (R-5.2). `present == false` means no env-tagged evidence was
/// evaluated (legacy single-env runs write none) — that is NOT a rejection; the
/// audit only rejects, never deletes.
struct EnvEvidenceCheck {
    present: bool,
    valid: bool,
    reason: String,
    path: String,
}

impl EnvEvidenceCheck {
    fn absent(reason: &str) -> Self {
        Self { present: false, valid: true, reason: reason.to_string(), path: String::new() }
    }
}

fn short_sha(s: &str) -> String {
    s.chars().take(8).collect()
}

/// Generated-artefact paths EXEMPT from the C1 product-subtree diff.
///
/// **This is a NAMED-PATH list, never a glob, never a directory, never a
/// predicate.** C1 exists to prove the product evidence was genuinely re-proved
/// against the tree that will ship, so a general "generated files don't count"
/// rule would let a slice ship real generated product output (a bundled asset, a
/// compiled manifest carrying behavioural content) and skip the re-serve that
/// proves it. Only a path whose content **cannot alter runtime behaviour** may
/// appear here, and each one carries its reason:
///
/// - `apps/tauri/src-tauri/gen/schemas/{acl-manifests,desktop-schema,windows-schema}.json`
///   — **derived from `COMMAND_MANIFEST` by `build.rs` (`tauri_build`), and
///   `COMMAND_MANIFEST` is what the tree is: behaviour is fixed by the manifest,
///   not by its own machine-readable self-description.** These files are the
///   published schema OF the command surface; regenerating them describes a
///   command-surface change that the manifest (a product path that is NOT exempt)
///   already forces a re-serve for. Exempting them only removes the re-serve for
///   the artefact-only commit the schema staleness gate now makes routine.
///
/// `gen/schemas/capabilities.json` is deliberately NOT exempt: it is not one of
/// the three files the gate validates, so it must keep owing a re-serve.
///
/// A candidate path passes this list only if it can be added with a reason of the
/// same shape — "it is derived from X, and X (not this file) determines the
/// behaviour". Red-then-green pins live in `test-scripts.ps1`.
const GENERATED_SCHEMA_ARTEFACTS: [&str; 3] = [
    ":(exclude)apps/tauri/src-tauri/gen/schemas/acl-manifests.json",
    ":(exclude)apps/tauri/src-tauri/gen/schemas/desktop-schema.json",
    ":(exclude)apps/tauri/src-tauri/gen/schemas/windows-schema.json",
];

/// The product subtree the pipeline's re-serve question is about: the paths whose
/// content can change how Fredo BEHAVES.
///
/// This is the ONE pathspec. Both consumers of "is this the same product?" — C1's
/// env-evidence check (`check_env_evidence`) and the close guard
/// (`verification_status` → `sha_ok`) — read it from here, so the two can never
/// disagree about what "product" means.
const PRODUCT_SUBTREE_PATHS: [&str; 5] = [
    "apps", "package.json", "pnpm-lock.yaml", "apps/tauri/src-tauri/Cargo.toml", "Cargo.lock",
];

/// Did the PRODUCT subtree change between two commits?
///
/// **ONE function, ONE exit-code mapping, and every reader goes through it.** The
/// out-of-process instrument `.opencode/scripts/product-subtree-diff.ps1` answers the
/// same question for an agent (`0 = UNCHANGED`, `2 = CHANGED`, anything else =
/// cannot measure), but a shell call from the machine would give this predicate a
/// SECOND exit-code-to-verdict mapping — and a tolerance implemented twice is a
/// tolerance that diverges. The divergence is invisible until one consumer admits
/// something the other refuses, which is exactly what #3243 hit: C1 tolerated a
/// docs-only commit after a serve, the close guard did not, and a COMPLETED spec
/// could not close. Both callers therefore call THIS function; the script keeps
/// serving the agent-facing leg only.
///
/// **Exit-code semantics, documented once (here):**
/// - `0` → `Measured::Known(true)`  — UNCHANGED (the product subtree is identical)
/// - `1` → `Measured::Known(false)` — CHANGED   (a product byte differs)
/// - anything else (2+, a signal, a timeout, an un-spawnable git) →
///   `Measured::Unknown(why)` — the measurement did NOT complete.
///
/// The third arm is G-523 applied to this guard: "unknown as unchanged" is exactly
/// the collapse the three-state carrier prevents. An unreadable diff is a
/// MEASUREMENT failure that the caller must surface, never a silent "same", and
/// never a confident "changed — re-serve" either.
///
/// The `GENERATED_SCHEMA_ARTEFACTS` exclusions are part of the pathspec here, not a
/// caller-side decoration, so both consumers inherit the same exemption.
fn product_subtree_unchanged(tested: &str, intended: &str) -> Measured<bool> {
    let tested = tested.trim();
    let intended = intended.trim();
    if tested.is_empty() || intended.is_empty() {
        return Measured::Unknown(format!(
            "a commit to compare is missing (tested '{}', intended '{}') — cannot measure the product subtree",
            tested, intended
        ));
    }
    if tested.eq_ignore_ascii_case(intended) {
        return Measured::Known(true);
    }
    let mut args: Vec<&str> = vec!["diff", "--quiet", tested, intended, "--"];
    args.extend(PRODUCT_SUBTREE_PATHS.iter().copied());
    args.extend(GENERATED_SCHEMA_ARTEFACTS.iter().copied());
    match run_cmd_exit("git", &args) {
        // 0 = UNCHANGED, 1 = CHANGED. These are the only two statuses `git diff
        // --quiet` defines for its verdict; everything else is the measurement
        // failing, and the caller fails CLOSED with the reason named.
        Ok((0, _, _)) => Measured::Known(true),
        Ok((1, _, _)) => Measured::Known(false),
        Ok((code, _, err)) => {
            let detail = err.trim();
            let suffix = if detail.is_empty() { String::new() } else { format!(" — {}", summarise_payload(detail)) };
            Measured::Unknown(format!(
                "`git diff --quiet {} {}` over the product subtree exited {} — not a verdict (0=UNCHANGED, 1=CHANGED){}",
                short_sha(tested), short_sha(intended), code, suffix
            ))
        }
        Err(e) => Measured::Unknown(format!(
            "`git diff --quiet {} {}` over the product subtree could not run: {}",
            short_sha(tested), short_sha(intended), e
        )),
    }
}

/// The product paths that DIFFER between two commits, for the refusal text only.
///
/// Called EXCLUSIVELY on the `Measured::Known(false)` (CHANGED) arm, where the
/// verdict is already decided, so a failure here degrades the MESSAGE and can
/// never widen or narrow the verdict: it returns an empty list and the refusal
/// still refuses. It is therefore deliberately NOT a second gate — it maps an
/// already-known oid difference to a path list for a human reader, and it holds
/// no exit-code-to-verdict mapping (that lives once, in
/// `product_subtree_unchanged`).
///
/// The alternative — refusing with "the product subtree CHANGED" and no paths —
/// names a verdict without naming its evidence: the reader cannot tell a
/// behaviour-bearing `apps/**` edit from a lockfile churn, so the only move left
/// is to re-diff by hand.
fn changed_product_paths(tested: &str, intended: &str) -> Vec<String> {
    let mut args: Vec<&str> = vec!["diff", "--name-only", tested, intended, "--"];
    args.extend(PRODUCT_SUBTREE_PATHS.iter().copied());
    args.extend(GENERATED_SCHEMA_ARTEFACTS.iter().copied());
    match run_cmd("git", &args) {
        Ok(out) => out
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect(),
        Err(_) => Vec::new(),
    }
}

/// Render a path list for a refusal: the paths, capped so a whole-subtree change
/// does not bury the message, with the true count always stated.
fn render_path_list(paths: &[String]) -> String {
    const SHOWN: usize = 12;
    if paths.is_empty() {
        return String::new();
    }
    let mut s = format!(" — changed product path(s), {} total: ", paths.len());
    s.push_str(&paths.iter().take(SHOWN).cloned().collect::<Vec<_>>().join(", "));
    if paths.len() > SHOWN {
        s.push_str(&format!(", … {} more", paths.len() - SHOWN));
    }
    s
}

/// A bare commit sha accepted from a verdict's `Tested commit:` line: 7–40 ASCII
/// hex characters (git's abbreviated..full range), with nothing else. The offline
/// simulator's synthetic ref id (`mock-sha`) is accepted ONLY under `FREDO_MOCK_GH=1`
/// — production verdicts must stamp a real hex sha.
fn is_hex_sha(s: &str) -> bool {
    // NAMED SURVIVOR (AC4): verdict-input validation, not a world selection. The
    // offline simulator's synthetic HEAD id (`mock-sha`) must be accepted only under
    // the simulated world; production verdicts still need a real hex sha.
    if mock_adapters::mock_mode() && s == "mock-sha" {
        return true;
    }
    (7..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit())
}

/// Absolute path of the env evidence record. Precedence: explicit
/// `FREDO_EVIDENCE_FILE` (Names Block override), else `<env-root>/evidence.json`
/// where the env root is `FREDO_ENV_ROOT` (resolved against the repo root) or the
/// default `<repo>/.opencode/tmp/envs/<envId>`, and `<envId>` is the per-issue
/// lease's env id (fallback `spec<issue>`). Returns `None` when neither an
/// explicit evidence file nor an active env indicator (lease / FREDO_ENV_ROOT /
/// FREDO_ENV_ID) is present, so stale leftover evidence is never mis-validated.
fn env_evidence_path(issue: u32) -> Option<PathBuf> {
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

/// Normalize a path for comparison: resolve against `root` when relative,
/// canonicalize when possible, forward slashes, trim a trailing separator.
fn normalize_path_for_compare(p: &str, root: &Path) -> String {
    let t = p.trim();
    if t.is_empty() { return String::new(); }
    let pb = PathBuf::from(t);
    let abs = if pb.is_absolute() { pb } else { root.join(pb) };
    let canon = abs.canonicalize().unwrap_or(abs);
    let mut s = canon.to_string_lossy().replace('\\', "/");
    while s.len() > 1 && s.ends_with('/') { s.pop(); }
    s
}

/// The commit the environment is intended to serve: the serving checkout's HEAD
/// when it resolves, else the `spec/<issue>` tip (remote first, then local).
fn intended_served_commit(issue: u32) -> String {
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
fn check_env_evidence(issue: u32) -> EnvEvidenceCheck {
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

/// Count `## Tests Runs` comments already posted on the issue in
/// the given round that carry a `Verdict:` line. Drives the G-020 guard: ONE
/// verdict-carrying comment per round (a second one is a duplicate — observed on
/// #2707 and #2717, where the tester posted two full verdicts plus per-AC posts).
fn count_verdict_comments_in_round(issue: u32, round: u32) -> usize {
    // Trusted-author filter (ST-4 / AC5): an untrusted `## Tests Runs` comment must
    // never count toward the G-020 dedup guard as if it were a real verdict.
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    let mut count = 0usize;
    for c in comments {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        let t = body.trim_start();
        if t.starts_with("## Tests Runs") && has_verdict_line(body) {
            // `## Tests Runs (round N)` → round N; anything else → 1.
            let r = t.lines().next().and_then(|h| {
                h.split("round").nth(1)
                    .and_then(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok())
            }).unwrap_or(1);
            if r == round { count += 1; }
        }
    }
    count
}

/// The machine-owned marker a `reconcile-verdict` post carries (an HTML comment, so
/// it never renders). It is the ONLY thing that distinguishes a sanctioned supersede
/// from a duplicate verdict — carrying it is useless outside `reconcile-verdict`,
/// which is itself role-gated, requires a reason, requires an existing verdict in the
/// round, and permits exactly ONE supersede per round.
const RECONCILE_MARKER: &str = "reconcile-verdict:supersedes";

/// Count `## Tests Runs` comments in the given round that were posted by the
/// `reconcile-verdict` action (a supersede of the round's earlier verdict). Drives
/// the "exactly one supersede per round" cap, so G-020 keeps its force: a round
/// holds ONE verdict plus AT MOST ONE reconciled successor — never unlimited
/// verdicts.
fn count_supersede_verdicts_in_round(issue: u32, round: u32) -> usize {
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    let mut count = 0usize;
    for c in comments {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        let t = body.trim_start();
        if !t.starts_with("## Tests Runs") || !has_verdict_line(body) {
            continue;
        }
        if !body.contains(RECONCILE_MARKER) {
            continue;
        }
        let r = t.lines().next().and_then(|h| {
            h.split("round").nth(1)
                .and_then(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok())
        }).unwrap_or(1);
        if r == round { count += 1; }
    }
    count
}

/// The content gate for a `## Tests Runs` verdict body — SHARED by the timeline
/// draft flush and the `reconcile-verdict` action, so the supersede path can never
/// become a bypass of the verdict-line (G-013) or evidence-renderability (G-104)
/// gates. Returns `(guardId, guardKey, failureClass, eventMessage)` on refusal.
fn tests_runs_content_refusal(body: &str) -> Option<(&'static str, &'static str, &'static str, &'static str)> {
    // PO feedback (#2688): a `## Tests Runs` body MUST carry a literal `Verdict:`
    // line (template format). A malformed header like `## Tests Runs -- PASS 7/7`
    // is REFUSED so the timeline never receives an unparseable verdict comment.
    if !body.lines().any(|l| l.trim_start().to_lowercase().starts_with("verdict:")) {
        return Some(("G-013", "tests_runs_verdict_line", "unparseable_verdict_comment",
            "tests-runs draft refused: no literal Verdict: line"));
    }
    // Evidence-renderability guard (#2756): a screenshot referenced by bare
    // filename or local scratch path can never render or even open as a link on
    // GitHub. Every image reference in a verdict MUST be an `https://` URL.
    let has_dead_image_ref = body.lines().any(|l| {
        let t = l.to_lowercase();
        (t.contains(".jpeg") || t.contains(".jpg") || t.contains(".png") || t.contains(".webp") || t.contains(".gif"))
            && !t.contains("https://")
    });
    if has_dead_image_ref {
        return Some(("G-104", "tests_runs_evidence_renderability", "unviewable_evidence",
            "tests-runs draft refused: image reference without https:// (unviewable evidence)"));
    }
    // C2: a consumed draft is not durable evidence. A verdict citing a
    // `.opencode/tmp/<issue>/<draft>.md` path points at a file the transition
    // consumes, so the record would describe something that no longer exists
    // (G-415). Refuse it — cite the telemetry/webview receipt instead.
    const DRAFT_NAMES: [&str; 5] = ["triage-plan.md", "tests-runs.md", "fix-plan.md", "dev-summary.md", "dev-verify-"];
    let has_draft_ref = body.lines().any(|l| {
        let t = l.to_lowercase();
        t.contains(".opencode/tmp/") && DRAFT_NAMES.iter().any(|n| t.contains(n))
    });
    if has_draft_ref {
        return Some(("G-415", "tests_runs_consumed_draft_evidence", "consumed_draft_as_evidence",
            "tests-runs draft refused: a `.opencode/tmp/` draft is not durable evidence — cite the telemetry/webview receipt (the draft is consumed at post)"));
    }
    None
}

/// A PENDING `tests-runs.md` draft that the verdict content gate would REFUSE.
/// Returns `(guardId, message)` when such a draft exists. Used by the `transition`
/// arm to FAIL CLOSED on a leg that leaves `testing`: a refused verdict draft means
/// the round's verdict stays unposted, and completing the transition would advance
/// the round stamp (a rework re-entry counts) while the guard sees no fresh verdict
/// — the #3152 deadlock, where the corrected verdict then posted under the ADVANCED
/// round and collided with the next round's legitimate verdict under G-020.
fn pending_tests_runs_content_refusal(issue: u32) -> Option<(String, String)> {
    let p = project_root().ok()?
        .join(".opencode").join("tmp").join(issue.to_string()).join("tests-runs.md");
    if !p.exists() { return None; }
    let body = std::fs::read_to_string(&p).ok()?;
    // Unattributed drafts are a different (already-fail-closed) gate — the flush keeps
    // them and nothing posts, but the round's verdict state is unaffected by them.
    if !body.to_lowercase().contains("*authored by") { return None; }
    tests_runs_content_refusal(&body).map(|(gid, _, _, msg)| (gid.to_string(), msg.to_string()))
}

/// A line that mentions `telemetry_spans` but in a NEGATING / explain-why-not
/// context is static-only evidence, not a live query result (G-099 #2798). The
/// canonical config-only justification is "No `telemetry_spans` surface exists" —
/// it must not count as live-telemetry evidence, which would let a static plan's
/// evidence be misread as live and defeat the fail-closed live policy.
fn line_is_telemetry_negation(line_lower: &str) -> bool {
    // A line that ALSO carries a positive live-query signal is NOT a static-only
    // sentence, even when it contains a disclosure such as "the feature emits no
    // `telemetry_spans` row". That disclosure is REQUIRED for a native-loop feature
    // whose telemetry surface differs from the derived-span pipeline, and combining
    // it with the genuine live count on one (markdown table) line must not be read
    // as static-only evidence (Spec #3026 hardening). The false positive blocked a
    // genuinely live verdict, and the timeline's per-round verdict dedup (G-020)
    // forbids a corrected re-post — so the guard MUST accept the combined line.
    // Only a negation line WITHOUT a positive signal counts as static-only.
    const POSITIVE_SIGNALS: [&str; 5] = [
        "spancount",
        "span_count",
        "ingested_at",
        "rows=",
        "rows =",
    ];
    if POSITIVE_SIGNALS.iter().any(|s| line_lower.contains(s)) {
        return false;
    }
    const NEGATION_MARKERS: [&str; 9] = [
        "no `telemetry_spans`",
        "no telemetry_spans",
        "not `telemetry_spans`",
        "not telemetry_spans",
        "without telemetry_spans",
        "no telemetry",
        "not telemetry",
        "no such telemetry",
        "telemetry_spans does not",
    ];
    NEGATION_MARKERS.iter().any(|m| line_lower.contains(m))
}

fn verification_status(issue: u32) -> (bool, bool, String, bool, bool, String) {
    let (evidence, verdict_pass, policy, live_evidence, ok, reason, _notes) = verification_status_with_notes(issue);
    (evidence, verdict_pass, policy, live_evidence, ok, reason)
}

/// The same verdict as `verification_status`, PLUS the acceptance notes a caller may
/// print. Split so the read-only consumers (`--action audit --json`, the exit-guard
/// probes) keep the six-tuple they already destructure, while a MUTATING caller
/// (`close-issue`, `audit-record`) can surface a tolerance it exercised — a
/// tolerance that passes silently is indistinguishable from a check that never ran
/// (#3243: the whole defect was a reader concluding the record was stale when the
/// product subtree was provably identical).
fn verification_status_with_notes(issue: u32) -> (bool, bool, String, bool, bool, String, Vec<String>) {
    let mut notes: Vec<String> = Vec::new();
    let plan = find_impl_plan(issue);
    // The LATEST evidence comment across the feature + plan issues (timestamped),
    // plus the round it carries (`## Tests Runs (round N)`; 1 when untagged).
    let (latest, evidence_round) = latest_evidence_comment(issue, plan).unwrap_or_default();
    let has_evidence = !latest.trim().is_empty();
    // Round-aware guard: a retry round is only satisfied by evidence carrying the
    // CURRENT round. A stale round-1 PASS can never clear a round-2 audit — the
    // tester must post fresh round-N evidence. Round 1 (first pass) accepts any
    // untagged or round-1 evidence.
    let (current_round, _) = retry_state(issue);
    let round_ok = current_round <= 1 || evidence_round == current_round;
    // Parse the explicit `Verdict:` line — a FAIL verdict that also contains the
    // substring "PASS" in its per-AC rows must NOT be read as PASS. Bold- and
    // blockquote-tolerant: `**Verdict: PASS**` / `> Verdict: **PASS**` count,
    // matching the policy-line tolerance below (Spec #2680). The DECLARED value
    // is the FIRST TOKEN after the colon — NOT a whole-line contains: a PASS
    // verdict whose parenthetical explains a prior round's FAIL (e.g. `Verdict:
    // PASS (6/6 ACs — the round-1 sole FAIL is cleared)`) must not be misread
    // as FAIL by a whole-line `!contains("fail")` (#2850 round 2 — the guard
    // misfired on exactly this pattern and blocked a genuine PASS).
    let verdict_pass = latest.lines()
        .find(|l| line_has_verdict(l))
        .map(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*')
                .trim().to_lowercase();
            match t.strip_prefix("verdict:") {
                Some(rest) => {
                    // The DECLARED value is the first token after the colon
                    // (mirrors the policy-line parser below): `Verdict: PASS (...)` →
                    // token "pass"; `Verdict: **FAIL** (...)` → token "fail".
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']')
                        .trim();
                    value.contains("pass") && !value.contains("fail")
                }
                None => false,
            }
        })
        .unwrap_or(false);
    // The verification policy comes from the plan. Single-issue model: the plan is
    // the feature issue's `## Triage Plan` comment (or the A2A file's QA section
    // pre-posting); the legacy plan-issue body remains a fallback for old specs.
    let mut plan_source = get_issue_comments(issue).into_iter().rev()
        .find(|b| b.trim_start().starts_with("## Triage Plan"))
        .unwrap_or_default();
    if plan_source.trim().is_empty() {
        if let Ok(p) = triage_a2a_path(issue) {
            plan_source = std::fs::read_to_string(p).unwrap_or_default();
        }
    }
    if plan_source.trim().is_empty() {
        plan_source = plan
            .map(|p| get_issue(p).ok().flatten().map(|i| i.body).unwrap_or_default())
            .unwrap_or_default();
    }
    let policy_static = plan_source
        // Line-anchored + bold-tolerant: an actual `> **Verification policy: static**`
        // blockquote line (the template convention) counts — prose that merely
        // MENTIONS the policy in a sentence must not drop the live-evidence rule.
        // The DECLARED value is the first token after the colon: the template's own
        // explanatory sentence ("replace `live` with `static` ONLY if every AC...")
        // contains the word `static`, so a whole-line `contains` would misclassify a
        // live plan as static (Spec #2680) and weaken the fail-closed guard.
        .lines()
        .any(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
            match t.strip_prefix("verification policy:") {
                Some(rest) => {
                    // Backtick-tolerant (Spec #3200 round 3): `static` is a code-ish
                    // token, so a markdown-inclined author writes it in backticks —
                    // `> **Verification policy: `static`**` — and the trim set
                    // (`* . ) ]`) silently MISSED it, classifying a correct static
                    // declaration as `live` and demanding a telemetry receipt the spec
                    // cannot honestly produce. A parser that accepts one spelling of a
                    // declared value and rejects a semantically identical one is
                    // measuring punctuation, not policy. Backticks are added to the ONE
                    // trim set below — nothing else about the parse is relaxed:
                    // `parse_root_cause_class` already carries the same tolerance for
                    // `Root cause class:` (#2768). The value is STILL the first token
                    // after the colon and the line is STILL anchored on the declaration,
                    // so the template's explanatory sentence ("replace `live` with
                    // `static` …") keeps a `live` plan `live` (#2680).
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']' || c == '`')
                        .trim();
                    value == "static"
                }
                None => false,
            }
        });
    let policy = if policy_static { "static".to_string() } else { "live".to_string() };
    // Genuine live-telemetry evidence: a `telemetry_spans` reference that is a real
    // observable query/result, NOT an explain-why-not mention (e.g. "No `<telemetry_spans>`
    // surface exists" — a config-only plan's QA justification, G-099 #2798). A
    // negating line (no/not/without/absent ... telemetry_spans) is a static-only
    // evidence sentence, not a live query result. Line-scoped so a negative mention
    // on one line does not suppress a genuine query on another.
    let live_evidence = latest.lines().any(|l| {
        let t = l.to_lowercase();
        if t.contains("telemetry_spans") {
            return !line_is_telemetry_negation(&t);
        }
        // G-108 (#2824): a pure-rendering feature (no telemetry/emission surface)
        // produces live evidence as a rendered-webview receipt, not a
        // `telemetry_spans` query. The documented policy (tester playbook +
        // qa-expert playbook) accepts "telemetry_spans OR DOM/screenshot receipts"
        // for a live-verified UI feature. Recognize ONLY a receipt that a tester who
        // actually drove the running webview can produce: a `user-attachments` URL
        // (the `upload-evidence` output, plus legacy `.opencode/evidence/` raw URLs),
        // a live `tauri_webview_*` tool receipt (DOM snapshot / screenshot), or a live
        // rendered-geometry measurement (`getBoundingClientRect`). Never a bare
        // screenshot filename or a local scratch path — those are unviewable dead
        // strings (refused earlier by the upload-evidence guard) and do NOT count.
        t.contains("user-attachments")
            || t.contains(".opencode/evidence/")
            || t.contains("tauri_webview_")
            || t.contains("getboundingclientrect")
    });
    // B5: a verdict may stamp the commit it tested (`Tested commit: <sha>`). The
    // commit is the LEADING whitespace-delimited token (backticks trimmed): verdicts
    // routinely append context on the same line — `Tested commit: 34567eb5 (spec/3198
    // tip; served tree …; env …)` — and comparing that WHOLE tail against a sha
    // produced a nonsense refusal. Only a bare 7–40 hex sha is accepted; a malformed
    // leading token is a hard refusal that names what it recognised and tells the
    // tester to put the context on the next line.
    let tested_line = latest.lines().find_map(|l| {
        let t = l.trim().trim_start_matches('\u{feff}').trim_start_matches('>').trim()
            .trim_start_matches('*').trim().to_lowercase();
        t.strip_prefix("tested commit:").map(|r| r.trim().trim_matches('*').trim().to_string())
    });
    let (tested_commit, tested_parse_error) = match tested_line {
        None => (None, None),
        Some(rest) => {
            let token = rest.split_whitespace().next().unwrap_or("").trim_matches('`').trim().to_string();
            if is_hex_sha(&token) {
                (Some(token.to_ascii_lowercase()), None)
            } else {
                let shown = if token.is_empty() { "(empty)".to_string() } else { token };
                (None, Some(shown))
            }
        }
    };
    let intended_commit = intended_served_commit(issue);
    // #3197: the intended commit is re-resolved from the LOCAL `spec/<N>` ref, and
    // `prune` legitimately deletes that ref once the squash merge removed its remote
    // counterpart. Comparing against the resulting EMPTY string made a merged spec
    // unclosable (`… is not the intended served commit ()`), so when the ref is gone
    // fall back to the MERGED spec PR's head oid — gh's durable record of the last
    // published tip. A stale-head verdict still fails (the oids differ); a tip with
    // NO record at all refuses with a distinguishable "cannot resolve" error.
    let tested_present = tested_commit.is_some() || tested_parse_error.is_some();
    let merged_head = if intended_commit.is_empty() && tested_present {
        merged_spec_pr_head(issue)
    } else {
        None
    };
    let sha_matches = |anchor: &str| -> bool {
        let anchor = anchor.trim();
        let sha = tested_commit.as_deref().unwrap_or("").trim();
        !anchor.is_empty()
            && (anchor.eq_ignore_ascii_case(sha) || anchor.starts_with(sha) || sha.starts_with(anchor))
    };
    // THE STAMP ANCHOR: the tip the verdict is judged against — the live
    // `spec/<N>` tip when it resolves, else the MERGED spec PR's recorded head.
    // `anchor_is_merged` only selects the refusal wording.
    let anchor: Option<&str> = if !intended_commit.is_empty() {
        Some(intended_commit.as_str())
    } else {
        merged_head.as_deref()
    };
    let anchor_is_merged = intended_commit.is_empty();
    // C2 — THE SAME PREDICATE AS C1 (#3243). A verdict stamps the commit that was
    // TESTED; a later docs/pipeline-only commit does not invalidate product
    // evidence, so an oid difference alone is not a reason to refuse. C1's
    // env-evidence check already tolerates exactly this via
    // `product_subtree_unchanged`; before this fix the close guard tested oid
    // equality ONLY, so a completed spec whose product subtree was byte-identical
    // could not close and the named remedy ("re-test at the current head") would
    // have produced a PROVABLY IDENTICAL result. That is the tell: when a refusal's
    // remedy cannot change the outcome, the refusal is measuring the wrong thing.
    //
    // Both consumers now call the ONE function — its pathspec, its generated-
    // artefact exemption and its `0=UNCHANGED / 1=CHANGED / else=unknown` mapping
    // are defined and documented there once, so the two cannot drift apart.
    //
    // TRI-STATE (G-523): an oid mismatch with an UNREADABLE subtree is not
    // "changed" and not "unchanged" — it refuses, and the refusal NAMES the failed
    // measurement instead of prescribing a re-test whose result cannot differ.
    //
    // PRESERVED (G-522): the genuinely-superseded case still fails with the same
    // wording it always used (the product really did change between the tested and
    // the intended commit, so the evidence genuinely does not cover the shipped
    // tree), and the unresolvable case still refuses distinguishably.
    let (sha_ok, sha_refusal): (bool, Option<String>) = if tested_parse_error.is_some() {
        // The parse-error reason is built by the ladder below, unchanged.
        (false, None)
    } else {
        match tested_commit.as_deref() {
            None | Some("") => (true, None),
            Some(t) => match anchor {
                // No record of the tip at all — the ladder's pre-existing
                // "cannot resolve the intended served commit" refusal.
                None => (false, None),
                Some(a) if sha_matches(a) => (true, None),
                Some(a) => match product_subtree_unchanged(t, a) {
                    // Same product bytes: the delta is docs/pipeline-only, which
                    // cannot alter what the tester exercised. Say so — a tolerance
                    // that passes SILENTLY is indistinguishable from a check that
                    // never ran, and the whole defect was a reader concluding the
                    // record was stale when the product was provably identical. The
                    // note is RETURNED, never printed here: this function feeds
                    // `--action audit --json`, and a stray stdout line would corrupt
                    // a payload the harness parses.
                    Measured::Known(true) => {
                        notes.push(format!(
                            "PRODUCT SUBTREE UNCHANGED between the verdict's `Tested commit:` ({}) and {} ({}) — the evidence stands; a docs/pipeline-only delta cannot alter what the tester exercised",
                            short_sha(t),
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a)
                        ));
                        (true, None)
                    }
                    Measured::Known(false) => {
                        let changed = render_path_list(&changed_product_paths(t, a));
                        let msg = if anchor_is_merged {
                            format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — the product subtree CHANGED between them{}, so a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        } else {
                            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — the product subtree CHANGED between them{}; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        };
                        (false, Some(msg))
                    }
                    Measured::Unknown(why) => {
                        let msg = format!(
                            "cannot close as done: the product subtree between the verdict's `Tested commit:` ({}) and {} ({}) could NOT be measured ({}) — this is a MEASUREMENT failure, not evidence of a product change, so a re-test cannot be shown to change the outcome. Restore the git read (the tested commit must still exist in the tree) and retry; do NOT re-dispatch the tester on this alone",
                            t,
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a),
                            why
                        );
                        (false, Some(msg))
                    }
                },
            },
        }
    };
    let ok = has_evidence && round_ok && sha_ok && verdict_pass && (policy_static || live_evidence);
    let reason = if let Some(recognised) = tested_parse_error.as_deref() {
        format!(
            "the verdict's `Tested commit:` leading token `{}` is not a commit sha (expected 7–40 hex characters) — put the context on the next line, e.g. `Tested commit: <sha>` then `Tested on: <context>`",
            recognised
        )
    } else if !has_evidence {
        "no tester Evidence / Tests Runs comment found on the feature issue".to_string()
    } else if !round_ok {
        format!("evidence is from round {} but the issue is on round {} — the tester must post fresh `## Tests Runs (round {})` evidence for the current round", evidence_round, current_round, current_round)
    } else if !sha_ok {
        let tested = tested_commit.as_deref().unwrap_or("");
        // The subtree-aware refusals (product CHANGED / could-not-measure) are built
        // with their own anchors above; fall back to the pre-existing wording for the
        // unresolvable-tip case, which has no subtree to compare.
        if let Some(msg) = sha_refusal.clone() {
            msg
        } else if !intended_commit.is_empty() {
            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — re-test at the current head and stamp the verdict", tested, short_sha(&intended_commit))
        } else {
            match merged_head.as_deref() {
                Some(h) => format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", tested, short_sha(h)),
                None => format!("cannot resolve the intended served commit for #{issue}: no serving checkout, no `spec/{issue}` ref (local or origin) and no MERGED spec PR records its tip — the verdict's `Tested commit:` ({}) cannot be verified; re-serve the spec head (dev-env.ps1 -Action Up -Spec {issue}) and re-stamp the verdict", tested),
            }
        }
    } else if !verdict_pass {
        "tester verdict is not PASS (no `Verdict: PASS` line) — a failing feature must route back to implementation, not audit".to_string()
    } else if !policy_static && !live_evidence {
        "Evidence is static-only for a live-policy plan — include a telemetry-query result (a `telemetry_spans` reference) for emission ACs, or the plan must declare `> Verification policy: static`".to_string()
    } else {
        String::new()
    };
    (has_evidence, verdict_pass, policy, live_evidence, ok, reason, notes)
}

/// A1: parse the plan's `- **Effort:** N story points` line from text (the A2A
/// plan draft) for the planning size cap. Tolerates the bold marker anywhere on
/// the line and a trailing parenthetical.
///
/// SCOPE PRECEDENCE (shared with `regex_lite_find`; documented, not accidental): a
/// plan legitimately carries MORE THAN ONE effort line — the Architect's
/// decomposition ends with a per-TASK estimate and `## Staffing Plan` carries the
/// spec TOTAL, in the same `- **Effort:** N story points` shape. The plan's size is
/// the Staffing Plan total, so when that section exists only its lines are read;
/// the whole-text scan is the fallback for a plan with no Staffing Plan section
/// (#3193: first-match read the Architect's 6 for a 15-point plan).
fn parse_effort_points(text: &str) -> Option<u32> {
    let staffing = staffing_plan_section(text);
    let scope = staffing.as_deref().unwrap_or(text);
    for line in scope.lines() {
        let t = line.trim();
        let Some(pos) = t.find("**Effort:**").or_else(|| t.find("Effort:")) else { continue };
        let rest = &t[pos..];
        let digits: String = rest.chars()
            .skip_while(|c| !c.is_ascii_digit())
            .take_while(|c| c.is_ascii_digit())
            .collect();
        if let Ok(n) = digits.parse::<u32>() { return Some(n); }
    }
    None
}

fn exit_guard_passes(phase: Phase, issue: u32) -> (bool, String) {
    let issue_data = get_issue(issue).ok().flatten();
    match phase {
        Phase::Backlog => match issue_data {
            // Real gate: the backlog must carry the required intake sections
            // (reuses the same validation `create-issue` applies to backlog
            // bodies), not merely a non-empty body.
            Some(i) => {
                let missing = intake_missing_sections(&i.body);
                if missing.is_empty() {
                    (true, String::new())
                } else {
                    (false, format!("backlog missing required section(s): {}", missing.join(", ")))
                }
            }
            None => (false, "issue not found".into()),
        },
        Phase::Planning => {
            // Leaving planning needs the DELIVERABLE: the implementation plan is the
            // A2A working file `.opencode/tmp/<issue>/triage.md` (the planning
            // cluster's converged draft) — NOT a GitHub Decision comment. The gate
            // checks the plan exists and is converged: every required section is
            // present and the `## Convergence: agreed` marker is appended. If an
            // agent looks for a GitHub comment and finds none, it reads the
            // `.md` files under `.opencode/tmp/<issue>/` instead — the plan is
            // the artifact.
            let a2a_path = triage_a2a_path(issue).unwrap_or_default();
            let a2a = std::fs::read_to_string(a2a_path).unwrap_or_default();
            let has_convergence = a2a.contains("## Convergence: agreed");
            let missing: Vec<&str> = [
                "## Summary", "## Software Architect", "## UI/UX Expert",
                "## QA Expert", "## Staffing Plan", "## Deployment Notes",
                "## Risks & Mitigations",
            ].iter().copied().filter(|h| !a2a.contains(h)).collect();
            if !has_convergence || !missing.is_empty() {
                let why = if !has_convergence {
                    "the implementation plan lacks '## Convergence: agreed'".to_string()
                } else {
                    format!("the implementation plan lacks section(s): {}", missing.join(", "))
                };
                return (false, format!("planning not converged — {}", why));
            }
            // A1 size cap (audit A1): a plan over ~15 story points is the strongest
            // predictor of rework. Require a split, or an explicit PO
            // `## Scope Override` section acknowledging the size. Ships with A3
            // (drivability census) — size alone is confounded by difficulty.
            if let Some(pts) = parse_effort_points(&a2a) {
                if pts > 15 && !a2a.contains("## Scope Override") {
                    return (false, format!("plan is {} story points (>15) — split the scope, or add a PO `## Scope Override` section justifying the size (A1)", pts));
                }
            }
            // A3 drivability v1: obvious placeholders in the QA section mean the row
            // cannot be driven, so it would burn a testing round — refuse before
            // implementation. (The full per-row executor/evidence census is the
            // follow-up tool; this catches the unambiguous cases.)
            let qa = section(&a2a, "## QA Expert").to_lowercase();
            for marker in ["<executor>", "<evidence>", "<how>", "tbd", "todo", "upload-pending"] {
                if qa.contains(marker) {
                    return (false, format!("planning QA section carries the undrivable placeholder '{}' — name the executor + evidence path for every AC (A3)", marker));
                }
            }
            // A2 size budget: a very large single plan comment is hard to read and
            // was lost once on a post failure (#3036). Warn (do not block) so the
            // Orchestrator can split sections into separate comments.
            if a2a.len() > 200_000 {
                println!("WARNING: the plan draft is {} bytes (>200 KB) — consider splitting sections into separate comments (A2)", a2a.len());
            }
            (true, String::new())
        }
        Phase::Implementation => {
            // Real gate: the spec integration branch has commits the developer
            // pushed — commits reachable from the branch but not from main.
            // (Sub-issues were removed; all work is tracked on the plan issue +
            // the spec branch.)
            //
            // FOUR-ARM (#3241): the three semantic outcomes and — separately — the
            // failure to MEASURE any of them. Before this fix a failed fetch/rev-list
            // was `None`, the call site turned it into `0`, and the gate emitted the
            // "developer must push" diagnosis for a branch that was complete. The
            // unknown arm says what actually happened and names the failed step, so
            // "nothing to deliver" and "could not check" are readable apart.
            let branch = format!("spec/{}", issue);
            match spec_branch_ahead(issue) {
                Measured::Known(n) if n > 0 => (true, String::new()),
                Measured::Known(_) => (false, format!("{} has no commits beyond main — the developer must push", branch)),
                Measured::Unknown(why) => (false, format!(
                    "could not measure the delivery state of {} — this is a MEASUREMENT failure, not an empty branch. Retry the transition; do NOT re-dispatch the developer on this alone (check `git log --oneline origin/{}` first). Cause: {}",
                    branch, branch, why
                )),
            }
        }
        Phase::Testing => {
            // A tester verdict comment must exist to leave testing at all — a FAIL
            // verdict routes BACK to implementation (rework), a PASS continues to
            // audit. The verification (policy + live evidence, fail-closed) is
            // enforced in the transition for the testing→audit leg.
            let (has_evidence, _, _, _, _, reason) = verification_status(issue);
            (has_evidence, if has_evidence { String::new() } else { reason })
        }
        Phase::Audit => {
            let comments = get_issue_comments(issue);
            // `audit-record` posts the `## Audit Verdict` comment carrying a
            // machine-parseable `Verdict:` line. Require the header AND the verdict
            // marker together, not either alone.
            let has = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && b.lines().any(line_has_audit_verdict)
            });
            (has, if has { String::new() } else { "no audit verdict found".into() })
        }
        Phase::PostAudit => {
            // B4: a RESTART exit no longer waits for the Curator — the Orchestrator
            // may dispatch the rework developer immediately and run the curation pass
            // concurrently (curation lands via the SPEC MAINT PR before the next
            // success gate). The SUCCESS exit (`post-audit → cleanup`) still requires
            // the recorded improvement AND a merged SPEC MAINT PR; that is enforced at
            // the transition site, for the success leg only.
            (true, String::new())
        }
        Phase::Cleanup => {
            // Teardown-only phase: exit requires the teardown to be complete
            // (worktrees pruned, scratch cleaned, evidence retained, no leftover
            // dirty state) before closing as done. The SI runs the cleanup actions
            // then transitions cleanup → done (close-issue), which closes the issue.
            // The success audit verdict was recorded at the audit → post-audit gate
            // (audit-record) and survives on the issue's `## Audit Verdict` comment.
            let comments = get_issue_comments(issue);
            let verdict_ok = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && audit_verdict_is_success(b)
            });
            // Teardown completeness is enforced at the cleanup → done transition; the
            // exit guard checks the audit verdict exists (the gate into the cleanup
            // flow) so a cleanup-phase issue without a recorded verdict can't close.
            (verdict_ok, if verdict_ok { String::new() } else { "no success audit verdict found".into() })
        }
        Phase::Done => (true, String::new()),
    }
}

/// Entry/actionability check for the context block's "Validation" field: whether the
/// dispatched issue is actionable NOW. Unlike `exit_guard_passes` (an EXIT condition
/// that must hold to LEAVE a phase), this never blocks a sub-issue on the exit guard
/// (e.g. `ready-for-test`) — that condition is shown separately under Goals/Handoff.
/// A sub-issue is actionable iff it carries a dev-work label and the `branch_guard`
/// passes; feature/tester/impl-plan issues are actionable unless blocked.
fn entry_ok(_phase: Phase, issue: u32) -> anyhow::Result<(bool, String)> {
    let issue_data = match get_issue(issue)? {
        Some(i) => i,
        None => return Ok((false, "issue not found".to_string())),
    };
    if issue_data.labels.iter().any(|l| l.name == "blocked") {
        return Ok((false, "issue is blocked — see the Status comment for the reason".to_string()));
    }
    if issue_data.labels.iter().any(|l| l.name == "ready-for-dev") {
        return branch_guard(issue);
    }
    Ok((true, "ok".to_string()))
}

// ── Metric event log (per-issue JSONL) ───────────────────────────────────────

fn project_root() -> anyhow::Result<PathBuf> {
    ports().ws.root()
}

/// The ROOT of the machine's append-only record (`.opencode/state/`).
///
/// **Why this is not just `project_root()`.** The record root is the one artefact
/// every guard reads, and the offline harness (`test-scripts.ps1`) drives the machine
/// hundreds of times per run using SYNTHETIC issue numbers — so a harness that writes
/// the live record pollutes the very evidence a live round is judged on. That is not
/// hypothetical: the harness defaulted to issue `633` and accumulated 5,869 lines of
/// fixture events inside `.opencode/state/issues/633.jsonl`, beside the real specs.
///
/// **The composite failure that makes this a correctness bug, not hygiene.** The
/// harness writes fixtures with FIXED `event_id`s (`t1`/`t2`/`v2`) and FIXED
/// timestamps (`2026-08-10T00:00:00`). `check_log_integrity` validates duplicate ids
/// and out-of-order timestamps ACROSS THE TREE, so harness fixtures make it report
/// `TAMPER DETECTED` against an untampered record — and two harness runs at once make
/// it report tamper by construction. `verify` is principle-6 gate 3; a gate whose
/// failure is indistinguishable from fixture noise is not a gate.
///
/// **ONE resolution, every consumer.** `FREDO_MOCK_STORE` already redirects `gh`/`git`
/// for the offline harness; it now redirects the RECORD ROOT too, so one env var names
/// one root and no path builder can opt out. Every reader and writer of the record
/// (`event_log_path`, `check_log_integrity`, the aggregate metrics/health/improvement
/// scans, the script-error log, the root lease, the env leases) resolves THROUGH this
/// function — a single `project_root().join(".opencode/state")` left inline would be a
/// second anchor that silently escapes the redirect, which is exactly the defect.
///
/// **Direction is unchanged for a live run:** with no `FREDO_MOCK_STORE` set this is
/// `project_root()/.opencode/state` — byte-identical to the previous behaviour.
fn state_dir() -> anyhow::Result<PathBuf> {
    if let Ok(root) = std::env::var("FREDO_MOCK_STORE") {
        let root = root.trim();
        if !root.is_empty() {
            // The harness store already holds the mock `gh`/`git` files; the record
            // lives in a `state/` subdir so a fixture sweep of the store cannot
            // mistake the record for a gh artefact (or vice versa).
            return Ok(PathBuf::from(root).join("state"));
        }
    }
    Ok(project_root()?.join(".opencode").join("state"))
}

/// The per-issue event-log DIRECTORY (`<state_dir>/issues`).
fn issue_logs_dir() -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("issues"))
}

fn event_log_path(issue: u32) -> anyhow::Result<PathBuf> {
    let dir = issue_logs_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join(format!("{}.jsonl", issue)))
}

#[derive(Serialize)]
struct MetricEvent {
    ts: String,
    event_id: String,
    event_name: String,
    actor: String,
    entity: HashMap<String, String>,
    phase: String,
    outcome: String,
    attempt: u32,
    correlation_id: String,
    attributes: HashMap<String, String>,
    message: String,
}

fn append_event(
    issue: u32,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
) -> anyhow::Result<()> {
    append_event_attrs(issue, event_name, actor, phase, outcome, message, &[])
}

/// Append an event with structured `attributes` (e.g. `[("from", "intake"), ("to", "triage")]`).
fn append_event_attrs(
    issue: u32,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    let mut entity = HashMap::new();
    entity.insert("issueId".into(), issue.to_string());
    let attributes: HashMap<String, String> = attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    // Retry ordinal: how many times this event_name has fired for this issue before.
    let attempt = read_issue_events(issue)
        .iter()
        .filter(|e| e.event_name == event_name)
        .count() as u32
        + 1;

    let event = MetricEvent {
        ts: ports().clock.now_rfc3339(),
        event_id: uuid::Uuid::new_v4().to_string(),
        event_name: event_name.into(),
        actor: actor.into(),
        entity,
        phase: phase.into(),
        outcome: outcome.into(),
        attempt,
        correlation_id: format!("issue-{}", issue),
        attributes,
        message: message.into(),
    };
    let line = serde_json::to_string(&event)?;
    // Validate-on-append (G5): never write a line the reader cannot parse back.
    serde_json::from_str::<serde_json::Value>(&line)
        .map_err(|e| anyhow::anyhow!("refusing to append an unparseable event line: {}", e))?;
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(event_log_path(issue)?)?;
    // Single-buffer append: `writeln!` here issues TWO write syscalls (content,
    // then `\n`). Two concurrent invocations racing that (observed #2745: the
    // tester's upload-evidence retry burst at 23:26:07 interleaved attempts 6-8)
    // tore two complete events onto one physical line with no newline between
    // them. Writing the record + newline in ONE `write_all` makes a concurrent
    // append land only as a complete record; if a torn line still appears,
    // readers normalize it via `split_torn_line` (see `parse_event_log`).
    f.write_all(format!("{}\n", line).as_bytes())?;
    Ok(())
}

// ── Actions (single writer to GitHub) ────────────────────────────────────────

/// **The MACHINE landing ledger** — `<state>/machine-landings.jsonl`.
///
/// Why not a per-issue log. A machine change belongs to NO issue, so `land-machine-pr`
/// used to fall back to issue `0`. That is a fixture id: `is_fixture_issue` declares
/// `0` and `633` as harness fixtures (G1), and `.opencode/state/issues/0.jsonl` is the
/// harness's own scratch store (G-540), which a validation run writes to and sweeps.
/// A REAL landing record written there is evidence living inside a store its owner
/// treats as disposable — the next harness run can erase it, and `--action verify`
/// would then truthfully report a clean log that is missing a landing. G-540's class
/// in the opposite direction.
///
/// So machine landings get their own append-only file in the same STATE directory,
/// carrying the SAME line shape as an issue event (`eventId`/`ts`/`eventName`/…), so
/// every reader and the integrity scan parse it unchanged. `check_log_integrity`
/// scans it EXPLICITLY (it scans `issues/*.jsonl` + `script-errors.jsonl`, so a new
/// file is NOT covered by iterating the issues dir — that was measured, not assumed).
fn machine_log_path() -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("machine-landings.jsonl"))
}

/// Append one machine-landing event. Mirrors `append_event_attrs` byte-for-byte in
/// LINE SHAPE and reuses its validate-on-append rule; only the destination differs.
fn append_machine_event(
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    let mut entity = HashMap::new();
    // The machine is not a spec: the entity names the ledger, never an issue id, so a
    // reader cannot mistake a landing for a spec's event and no per-issue aggregate
    // can attribute it to #0.
    entity.insert("entityType".to_string(), "machine".to_string());
    let attributes: HashMap<String, String> = attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    let attempt = read_machine_events().iter().filter(|e| e.event_name == event_name).count() as u32 + 1;
    let event = MetricEvent {
        ts: ports().clock.now_rfc3339(),
        event_id: uuid::Uuid::new_v4().to_string(),
        event_name: event_name.into(),
        actor: actor.into(),
        entity,
        phase: phase.into(),
        outcome: outcome.into(),
        attempt,
        correlation_id: "machine-landing".into(),
        attributes,
        message: message.into(),
    };
    let line = serde_json::to_string(&event)?;
    serde_json::from_str::<serde_json::Value>(&line)
        .map_err(|e| anyhow::anyhow!("refusing to append an unparseable machine event line: {}", e))?;
    use std::io::Write;
    let path = machine_log_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&path)?;
    f.write_all(format!("{}\n", line).as_bytes())?;
    Ok(())
}

/// Every event in the machine ledger (read-only; `[]` when the file is absent).
fn read_machine_events() -> Vec<ReadEvent> {
    let Ok(path) = machine_log_path() else { return Vec::new() };
    match std::fs::read_to_string(&path) {
        Ok(content) => parse_event_log(&content),
        Err(_) => Vec::new(),
    }
}

/// True when the issue is readable. Real `gh` exits non-zero for a missing issue;
/// the offline mock always resolves an unknown number, so this is a best-effort
/// guard (it still blocks a clearly invalid target like an unreadable reference).
fn issue_exists(issue: u32) -> bool {
    run_gh(&["issue", "view", &issue.to_string(), "--json", "number"]).is_ok()
}

struct ActionArgs {
    issue: Option<u32>,
    actor: String,
    action: String,
    to_phase: Option<String>,
    body_file: Option<String>,
    title: Option<String>,
    /// `land-machine-pr --path <repo-relative>` (REPEATABLE): the DECLARED staging
    /// set — the only paths a machine landing may carry. Repeated, not comma-joined,
    /// so a path containing a comma or a space needs no quoting convention.
    paths: Vec<String>,
    issue_type: Option<String>,
    prefix: Option<String>,
    reason: Option<String>,
    verdict: Option<String>,
    section: Option<String>,
    worktree_path: Option<String>,
    image: Option<String>,
    feature: Option<String>,
    /// `set-permission` target agent (the role whose sandbox is edited). Distinct
    /// from `--agent` (the calling actor) — the SI edits another agent's rules.
    role: Option<String>,
    /// `set-permission` V2 permission action (`shell`, `edit`, `skill`,
    /// `subagent`, ...). V1 aliases `bash`/`task`/`write` are accepted.
    tool: Option<String>,
    /// `set-permission` V2 rule resource (the value matched by the action). With
    /// no pattern, a set uses `*` and a remove drops every rule for the action.
    pattern: Option<String>,
    /// `set-permission` decision (`allow` | `ask` | `deny` | `remove`).
    decision: Option<String>,
    /// `set-permission` override for the config path (tests/bootstrap target a
    /// scratch copy); defaults to `<repo>/opencode.json`.
    config_file: Option<String>,
    all: bool,
    json: bool,
    /// `prune --remote`: also delete `origin/spec/<N>` branches for CLOSED specs.
    remote: bool,
    ghargs: Option<String>,
    gitargs: Option<String>,
    branch: Option<String>,
    commits: Option<u64>,
    /// `trunk-bypass --hours <N>`: the window the bypass detector measures over
    /// (defaults to `TRUNK_BYPASS_WINDOW_HOURS`). Zero is refused — a window of no
    /// time is not a reading.
    hours: Option<u64>,
    root_cause: Option<String>,
    /// `transition --human-authorized` (SI hardening): a binding human directive
    /// may add scope to a feature whose testing entry was aborted before any
    /// tester verdict, requiring the dev work to precede testing. The normal
    /// rework exit (a tester FAIL verdict) cannot exist yet, so the standard
    /// `has_evidence` guard would strand the directive. This flag — valid ONLY
    /// for `testing -> implementation`, and ONLY with a non-empty `--reason` —
    /// bypasses that one exit guard and records a `human.authorization` event.
    human_authorized: bool,
    /// `transition --authorization-ref <url|comment-id>` (H3): the recorded human
    /// directive that authorizes a pre-verdict rework. Required with
    /// `--human-authorized` so the bypass is traceable, not self-asserted.
    authorization_ref: Option<String>,
    /// `create-worktree --force-clean` (H3): permits sweeping a NON-EMPTY leftover
    /// dir that has no `.git` marker (disposable scratch only).
    force_clean: bool,
    /// `create-issue --revises <N>` / `link-revision --revises <N>`: the prior
    /// feature this new issue revises. Recorded on the new issue's log as a
    /// `feature.revised` event (attrs `revises`, `intent`) and as the `revises`
    /// attribute of the `create-issue` event (`none` when absent) so linkage
    /// coverage is measurable. The link is stored FORWARD — the revised issue is
    /// never reopened or kept open.
    revises: Option<u32>,
    /// `create-issue --intent fix|enhancement`: why the revision exists
    /// (a `fix` is a rejection of the prior feature; `enhancement` is healthy
    /// evolution). Only meaningful together with `--revises`.
    intent: Option<String>,
    /// `dispatch --target <sha>`: the commit the dispatched role was told to read.
    /// Defaults to the resolved spec-branch tip; recorded so a moved tip is a
    /// REPORTED fact rather than an ambiguous silence (#3201).
    target: Option<String>,
    /// `human.review` operator note (`--note`) recorded on the event.
    note: Option<String>,    /// `human.review` reviewer identity (`--reviewer`) recorded on the event.
    reviewer: Option<String>,
}

/// Working-conventions header prepended to every triage A2A file. The triage
/// planners write under their own sections and converse in `## Discussion`
/// instead of GitHub comments; the converged plan is written back via
/// `update-plan` and the SM posts the 'Triage converged' marker.
const TRIAGE_A2A_HEADER: &str = "\
<!-- A2A working file for the triage cluster. Ephemeral scratch (gitignored).
     Each planner writes under its own section and appends agent-tagged lines
     to ## Discussion. The converged result is assembled into the GitHub plan by
     the triage -> implementation transition, and the orchestrator posts the
     'Triage converged' marker. -->

";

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
fn fix_plan_round_posted(issue: u32, round: u32) -> bool {
    let needle = format!("## Fix Plan (round {})", round);
    get_issue_comments(issue).iter().any(|b| b.trim_start().starts_with(&needle))
}

/// True when the feature issue already carries its governing `## Triage Plan`
/// comment. Used to recover a plan comment that was lost when the
/// `planning → implementation` transition's comment write failed (e.g. a GitHub
/// API outage) — the machine must never compact a rework-shaped draft into a
/// `## Fix Plan` when no governing plan exists to fix (G-259 family; observed
/// on #3036).
fn triage_plan_posted(issue: u32) -> bool {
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
fn recover_missing_triage_plan(issue: u32, actor: &str, phase: &str) {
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
fn dev_verify_title(name: &str) -> Option<String> {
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
fn dev_verify_drafts(dir: &std::path::Path) -> Vec<(String, String)> {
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
fn dev_verify_posted(issue: u32, title: &str) -> bool {
    let needle = format!("## {}", title);
    get_issue_comments(issue)
        .iter()
        .any(|b| b.lines().any(|l| l.trim_start().starts_with(&needle)))
}

fn post_pending_comments(issue: u32, actor: &str, phase: &str, from: Option<&str>, dest: Option<&str>) -> anyhow::Result<()> {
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
        // PO feedback (#2688) + evidence renderability (#2756): a `## Tests Runs` draft
        // MUST carry a literal `Verdict:` line and MUST reference every screenshot by
        // an `https://` URL. REFUSED (draft kept for the tester to fix) so the timeline
        // never receives an unparseable verdict or unviewable evidence. The gate is
        // shared with `reconcile-verdict` (one implementation, no bypass).
        if fname == "tests-runs.md" {
            if let Some((gid, gkey, fclass, msg)) = tests_runs_content_refusal(&body) {
                let _ = append_event_attrs(issue, "guard.fired", actor, phase, "blocked", msg, &[("guardId", gid), ("guardKey", gkey), ("failureClass", fclass), ("site", "post-comments")]);
                if gid == "G-013" {
                    println!("WARNING: tests-runs.md lacks a `Verdict:` line — not posting (template format). Fix the draft, then re-run post-comments.");
                } else {
                    println!("WARNING: tests-runs.md references a screenshot by bare filename or local path — not posting (unviewable evidence). Run `upload-evidence --image <screenshot>` PER AC and paste the returned https:// user-attachment URL into that AC's Screenshot cell; write `n/a — not visually observable` for backend-only ACs. Then re-run post-comments.");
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

/// Post a single timeline-comment draft (writes `## <title>` + body, posts it,
/// consumes the file). Retry-relevant timeline comments (Development Summary,
/// Tests Runs) get a machine-stamped `(round N)` header — the round is
/// derived from the event log (`retry_state` / the testing-entry count), never
/// written by the drafting agent, so the GitHub timeline is unambiguously
/// round-tagged and round-1/round-2 verdicts never collide. The Development
/// Summary stamps the round whose testing entry is being created (count + 1);
/// Tests Runs stamps the round that is ending. Triage Plan is a round-1-only
/// artifact and stays untagged.
fn post_one_timeline_comment(issue: u32, actor: &str, phase: &str, p: &std::path::Path, title: &str, body: &str, round: u32) -> anyhow::Result<()> {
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
    let tmp = project_root()?.join(".opencode").join("tmp").join(format!("timeline-{}.md", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(tmp.parent().unwrap())?;
    // G-405 no-double-head: never prepend a header the draft already carries on
    // its own line. A `dev-verify-<ST-id>.md` draft may include the documented
    // `## Developer <ST-id> — verification` heading itself; unconditionally
    // prepending it produced a doubled header on #3080
    // (`## Developer ST-1 — verification` twice).
    let already_headed = body.lines().any(|l| l.trim_start().starts_with(&format!("## {}", header)));
    let content = if already_headed { body.to_string() } else { format!("## {}\n\n{}", header, body) };
    std::fs::write(&tmp, content)?;
    run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
    let _ = std::fs::remove_file(&tmp);
    let _ = std::fs::remove_file(p);
    println!("COMMENTED: {} on #{}", header, issue);
    append_event(issue, "comment", actor, phase, "success", &format!("posted {} comment", header))?;
    Ok(())
}

/// G2 housekeeping: cap `.opencode/logs` (a runaway stdout once reached 2.87 GB and
/// dominated disk/scan cost). Deletes `.log` files older than 7 days or larger than
/// 200 MB. Best-effort — pruning is hygiene, never a gate.
fn prune_logs() {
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

fn run_action(a: &ActionArgs) -> anyhow::Result<()> {
    // phase is computed lazily per-arm (only per-issue actions need it).
    let phase_of = |a: &ActionArgs| -> anyhow::Result<Phase> { current_phase(req_issue(a)?) };
    match a.action.as_str() {
        "create-issue" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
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
        }
        "edit-issue" => {
            // Correct a live issue's BODY. The issue body IS the single PO backlog,
            // so a scope change recorded only in a comment leaves the parent gating
            // itself on clauses it no longer owns (#3210's human-approved split
            // deadlocked here: `create-issue` existed, every `gh issue edit` was
            // denied, and the parent kept its moved ACs). The correction REPLACES
            // the body — ONE event, never a history rewrite (GitHub keeps the prior
            // body in its own timeline).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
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
        }
        "link-revision" => {
            // Backfill a revision link the PO missed at intake (`feature.revised`
            // on the NEW issue). Idempotent; validates the target. The SI runs this
            // when a follow-up was filed without the `--revises` link.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let rev = a.revises.ok_or_else(|| anyhow::anyhow!("link-revision requires --revises <N>"))?;
            if !issue_exists(rev) {
                anyhow::bail!("link-revision --revises {}: target issue does not exist or is unreadable", rev);
            }
            let rev_str = rev.to_string();
            let already = read_issue_events(issue).iter().any(|e| {
                e.event_name == "feature.revised"
                    && e.attributes.get("revises").map(|v| v == &rev_str).unwrap_or(false)
            });
            if already {
                println!("ALREADY LINKED: #{} already revises #{}", issue, rev);
                return Ok(());
            }
            let phase = phase_of(a)?.as_str().to_string();
            let intent = a.intent.as_deref().unwrap_or("unspecified");
            append_event_attrs(issue, "feature.revised", &a.actor, &phase, "success", &format!("revises #{} (backfilled)", rev), &[("revises", rev_str.as_str()), ("intent", intent), ("backfilled", "true")])?;
            println!("LINKED: #{} revises #{}", issue, rev);
        }
        "comment" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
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
        }
        "post-comments" => {
            // Manually trigger the timeline-comment posting (agents can flush
            // pending drafts without a transition).
            let issue = req_issue(a)?;
            let phase = phase_of(a)?.as_str().to_string();
            // Recovery: re-assemble + post a `## Triage Plan` comment that was lost
            // to a failed transition-side post (API outage) BEFORE the generic
            // flush — whose rework heuristic would otherwise compact a rework-shaped
            // draft into a spurious `## Fix Plan` with no governing plan to fix
            // (G-259 family; observed on #3036). Idempotent and non-fatal.
            recover_missing_triage_plan(issue, &a.actor, &phase);
            post_pending_comments(issue, &a.actor, &phase, None, None)?;
        }
        "reconcile-verdict" => {
            // SANCTIONED SUPERSEDE (#3152). The record can reach a state where a
            // round's verdict is posted but WRONG — e.g. a stale-by-head verdict, or a
            // verdict that landed under an advanced round because a refused draft let
            // the counter advance — and G-020 then refuses the corrected verdict
            // forever (`a verdict-carrying ## Tests Runs comment already exists for
            // round N`), with no amend/edit path (single writer, no history rewrite).
            // This action posts a NEW verdict comment for the CURRENT round carrying
            // the machine-owned `RECONCILE_MARKER`; `latest_evidence_comment` already
            // selects the latest verdict-carrying comment by timestamp, so the new one
            // becomes authoritative WITHOUT rewriting history — both verdicts stay on
            // the timeline (audit trail) and the supersede is recorded as an event.
            // Non-gameable by construction: role-gated (tester/orchestrator), requires
            // a `--reason`, requires an EXISTING verdict in the round (a first verdict
            // is the normal draft flush, not a supersede), permits exactly ONE
            // supersede per round, and passes the SAME verdict content gate as the
            // draft flush (G-013/G-104) so it can never post an unparseable verdict or
            // unviewable evidence.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?.as_str().to_string();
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
            // never a bypass of the verdict-line or evidence-renderability guards.
            if let Some((gid, gkey, fclass, msg)) = tests_runs_content_refusal(&raw) {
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
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("reconcile-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, &body)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            if a.body_file.is_none() { let _ = std::fs::remove_file(&conventional); }
            println!("RECONCILED: superseding `## Tests Runs (round {})` verdict posted on #{} (previous verdict kept on the timeline)", round, issue);
            let round_s = round.to_string();
            append_event_attrs(issue, "verdict.reconciled", &a.actor, &phase, "success",
                &format!("superseded the round-{} verdict: {}", round, reason),
                &[("round", round_s.as_str()), ("reason", reason.as_str())])?;
        }
        "record-improvement" => {
            // The Curator records a pipeline improvement — posts the ONE structured
            // `## Pipeline Improvement` comment on the feature issue immediately (the
            // timeline shows the improvement at the moment it happened, not only at
            // audit; ONE comment per curation pass, never one per guardrail),
            // records a `pipeline.improvement` metric event (tracked in the event
            // log + metrics), and allocates the next free `### G-NNN` id (stamped as
            // `guardrailId` on the event and printed for the Curator). The machine
            // does NOT author the `### G-` record — the guardrail records are
            // Curator-authored (principle 6); the Curator writes the record in the
            // same pass with the allocated id. The structured body comes from
            // `--body-file` (the `pipeline-improvement.md` template draft); a bare
            // `--reason` is the fallback. One of the two is required.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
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
            let phase = phase_of(a)?.as_str().to_string();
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
        }
        "transition" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            // `--to-phase` is optional: infer the unique legal next phase; require
            // it only when the phase has several exits (testing, audit).
            let to = match a.to_phase.as_deref() {
                Some(s) => Phase::from_str(s).ok_or_else(|| anyhow::anyhow!("invalid --to-phase: {}", s))?,
                None => next_phase(phase)
                    .ok_or_else(|| anyhow::anyhow!("transition requires --to-phase ({} has no unique next phase)", phase.as_str()))?,
            };
            if !is_legal_transition(phase, to) {
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &format!("illegal transition {} -> {}", phase.as_str(), to.as_str()))?;
                println!("BLOCKED: illegal transition {} -> {}", phase.as_str(), to.as_str());
                return Ok(());
            }
            // `done` is reached only through the cleanup close
            // (`close-issue --to-phase done`), after the audit verdict moved the issue
            // audit → post-audit and the post-audit ran; a bare `transition` to `done`
            // would relabel without closing — refuse it.
            if to == Phase::Done {
                let msg = "transition to done is not allowed — use audit-record --verdict success (audit → post-audit), then transition post-audit → cleanup, then close-issue --to-phase done to close as done".to_string();
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // A backward rescope (`implementation → planning`) is the pipeline's
            // sanctioned scope-redesign loop-back ("if an AC is blocked by
            // infrastructure or architectural constraints, loop back to Phase 2
            // (Architect) and redesign the spec scope"). The FORWARD exit gate —
            // "spec branch has commits beyond main" — governs the forward handoff
            // to testing only; a human-authorized rescope back to planning must
            // not be blocked by it (the event log records the transition as the
            // authority, and entering planning re-seeds the A2A fresh so the
            // planning cluster re-converges the new scope). All other transitions
            // keep their normal exit guard.
            //
            // There is NO `done → planning` reopen leg: a post-merge defect is
            // handled by a follow-up spec linked to the finished one via the PO's
            // `revises: #N` (`feature.revised`) — the revised issue is never
            // reopened. `done` is terminal in the machine; only the human closes it.
            // Serving-currency guard (G-052): entering testing requires the repo
            // root (the serving checkout) to sit on spec/<N> at the origin tip.
            // Checked BEFORE the exit gate — a wrong-branch/stale root is the most
            // fundamental precondition for any live testing.
            if to == Phase::Testing {
                serving_currency_ok(issue)?;
            }
            // Human-authorized pre-verdict rework (SI hardening). A binding human
            // directive may add scope to a feature whose testing entry was aborted
            // before any tester verdict and require the dev work to precede
            // testing. The rework leg's normal precondition is a tester FAIL
            // verdict, which cannot exist yet, so the standard `has_evidence`
            // guard would strand the directive. Allow ONLY `testing ->
            // implementation`, ONLY when `--human-authorized` is passed together
            // with a non-empty `--reason`; the authorization is recorded as an
            // auditable `human.authorization` event. Every other leg keeps its
            // normal exit guard.
            let human_authorized_rework = phase == Phase::Testing
                && to == Phase::Implementation
                && a.human_authorized
                && a.reason.as_deref().map(|r| !r.trim().is_empty()).unwrap_or(false)
                && a.authorization_ref.as_deref().map(|r| !r.trim().is_empty()).unwrap_or(false);
            // H3 provenance: `--human-authorized` is self-asserted by whoever runs
            // the transition. Require the recorded human directive reference so the
            // flag is auditable rather than an arbitrary bypass.
            if a.human_authorized
                && phase == Phase::Testing
                && to == Phase::Implementation
                && a.authorization_ref.as_deref().map(|r| r.trim().is_empty()).unwrap_or(true)
            {
                let reason = "human-authorized rework requires --authorization-ref <url|comment-id> (H3 provenance)".to_string();
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                println!("BLOCKED: {}", reason);
                return Ok(());
            }
            // The Testing exit guard requires a POSTED tester verdict comment (a FAIL
            // routes to rework, a PASS to audit). The tester leaves that verdict as a
            // `tests-runs.md` draft and the transition's own flush runs AFTER the guard,
            // so post pending timeline drafts BEFORE evaluating the guard for any leg
            // leaving Testing. Idempotent (a no-op when nothing is pending); the normal
            // end-of-transition flush then finds them consumed. This removes the manual
            // `post-comments` step — and its duplicate-Fix-Plan hazard — from the
            // retry/PASS workflow (G-344).
            if phase == Phase::Testing {
                let _ = post_pending_comments(issue, &a.actor, phase.as_str(), Some(phase.as_str()), Some(to.as_str()));
                // FAIL CLOSED on a refused verdict draft (#3152). The flush above
                // REFUSES a `tests-runs.md` draft that fails the verdict content gate
                // and keeps it on disk. Completing this transition anyway would advance
                // the round stamp (a rework re-entry counts) while the round's verdict
                // stays unposted: the corrected verdict then posts under the ADVANCED
                // round and collides with the next round's legitimate verdict under
                // G-020 — a permanent deadlock with no reconcile affordance. So while
                // the ENDING round has no verdict-carrying comment AND a refused
                // verdict draft is pending, the leg is BLOCKED (the draft is kept).
                // Remedy (documented): fix the draft so it passes the gate, or hold it
                // aside, then re-run the transition. EXEMPT: the human-authorized
                // pre-verdict rework (a binding directive that overrides the evidence
                // guard for an aborted round) must not be stranded by a leftover draft.
                let (ending_round, _) = retry_state(issue);
                if !human_authorized_rework && count_verdict_comments_in_round(issue, ending_round) == 0 {
                    if let Some((gid, msg)) = pending_tests_runs_content_refusal(issue) {
                        let reason = format!(
                            "a pending `## Tests Runs` verdict draft was refused by the content gate ({}) and round {} has no posted verdict — completing this transition would advance the round while the verdict stays unposted (the corrected verdict would then collide with the next round's under G-020, #3152). Fix the draft (or hold it aside), then re-run the transition",
                            msg, ending_round);
                        let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", &reason,
                            &[("guardId", gid.as_str()), ("guardKey", "verdict_draft_refused_counter_advance"), ("failureClass", "round_advanced_without_verdict"), ("site", "transition")]);
                        append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                        println!("BLOCKED: {}", reason);
                        return Ok(());
                    }
                }
            }
            let (ok, reason) = if (phase == Phase::Implementation && to == Phase::Planning)
                || human_authorized_rework
            {
                (true, String::new())
            } else {
                exit_guard_passes(phase, issue)
            };
            if !ok {
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                println!("BLOCKED: {}", reason);
                return Ok(());
            }
            // Success-only post-audit gate: `post-audit → cleanup` (the road to
            // `done`) ADDITIONALLY requires the SPEC MAINT PR to have MERGED. A
            // restart exit (`post-audit → <phase>`) does NOT require it — the run is
            // not done. Net effect: `done` is unreachable unless the maintenance PR
            // merged. Enforced here (not in `exit_guard_passes`) because only this
            // leg is the success path.
            if phase == Phase::PostAudit && to == Phase::Cleanup {
                // G-421 descent at the GATE (M5): the SAME "a branch behind
                // origin/main is refused" rule that guards `implementation → testing`
                // applies to the success exit too — same predicate, same hard
                // refusal, same remedy. A PASS round never re-enters `testing`, so a
                // branch that fell behind mid-round reached the gate unchecked
                // (#3145: round 3 passed, main advanced, and the stale branch was
                // only discovered inside the gate). A PASS is the COMMON case — the
                // leg the deferral assumed must not be the only one that checks
                // descent. `sync-spec-branch` (the remedy the refusal names) is now
                // callable in the gate phases.
                spec_branch_descends_from_main(issue)?;
                // B4: the SUCCESS exit is the only one that still requires the
                // Curator's recorded lesson. A restart exit does not (curation may run
                // concurrently with the rework).
                let recorded = read_issue_events(issue)
                    .iter()
                    .any(|e| e.event_name == "pipeline.improvement");
                if !recorded {
                    let reason = "no Curator improvement recorded — the success exit (post-audit → cleanup) requires record-improvement".to_string();
                    append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                    println!("BLOCKED: {}", reason);
                    return Ok(());
                }
                if let Err(e) = maint_pr_merged(issue) {
                    let reason = e.to_string();
                    append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                    println!("BLOCKED: {}", reason);
                    return Ok(());
                }
            }
            if human_authorized_rework {
                append_event_attrs(issue, "human.authorization", &a.actor, phase.as_str(), "success",
                    &format!("human-authorized rework {} -> {}: {} (ref: {})", phase.as_str(), to.as_str(),
                        a.reason.as_deref().unwrap_or("").trim(),
                        a.authorization_ref.as_deref().unwrap_or("").trim()),
                    &[("authorizationRef", a.authorization_ref.as_deref().unwrap_or(""))])?;
                println!("HUMAN-AUTHORIZED REWORK: {} -> {} (bypasses the tester-evidence exit guard; reason recorded)",
                    phase.as_str(), to.as_str());
            }
            // Testing → audit requires the FULL verification (verdict PASS + live
            // evidence per the plan's policy, fail-closed) — a FAIL verdict may
            // leave testing only to rework (testing → implementation).
            if phase == Phase::Testing && to == Phase::Audit {
                let (_, _, _, _, vok, vreason) = verification_status(issue);
                if !vok {
                    append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &vreason)?;
                    println!("BLOCKED: {}", vreason);
                    return Ok(());
                }
            }
            let to_label = phase_label(to);
            // Deterministic side-effects of entering each phase (idempotent). Run
            // before mutating labels so a failed side-effect leaves no half-state.
            let mut notes: Vec<String> = Vec::new();
            match to {
                Phase::Planning => {
                    // Auto-seed the A2A deliberation file (idempotent) so the planning
                    // cluster has a place to draft before the SI dispatches it.
                    // On an `audit → planning` restart or an `implementation →
                    // planning` rescope, back up the stale converged file and
                    // re-seed fresh — the retry/rescope cluster must not inherit
                    // the previous round's converged drafts (the fix round
                    // re-converges a new plan from scratch). An audit restart now
                    // routes `audit → post-audit → planning`, so `post-audit` is a
                    // restart source too.
                    if phase == Phase::Audit || phase == Phase::PostAudit || phase == Phase::Implementation {
                        let p = triage_a2a_path(issue)?;
                        if p.exists() {
                            let ts = chrono::Utc::now().format("%Y%m%d%H%M%S");
                            let backup = p.with_file_name(format!("triage.restart-{}.md", ts));
                            if std::fs::rename(&p, &backup).is_ok() {
                                notes.push(format!("A2A re-seeded (previous file backed up as `{}`)", backup.display()));
                            }
                        }
                    }
                    if let Some(n) = ensure_triage_a2a(issue, &a.actor)? { notes.push(n); }
                }
                Phase::Implementation => {
                    // Assemble the Implementation Plan from the converged A2A file
                    // and persist the QA-seeded test suites — both deterministic,
                    // both before the label swap. No sub-issues are generated: all
                    // work is tracked directly on the plan issue + the spec branch.
                    if assemble_impl_plan(issue, &a.actor)?.is_some() {
                        // Persist the QA-seeded suites to main ONLY on the FIRST entry
                        // into implementation. On a rework (`testing → implementation`)
                        // or rescope (`implementation → planning → implementation`)
                        // re-entry the root checkout may still sit on a spec branch whose
                        // `.opencode/tests/**` copies predate the tester's later suite
                        // extensions; re-running `persist_tests` from that stale tree
                        // REVERTS main's suite guidance (the G-038 hazard; observed on
                        // #2878's round 1→2 re-entry, where it silently dropped 107 lines
                        // of tester-extended rows). The tester owns suite persistence
                        // during testing, so a re-entry has nothing new to add.
                        if prior_phase_entries(issue, "implementation") == 0 {
                            let a2a = std::fs::read_to_string(triage_a2a_path(issue)?).unwrap_or_default();
                            let features = parse_feature_names(&a2a);
                            // G-240: the QA marker line must carry ONLY bare comma-separated
                            // lowercase-kebab feature names. A marker embedded in a comma-rich
                            // sentence parses to ZERO valid tokens, and the suites would be
                            // silently skipped — the parser is lenient about POSITION but
                            // strict about TOKEN SHAPE (same family as #2877/#2897, whose
                            // fixes only covered position). Surface it loudly instead.
                            // The sanctioned exception is the deliberate no-suite form:
                            // `**Feature tests:** none` (case-insensitive, optional
                            // parentheses) means "nothing to seed on purpose" — print an
                            // explicit note and fire no guard. A genuinely EMPTY marker
                            // still warns: it is a forgotten declaration, not a decision.
                            if features.is_empty() && section(&a2a, "## QA Expert").contains(FEATURE_TESTS_PREFIX) {
                                if feature_tests_declared_none(&a2a) {
                                    notes.push("NO SUITES (declared none)".to_string());
                                } else {
                                    let msg = "QA `**Feature tests:**` marker present but no valid feature names parsed — no suites persisted (write `**Feature tests:** <lowercase-kebab>[, <name>]`, `**Feature tests:** none` for a deliberately suite-less spec, and put any prose on a following line)";
                                    notes.push(format!("WARNING: {}", msg));
                                    let _ = append_event_attrs(issue, "guard.fired", &a.actor, to.as_str(), "blocked", msg, &[("guardId", "G-240"), ("guardKey", "feature_tests_marker_token_shape"), ("failureClass", "suite_persistence_silently_skipped"), ("site", "transition")]);
                                }
                            }
                            for feat in features {
                                match persist_tests(&feat) {
                                    Ok(n) => { if n > 0 { notes.push(format!("tests for '{}' → main", feat)); } }
                                    // A declared-but-unseeded suite must surface, not vanish:
                                    // the QA Expert seeds the files, and a silent skip here hides
                                    // a brief/QA gap until the tester finds it mid-round.
                                    Err(e) => { notes.push(format!("tests for '{}' NOT persisted: {}", feat, e)); }
                                }
                            }
                        } else {
                            notes.push("test-suite persistence skipped (rework re-entry — suites already on main)".to_string());
                        }
                    }
                    if let Some(n) = ensure_spec_branch(issue)? { notes.push(n); }
                }
                Phase::Testing => {
                    // G-421 descent RE-CHECK (#3198): a stale spec branch must not
                    // enter a test round — sync it with the trunk first (the machine
                    // action, since no agent holds `git merge`).
                    spec_branch_descends_from_main(issue)?;
                    if let Some(n) = ensure_spec_pr(issue)? { notes.push(n); }
                }
                Phase::Audit => { if phase == Phase::Testing { if let Some(n) = ensure_spec_pr_merged(issue)? { notes.push(n); } } }
                Phase::Cleanup => {
                    // Deterministic ad-hoc-script surfacing (the #3077 lesson): at the
                    // cleanup boundary list every script an agent improvised under
                    // `.opencode/tmp/<issue>/` and record it, so the Orchestrator can
                    // route recurring ones to the Toolsmith before the run closes.
                    // Best-effort and additive — it never blocks the transition.
                    surface_adhoc_scripts(issue, &a.actor, to.as_str());
                }
                _ => {}
            }
            swap_phase_label(issue, phase, to)?;
            // M1 ROOT LEASE: the round's end RELEASES the root lease — a verdict is
            // now posted. Explicit by construction, never inferred from branch state.
            if phase == Phase::Testing && release_root_lease(issue) {
                println!(
                    "ROOT LEASE RELEASED: #{} no longer holds the repo root (round ended: {} -> {})",
                    issue, phase.as_str(), to.as_str()
                );
            }
            println!("TRANSITIONED: {} -> {} (label: {})", phase.as_str(), to.as_str(), to_label);
            // Mirror the new phase onto the GitHub project Status field (best-effort).
            let _ = sync_project_status(issue, to.as_str());
            append_event(issue, "transition", &a.actor, to.as_str(), "success", &format!("transitioned {} -> {}", phase.as_str(), to.as_str()))?;
            // Phase lifecycle events feed the duration metrics (cycle/lead time).
            append_event_attrs(issue, "phase.completed", &a.actor, phase.as_str(), "success", &format!("completed {}", phase.as_str()), &[("phase", phase.as_str()), ("to", to.as_str())])?;
            // Side-effect notes are printed (no auto Status comment is posted — the
            // feature issue is the single source of truth, agents comment explicitly).
            if !notes.is_empty() {
                println!("SIDE-EFFECTS: {}", notes.join("; "));
            }
            // Post any pending timeline-comment drafts (`.opencode/tmp/<issue>/*.md`):
            // Triage Plan, Fix Plan, Development Summary, Tests Runs.
            // NOTE ordering: this MUST run BEFORE the destination `phase.started` is
            // appended — the plan-comment decision counts prior `phase.started`
            // entries for the destination phase (prior_phase_entries), so appending
            // the new phase first makes a FIRST entry look like a rework and
            // collapses the full `## Triage Plan` into a `## Fix Plan (round 2)`
            // (bug observed on #2694). Re-entries (rework) still see the prior
            // round's phase.started in the log, so they correctly get the compact
            // Fix Plan.
            post_pending_comments(issue, &a.actor, to.as_str(), Some(phase.as_str()), Some(to.as_str()))?;
            append_event_attrs(issue, "phase.started", &a.actor, to.as_str(), "success", &format!("started {}", to.as_str()), &[("phase", to.as_str()), ("from", phase.as_str())])?;
        }
        "block" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let reason = a.reason.as_deref().ok_or_else(|| anyhow::anyhow!("block requires --reason"))?;
            let blocked_label = load_config()?.blocked.label.clone();
            run_gh(&["issue", "edit", &issue.to_string(), "--add-label", &blocked_label])?;
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("block-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, ensure_author_footer(&format!("## Status\n\nBlocked: {}", reason), &a.actor))?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            println!("BLOCKED: #{} ({})", issue, reason);
            append_event_attrs(issue, "block", &a.actor, phase.as_str(), "success", &format!("blocked: {}", reason), &[("reason", reason)])?;
        }
        "unblock" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let blocked_label = load_config()?.blocked.label.clone();
            run_gh(&["issue", "edit", &issue.to_string(), "--remove-label", &blocked_label])?;
            // No `## Status` comment on unblock — the block comment already recorded
            // the reason, and a bare "Unblocked." adds no information (noise on #2734).
            // The event log + label removal record the unblock.
            println!("UNBLOCKED: #{}", issue);
            append_event(issue, "unblock", &a.actor, phase.as_str(), "success", "unblocked")?;
        }
        "close-issue" => {
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let to_str = a.to_phase.as_deref().ok_or_else(|| anyhow::anyhow!("close-issue requires --to-phase done|canceled"))?;
            if to_str != "done" && to_str != "canceled" {
                anyhow::bail!("close-issue --to-phase must be done|canceled");
            }
            if to_str == "done" {
                // A feature closes as done from the Cleanup phase (teardown complete;
                // the SI's success audit verdict was already recorded as the audit →
                // post-audit gate, and the post-audit ran before cleanup). Sub-issues
                // were removed — the plan issue is closed alongside
                // the feature by the cleanup close only (it never holds a phase label).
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
            } else if phase == Phase::Done {
                // canceled: allowed from any phase except done.
                let msg = "issue is in done, cannot cancel a completed issue".to_string();
                append_event(issue, "close-issue", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            let reason = if to_str == "done" { "completed" } else { "not planned" };
            if to_str == "done" {
                // Swap cleanup → done so the issue carries the `done` label, and
                // record the phase transition (cleanup → done). The issue is NOT
                // closed by the machine — the human closes it manually after human
                // review (done = pipeline-complete + awaiting human close).
                swap_phase_label(issue, Phase::Cleanup, Phase::Done)?;
                // M1 ROOT LEASE: the spec closed — release (never inferred).
                if release_root_lease(issue) {
                    println!("ROOT LEASE RELEASED: #{} no longer holds the repo root (closed as done)", issue);
                }
                append_event_attrs(issue, "phase.completed", &a.actor, "cleanup", "success", "completed cleanup", &[("phase", "cleanup"), ("to", "done")])?;
                append_event_attrs(issue, "phase.started", &a.actor, "done", "success", "started done", &[("phase", "done"), ("from", "cleanup")])?;
                // Deterministic ad-hoc-script surfacing (#3077): re-run at the close
                // so the printed list + the `ad-hoc-scripts` event reflect the final
                // scratch tree even when the cleanup entry predates it. Additive and
                // best-effort — it never blocks the close.
                surface_adhoc_scripts(issue, &a.actor, phase.as_str());
                // Post the ONE `## Final Status` closing comment: the Orchestrator's
                // outcome/doc-sync draft (`--body-file`) + the machine's final metrics.
                let _ = post_final_status(issue, a.body_file.as_deref());
                // G2: prune the issue's scratch dir at the done close (the final
                // status already consumed the ad-hoc inventory). Best-effort.
                if let Ok(root) = project_root() {
                    let _ = std::fs::remove_dir_all(root.join(".opencode").join("tmp").join(issue.to_string()));
                }
                // Mirror the done status onto the project Status field (issue stays OPEN).
                let _ = sync_project_status(issue, "done");
                println!("CLEANUP -> DONE: #{} labeled done (issue left OPEN for human close)", issue);
                // Log the phase transition event; no `gh issue close` — the human closes manually.
                append_event_attrs(issue, "close-issue", &a.actor, phase.as_str(), "success", &format!("labeled done, awaiting human close ({})", to_str), &[("closed_as", to_str)])?;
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
        }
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
        "remove-worktree" => {
            // Removes a worktree after the developer has pushed. Plain removal
            // refuses dirty worktrees — commit + push first.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            guard_worktree_simulation("remove-worktree")?;
            let issue = req_issue(a)?;
            let path_arg = match a.worktree_path.as_deref() {
                Some(p) => p.to_string(),
                None => format!(".worktrees/{}", issue),
            };
            // Symmetric with create-worktree: anchor a relative path at the repo
            // root so the same argument always names the same tree (#3197).
            let path = resolve_worktree_path(&path_arg)?;
            // Build artifacts (node_modules/dist — gitignored, created by pnpm
            // install/build in the worktree) make plain `git worktree remove` fail
            // with "Directory not empty" on Windows (observed on #2688/#633/#2700
            // and every #2808 developer worktree). Pre-clean ONLY ignored files
            // with `git clean -fdX` — tracked files and uncommitted changes
            // survive, so the dirty-refusal guard below still protects uncommitted
            // work. But pnpm leaves junction/symlink remnants in `node_modules`
            // that `git clean -fdX` CANNOT remove, so a single pre-clean + remove
            // still fails and leaks a deregistered physical dir on every pnpm-
            // building developer worktree (G-018, re-observed 2026-09-05).
            // Hardened: retry the pre-clean+remove, and on a second failure sweep
            // the gitignored leftover debris directly (the deregistered worktree
            // is scratch — tracked work is already committed+pushed, so removing
            // the physical dir is safe), then `git worktree remove` again. This
            // makes the recurring per-developer friction a one-shot no-op instead
            // of a hand-cleaned error the dev must work around.
            match remove_worktree_robust(&path) {
                Ok(()) => {
                    println!("WORKTREE REMOVED: {}", path);
                    append_event(issue, "remove-worktree", &a.actor, phase_of(a)?.as_str(), "success", &format!("removed worktree {}", path))?;
                }
                Err(e) => {
                    // Survived the dirty-refusal guard but the physical dir could
                    // not be swept — surface the precise reason (do not swallow).
                    append_event(issue, "remove-worktree", &a.actor, phase_of(a)?.as_str(), "failed", &format!("remove-worktree failed: {}", e))?;
                    anyhow::bail!("remove-worktree failed: {}", e);
                }
            }
        }
        "update-plan" => {
            // Single-issue model: the plan is the `## Triage Plan` timeline draft
            // `.opencode/tmp/<issue>/triage-plan.md` (auto-posted on the feature
            // issue). Replaces one whole `##` section of that draft with the new
            // content, writing it back to the draft (idempotent per section — the
            // machine reads it on the next `post-comments` flush / transition).
            // Gated to the orchestrator.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let phase = phase_of(a)?;
            let section_key = a.section.as_deref().ok_or_else(|| anyhow::anyhow!("update-plan requires --section <key>"))?;
            const PLAN_SECTIONS: &[&str] = &[
                "software-architect", "ui-ux", "qa", "summary", "staffing", "deployment", "risks",
            ];
            if !PLAN_SECTIONS.contains(&section_key) {
                anyhow::bail!("invalid --section: {} (expected one of {})", section_key, PLAN_SECTIONS.join(", "));
            }
            let draft = a.body_file.as_deref().ok_or_else(|| anyhow::anyhow!("update-plan requires --body-file <draft>"))?;
            let raw_text = std::fs::read_to_string(draft)
                .map_err(|e| anyhow::anyhow!("cannot read draft {}: {}", draft, e))?;
            // Strip a UTF-8 BOM so `- [ ]` checkboxes keep their line-anchored shape.
            let new_text = raw_text.strip_prefix('\u{feff}').unwrap_or(&raw_text).trim();
            let draft_path = project_root()?
                .join(".opencode").join("tmp").join(issue.to_string()).join("triage-plan.md");
            let body = std::fs::read_to_string(&draft_path)
                .map_err(|_| anyhow::anyhow!("triage-plan draft missing at {} — run the triage → implementation transition first", draft_path.display()))?;
            // Strip a UTF-8 BOM so heading matching isn't broken on the first line.
            let body = body.strip_prefix('\u{feff}').unwrap_or(&body);
            let new_body = replace_section(body, section_key, new_text)?;
            std::fs::write(&draft_path, &new_body)?;
            println!("PLAN UPDATED: {} section '{}' replaced", draft_path.display(), section_key);
            append_event(issue, "update-plan", &a.actor, phase.as_str(), "success", &format!("replaced section '{}' of triage-plan draft", section_key))?;
        }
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
        "audit" => {
            // Fold-in of pipeline-audit.rs. The SI's judgment must never rest on a
            // tampered record — always run the integrity gate as part of the bundle.
            //
            // FAIL CLOSED (#3243 harness defect (c)). This arm used to PRINT the
            // tamper verdict and then fall straight through to `audit_evidence`,
            // emitting a bundle (and, in `--json`, an `audit_ok` field) for a reader
            // to consume. That is inverted: the one action whose stated purpose is
            // "the SI's judgment must never rest on a tampered record" was the action
            // that did not stop. Both refusal arms exit non-zero and emit NO bundle,
            // so no downstream reader can consume a green result over a record the
            // gate could not vouch for.
            //
            // TRI-STATE: `Unverified` (the scan could not complete) fails closed too.
            // It is NOT "tampered" — the message says which it was, because
            // "unreadable" and "altered" call for different operator responses.
            let issue = req_issue(a)?;
            match log_integrity_state() {
                IntegrityState::Clean => {}
                IntegrityState::Tampered(problems) => {
                    println!("RECORD INTEGRITY: TAMPER DETECTED ({}) — refusing the audit bundle", problems.len());
                    for p in &problems { println!("  {}", p); }
                    println!("FAILED CLOSED: no audit bundle was emitted. An audit must never rest on a tampered record — resolve the record (see REPORT) before re-running.");
                    append_event(issue, "audit", &a.actor, phase_of(a).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate refused the audit bundle: tamper detected")?;
                    std::process::exit(3);
                }
                IntegrityState::Unverified(why) => {
                    println!("RECORD INTEGRITY: COULD NOT VERIFY — refusing the audit bundle");
                    println!("  {}", why);
                    println!("FAILED CLOSED: no audit bundle was emitted. This is a MEASUREMENT failure, not evidence of tampering — an unreadable record is not a clean one. Restore the read (a concurrent writer, a lock, or a missing record dir) and retry; do NOT treat this as a tamper verdict.");
                    append_event(issue, "audit", &a.actor, phase_of(a).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate could not complete the scan; audit bundle refused")?;
                    std::process::exit(3);
                }
            }
            audit_evidence(issue, a.json)?;
        }
        "audit-record" => {
            // SI verdict: posts the `## Audit Verdict` comment AND records the metric
            // event — one write path, one event, no separate `comment` step.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let verdict = a.verdict.as_deref().ok_or_else(|| anyhow::anyhow!("audit-record requires --verdict success|restart"))?;
            // Guardrail (Spec #1499 false-PASS): `--verdict success` fails CLOSED
            // unless the tester evidence substantiates a PASS under the plan's
            // verification policy. A static-only PASS, a FAIL, or no Evidence
            // comment cannot close a feature as done — the SI must restart instead.
            if verdict == "success" {
                // Spec #2944 CU-G (R-5.2): env-tagged evidence must be attributable
                // to the intended environment — a forged/mismatched record blocks the
                // success verdict (reject, never delete). Evaluated first so the
                // rejection is surfaced independently of the comment verdict.
                let env_check = check_env_evidence(req_issue(a)?);
                if env_check.present && !env_check.valid {
                    let msg = format!("cannot record success: env evidence rejected — {}", env_check.reason);
                    append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                let (_, _, _, _, verification_ok, reason, vnotes) = verification_status_with_notes(req_issue(a)?);
                if !verification_ok {
                    let msg = format!("cannot record success: {}", reason);
                    append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
                    println!("BLOCKED: {}", msg);
                    return Ok(());
                }
                for n in &vnotes {
                    println!("NOTE: {}", n);
                }
            }
            // `phase` is derived from --phase for the Audit Verdict comment / event
            // message — it is the RECORDED restart target (the phase the post-audit
            // will exit to once the specialists have run). "audit" (the default)
            // means a success verdict.
            let phase = a.to_phase.as_deref().unwrap_or("audit");
            let reason = a.reason.as_deref().unwrap_or("");
            // Validate the restart target before any write: only the four real restart
            // phases are legal, and they are the exits of the POST-AUDIT phase (the
            // restart now routes audit → post-audit → <phase>; the Orchestrator runs
            // the post-audit → <phase> transition after the specialists ran). `done`
            // is rejected explicitly (a close, not a restart) — otherwise
            // `--verdict restart --phase done` would leave the issue open in `done`
            // with no close.
            // Structured root cause (SI-decision data): restarts MUST classify WHY —
            // defect (product code), technique (evidence/test method), environment
            // (wedges/wedges-adjacent), scope (AC ambiguity/PO decision) — as an
            // event attribute so improvement trends per category are queryable.
            let mut root_cause_attr: Option<(&str, &str)> = None;
            let restart_to = if verdict == "restart" {
                let to = Phase::from_str(phase)
                    .ok_or_else(|| anyhow::anyhow!("audit-record restart requires --phase <backlog|planning|implementation|testing>"))?;
                if to == Phase::Done {
                    anyhow::bail!("illegal restart phase: done");
                }
                if !is_legal_transition(Phase::PostAudit, to) {
                    anyhow::bail!("illegal restart phase: {}", phase);
                }
                if let Some(rc) = a.root_cause.as_deref() {
                    if !["defect", "technique", "environment", "scope"].contains(&rc) {
                        anyhow::bail!("invalid --root-cause: {} (expected defect|technique|environment|scope)", rc);
                    }
                    root_cause_attr = Some(("rootCause", rc));
                }
                Some(to)
            } else {
                None
            };
            // The Audit Verdict comment implies a label swap (audit → post-audit) —
            // refuse to post it unless the issue is actually in the audit phase, so a
            // failed label swap can never leave a posted verdict behind (no half-state).
            let current = phase_of(a)?;
            if current != Phase::Audit {
                let msg = format!("audit-record requires the issue to be in the audit phase (current: {})", current.as_str());
                append_event(issue, "audit-record", &a.actor, current.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // Machine-stamped round: the restart names the round the next dispatch is
            // completing, so the timeline is round-tagged and the reason (missed-AC
            // list) is scoped to that round.
            let (round, _) = retry_state(issue);
            // The Auditor's structured body: `--body-file` (the `## Audit Verdict`
            // template draft, `.opencode/tmp/<issue>/audit-verdict.md`) if given, else
            // the conventional draft path, else a machine-synthesized default. The
            // machine owns the `## Audit Verdict` header + the `Verdict:` line +
            // the footer (anti-spoofing); the Auditor owns the per-AC detail. The
            // verdict is machine-known (`--verdict`), never parsed from the prose.
            let default_body = if verdict == "success" {
                format!("Verdict: **SUCCESS**\n\n{}", reason)
            } else {
                let rc_line = match a.root_cause.as_deref() {
                    Some(rc) => format!("Root cause: **{}**.\n\n", rc),
                    None => String::new(),
                };
                format!("Verdict: **RESTART → {} (round {})**\n\n{}Missed ACs to complete in round {}:\n{}", phase, round, rc_line, round, reason)
            };
            let raw_body = match a.body_file.as_deref() {
                Some(f) => std::fs::read_to_string(f)
                    .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
                None => {
                    let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("audit-verdict.md");
                    if conventional.exists() { std::fs::read_to_string(&conventional)? } else { default_body }
                }
            };
            let detail = strip_leading_heading(&raw_body, "## Audit Verdict");
            // Guarantee a machine-parseable verdict line (the template's first content
            // line) so the audit/cleanup exit guards can read the verdict from the
            // posted comment even when the Auditor's draft omitted it.
            let detail = if detail.lines().any(line_has_audit_verdict) {
                detail
            } else {
                let verdict_line = if verdict == "success" {
                    "Verdict: **SUCCESS**".to_string()
                } else {
                    format!("Verdict: **RESTART → {} (round {})**", phase, round)
                };
                if detail.trim().is_empty() { verdict_line } else { format!("{}\n\n{}", verdict_line, detail) }
            };
            let body = ensure_author_footer(&format!("## Audit Verdict\n\n{}", detail), "auditor");
            let tmp = project_root()?.join(".opencode").join("tmp").join(format!("audit-{}.md", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(tmp.parent().unwrap())?;
            std::fs::write(&tmp, body)?;
            run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
        clear_comment_cache(issue);
            let _ = std::fs::remove_file(&tmp);
            let mut verdict_attrs: Vec<(&str, &str)> = vec![("verdict", verdict), ("phase", phase)];
            if let Some(rc) = root_cause_attr { verdict_attrs.push(rc); }
            // Spec size (best-effort): parsed from the posted plan's Effort line so
            // rounds/rework can be normalized by size in trend analysis.
            let sp = if verdict == "success" { parse_story_points(issue) } else { None };
            let sp_str = sp.map(|pts| pts.to_string());
            if let Some(s) = &sp_str {
                verdict_attrs.push(("storyPoints", s.as_str()));
                println!("SPEC SIZE RECORDED: {} story points", s);
            } else if verdict == "success" {
                println!("NOTE: no 'Effort: N story points' line found in the ## Triage Plan comment — spec size not recorded for trend normalization");
            }
            append_event_attrs(issue, "audit.verdict", &a.actor, phase,
                if verdict == "success" { "passed" } else { "failed" },
                reason, &verdict_attrs)?;
            // Post any pending timeline-comment drafts (a restart's authored
            // `fix-plan.md`, ...) BEFORE the destination
            // `phase.started` is appended below. The plan-comment decision counts
            // prior `implementation` `phase.started` entries to stamp
            // `## Fix Plan (round N)`; flushing AFTER the destination entry
            // double-counted it and stamped an off-by-one round (#2974). Mirror the
            // `transition` handler's ordering.
            post_pending_comments(issue, &a.actor, "audit", None, None)?;
            // The verdict IS the decision — drive the audit → post-audit handoff.
            // The post-audit phase is where the pipeline's self-improvement + the gate
            // merge run: the Curator records the durable lesson (record-improvement),
            // the specialists' pipeline edits are committed with the product-doc sync,
            // and the product docs are synced. The RECORDED verdict (success, or
            // restart + target phase — stamped on the `audit.verdict` event above and
            // in the Audit Verdict comment) tells the Orchestrator where the post-audit
            // exits to once the specialists have run: `transition post-audit →
            // cleanup` on success, or `transition post-audit → <phase>` on a restart.
            swap_phase_label(issue, Phase::Audit, Phase::PostAudit)?;
            append_event(issue, "transition", &a.actor, "post-audit", "success", "audit -> post-audit (audit verdict recorded)")?;
            append_event_attrs(issue, "phase.completed", &a.actor, "audit", "success", "completed audit", &[("phase", "audit"), ("to", "post-audit")])?;
            append_event_attrs(issue, "phase.started", &a.actor, "post-audit", "success", "started post-audit", &[("phase", "post-audit"), ("from", "audit")])?;
            if verdict == "success" {
                println!("AUDIT PASS -> POST-AUDIT (auto): #{} entered post-audit", issue);
            } else if let Some(to) = restart_to {
                println!("AUDIT RESTART -> POST-AUDIT (auto): #{} entered post-audit (recorded target: {})", issue, to.as_str());
            }
            println!("AUDIT RECORDED: {} on #{}", verdict, issue);
        }
        "upload-evidence" => {
            // Uploads a screenshot to GitHub as a `user-attachments` asset via the
            // `gh-image` extension and prints the resulting
            // `https://github.com/user-attachments/...` URL for the tester to embed in
            // the SINGLE `## Tests Runs` comment. Nothing is written to the repo, so
            // evidence never bloats `main` or the spec branch. Upload-ONLY: no comment
            // is posted per upload. Gated to the tester (and orchestrator).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let image = a.image.as_deref().ok_or_else(|| anyhow::anyhow!("upload-evidence requires --image <path>"))?;
            // `--body-file` is accepted for backward-compat (validated to exist) but
            // is no longer required and is never posted.
            if let Some(body_file) = a.body_file.as_deref() {
                let _ = std::fs::read_to_string(body_file)
                    .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_file, e))?;
            }
            if !std::path::Path::new(image).exists() {
                anyhow::bail!("upload-evidence: screenshot not found: {}", image);
            }
            let repo = gh_repo()?;
            // ── Evidence upload: FIX THE PRECEDENCE, NOT THE ERROR TEXT ────────────
            //
            // SIX consecutive live rounds across two specs (#3243 rounds 2–5, #3201
            // rounds 1–2) failed IDENTICALLY at step 0:
            //   `step 0 (get upload token): uploadToken not found on repo page`
            // — and the action then reported the extension as "required", which is
            // FALSE (it is installed) and misdirects the reader to SAML/write access.
            //
            // The mechanism, established by direct test on this host (#3145, then
            // #3144): `gh-image` resolves an upload credential by PRECEDENCE —
            // `--token`, then `GH_SESSION_TOKEN` in the environment, then the
            // browser's cookie store. A STALE ambient `GH_SESSION_TOKEN` therefore
            // SHADOWS a perfectly good signed-in Firefox session, and the extension
            // reports the shadowed failure as if the repo page carried no token.
            // Reproduced both ways in ONE shell: variable present → failure;
            // variable cleared → a live `user-attachments` URL.
            //
            // So the child is spawned with the ambient session credential REMOVED,
            // making the readable browser session authoritative. This is #3144's
            // surviving machine half: stop the stale copy taking PRECEDENCE — never
            // handle, store or print the credential itself.
            //
            // DIAGNOSTICS, not guesswork: a pre-flight asks the extension to validate
            // the credential it would actually use, so a refusal NAMES THE REAL CAUSE
            // (no readable browser session; Chrome/Edge cookies are app-bound-
            // encrypted by design) and never repeats the SAML hint. The blanket
            // "extension is required" text is gone — it was wrong every time.
            // Both calls go through the `gh` port, which owns the GH_SESSION_TOKEN
            // strip (#3144), so this arm holds no spawn of its own (SM-2).
            if !ports().gh.is_simulated() {
                if let Err(e) = ports().gh.raw_unshadowed(&["image", "check-token"]) {
                    let why = e.to_string();
                    let why = if why.trim().is_empty() { "(no output)".to_string() } else { why };
                    anyhow::bail!(
                        "upload-evidence: NO USABLE UPLOAD CREDENTIAL — the evidence channel is unavailable, so NO image URL can be produced.\n\
                         \x20 `gh image check-token` refused: {}\n\
                         \x20 Cause (measured, not inferred): `gh-image` uploads on a credential resolved by PRECEDENCE — \
                         `--token`, then `GH_SESSION_TOKEN`, then a browser session. Any ambient GH_SESSION_TOKEN is stripped \
                         for this call, so the remaining requirement is a GitHub web session the extension can READ BY ITSELF \
                         — on this host a signed-in github.com session in FIREFOX (its cookie store is plaintext). Chrome/Edge \
                         CANNOT supply one: their cookies are app-bound-encrypted BY DESIGN.\n\
                         \x20 This is NOT an extension-presence problem and NOT SAML SSO. Do not retry: a retry costs a round \
                         and cannot change the reading.\n\
                         \x20 PROCEED WITH DOM RECEIPTS. A live `tauri_webview_*` DOM/screenshot receipt, a store-query result, \
                         \x20 or a rendered-geometry measurement satisfies the live policy — the gate accepts them. Record the \
                         \x20 failure ONCE, name it as a blocker on the EVIDENCE CHANNEL, and never fabricate a URL.",
                        why
                    );
                }
            }
            // `gh image` (drogers0/gh-image) prints `![name](https://github.com/user-attachments/...)`.
            // Routed through the `gh` port: the credential strip (#3144's surviving half)
            // is the ADAPTER's, so this phase decision cannot reach a raw spawn (SM-2).
            let out = ports().gh.raw_unshadowed(&["image", image, "--repo", &repo]).map_err(|e| anyhow::anyhow!(
                "gh image failed ({}). See the credential note: the upload route needs a GitHub web session \
                 `gh-image` can read by itself (a signed-in github.com session in FIREFOX); Chrome/Edge cookie \
                 stores are app-bound-encrypted by design and cannot supply one. This is NOT an extension-presence \
                 or SAML-SSO problem. Carry the row on live DOM/store receipts and name this ONCE as a blocker on \
                 the evidence channel — do not retry per round.",
                e
            ))?;
            let url = out
                .split("](").nth(1)
                .and_then(|s| s.split(')').next())
                .filter(|u| u.starts_with("https://"))
                .map(|u| u.to_string())
                .or_else(|| out.split_whitespace().find(|t| t.starts_with("https://")).map(|t| t.to_string()))
                .ok_or_else(|| anyhow::anyhow!("gh image produced no upload URL (output: {})", out))?;
            // Upload-ONLY: the user-attachment URL is printed for the tester to embed
            // in the SINGLE `## Tests Runs` comment (one consolidated verdict comment
            // per round — never a per-screenshot comment).
            println!("EVIDENCE UPLOADED: #{} -> {} ({})", issue, url, image);
            append_event(issue, "upload-evidence", &a.actor, "testing", "success", &format!("uploaded evidence {} for {}", image, issue))?;
        }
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
        "hardening-lock-open-issues" => {
            // ST-1 one-shot hardening (AC1/AC2, REQ-01/REQ-02): lock every currently-
            // OPEN pipeline issue the state machine tracks so no untrusted comment can
            // land while the PR is PUBLIC. NON-GOALS: no close/cancel/unlabel; do NOT
            // touch `temp:` harness issues; do NOT disable Issues; do NOT redact bodies.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                let _ = append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action));
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let repo = gh_repo()?;
            let json = run_gh(&["issue", "list", "--state", "open", "--json", "number,labels,title"])?;
            let parsed: serde_json::Value = serde_json::from_str(&json)?;
            let mut locked = 0u32;
            let mut skipped = 0u32;
            let mut failed = 0u32;
            if let Some(arr) = parsed.as_array() {
                for item in arr {
                    let number = item.get("number").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    if number == 0 { skipped += 1; continue; }
                    let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("");
                    // The validation harness creates scratch issues titled `temp: <test>`,
                    // which must stay commentable (they need comment + close during a run).
                    if title.trim_start().to_ascii_lowercase().starts_with("temp:") { skipped += 1; continue; }
                    let is_pipeline = item.get("labels").and_then(|l| l.as_array())
                        .map(|a| a.iter().filter_map(|x| x["name"].as_str()).any(|n| PIPELINE_ISSUE_LABELS.contains(&n)))
                        .unwrap_or(false);
                    if !is_pipeline { skipped += 1; continue; }
                    // Per-issue resilience: ONE lock failure must not abort the whole
                    // hardening pass (a single 404/403 on one issue should not leave the
                    // remaining OPEN pipeline issues unlocked). Record the diagnostic,
                    // continue, and surface the aggregate counts at the end.
                    match lock_issue(&repo, number) {
                        Ok(()) => {
                            locked += 1;
                            println!("LOCKED: #{} ({})", number, title);
                        }
                        Err(e) => {
                            failed += 1;
                            println!("LOCK FAILED: #{} ({}) — {}", number, title, e);
                        }
                    }
                }
            }
            println!("HARDENING: locked {} open pipeline issue(s); skipped {} non-pipeline/temp issue(s); failed {}", locked, skipped, failed);
            append_event(req_issue(a).unwrap_or(0), "hardening.lock-open-issues", &a.actor, "unknown", "success",
                &format!("locked {} open pipeline issue(s); skipped {} non-pipeline/temp; failed {}", locked, skipped, failed))?;
        }
        "interaction-limit" => {
            // ST-3 temporal belt-and-suspenders (AC2/AC4, REQ-02/REQ-04): set the repo
            // interaction limit to `collaborators_only` for the configured window.
            // NON-GOALS: interaction limits are TEMPORARY by design — do NOT present
            // this as permanent; do NOT disable Issues; do NOT use `contributors_only`
            // /`existing_users` (both admit non-collaborators).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                let _ = append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action));
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let repo = gh_repo()?;
            set_repo_interaction_limit(&repo)?;
            println!("INTERACTION LIMIT SET: collaborators_only (six_months) on {}", repo);
            append_event(req_issue(a).unwrap_or(0), "interaction-limit", &a.actor, "unknown", "success",
                &format!("repo interaction limit set to collaborators_only (six_months) on {}", repo))?;
        }
        "close-dependabot-prs" => {
            // ST-2 one-shot (AC1/R-1, G-097): close every currently-OPEN pull request
            // authored by the Dependabot bot (`app/dependabot`) so version-update
            // noise exits the pipeline. NON-GOALS: no merge/branch edits; do NOT
            // close human-authored PRs (author filter is the whole safety guarantee);
            // do NOT disable issues or touch Dependabot **security** updates (a
            // separate repo Security setting). Single-writer: the close write rides
            // the state machine, never an agent `gh`.
            if !actor_allowed(a.action.as_str(), &a.actor) {
                let _ = append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action));
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let repo = gh_repo()?;
            // Enumerate open PRs; only Dependabot-bot-authored ones are closed. The
            // raw REST `/pulls` list reports the bot as `user.login = "dependabot[bot]"`
            // (the GraphQL `author` projection, used by `gh pr list --json author`,
            // normalizes it to `app/dependabot`). Match BOTH forms so the live-REST
            // filter (the real contract, verified 2026-09-03 — G-097) never skips
            // dependabot PRs while still never matching a human PR.
            let json = gh_api_raw(&[format!("repos/{}/pulls?state=open&per_page=100", repo)])?;
            let parsed: serde_json::Value = serde_json::from_str(&json)?;
            let mut closed = 0u32;
            let mut skipped = 0u32;
            let mut failed = 0u32;
            if let Some(arr) = parsed.as_array() {
                for item in arr {
                    let number = item.get("number").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    if number == 0 { skipped += 1; continue; }
                    let author = item.get("user").and_then(|u| u.get("login")).and_then(|v| v.as_str()).unwrap_or("");
                    // ONLY the Dependabot bot's version-update PRs are closed; a
                    // human PR is never matched (author is the safety invariant).
                    let is_dependabot = author == "dependabot[bot]" || author == "app/dependabot";
                    if !is_dependabot { skipped += 1; continue; }
                    // Per-PR resilience: one close failure must not abort the whole
                    // pass. A 404 = wrong method/route, 422 = bad enum — both are
                    // CONTRACT defects (G-097) and MUST abort (not be classed as an
                    // environment wedge); a 403 is a permissions wedge (environment).
                    match close_pr(&repo, number) {
                        Ok(()) => {
                            closed += 1;
                            println!("CLOSED: #{} (app/dependabot)", number);
                        }
                        Err(e) => {
                            let es = e.to_string();
                            if es.contains("404") {
                                anyhow::bail!("close-dependabot-prs: contract defect (G-097) — 404 wrong method/route on #{}: {}", number, es);
                            }
                            if es.contains("422") {
                                anyhow::bail!("close-dependabot-prs: contract defect (G-097) — 422 bad enum on #{}: {}", number, es);
                            }
                            failed += 1;
                            println!("CLOSE FAILED: #{} — {}", number, e);
                        }
                    }
                }
            }
            println!("DEPENDABOT PRS: closed {} open dependabot PR(s); skipped {} non-dependabot/unknown PR(s); failed {}", closed, skipped, failed);
            append_event(req_issue(a).unwrap_or(0), "close-dependabot-prs", &a.actor, "unknown", "success",
                &format!("closed {}, skipped {}, failed {}", closed, skipped, failed))?;
        }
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
        "human.review" => {
            // The operator's accept/reject at the `done` human-review window
            // (research/27 §4.1b) — the ONLY action that records the outcome the
            // acceptance metric pairs with. The human cannot invoke the machine
            // directly (they have no `--agent` identity in the sandbox), so the
            // Product Owner — the human-facing intake/hand-off proxy — records the
            // decision on the operator's behalf. Additive and non-mutating: it never
            // reopens the issue or changes its phase (a post-merge defect is a
            // follow-up `revises: #N` spec, never a reopen). `accept` → outcome
            // `success`; `reject` → outcome `failed` (a revealed rejection even when
            // no follow-up spec is ever filed).
            if !actor_allowed(a.action.as_str(), &a.actor) {
                println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
                return Ok(());
            }
            let issue = req_issue(a)?;
            let decision = a.decision.as_deref().unwrap_or("").trim().to_ascii_lowercase();
            if !matches!(decision.as_str(), "accept" | "reject") {
                anyhow::bail!("human.review requires --decision accept|reject");
            }
            let phase = phase_of(a)?.as_str().to_string();
            let note = a.note.as_deref().unwrap_or("").trim().to_string();
            let reviewer = a.reviewer.as_deref().unwrap_or("").trim().to_string();
            let outcome = if decision == "accept" { "success" } else { "failed" };
            append_event_attrs(issue, "human.review", &a.actor, &phase, outcome,
                &format!("human review: {} at the done window", decision),
                &[("decision", decision.as_str()), ("note", note.as_str()), ("reviewer", reviewer.as_str())])?;
            println!(
                "HUMAN REVIEW RECORDED: {} on #{} (reviewer: {})",
                decision, issue, if reviewer.is_empty() { "unspecified" } else { reviewer.as_str() }
            );
        }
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

fn req_issue(a: &ActionArgs) -> anyhow::Result<u32> {
    a.issue.ok_or_else(|| anyhow::anyhow!("--issue <N> is required for action {}", a.action))
}

/// Role gate for write actions: the `--agent` arg is self-declared, so authority
/// is enforced per-action here. Read-only / non-authoritative actions allow any
/// actor. Unknown actions default to allowed (they fail later on the match arm).
///
/// The gate is sourced from `ACTION_SPECS` — the SAME table `--action help` prints,
/// so the enumerable surface and the enforced surface cannot drift apart.
fn actor_allowed(action: &str, actor: &str) -> bool {
    match action_spec(action) {
        Some(spec) => match spec.gate {
            ActionGate::Any => true,
            ActionGate::Roles(roles) => roles.iter().any(|r| *r == actor),
        },
        // Unknown actions are rejected by the dispatcher's match; keeping them
        // "allowed" here preserves the historical ordering of those failures.
        None => true,
    }
}

/// One shipped action and its actor gate. This is the single source of truth for
/// both enforcement (`actor_allowed`) and enumeration (`--action help`).
struct ActionSpec {
    name: &'static str,
    gate: ActionGate,
}

#[derive(Clone, Copy)]
enum ActionGate {
    /// Any (or no) `--agent` identity: reads and idempotent hygiene.
    Any,
    /// Only these self-declared actor roles may run the action.
    Roles(&'static [&'static str]),
}

const ACTION_SPECS: &[ActionSpec] = &[
    ActionSpec { name: "context", gate: ActionGate::Any },
    ActionSpec { name: "create-issue", gate: ActionGate::Roles(&["product-owner", "orchestrator"]) },
    ActionSpec { name: "edit-issue", gate: ActionGate::Roles(&["product-owner", "orchestrator"]) },
    ActionSpec { name: "link-revision", gate: ActionGate::Roles(&["orchestrator", "product-owner"]) },
    ActionSpec { name: "comment", gate: ActionGate::Any },
    ActionSpec { name: "post-comments", gate: ActionGate::Roles(&["orchestrator", "tester"]) },
    ActionSpec { name: "reconcile-verdict", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "record-improvement", gate: ActionGate::Roles(&["curator"]) },
    ActionSpec { name: "transition", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "block", gate: ActionGate::Roles(&["orchestrator", "developer", "tester"]) },
    ActionSpec { name: "unblock", gate: ActionGate::Roles(&["orchestrator", "developer", "tester"]) },
    ActionSpec { name: "close-issue", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "create-worktree", gate: ActionGate::Roles(&["developer"]) },
    ActionSpec { name: "remove-worktree", gate: ActionGate::Roles(&["developer"]) },
    ActionSpec { name: "update-plan", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "triage-init", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "tests-commit", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "prune", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "metrics", gate: ActionGate::Any },
    ActionSpec { name: "audit", gate: ActionGate::Any },
    ActionSpec { name: "audit-record", gate: ActionGate::Roles(&["auditor"]) },
    ActionSpec { name: "upload-evidence", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "health", gate: ActionGate::Any },
    ActionSpec { name: "trunk-bypass", gate: ActionGate::Any },
    ActionSpec { name: "improvement", gate: ActionGate::Any },
    ActionSpec { name: "verify", gate: ActionGate::Any },
    ActionSpec { name: "hardening-lock-open-issues", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "interaction-limit", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "close-dependabot-prs", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "set-permission", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "human.review", gate: ActionGate::Roles(&["product-owner"]) },
    ActionSpec { name: "dispatch", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "dispatch-superseded", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "maint-pr-waive", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "maint-pr", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "land-machine-pr", gate: ActionGate::Roles(&["orchestrator", "machinist"]) },
    ActionSpec { name: "sync-spec-branch", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "align-root", gate: ActionGate::Roles(&["orchestrator"]) },
];

fn action_spec(action: &str) -> Option<&'static ActionSpec> {
    ACTION_SPECS.iter().find(|s| s.name == action)
}

fn gate_text(gate: ActionGate) -> String {
    match gate {
        ActionGate::Any => "any".to_string(),
        ActionGate::Roles(roles) => roles.join(" | "),
    }
}

/// `--action help`: enumerate the shipped action set with each action's actor gate.
/// Requires no `--issue` — the tool can confirm its own surface instead of the
/// agent trusting a skill or reading the script (#3210 follow-up).
fn print_action_help() {
    println!("pipeline-state — actions (actor gate)");
    println!();
    for spec in ACTION_SPECS {
        println!("  {:<28} {}", spec.name, gate_text(spec.gate));
    }
    println!();
    println!("Usage: pipeline-state.rs --issue <N> --agent <role> --action <action> [args]");
    println!("Run without --action (plus --issue <N> --agent <role>) for the phase context block.");
}


// ── opencode.json agent-permission editor (`set-permission`) ─────────────────
//
// `opencode.json` is human-owned EXCEPT the per-agent `agents.<role>.permissions`
// arrays, which the Machinist owns through this action: the sandbox is code, so an
// agent that hits a missing allowlist verb (e.g. a deletion verb, G-142) has the
// Machinist grant it instead of routing a config change to the human. The editor is
// TEXT-SURGICAL and never re-serializes the document: opencode evaluates
// permission rules LAST-match-wins, so rule ORDER is semantics — a serde_json
// round-trip (alphabetical maps) would silently reorder rules and invert a
// sandbox. The edited document is re-parsed before it is written, so the config
// can never be left invalid.

fn json_skip_ws(t: &[u8], mut i: usize) -> usize {
    while i < t.len() && matches!(t[i], b' ' | b'\t' | b'\r' | b'\n') {
        i += 1;
    }
    i
}

/// Skip a JSON string whose opening quote sits at `start`; returns the index just
/// past the closing quote.
fn json_skip_string(t: &[u8], start: usize) -> anyhow::Result<usize> {
    if t.get(start) != Some(&b'"') {
        anyhow::bail!("expected a JSON string at byte {}", start);
    }
    let mut i = start + 1;
    while i < t.len() {
        match t[i] {
            b'\\' => i += 2,
            b'"' => return Ok(i + 1),
            _ => i += 1,
        }
    }
    anyhow::bail!("unterminated JSON string")
}

/// Skip a JSON value starting at `start`; returns the index just past it.
fn json_skip_value(t: &[u8], start: usize) -> anyhow::Result<usize> {
    let i = json_skip_ws(t, start);
    match t.get(i) {
        Some(b'"') => json_skip_string(t, i),
        Some(b'{') | Some(b'[') => {
            let (open, close) = if t[i] == b'{' { (b'{', b'}') } else { (b'[', b']') };
            let mut depth = 0usize;
            let mut j = i;
            while j < t.len() {
                if t[j] == b'"' {
                    j = json_skip_string(t, j)?;
                    continue;
                }
                if t[j] == open {
                    depth += 1;
                } else if t[j] == close {
                    depth -= 1;
                    if depth == 0 {
                        return Ok(j + 1);
                    }
                }
                j += 1;
            }
            anyhow::bail!("unterminated JSON container")
        }
        Some(_) => {
            let mut j = i;
            while j < t.len() && !matches!(t[j], b',' | b'}' | b']' | b' ' | b'\t' | b'\r' | b'\n') {
                j += 1;
            }
            Ok(j)
        }
        None => anyhow::bail!("unexpected end of JSON"),
    }
}

/// Find member `key` of the JSON object whose `{` sits at `obj_start`; returns the
/// raw byte span of that member's value. `None` when the key is absent.
fn json_find_member(t: &[u8], obj_start: usize, key: &str) -> anyhow::Result<Option<(usize, usize)>> {
    let mut i = json_skip_ws(t, obj_start);
    if t.get(i) != Some(&b'{') {
        anyhow::bail!("expected '{{' at byte {}", i);
    }
    i += 1;
    loop {
        i = json_skip_ws(t, i);
        match t.get(i) {
            Some(b'}') | None => return Ok(None),
            Some(b'"') => {
                let ke = json_skip_string(t, i)?;
                let found = std::str::from_utf8(&t[i + 1..ke - 1]).ok() == Some(key);
                i = json_skip_ws(t, ke);
                if t.get(i) != Some(&b':') {
                    anyhow::bail!("expected ':' at byte {}", i);
                }
                i = json_skip_ws(t, i + 1);
                let vs = i;
                let ve = json_skip_value(t, vs)?;
                if found {
                    return Ok(Some((vs, ve)));
                }
                i = json_skip_ws(t, ve);
                match t.get(i) {
                    Some(b',') => i += 1,
                    Some(b'}') | None => return Ok(None),
                    _ => anyhow::bail!("expected ',' or '}}' at byte {}", i),
                }
            }
            _ => anyhow::bail!("expected a member key at byte {}", i),
        }
    }
}

/// The one-level indentation unit of an object's members (derived from the first
/// member's line minus the closing brace's line), falling back to 4 spaces.
fn json_member_indent_unit(t: &[u8], obj_start: usize, obj_end: usize) -> String {
    let close = obj_end.saturating_sub(1);
    let close_line_start = t[..close].iter().rposition(|&c| c == b'\n').map(|p| p + 1).unwrap_or(0);
    let close_indent = String::from_utf8_lossy(&t[close_line_start..close]).to_string();
    let mut i = obj_start + 1;
    while i < close && matches!(t[i], b' ' | b'\t' | b'\r' | b'\n') {
        i += 1;
    }
    if i >= close {
        return "    ".to_string();
    }
    let member_line_start = t[..i].iter().rposition(|&c| c == b'\n').map(|p| p + 1).unwrap_or(0);
    let member_indent = String::from_utf8_lossy(&t[member_line_start..i]).to_string();
    if member_indent.len() > close_indent.len() && member_indent.starts_with(&close_indent) {
        member_indent[close_indent.len()..].to_string()
    } else {
        "    ".to_string()
    }
}

/// Append `member` (a `"key": value` fragment) as the LAST member of the object
/// spanning `t[obj_start..obj_end]`. Appending keeps opencode's last-match-wins
/// precedence (a new allow beats the preceding catch-all deny) and preserves the
/// document's existing indentation and line endings (`eol`) — mixing EOLs would
/// make a one-rule edit show up as a whole-file rewrite.
fn json_object_append_member(t: &str, obj_start: usize, obj_end: usize, member: &str, eol: &str) -> String {
    let bytes = t.as_bytes();
    let close = obj_end - 1;
    let inner = &t[obj_start + 1..close];
    let empty = inner.trim().is_empty();
    if !inner.contains('\n') {
        let sep = if empty { "" } else { ", " };
        return format!("{}{}{}{}", &t[..close], sep, member, &t[close..]);
    }
    let unit = json_member_indent_unit(bytes, obj_start, obj_end);
    let close_line_start = t[..close].rfind('\n').map(|p| p + 1).unwrap_or(0);
    let close_indent = &t[close_line_start..close];
    let elem_indent = format!("{}{}", close_indent, unit);
    if empty {
        format!("{}{}{}{}{}{}", &t[..obj_start + 1], eol, elem_indent, member, eol, close_indent)
            + &t[close..]
    } else {
        let nl = t[..close].rfind('\n').unwrap();
        // Insert before the EOL sequence that precedes the closing brace; the
        // comma lands at the end of the previous member's line.
        let eol_start = if nl > 0 && bytes[nl - 1] == b'\r' { nl - 1 } else { nl };
        format!("{},{}{}{}{}", &t[..eol_start], eol, elem_indent, member, &t[eol_start..])
    }
}

fn json_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// A safe identifier for a role, permission category, or rule pattern: prevents
/// JSON injection while permitting real glob patterns (`.opencode/tmp/**`,
/// `git push origin HEAD:spec/* main*`).
fn permission_token_ok(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(c, ' ' | '_' | '-' | '*' | '?' | '.' | '/' | ':' | '+' | '=' | '@' | '[' | ']' | '(' | ')' | '~' | '$')
        })
}

/// Rewrite one agent permission rule in the V2 `opencode.json` shape and return
/// a summary (or `NO-OP: ...` when the rule already holds the requested value).
///
/// V2 stores permissions as an ordered `agents.<role>.permissions` array of
/// `{ action, resource, effect }` rules. Rules are evaluated last-match-wins, so
/// a new rule is appended; an existing exact `(action, resource)` rule is updated
/// in place; `remove` deletes it. With no `--pattern`, the resource defaults to
/// `*` for a set, and `remove` deletes EVERY rule for that action (the V1
/// "remove the whole category" behaviour). V1 action names `bash`, `task`,
/// `write`/`patch`, and `chakra-ui_*` are accepted as aliases for `shell`,
/// `subagent`, `edit`, and `chakra_ui_*`.
fn set_agent_permission(
    path: &Path,
    role: &str,
    tool: &str,
    pattern: Option<&str>,
    decision: &str,
) -> anyhow::Result<String> {
    if !permission_token_ok(role) {
        anyhow::bail!("set-permission: invalid --role '{}'", role);
    }
    if !permission_token_ok(tool) {
        anyhow::bail!("set-permission: invalid --tool '{}'", tool);
    }
    if let Some(p) = pattern {
        if !permission_token_ok(p) {
            anyhow::bail!("set-permission: invalid --pattern '{}'", p);
        }
    }
    if !matches!(decision, "allow" | "ask" | "deny" | "remove") {
        anyhow::bail!("set-permission: --decision must be allow|ask|deny|remove (got '{}')", decision);
    }
    let action = match tool {
        "bash" => "shell",
        "task" => "subagent",
        "write" | "patch" => "edit",
        "chakra-ui_*" => "chakra_ui_*",
        _ => tool,
    };
    if action == "doom_loop" {
        anyhow::bail!(
            "set-permission: V2 has no doom_loop permission action; remove the rule instead of editing it"
        );
    }
    let removing = decision == "remove";
    let resource = pattern.unwrap_or("*");

    let raw = std::fs::read_to_string(path)
        .map_err(|e| anyhow::anyhow!("set-permission: cannot read {}: {}", path.display(), e))?;
    let mut text = raw.strip_prefix('\u{feff}').unwrap_or(&raw).to_string();
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };

    // Validate before editing so a corrupt config is never compounded.
    let parsed: serde_json::Value = serde_json::from_str(&text)
        .map_err(|e| anyhow::anyhow!("set-permission: {} is not valid JSON: {}", path.display(), e))?;
    if parsed.get("agents").is_none() {
        if parsed.get("agent").is_some() {
            anyhow::bail!(
                "set-permission: {} is V1-shaped (agent.<role>.permission); migrate it to V2 agents.<role>.permissions first",
                path.display()
            );
        }
        anyhow::bail!("set-permission: no 'agents' section in {}", path.display());
    }
    parsed
        .get("agents")
        .and_then(|a| a.get(role))
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}' in {}", role, path.display()))?;

    // Locate agents.<role>. Create the empty permissions array when absent.
    let (as_, _) = json_find_member(text.as_bytes(), 0, "agents")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no 'agents' section"))?;
    let (rs, re) = json_find_member(text.as_bytes(), as_, role)?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}'", role))?;
    if text.as_bytes()[rs] != b'{' {
        anyhow::bail!("set-permission: agent '{}' is not an object", role);
    }
    if json_find_member(text.as_bytes(), rs, "permissions")?.is_none() {
        text = json_object_append_member(&text, rs, re, "\"permissions\": []", eol);
    }

    let (as_, _) = json_find_member(text.as_bytes(), 0, "agents")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no 'agents' section"))?;
    let (rs, re) = json_find_member(text.as_bytes(), as_, role)?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}'", role))?;
    let (ps, pe) = json_find_member(text.as_bytes(), rs, "permissions")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: agent '{}' has no permissions array", role))?;
    if text.as_bytes()[ps] != b'[' {
        anyhow::bail!("set-permission: agent '{}' permissions is not an array", role);
    }
    let mut rules: Vec<serde_json::Value> = serde_json::from_str(&text[ps..pe])
        .map_err(|e| anyhow::anyhow!("set-permission: cannot parse the permissions array: {}", e))?;

    let matching_indices = |rules: &[serde_json::Value]| -> Vec<usize> {
        rules
            .iter()
            .enumerate()
            .filter(|(_, r)| {
                if r.get("action").and_then(|v| v.as_str()) != Some(action) {
                    return false;
                }
                if pattern.is_none() && removing {
                    return true;
                }
                r.get("resource").and_then(|v| v.as_str()) == Some(resource)
            })
            .map(|(i, _)| i)
            .collect()
    };
    let found = matching_indices(&rules);
    let label = if pattern.is_none() && removing {
        format!("agent '{}' action '{}' (all resources)", role, action)
    } else {
        format!("agent '{}' rule {}:{}", role, action, resource)
    };

    let mut mutated = false;
    if removing {
        // Removing an absent rule mutates nothing, but it must NOT return early:
        // the reorder below is the only thing that heals an array an earlier
        // append left exposed, and the heal lives on the WRITE path. An early
        // NO-OP here told a caller "nothing to do" while the exposure survived.
        // Fall through; the common `!mutated && !reordered` check still reports
        // NO-OP when the ordering was already sound.
        if !found.is_empty() {
            rules = rules
                .into_iter()
                .enumerate()
                .filter(|(i, _)| !found.contains(i))
                .map(|(_, r)| r)
                .collect();
            mutated = true;
        }
    } else if found.is_empty() {
        rules.push(serde_json::json!({
            "action": action,
            "resource": resource,
            "effect": decision,
        }));
        mutated = true;
    } else {
        for i in found {
            let current = rules[i].get("effect").and_then(|v| v.as_str());
            if current != Some(decision) {
                rules[i]["effect"] = serde_json::Value::String(decision.to_string());
                mutated = true;
            }
        }
    }

    // A lone append is NOT safe on its own: V2 evaluates rules last-match-wins,
    // so an allow appended AFTER the compound-command deny family re-allows the
    // very chains those denies exist to refuse (`cargo build && git push origin
    // main`). Re-emit the family LAST, after every other rule, so an appended
    // allow can never win a compound command. This also REPAIRS an array an
    // earlier append left exposed, which is why the reorder counts as a change:
    // re-issuing an existing rule heals the ordering instead of no-opping.
    let before = rules.clone();
    rules = chain_denies_last(&rules);
    let reordered = rules != before;

    if !mutated && !reordered {
        return Ok(if removing {
            format!("NO-OP: {} not present in {}", label, path.display())
        } else {
            format!("NO-OP: {} = '{}' already in {}", label, decision, path.display())
        });
    }
    // The receipt must not claim a removal that did not happen: a remove whose
    // rule was absent can still legitimately WRITE, because the reorder below
    // healed an exposed array. Name that honestly rather than reporting an
    // effect that never occurred.
    let verb = if removing && !mutated {
        "UNCHANGED"
    } else if removing {
        "REMOVED"
    } else {
        "SET"
    };

    // Re-render only the permissions array; the rest of the document is untouched.
    let key_line_start = text[..ps].rfind('\n').map(|p| p + 1).unwrap_or(0);
    let key_indent: String = text[key_line_start..]
        .chars()
        .take_while(|c| *c == ' ' || *c == '\t')
        .collect();
    let unit = json_member_indent_unit(text.as_bytes(), rs, re);
    let elem_indent = format!("{}{}", key_indent, unit);
    let array = format_permission_array(&rules, &elem_indent, &key_indent, eol);
    text.replace_range(ps..pe, &array);

    serde_json::from_str::<serde_json::Value>(&text)
        .map_err(|e| anyhow::anyhow!("set-permission: edit produced invalid JSON, NOT written: {}", e))?;
    std::fs::write(path, text.as_bytes())
        .map_err(|e| anyhow::anyhow!("set-permission: cannot write {}: {}", path.display(), e))?;
    // Name the reorder when it was the ONLY effect: a heal that reported nothing
    // but "SET" would look like a duplicate rule to the next reader.
    let tail = if mutated && reordered {
        " (chain-deny family re-emitted last)"
    } else if reordered {
        " (CHAIN-DENY ORDER REPAIRED: chain denies were not last; re-emitted after every allow)"
    } else {
        ""
    };
    Ok(format!(
        "PERMISSION {}: {} = '{}' in {}{}",
        verb,
        label,
        decision,
        path.display(),
        tail
    ))
}

/// Move the compound-command deny family to the END of a permission array.
///
/// V2 evaluates permission rules **last-match-wins**, so a rule appended after
/// the chain denials wins the whole command string — including a compound one.
/// `references.md` records the consequence (the #3098 residual): an appended
/// allow such as `cargo*` or `git rm*` re-allowed `cargo build && git push origin
/// main`, because the appended allow matched the full chained string that the
/// `*;*` / `*&&*` / `*|*` denies were written to refuse. The harness pins it
/// (`Compound-command smuggling denied`), so re-appending an allow would fail
/// validation.
///
/// The durable fix is ORDERING, not a new rule: the family must be the LAST shell
/// rules in the block. Every other rule keeps its relative position, and the
/// family keeps its own relative order.
///
/// The predicate is deliberately narrow — `action: shell`, `effect: deny`, and a
/// resource carrying a chain operator (`&`, `;`, `|`) — because a deny moved
/// LATER can only ever deny more, so a false positive is safe while a false
/// negative would leave the exposure in place.
///
/// Reordering-only counts as a change: an array an earlier append already left
/// exposed is healed by re-issuing any rule, so the action reports SET rather
/// than a NO-OP that would silently preserve the hole.
fn chain_denies_last(rules: &[serde_json::Value]) -> Vec<serde_json::Value> {
    let is_chain_deny = |r: &serde_json::Value| -> bool {
        let action = r.get("action").and_then(|v| v.as_str()).unwrap_or("");
        let effect = r.get("effect").and_then(|v| v.as_str()).unwrap_or("");
        let resource = r.get("resource").and_then(|v| v.as_str()).unwrap_or("");
        action == "shell"
            && effect == "deny"
            && resource.chars().any(|c| matches!(c, '&' | ';' | '|'))
    };

    let mut keeps: Vec<serde_json::Value> = Vec::with_capacity(rules.len());
    let mut chains: Vec<serde_json::Value> = Vec::new();
    for r in rules {
        if is_chain_deny(r) {
            chains.push(r.clone());
        } else {
            keeps.push(r.clone());
        }
    }
    if chains.is_empty() {
        // Nothing to move: return the input unchanged so the caller's ordering
        // comparison sees no difference and the NO-OP path stays reachable.
        return rules.to_vec();
    }
    keeps.extend(chains);
    keeps
}

/// Render a V2 permissions array with one compact rule per line.
fn format_permission_array(
    rules: &[serde_json::Value],
    elem_indent: &str,
    close_indent: &str,
    eol: &str,
) -> String {
    if rules.is_empty() {
        return "[]".to_string();
    }
    let body = rules
        .iter()
        .map(|r| format!("{}{}", elem_indent, format_permission_rule(r)))
        .collect::<Vec<_>>()
        .join(&format!(",{}", eol));
    format!("[{}{}{}{}]", eol, body, eol, close_indent)
}

/// One V2 permission rule as a compact JSON object (`action`, `resource`, `effect`).
fn format_permission_rule(rule: &serde_json::Value) -> String {
    let action = rule.get("action").and_then(|v| v.as_str()).unwrap_or("");
    let resource = rule.get("resource").and_then(|v| v.as_str()).unwrap_or("");
    let effect = rule.get("effect").and_then(|v| v.as_str()).unwrap_or("");
    format!(
        "{{ \"action\": \"{}\", \"resource\": \"{}\", \"effect\": \"{}\" }}",
        json_escape(action),
        json_escape(resource),
        json_escape(effect)
    )
}

// ── Context block ────────────────────────────────────────────────────────────

/// Read-only operational snapshot for the orchestrator context
/// block: the linked plan, work items, A2A file, spec branch, and open blockers.
/// Best-effort — every field falls back to a safe default if the underlying
/// read fails, so the context block always renders.
fn orchestration_snapshot(issue: u32) -> serde_json::Value {
    let plan = find_impl_plan(issue);
    // Spec-branch work indicator: commits on the spec branch not on main (>0 =
    // implementation progress). This is the field whose VALUE contradicted the
    // gate live on #3241 (`Spec branch ahead: 3` beside a "developer must push"
    // refusal), so it must not report an UNMEASURED value as a confident `0`
    // either — it renders `unknown` instead, which is a read, not a decision.
    let spec_ahead = match spec_branch_ahead(issue) {
        Measured::Known(n) => serde_json::json!(n),
        Measured::Unknown(why) => serde_json::json!(format!("unknown ({})", why)),
    };
    // Whether the tester has posted an Evidence comment (single-issue model: the
    // evidence lands on the feature issue; the legacy plan issue is a fallback).
    let evidence_on_plan = get_issue_comments(issue)
        .into_iter()
        .chain(plan.map(|p| get_issue_comments(p)).unwrap_or_default())
        .any(|b| { let t = b.trim_start(); t.starts_with("## Tests Runs") });
    let a2a = triage_a2a_path(issue)
        .ok()
        .filter(|p| p.exists())
        .map(|p| p.display().to_string())
        .unwrap_or_else(|| "none".into());
    let spec_present = run_gh(&["pr", "list", "--head", &format!("spec/{}", issue), "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| !a.is_empty()))
        .unwrap_or(false);
    let blockers = run_gh(&["issue", "list", "--state", "open", "--label", "blocked", "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| a.len()))
        .unwrap_or(0);
    serde_json::json!({
        "impl_plan": "feature-issue-comment".to_string(),
        "spec_branch_ahead": spec_ahead,
        "evidence_on_plan": evidence_on_plan,
        "a2a_file": a2a,
        "spec_branch": if spec_present { format!("spec/{}", issue) } else { "absent".to_string() },
        "open_blocked_issues": blockers,
    })
}

fn print_context(issue: u32, actor: &str, raw: bool) -> anyhow::Result<()> {
    let phase = current_phase(issue)?;
    let (ok, reason) = entry_ok(phase, issue)?;
    let validation = if ok { "passed".to_string() } else { format!("BLOCKED: {}", reason) };
    let goals = phase_exit_guard(phase);
    let owner = phase_owner(phase);
    let prev = previous_phase(phase);
    // Retry state: derived from the event log (failed audit verdicts). Agents on a
    // retry round are completing missed ACs, not re-doing the whole feature — they
    // must not repost prior content. `round` is 1 on first pass; the `last_failure`
    // reason is the audit's recorded cause of the restart.
    let (attempt, retry_reason) = retry_state(issue);
    let on_retry = attempt > 1;
    // Trunk-write bypass (the direct-commit class): the single place a shortcut is
    // DECIDED is the agent's own wake, so the single place it is REPORTED is this
    // block — for every role, not only the orchestrator. Diagnostic and advisory:
    // it is a measurement of what landed on the trunk, never a gate that refuses a
    // phase (a hotfix and a human's own change are lawful trunk commits, and a guard
    // that could not tell them from a bypass would be switched off the first time it
    // blocked one). See `trunk_bypass_commits` for the stated boundary.
    let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
    let bypass_count = match &bypass {
        Measured::Unknown(why) => serde_json::json!(format!("unknown ({})", why)),
        Measured::Known(v) => serde_json::json!(v.len()),
    };
    // The orchestrator gets an operational snapshot — the linked
    // artifacts it steers — so it does not re-discover the pipeline state each wake.
    let orch = if actor == "orchestrator" {
        Some(orchestration_snapshot(issue))
    } else {
        None
    };

    let phase_idx = Phase::ORDER.iter().position(|p| *p == phase).unwrap_or(0);
    let next_idx = (phase_idx + 1).min(Phase::ORDER.len() - 1);
    let next_phase = Phase::ORDER[next_idx];

    if raw {
        // Per-issue serving checkout + env lease (Spec #2944, CU-D): surfaced so
        // the tester/audit can read the served root and the same-issue lease
        // without a separate lookup. The lease is the machine's serving record
        // (Names Block); it is written by dev-env `-Action Up`.
        let lease_json = match read_env_lease(issue) {
            Some(l) => serde_json::json!({
                "path": env_lease_display(issue),
                "present": true,
                "envId": l.env_id,
                "pid": l.pid,
                "servingCheckout": l.serving_checkout,
                "startedAt": l.started_at,
            }),
            None => serde_json::json!({ "path": env_lease_display(issue), "present": false }),
        };
        // Env-tagged evidence attribution (Spec #2944 CU-G, R-5.2): surfaced so a
        // caller can see whether the environment's evidence matches the intended
        // env id / serving checkout / served commit.
        let env_ev = check_env_evidence(issue);
        let env_ev_json = serde_json::json!({
            "present": env_ev.present,
            "valid": env_ev.valid,
            "reason": env_ev.reason,
            "path": env_ev.path,
        });
        let dispatch = dispatch_statuses(issue);
        let dispatch_json: Vec<serde_json::Value> = dispatch.iter().map(|s| serde_json::json!({
            "role": s.role,
            "target": s.target,
            "state": s.state.as_str(),
            "reason": s.reason,
            "tip": s.tip,
            "unmeasured": s.why,
            "recordedAt": s.recorded_at,
        })).collect();
        let mut block = serde_json::json!({
            "phase": phase.as_str(),
            "feature": format!("#{}", issue),
            "phase_owner": owner,
            "dispatched_agent": actor,
            "triggering_event": format!("dispatched to {} for phase {}", actor, phase.as_str()),
            "previous_phase": if prev == phase { "start" } else { prev.as_str() },
            "attempt": attempt,
            "on_retry": on_retry,
            "retry_reason": retry_reason,
            "goals": goals,
            "playbook": playbook_path(actor),
            "responsibilities": format!("The {} agent performs the work of the {} phase per its playbook", actor, phase.as_str()),
            "handoff": format!("Next phase: {} — what must exist: {}", next_phase.as_str(), goals),
            "validation": validation,
            "doc_references": "common-rules.md, pipeline.md, github.md, staffing.md, state-machine.md",
            "serving_checkout": serving_checkout_label(issue),
            "env_lease": lease_json,
            "env_evidence": env_ev_json,
            "dispatch": dispatch_json,
            "staging_deferred": last_staging_deferral(issue),
            "trunk_bypass_commits": bypass_count,
            "trunk_bypass_window_hours": TRUNK_BYPASS_WINDOW_HOURS,
            "trunk_bypass_detail": trunk_bypass_text(TRUNK_BYPASS_WINDOW_HOURS, &bypass),
        });
        if let Some(o) = &orch {
            block["orchestration"] = o.clone();
        }
        println!("{}", serde_json::to_string_pretty(&block)?);
    } else {
        println!("=== PIPELINE STATE ===");
        println!("{:<16} {}", "Phase:", phase.as_str());
        println!("{:<16} #{}", "Feature:", issue);
        println!("{:<16} {}", "Phase owner:", owner);
        println!("{:<16} {}", "Triggering event:", format!("dispatched to {} for phase {}", actor, phase.as_str()));
        println!("{:<16} {}", "Previous phase:", if prev == phase { "start" } else { prev.as_str() });
        println!("{:<16} {}", "Attempt:", if on_retry { format!("round {} (RETRY — completing missed ACs)", attempt) } else { "round 1".into() });
        if on_retry {
            println!("{:<16} {}", "Retry reason:", if retry_reason.is_empty() { "(recorded reason unavailable)".into() } else { retry_reason.clone() });
            if let Some(rc) = last_root_cause(issue) {
                println!("{:<16} {}", "Retry root cause:", rc);
            }
        }
        println!("{:<16} {}", "Goals:", goals);
        println!("{:<16} {}", "Playbook:", playbook_path(actor));
        println!("{:<16} {}", "Responsibilities:", format!("The {} agent performs the {} phase per its playbook", actor, phase.as_str()));
        println!("{:<16} {}", "Handoff:", format!("Next: {} — requires: {}", next_phase.as_str(), goals));
        println!("{:<16} {}", "Validation:", validation);
        println!("{:<16} {}", "Doc references:", "common-rules.md, pipeline.md, github.md, staffing.md, state-machine.md");
        // Per-issue serving checkout + same-issue env lease (Spec #2944, CU-D,
        // R-3.4/R-5.1): surfaced for every phase so the served root and the
        // lease are visible without a separate lookup.
        println!("{:<16} {}", "Serving checkout:", serving_checkout_label(issue));
        match read_env_lease(issue) {
            Some(l) => println!("{:<16} {}", "Env lease:", format!("{} (envId {}, pid {})", env_lease_display(issue), l.env_id, l.pid)),
            None => println!("{:<16} {}", "Env lease:", format!("none ({})", env_lease_display(issue))),
        }
        // Env-tagged evidence attribution (Spec #2944 CU-G, R-5.2).
        {
            let ev = check_env_evidence(issue);
            let state = if !ev.present { "none" } else if ev.valid { "OK" } else { "REJECTED" };
            println!("{:<16} {}", "Env evidence:", format!("{} ({})", state, ev.reason));
        }
        if phase == Phase::Testing {
            match serving_record(issue) {
                Some((b, c, _checkout)) => println!("{:<16} {}", "Served commit:", format!("{} @ {} (dev-env -Spec {})", b, &c[..c.len().min(8)], issue)),
                None => println!("{:<16} {}", "Served commit:", "NONE — checkout spec/<N> at the origin tip, then: dev-env.ps1 -Action Up -Spec <N>"),
            }
        }
        if let Some(o) = &orch {
            println!("{:<16} {}", "Impl plan:", o["impl_plan"].as_str().unwrap_or("none"));
            // Render an UNMEASURED value as its plain text, not `"unknown (…)"` with
            // JSON quotes — this is the human-facing line whose value must visibly
            // differ from a measured `0`.
            let ahead = match o["spec_branch_ahead"].as_u64() {
                Some(n) => n.to_string(),
                None => o["spec_branch_ahead"].as_str().unwrap_or("unknown").to_string(),
            };
            println!("{:<16} {}", "Spec branch ahead:", ahead);
            println!("{:<16} {}", "Evidence on plan:", o["evidence_on_plan"]);
            println!("{:<16} {}", "A2A file:", o["a2a_file"].as_str().unwrap_or("none"));
            println!("{:<16} {}", "Spec branch:", o["spec_branch"].as_str().unwrap_or("absent"));
            println!("{:<16} {}", "Open blocked:", o["open_blocked_issues"]);
        }
        // Dispatch markers (#3201): a dispatch used to leave NOTHING on disk, so
        // "working" and "never started" were the same reading. Every recorded
        // dispatch is rendered with its verdict against the CURRENT tip; a role with
        // no record prints an explicit `none recorded`, so the absence itself is a
        // signal rather than a silence.
        for (label, text) in dispatch_lines(issue, &dispatch_statuses(issue)) {
            println!("{:<16} {}", label, text);
        }
        // A DEFERRED landing set is not an EMPTY one (#3243): `maint-pr` refusing a
        // foreign-spec sweep leaves this round with nothing of its OWN to land, which
        // is a completely different fact from "no post-audit changes".
        if let Some(d) = last_staging_deferral(issue) {
            println!("{:<16} {}", "Staging deferred:", d);
        }
        // A REFUSED landing is its own fact too: the set was neither empty nor deferred
        // — this run offered paths the ownership boundary would not carry.
        if let Some(r) = last_staging_refusal(issue) {
            println!("{:<16} {}", "Staging refused:", r);
        }
        // Trunk-write bypass: a commit on the trunk that did not arrive through a
        // squash-merged PR. Reported for EVERY role, because every role is where a
        // shortcut gets taken. Rendered as its own text so an UNMEASURED value is
        // visibly different from a measured `none`.
        println!("{:<16} {}", "Trunk bypass:", trunk_bypass_text(TRUNK_BYPASS_WINDOW_HOURS, &bypass));
        println!("====================");
    }

    // Schema outcome enum is success|failure|blocked|unknown — map the entry
    // actionability result to that vocabulary (the human-readable Validation text above stays).
    let outcome = if ok { "success" } else { "blocked" };
    append_event_attrs(issue, "state_machine.call", actor, phase.as_str(), outcome, "", &[("validation", outcome)])?;
    Ok(())
}

fn playbook_path(actor: &str) -> String {
    let root = match project_root() {
        Ok(r) => r,
        Err(_) => return String::new(),
    };
    load_config()
        .ok()
        .and_then(|c| c.agents.get(actor))
        .map(|a| root.join(&a.playbook).to_string_lossy().to_string())
        .unwrap_or_default()
}

// ── Fold-in: po-intake validation ─────────────────────────────────────────────

const INTAKE_SECTIONS: &[&str] = &[
    "## Title",
    "## Problem / Why now",
    "## Intended users",
    "## Proposed behavior / Scope",
    "## Success metrics",
    "## Acceptance criteria",
    "## Out of scope",
    "## Priority",
];

fn intake_missing_sections(body: &str) -> Vec<&'static str> {
    // Strip a UTF-8 BOM so line-anchored matching isn't broken by a leading
    // zero-width marker on the first heading.
    let body = body.strip_prefix('\u{feff}').unwrap_or(body);
    INTAKE_SECTIONS
        .iter()
        .copied()
        .filter(|s| !has_section(body, s))
        .collect()
}

/// Canonical form used ONLY for `edit-issue` idempotence comparison and hashing:
/// BOM stripped, CRLF → LF, trailing whitespace per line trimmed, trailing blank
/// lines dropped. It never rewrites what is posted (the caller's file is sent
/// as-is) — it just makes "identical content" mean content, not line endings.
fn normalize_body(body: &str) -> String {
    let body = body.strip_prefix('\u{feff}').unwrap_or(body);
    body.replace("\r\n", "\n")
        .lines()
        .map(|l| l.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end()
        .to_string()
}

/// Stable, dependency-free body hash recorded on `issue.edited` (FNV-1a 64, hex).
/// It identifies WHICH body was written without storing the body in the record.
fn body_hash_hex(body: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in body.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{:016x}", hash)
}

/// Match a `## Heading` on its own line, allowing a continuation suffix where the
/// next char after the heading is one of: space, `/`, `&`, `[`, `(`. This covers
/// template variants like `## Out of scope / constraints`, `## Priority & value`,
/// and the PO template's `[REQUIRED ...]` annotations (e.g. `## Success metrics
/// [REQUIRED]`, `## Acceptance criteria  [REQUIRED — 3-5...]`). Avoids substring
/// false-positives like a body mention of a heading inside prose.
fn has_section(body: &str, heading: &str) -> bool {
    let heading_norm = normalize_section_key(heading);
    body.lines().any(|l| {
        let t = l.trim();
        if !t.starts_with('#') { return false; }
        let name = t.trim_start_matches('#').trim();
        !name.is_empty() && normalize_section_key(name).starts_with(&heading_norm)
    })
}

// ── Fold-in: pipeline-metrics ─────────────────────────────────────────────────

#[derive(Deserialize)]
struct ReadEvent {
    ts: String,
    event_name: String,
    actor: String,
    phase: String,
    outcome: String,
    #[serde(default)]
    message: String,
    entity: Option<EntityRef>,
    #[serde(default)]
    attributes: std::collections::HashMap<String, String>,
}

#[derive(Deserialize)]
struct EntityRef {
    #[serde(rename = "issueId")]
    issue_id: Option<String>,
}

fn read_issue_events(issue: u32) -> Vec<ReadEvent> {
    let path = event_log_path(issue).unwrap_or_default();
    let content = std::fs::read_to_string(&path).unwrap_or_default();
    parse_event_log(&content)
}

/// Parse a JSONL event log, normalizing torn appends. A torn line (two complete
/// JSON objects concatenated on one physical line with no newline between them)
/// is a writer race the appenders could previously produce (`writeln!` = two
/// syscalls; two concurrent invocations interleaved them — observed #2745). The
/// record is append-only and must never be rewritten, so readers split such a
/// line at read time instead: each fragment is its own event, in append order.
fn parse_event_log(content: &str) -> Vec<ReadEvent> {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    content.lines()
        .filter(|l| l.trim_start().starts_with('{'))
        .flat_map(|l| split_torn_json(l))
        .filter_map(|l| serde_json::from_str::<ReadEvent>(&l).ok())
        .collect()
}

/// Split a physical log line into its individual JSON-object fragments. A normal
/// line yields itself; a torn line like `{...}{...}` yields both objects.
/// Fragments are found by scanning for object boundaries at brace depth 0, so a
/// `}{` inside a string value is not a boundary. Returns the whole line when no
/// boundary is found (the line is either a single record or genuinely corrupt —
/// the caller's JSON parse decides).
fn split_torn_json(line: &str) -> Vec<String> {
    let mut fragments: Vec<String> = Vec::new();
    let bytes = line.as_bytes();
    let mut depth: i32 = 0;
    let mut in_string = false;
    let mut escaped = false;
    let mut start = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        let b = bytes[i];
        if in_string {
            if escaped { escaped = false; }
            else if b == b'\\' { escaped = true; }
            else if b == b'"' { in_string = false; }
        } else {
            match b {
                b'{' => depth += 1,
                b'}' => {
                    depth -= 1;
                    if depth == 0 && i + 1 < bytes.len() {
                        // End of one object with more content after it: emit it
                        // and start the next fragment right after the closing brace.
                        fragments.push(line[start..=i].to_string());
                        start = i + 1;
                    }
                }
                b'"' => in_string = true,
                _ => {}
            }
        }
        i += 1;
    }
    if fragments.is_empty() {
        vec![line.to_string()]
    } else {
        // Trailing content after the last boundary (should be empty for a clean
        // torn append, but keep any remainder so the JSON parse can flag it).
        if start < line.len() {
            fragments.push(line[start..].to_string());
        }
        fragments
    }
}

/// Consecutive `state_machine.call` (context-read) events by one actor for an
/// issue, since its last non-read state-machine activity. Any intervening event
/// by that actor (a write, transition, block, etc.) resets the streak — so an
/// agent that actually acts is never throttled; only a pure read-loop is caught.
fn context_read_streak(issue: u32, actor: &str) -> usize {
    let mut streak = 0usize;
    for e in read_issue_events(issue) {
        if e.actor != actor {
            continue;
        }
        if e.event_name == "state_machine.call" {
            streak += 1;
        } else {
            streak = 0;
        }
    }
    streak
}

/// Retry state derived from the append-only event log — never from agent self-report.
///
/// An issue is on a retry round when the audit gate has recorded one or more failed
/// verdicts (an `audit.verdict` event with outcome `failed`). `round` is 1 for the
/// first pass and increments by one per failed verdict (so a restart after one failed
/// audit is round 2). `last_failure` is the reason recorded with the most recent
/// failed verdict — the missed-AC context the restarted agents must complete.
/// ONE round authority (audit fix B1): derive the ending round (the round whose
/// verdict is being posted) and the entering round (the round being started) from a
/// SINGLE event-log read. Fix Plan + Development Summary read `entering`; Tests Runs
/// reads `ending`. This replaces the four independent formulas that diverged
/// (G-427; #3120's Fix Plans skipped round 5).
///
/// WHAT A ROUND IS (the semantic this function must implement): a round is a TESTING
/// cycle, so the ONLY events that create one are a `testing` entry and a REWORK
/// re-entry into implementation (`from` = `testing` or `post-audit`). A backward
/// RESCOPE (`implementation → planning → implementation`, the "loop back to Phase 2"
/// scope-redesign leg) is a RE-PLAN of the round that is already open — it creates no
/// round and must not move any stamp.
///
/// What follows, stated exactly because this is where it went wrong (#3244):
/// - The round basis is the `(testing, rework)` PAIR ONLY. `impl_entries` is NOT a
///   term: it counts every implementation entry, so every rescope inflated it by one,
///   monotonically, for as long as the spec lived. On #3244 one rescope + one rework
///   made `impl_entries` reach 3, so the Fix Plan stamped "round 3" and the
///   Development Summary — flushed later again — stamped "round 4", on an issue whose
///   round was 2. `testing_entries` and `rework_re_entries` are rescope-blind by
///   construction (`planning` is not a rework source), which is why `ending` was
///   correct all along and only `entering` drifted.
/// - `entering = max(testing, rework) + 1`, NOT `rework + 1`: this flush runs BEFORE
///   the leg's own `phase.started` is appended (see the ordering note in the
///   `transition` arm — it must, or a first entry looks like a rework). At that
///   moment the leg in flight is not yet counted, so on a first rework
///   (`testing_entries == 1`, `rework_re_entries == 0`) the entered round is 2, which
///   `rework + 1` alone would report as 1. The `max(...)` is what keeps BOTH positions
///   right: the flush-time position (leg not yet in the log) and a later flush
///   (leg now in the log — e.g. a Development Summary flushed after the rework entry),
///   where `testing` and `rework` have caught up.
///
/// WHAT "AGREE" MEANS: the artifacts top DIFFERENT rounds BY DESIGN — `ending` is the
/// round whose verdict is being posted, `entering` is the round being started, so on a
/// rework leg they are consecutive (round 1's verdict lands as round 2 opens). The
/// guarantee is NOT that the numbers are equal, it is that they can never disagree
/// about the SAME round: both entering artifacts (Fix Plan + Development Summary) read
/// the identical number, `ending` tops the round the verdict belongs to, and neither
/// can be inflated by a re-plan of a round that already exists — `entering` is bounded
/// by `max(testing, rework) + 1`, so it names at most the round the in-flight leg is
/// entering (the one event not yet appended). #3244 produced three numbers for one
/// round precisely because `entering` was derived from `impl_entries`, a base that
/// counts re-plans of the same round and so grew without bound.
fn round_authority(issue: u32) -> (u32, u32) {
    let events = read_issue_events(issue);
    let testing_entries = events.iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "testing")
        .count() as u32;
    let rework_re_entries = events.iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "implementation"
            && matches!(e.attributes.get("from").map(|s| s.as_str()), Some("testing") | Some("post-audit")))
        .count() as u32;
    // `ending` keeps its `rework + 1` term: a `post-audit → implementation` restart
    // opens a round by rework without a new testing entry, so the ending round can be
    // one ahead of the testing count. Both terms are rescope-blind, so `ending` was
    // correct for all three positions already — only `entering` had to change.
    let ending = testing_entries.max(rework_re_entries + 1).max(1);
    let entering = testing_entries.max(rework_re_entries) + 1;
    (ending, entering)
}

fn retry_state(issue: u32) -> (u32, String) {
    // F2: ONE event-log read. `retry_state` used to re-read the whole file three
    // times per call, and the context/health paths call it repeatedly.
    let events = read_issue_events(issue);
    let testing_entries = events.iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "testing")
        .count();
    let rework_re_entries = events.iter()
        .filter(|e| {
            e.event_name == "phase.started"
                && e.phase == "implementation"
                && matches!(
                    e.attributes.get("from").map(|s| s.as_str()),
                    Some("testing") | Some("post-audit")
                )
        })
        .count();
    let round = testing_entries.max(rework_re_entries + 1).max(1) as u32;
    // Most recent failed verdict = the one with the latest timestamp.
    let last_failure = events.iter()
        .filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed")
        .max_by_key(|e| e.ts.clone())
        .map(|e| e.message.clone())
        .unwrap_or_default();
    (round, last_failure)
}

/// Root cause of the most recent failed audit verdict (`--root-cause` on
/// audit-record restart; SI-decision data). None for legacy restarts.
fn last_root_cause(issue: u32) -> Option<String> {
    read_issue_events(issue)
        .into_iter()
        .filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed")
        .filter_map(|e| e.attributes.get("rootCause").cloned())
        .next_back()
}

/// Spec size, parsed deterministically from the posted plan (no agent input): the
/// `## Staffing Plan` section of the `## Triage Plan` comment carries
/// `- **Effort:** N story points (...)`. Recorded as an `audit.verdict` attribute
/// so rounds/rework can be NORMALIZED BY SIZE in trend analysis (the #2756-audit
/// confounder: big specs burn more rounds regardless of pipeline quality).
/// The Staffing Plan section is authoritative — the Architect section carries a
/// per-task estimate in the same shape (#3193 recorded 6 for a 15-point plan);
/// see `regex_lite_find`'s precedence note.
/// Best-effort: None when no plan/effort line exists.
fn parse_story_points(issue: u32) -> Option<u32> {
    let json = run_gh(&["issue", "view", &issue.to_string(), "--comments", "--json", "comments"]).ok()?;
    let v: serde_json::Value = serde_json::from_str(&json).ok()?;
    let arr = v.get("comments").and_then(|c| c.as_array())?;
    for c in arr {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        if !body.trim_start().starts_with("## Triage Plan") { continue; }
        if let Some(m) = regex_lite_find(body) {
            return m.parse::<u32>().ok();
        }
    }
    None
}

/// Per-round root-cause class, parsed from the Architect-authored fix plan's
/// required declaration line: `Root cause class: defect|technique|environment|scope`
/// (case-insensitive). An optional markdown heading prefix (`##`) is accepted —
/// authors naturally write the declaration as a heading (observed #2768 round 1,
/// where a `## Root cause class: defect` line was rejected and needed a manual
/// rewrite). None = missing/invalid.
fn parse_root_cause_class(body: &str) -> Option<&'static str> {
    const CLASSES: [&str; 4] = ["defect", "technique", "environment", "scope"];
    for line in body.lines() {
        let t = line.trim().trim_start_matches('#').trim().to_lowercase();
        if let Some(rest) = t.strip_prefix("root cause class:") {
            let v = rest.trim().trim_matches('*').trim().trim_matches('`').trim();
            // Tolerate trailing prose after the class token (observed #2773 round 2:
            // an author appended a rationale on the same line, which broke the strict
            // full-value match and refused the plan). Compare the FIRST
            // whitespace-delimited token so `Root cause class: defect — <reason>` and
            // the bare `Root cause class: defect` both classify, while non-class
            // tokens are still refused.
            let token = v
                .split_whitespace()
                .next()
                .unwrap_or("")
                .trim_matches('*')
                .trim_matches('`')
                .trim();
            return CLASSES.iter().find(|c| **c == token).copied();
        }
    }
    None
}

/// The plan's `## Staffing Plan` section body: everything under that heading until
/// the next LEVEL-2 heading (`## ` — an `###` sub-heading stays inside it). `None`
/// when the plan carries no such heading (the section is optional in prose but
/// required by the planning exit guard, so a plan normally has one). The heading
/// match is prefix-tolerant (`## Staffing Plan (3 developers)` counts) and
/// case-insensitive.
///
/// This is the documented home of the spec's TOTAL effort, and the scope both
/// effort parsers prefer — see `regex_lite_find`'s precedence note.
fn staffing_plan_section(text: &str) -> Option<String> {
    let mut out = String::new();
    let mut capture = false;
    let mut found = false;
    for line in text.lines() {
        let t = line.trim_start();
        if t.starts_with("## ") {
            if !found && t[3..].trim().to_lowercase().starts_with("staffing plan") {
                found = true;
                capture = true;
                continue;
            }
            if capture {
                break;
            }
        } else if capture {
            out.push_str(line);
            out.push('\n');
        }
    }
    if found { Some(out) } else { None }
}

/// The CANONICAL `- **Effort:** N story points` line inside `scope`: the marker
/// must be immediately followed by the digit run and then `story point(s)`.
fn canonical_effort_line(scope: &str) -> Option<String> {
    const CANONICAL: &str = "**effort:**";
    for line in scope.lines() {
        let lower = line.to_lowercase();
        let pos = match lower.find(CANONICAL) {
            Some(p) => p,
            None => continue,
        };
        let rest = line[pos + CANONICAL.len()..].trim_start();
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        let after = rest[digits.len()..].trim_start().to_lowercase();
        if !digits.is_empty() && after.starts_with("story point") {
            return Some(digits);
        }
    }
    None
}

/// The original loose capture inside `scope`: the first `**Effort:**` marker's
/// digit run, whether or not the canonical `N story points` tail follows.
fn first_effort_line(scope: &str) -> Option<String> {
    let marker = "**Effort:**";
    let idx = scope.find(marker)?;
    let rest = &scope[idx + marker.len()..];
    let digits: String = rest.chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { Some(digits) }
}

/// Tiny capture helper for the posted plan's Effort line (avoids pulling a regex
/// crate dependency into rust-script for one call site).
///
/// PRECEDENCE (documented, not accidental): the `## Staffing Plan` section is the
/// ONLY place the spec's TOTAL lives — the Architect's decomposition carries a
/// per-TASK estimate in the very same `- **Effort:** N story points` shape (#3193:
/// a 15-point plan's Architect section also read `- **Effort:** 6 story points`, so
/// a first-match scan recorded 6 and every multi-task plan silently recorded a task
/// estimate instead of the spec total). Therefore: when the plan HAS a Staffing
/// Plan section, ONLY that section is scanned; the whole-plan scan is the fallback
/// for a plan with no such section — the previous first-match behaviour.
///
/// WITHIN a scope the CANONICAL form wins over a loose marker: the Architect also
/// writes `**Effort:** ST-1 3 + ST-2 5 + ST-3 3 = **11 story points**`, and the old
/// first-marker behaviour captured `1` from `ST-1` (observed #2870: an 11-point spec
/// was recorded as 1). A miss returns None — the caller only skips the trend
/// attribute.
fn regex_lite_find(haystack: &str) -> Option<String> {
    let staffing = staffing_plan_section(haystack);
    let scope = staffing.as_deref().unwrap_or(haystack);
    canonical_effort_line(scope).or_else(|| first_effort_line(scope))
}

/// Allocate the next free `### G-NNN` guardrail id by scanning the existing
/// records under `## Known Failure Modes` in
/// `docs/agentic-pipeline/playbooks/references.md`. The `record-improvement`
/// action calls this so the allocated id can be stamped on the
/// `pipeline.improvement` event (`guardrailId`) and printed for the Curator.
/// The machine does NOT author the `### G-` record — the guardrail records are
/// Curator-authored (principle 6); the Curator writes the record in the same
/// pass with the allocated id. Best-effort: returns Ok(None) when the ledger
/// cannot be read (the GitHub comment + metric event remain the durable record).
/// Never touches `AGENTS.md`/`opencode.json` (human-owned).
fn allocate_guardrail_id(issue: u32) -> anyhow::Result<Option<u32>> {
    let path = project_root()?.join("docs").join("agentic-pipeline").join("playbooks").join("references.md");
    let content = match std::fs::read_to_string(&path) {
        Ok(c) => c,
        Err(e) => { println!("WARNING: could not read references.md to allocate a guardrail id ({})", e); return Ok(None); }
    };
    // Find the next free G-NNN id (scan existing `### G-` headings).
    let next_id: u32 = content.lines()
        .filter_map(|l| l.trim().strip_prefix("### G-"))
        .filter_map(|rest| rest.split(':').next())
        .filter_map(|n| n.trim().parse::<u32>().ok())
        .max()
        .map(|m| m + 1)
        .unwrap_or(1);
    println!("GUARDRAIL ID ALLOCATED: G-{:03} on #{} — Curator: author the `### G-{:03}` record in references.md with this id", next_id, issue, next_id);
    Ok(Some(next_id))
}

/// A rework loop is a transition whose message indicates the source phase was
/// `testing` (i.e. `testing -> implementation`). The normal `triage ->
/// implementation` entry must NOT be counted as rework.
fn is_rework(e: &ReadEvent) -> bool {
    e.event_name == "transition" && e.message.contains("testing -> implementation")
}

fn metrics_per_issue(issue: u32, json: bool) -> anyhow::Result<()> {
    let events = read_issue_events(issue);
    if events.is_empty() {
        println!("No metric events recorded for issue #{} yet.", issue);
        return Ok(());
    }
    let mut phase_starts: BTreeMap<String, i64> = BTreeMap::new();
    let mut phase_completes: BTreeMap<String, i64> = BTreeMap::new();
    let mut calls = 0usize;
    let mut rework = 0usize;
    let mut blocked = 0usize;
    let mut failures = 0usize;
    let mut transitions: Vec<String> = Vec::new();
    for e in &events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        match e.event_name.as_str() {
            "state_machine.call" => calls += 1,
            "phase.started" => { phase_starts.entry(e.phase.clone()).or_insert(ts); }
            "phase.completed" => { phase_completes.insert(e.phase.clone(), ts); }
            "transition" => {
                transitions.push(e.message.clone());
                if is_rework(e) { rework += 1; }
            }
            "block" => blocked += 1,
            _ => {}
        }
        if e.outcome == "blocked" { blocked += 1; }
        if e.outcome == "failure" { failures += 1; }
    }
    let mut durations: BTreeMap<String, f64> = BTreeMap::new();
    for (p, s) in &phase_starts {
        if let Some(en) = phase_completes.get(p) {
            durations.insert(p.clone(), (en - s) as f64 / 60.0);
        }
    }
    // G4 retrospective fields: per-spec rework-cause mix + ad-hoc script load.
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut adhoc = 0usize;
    for e in &events {
        if e.event_name == "rework.rootcause" {
            if let Some(rc) = e.attributes.get("rootCause") {
                *rework_causes.entry(rc.clone()).or_insert(0) += 1;
            }
        }
        if e.event_name == "ad-hoc-scripts" {
            if let Some(c) = e.attributes.get("count").and_then(|c| c.parse::<usize>().ok()) {
                adhoc = adhoc.max(c);
            }
        }
    }
    let (current_round, _) = retry_state(issue);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issue": issue, "events": events.len(), "agent_calls": calls,
            "phase_durations_min": durations, "rework_loops": rework,
            "blocked_count": blocked, "failures": failures, "round": current_round,
            "rework_root_causes": rework_causes, "ad_hoc_scripts": adhoc,
            "transitions": transitions,
        }))?);
        return Ok(());
    }
    println!("=== Issue #{} Metrics ===", issue);
    println!("Agent calls: {}", calls);
    println!("Round: {}", current_round);
    println!("Phase durations (minutes):");
    for (k, v) in &durations { println!("  {} : {}", k, v); }
    println!("Rework loops (testing->implementation): {}", rework);
    println!("Rework root causes: {}", if rework_causes.is_empty() {
        "none".to_string()
    } else {
        rework_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect::<Vec<_>>().join(", ")
    });
    println!("Ad-hoc scripts: {}", adhoc);
    println!("Blocked count: {}", blocked);
    println!("Failures: {}", failures);
    if !transitions.is_empty() {
        println!("Transitions:");
        for t in &transitions { println!("  {}", t); }
    }
    Ok(())
}

/// Fixture/harness issue ids that must never enter aggregate metrics. #633 is the
/// offline harness fixture (a real create-issue chain), #0 the self-improver hardening
/// log — neither is a spec (G1).
fn is_fixture_issue(id: &str) -> bool {
    matches!(id, "0" | "633")
}
fn metrics_aggregate(json: bool) -> anyhow::Result<()> {
    let dir = issue_logs_dir()?;
    if !dir.exists() { println!("No metrics recorded yet."); return Ok(()); }
    let mut all: Vec<ReadEvent> = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    if all.is_empty() { println!("No metrics recorded yet."); return Ok(()); }
    let issues = all.iter().filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .collect::<std::collections::BTreeSet<_>>().len();
    // G1: headline counts and the agent/phase mix are computed over REAL specs only
    // (issues the machine created via `create-issue`). Harness/fixture logs (#0,
    // #633, temp fixtures) have no create-issue event and otherwise dominate
    // phase=unknown and the actor counts. Fall back to all events when the store
    // carries no create-issue record yet (fresh/test store).
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    let specs: Vec<&ReadEvent> = if spec_issues.is_empty() {
        all.iter().collect()
    } else {
        all.iter().filter(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref())
                .map(|id| spec_issues.contains(id)).unwrap_or(false)
        }).collect()
    };
    let blocked = specs.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    let rework = specs.iter().filter(|e| is_rework(e)).count();
    let failures = specs.iter().filter(|e| e.outcome == "failure").count();
    let mut by_agent: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_phase: BTreeMap<String, usize> = BTreeMap::new();
    for e in &specs {
        *by_agent.entry(e.actor.clone()).or_insert(0) += 1;
        *by_phase.entry(e.phase.clone()).or_insert(0) += 1;
    }
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issues": issues, "events": all.len(), "blocked": blocked,
            "rework": rework, "failures": failures, "by_agent": by_agent, "by_phase": by_phase,
        }))?);
        return Ok(());
    }
    println!("=== Pipeline Metrics ===");
    println!("Issues tracked: {}", issues);
    println!("Total events: {}", all.len());
    println!("Blocked events: {}", blocked);
    println!("Rework transitions: {}", rework);
    println!("Failure events: {}", failures);
    println!("Calls by agent:");
    for (k, v) in &by_agent { println!("  {} : {}", k, v); }
    println!("Calls by phase:");
    for (k, v) in &by_phase { println!("  {} : {}", k, v); }
    Ok(())
}

// ── Fold-in: pipeline-audit (evidence bundle) ─────────────────────────────────

fn audit_evidence(issue: u32, json: bool) -> anyhow::Result<()> {
    let events = read_issue_events(issue);
    let mut phase_counts: BTreeMap<String, usize> = BTreeMap::new();
    for e in &events {
        *phase_counts.entry(e.phase.clone()).or_insert(0) += 1;
    }
    let rework = events.iter().filter(|e| is_rework(e)).count();
    let blocked = events.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    let (current_round, _) = retry_state(issue);
    let evidence_count = events.iter()
        .filter(|e| (e.event_name == "comment" && (e.message.contains("Evidence") || e.message.contains("Tests Runs"))) || e.event_name == "upload-evidence")
        .count();
    let plan = find_impl_plan(issue);
    // Guardrail (Spec #1499 false-PASS): `has_record` must mean "a real ## Tests Runs
    // comment exists" (not the SI's own verdict comment containing the words
    // Evidence/Verdict), and the verification signals come from the shared helper.
    let (evidence_on_plan, verdict_pass, plan_policy, live_evidence, verification_ok, _reason) = verification_status(issue);
    let has_record = evidence_on_plan;
    // Spec #2944 CU-G (R-5.2): validate env-tagged evidence against the intended
    // environment. A present-but-mismatched record is REJECTED (never deleted).
    let env_check = check_env_evidence(issue);
    let env_ok = !env_check.present || env_check.valid;
    let audit_ok = verification_ok && env_ok;
    // Linked-artifact status: the leader's verdict must see what it actually
    // steered — the merged spec PR. (Sub-issues were removed; the spec branch +
    // the plan's Evidence are the work record.)
    let spec_merged = run_gh(&["pr", "list", "--head", &format!("spec/{}", issue), "--state", "merged", "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| !a.is_empty()))
        .unwrap_or(false);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issue": issue, "events": events.len(), "phase_counts": phase_counts,
            "rework_loops": rework, "blocked_count": blocked,
            "round": current_round,
            "tester_evidence_events": evidence_count,
            "evidence_on_plan": evidence_on_plan,
            "verdict_is_pass": verdict_pass,
            "has_gh_record": has_record,
            "verification_policy": plan_policy,
            "live_telemetry_evidence": live_evidence,
            "verification_ok": verification_ok,
            "env_evidence_present": env_check.present,
            "env_evidence_valid": env_check.valid,
            "env_evidence_reason": env_check.reason,
            "env_evidence_path": env_check.path,
            "audit_ok": audit_ok,
            "spec_pr_merged": spec_merged,
        }))?);
        return Ok(());
    }
    println!("=== Audit Evidence — Issue #{} ===", issue);
    println!("Events recorded: {}", events.len());
    println!("Phase distribution:");
    for (k, v) in &phase_counts { println!("  {} : {}", k, v); }
    println!("Rework loops (testing->implementation): {}", rework);
    println!("Round: {}", current_round);
    println!("Blocked count: {}", blocked);
    println!("Tester Evidence comments: {}", evidence_count);
    println!("Evidence on plan #{}: {}", plan.map(|p| p.to_string()).unwrap_or_else(|| "none".into()), evidence_on_plan);
    println!("Verdict is PASS: {}", verdict_pass);
    println!("GitHub record has Evidence comment: {}", has_record);
    println!("Verification policy (plan): {}", plan_policy);
    println!("Live telemetry evidence (telemetry_spans refs): {}", live_evidence);
    println!("Verification OK (evidence PASS + policy-live has telemetry): {}", verification_ok);
    // Spec #2944 CU-G (R-5.2): env-tagged evidence attribution. A present record
    // that disagrees with the intended environment is REJECTED here (the audit
    // never deletes it); an absent record is not a rejection.
    if !env_check.present {
        println!("Env evidence: none evaluated ({})", env_check.reason);
    } else if env_check.valid {
        println!("Env evidence: OK — {} ({})", env_check.reason, env_check.path);
    } else {
        println!("ENV EVIDENCE REJECTED: {} ({})", env_check.reason, env_check.path);
    }
    println!("Audit OK (verification + env evidence attribution): {}", audit_ok);
    println!("Spec PR merged: {}", spec_merged);
    println!();
    println!("Record verdict: pipeline-state.rs --action audit-record --issue {} --verdict success|restart [--phase <p> --reason <why>] [--body-file <audit-verdict.md>]", issue);
    Ok(())
}

// ── Anti-tamper: verify the record is append-only ─────────────────────────────

/// The record-integrity verdict — THREE states, never a bool (#3243 harness defect (c)).
///
/// `Vec<String>` could only say "clean" or "tampered". The third state — **the scan
/// could not complete** — collapsed into "clean", because an unreadable directory or
/// file yielded no problems and an empty vector IS the clean verdict. That is the
/// same defect class the `Measured<T>` carrier exists for: a deciding gate must not
/// read an unmeasured world as a good one.
///
/// This is not hypothetical for THIS gate. The scan walks the whole record tree; a
/// file locked by a concurrent writer made `read_dir`/`read_to_string` fail, and the
/// old `?` turned that into a hard error for a human running `verify` but an EMPTY
/// problem list anywhere the error was swallowed. And the harness used to write
/// fixtures into this very tree, so "tampered" and "fixture noise" were
/// indistinguishable while "unmeasurable" read as clean.
#[derive(Debug)]
enum IntegrityState {
    /// The scan completed and found nothing.
    Clean,
    /// The scan completed and found these problems.
    Tampered(Vec<String>),
    /// The scan could NOT complete — names the failed step. Never `Clean`.
    Unverified(String),
}

/// The record-integrity verdict as a three-state value, for DECIDING callers.
///
/// A failure to enumerate or read the record is `Unverified`, not `Clean` and not
/// `Tampered`: the operator must be told "the scan did not run" rather than either
/// a clean bill or an accusation. `check_log_integrity` keeps its `Result` shape for
/// the reporting readers (health/improvement display a verdict and never gate on it).
fn log_integrity_state() -> IntegrityState {
    match check_log_integrity() {
        Ok(problems) if problems.is_empty() => IntegrityState::Clean,
        Ok(problems) => IntegrityState::Tampered(problems),
        Err(e) => IntegrityState::Unverified(format!("the record scan could not complete: {}", e)),
    }
}

/// Scan the append-only event log and return any integrity problems found.
/// Flags: unparseable lines, out-of-order timestamps, duplicate event IDs
/// (rewrite/replay), and non-JSON lines.
fn check_log_integrity() -> anyhow::Result<Vec<String>> {
    let issues_dir = issue_logs_dir()?;
    let st_dir = state_dir()?;
    let mut problems: Vec<String> = Vec::new();

    let mut check_file = |path: &std::path::Path, label: &str| -> anyhow::Result<()> {
        if !path.exists() { return Ok(()); }
        let content = std::fs::read_to_string(path)?;
        let content = content.strip_prefix('\u{feff}').unwrap_or(&content);
        let mut last_ts: Option<i64> = None;
        let mut seen_ids: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        for (idx, line) in content.lines().enumerate() {
            let lineno = idx + 1;
            if line.trim().is_empty() { continue; }
            if !line.trim_start().starts_with('{') {
                problems.push(format!("{}:{}: non-JSON line", label, lineno));
                continue;
            }
            // Normalize a torn append (two complete JSON objects on one physical
            // line — a writer race, observed #2745) into its fragments before
            // validating, so a benign torn append is not misreported as tampering
            // while genuine rewrites (out-of-order ts, duplicate ids, unparseable
            // fragments) are still flagged.
            let fragments = split_torn_json(line);
            for frag in &fragments {
                // Parse as generic JSON first (error-log schema differs from event schema),
                // then re-parse as ReadEvent when the shape matches.
                let v: serde_json::Value = match serde_json::from_str(frag) {
                    Ok(v) => v,
                    Err(_) => { problems.push(format!("{}:{}: malformed JSON", label, lineno)); continue; }
                };
                let ts_str = v.get("ts").or_else(|| v.get("timestamp"))
                    .and_then(|t| t.as_str()).unwrap_or_default();
                let ts = chrono::DateTime::parse_from_rfc3339(ts_str)
                    .map(|t| t.timestamp()).unwrap_or_else(|_| {
                        problems.push(format!("{}:{}: unparseable timestamp '{}'", label, lineno, ts_str));
                        i64::MIN
                    });
                if let Some(prev) = last_ts {
                    if ts < prev {
                        problems.push(format!("{}:{}: out-of-order timestamp", label, lineno));
                    }
                }
                if ts != i64::MIN { last_ts = Some(ts.max(last_ts.unwrap_or(ts))); }
                let event_id = v.get("eventId").or_else(|| v.get("event_id"))
                    .and_then(|e| e.as_str()).unwrap_or_default();
                if !event_id.is_empty() && !seen_ids.insert(event_id.to_string()) {
                    problems.push(format!("{}:{}: duplicate eventId '{}' — record was rewritten or replayed", label, lineno, event_id));
                }
            }
        }
        Ok(())
    };

    if issues_dir.exists() {
        for entry in std::fs::read_dir(&issues_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
                check_file(&path, &format!("issues/{}", path.file_name().unwrap_or_default().to_string_lossy()))?;
            }
        }
    }
    check_file(&st_dir.join("script-errors.jsonl"), "script-errors.jsonl")?;
    // The MACHINE landing ledger. It is NOT under `issues/`, so iterating that dir does
    // not reach it — this line is what makes `verify` cover it. Without it a new
    // append-only log would be invisible to the anti-tamper gate, which is a hole in the
    // same class as the one this file exists to avoid.
    check_file(&st_dir.join("machine-landings.jsonl"), "machine-landings.jsonl")?;
    Ok(problems)
}

/// Anti-tamper gate (principle 6 gate 3): report and fail on any tampering.
fn verify_integrity(json: bool) -> anyhow::Result<()> {
    let state = log_integrity_state();
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "integrity": match &state {
                IntegrityState::Clean => "OK",
                IntegrityState::Tampered(_) => "TAMPER DETECTED",
                IntegrityState::Unverified(_) => "COULD NOT VERIFY",
            },
            "problems": match &state {
                IntegrityState::Tampered(p) => p.clone(),
                IntegrityState::Unverified(why) => vec![why.clone()],
                IntegrityState::Clean => Vec::new(),
            },
        }))?);
    } else {
        println!("=== Record Integrity ===");
        match &state {
            IntegrityState::Clean => println!("INTEGRITY: OK — record is append-only and unmodified"),
            IntegrityState::Tampered(problems) => {
                println!("INTEGRITY: TAMPER DETECTED");
                for p in problems { println!("  {}", p); }
            }
            IntegrityState::Unverified(why) => {
                println!("INTEGRITY: COULD NOT VERIFY — {}", why);
            }
        }
    }
    if !matches!(state, IntegrityState::Clean) { std::process::exit(3); }
    Ok(())
}

// ── Fold-in: pipeline-health ──────────────────────────────────────────────────

fn health_report(json: bool) -> anyhow::Result<()> {
    let dir = issue_logs_dir()?;
    if !dir.exists() { println!("No metrics recorded yet."); return Ok(()); }
    let integrity = check_log_integrity()?;
    let mut all: Vec<ReadEvent> = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    if all.is_empty() { println!("No metrics recorded yet."); return Ok(()); }
    let issues: std::collections::BTreeSet<String> = all.iter()
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    // Spec-only hygiene filter: a "spec" is an issue the machine created via
    // `create-issue` (the productive work). Orchestrator/harness logs (#0, #633,
    // temp fixtures) have no create-issue event and pollute every headline
    // (a single such log was 80.8% of `blocked` and 68% of `failures`). Headline
    // quality numbers are computed over specs only; the `issues` count keeps all.
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    // G1: every headline and the agent/phase mix run over REAL spec events only
    // (fixtures like #633 have no create-issue event). Fall back to all when empty.
    let spec_events: Vec<&ReadEvent> = if spec_issues.is_empty() {
        all.iter().collect()
    } else {
        all.iter().filter(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref())
                .map(|id| spec_issues.contains(id)).unwrap_or(false)
        }).collect()
    };
    let spec_rework = spec_events.iter().filter(|e| is_rework(e)).count();
    let block_actions = spec_events.iter().filter(|e| e.event_name == "block").count();
    let guard_refusals = spec_events.iter().filter(|e| e.outcome == "blocked" && e.event_name != "block").count();
    let blocked = spec_events.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    let rework = spec_events.iter().filter(|e| is_rework(e)).count();
    let audit_pass = spec_events.iter().filter(|e| e.event_name == "audit.verdict" && e.outcome == "passed").count();
    let audit_fail = spec_events.iter().filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed").count();
    let mut by_agent: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_phase: BTreeMap<String, usize> = BTreeMap::new();
    for e in &spec_events {
        *by_agent.entry(e.actor.clone()).or_insert(0) += 1;
        *by_phase.entry(e.phase.clone()).or_insert(0) += 1;
    }
    // SLA escalation: issues blocked past the default 4h SLA with no later unblock.
    const BLOCK_SLA_MINS: i64 = 240;
    let now = chrono::Utc::now().timestamp();
    let mut last_block: BTreeMap<String, i64> = BTreeMap::new();
    let mut last_unblock: BTreeMap<String, i64> = BTreeMap::new();
    for e in &spec_events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        let id = e.entity.as_ref().and_then(|x| x.issue_id.clone()).unwrap_or_default();
        match e.event_name.as_str() {
            "block" => { last_block.insert(id, ts); }
            "unblock" => { last_unblock.insert(id, ts); }
            _ => {}
        }
    }
    let mut overdue: Vec<(String, i64)> = Vec::new();
    // G3: a spec with a terminal event (close-issue or a passing audit) is not an
    // ACTIVE blocker, even when its last `block` was never followed by `unblock`.
    // Without this filter, long-closed specs dominate the "SLA-overdue" list.
    let terminal_ids: std::collections::BTreeSet<String> = spec_events.iter()
        .filter(|e| e.event_name == "close-issue"
            || (e.event_name == "audit.verdict" && e.outcome == "passed"))
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .collect();
    for (id, ts) in &last_block {
        if terminal_ids.contains(id) { continue; }
        if let Some(un) = last_unblock.get(id) {
            if un > ts { continue; }
        }
        let mins = (now - ts) / 60;
        if mins > BLOCK_SLA_MINS {
            overdue.push((id.clone(), mins));
        }
    }
    overdue.sort_by(|a, b| b.1.cmp(&a.1));
    // Little's Law consistency check: derive the average cycle time (implementation
    // start → done) from the event log so the check actually fires when telemetry
    // is broken (instead of a hardcoded pass).
    let first = all.iter().filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp())).min().unwrap_or(0);
    let last = all.iter().filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp())).max().unwrap_or(0);
    let span_hrs = ((last - first) as f64 / 3600.0).max(1.0);
    let throughput = spec_issues.len() as f64 / span_hrs;
    let mut cycle_hrs: Vec<f64> = Vec::new();
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let impl_start = evs.iter()
            .filter(|e| e.event_name == "phase.started" && e.phase == "implementation")
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        let done = evs.iter()
            .filter(|e| (e.event_name == "phase.started" && e.phase == "done") || (e.event_name == "phase.completed" && e.phase == "audit"))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        if let (Some(s), Some(d)) = (impl_start, done) {
            if d > s { cycle_hrs.push((d - s) as f64 / 3600.0); }
        }
    }
    let avg_cycle_hrs = if cycle_hrs.is_empty() { None } else { Some(cycle_hrs.iter().sum::<f64>() / cycle_hrs.len() as f64) };
    // Open WIP = specs that started implementation but have no terminal event
    // (audit pass or close). Little's Law: WIP ≈ throughput × avg cycle. The old
    // check compared against ALL issues and so could never fail (`w ≤ issues`).
    let open_wip = spec_issues.iter().filter(|id| {
        let starts = all.iter().any(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i.as_str() == id.as_str()).unwrap_or(false)
                && e.event_name == "phase.started" && e.phase == "implementation"
        });
        let terminal = all.iter().any(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i.as_str() == id.as_str()).unwrap_or(false)
                && ((e.event_name == "audit.verdict" && e.outcome == "passed") || e.event_name == "close-issue")
        });
        starts && !terminal
    }).count();
    let (wip_from_law, little_ok, cycle_note) = match avg_cycle_hrs {        Some(avg) => {
            let w = throughput * avg;
            let denom = open_wip.max(1) as f64;
            let ok = (w - open_wip as f64).abs() / denom < 1.0;
            (w, ok, format!("{:.1}h avg cycle ({} completed, open WIP {})", avg, cycle_hrs.len(), open_wip))
        }
        None => (0.0, true, "insufficient completed data — no false alarm".into()),
    };
    // First-pass rate + root-cause mix + guard-fire counts (SI-decision data).
    // Intention-to-treat: the denominator is ALL created specs (not only passing
    // ones), so abandoning a hard spec cannot flatter the rate. Guard-fire and
    // root-cause counts now span every spec, not just passed ones.
    let mut passed_issues = 0usize;
    let mut canceled_issues = 0usize;
    let mut first_pass_issues = 0usize;
    let mut guard_fired_total = 0usize;
    let mut root_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut size_total_pts: u64 = 0;
    let mut sized_issues: Vec<(u64, u64)> = Vec::new(); // (reworks, points)
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let has_pass = evs.iter().any(|e| e.event_name == "audit.verdict" && e.outcome == "passed");
        let canceled = evs.iter().any(|e| e.event_name == "close-issue" && e.attributes.get("closed_as").map(|v| v == "canceled").unwrap_or(false));
        if canceled { canceled_issues += 1; }
        if has_pass { passed_issues += 1; }
        let reworks = evs.iter().filter(|e| is_rework(e)).count();
        if has_pass && reworks == 0 { first_pass_issues += 1; }
        let mut sp: Option<u64> = None;
        for e in &evs {
            if e.event_name == "guard.fired" { guard_fired_total += 1; }
            if e.event_name == "rework.rootcause" {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *rework_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            if e.event_name == "audit.verdict" && e.outcome == "passed" {
                if let Some(v) = e.attributes.get("storyPoints") {
                    // Guard against a corrupt size (e.g. #2842 recorded its own issue
                    // number, 2842, which alone was 84% of all points and silently
                    // destroyed rework_per_10_points). Accept a plausible size only.
                    if let Ok(parsed) = v.parse::<u64>() {
                        if parsed > 0 && parsed <= 100 && parsed.to_string() != *issue_id {
                            sp = Some(parsed);
                        }
                    }
                }
            }
            if e.event_name == "audit.verdict" && e.outcome == "failed" {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *root_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
        }
        if let Some(pts) = sp {
            size_total_pts += pts;
            sized_issues.push((reworks as u64, pts));
        }
    }
    let first_pass_rate = if spec_issues.is_empty() { None } else { Some(first_pass_issues as f64 / spec_issues.len() as f64) };
    // Size-normalized rework intensity: total rework loops per 10 story points over
    // sized issues — comparable across specs of different sizes (the #2756-audit
    // confounder fix).
    let rework_per_10pts = if size_total_pts > 0 {
        Some(sized_issues.iter().map(|(r, _)| r).sum::<u64>() as f64 * 10.0 / size_total_pts as f64)
    } else { None };
    // Trunk-write bypass — measured once and shared by both renderings so the JSON
    // and text arms can never disagree about what landed on the trunk.
    let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issues": issues.len(), "spec_issues": spec_issues.len(), "events": all.len(), "blocked": blocked,
            "block_actions": block_actions, "guard_refusals": guard_refusals,
            "rework_total": rework, "spec_rework_total": spec_rework, "spec_canceled": canceled_issues,
            "audit_pass": audit_pass, "audit_fail": audit_fail,
            "first_pass_rate": first_pass_rate, "first_pass_of_passed": first_pass_issues, "passed_issues": passed_issues,
            "root_cause_mix_on_restarts": root_causes,
            "rework_cause_mix_on_rounds": rework_causes,
            "guard_fired_events": guard_fired_total,
            "story_points_total": size_total_pts, "sized_issues": sized_issues.len(), "rework_per_10_points": rework_per_10pts,
            "throughput_per_hr": throughput, "little_law": { "wip": open_wip, "computed_wip": wip_from_law, "consistent": little_ok, "avg_cycle_hrs": avg_cycle_hrs, "cycle_note": cycle_note },
            "by_agent": by_agent, "by_phase": by_phase,
            "overdue_blockers": overdue,
            "trunk_bypass": {
                "window_hours": TRUNK_BYPASS_WINDOW_HOURS,
                "count": match &bypass { Measured::Known(v) => serde_json::json!(v.len()), Measured::Unknown(w) => serde_json::json!(w) },
                "unknown": matches!(&bypass, Measured::Unknown(_)),
                "commits": match &bypass { Measured::Known(v) => serde_json::json!(v.iter().map(|c| serde_json::json!({"short": c.short, "author": c.author, "subject": c.subject})).collect::<Vec<_>>()), Measured::Unknown(_) => serde_json::json!([]) },
                "boundary": "detects ACCIDENTAL bypass: a commit whose subject lacks the squash-merge `(#N)` suffix. A spoofed suffix is invisible by design; the permission map is the control against evasion.",
            },
            "integrity": if integrity.is_empty() { "OK" } else { "TAMPER DETECTED" },
            "integrity_problems": integrity,
        }))?);
        return Ok(());
    }
    println!("=== Pipeline Health ===");
    println!("Issues tracked: {}", issues.len());
    println!("Total events: {}", all.len());
    println!("Blocked events: {}", blocked);
    println!("Rework transitions: {}", rework);
    println!("Audit verdicts: {} pass, {} fail", audit_pass, audit_fail);
    match first_pass_rate {
        Some(r) => println!("First-pass rate: {:.0}% ({}/{} passing issues had zero rework)", r * 100.0, first_pass_issues, passed_issues),
        None => println!("First-pass rate: (no passing issues yet)"),
    }
    if !root_causes.is_empty() {
        let mix: Vec<String> = root_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect();
        println!("Restart root causes: {}", mix.join(", "));
    }
    if !rework_causes.is_empty() {
        let mix: Vec<String> = rework_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect();
        println!("Rework cause mix (per round): {}", mix.join(", "));
    }
    println!("Guard fires recorded: {}", guard_fired_total);
    if size_total_pts > 0 {
        println!("Spec size: {} pts across {} sized issues; rework intensity {:.2} loops/10pts", size_total_pts, sized_issues.len(), rework_per_10pts.unwrap_or(0.0));
    }
    println!("Throughput: {:.3} issues/hr", throughput);
    println!("Little's Law: WIP={} computed={:.1} {} ({})", issues.len(), wip_from_law, if little_ok { "CONSISTENT" } else { "CHECK REQUIRED" }, cycle_note);
    // Trunk-write bypass: the direct-commit class that made seven unauthorised trunk
    // commits invisible to every gate on 2026-11-27/28. Surfaced in the health report
    // as a MEASUREMENT beside the other pipeline signals — reported, never gated, and
    // an unreadable log says so rather than reporting a clean zero.
    {
        let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
        match &bypass {
            Measured::Unknown(why) => println!("Trunk bypasses: unknown ({})", why),
            Measured::Known(v) if v.is_empty() => println!(
                "Trunk bypasses: none in the last {}h (last 0 commits did not arrive through a squash-merged PR)",
                TRUNK_BYPASS_WINDOW_HOURS
            ),
            Measured::Known(v) => {
                println!(
                    "Trunk bypasses: {} in the last {}h (ACCIDENTAL bypass only — a spoofed `(#N)` suffix is invisible)",
                    v.len(), TRUNK_BYPASS_WINDOW_HOURS
                );
                for c in v.iter().take(10) {
                    println!("  {} {} — {}", c.short, c.author, c.subject);
                }
                if v.len() > 10 { println!("  … (+{} more)", v.len() - 10); }
            }
        }
    }
    println!("Record integrity: {}", if integrity.is_empty() { "OK" } else { "TAMPER DETECTED" });
    for p in &integrity { println!("  {}", p); }
    println!("Calls by agent:");
    for (k, v) in &by_agent { println!("  {} : {}", k, v); }
    println!("Calls by phase:");
    for (k, v) in &by_phase { println!("  {} : {}", k, v); }
    if overdue.is_empty() {
        println!("SLA-overdue blockers (>{}m): none", BLOCK_SLA_MINS);
    } else {
        println!("SLA-overdue blockers (>{}m):", BLOCK_SLA_MINS);
        for (id, mins) in &overdue { println!("  #{} blocked for {}m", id, mins); }
    }
    Ok(())
}

// ── Self-improvement: "are we improving?" ────────────────────────────────────
//
// The primary honest signal: the share of shipped specs that were ACCEPTED —
// i.e. NOT later revised by a linked follow-up (`feature.revised`).
// Acceptance is the complement of the operator's revealed rejection, so the
// human reports only what went wrong; silence (no link) is acceptance-so-far.
// Reported with a Wilson interval and half-vs-half change test; raw counts are
// always emitted. Never use this as a target (Goodhart) — pair with throughput.

/// Wilson score 95% interval for a binomial proportion (closed form; safe at
/// small n where the Wald interval is unusable).
fn wilson_ci(successes: usize, n: usize) -> (f64, f64) {
    if n == 0 { return (0.0, 1.0); }
    let n_f = n as f64;
    let p = successes as f64 / n_f;
    let z = 1.96_f64;
    let denom = 1.0 + z * z / n_f;
    let center = (p + z * z / (2.0 * n_f)) / denom;
    let margin = z * ((p * (1.0 - p) / n_f) + (z * z / (4.0 * n_f * n_f))).sqrt() / denom;
    ((center - margin).max(0.0), (center + margin).min(1.0))
}

fn improvement_report(json: bool) -> anyhow::Result<()> {
    let dir = issue_logs_dir()?;
    if !dir.exists() { println!("No metrics recorded yet."); return Ok(()); }
    let mut all: Vec<ReadEvent> = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    if all.is_empty() { println!("No metrics recorded yet."); return Ok(()); }

    // Spec set: issues the machine created (the productive work). Excludes the
    // orchestrator/harness logs that pollute raw counts.
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();

    // A spec is REVISED if any later spec declares `feature.revised{revises == id}`.
    // This is the revealed rejection signal; the link lives forward on the follow-up.
    // (There is no `done -> planning` reopen to fold in — a post-merge defect is a
    // follow-up spec, not a reopened one.)
    let mut revised_targets: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    for e in &all {
        if e.event_name == "feature.revised" {
            if let Some(rev) = e.attributes.get("revises") {
                if spec_issues.contains(rev) { revised_targets.insert(rev.clone()); }
            }
        }
    }

    // Order specs by first event timestamp.
    let mut ordered: Vec<(i64, String)> = spec_issues.iter().map(|id| {
        let t = all.iter()
            .filter(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i == id).unwrap_or(false))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|d| d.timestamp()))
            .min().unwrap_or(0);
        (t, id.clone())
    }).collect();
    ordered.sort();

    let mut created = 0usize;
    let mut accepted = 0usize;
    let mut revised = 0usize;
    let mut canceled = 0usize;
    let mut in_flight = 0usize;
    let mut linked = 0usize;
    let mut outcomes: Vec<bool> = Vec::new(); // true = accepted, false = revised
    for (_t, id) in &ordered {
        let evs: Vec<&ReadEvent> = all.iter()
            .filter(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i == id).unwrap_or(false))
            .collect();
        created += 1;
        if evs.iter().any(|e| e.event_name == "create-issue" && e.attributes.get("revises").map(|v| v != "none").unwrap_or(false)) {
            linked += 1;
        }
        let is_canceled = evs.iter().any(|e| e.event_name == "close-issue" && e.attributes.get("closed_as").map(|v| v == "canceled").unwrap_or(false));
        let done = evs.iter().any(|e| e.event_name == "close-issue" || (e.event_name == "phase.started" && e.phase == "done"))
            || evs.iter().any(|e| e.event_name == "audit.verdict" && e.outcome == "passed");
        if done {
            if is_canceled || revised_targets.contains(id) {
                if is_canceled { canceled += 1; } else { revised += 1; outcomes.push(false); }
            } else {
                accepted += 1; outcomes.push(true);
            }
        } else {
            in_flight += 1;
        }
    }

    // Acceptance rate over resolved (accepted + revised) specs: Beta(1,1) mean +
    // Wilson 95% interval.
    let resolved = accepted + revised;
    let posterior_mean = (1.0 + accepted as f64) / (2.0 + resolved as f64);
    let (ci_lo, ci_hi) = wilson_ci(accepted, resolved);

    // Change test: split the resolved outcome sequence in half and compare rates.
    let n = outcomes.len();
    let (delta, z, decision) = if n >= 4 {
        let half = n / 2;
        let (a1, a2) = (outcomes[..half].iter().filter(|x| **x).count(), outcomes[half..].iter().filter(|x| **x).count());
        let (n1, n2) = (half, n - half);
        let (p1, p2) = (a1 as f64 / n1 as f64, a2 as f64 / n2 as f64);
        let se = ((p1 * (1.0 - p1) / n1 as f64) + (p2 * (1.0 - p2) / n2 as f64)).sqrt();
        let z = if se > 0.0 { (p2 - p1) / se } else { 0.0 };
        let d = if z > 1.96 { "improving" } else if z < -1.96 { "regressing" } else { "no detectable change" };
        (p2 - p1, z, d.to_string())
    } else {
        (0.0, 0.0, "insufficient data".to_string())
    };

    // Crow-AMSAA growth on the cumulative revised count vs spec index (λ t^β).
    // β < 1 = failure intensity falling (improvement). Uses only indices where the
    // cumulative count is > 0 (ln is undefined at 0).
    let mut xs: Vec<f64> = Vec::new();
    let mut ys: Vec<f64> = Vec::new();
    let mut cum = 0.0_f64;
    for (idx, (_t, id)) in ordered.iter().enumerate() {
        if revised_targets.contains(id) { cum += 1.0; }
        if cum > 0.0 { xs.push(((idx + 1) as f64).ln()); ys.push(cum.ln()); }
    }
    let beta_amsaa: Option<f64> = if xs.len() >= 3 && revised_targets.len() >= 3 {
        let mx = xs.iter().sum::<f64>() / xs.len() as f64;
        let my = ys.iter().sum::<f64>() / ys.len() as f64;
        let num: f64 = xs.iter().zip(&ys).map(|(x, y)| (x - mx) * (y - my)).sum();
        let den: f64 = xs.iter().map(|x| (x - mx) * (x - mx)).sum();
        if den > 0.0 { Some(num / den) } else { None }
    } else { None };

    let spec_rework = all.iter().filter(|e| is_rework(e) && e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|id| spec_issues.contains(id)).unwrap_or(false)).count();
    let throughput = if ordered.len() >= 2 {
        let span_h = ((ordered.last().unwrap().0 - ordered[0].0) as f64 / 3600.0).max(1.0);
        ordered.len() as f64 / span_h
    } else { 0.0 };

    // Root-cause mix — the SI's routing input for which lever to strengthen
    // (playbooks/curator.md: Class → Lever). Restarts carry `audit.verdict`
    // rootCause; the per-round loop carries `rework.rootcause` (the Architect's fix-plan
    // class). Most rounds burn in the rework loop, so the round mix is the primary source
    // and the restart mix is the fallback.
    let mut restart_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    for e in &all {
        match e.event_name.as_str() {
            "audit.verdict" if e.outcome == "failed" => {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *restart_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            "rework.rootcause" => {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *rework_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            _ => {}
        }
    }
    let (dominant_root_cause_class, dominant_source, dominant_n, dominant_total): (Option<String>, Option<&'static str>, usize, usize) =
        if !rework_causes.is_empty() {
            (rework_causes.iter().max_by_key(|(_, v)| **v).map(|(k, _)| k.clone()), Some("per-round rework"), rework_causes.values().copied().max().unwrap_or(0), rework_causes.values().sum())
        } else if !restart_causes.is_empty() {
            (restart_causes.iter().max_by_key(|(_, v)| **v).map(|(k, _)| k.clone()), Some("restarts"), restart_causes.values().copied().max().unwrap_or(0), restart_causes.values().sum())
        } else {
            (None, None, 0, 0)
        };

    // Human-review outcome counts (research/27 §4.1b): the operator's explicit
    // accept/reject at the done window — the outcome signal the acceptance metric
    // pairs with (a `reject` is a revealed rejection even when no follow-up spec is
    // ever filed). Raw counts only; never a target.
    let mut review_accept = 0usize;
    let mut review_reject = 0usize;
    for e in &all {
        if e.event_name == "human.review" {
            match e.attributes.get("decision").map(|s| s.as_str()) {
                Some("accept") => review_accept += 1,
                Some("reject") => review_reject += 1,
                _ => {}
            }
        }
    }

    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "acceptance": {
                "resolved": resolved, "accepted": accepted, "revised": revised,
                "posterior_mean": posterior_mean, "ci95": [ci_lo, ci_hi],
                "delta_half_to_half": delta, "z": z, "decision": decision,
            },
            "revise_growth_amsaa_beta": beta_amsaa,
            "link_coverage": if created > 0 { Some(linked as f64 / created as f64) } else { None },
            "root_cause_mix_on_restarts": restart_causes,
            "rework_cause_mix_on_rounds": rework_causes,
            "dominant_root_cause_class": dominant_root_cause_class,
            "human_review": { "accept": review_accept, "reject": review_reject },
            "raw": {
                "specs_created": created, "accepted": accepted, "revised": revised,
                "canceled": canceled, "in_flight": in_flight,
                "spec_rework_total": spec_rework, "throughput_per_hr": throughput,
            },
            "integrity": if check_log_integrity()?.is_empty() { "OK" } else { "TAMPER DETECTED" },
        }))?);
        return Ok(());
    }
    println!("=== Self-Improvement (are we improving?) ===");
    if resolved == 0 {
        println!("Acceptance: no resolved specs yet ({} in flight, {} canceled)", in_flight, canceled);
    } else {
        println!("Acceptance: {:.0}% ({} accepted / {} resolved)  95% CI [{:.0}%, {:.0}%]",
            posterior_mean * 100.0, accepted, resolved, ci_lo * 100.0, ci_hi * 100.0);
    }
    println!("Trend (half vs half): {} (delta {:+.0}pp, z {:.2})", decision, delta * 100.0, z);
    println!("Human review: {} accepted, {} rejected (raw counts)", review_accept, review_reject);
    match beta_amsaa {
        Some(b) => println!("Reliability growth (Crow-AMSAA beta): {:.2} ({})", b, if b < 0.95 { "growing" } else if b > 1.05 { "degrading" } else { "stable" }),
        None => println!("Reliability growth (Crow-AMSAA beta): insufficient revision events (need >= 3)"),
    }
    println!("Link coverage: {}/{} specs declared a revision (raw: {} revised, {} canceled, {} in flight, {} rework loops)",
        linked, created, revised, canceled, in_flight, spec_rework);
    if let (Some(dc), Some(src)) = (&dominant_root_cause_class, dominant_source) {
        println!("Dominant root-cause class: {} ({} of {} {} classifications) — strengthen this class's lever per the Class → Lever table",
            dc, dominant_n, dominant_total, src);
    } else {
        println!("Dominant root-cause class: none recorded yet");
    }
    println!("Raw: {} created, {} accepted, {} revised, {} canceled, {} in flight; throughput {:.3}/hr",
        created, accepted, revised, canceled, in_flight, throughput);
    Ok(())
}

// ── CLI ──────────────────────────────────────────────────────────────────────

fn parse_args() -> ActionArgs {
    let args: Vec<String> = env::args().skip(1).collect();
    let val = |name: &str| -> Option<String> {
        args.windows(2).find_map(|w| if w[0] == name { Some(w[1].clone()) } else { None })
    };
    // Every occurrence, in order — for a REPEATABLE argument (`--path`). `val` returns
    // only the first, so a declared set would silently shrink to one path.
    let vals = |name: &str| -> Vec<String> {
        args.windows(2).filter(|w| w[0] == name).map(|w| w[1].clone()).collect()
    };
    let issue: Option<u32> = val("--issue").and_then(|s| s.parse().ok());
    let actor = val("--agent").unwrap_or_else(|| "unknown".into());
    let action = val("--action").unwrap_or_else(|| "context".into());
    ActionArgs {
        issue,
        actor,
        action,
        to_phase: val("--to-phase").or_else(|| val("--phase")),
        body_file: val("--body-file"),
        title: val("--title"),
        paths: vals("--path"),
        issue_type: val("--issue-type"),
        prefix: val("--prefix"),
        reason: val("--reason"),
        verdict: val("--verdict"),
        root_cause: val("--root-cause"),
        section: val("--section"),
        worktree_path: val("--worktree-path"),
        image: val("--image"),
        feature: val("--feature"),
        target: val("--target"),
        role: val("--role"),
        tool: val("--tool"),
        pattern: val("--pattern"),
        decision: val("--decision"),
        config_file: val("--config-file"),
        all: args.iter().any(|a| a == "--all"),
        json: args.iter().any(|a| a == "--json"),
        remote: args.iter().any(|a| a == "--remote"),
        ghargs: val("--ghargs"),
        gitargs: val("--gitargs"),
        branch: val("--branch"),
        commits: val("--commits").and_then(|s| s.parse().ok()),
        hours: val("--hours").and_then(|s| s.parse().ok()),
        human_authorized: args.iter().any(|a| a == "--human-authorized"),
        authorization_ref: val("--authorization-ref"),
        force_clean: args.iter().any(|a| a == "--force-clean"),
        revises: val("--revises").and_then(|s| s.parse().ok()),
        intent: val("--intent"),
        note: val("--note"),
        reviewer: val("--reviewer"),
    }
}

fn main() {
    let raw = env::args().any(|a| a == "--raw");
    let a = parse_args();
    // `--action help` (and a bare `--help`) enumerate the shipped action set with
    // each action's actor gate — no `--issue` required. The listing is generated
    // from `ACTION_SPECS`, the same table `actor_allowed` enforces, so it cannot
    // drift from the real surface.
    let wants_help = a.action == "help" || env::args().any(|x| x == "--help" || x == "-h");
    // H1: the mock-repo passthrough verbs are test-harness plumbing, not a
    // production surface. They are accepted ONLY under FREDO_MOCK_GH=1; otherwise
    // they are unknown actions (removed from the shipped action set).
    let is_mock_verb = matches!(a.action.as_str(), "mock-gh" | "mock-git" | "mock-commit");
    let result = if wants_help {
        print_action_help();
        Ok(())
    } else if is_mock_verb && !mock_adapters::mock_mode() {
        Err(anyhow::anyhow!("unknown action: {}", a.action))
    } else {
        match a.action.as_str() {
        "context" => {
            match a.issue {
                Some(i) => {
                    // Context-read loop guard (#2694 hardening): an agent that reads
                    // its context this many times in a row without any intervening
                    // state-machine action is looping, not working. Refuse the read
                    // with a directive so the agent stops and acts (or reports) —
                    // the streak resets on the blocked event, so a legitimate agent
                    // that was genuinely waiting for something can proceed after
                    // the refusal; a true loop is broken immediately.
                    let streak = context_read_streak(i, &a.actor);
                    if streak >= CONTEXT_READ_STREAK_LIMIT {
                        match current_phase(i) {
                            Ok(phase) => {
                                let _ = append_event(i, "context", &a.actor, phase.as_str(), "blocked",
                                    &format!("context read streak {} reached the loop guard (limit {})", streak, CONTEXT_READ_STREAK_LIMIT));
                                println!(
                                    "BLOCKED: you have read your context {} times in a row without acting (limit {}). \
STOP re-reading context — your phase, validation and handoff were in the first read. \
Do your work (research + edit your own `## <Agent>` section of the A2A file), then return to the orchestrator. \
If you are blocked on missing context, report the gap instead of re-reading.",
                                    streak, CONTEXT_READ_STREAK_LIMIT
                                );
                                Ok(())
                            }
                            Err(e) => Err(e),
                        }
                    } else {
                        print_context(i, &a.actor, raw)
                    }
                }
                None => Err(anyhow::anyhow!("--issue <N> is required for action context")),
            }
        }
        // Mock-repo passthroughs: the validation harness drives the mock store
        // with gh-shaped args (`--ghargs "issue view 5 --json state"`) and
        // git-shaped args (`--gitargs "ls-tree ..."`), so its assertions hit the
        // same local store the machine writes to. `mock-commit` simulates a
        // developer push by bumping a spec branch's ahead-count.
        "mock-gh" => {
            let raw = a.ghargs.as_deref().unwrap_or("");
            let parts: Vec<&str> = raw.split_whitespace().collect();
            match mock_gh(&parts) {
                Ok(s) => { println!("{}", s); Ok(()) }
                Err(e) => Err(e),
            }
        }
        "mock-git" => {
            let raw = a.gitargs.as_deref().unwrap_or("");
            let parts: Vec<&str> = raw.split_whitespace().collect();
            match mock_git(&parts) {
                Ok(s) => { if !s.is_empty() { println!("{}", s); } Ok(()) }
                Err(e) => Err(e),
            }
        }
        "mock-commit" => {
            match a.branch.as_deref() {
                Some(branch) => {
                    let count = a.commits.unwrap_or(1);
                    match mock_set_commits_ahead(branch, count) {
                        Ok(()) => {
                            println!("MOCK COMMIT: {} -> {} commits ahead", branch, count);
                            Ok(())
                        }
                        Err(e) => Err(e),
                    }
                }
                None => Err(anyhow::anyhow!("mock-commit requires --branch")),
            }
        }
            _ => run_action(&a),
        }
    };
    if let Err(e) = result {
        // Fold-in of pipeline-log.rs: record the failure for observability AND as
        // a per-issue metric event so the metrics/health reads can see failure
        // rates per phase/agent (the script-errors log is the raw error detail).
        let _ = log_error("pipeline-state", &e.to_string(), a.issue);
        if let Some(issue) = a.issue {
            let _ = append_event_attrs(issue, "state_machine.failure", &a.actor, "unknown", "failure",
                &e.to_string(), &[("action", &a.action)]);
        }
        eprintln!("ERROR: {}", e);
        std::process::exit(1);
    }
}

/// Append an error line to .opencode/state/script-errors.jsonl (cross-platform).
fn log_error(source: &str, message: &str, issue: Option<u32>) -> anyhow::Result<()> {
    let st_dir = state_dir()?;
    std::fs::create_dir_all(&st_dir)?;
    let log_file = st_dir.join("script-errors.jsonl");
    let entry = serde_json::json!({
        "timestamp": ports().clock.now_rfc3339(),
        "source": source,
        "message": message,
        "issue": issue.map(|i| i.to_string()).unwrap_or_default(),
    });
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&log_file)?;
    // Single-buffer append — same atomicity rationale as `append_event_attrs`
    // (a `writeln!` is two syscalls; two concurrent invocations tore a line on
    // #2745). One `write_all` of record + newline keeps a concurrent append
    // atomic at the syscall level.
    f.write_all(format!("{}\n", serde_json::to_string(&entry)?).as_bytes())?;
    Ok(())
}




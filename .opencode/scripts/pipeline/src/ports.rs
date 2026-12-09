//! The outward seams: `GithubApi`, `Git`, `Workspace`, `Clock` and the ONE
//! `ports()` selection point. No call site branches on the world — the port
//! object does (`adapters/mock/` is the only simulated world).

use crate::prelude::*;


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
pub(crate) trait GithubApi: Sync {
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
    /// Run `gh <args>` with the child's working directory set to `dir` (#3368).
    ///
    /// The `--attach` evidence route resolves a RELATIVE image path against the
    /// process cwd, so a verdict post must run with `cwd` = the staged body's
    /// directory. This method exists for that one shape and carries **no**
    /// credential strip: the `GH_SESSION_TOKEN` strip stays scoped to
    /// `raw_unshadowed` (REQ-7 — the credential pin asserts it lives there and
    /// nowhere else).
    fn raw_in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String>;
    /// True when this adapter is the offline simulator.
    fn is_simulated(&self) -> bool;
}


/// The git seam — both the result-shaped and the exit-code-shaped runner.
pub(crate) trait Git: Sync {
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
pub(crate) trait Workspace: Sync {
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
pub(crate) trait Clock: Sync {
    /// RFC-3339 with a `+00:00` offset (never `Z`, never a local offset).
    fn now_rfc3339(&self) -> String;
}


/// The four ports, resolved once per process.
pub(crate) struct Ports {
    pub gh: &'static dyn GithubApi,
    pub git: &'static dyn Git,
    pub ws: &'static dyn Workspace,
    pub clock: &'static dyn Clock,
}


pub(crate) static PORTS: OnceLock<Ports> = OnceLock::new();


/// The ONE selection point. The initialiser (`mock_adapters::select`) holds the
/// only world-selecting read in the machine; every call site just reads the lock,
/// so it has no knowledge of mock vs real.
pub(crate) fn ports() -> &'static Ports {
    PORTS.get_or_init(crate::adapters::mock::select)
}

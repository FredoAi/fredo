//! The spawn funnel — EVERY raw process spawn in the machine lives under
//! `src/adapters/**` and nowhere else (the seam guard's SM-2 property). A phase
//! decision can therefore never reach an undeclared `gh` / `git` call.

pub(crate) mod gh_cli;
pub(crate) mod git_cli;
pub(crate) mod fs_workspace;
pub(crate) mod clock;
pub(crate) mod mock;

use crate::prelude::*;


// ── GitHub reads/writes (via `gh` CLI) ───────────────────────────────────────

/// Upper bound for a spawned `gh`/`git` command. A hung command must fail with a
/// typed error instead of stalling the whole action forever (audit fix F1).
/// Override with `FREDO_CMD_TIMEOUT_SECS` in unusually slow environments.
pub(crate) fn command_timeout() -> std::time::Duration {
    let secs = std::env::var("FREDO_CMD_TIMEOUT_SECS")
        .ok()
        .and_then(|s| s.trim().parse::<u64>().ok())
        .filter(|n| *n > 0)
        .unwrap_or(120);
    std::time::Duration::from_secs(secs)
}


pub(crate) fn run_gh(args: &[&str]) -> anyhow::Result<String> {
    ports().gh.raw(args)
}


/// Run `git <args>` and return stdout.
///
/// Kept as a free function with its original signature so all 76 call sites keep
/// their shape; `bin` is always `"git"` (the only binary ever passed) and the
/// spawn itself lives in the `Git` adapter.
pub(crate) fn run_cmd(_bin: &str, args: &[&str]) -> anyhow::Result<String> {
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
pub(crate) fn run_cmd_exit(_bin: &str, args: &[&str]) -> anyhow::Result<(i32, String, String)> {
    ports().git.exit_status(args)
}


/// Run a prepared command with a bounded timeout, capturing stdout. The child
/// is killed on timeout so no action can hang forever on `gh`/`git` (F1).
/// Reader threads drain the pipes concurrently, so a large stdout cannot
/// deadlock. This is the ONE result-shaped spawn in the machine.
pub(crate) fn run_with_timeout(mut cmd: std::process::Command, label: &str) -> anyhow::Result<String> {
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
pub(crate) static ROOT_CACHE: OnceLock<PathBuf> = OnceLock::new();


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

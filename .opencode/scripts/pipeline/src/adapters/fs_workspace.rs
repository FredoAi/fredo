//! `FsWorkspace` — the filesystem as the `Workspace` port (worktree resolution,
//! verification and removal).

use crate::prelude::*;


/// The live filesystem.
pub(crate) struct FsWorkspace;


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


/// Resolve `--worktree-path` (or the default) against the REPO ROOT when relative.
/// A cwd-relative path is how a worktree can be created somewhere the developer
/// will never `cd` into; anchoring the argument makes create/verify/remove agree
/// no matter which directory the action was invoked from (#3197).
pub(crate) fn resolve_worktree_path(given: &str) -> anyhow::Result<String> {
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
pub(crate) fn verify_worktree(path: &str) -> Result<(), String> {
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
pub(crate) fn remove_worktree_robust(path: &str) -> anyhow::Result<()> {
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

//! Worktree IDENTITY — the predicates over a checkout path. The adapters that
//! touch the filesystem live in `adapters/fs_workspace.rs` and
//! `adapters/git_cli.rs`.

use crate::prelude::*;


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
pub(crate) fn norm_path(p: &str) -> String {
    let abs = std::fs::canonicalize(p)
        .map(|c| c.to_string_lossy().to_string())
        .unwrap_or_else(|_| p.to_string());
    let s = abs.replace('\\', "/");
    let s = s.strip_prefix("//?/").map(|x| x.to_string()).unwrap_or(s);
    let s = s.trim_end_matches('/').trim().to_string();
    if cfg!(windows) { s.to_lowercase() } else { s }
}


/// True only when `path` is a worktree ROOT: it exists, carries a `.git` marker
/// (file for a linked worktree, dir for a full checkout), and git resolves its
/// toplevel to that same path. A plain directory under the repo fails the identity
/// comparison (it resolves to the enclosing checkout) — the #3197 false positive.
pub(crate) fn is_worktree_root(path: &str) -> bool {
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
pub(crate) fn under_worktree_root(path: &str) -> bool {
    let root = match project_root() {
        Ok(r) => r.join(".worktrees"),
        Err(_) => return false,
    };
    let base = norm_path(&root.to_string_lossy());
    let target = norm_path(path);
    target == base || target.starts_with(&format!("{}/", base))
}


/// Surface a worktree post-condition failure the way an agent can act on it:
/// a non-zero exit (the caller bails) carrying a `BLOCKED:` line plus git's own
/// words, and a `failed` metric event so the record never claims a success that
/// did not happen (#3197: the event said success while nothing was on disk).
pub(crate) fn report_worktree_failure(issue: u32, a: &ActionArgs, action: &str, path: &str, reason: &str) -> anyhow::Result<()> {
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
pub(crate) fn guard_worktree_simulation(action: &str) -> anyhow::Result<()> {
    let opted_in = std::env::var("FREDO_MOCK_WORKTREE").map(|v| v == "1").unwrap_or(false);
    // NAMED SURVIVOR (AC4): this reads the simulated-world predicate to REFUSE, not
    // to route. The forbidden-changes list protects the #3197 refusal, so it stays a
    // predicate read rather than becoming an adapter selection.
    if crate::adapters::mock::mock_mode() && !opted_in {
        anyhow::bail!(
            "{} refuses to run with FREDO_MOCK_GH=1 set — that is the OFFLINE VALIDATION mode and its git \
             is simulated, so it cannot create or inspect a real worktree (the #3197 hazard: a mocked \
             `git worktree add` reports success with nothing on disk). Unset FREDO_MOCK_GH and re-run",
            action
        );
    }
    Ok(())
}

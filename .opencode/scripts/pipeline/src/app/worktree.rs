//! Worktree IDENTITY — the predicates over a checkout path. The adapters that
//! touch the filesystem live in `adapters/fs_workspace.rs` and
//! `adapters/git_cli.rs`.

use crate::prelude::*;


/// `create-worktree` — moved VERBATIM out of the dispatcher (ST-6 / AC2). The command
/// module applies the actor gate; this is the flow body.
pub(crate) fn create_worktree_flow(a: &ActionArgs) -> anyhow::Result<()> {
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
        append_event_attrs(issue, "create-worktree", &a.actor, current_phase(issue)?.as_str(), "success",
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
        append_event_attrs(issue, "create-worktree", &a.actor, current_phase(issue)?.as_str(), "success",
            &format!("detached worktree {} at {} ({})", path, base, base_commit),
            &[("worktree_path", &path), ("base", &base), ("commit", base_commit.as_str()), ("verified", "git-marker+toplevel")])?;
    }
    Ok(())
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

//! `align-root` — put the repo root on the spec tip (and lease it).

use crate::prelude::*;


/// `align-root` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    align_root(issue, &a.actor)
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
pub(crate) fn align_root(issue: u32, actor: &str) -> anyhow::Result<()> {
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

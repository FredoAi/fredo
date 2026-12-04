//! Spec-branch and spec-PR lifecycle (create, recreate, descend).

use crate::prelude::*;


/// `prune` — moved VERBATIM out of the dispatcher (ST-6 / AC2). **G3 preserved:** the
/// bespoke escalate-only compare (`a.actor != "orchestrator"`) lives HERE and records
/// NO event — never unified with the shared gate helpers.
pub(crate) fn prune_flow(a: &ActionArgs) -> anyhow::Result<()> {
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
    Ok(())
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
pub(crate) fn remote_branch_state(branch: &str) -> Measured<bool> {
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
pub(crate) fn merged_spec_pr_count(issue: u32) -> anyhow::Result<Measured<usize>> {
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
pub(crate) fn merged_spec_pr_head(issue: u32) -> Option<String> {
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
pub(crate) fn spec_branch_ahead(issue: u32) -> Measured<u64> {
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
pub(crate) fn recreate_spec_branch_from_main(issue: u32) -> anyhow::Result<()> {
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
pub(crate) fn maybe_recreate_merged_spec_branch(issue: u32) -> anyhow::Result<Option<String>> {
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
pub(crate) fn ensure_spec_branch(issue: u32) -> anyhow::Result<Option<String>> {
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
    // The spec branch is created as a REF, never checked out — so the shared
    // serving checkout is left EXACTLY where it was and its worktree stays
    // consistent with its own HEAD. The root is a LEASED resource that
    // `tests-commit` and this side-effect must never switch; `align-root` is the
    // ONE action that moves it (to `spec/<N>`), by content-checked checkout. The
    // former trailing `git checkout main` here yanked the root off its branch onto
    // a stale local `main`, after which a `tests-commit` reconcile left worktree
    // and HEAD divergent (#3308). A developer worktree is created DETACHED at the
    // spec tip (`git worktree add --detach`), so the branch need not be left free
    // either.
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
pub(crate) fn ensure_spec_pr(issue: u32) -> anyhow::Result<Option<String>> {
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
pub(crate) fn ensure_spec_pr_merged(issue: u32) -> anyhow::Result<Option<String>> {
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
pub(crate) fn open_spec_pr_number(issue: u32) -> Option<String> {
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
pub(crate) fn pr_mergeable(pr: &str) -> Option<String> {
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
pub(crate) fn spec_branch_descends_from_main(issue: u32) -> anyhow::Result<()> {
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

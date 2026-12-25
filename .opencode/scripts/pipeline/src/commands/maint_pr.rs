//! `maint-pr` / `maint-pr-waive` — the post-audit gate merge.

use crate::prelude::*;


/// `maint-pr` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?.as_str().to_string();
    post_audit_maint_pr(issue, &a.actor, &phase, a.title.as_deref(), a.body_file.as_deref(), &a.paths)
}


/// `maint-pr-waive` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run_waive(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    waive_maint_pr(issue, &a.actor, a)
}


/// The post-audit **SPEC MAINT PR** — replaces the orchestrator's former direct
/// `git push origin main`. Opens ONE `maint/<N>` PR **based on the current
/// `origin/main`** (never HEAD — the spec PR was squash-merged, so the spec tip is
/// not a descendant of main and replaying it would carry the whole spec diff)
/// carrying ALL post-audit paths in a single commit:
///   - the pipeline's own edits — `docs/agentic-pipeline/`, `.opencode/skills/`,
///     `.opencode/scripts/`, `.opencode/pipeline.json`, `opencode.json`; and
///   - the product docs — ARCHITECTURE/CLI_GUIDE/SETUP/SECURITY/FAQ.
///
/// The PR is merged through the SAME REVIEWED route `land-machine-pr` uses
/// (`gh pr merge --squash`, NO `--admin`): the machine waits for the leg(s) whose CI
/// path filters cover the DECLARED set to have RUN and SUCCEEDED (`await_checks` over
/// `covering_required_legs`), then merges and verifies the PR's STATE. `--delete-branch`
/// is deliberately NOT passed: gh implements it with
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
pub(crate) fn post_audit_maint_pr(
    issue: u32,
    actor: &str,
    phase: &str,
    title: Option<&str>,
    body_file: Option<&str>,
    paths: &[String],
) -> anyhow::Result<()> {
    // ALL post-audit SPEC paths ride the ONE PR: the pipeline's own edits + the
    // product docs + the merged SPEC RECORD (`research/spikes/**`, which #3237 gave a
    // correction path here — a spike document is the spec's own deliverable). This is the
    // SPEC surface (`MAINT_LANDING_PATHS`), deliberately WITHOUT `.opencode/tests`: a
    // suite change belongs to the sole test author / `tests-commit`, never to a spec's
    // post-audit sweep. The machine verb composes the extra entry itself
    // (`machine_landing_paths()`).
    let landing_paths = MAINT_LANDING_PATHS;
    // Anything to commit at all?
    let mut st: Vec<&str> = vec!["status", "--porcelain", "--"];
    st.extend(landing_paths.iter().copied());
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
            let leg_attrs = unmeasured_leg_verdict().attrs();
            let mut attrs: Vec<(&str, &str)> = vec![
                ("branch", branch.as_str()),
                ("pr", pr_n.as_str()),
                ("url", pr_url.as_str()),
                ("merged", "true"),
                ("reconciled", "true"),
            ];
            attrs.extend(leg_attrs.iter().map(|(k, v)| (*k, v.as_str())));
            append_event_attrs(
                issue,
                "maint-pr",
                actor,
                phase,
                "success",
                &format!("reconciled already-merged SPEC MAINT PR {} for #{}", pr_url, issue),
                &attrs,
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
    let scan = maint_scan(&root, landing_paths)?;
    // --- THE DECLARED LANDING SET (the closed-world boundary) --------------------
    // Positive attribution is REQUIRED to land: a path participates only when this
    // run's tip carries it, the trunk carries it, or a RECORD OF THIS RUN names it.
    // The declared set is that record, and it must be SET-EQUAL to the dirty
    // in-domain paths — nothing extra, nothing missing. This is the arm that #3271
    // needed: three files that no declaration named, one of which was attributable to
    // no branch at all.
    let declared = declared_staging_set(issue, paths)?;
    assert_declared_in_domain(EventSink::Issue(issue), actor, phase, &declared, landing_paths)?;
    // --- OWNERSHIP: never sweep ANOTHER live branch's deliverable into a merge -----
    // Independent of the declaration: content-loss is silent about authorship, and a
    // path carrying another spec's deliverable would be PUBLISHED by this merge. It also
    // refuses an UNATTRIBUTED path (no owner, no record) instead of noting it.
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
    assert_declared_landing(issue, actor, phase, &declared, &scan.dirty_scoped, landing_paths)?;
    refuse_real_dirty(&format!("#{}", issue), &scan.real_dirty)?;
    reconcile_lossless_set(&root, &scan.exempt)?;
    // Safety (G-1976) on the landing paths specifically — the SAME content predicate,
    // so a base-equal or HEAD-equal (EOL-only) path is exempt and reconciled.
    pathspec_clobber_guard(&root, landing_paths, &scan.dirty_scoped)?;
    let pr_title = title
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("Spec #{}: maintenance sync", issue));
    // Create/reset the branch on origin/main and stage EXACTLY the declared set — set-
    // equal to the dirty in-domain paths by `assert_declared_landing` above, so this
    // stages the same content as the whole surface while naming only what this run
    // declared.
    let declared_refs: Vec<&str> = declared.iter().map(|s| s.as_str()).collect();
    commit_paths_on_branch(&branch, &declared_refs, &pr_title)?;
    let body = match body_file {
        Some(f) => std::fs::read_to_string(f).unwrap_or_else(|_| format!("Post-audit maintenance sync for #{}.", issue)),
        None => format!("Post-audit maintenance sync for #{}.", issue),
    };
    // Idempotent recovery: a failed attempt leaves an OPEN `maint/<N>` PR whose head
    // replays the stale commit — close it, drop the stale head, push the freshly-based
    // branch, open a clean PR (see `open_or_replace_maint_pr`).
    let (pr_n, url) = open_or_replace_maint_pr(&branch, &pr_title, &body)?;
    // REVIEWED merge (M1): wait for the leg(s) whose CI path filters cover the DECLARED
    // set to have RUN and SUCCEEDED, then merge WITHOUT `--admin` (and without `--auto`
    // — auto-merge is DISABLED, `allow_auto_merge: false`). An EMPTY covering set is
    // R-1b: no leg's filter covers this landing (e.g. a `research/spikes/**`-only set),
    // so only the `validate` rollup is required — DISCLOSED below, never silent.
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
    let covering = covering_required_legs(&declared);
    if covering.is_empty() {
        println!(
            "R-1b DISCLOSURE: the declared landing set is covered by NO required CI leg's path filter, so only the `validate` rollup is required to be SUCCESS for this SPEC MAINT PR — the leg normally required for a covered landing (`docs-validate`) is SKIPPED by design here. This is weaker than a covered landing and is stated, never silent. Declared set: {}.",
            declared.join(", ")
        );
    } else {
        println!("REQUIRED LEGS for this landing: {}", covering.join(", "));
    }
    let verdict = await_checks(&pr_n, &covering)?;
    let merge_cmd = run_gh(&["pr", "merge", &pr_n, "--squash"]);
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
    let leg_attrs = verdict.attrs();
    attrs.extend(leg_attrs.iter().map(|(k, v)| (*k, v.as_str())));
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
/// on a bounded interval until the SPEC MAINT PR is MERGED. The reviewed merge
/// resolves on the FIRST poll once the covering required check is green; the loop +
/// bounded timeout remain as a safety net (an unmerged PR, a CLOSED PR, or a timeout
/// errors the gate). The attempt count + interval are env-overridable so the offline
/// harness can drive the timeout branch deterministically.
pub(crate) fn await_maint_pr_merged(pr: &str) -> anyhow::Result<()> {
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
pub(crate) fn find_merged_maint_pr(issue: u32) -> anyhow::Result<Option<(String, String)>> {
    find_pr_for_head(&format!("maint/{}", issue), "merged")
}


/// The success-only post-audit gate: leaving `post-audit` for `cleanup` (the road
/// to `done`) requires the SPEC MAINT PR to have MERGED. Ok iff the issue's event
/// log carries a `maint-pr` event with `merged: true`. A restart exit
/// (`post-audit → <phase>`) does NOT consult this — the run is not done, so the
/// maintenance PR is not required yet. Net effect: `done` is unreachable unless
/// the maintenance PR merged.
pub(crate) fn maint_pr_merged(issue: u32) -> anyhow::Result<()> {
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
        "no merged SPEC MAINT PR recorded — run `maint-pr` (it opens ONE `maint/<N>` PR, merges it through the reviewed no-force route once its covering required check is green, and records a `maint-pr` event with merged:true). When a `maint/<N>` PR already MERGED but its event was never recorded, re-running `maint-pr` reconciles it: nothing left to commit + a merged maint PR records the event instead of a NO-OP. **When this spec owes no post-audit work of its own** (the product-doc diff against `origin/main` is measurably EMPTY and the only dirty paths belong to another live spec), the gate is correctly WAIVED instead: `--action maint-pr-waive --reason \"<why>\"` records `maint-pr.waived` (waived:true, merged:false) after verifying that emptiness itself. Required before `post-audit → cleanup`"
    ))
}


/// The product-doc paths whose sync the post-audit gate exists to land. ONE list,
/// shared by the waiver's emptiness measurement and the docs it names.
pub(crate) const PRODUCT_DOC_PATHS: [&str; 5] = [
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
pub(crate) fn waive_maint_pr(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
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

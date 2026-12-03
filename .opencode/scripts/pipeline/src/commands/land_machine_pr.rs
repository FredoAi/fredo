//! `land-machine-pr` — the route for a machine change that belongs to NO spec.

use crate::prelude::*;


/// `land-machine-pr` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    // NOT a spec phase: the machine is not a spec. `machine` is an honest value for
    // the event's `phase` field rather than a borrowed spec phase.
    land_machine_pr(&a.actor, "machine", a)
}


/// Every PR for `branch` in `state` (`merged` | `open`) as `(number, url)`, most recent
/// wins. ONE reader for both the spec gate and the machine landing — a second copy of
/// this parsing would be a second place for the "unparseable payload read as zero" bug
/// (#3241) to live.
pub(crate) fn find_pr_for_head(branch: &str, state: &str) -> anyhow::Result<Option<(String, String)>> {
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
pub(crate) struct CheckEntry {
    pub(crate) name: String,
    /// `COMPLETED` / `IN_PROGRESS` / `QUEUED` / … (a CheckRun), or empty for a
    /// StatusContext.
    pub(crate) status: String,
    /// `SUCCESS` / `FAILURE` / `SKIPPED` / `NEUTRAL` / … — normalised upper-case.
    pub(crate) conclusion: String,
}


impl CheckEntry {
    pub(crate) fn is_success(&self) -> bool { self.conclusion == "SUCCESS" }
    pub(crate) fn is_skipped(&self) -> bool { self.conclusion == "SKIPPED" || self.conclusion == "NEUTRAL" }
    pub(crate) fn is_pending(&self) -> bool {
        matches!(self.status.as_str(), "IN_PROGRESS" | "QUEUED" | "PENDING") || self.conclusion.is_empty()
    }
}


/// The PR's whole check population, printed so a green is never read off an empty scan
/// (G-524). Garbage or a non-array rollup is an ERROR, never "no checks" — the state
/// that would otherwise read as a clean pass.
pub(crate) fn pr_checks(pr: &str) -> anyhow::Result<Vec<CheckEntry>> {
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
pub(crate) const REQUIRED_LEGS: &[&str] = &["docs-validate"];


/// **A `skipped` leg is NOT a green.** `validate` is a rollup that explicitly accepts
/// `skipped` for its legs, so an overall `validate == success` can mean every
/// substantive leg skipped — `paths` decided nothing matched, `docs-validate` /
/// `rust-validate` / `ui-validate` all `skipped`, and the aggregate reports success.
/// The gate therefore asserts, per leg, that the legs whose filters cover this landing
/// RAN and SUCCEEDED. Anything else is refused with the leg names and conclusions
/// printed, and an EMPTY check population is "could not run", never a pass.
pub(crate) fn assert_required_legs_ran(pr: &str, checks: &[CheckEntry], legs: &[&str]) -> anyhow::Result<()> {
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
pub(crate) fn await_required_checks(pr: &str) -> anyhow::Result<()> {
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
pub(crate) fn land_machine_pr(actor: &str, phase: &str, a: &ActionArgs) -> anyhow::Result<()> {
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

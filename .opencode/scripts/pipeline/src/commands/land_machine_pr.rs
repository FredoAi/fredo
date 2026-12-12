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
// stages "every dirty in-domain path". That is correct for a spec's own deliverable and
// wrong for a machine edit that belongs to no spec: there is nothing to attribute it TO,
// so `maint-pr` can neither name its owner nor bound its set. Measured consequence
// (#3271): seven files, three of which were not the closing spec's, swept from an
// uncommitted tree onto `main` in a commit labelled "maintenance sync".
//
// This verb is the second route, and it is deliberately STRICTER rather than looser:
//   - it stages ONLY a declared path set (`--path`, repeatable) and REFUSES any dirty
//     in-domain path outside it — the same closed-world boundary as `maint-pr`, checked
//     FIRST so a refusal leaves the tree exactly as it found it;
//   - it merges ONLY on a green required check, never `--admin` — the same reviewed
//     route the post-audit gate (`maint-pr`) now uses;
//   - it is not a rollup check on its own: `validate` accepts `skipped` for its legs,
//     so `validate == success` is ALSO satisfied when every substantive leg skipped.
//     The legs whose CI path filters COVER the declared set must have run (see
//     `assert_required_legs_ran`); with no covering leg the gate discloses
//     `rollup_only: true` instead of inventing a leg to demand (#3392);
//   - it needs no spec branch and no phase — the machine is not a spec;
//   - the verdict is the PR's STATE, not the merge command's exit status.
//
// ATTRIBUTION NOTE for the record: this verb was added after an operator-side defect —
// the human merged the #3268 wiring and the skill was not updated — so the stale
// "CI WIRING: NOT YET APPLIED" claim in `SKILL.md` is an OPERATOR-SIDE artefact, not a
// spec's.

// NO UNCONDITIONAL REQUIRED-LEG SET (#3392). This verb used to pass a hardcoded
// `REQUIRED_LEGS = &["docs-validate"]` to `await_checks`, which demanded a leg for
// landings the `docs` CI path filter does not cover at all. Measured consequence: a
// `.opencode/skills/**`-only machine landing reached the keep with
// `docs-validate: SKIPPED` (the filter correctly says that leg is not triggered), the
// gate read SKIPPED as "not run" and refused — after a ~10-minute poll, leaving a stray
// open `maint/*` PR. The refusal named a leg that nothing claimed, so the remedy it
// implied ("make the leg run") did not exist. The required legs are therefore COMPUTED
// FROM THE DECLARED PATH SET by the SAME `covering_required_legs` predicate `maint-pr`
// uses (ONE predicate, both reviewed routes — a second copy of the CI filter is what
// made the two routes disagree). The refusal stays FAILABLE: a leg whose filter DOES
// cover a declared path and did not RUN (ABSENT/SKIPPED) still refuses by name, because
// the fix is about WHICH legs are required, never about tolerating a missing one.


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
    // re-commit #3271's exact error through a new door. The ONE exemption is the
    // FOREIGN-SUITE CARVE-OUT (M2, #3305): an UNTRACKED path under `.opencode/tests`
    // that this landing did not declare is another spec's durable suite — not this
    // landing's to carry (staging is the declared set, below) and not this landing's to
    // be BLOCKED by. It is ONE enumerated member, never a class: a TRACKED dirty
    // `.opencode/tests/**` path is still refused.
    let scan = maint_scan(&root, paths)?;
    if scan.dirty_scoped.is_empty() {
        // Nothing to commit. Either a previous attempt already committed (a MERGED PR →
        // reconcile) or there is genuinely nothing to land.
        if let Some((n, url)) = find_pr_for_head(&branch, "merged")? {
            println!(
                "MACHINE PR ALREADY MERGED: {} ({}) — no dirty paths left; recording the landing event (reconciled)",
                url, branch
            );
            let leg_attrs = unmeasured_leg_verdict().attrs();
            let mut attrs: Vec<(&str, &str)> = vec![
                ("branch", branch.as_str()), ("pr", n.as_str()), ("url", url.as_str()),
                ("merged", "true"), ("reconciled", "true"), ("issue", anchor.as_str()),
            ];
            attrs.extend(leg_attrs.iter().map(|(k, v)| (*k, v.as_str())));
            append_machine_event("land-machine-pr", actor, phase, "success",
                &format!("reconciled already-merged MACHINE PR {} ({})", url, branch),
                &attrs)?;
            return Ok(());
        }
        println!(
            "NO-OP: land-machine-pr: nothing dirty under the landing surface and no merged `{}` PR — nothing to land",
            branch
        );
        return Ok(());
    }
    let undeclared: Vec<String> = scan.dirty_scoped.iter()
        .filter(|p| !declared.iter().any(|d| d == *p))
        .filter(|p| !is_foreign_untracked_suite(p, &scan.untracked_scoped))
        .cloned()
        .collect();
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
    // A DECLARED path that is NOT dirty is refused TOO (AC4): a one-way subset check
    // would make the declaration a rubber stamp — a manifest written from memory rather
    // than from the diff. This is the `missing` arm of `maint-pr`'s set-equality
    // (`assert_declared_landing`), brought to this verb.
    let missing: Vec<String> = declared.iter()
        .filter(|d| !scan.dirty_scoped.iter().any(|p| p == *d))
        .cloned()
        .collect();
    if !missing.is_empty() {
        append_machine_event("staging.refused", actor, phase, "blocked",
            &format!("land-machine-pr refused {} declared-but-not-dirty path(s) for `{}`", missing.len(), branch),
            &[("paths", &missing.join(", ")), ("reason", "declared-but-not-dirty"), ("branch", branch.as_str()), ("issue", anchor.as_str())])?;
        anyhow::bail!(
            "REFUSED: this landing declares {} path(s) that are NOT dirty under the landing surface: {}.\n\
             A landing is closed-world: the run states the paths it will land and the gate proves nothing extra and nothing missing. A one-way subset check would make the declaration a rubber stamp — a manifest written from memory rather than from the diff. Nothing was staged, committed or pushed; the tree is untouched.\n\
             Remedy: drop the stale declared path(s) and re-run with a set that is set-equal to the dirty in-domain paths.",
            missing.len(),
            missing.join(", ")
        );
    }
    // GUARD B — independent ownership: a declared path another live branch owns is still
    // refused, and a declared path attributable to nobody is refused unless the
    // declaration names it (which it does, by construction, from here on). The
    // foreign-suite carve-out is applied to the ATTRIBUTION population too: an undeclared
    // untracked `.opencode/tests/**` path is visible to NO live branch the machine can
    // see, so without this it would be refused as UNATTRIBUTED and the carve-out would be
    // unreachable. A DECLARED `.opencode/tests/**` path STAYS in the population, so the
    // ordinary suite landing is unchanged.
    let attribution_landing: Vec<String> = scan.landing.iter()
        .filter(|p| declared.iter().any(|d| d == *p) || !is_foreign_untracked_suite(p, &scan.untracked_scoped))
        .cloned()
        .collect();
    attribute_landing_paths(EventSink::Machine, &format!("`{}`", branch), actor, phase, &root, &attribution_landing, None, Some(&branch), &declared)?;
    refuse_real_dirty(&format!("`{}`", branch), &scan.real_dirty)?;
    reconcile_lossless_set(&root, &scan.exempt)?;
    pathspec_clobber_guard(&root, paths, &scan.dirty_scoped)?;
    let title = a.title.clone().unwrap_or_else(|| format!("Machine: {} files (reviewed PR)", declared.len()));
    // STAGE EXACTLY THE DECLARED SET (M2): `git add` names the declared paths only, so
    // nothing foreign can ride along even where a refusal layer is bypassed.
    let declared_refs: Vec<&str> = declared.iter().map(|s| s.as_str()).collect();
    commit_paths_on_branch(&branch, &declared_refs, &title)?;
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
    // The reviewed merge: wait for the leg(s) whose CI path filters cover the DECLARED
    // set to have RUN and SUCCEEDED, then merge WITHOUT `--admin` — the same reviewed
    // route (and the same predicate) `maint-pr` uses. An EMPTY covering set (e.g. a
    // `.opencode/skills/**`-only landing, which the `docs` filter does not cover) means
    // no substantive leg is required: the `validate` rollup is then the only gate, and
    // the fact is DISCLOSED on stdout and recorded (`rollup_only: true`) rather than
    // left silent. `await_checks` still refuses an empty check POPULATION, so this is
    // never "no checks at all".
    let covering = covering_required_legs(&declared);
    if covering.is_empty() {
        println!(
            "R-1b DISCLOSURE: the declared landing set is covered by NO required CI leg's path filter, so only the `validate` rollup is required to be SUCCESS for this MACHINE PR — the leg normally required for a covered landing (`docs-validate`) is SKIPPED by design here. This is weaker than a covered landing and is stated, never silent; the landing event records `rollup_only: true`. Declared set: {}.",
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
        ("paths", declared_join.as_str()),
    ];
    if merge_cmd_error {
        attrs.push(("merge_cmd_error", "true"));
    }
    let leg_attrs = verdict.attrs();
    attrs.extend(leg_attrs.iter().map(|(k, v)| (*k, v.as_str())));
    append_machine_event("land-machine-pr", actor, phase, "success",
        &format!("merged reviewed MACHINE PR {} ({})", url, branch), &attrs)?;
    println!("MACHINE PR MERGED: {} ({})", url, branch);
    Ok(())
}

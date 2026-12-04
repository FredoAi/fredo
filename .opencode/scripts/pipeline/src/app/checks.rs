//! The ONE check engine — the PR check-population reader, the per-leg assertion, the
//! bounded poll, and the CI path-filter predicate that decides which legs a landing
//! requires. Extracted from `commands/land_machine_pr.rs` (ST-1, #3336) so BOTH
//! reviewed merge routes (`maint-pr` and `land-machine-pr`) consult the SAME
//! implementation instead of a second copy that could drift.
//!
//! The extraction is behaviour-preserving for `land-machine-pr` (`await_checks(pr,
//! REQUIRED_LEGS)` reproduces the former `await_required_checks(pr)`) and lets
//! `maint-pr` require exactly the leg(s) its DECLARED path set brings into play via
//! `covering_required_legs` (R-1a/R-1b), merging without `--admin`.

use crate::prelude::*;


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


/// **The `docs` CI path filter, over a concrete declared path.** Mirrors the `docs`
/// filter in `.github/workflows/validate.yml` (`dorny/paths-filter`): a path is covered
/// iff it would make the `docs-validate` leg REGISTER and RUN. A cross-artifact pin
/// asserts this predicate agrees with the workflow, so drift reddens (ST-3).
///
/// The filter is `docs/**`, `.opencode/tests/**`, `.opencode/scripts/pipeline-state.rs`,
/// `.opencode/scripts/pipeline/**`, the three named guard scripts, and
/// `.github/workflows/validate*.yml`. It does NOT cover `research/**`, `opencode.json`,
/// `.opencode/skills/**` or `.opencode/pipeline.json` — which is why a blanket
/// `["docs-validate"]` requirement is wrong (it would refuse a real `research/spikes`
/// landing; R-1b).
pub(crate) fn docs_validate_covers(path: &str) -> bool {
    const EXACT: &[&str] = &[
        ".opencode/scripts/pipeline-state.rs",
        ".opencode/scripts/check-navigation-prose-retired.ps1",
        ".opencode/scripts/check-ports-seam.ps1",
        ".opencode/scripts/check-ui-structure-retained.ps1",
    ];
    const PREFIXES: &[&str] = &[
        "docs/",
        ".opencode/tests/",
        ".opencode/scripts/pipeline/",
        ".github/workflows/validate",
    ];
    EXACT.contains(&path) || PREFIXES.iter().any(|p| path.starts_with(p))
}


/// The candidate required legs and the CI path filter that decides whether each is
/// REQUIRED for a given landing. `rust-validate` / `ui-validate` are deliberately
/// absent: the maintenance landing surface carries no product code, so those legs are
/// always SKIPPED on it (and the `validate` rollup fails closed on a leg failure
/// regardless).
///
/// The subset of the candidate required legs whose CI path filters cover the DECLARED
/// landing. An EMPTY result means no leg is required for this landing (R-1b) — the
/// caller must then require only the `validate` rollup and DISCLOSE the weakness, so it
/// is visible rather than silent. One predicate, two call sites (this is what makes a
/// per-landing leg set possible without a second copy of the filter).
pub(crate) fn covering_required_legs(declared: &[String]) -> Vec<&'static str> {
    let mut out: Vec<&'static str> = Vec::new();
    if declared.iter().any(|p| docs_validate_covers(p)) {
        out.push("docs-validate");
    }
    out
}


/// The covering-leg VERDICT of a reviewed landing (T4/AC4, R-4). Computed at the
/// reviewed-merge moment and recorded on the landing event, so a later reader of the
/// RECORD can tell a leg-verified landing from one where only the `validate` rollup —
/// which explicitly accepts `skipped` — was green.
pub(crate) struct LegVerdict {
    /// The covering set: the required leg names whose CI path filters cover this landing.
    pub(crate) required: Vec<String>,
    /// `"<leg>" -> conclusion` (upper-case) for each covering leg, or `"ABSENT"`.
    pub(crate) per_leg: Vec<(String, String)>,
    /// Every leg in the FINAL check population whose conclusion is `SKIPPED`/`NEUTRAL`.
    pub(crate) skipped: Vec<String>,
    /// The `validate` rollup conclusion, or `"ABSENT"` when NO check population was read
    /// (the reconciliation paths). This is the ONE signal that distinguishes a
    /// reconciliation record from an empty-covering landing on a READ population, so the
    /// recorded `leg_verdicts` can be `unmeasured` (nothing read) rather than `none`.
    pub(crate) rollup: String,
}


impl LegVerdict {
    /// The recorded landing attributes — EXACTLY these four keys, recorded on EVERY
    /// `maint-pr` and `land-machine-pr` event (including the reconciliation records).
    pub(crate) fn attrs(&self) -> Vec<(&'static str, String)> {
        let legs = if self.required.is_empty() {
            "none".to_string()
        } else {
            self.required.join(", ")
        };
        let leg_verdicts = if !self.per_leg.is_empty() {
            self.per_leg.iter().map(|(l, c)| format!("{}={}", l, c)).collect::<Vec<_>>().join(", ")
        } else if self.rollup == "ABSENT" {
            // No check population was read (a reconciliation record): the landing was
            // NOT observed leg-verified. `unmeasured` is a distinct token — it must never
            // be mistaken for `none` (a read population with no covering leg) or for a
            // green leg.
            "unmeasured".to_string()
        } else {
            "none".to_string()
        };
        // `rollup_only` is EXACTLY `legs == none` — the shape where no substantive leg is
        // required and the `validate` rollup is the only gate.
        let rollup_only = if self.required.is_empty() { "true" } else { "false" }.to_string();
        let skipped_legs = if self.skipped.is_empty() {
            "none".to_string()
        } else {
            self.skipped.join(", ")
        };
        vec![
            ("legs", legs),
            ("leg_verdicts", leg_verdicts),
            ("rollup_only", rollup_only),
            ("skipped_legs", skipped_legs),
        ]
    }
}


/// Compute the covering-leg verdict from the FINAL check population and the covering set.
pub(crate) fn leg_verdict(checks: &[CheckEntry], legs: &[&str]) -> LegVerdict {
    let required: Vec<String> = legs.iter().map(|l| l.to_string()).collect();
    let per_leg: Vec<(String, String)> = legs.iter().map(|leg| {
        match checks.iter().find(|c| c.name == *leg) {
            None => (leg.to_string(), "ABSENT".to_string()),
            Some(c) => (leg.to_string(), if c.conclusion.is_empty() { c.status.clone() } else { c.conclusion.clone() }),
        }
    }).collect();
    let skipped: Vec<String> = checks.iter()
        .filter(|c| c.is_skipped())
        .map(|c| c.name.clone())
        .collect();
    let rollup = checks.iter().find(|c| c.name == "validate")
        .map(|c| if c.conclusion.is_empty() { c.status.clone() } else { c.conclusion.clone() })
        .unwrap_or_else(|| "ABSENT".to_string());
    LegVerdict { required, per_leg, skipped, rollup }
}


/// The reconciliation verdict — for the paths that read NO check population (an
/// already-merged `maint/<N>` / machine PR discovered with nothing left to commit). It
/// asserts the landing was NOT observed leg-verified rather than claiming any verdict:
/// `legs=none`, `leg_verdicts=unmeasured`, `rollup_only=true`, `skipped_legs=none`.
pub(crate) fn unmeasured_leg_verdict() -> LegVerdict {
    LegVerdict {
        required: Vec::new(),
        per_leg: Vec::new(),
        skipped: Vec::new(),
        rollup: "ABSENT".to_string(),
    }
}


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
            "REQUIRED LEGS GREEN: {} all SUCCESS — the leg(s) whose CI path filters cover this landing had to RUN, not skip",
            if legs.is_empty() { "(none required — the `validate` rollup is the only gate)".to_string() } else { legs.join(", ") }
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
///
/// `legs` is the per-landing required set: `land-machine-pr` passes its unconditional
/// `REQUIRED_LEGS`, `maint-pr` passes `covering_required_legs(&declared)`. An EMPTY set
/// still requires the `validate` rollup to be SUCCESS — it is never "no checks at all"
/// (the empty POPULATION arm below refuses).
///
/// Returns the covering-leg `LegVerdict` on the SUCCESS path (every refusal path still
/// `bail!`s), and prints the ONE disclosure line
/// `LEG VERDICT: legs=…; leg_verdicts=…; rollup_only=…; skipped_legs=…` so the recorded
/// verdict is observable on stdout too.
pub(crate) fn await_checks(pr: &str, legs: &[&str]) -> anyhow::Result<LegVerdict> {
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
        let legs_ok = legs.iter().all(|leg| last.iter().any(|c| c.name == *leg && c.is_success()));
        let any_failed = last.iter().any(|c| {
            !c.is_success() && !c.is_skipped() && !c.is_pending() && c.status == "COMPLETED"
        });
        if aggregate_ok && legs_ok {
            assert_required_legs_ran(pr, &last, legs)?;
            let verdict = leg_verdict(&last, legs);
            println!(
                "LEG VERDICT: {}",
                verdict.attrs().iter().map(|(k, v)| format!("{}={}", k, v)).collect::<Vec<_>>().join("; ")
            );
            return Ok(verdict);
        }
        if any_failed {
            // A terminal failure is not a wait — refuse NOW with the leg detail.
            assert_required_legs_ran(pr, &last, legs).ok();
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
    let missing_legs: Vec<&str> = legs.iter().copied()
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
        // timeout — the leg had the whole window and did not run. `assert_required_legs_ran`
        // ALWAYS refuses here (a missing leg is absent or not-SUCCESS in a green
        // population), so this `?` propagates its per-leg refusal and control never
        // reaches the bail below.
        assert_required_legs_ran(pr, &last, legs)?;
    }
    anyhow::bail!(
        "REFUSED: PR #{} did not reach a green required check within the timeout ({} poll(s); validate={}; legs still not SUCCESS: {}). A pending or skipped check is not a green — wait for the run to finish and re-run (the PR is left OPEN and reused), or fix what failed. Nothing was merged.",
        pr,
        attempts,
        if aggregate_ok { "SUCCESS" } else { "not SUCCESS" },
        if missing_legs.is_empty() { "(none)".to_string() } else { missing_legs.join(", ") }
    )
}

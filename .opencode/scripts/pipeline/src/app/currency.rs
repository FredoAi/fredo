//! The root/trunk currency precondition (AC-1, #3611 / EARS R-1, R-1a, R-1b, R-1c).
//!
//! The machine builds from the LOCAL checkout it runs in, so a repo root whose
//! `HEAD` is BEHIND `origin/main` resolves a SUPERSEDED machine — and whatever
//! such a build writes (the machine-folded `## Metrics` block, an audit verdict,
//! a timeline comment) reads as current evidence even though a later machine
//! produced it. This module is the ONE predicate and the ONE guard that refuses,
//! fail-closed and by name, at every verb whose OUTPUT is machine-computed
//! evidence.
//!
//! It is a PRECONDITION, never a sync: it measures `git rev-list --count` against
//! the two refs, refuses a BEHIND or UNMEASURED root, and never fetches, aligns
//! or merges. Reaching git goes ONLY through `run_git_in` (the `git -C <dir>`
//! form) — no raw spawn and no simulated-world predicate (check-ports-seam.ps1 AC4/SM-2).

use crate::prelude::*;


/// The repo root's TRUNK currency — four MEASURED states plus the unmeasured arm.
pub(crate) enum RootTrunkCurrency {
    /// `HEAD == origin/main`.
    Current,
    /// `origin/main` is an ancestor of `HEAD` (a spec branch, or local-only commits).
    Ahead,
    /// `HEAD` is a STRICT ancestor of `origin/main` — the trap AC-1 exists for.
    Behind { ahead: u64, behind: u64, head: String, trunk: String },
    /// Neither contains the other — a spec branch whose PR is (or will be) CONFLICTING.
    Diverged { ahead: u64, behind: u64 },
    /// A probe failed or returned an unparseable value — NEVER read as `Current`.
    Unmeasured { reason: String },
}


/// The actions whose OUTPUT is machine-computed evidence. ONE table; the harness
/// drives EVERY member (a set-equality receipt over the population, G-524).
pub(crate) const CURRENCY_GUARDED_ACTIONS: &[&str] = &[
    "close-issue", "audit-record", "record-improvement", "metrics", "transition",
];


/// The harness's mutation anchor: the shipped value is `true`; the AC-1 control
/// rewrites THIS one line to `false`, observes the refusal VANISH on a planted
/// stale-root fixture, restores the file byte-for-byte, REBUILDS (the build output
/// must carry `Compiling pipeline`), and observes it return.
pub(crate) const CURRENCY_ARM_ENABLED: bool = true;


/// The per-invocation exemption: which channels of a guarded action compute no
/// machine evidence, and therefore carry no precondition.
///   `close-issue` -> exempt when `--maint` is present (the MACHINE close), or
///                    `--to-phase canceled`
///   `transition`  -> guarded ONLY when the issue's recorded phase is `planning`
///                    (the plan-assembly leg)
pub(crate) fn currency_guard_applies(a: &ActionArgs) -> bool {
    if !CURRENCY_GUARDED_ACTIONS.contains(&a.action.as_str()) {
        return false;
    }
    match a.action.as_str() {
        "close-issue" => {
            // The MACHINE close (a landed commit belonging to no spec) and the
            // cancel channel compute no plan/metric evidence.
            if a.maint.is_some() {
                return false;
            }
            if a.to_phase.as_deref() == Some("canceled") {
                return false;
            }
            true
        }
        // Only the plan-assembly leg (`planning -> implementation`) resolves a
        // SUPERSEDED machine's plan; every round-phase transition is legal on a
        // spec-branch tip (which is AHEAD of the trunk).
        "transition" => a
            .issue
            .map(|issue| matches!(recorded_phase(issue), Some(Phase::Planning)))
            .unwrap_or(false),
        _ => true,
    }
}


/// The probe pair, parameterised on the directory so the predicate has ONE
/// implementation.
///   `ahead  = git rev-list --count origin/main..HEAD`
///   `behind = git rev-list --count HEAD..origin/main`
pub(crate) fn root_trunk_currency_in(dir: &Path) -> RootTrunkCurrency {
    let ahead = match count_probe(dir, "origin/main..HEAD", "ahead") {
        Ok(n) => n,
        Err(reason) => return RootTrunkCurrency::Unmeasured { reason },
    };
    let behind = match count_probe(dir, "HEAD..origin/main", "behind") {
        Ok(n) => n,
        Err(reason) => return RootTrunkCurrency::Unmeasured { reason },
    };
    match (ahead, behind) {
        (0, 0) => RootTrunkCurrency::Current,
        (_, 0) => RootTrunkCurrency::Ahead,
        (0, _) => RootTrunkCurrency::Behind {
            ahead,
            behind,
            head: resolve_ref(dir, "HEAD"),
            trunk: resolve_ref(dir, "origin/main"),
        },
        (_, _) => RootTrunkCurrency::Diverged { ahead, behind },
    }
}


/// The predicate against the process's OWN repo root.
pub(crate) fn root_trunk_currency() -> RootTrunkCurrency {
    match project_root() {
        Ok(dir) => root_trunk_currency_in(&dir),
        Err(e) => RootTrunkCurrency::Unmeasured {
            reason: format!("cannot resolve the repo root: {}", e),
        },
    }
}


/// THE precondition. Called (after `require_actor_recording`) from each guarded
/// verb's `run`, and explicitly from `commands/metrics.rs` (which has no actor
/// gate). It refuses a BEHIND or UNMEASURED root; CURRENT, AHEAD and DIVERGED
/// proceed.
pub(crate) fn assert_root_trunk_currency(a: &ActionArgs) -> anyhow::Result<()> {
    if !CURRENCY_ARM_ENABLED {
        return Ok(());
    }
    if !currency_guard_applies(a) {
        return Ok(());
    }
    let action = a.action.as_str();
    match root_trunk_currency() {
        RootTrunkCurrency::Behind { ahead, behind, head, trunk } => {
            let msg = format!(
                "REFUSED: the repo root is BEHIND origin/main by {behind} commit(s) \
                 (HEAD {head} -> origin/main {trunk}). The machine builds from the LOCAL tree, so \
                 `--action {action}` would be resolved by a STALE machine, and whatever it writes \
                 would read as current. Remedy (orchestrator): `git fetch origin` then \
                 `git checkout -B main origin/main` \u{2014} or, on a live round, `--action align-root` \
                 to the spec tip \u{2014} then re-run this action. This is a precondition, not a sync: \
                 the machine refuses, it does not align."
            );
            let ahead_attr = ahead.to_string();
            let behind_attr = behind.to_string();
            let _ = append_event_attrs(
                a.issue.unwrap_or(0),
                "guard.fired",
                &a.actor,
                "unknown",
                "blocked",
                &msg,
                &[
                    ("guardId", "root_currency"),
                    ("guardKey", "root_behind_trunk"),
                    ("failureClass", "stale_machine_evidence"),
                    ("site", "root-currency"),
                    ("head", head.as_str()),
                    ("trunk", trunk.as_str()),
                    ("behind", behind_attr.as_str()),
                    ("ahead", ahead_attr.as_str()),
                    ("action", action),
                ],
            );
            anyhow::bail!("{}", msg);
        }
        RootTrunkCurrency::Unmeasured { reason } => {
            let msg = format!(
                "REFUSED: the repo root's trunk currency could not be MEASURED ({reason}) \
                 \u{2014} an unmeasured root currency is never read as current, so `--action {action}` \
                 is refused fail-closed. Resolve the read (check `git rev-parse HEAD` and \
                 `origin/main`) and re-run."
            );
            let _ = append_event_attrs(
                a.issue.unwrap_or(0),
                "guard.fired",
                &a.actor,
                "unknown",
                "blocked",
                &msg,
                &[
                    ("guardId", "root_currency"),
                    ("guardKey", "root_currency_unmeasured"),
                    ("failureClass", "stale_machine_evidence"),
                    ("site", "root-currency"),
                    ("action", action),
                ],
            );
            anyhow::bail!("{}", msg);
        }
        RootTrunkCurrency::Diverged { ahead, behind } => {
            // A DIVERGED root (a spec branch whose PR will be CONFLICTING) is NOT a
            // refusal — it is a legitimate round state (R-1a). The drift counts are
            // carried on the variant as data for a caller that wants to report them.
            let _ = (ahead, behind);
            Ok(())
        }
        RootTrunkCurrency::Current | RootTrunkCurrency::Ahead => Ok(()),
    }
}


/// `git rev-list --count <range>` as a number, or the reason it could not be read.
fn count_probe(dir: &Path, range: &str, label: &str) -> Result<u64, String> {
    match run_git_in(dir, &["rev-list", "--count", range]) {
        Ok(out) => out.trim().parse::<u64>().map_err(|_| {
            format!("the {label} probe (`{range}`) returned an unparseable value: {out:?}")
        }),
        Err(e) => Err(format!("the {label} probe (`{range}`) failed: {e}")),
    }
}


/// `git rev-parse <ref>` trimmed, or the empty string: the refusal names what it
/// can, and a resolution failure here does not change the MEASURED drift.
fn resolve_ref(dir: &Path, reference: &str) -> String {
    run_git_in(dir, &["rev-parse", reference])
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

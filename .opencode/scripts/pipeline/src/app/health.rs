//! The trunk-write bypass detector and the pipeline-health readings built on it.

use crate::prelude::*;


// ── Trunk-write bypass detector ──────────────────────────────────────────────
//
// **The defect this instruments.** On 2026-11-27/28 seven commits reached `main`
// as direct hand-commits — `chore(permissions):`, `docs(pipeline):`, `fix(security):`,
// `chore(pipeline):` — each with a locally-true justification ("it'll be lost",
// "it's blocking a round", "it's security"). Every one bypassed the single-writer
// discipline (principle 2), each made the NEXT spec's base staler, the root went
// non-compiling with nothing surfacing it, and `maint-pr` swept another spec's work.
// **No gate detected any of it**: `git grep` over this file found no reference to
// trunk commits at all. The pattern was the defect, not any single commit.
//
// **What this counts.** Commits reachable from the trunk whose SUBJECT is not the
// shape a squash-merged pull request produces. A squash merge replaces the branch's
// history with ONE commit, and GitHub suffixes its subject with the PR reference:
// `… (#3264)` / `Spec #3243: maintenance sync (#3265)`. A commit WITHOUT that
// suffix did not arrive through a PR — it was written onto the trunk directly.
//
// **The boundary, stated rather than implied (this detects ACCIDENT, not EVASION).**
// An author who titles their commit `docs(x): y (#1234)` makes it indistinguishable
// from a squash merge, and this detector will not see it. That is a deliberate
// design limit, *not* an overclaim: the observed failure was an agent taking a
// locally-justified shortcut, and a shortcut announces itself in a commit subject a
// human can read. An adversary who spoofs the suffix is outside this instrument's
// reach, and the compensating control for that is the permission layer — a role that
// cannot `git push` the trunk at all leaves the spoof unavailable, which is why the
// grant audit (`permissions.md` §trunk) is the primary defence and this is the
// symptom-watcher beside it.
//
// **It does NOT forbid direct commits, and must not.** A hotfix, a credential
// rotation, and a human's own deliberate change are all legitimate trunk commits,
// and a guard that cannot tell them from a bypass would be disabled the first time
// it blocked something lawful. So this predicate produces a MEASUREMENT and names
// the commits; it reddens no gate. The only two sanctioned NON-PR trunk writers the
// machine itself performs are modelled as expected shapes — see
// `trunk_commit_is_sanctioned` — and everything else is reported for a human to
// judge with the evidence in hand.
//
// **TRI-STATE (G-523).** An unreadable `git log` is `Unknown`, never `Known(0)`.
// "No bypass happened" and "I could not read the trunk" are different facts, and a
// detector that reported the second as the first would be a confident clean bill
// purchased with an empty reading — the exact G-524 failure.

/// How far back the bypass window reaches. Six hours is wide enough to catch a
/// working session's shortcuts and narrow enough that a legitimate one-off (a
/// hotfix, a rotation) does not sit in the report for days.
pub(crate) const TRUNK_BYPASS_WINDOW_HOURS: u64 = 6;


/// The expected location of the trunk's remote-tracking ref. The window is measured
/// against `origin/main` (what actually landed), never the local `main`, because the
/// serving checkout is usually on `spec/<N>` and its local `main` can lag.
pub(crate) const TRUNK_REF: &str = "origin/main";


/// `… (#1234)` — the suffix GitHub appends to a squash-merged PR's subject. Anchored
/// at end-of-line so a bare `#1234` mid-subject (an issue reference in prose) does
/// not read as a merge marker: a squash merge's reference is always the trailing
/// token. `[0-9]+` only — a `(#abc)` is not a squash merge.
pub(crate) fn subject_is_pr_squash(subject: &str) -> bool {
    let s = subject.trim_end();
    if !s.ends_with(')') { return false; }
    let Some(open) = s.rfind(" (#") else { return false; };
    let inner = &s[open + 3..s.len() - 1];
    !inner.is_empty() && inner.chars().all(|c| c.is_ascii_digit())
}


/// The machine's OWN non-PR trunk commit shapes.
///
/// `tests-commit` persists a feature suite to `main` through the Contents API — one
/// commit per file, subject `tests(<feature>): update <path>`. That is a sanctioned
/// direct trunk write (the suite must be on `main` before `spec/<N>` exists), so it
/// is modelled here rather than reported as a bypass. Matching is the exact prefix
/// the machine emits, so a hand-written `tests(x): …` is still reported: this is an
/// allowlist of the machine's own writer, not a family exemption.
pub(crate) fn trunk_commit_is_sanctioned(subject: &str) -> bool {
    let s = subject.trim_end();
    s.starts_with("tests(") && s.contains("): update ")
}


/// One trunk commit that did not arrive through a squash-merged pull request.
#[derive(Debug, Clone)]
pub(crate) struct TrunkBypassCommit {
    pub(crate) short: String,
    pub(crate) author: String,
    pub(crate) subject: String,
}


/// Count the trunk commits in the window that are NOT a squash-merged PR and NOT one
/// of the machine's sanctioned writes. See the module note above for the boundary.
///
/// A commit carrying NO subject at all (an empty `%s`, e.g. a merge commit with no
/// message) cannot be shown to be a squash merge, so it is REPORTED rather than
/// silently dropped — the fail-closed direction for a detector.
pub(crate) fn trunk_bypass_commits(hours: u64) -> Measured<Vec<TrunkBypassCommit>> {
    // A bounded `--since` window keeps the read linear, and `%h|%an|%s` is a shape
    // this machine controls end to end. Note the separator is a character that
    // cannot occur in a git author name or subject: `|` is legal in a subject, so
    // the split below takes the FIRST two fields and keeps the remainder whole
    // rather than assuming exactly three.
    let since = format!("--since={} hours ago", hours);
    let out = match run_cmd("git", &["log", TRUNK_REF, &since, "--format=%h|%an|%s"]) {
        Ok(o) => o,
        Err(e) => {
            return Measured::Unknown(format!(
                "could not read the trunk's commit log (`git log {} {}` failed): {}",
                TRUNK_REF, since, e
            ))
        }
    };
    let mut found: Vec<TrunkBypassCommit> = Vec::new();
    for line in out.lines() {
        let line = line.trim_end_matches(['\r', '\n']);
        if line.trim().is_empty() { continue; }
        let mut parts = line.splitn(3, '|');
        let short = parts.next().unwrap_or("").trim().to_string();
        let author = parts.next().unwrap_or("").trim().to_string();
        let Some(subject) = parts.next() else {
            // A line that does not carry the three fields is an UNPARSEABLE record,
            // not a clean one: report it rather than count it as compliant.
            found.push(TrunkBypassCommit {
                short: if short.is_empty() { "<unparsed>".into() } else { short },
                author,
                subject: "<unparseable log line>".into(),
            });
            continue;
        };
        // Strip a leading UTF-8 BOM: the subjects in this repo are stored with one on
        // at least one writer's path (`﻿chore(pipeline): …`), and a BOM left on the
        // front would make a squash-merge test read a clean subject as a bypass.
        let subject = subject.trim_start_matches('\u{feff}').trim().to_string();
        if subject_is_pr_squash(&subject) || trunk_commit_is_sanctioned(&subject) {
            continue;
        }
        found.push(TrunkBypassCommit { short, author, subject });
    }
    Measured::Known(found)
}

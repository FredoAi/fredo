//! Round arithmetic — which round a verdict belongs to, retry state, prior phase
//! entries, and the context-read streak.

use crate::prelude::*;


/// Count how many times the issue has previously STARTED a phase (from the event
/// log's `phase.started` events). Used to detect a retry re-entry into a phase —
/// the current transition's own `phase.started` is appended AFTER the
/// comment-posting side-effect, so a prior entry means this is a rework.
pub(crate) fn prior_phase_entries(issue: u32, phase: &str) -> u32 {
    read_issue_events(issue)
        .into_iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == phase)
        .count() as u32
}


/// Count `## Tests Runs` comments already posted on the issue in
/// the given round that carry a `Verdict:` line. Drives the G-020 guard: ONE
/// verdict-carrying comment per round (a second one is a duplicate — observed on
/// #2707 and #2717, where the tester posted two full verdicts plus per-AC posts).
pub(crate) fn count_verdict_comments_in_round(issue: u32, round: u32) -> usize {
    // Trusted-author filter (ST-4 / AC5): an untrusted `## Tests Runs` comment must
    // never count toward the G-020 dedup guard as if it were a real verdict.
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    let mut count = 0usize;
    for c in comments {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        let t = body.trim_start();
        if t.starts_with("## Tests Runs") && has_verdict_line(body) {
            // `## Tests Runs (round N)` → round N; anything else → 1.
            let r = t.lines().next().and_then(|h| {
                h.split("round").nth(1)
                    .and_then(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok())
            }).unwrap_or(1);
            if r == round { count += 1; }
        }
    }
    count
}


/// The machine-owned marker a `reconcile-verdict` post carries (an HTML comment, so
/// it never renders). It is the ONLY thing that distinguishes a sanctioned supersede
/// from a duplicate verdict — carrying it is useless outside `reconcile-verdict`,
/// which is itself role-gated, requires a reason, requires an existing verdict in the
/// round, and permits exactly ONE supersede per round.
pub(crate) const RECONCILE_MARKER: &str = "reconcile-verdict:supersedes";


/// Count `## Tests Runs` comments in the given round that were posted by the
/// `reconcile-verdict` action (a supersede of the round's earlier verdict). Drives
/// the "exactly one supersede per round" cap, so G-020 keeps its force: a round
/// holds ONE verdict plus AT MOST ONE reconciled successor — never unlimited
/// verdicts.
pub(crate) fn count_supersede_verdicts_in_round(issue: u32, round: u32) -> usize {
    let (comments, flagged) = issue_comments_partitioned(issue);
    flag_untrusted_comments(issue, &flagged);
    let mut count = 0usize;
    for c in comments {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        let t = body.trim_start();
        if !t.starts_with("## Tests Runs") || !has_verdict_line(body) {
            continue;
        }
        if !body.contains(RECONCILE_MARKER) {
            continue;
        }
        let r = t.lines().next().and_then(|h| {
            h.split("round").nth(1)
                .and_then(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok())
        }).unwrap_or(1);
        if r == round { count += 1; }
    }
    count
}


/// Consecutive `state_machine.call` (context-read) events by one actor for an
/// issue, since its last non-read state-machine activity. Any intervening event
/// by that actor (a write, transition, block, etc.) resets the streak — so an
/// agent that actually acts is never throttled; only a pure read-loop is caught.
pub(crate) fn context_read_streak(issue: u32, actor: &str) -> usize {
    let mut streak = 0usize;
    for e in read_issue_events(issue) {
        if e.actor != actor {
            continue;
        }
        if e.event_name == "state_machine.call" {
            streak += 1;
        } else {
            streak = 0;
        }
    }
    streak
}


/// The ONE round basis — everything an issue's round position derives from, read in a
/// SINGLE event-log read (ST-1 / AC3).
///
/// A round is a TESTING cycle, so the ONLY events that create one are a `testing`
/// entry and a REWORK re-entry into implementation (`from` = `testing` or
/// `post-audit`). A backward RESCOPE (`implementation -> planning -> implementation`,
/// the "loop back to Phase 2" scope-redesign leg) is a RE-PLAN of the round that is
/// already open — it creates no round and must not move any stamp.
///
/// WHY `impl_entries` is NOT a term (#3244): it counts every implementation entry, so
/// every rescope inflated it by one, monotonically, for as long as the spec lived. On
/// #3244 one rescope + one rework made `impl_entries` reach 3, so the Fix Plan stamped
/// "round 3" and the Development Summary — flushed later again — stamped "round 4", on
/// an issue whose round was 2. `testing_entries` and `rework_re_entries` are
/// rescope-blind by construction (`planning` is not a rework source).
pub(crate) struct RoundBasis {
    pub(crate) testing_entries: u32,
    pub(crate) rework_re_entries: u32,
    /// The latest failed `audit.verdict` message, from the SAME read.
    pub(crate) last_failure: String,
}


/// Read the ONE round basis for an issue (exactly ONE event-log read).
pub(crate) fn round_basis(issue: u32) -> RoundBasis {
    let events = read_issue_events(issue);
    let testing_entries = events.iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "testing")
        .count() as u32;
    let rework_re_entries = events.iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "implementation"
            && matches!(e.attributes.get("from").map(|s| s.as_str()), Some("testing") | Some("post-audit")))
        .count() as u32;
    // Most recent failed verdict = the one with the latest timestamp.
    let last_failure = events.iter()
        .filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed")
        .max_by_key(|e| e.ts.clone())
        .map(|e| e.message.clone())
        .unwrap_or_default();
    RoundBasis { testing_entries, rework_re_entries, last_failure }
}


/// The ENDING round — the round whose verdict is being posted.
///
/// `ending = max(testing, rework + 1)`. It keeps its `rework + 1` term: a
/// `post-audit -> implementation` restart opens a round by rework without a new
/// testing entry, so the ending round can be one ahead of the testing count. Both
/// terms are rescope-blind, so `ending` was correct for all three positions already.
pub(crate) fn ending_round(b: &RoundBasis) -> u32 {
    b.testing_entries.max(b.rework_re_entries + 1).max(1)
}


/// The ENTERING round — the round being started.
///
/// `entering = max(testing, rework) + 1`, NOT `rework + 1`: this flush runs BEFORE the
/// leg's own `phase.started` is appended (see the ordering note in the `transition`
/// arm — it must, or a first entry looks like a rework). At that moment the leg in
/// flight is not yet counted, so on a first rework (`testing_entries == 1`,
/// `rework_re_entries == 0`) the entered round is 2, which `rework + 1` alone would
/// report as 1. The `max(...)` keeps BOTH positions right: the flush-time position
/// (leg not yet in the log) and a later flush (leg now in the log — e.g. a
/// Development Summary flushed after the rework entry).
pub(crate) fn entering_round(b: &RoundBasis) -> u32 {
    b.testing_entries.max(b.rework_re_entries) + 1
}


/// Retry state derived from the append-only event log — never from agent self-report.
///
/// An issue is on a retry round when the audit gate has recorded one or more failed
/// verdicts (an `audit.verdict` event with outcome `failed`). `round` is 1 for the
/// first pass and increments by one per failed verdict (so a restart after one failed
/// audit is round 2). `last_failure` is the reason recorded with the most recent
/// failed verdict — the missed-AC context the restarted agents must complete.
/// ONE round authority (audit fix B1): derive the ending round (the round whose
/// verdict is being posted) and the entering round (the round being started) from a
/// SINGLE event-log read. Fix Plan + Development Summary read `entering`; Tests Runs
/// reads `ending`. This replaces the four independent formulas that diverged
/// (G-427; #3120's Fix Plans skipped round 5).
///
/// WHAT A ROUND IS (the semantic this function must implement): a round is a TESTING
/// cycle, so the ONLY events that create one are a `testing` entry and a REWORK
/// re-entry into implementation (`from` = `testing` or `post-audit`). A backward
/// RESCOPE (`implementation → planning → implementation`, the "loop back to Phase 2"
/// scope-redesign leg) is a RE-PLAN of the round that is already open — it creates no
/// round and must not move any stamp.
///
/// What follows, stated exactly because this is where it went wrong (#3244):
/// - The round basis is the `(testing, rework)` PAIR ONLY. `impl_entries` is NOT a
///   term: it counts every implementation entry, so every rescope inflated it by one,
///   monotonically, for as long as the spec lived. On #3244 one rescope + one rework
///   made `impl_entries` reach 3, so the Fix Plan stamped "round 3" and the
///   Development Summary — flushed later again — stamped "round 4", on an issue whose
///   round was 2. `testing_entries` and `rework_re_entries` are rescope-blind by
///   construction (`planning` is not a rework source), which is why `ending` was
///   correct all along and only `entering` drifted.
/// - `entering = max(testing, rework) + 1`, NOT `rework + 1`: this flush runs BEFORE
///   the leg's own `phase.started` is appended (see the ordering note in the
///   `transition` arm — it must, or a first entry looks like a rework). At that
///   moment the leg in flight is not yet counted, so on a first rework
///   (`testing_entries == 1`, `rework_re_entries == 0`) the entered round is 2, which
///   `rework + 1` alone would report as 1. The `max(...)` is what keeps BOTH positions
///   right: the flush-time position (leg not yet in the log) and a later flush
///   (leg now in the log — e.g. a Development Summary flushed after the rework entry),
///   where `testing` and `rework` have caught up.
///
/// WHAT "AGREE" MEANS: the artifacts top DIFFERENT rounds BY DESIGN — `ending` is the
/// round whose verdict is being posted, `entering` is the round being started, so on a
/// rework leg they are consecutive (round 1's verdict lands as round 2 opens). The
/// guarantee is NOT that the numbers are equal, it is that they can never disagree
/// about the SAME round: both entering artifacts (Fix Plan + Development Summary) read
/// the identical number, `ending` tops the round the verdict belongs to, and neither
/// can be inflated by a re-plan of a round that already exists — `entering` is bounded
/// by `max(testing, rework) + 1`, so it names at most the round the in-flight leg is
/// entering (the one event not yet appended). #3244 produced three numbers for one
/// round precisely because `entering` was derived from `impl_entries`, a base that
/// counts re-plans of the same round and so grew without bound.
pub(crate) fn round_authority(issue: u32) -> (u32, u32) {
    let basis = round_basis(issue);
    (ending_round(&basis), entering_round(&basis))
}


pub(crate) fn retry_state(issue: u32) -> (u32, String) {
    let basis = round_basis(issue);
    (ending_round(&basis), basis.last_failure)
}

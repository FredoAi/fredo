//! Self-improvement statistics — acceptance rate, growth slope, root-cause mix.

use crate::prelude::*;


/// Allocate the next free `### G-NNN` guardrail id by scanning the existing
/// records under `## Known Failure Modes` in
/// `docs/agentic-pipeline/playbooks/references.md`. The `record-improvement`
/// action calls this so the allocated id can be stamped on the
/// `pipeline.improvement` event (`guardrailId`) and printed for the Curator.
/// The machine does NOT author the `### G-` record — the guardrail records are
/// Curator-authored (principle 6); the Curator writes the record in the same
/// pass with the allocated id. Best-effort: returns Ok(None) when the ledger
/// cannot be read (the GitHub comment + metric event remain the durable record).
/// Never touches `AGENTS.md`/`opencode.json` (human-owned).
pub(crate) fn allocate_guardrail_id(issue: u32) -> anyhow::Result<Option<u32>> {
    let path = project_root()?.join("docs").join("agentic-pipeline").join("playbooks").join("references.md");
    let content = match std::fs::read_to_string(&path) {
        Ok(c) => c,
        Err(e) => { println!("WARNING: could not read references.md to allocate a guardrail id ({})", e); return Ok(None); }
    };
    // Find the next free G-NNN id (scan existing `### G-` headings).
    let next_id: u32 = content.lines()
        .filter_map(|l| l.trim().strip_prefix("### G-"))
        .filter_map(|rest| rest.split(':').next())
        .filter_map(|n| n.trim().parse::<u32>().ok())
        .max()
        .map(|m| m + 1)
        .unwrap_or(1);
    println!("GUARDRAIL ID ALLOCATED: G-{:03} on #{} — Curator: author the `### G-{:03}` record in references.md with this id", next_id, issue, next_id);
    Ok(Some(next_id))
}


/// A rework loop is a transition whose message indicates the source phase was
/// `testing` (i.e. `testing -> implementation`). The normal `triage ->
/// implementation` entry must NOT be counted as rework.
pub(crate) fn is_rework(e: &ReadEvent) -> bool {
    e.event_name == "transition" && e.message.contains("testing -> implementation")
}


// ── Self-improvement: "are we improving?" ────────────────────────────────────
//
// The primary honest signal: the share of shipped specs that were ACCEPTED —
// i.e. NOT later revised by a linked follow-up (`feature.revised`).
// Acceptance is the complement of the operator's revealed rejection, so the
// human reports only what went wrong; silence (no link) is acceptance-so-far.
// Reported with a Wilson interval and half-vs-half change test; raw counts are
// always emitted. Never use this as a target (Goodhart) — pair with throughput.

/// Wilson score 95% interval for a binomial proportion (closed form; safe at
/// small n where the Wald interval is unusable).
pub(crate) fn wilson_ci(successes: usize, n: usize) -> (f64, f64) {
    if n == 0 { return (0.0, 1.0); }
    let n_f = n as f64;
    let p = successes as f64 / n_f;
    let z = 1.96_f64;
    let denom = 1.0 + z * z / n_f;
    let center = (p + z * z / (2.0 * n_f)) / denom;
    let margin = z * ((p * (1.0 - p) / n_f) + (z * z / (4.0 * n_f * n_f))).sqrt() / denom;
    ((center - margin).max(0.0), (center + margin).min(1.0))
}

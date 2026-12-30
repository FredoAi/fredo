//! The phase model — the ONE `Phase` enum, its `impl`, and the transition rules
//! read from `.opencode/pipeline.json`.

use crate::prelude::*;


pub(crate) fn phase_exit_guard(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.exit_guard.clone())
        .unwrap_or_default()
}


/// The agent responsible for a phase (from pipeline.json `phases.<p>.owner`).
pub(crate) fn phase_owner(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.owner.clone())
        .unwrap_or_default()
}


/// The phase immediately before `phase` (by pipeline.json `order`), used for the
/// context block's "Previous phase" field. Returns `phase` itself at the start.
pub(crate) fn previous_phase(phase: Phase) -> Phase {
    let cfg = load_config().ok();
    let cur_order = cfg.as_ref()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.order)
        .unwrap_or(0);
    if cur_order == 0 { return phase; }
    let prev_order = cur_order - 1;
    Phase::ORDER.iter()
        .find(|p| cfg.as_ref()
            .and_then(|c| c.phases.get(p.as_str()))
            .map(|pc| pc.order == prev_order)
            .unwrap_or(false))
        .copied()
        .unwrap_or(phase)
}


pub(crate) fn is_legal_transition(from: Phase, to: Phase) -> bool {
    load_config()
        .ok()
        .and_then(|c| c.transitions.get(&format!("{}:{}", from.as_str(), to.as_str())))
        .copied()
        .unwrap_or(false)
}


/// The unique legal next phase, when exactly one transition exists from `phase`.
pub(crate) fn next_phase(phase: Phase) -> Option<Phase> {
    let cfg = load_config().ok()?;
    let mut nexts: Vec<Phase> = cfg
        .transitions
        .iter()
        .filter(|(k, &v)| v && k.starts_with(&format!("{}:", phase.as_str())))
        .filter_map(|(k, _)| k.split(':').nth(1))
        .filter_map(|s| Phase::from_str(s))
        .collect();
    if nexts.len() == 1 {
        nexts.pop()
    } else {
        None
    }
}


/// The issue's RECORDED phase (#3590): the `phase` field of the LAST `phase.started`
/// event in `.opencode/state/issues/<N>.jsonl` that `Phase::from_str` accepts, or
/// `None` when the issue has no event log or no phase anchor. The event log is the
/// SINGLE phase authority — no issue label is ever read for phase. No other event
/// kind is a phase anchor: a `transition` event carries the destination only for
/// description, and a `close-issue` canceled event records the FROM phase, so a
/// canceled issue retains its prior recorded phase.
pub(crate) fn recorded_phase(issue: u32) -> Option<Phase> {
    read_issue_events(issue)
        .iter()
        .filter(|e| e.event_name == "phase.started")
        .filter_map(|e| Phase::from_str(&e.phase))
        .next_back()
}


// ── Run profiles (#3541) ─────────────────────────────────────────────────────
//
// A run profile is a property of the ISSUE, recorded on the `create-issue` event
// (attributes `profile` / `spikeType`) — never a label, never an issue type, never
// a forked phase list. `standard` is the default and records NOTHING, so an issue
// with no recorded profile resolves to it.

/// The default run profile — an issue with no recorded `profile` attribute (or one
/// recorded as `standard`) resolves to this, and its context block stays unchanged.
pub(crate) const DEFAULT_PROFILE: &str = "standard";

/// The issue's RECORDED run profile: `(profile, spikeType)` read from the `profile`
/// / `spikeType` attributes of the LAST `create-issue` event in
/// `.opencode/state/issues/<N>.jsonl` (the same event log as `recorded_phase`).
/// Absent → (`"standard"`, `None`).
pub(crate) fn recorded_profile(issue: u32) -> (String, Option<String>) {
    read_issue_events(issue)
        .iter()
        .rev()
        .find(|e| e.event_name == "create-issue")
        .map(|e| {
            let profile = e.attributes.get("profile")
                .cloned()
                .unwrap_or_else(|| DEFAULT_PROFILE.to_string());
            let spike_type = e.attributes.get("spikeType").cloned();
            (profile, spike_type)
        })
        .unwrap_or_else(|| (DEFAULT_PROFILE.to_string(), None))
}


/// A recorded spike decision — the `spike.decided` event's outcome attributes.
pub(crate) struct SpikeDecision {
    /// The closed run outcome: `adopt` | `reject` | `inconclusive`.
    pub(crate) outcome: String,
    /// The elapsed / box / spend reading (always recorded; the gate for `inconclusive`).
    pub(crate) time_box_reading: String,
}


/// The LAST recorded `spike.decided` event's attributes, or `None` when the issue
/// has no recorded spike decision. The decision is terminal: a second `spike-decide`
/// is refused. Refusal events are named `spike-decide` (never `spike.decided`), so
/// this only ever sees a successful decision.
pub(crate) fn recorded_spike_decision(issue: u32) -> Option<SpikeDecision> {
    read_issue_events(issue)
        .iter()
        .rev()
        .find(|e| e.event_name == "spike.decided")
        .map(|e| SpikeDecision {
            outcome: e.attributes.get("outcome").cloned().unwrap_or_default(),
            time_box_reading: e.attributes.get("timeBoxReading").cloned().unwrap_or_default(),
        })
}


// ── Phase model (canonical set; data lives in pipeline.json) ─────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Phase {
    Backlog,
    Planning,
    Implementation,
    Testing,
    Audit,
    PostAudit,
    Cleanup,
    Done,
}


impl Phase {
    pub(crate) const ORDER: [Phase; 8] = [
        Phase::Backlog,
        Phase::Planning,
        Phase::Implementation,
        Phase::Testing,
        Phase::Audit,
        Phase::PostAudit,
        Phase::Cleanup,
        Phase::Done,
    ];

    pub(crate) fn as_str(&self) -> &'static str {
        match self {
            Phase::Backlog => "backlog",
            Phase::Planning => "planning",
            Phase::Implementation => "implementation",
            Phase::Testing => "testing",
            Phase::Audit => "audit",
            Phase::PostAudit => "post-audit",
            Phase::Cleanup => "cleanup",
            Phase::Done => "done",
        }
    }

    pub(crate) fn from_str(s: &str) -> Option<Phase> {
        match s {
            "backlog" => Some(Phase::Backlog),
            "planning" => Some(Phase::Planning),
            "implementation" => Some(Phase::Implementation),
            "testing" => Some(Phase::Testing),
            "audit" => Some(Phase::Audit),
            "post-audit" => Some(Phase::PostAudit),
            "cleanup" => Some(Phase::Cleanup),
            "done" => Some(Phase::Done),
            _ => None,
        }
    }
}

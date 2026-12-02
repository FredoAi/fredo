//! The phase model — the ONE `Phase` enum, its `impl`, and the transition rules
//! read from `.opencode/pipeline.json`.

use crate::prelude::*;


pub(crate) fn phase_label(phase: Phase) -> String {
    load_config()
        .ok()
        .and_then(|c| c.phases.get(phase.as_str()))
        .map(|p| p.label.clone())
        .unwrap_or_else(|| phase.as_str().to_string())
}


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


pub(crate) fn phase_from_label(label: &str) -> Option<Phase> {
    let cfg = load_config().ok()?;
    cfg.label_to_phase.get(label).and_then(|p| Phase::from_str(p))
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

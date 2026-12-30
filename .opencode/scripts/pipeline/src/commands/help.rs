//! The shipped action surface — `ACTION_SPECS`, the actor gate that enforces it,
//! and the `--action help` enumeration generated from the same table.



/// Role gate for write actions: the `--agent` arg is self-declared, so authority
/// is enforced per-action here. Read-only / non-authoritative actions allow any
/// actor. Unknown actions default to allowed (they fail later on the match arm).
///
/// The gate is sourced from `ACTION_SPECS` — the SAME table `--action help` prints,
/// so the enumerable surface and the enforced surface cannot drift apart.
pub(crate) fn actor_allowed(action: &str, actor: &str) -> bool {
    match action_spec(action) {
        Some(spec) => match spec.gate {
            ActionGate::Any => true,
            ActionGate::Roles(roles) => roles.iter().any(|r| *r == actor),
        },
        // Unknown actions are rejected by the dispatcher's match; keeping them
        // "allowed" here preserves the historical ordering of those failures.
        None => true,
    }
}


/// One shipped action and its actor gate. This is the single source of truth for
/// both enforcement (`actor_allowed`) and enumeration (`--action help`).
pub(crate) struct ActionSpec {
    pub(crate) name: &'static str,
    pub(crate) gate: ActionGate,
}


#[derive(Clone, Copy)]
pub(crate) enum ActionGate {
    /// Any (or no) `--agent` identity: reads and idempotent hygiene.
    Any,
    /// Only these self-declared actor roles may run the action.
    Roles(&'static [&'static str]),
}


pub(crate) const ACTION_SPECS: &[ActionSpec] = &[
    // `close-issue` admits TWO roles because it serves two DISJOINT channels, and the
    // action gate can only see the action: the orchestrator closes a completed SPEC
    // (`--to-phase done` from cleanup, or `canceled`); the machinist closes a LANDED
    // MACHINE EDIT (`--to-phase done --maint <commit>`, any phase, no spec gate, earned
    // by a commit on `origin/main` + a comment naming it). `close_issue_flow` enforces
    // the role/argument pairing in BOTH directions, so neither role can use the other's
    // channel — this gate is the admission, not the whole contract.
    ActionSpec { name: "context", gate: ActionGate::Any },
    ActionSpec { name: "create-issue", gate: ActionGate::Roles(&["product-owner"]) },
    ActionSpec { name: "edit-issue", gate: ActionGate::Roles(&["product-owner", "orchestrator"]) },
    ActionSpec { name: "link-revision", gate: ActionGate::Roles(&["orchestrator", "product-owner"]) },
    ActionSpec { name: "comment", gate: ActionGate::Any },
    ActionSpec { name: "post-comments", gate: ActionGate::Roles(&["orchestrator", "tester"]) },
    ActionSpec { name: "reconcile-verdict", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "record-improvement", gate: ActionGate::Roles(&["curator"]) },
    ActionSpec { name: "transition", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "block", gate: ActionGate::Roles(&["orchestrator", "developer", "tester"]) },
    ActionSpec { name: "unblock", gate: ActionGate::Roles(&["orchestrator", "developer", "tester"]) },
    ActionSpec { name: "close-issue", gate: ActionGate::Roles(&["orchestrator", "machinist"]) },
    ActionSpec { name: "create-worktree", gate: ActionGate::Roles(&["developer"]) },
    ActionSpec { name: "remove-worktree", gate: ActionGate::Roles(&["developer"]) },
    ActionSpec { name: "update-plan", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "triage-init", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "tests-commit", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "prune", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "metrics", gate: ActionGate::Any },
    ActionSpec { name: "build-identity", gate: ActionGate::Any },
    ActionSpec { name: "audit", gate: ActionGate::Any },
    ActionSpec { name: "audit-record", gate: ActionGate::Roles(&["auditor"]) },
    ActionSpec { name: "upload-evidence", gate: ActionGate::Roles(&["tester", "orchestrator"]) },
    ActionSpec { name: "health", gate: ActionGate::Any },
    ActionSpec { name: "trunk-bypass", gate: ActionGate::Any },
    ActionSpec { name: "improvement", gate: ActionGate::Any },
    ActionSpec { name: "verify", gate: ActionGate::Any },
    ActionSpec { name: "hardening-lock-open-issues", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "interaction-limit", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "close-dependabot-prs", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "set-permission", gate: ActionGate::Roles(&["machinist"]) },
    ActionSpec { name: "human.review", gate: ActionGate::Roles(&["product-owner"]) },
    ActionSpec { name: "dispatch", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "dispatch-superseded", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "dispatch-session", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "tokens", gate: ActionGate::Any },
    ActionSpec { name: "families", gate: ActionGate::Any },
    ActionSpec { name: "maint-pr-waive", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "maint-pr", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "land-machine-pr", gate: ActionGate::Roles(&["orchestrator", "machinist"]) },
    ActionSpec { name: "sync-spec-branch", gate: ActionGate::Roles(&["orchestrator"]) },
    ActionSpec { name: "align-root", gate: ActionGate::Roles(&["orchestrator"]) },
    // Spike run profile (#3541): the decision action — the orchestrator records the
    // spike's terminal outcome (`adopt` | `reject` | `inconclusive`).
    ActionSpec { name: "spike-decide", gate: ActionGate::Roles(&["orchestrator"]) },
];


pub(crate) fn action_spec(action: &str) -> Option<&'static ActionSpec> {
    ACTION_SPECS.iter().find(|s| s.name == action)
}


pub(crate) fn gate_text(gate: ActionGate) -> String {
    match gate {
        ActionGate::Any => "any".to_string(),
        ActionGate::Roles(roles) => roles.join(" | "),
    }
}


/// `--action help`: enumerate the shipped action set with each action's actor gate.
/// Requires no `--issue` — the tool can confirm its own surface instead of the
/// agent trusting a skill or reading the script (#3210 follow-up).
pub(crate) fn print_action_help() {
    println!("pipeline-state — actions (actor gate)");
    println!();
    for spec in ACTION_SPECS {
        println!("  {:<28} {}", spec.name, gate_text(spec.gate));
    }
    println!();
    println!("Usage: pipeline-state.rs --issue <N> --agent <role> --action <action> [args]");
    println!("Run without --action (plus --issue <N> --agent <role>) for the phase context block.");
}

//! The pipeline state machine — crate entry point.
//!
//! Owns the CLI surface (`parse_args`, `ActionArgs`), `main`, `log_error`, and
//! the module tree: `domain/` (the rules), `app/` (the flows), `adapters/` (the
//! outward seams), `commands/` (the verb handlers), `ports.rs` (the seam ports)
//! and `prelude` (the crate-internal import surface).

// -- module tree -----------------------------------------------------------------

mod domain {
    pub(crate) mod config;
    pub(crate) mod phase;
    pub(crate) mod guards;
    pub(crate) mod verdict;
    pub(crate) mod round;
    pub(crate) mod evidence;
    pub(crate) mod doc;
    pub(crate) mod measured;
}

mod app {
    pub(crate) mod transitions;
    pub(crate) mod branches;
    pub(crate) mod comments;
    pub(crate) mod currency;
    pub(crate) mod issues;
    pub(crate) mod worktree;
    pub(crate) mod landing;
    pub(crate) mod checks;
    pub(crate) mod root_lease;
    pub(crate) mod measured;
    pub(crate) mod dispatch;
    pub(crate) mod tokens;
    pub(crate) mod families;
    pub(crate) mod final_kpi;
    pub(crate) mod metrics;
    pub(crate) mod audit;
    pub(crate) mod verify;
    pub(crate) mod health;
    pub(crate) mod improvement;
    pub(crate) mod actor_gate;
    pub(crate) mod verb_flows;
    pub(crate) mod upload;
}

/// The build identity — ONE implementation of the value/sentinel grammar and the
/// `git` argv, `#[path]`-included by `build.rs` as well (see the file header). The
/// crate half reads the value `build.rs` stamped at build time; nothing here
/// resolves anything at runtime.
mod build_identity;

mod adapters;

mod commands;

pub(crate) mod ports;

// -- prelude ---------------------------------------------------------------------
//
// The crate-internal import surface. The machine was ONE compilation unit, so every
// item was in scope everywhere; each module file states `use crate::prelude::*` and
// this module is where those globs are enumerated. Keeping them in ONE place means a
// concern that moves between files needs no import churn at its call sites.
pub(crate) mod prelude {
    pub(crate) use std::collections::{BTreeMap, HashMap, HashSet};
    pub(crate) use std::env;
    pub(crate) use std::path::{Path, PathBuf};
    pub(crate) use std::process::Command;
    pub(crate) use std::sync::{Mutex, OnceLock};

    pub(crate) use serde::{Deserialize, Serialize};
    pub(crate) use base64::Engine as _;

    // The build identity: `IDENTITY_KEY` + `embedded()` for every writer, so the
    // stamp's key and its value have ONE spelling in the crate.
    pub(crate) use crate::build_identity::*;

    pub(crate) use crate::domain::config::*;
    pub(crate) use crate::domain::phase::*;
    pub(crate) use crate::domain::guards::*;
    pub(crate) use crate::domain::verdict::*;
    pub(crate) use crate::domain::round::*;
    pub(crate) use crate::domain::evidence::*;
    pub(crate) use crate::domain::doc::*;
    pub(crate) use crate::domain::measured::*;
    pub(crate) use crate::app::transitions::*;
    pub(crate) use crate::app::branches::*;
    pub(crate) use crate::app::comments::*;
    pub(crate) use crate::app::currency::*;
    pub(crate) use crate::app::issues::*;
    pub(crate) use crate::app::worktree::*;
    pub(crate) use crate::app::landing::*;
    pub(crate) use crate::app::checks::*;
    pub(crate) use crate::app::root_lease::*;
    pub(crate) use crate::app::measured::*;
    pub(crate) use crate::app::dispatch::*;
    pub(crate) use crate::app::tokens::*;
    pub(crate) use crate::app::families::*;
    // The machine-computed `## Final Status` KPI block (#3593): the module NAME is
    // re-exported (not globbed) so the one fold site calls
    // `final_kpi::final_kpi_block(issue, &export)` by its explicit path.
    pub(crate) use crate::app::final_kpi;
    pub(crate) use crate::app::metrics::*;
    pub(crate) use crate::app::audit::*;
    pub(crate) use crate::app::verify::*;
    pub(crate) use crate::app::health::*;
    pub(crate) use crate::app::improvement::*;
    pub(crate) use crate::app::actor_gate::*;
    pub(crate) use crate::adapters::gh_cli::*;
    pub(crate) use crate::adapters::git_cli::*;
    pub(crate) use crate::adapters::fs_workspace::*;
    pub(crate) use crate::adapters::clock::*;
    pub(crate) use crate::adapters::mock::github::*;
    pub(crate) use crate::adapters::mock::git::*;
    pub(crate) use crate::adapters::*;
    pub(crate) use crate::commands::help::*;
    pub(crate) use crate::commands::context::*;
    pub(crate) use crate::commands::set_permission::*;
    pub(crate) use crate::commands::maint_pr::*;
    pub(crate) use crate::commands::land_machine_pr::*;
    pub(crate) use crate::commands::metrics::*;
    pub(crate) use crate::commands::audit::*;
    pub(crate) use crate::commands::trunk_bypass::*;
    // The four KPIs (#3365): only what the `health` verb consumes is re-exported, so
    // a name added to `kpi` cannot silently collide with the rest of the prelude.
    pub(crate) use crate::commands::kpi::{
        HumanIntervention, InterventionComponent, Latency, PassK, ToolCallAccuracy, requested_k,
    };
    pub(crate) use crate::commands::run_action::*;
    pub(crate) use crate::commands::triage_init::*;
    pub(crate) use crate::commands::tests_commit::*;
    pub(crate) use crate::commands::*;
    pub(crate) use crate::ports::*;

    // NOTE: every simulated-world item is reached by its explicit
    // `crate::adapters::mock::…` path (the prelude deliberately does not glob the
    // mock module: its `serving_record` shares its name with the real one in
    // `domain/evidence.rs`).
    pub(crate) use crate::adapters::resolve_root as workspace_root;

    pub(crate) use crate::{ActionArgs};
}

use crate::prelude::*;


/// Context-read loop guard (hardening after #2694): a triage planner spun on the
/// `context` command 177 times in ~2 minutes without producing any plan content.
/// An agent reads its context once at wake and then works; a streak of this many
/// consecutive `state_machine.call` reads with no intervening state-machine
/// activity means the agent is looping, not working. The `context` action refuses
/// the read once the streak reaches the limit, with a directive to stop and act.
///
/// The limit MUST exceed the largest same-role PARALLEL dispatch wave: a wave of N
/// agents of one role each begins with one context read, and no write event exists
/// until the first of them acts — so N consecutive reads accumulate and a limit ≤ N
/// falsely blocks the (N)th agent. Observed #2893 wave 1: the 4th concurrent
/// developer was blocked at limit 3; staffing runs up to `ceil(points/5)` (=6)
/// developers, so the limit is set above that ceiling. A genuine loop still trips
/// the guard quickly (the refusal is recorded and resets the streak).
pub(crate) const CONTEXT_READ_STREAK_LIMIT: usize = 8;


pub(crate) struct ActionArgs {
    pub(crate) issue: Option<u32>,
    pub(crate) actor: String,
    pub(crate) action: String,
    pub(crate) to_phase: Option<String>,
    pub(crate) body_file: Option<String>,
    pub(crate) title: Option<String>,
    /// `land-machine-pr --path <repo-relative>` (REPEATABLE): the DECLARED staging
    /// set — the only paths a machine landing may carry. Repeated, not comma-joined,
    /// so a path containing a comma or a space needs no quoting convention.
    pub(crate) paths: Vec<String>,
    pub(crate) issue_type: Option<String>,
    /// `create-issue --area <slug>` (#3591): the ONE classification area, a BARE
    /// slug (`pipeline`, not `area:pipeline`). Required on every create; validated
    /// against `pipeline.json`'s `labels.areas` in config order.
    pub(crate) area: Option<String>,
    /// `create-issue --feature-label <slug>` (REPEATABLE, #3591): the feature
    /// family/families this item belongs to, BARE slugs. Distinct from
    /// `--feature` (bound below to `tests-commit`'s suite folder name).
    pub(crate) feature_labels: Vec<String>,
    pub(crate) prefix: Option<String>,
    pub(crate) reason: Option<String>,
    pub(crate) verdict: Option<String>,
    pub(crate) section: Option<String>,
    pub(crate) worktree_path: Option<String>,
    pub(crate) image: Option<String>,
    pub(crate) feature: Option<String>,
    /// `set-permission` target agent (the role whose sandbox is edited). Distinct
    /// from `--agent` (the calling actor) — the SI edits another agent's rules.
    pub(crate) role: Option<String>,
    /// `set-permission` V2 permission action (`shell`, `edit`, `skill`,
    /// `subagent`, ...). V1 aliases `bash`/`task`/`write` are accepted.
    pub(crate) tool: Option<String>,
    /// `set-permission` V2 rule resource (the value matched by the action). With
    /// no pattern, a set uses `*` and a remove drops every rule for the action.
    pub(crate) pattern: Option<String>,
    /// `set-permission` decision (`allow` | `ask` | `deny` | `remove`).
    pub(crate) decision: Option<String>,
    /// `set-permission` override for the config path (tests/bootstrap target a
    /// scratch copy); defaults to `<repo>/opencode.json`.
    pub(crate) config_file: Option<String>,
    pub(crate) all: bool,
    pub(crate) json: bool,
    /// `prune --remote`: also delete `origin/spec/<N>` branches for CLOSED specs.
    pub(crate) remote: bool,
    pub(crate) ghargs: Option<String>,
    pub(crate) gitargs: Option<String>,
    pub(crate) branch: Option<String>,
    pub(crate) commits: Option<u64>,
    /// `trunk-bypass --hours <N>`: the window the bypass detector measures over
    /// (defaults to `TRUNK_BYPASS_WINDOW_HOURS`). Zero is refused — a window of no
    /// time is not a reading.
    pub(crate) hours: Option<u64>,
    pub(crate) root_cause: Option<String>,
    /// `transition --human-authorized` (SI hardening): a binding human directive
    /// may add scope to a feature whose testing entry was aborted before any
    /// tester verdict, requiring the dev work to precede testing. The normal
    /// rework exit (a tester FAIL verdict) cannot exist yet, so the standard
    /// `has_evidence` guard would strand the directive. This flag — valid ONLY
    /// for `testing -> implementation`, and ONLY with a non-empty `--reason` —
    /// bypasses that one exit guard and records a `human.authorization` event.
    pub(crate) human_authorized: bool,
    /// `transition --authorization-ref <url|comment-id>` (H3): the recorded human
    /// directive that authorizes a pre-verdict rework. Required with
    /// `--human-authorized` so the bypass is traceable, not self-asserted.
    pub(crate) authorization_ref: Option<String>,
    /// `create-worktree --force-clean` (H3): permits sweeping a NON-EMPTY leftover
    /// dir that has no `.git` marker (disposable scratch only).
    pub(crate) force_clean: bool,
    /// `create-issue --revises <N>` / `link-revision --revises <N>`: the prior
    /// feature this new issue revises. Recorded on the new issue's log as a
    /// `feature.revised` event (attrs `revises`, `intent`) and as the `revises`
    /// attribute of the `create-issue` event (`none` when absent) so linkage
    /// coverage is measurable. The link is stored FORWARD — the revised issue is
    /// never reopened or kept open.
    pub(crate) revises: Option<u32>,
    /// `create-issue --intent fix|enhancement`: why the revision exists
    /// (a `fix` is a rejection of the prior feature; `enhancement` is healthy
    /// evolution). Only meaningful together with `--revises`.
    pub(crate) intent: Option<String>,
    /// `dispatch --target <sha>`: the commit the dispatched role was told to read.
    /// Defaults to the resolved spec-branch tip; recorded so a moved tip is a
    /// REPORTED fact rather than an ambiguous silence (#3201).
    pub(crate) target: Option<String>,
    /// `dispatch --stream <label>` / `dispatch-session --stream <label>` /
    /// `dispatch-superseded --stream <label>` (#3613): the dispatch STREAM — the
    /// record's second key beside `role`, so two concurrent dispatches of one role
    /// are two records (`.opencode/tmp/<issue>/dispatch-<role>.<stream>.json`)
    /// instead of one overwritten one. Grammar `^[a-z0-9][a-z0-9-]{0,31}$`; absent
    /// records the `default` stream. A dispatch-only flag — `stream_argv` refuses it
    /// on every other action BY NAME.
    pub(crate) stream: Option<String>,
    /// `dispatch --session-id <id>` / `dispatch-session --session-id <id>` (#3361):
    /// the session the dispatch started — the join key to `telemetry_spans.session_id`.
    /// The three reserved literals (`legacy`/`unattributed`/`pending`) are REFUSED.
    pub(crate) session_id: Option<String>,
    /// `dispatch-session --unattributed` (#3361): settle the record as a NAMED absence
    /// (requires `--reason`) instead of a session id.
    pub(crate) unattributed: bool,
    /// `human.review` operator note (`--note`) recorded on the event.
    pub(crate) note: Option<String>,    /// `human.review` reviewer identity (`--reviewer`) recorded on the event.
    pub(crate) reviewer: Option<String>,
    /// `close-issue --maint <commit>` (the MACHINE close): the DECLARED landing commit
    /// a machine edit is closed on. It belongs to no spec, so it must not ride a spec's
    /// gate — but `done` is never earned by a role's assertion: the commit must be
    /// reachable from `origin/main` AND a posted landing-evidence comment must name it.
    /// Consumed by `close-issue` only; the menu validator refuses it elsewhere.
    pub(crate) maint: Option<String>,
    /// `metrics --by-build` (R-5/AC5): segment the read by the build identity each
    /// event carries. Owned by this file for the whole spec — the READ BODY lives
    /// in `commands/metrics.rs`; the argv surface lives here with every other flag.
    pub(crate) by_build: bool,
    /// `metrics --by-build --since <rfc3339>` (R-5/AC5): the window start. Defaults
    /// to 720h before now; the RESOLVED window is what the read prints.
    pub(crate) since: Option<String>,
    /// `health --k <N>` (#3365 ST-2): the pass^k queue depth. Kept as the RAW string
    /// so a malformed value is refused BY NAME at validation instead of silently
    /// parsing to `None` (a defaulted `--k abc` is an accepted-and-discarded flag).
    /// Validated `1..=20` and refused on every action other than `health`.
    pub(crate) k: Option<String>,
    /// `--token-export <path>` (`families` and `close-issue`) (#3592; `close-issue`
    /// added by #3593): the optional Recipe 18f export — a bare JSON array of
    /// per-session token figures. Consumed by the verbs in
    /// `commands::families::TOKEN_EXPORT_VERBS` ONLY; supplied to any other verb it
    /// is REFUSED BY NAME (`token_export_argv`), because a flag accepted and
    /// discarded would let a caller believe it had supplied the token input.
    pub(crate) token_export: Option<String>,
    /// `record-improvement --family-pass <family-key>` (#3596 ST-5 / AC3): the
    /// BATCHED family pass — the Curator records ONE improvement over a whole
    /// feature family: ONE `### G-NNN` id, ONE `## Pipeline Improvement` comment on
    /// the family's HOME member, and ONE `pipeline.improvement` event per addressed
    /// member (each stamped the ONE shared `guardrailId` plus `familyKey` /
    /// `familyPass`). It is a `record-improvement`-only flag — the SAME action, not
    /// a second one (`commands/kpi.rs` keeps ONE spelling) — so supplied to any
    /// other verb it is REFUSED BY NAME (`family_pass_argv`).
    pub(crate) family_pass: Option<String>,
    /// `create-issue --profile <standard|spike>` (#3541): the run-profile activation
    /// key. Optional, default `standard`; a `spike` create records attribute
    /// `profile=spike` on the `create-issue` event, a standard create records nothing.
    pub(crate) profile: Option<String>,
    /// `create-issue --spike-type <ux|technical|code>` (#3541): the investigation
    /// type; REQUIRED iff `--profile spike`, refused otherwise, recorded as attribute
    /// `spikeType` on the same `create-issue` event.
    pub(crate) spike_type: Option<String>,
    /// `spike-decide --outcome adopt|reject|inconclusive` (#3541): the closed spike
    /// run-outcome vocabulary (from `pipeline.json` `profiles.spike.outcomes`).
    pub(crate) outcome: Option<String>,
    /// `spike-decide --rationale <text>` (#3541): the decision rationale.
    pub(crate) rationale: Option<String>,
    /// `spike-decide --revisit-trigger <condition or date>` (#3541): the condition or
    /// date that reopens the question.
    pub(crate) revisit_trigger: Option<String>,
    /// `spike-decide --time-box-reading <elapsed / box / spend>` (#3541): the recorded
    /// time-box reading (always required; the gate for an `inconclusive` outcome).
    pub(crate) time_box_reading: Option<String>,
    /// `spike-decide --follow-up <#id>[,<#id>...]|none` (#3541): REQUIRED for `adopt`
    /// (the literal `none` or existing issue ids); refused for `reject`/`inconclusive`
    /// when it names issue ids.
    pub(crate) follow_up: Option<String>,
}


// ── CLI ──────────────────────────────────────────────────────────────────────

pub(crate) fn parse_args() -> ActionArgs {
    let args: Vec<String> = env::args().skip(1).collect();
    let val = |name: &str| -> Option<String> {
        args.windows(2).find_map(|w| if w[0] == name { Some(w[1].clone()) } else { None })
    };
    // Every occurrence, in order — for a REPEATABLE argument (`--path`). `val` returns
    // only the first, so a declared set would silently shrink to one path.
    let vals = |name: &str| -> Vec<String> {
        args.windows(2).filter(|w| w[0] == name).map(|w| w[1].clone()).collect()
    };
    let issue: Option<u32> = val("--issue").and_then(|s| s.parse().ok());
    let actor = val("--agent").unwrap_or_else(|| "unknown".into());
    let action = val("--action").unwrap_or_else(|| "context".into());
    ActionArgs {
        issue,
        actor,
        action,
        to_phase: val("--to-phase").or_else(|| val("--phase")),
        body_file: val("--body-file"),
        title: val("--title"),
        paths: vals("--path"),
        issue_type: val("--issue-type"),
        area: val("--area"),
        feature_labels: vals("--feature-label"),
        prefix: val("--prefix"),
        reason: val("--reason"),
        verdict: val("--verdict"),
        root_cause: val("--root-cause"),
        section: val("--section"),
        worktree_path: val("--worktree-path"),
        image: val("--image"),
        feature: val("--feature"),
        target: val("--target"),
        stream: val("--stream"),
        session_id: val("--session-id"),
        unattributed: args.iter().any(|a| a == "--unattributed"),
        role: val("--role"),
        tool: val("--tool"),
        pattern: val("--pattern"),
        decision: val("--decision"),
        config_file: val("--config-file"),
        all: args.iter().any(|a| a == "--all"),
        json: args.iter().any(|a| a == "--json"),
        remote: args.iter().any(|a| a == "--remote"),
        ghargs: val("--ghargs"),
        gitargs: val("--gitargs"),
        branch: val("--branch"),
        commits: val("--commits").and_then(|s| s.parse().ok()),
        hours: val("--hours").and_then(|s| s.parse().ok()),
        human_authorized: args.iter().any(|a| a == "--human-authorized"),
        authorization_ref: val("--authorization-ref"),
        force_clean: args.iter().any(|a| a == "--force-clean"),
        revises: val("--revises").and_then(|s| s.parse().ok()),
        intent: val("--intent"),
        note: val("--note"),
        reviewer: val("--reviewer"),
        maint: val("--maint"),
        by_build: args.iter().any(|a| a == "--by-build"),
        since: val("--since"),
        k: val("--k"),
        token_export: val("--token-export"),
        family_pass: val("--family-pass"),
        profile: val("--profile"),
        spike_type: val("--spike-type"),
        outcome: val("--outcome"),
        rationale: val("--rationale"),
        revisit_trigger: val("--revisit-trigger"),
        time_box_reading: val("--time-box-reading"),
        follow_up: val("--follow-up"),
    }
}


pub(crate) fn main() {
    let raw = env::args().any(|a| a == "--raw");
    let a = parse_args();
    // `--action help` (and a bare `--help`) enumerate the shipped action set with
    // each action's actor gate — no `--issue` required. The listing is generated
    // from `ACTION_SPECS`, the same table `actor_allowed` enforces, so it cannot
    // drift from the real surface.
    let wants_help = a.action == "help" || env::args().any(|x| x == "--help" || x == "-h");
    // H1: the mock-repo passthrough verbs are test-harness plumbing, not a
    // production surface. They are accepted ONLY under FREDO_MOCK_GH=1; otherwise
    // they are unknown actions (removed from the shipped action set).
    let is_mock_verb = matches!(a.action.as_str(), "mock-gh" | "mock-git" | "mock-commit");
    // The `--by-build` read's argv is validated HERE, at the entry point that owns
    // the CLI surface, so the read itself never has to defend against a malformed
    // window: a `--since` that is not RFC 3339 would otherwise be silently coerced
    // into the default window and printed as a real measurement of a window nobody
    // asked for. The READ BODY is `commands/metrics.rs`.
    let result = if wants_help {
        print_action_help();
        Ok(())
    } else if is_mock_verb && !crate::adapters::mock::mock_mode() {
        Err(anyhow::anyhow!("unknown action: {}", a.action))
    } else if let Err(e) = by_build_argv(&a) {
        Err(e)
    } else if let Err(e) = k_argv(&a) {
        Err(e)
    } else if let Err(e) = maint_argv(&a) {
        Err(e)
    } else if let Err(e) = token_export_argv(&a) {
        Err(e)
    } else if let Err(e) = family_pass_argv(&a) {
        Err(e)
    } else if let Err(e) = stream_argv(&a) {
        Err(e)
    } else {
        match a.action.as_str() {
        "context" => {
            match a.issue {
                Some(i) => {
                    // Context-read loop guard (#2694 hardening): an agent that reads
                    // its context this many times in a row without any intervening
                    // state-machine action is looping, not working. Refuse the read
                    // with a directive so the agent stops and acts (or reports) —
                    // the streak resets on the blocked event, so a legitimate agent
                    // that was genuinely waiting for something can proceed after
                    // the refusal; a true loop is broken immediately.
                    let streak = context_read_streak(i, &a.actor);
                    if streak >= CONTEXT_READ_STREAK_LIMIT {
                        match current_phase(i) {
                            Ok(phase) => {
                                let _ = append_event(i, "context", &a.actor, phase.as_str(), "blocked",
                                    &format!("context read streak {} reached the loop guard (limit {})", streak, CONTEXT_READ_STREAK_LIMIT));
                                println!(
                                    "BLOCKED: you have read your context {} times in a row without acting (limit {}). \
STOP re-reading context — your phase, validation and handoff were in the first read. \
Do your work (research + edit your own `## <Agent>` section of the A2A file), then return to the orchestrator. \
If you are blocked on missing context, report the gap instead of re-reading.",
                                    streak, CONTEXT_READ_STREAK_LIMIT
                                );
                                Ok(())
                            }
                            Err(e) => Err(e),
                        }
                    } else {
                        print_context(i, &a.actor, raw)
                    }
                }
                None => Err(anyhow::anyhow!("--issue <N> is required for action context")),
            }
        }
        // Mock-repo passthroughs: the validation harness drives the mock store
        // with gh-shaped args (`--ghargs "issue view 5 --json state"`) and
        // git-shaped args (`--gitargs "ls-tree ..."`), so its assertions hit the
        // same local store the machine writes to. `mock-commit` simulates a
        // developer push by bumping a spec branch's ahead-count.
        "mock-gh" => {
            let raw = a.ghargs.as_deref().unwrap_or("");
            let parts: Vec<&str> = raw.split_whitespace().collect();
            match mock_gh(&parts) {
                Ok(s) => { println!("{}", s); Ok(()) }
                Err(e) => Err(e),
            }
        }
        "mock-git" => {
            let raw = a.gitargs.as_deref().unwrap_or("");
            let parts: Vec<&str> = raw.split_whitespace().collect();
            match mock_git(&parts) {
                Ok(s) => { if !s.is_empty() { println!("{}", s); } Ok(()) }
                Err(e) => Err(e),
            }
        }
        "mock-commit" => {
            match a.branch.as_deref() {
                Some(branch) => {
                    let count = a.commits.unwrap_or(1);
                    match mock_set_commits_ahead(branch, count) {
                        Ok(()) => {
                            println!("MOCK COMMIT: {} -> {} commits ahead", branch, count);
                            Ok(())
                        }
                        Err(e) => Err(e),
                    }
                }
                None => Err(anyhow::anyhow!("mock-commit requires --branch")),
            }
        }
            _ => run_action(&a),
        }
    };
    if let Err(e) = result {
        // Fold-in of pipeline-log.rs: record the failure for observability AND as
        // a per-issue metric event so the metrics/health reads can see failure
        // rates per phase/agent (the script-errors log is the raw error detail).
        let _ = log_error("pipeline-state", &e.to_string(), a.issue);
        if let Some(issue) = a.issue {
            let _ = append_event_attrs(issue, "state_machine.failure", &a.actor, "unknown", "failure",
                &e.to_string(), &[("action", &a.action)]);
        }
        eprintln!("ERROR: {}", e);
        std::process::exit(1);
    }
}


/// Validate the `--by-build` read's argv pair at the entry point. `main.rs` owns the
/// CLI surface, so the read body never has to defend against a malformed window.
fn by_build_argv(a: &ActionArgs) -> anyhow::Result<()> {
    if !a.by_build {
        return Ok(());
    }
    if let Some(since) = a.since.as_deref() {
        chrono::DateTime::parse_from_rfc3339(since).map_err(|e| anyhow::anyhow!(
            "--since must be an RFC 3339 timestamp (got {:?}): {}", since, e
        ))?;
    }
    Ok(())
}


/// Validate `--k` at the entry point that owns the CLI surface (#3365 ST-2).
///
/// `--k` is a **`health`-only** flag. Supplied to any other verb it is REFUSED by
/// name — naming both `--k` and the verb — because a flag that is accepted and
/// discarded is the trap the next reader falls into, and a silent CLAMP fabricates a
/// population. Supplied to `health` its value is validated here (by name, `1..=20`),
/// so the read body never has to defend against a malformed queue depth.
fn k_argv(a: &ActionArgs) -> anyhow::Result<()> {
    let Some(raw) = a.k.as_deref() else { return Ok(()) };
    if a.action != "health" {
        anyhow::bail!(
            "--k is a `health`-only flag: it was supplied with action `{}`, which does not consume it \
             (an accepted-and-discarded flag is a fabricated population)",
            a.action
        );
    }
    crate::commands::kpi::parse_k(raw)?;
    Ok(())
}


/// Validate `--maint` at the entry point that owns the CLI surface.
///
/// It is a **`close-issue`-only** flag: the landed commit a machine edit is closed on.
/// Supplied to any other verb it is REFUSED by name, because an accepted-and-discarded
/// flag would let a caller believe it had DECLARED a landing commit when the verb never
/// read it — the same fabricated-evidence shape `--k` refuses.
fn maint_argv(a: &ActionArgs) -> anyhow::Result<()> {
    if a.maint.is_some() && a.action != "close-issue" {
        anyhow::bail!(
            "--maint is a `close-issue`-only flag (the landed-commit proof for a machine close): \
             it was supplied with action `{}`, which does not consume it",
            a.action
        );
    }
    Ok(())
}


/// Validate `--token-export` at the entry point that owns the CLI surface (#3592).
///
/// It is consumed by the verbs in [`crate::commands::families::TOKEN_EXPORT_VERBS`]
/// (`families` and `close-issue` today). Supplied to any other verb it is REFUSED
/// BY NAME — naming
/// both the flag, the allowed verbs and the offending verb — because an
/// accepted-and-discarded flag is the trap the same `--k`/`--maint` shapes refuse.
/// This runs in `main` BEFORE `run_action`, so it can never be shadowed by a
/// verb-body check on the same command line.
fn token_export_argv(a: &ActionArgs) -> anyhow::Result<()> {
    if a.token_export.is_none() {
        return Ok(());
    }
    let verbs = crate::commands::families::TOKEN_EXPORT_VERBS;
    if !verbs.contains(&a.action.as_str()) {
        let allowed: Vec<String> = verbs.iter().map(|v| format!("{:?}", v)).collect();
        anyhow::bail!(
            "--token-export is a {}-only flag (the Recipe 18f export consumed by that verb): \
             it was supplied with action `{}`, which does not consume it",
            allowed.join(", "),
            a.action
        );
    }
    Ok(())
}


/// Validate `--family-pass` at the entry point that owns the CLI surface (#3596
/// ST-5 / AC3).
///
/// It is a **`record-improvement`-only** flag (the batched family pass — the SAME
/// action, never a second one). Supplied to any other verb it is REFUSED BY NAME,
/// because an accepted-and-discarded flag would let a caller believe it had asked
/// for a batched pass when the verb never read it — the same fabricated-input
/// shape `--k` / `--maint` / `--token-export` refuse. This runs in `main` BEFORE
/// `run_action`, so a verb-body check can never shadow it.
fn family_pass_argv(a: &ActionArgs) -> anyhow::Result<()> {
    if a.family_pass.is_some() && a.action != "record-improvement" {
        anyhow::bail!(
            "--family-pass is a `record-improvement`-only flag (the batched family pass — ONE \
             allocated `### G-NNN` id, ONE `## Pipeline Improvement` comment on the family's home \
             member, ONE `pipeline.improvement` event per addressed member): it was supplied with \
             action `{}`, which does not consume it",
            a.action
        );
    }
    Ok(())
}


/// The actions that consume `--stream` (#3613): the three dispatch WRITE verbs — the
/// only places a `(role, stream)` record key is written or superseded.
pub(crate) const STREAM_VERBS: [&str; 3] = ["dispatch", "dispatch-session", "dispatch-superseded"];


/// Validate `--stream` at the entry point that owns the CLI surface (#3613).
///
/// `--stream <label>` is a **dispatch-only** flag: consumed by `dispatch`,
/// `dispatch-session` and `dispatch-superseded` (the `(role, stream)` record key).
/// Supplied to any other verb it is REFUSED by name — naming both `--stream` and the
/// offending verb — because an accepted-and-discarded flag is the trap the `--k` /
/// `--maint` / `--token-export` / `--family-pass` shapes refuse. Supplied to a
/// dispatch verb its value is validated here (`^[a-z0-9][a-z0-9-]{0,31}$`) so no
/// unvalidated label ever reaches a filename or a join column.
fn stream_argv(a: &ActionArgs) -> anyhow::Result<()> {
    let Some(raw) = a.stream.as_deref() else { return Ok(()) };
    if !STREAM_VERBS.contains(&a.action.as_str()) {
        anyhow::bail!(
            "--stream is a dispatch-only flag (the `(role, stream)` record key, consumed by \
             `dispatch`, `dispatch-session` and `dispatch-superseded`): it was supplied with \
             action `{}`, which does not consume it",
            a.action
        );
    }
    crate::app::dispatch::validated_stream(raw)?;
    Ok(())
}


/// Append an error line to .opencode/state/script-errors.jsonl (cross-platform).
pub(crate) fn log_error(source: &str, message: &str, issue: Option<u32>) -> anyhow::Result<()> {
    let st_dir = state_dir()?;
    std::fs::create_dir_all(&st_dir)?;
    let log_file = st_dir.join("script-errors.jsonl");
    let entry = serde_json::json!({
        "timestamp": ports().clock.now_rfc3339(),
        "source": source,
        "message": message,
        "issue": issue.map(|i| i.to_string()).unwrap_or_default(),
    });
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&log_file)?;
    // Single-buffer append — same atomicity rationale as `append_event_attrs`
    // (a `writeln!` is two syscalls; two concurrent invocations tore a line on
    // #2745). One `write_all` of record + newline keeps a concurrent append
    // atomic at the syscall level.
    f.write_all(format!("{}\n", serde_json::to_string(&entry)?).as_bytes())?;
    Ok(())
}

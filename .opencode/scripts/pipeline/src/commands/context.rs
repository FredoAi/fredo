//! The context block — what an agent is told at wake, and the orchestrator's
//! orchestration snapshot.

use crate::prelude::*;


// ── Context block ────────────────────────────────────────────────────────────

/// Read-only operational snapshot for the orchestrator context
/// block: the linked plan, work items, A2A file, spec branch, and open blockers.
/// Best-effort — every field falls back to a safe default if the underlying
/// read fails, so the context block always renders.
pub(crate) fn orchestration_snapshot(issue: u32) -> serde_json::Value {
    let plan = find_impl_plan(issue);
    // Spec-branch work indicator: commits on the spec branch not on main (>0 =
    // implementation progress). This is the field whose VALUE contradicted the
    // gate live on #3241 (`Spec branch ahead: 3` beside a "developer must push"
    // refusal), so it must not report an UNMEASURED value as a confident `0`
    // either — it renders `unknown` instead, which is a read, not a decision.
    let spec_ahead = match spec_branch_ahead(issue) {
        Measured::Known(n) => serde_json::json!(n),
        Measured::Unknown(why) => serde_json::json!(format!("unknown ({})", why)),
    };
    // Whether the tester has posted an Evidence comment (single-issue model: the
    // evidence lands on the feature issue; the legacy plan issue is a fallback).
    let evidence_on_plan = get_issue_comments(issue)
        .into_iter()
        .chain(plan.map(|p| get_issue_comments(p)).unwrap_or_default())
        .any(|b| { let t = b.trim_start(); t.starts_with("## Tests Runs") });
    let a2a = triage_a2a_path(issue)
        .ok()
        .filter(|p| p.exists())
        .map(|p| p.display().to_string())
        .unwrap_or_else(|| "none".into());
    let spec_present = run_gh(&["pr", "list", "--head", &format!("spec/{}", issue), "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| !a.is_empty()))
        .unwrap_or(false);
    let blockers = run_gh(&["issue", "list", "--state", "open", "--label", "blocked", "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| a.len()))
        .unwrap_or(0);
    serde_json::json!({
        "impl_plan": "feature-issue-comment".to_string(),
        "spec_branch_ahead": spec_ahead,
        "evidence_on_plan": evidence_on_plan,
        "a2a_file": a2a,
        "spec_branch": if spec_present { format!("spec/{}", issue) } else { "absent".to_string() },
        "open_blocked_issues": blockers,
    })
}


pub(crate) fn print_context(issue: u32, actor: &str, raw: bool) -> anyhow::Result<()> {
    let phase = current_phase(issue)?;
    let (ok, reason) = entry_ok(phase, issue)?;
    let validation = if ok { "passed".to_string() } else { format!("BLOCKED: {}", reason) };
    let goals = phase_exit_guard(phase);
    let owner = phase_owner(phase);
    // Run profile (#3541): a spike-profile issue prints the six `Profile*` lines
    // immediately after `Phase owner:` (and the six `profile*` raw keys); the
    // standard profile prints NONE of them, so its context block stays byte-identical.
    let (profile, spike_type) = recorded_profile(issue);
    let spike_view = if profile == "spike" { spike_profile_view(spike_type.as_deref()) } else { None };
    let prev = previous_phase(phase);
    // Retry state: derived from the event log (failed audit verdicts). Agents on a
    // retry round are completing missed ACs, not re-doing the whole feature — they
    // must not repost prior content. `round` is 1 on first pass; the `last_failure`
    // reason is the audit's recorded cause of the restart.
    let (attempt, retry_reason) = retry_state(issue);
    let on_retry = attempt > 1;
    // Trunk-write bypass (the direct-commit class): the single place a shortcut is
    // DECIDED is the agent's own wake, so the single place it is REPORTED is this
    // block — for every role, not only the orchestrator. Diagnostic and advisory:
    // it is a measurement of what landed on the trunk, never a gate that refuses a
    // phase (a hotfix and a human's own change are lawful trunk commits, and a guard
    // that could not tell them from a bypass would be switched off the first time it
    // blocked one). See `trunk_bypass_commits` for the stated boundary.
    let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
    let bypass_count = match &bypass {
        Measured::Unknown(why) => serde_json::json!(format!("unknown ({})", why)),
        Measured::Known(v) => serde_json::json!(v.len()),
    };
    // The orchestrator gets an operational snapshot — the linked
    // artifacts it steers — so it does not re-discover the pipeline state each wake.
    let orch = if actor == "orchestrator" {
        Some(orchestration_snapshot(issue))
    } else {
        None
    };

    let phase_idx = Phase::ORDER.iter().position(|p| *p == phase).unwrap_or(0);
    let next_idx = (phase_idx + 1).min(Phase::ORDER.len() - 1);
    let next_phase = Phase::ORDER[next_idx];

    if raw {
        // Per-issue serving checkout + env lease (Spec #2944, CU-D): surfaced so
        // the tester/audit can read the served root and the same-issue lease
        // without a separate lookup. The lease is the machine's serving record
        // (Names Block); it is written by dev-env `-Action Up`.
        let lease_json = match read_env_lease(issue) {
            Some(l) => serde_json::json!({
                "path": env_lease_display(issue),
                "present": true,
                "envId": l.env_id,
                "pid": l.pid,
                "servingCheckout": l.serving_checkout,
                "startedAt": l.started_at,
            }),
            None => serde_json::json!({ "path": env_lease_display(issue), "present": false }),
        };
        // Env-tagged evidence attribution (Spec #2944 CU-G, R-5.2): surfaced so a
        // caller can see whether the environment's evidence matches the intended
        // env id / serving checkout / served commit.
        let env_ev = check_env_evidence(issue);
        let env_ev_json = serde_json::json!({
            "present": env_ev.present,
            "valid": env_ev.valid,
            "reason": env_ev.reason,
            "path": env_ev.path,
        });
        let dispatch = dispatch_statuses(issue);
        let dispatch_json: Vec<serde_json::Value> = dispatch.iter().map(|s| serde_json::json!({
            "role": s.role,
            "stream": s.stream,
            "target": s.target,
            "state": s.state.as_str(),
            "reason": s.reason,
            "tip": s.tip,
            "unmeasured": s.why,
            "recordedAt": s.recorded_at,
            "session": s.session,
        })).collect();
        let mut block = serde_json::json!({
            "phase": phase.as_str(),
            "feature": format!("#{}", issue),
            "phase_owner": owner,
            "dispatched_agent": actor,
            "triggering_event": format!("dispatched to {} for phase {}", actor, phase.as_str()),
            "previous_phase": if prev == phase { "start" } else { prev.as_str() },
            "attempt": attempt,
            "on_retry": on_retry,
            "retry_reason": retry_reason,
            "goals": goals,
            "playbook": playbook_path(actor),
            "responsibilities": format!("The {} agent performs the work of the {} phase per its playbook", actor, phase.as_str()),
            "handoff": format!("Next phase: {} — what must exist: {}", next_phase.as_str(), goals),
            "validation": validation,
            "doc_references": "common-rules.md, pipeline.md, github.md, staffing.md, state-machine.md",
            "serving_checkout": serving_checkout_label(issue),
            "env_lease": lease_json,
            "env_evidence": env_ev_json,
            "dispatch": dispatch_json,
            "staging_deferred": last_staging_deferral(issue),
            "trunk_bypass_commits": bypass_count,
            "trunk_bypass_window_hours": TRUNK_BYPASS_WINDOW_HOURS,
            "trunk_bypass_detail": trunk_bypass_text(TRUNK_BYPASS_WINDOW_HOURS, &bypass),
        });
        if let Some(o) = &orch {
            block["orchestration"] = o.clone();
        }
        if let Some(v) = &spike_view {
            block["profile"] = serde_json::json!("spike");
            block["profile_author"] = serde_json::json!(v.author);
            block["profile_reviewer"] = serde_json::json!(v.reviewer);
            block["profile_publisher"] = serde_json::json!(v.publisher);
            block["profile_gates"] = serde_json::json!(v.gates);
            block["profile_outcomes"] = serde_json::json!(v.outcomes);
        }
        println!("{}", serde_json::to_string_pretty(&block)?);
    } else {
        println!("=== PIPELINE STATE ===");
        println!("{:<16} {}", "Phase:", phase.as_str());
        println!("{:<16} #{}", "Feature:", issue);
        println!("{:<16} {}", "Phase owner:", owner);
        if let Some(v) = &spike_view {
            println!("{:<16} spike", "Profile:");
            println!("{:<16} {}", "Profile author:", v.author);
            println!("{:<16} {}", "Profile reviewer:", v.reviewer);
            println!("{:<16} {}", "Profile publisher:", v.publisher);
            println!("{:<16} {}", "Profile gates:", v.gates.join(", "));
            println!("{:<16} {}", "Profile outcomes:", v.outcomes.join(", "));
        }
        println!("{:<16} {}", "Triggering event:", format!("dispatched to {} for phase {}", actor, phase.as_str()));
        println!("{:<16} {}", "Previous phase:", if prev == phase { "start" } else { prev.as_str() });
        println!("{:<16} {}", "Attempt:", if on_retry { format!("round {} (RETRY — completing missed ACs)", attempt) } else { "round 1".into() });
        if on_retry {
            println!("{:<16} {}", "Retry reason:", if retry_reason.is_empty() { "(recorded reason unavailable)".into() } else { retry_reason.clone() });
            if let Some(rc) = last_root_cause(issue) {
                println!("{:<16} {}", "Retry root cause:", rc);
            }
        }
        println!("{:<16} {}", "Goals:", goals);
        println!("{:<16} {}", "Playbook:", playbook_path(actor));
        println!("{:<16} {}", "Responsibilities:", format!("The {} agent performs the {} phase per its playbook", actor, phase.as_str()));
        println!("{:<16} {}", "Handoff:", format!("Next: {} — requires: {}", next_phase.as_str(), goals));
        println!("{:<16} {}", "Validation:", validation);
        println!("{:<16} {}", "Doc references:", "common-rules.md, pipeline.md, github.md, staffing.md, state-machine.md");
        // Per-issue serving checkout + same-issue env lease (Spec #2944, CU-D,
        // R-3.4/R-5.1): surfaced for every phase so the served root and the
        // lease are visible without a separate lookup.
        println!("{:<16} {}", "Serving checkout:", serving_checkout_label(issue));
        match read_env_lease(issue) {
            Some(l) => println!("{:<16} {}", "Env lease:", format!("{} (envId {}, pid {})", env_lease_display(issue), l.env_id, l.pid)),
            None => println!("{:<16} {}", "Env lease:", format!("none ({})", env_lease_display(issue))),
        }
        // Env-tagged evidence attribution (Spec #2944 CU-G, R-5.2).
        {
            let ev = check_env_evidence(issue);
            let state = if !ev.present { "none" } else if ev.valid { "OK" } else { "REJECTED" };
            println!("{:<16} {}", "Env evidence:", format!("{} ({})", state, ev.reason));
        }
        if phase == Phase::Testing {
            match serving_record(issue) {
                Some((b, c, _checkout)) => println!("{:<16} {}", "Served commit:", format!("{} @ {} (dev-env -Spec {})", b, &c[..c.len().min(8)], issue)),
                None => println!("{:<16} {}", "Served commit:", "NONE — checkout spec/<N> at the origin tip, then: dev-env.ps1 -Action Up -Spec <N>"),
            }
        }
        if let Some(o) = &orch {
            println!("{:<16} {}", "Impl plan:", o["impl_plan"].as_str().unwrap_or("none"));
            // Render an UNMEASURED value as its plain text, not `"unknown (…)"` with
            // JSON quotes — this is the human-facing line whose value must visibly
            // differ from a measured `0`.
            let ahead = match o["spec_branch_ahead"].as_u64() {
                Some(n) => n.to_string(),
                None => o["spec_branch_ahead"].as_str().unwrap_or("unknown").to_string(),
            };
            println!("{:<16} {}", "Spec branch ahead:", ahead);
            println!("{:<16} {}", "Evidence on plan:", o["evidence_on_plan"]);
            println!("{:<16} {}", "A2A file:", o["a2a_file"].as_str().unwrap_or("none"));
            println!("{:<16} {}", "Spec branch:", o["spec_branch"].as_str().unwrap_or("absent"));
            println!("{:<16} {}", "Open blocked:", o["open_blocked_issues"]);
        }
        // Dispatch markers (#3201): a dispatch used to leave NOTHING on disk, so
        // "working" and "never started" were the same reading. Every recorded
        // dispatch is rendered with its verdict against the CURRENT tip; a role with
        // no record prints an explicit `none recorded`, so the absence itself is a
        // signal rather than a silence.
        for (label, text) in dispatch_lines(issue, &dispatch_statuses(issue)) {
            println!("{:<16} {}", label, text);
        }
        // A DEFERRED landing set is not an EMPTY one (#3243): `maint-pr` refusing a
        // foreign-spec sweep leaves this round with nothing of its OWN to land, which
        // is a completely different fact from "no post-audit changes".
        if let Some(d) = last_staging_deferral(issue) {
            println!("{:<16} {}", "Staging deferred:", d);
        }
        // A REFUSED landing is its own fact too: the set was neither empty nor deferred
        // — this run offered paths the ownership boundary would not carry.
        if let Some(r) = last_staging_refusal(issue) {
            println!("{:<16} {}", "Staging refused:", r);
        }
        // Trunk-write bypass: a commit on the trunk that did not arrive through a
        // squash-merged PR. Reported for EVERY role, because every role is where a
        // shortcut gets taken. Rendered as its own text so an UNMEASURED value is
        // visibly different from a measured `none`.
        println!("{:<16} {}", "Trunk bypass:", trunk_bypass_text(TRUNK_BYPASS_WINDOW_HOURS, &bypass));
        println!("====================");
    }

    // Schema outcome enum is success|failure|blocked|unknown — map the entry
    // actionability result to that vocabulary (the human-readable Validation text above stays).
    let outcome = if ok { "success" } else { "blocked" };
    append_event_attrs(issue, "state_machine.call", actor, phase.as_str(), outcome, "", &[("validation", outcome)])?;
    Ok(())
}


/// The spike profile's resolved view for the context block (values from
/// `.opencode/pipeline.json` → `profiles.spike`, never a second copy in code).
struct SpikeProfileView {
    author: String,
    reviewer: String,
    publisher: String,
    gates: Vec<String>,
    outcomes: Vec<String>,
}


/// Resolve the spike profile's context view from config for a recorded `spikeType`:
/// author by investigation type, the reviewer mapped from the author role, the
/// verbatim publisher, the gate names and the outcome vocabulary.
fn spike_profile_view(spike_type: Option<&str>) -> Option<SpikeProfileView> {
    let cfg = load_config().ok()?;
    let p = cfg.profiles.get("spike")?;
    let author = spike_type
        .and_then(|t| p.author_by_type.get(t).cloned())
        .unwrap_or_else(|| "unknown".to_string());
    let reviewer = p.reviewer_by_author.get(&author).cloned()
        .unwrap_or_else(|| "unknown".to_string());
    Some(SpikeProfileView {
        author,
        reviewer,
        publisher: p.publisher.clone(),
        gates: p.gates.clone(),
        outcomes: p.outcomes.clone(),
    })
}


pub(crate) fn playbook_path(actor: &str) -> String {
    let root = match project_root() {
        Ok(r) => r,
        Err(_) => return String::new(),
    };
    load_config()
        .ok()
        .and_then(|c| c.agents.get(actor))
        .map(|a| root.join(&a.playbook).to_string_lossy().to_string())
        .unwrap_or_default()
}

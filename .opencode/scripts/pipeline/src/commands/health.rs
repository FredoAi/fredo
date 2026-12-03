//! The `health` read verb.

use crate::prelude::*;


/// `health` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    health_report(a.json)
}


// ── Fold-in: pipeline-health ──────────────────────────────────────────────────

pub(crate) fn health_report(json: bool) -> anyhow::Result<()> {
    let dir = issue_logs_dir()?;
    if !dir.exists() { println!("No metrics recorded yet."); return Ok(()); }
    let integrity = check_log_integrity()?;
    let mut all: Vec<ReadEvent> = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    if all.is_empty() { println!("No metrics recorded yet."); return Ok(()); }
    let issues: std::collections::BTreeSet<String> = all.iter()
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    // Spec-only hygiene filter: a "spec" is an issue the machine created via
    // `create-issue` (the productive work). Orchestrator/harness logs (#0, #633,
    // temp fixtures) have no create-issue event and pollute every headline
    // (a single such log was 80.8% of `blocked` and 68% of `failures`). Headline
    // quality numbers are computed over specs only; the `issues` count keeps all.
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    // G1: every headline and the agent/phase mix run over REAL spec events only
    // (fixtures like #633 have no create-issue event). Fall back to all when empty.
    let spec_events: Vec<&ReadEvent> = if spec_issues.is_empty() {
        all.iter().collect()
    } else {
        all.iter().filter(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref())
                .map(|id| spec_issues.contains(id)).unwrap_or(false)
        }).collect()
    };
    let spec_rework = spec_events.iter().filter(|e| is_rework(e)).count();
    let block_actions = spec_events.iter().filter(|e| e.event_name == "block").count();
    let guard_refusals = spec_events.iter().filter(|e| e.outcome == "blocked" && e.event_name != "block").count();
    let blocked = spec_events.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    let rework = spec_events.iter().filter(|e| is_rework(e)).count();
    let audit_pass = spec_events.iter().filter(|e| e.event_name == "audit.verdict" && e.outcome == "passed").count();
    let audit_fail = spec_events.iter().filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed").count();
    let mut by_agent: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_phase: BTreeMap<String, usize> = BTreeMap::new();
    for e in &spec_events {
        *by_agent.entry(e.actor.clone()).or_insert(0) += 1;
        *by_phase.entry(e.phase.clone()).or_insert(0) += 1;
    }
    // SLA escalation: issues blocked past the default 4h SLA with no later unblock.
    const BLOCK_SLA_MINS: i64 = 240;
    let now = chrono::Utc::now().timestamp();
    let mut last_block: BTreeMap<String, i64> = BTreeMap::new();
    let mut last_unblock: BTreeMap<String, i64> = BTreeMap::new();
    for e in &spec_events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        let id = e.entity.as_ref().and_then(|x| x.issue_id.clone()).unwrap_or_default();
        match e.event_name.as_str() {
            "block" => { last_block.insert(id, ts); }
            "unblock" => { last_unblock.insert(id, ts); }
            _ => {}
        }
    }
    let mut overdue: Vec<(String, i64)> = Vec::new();
    // G3: a spec with a terminal event (close-issue or a passing audit) is not an
    // ACTIVE blocker, even when its last `block` was never followed by `unblock`.
    // Without this filter, long-closed specs dominate the "SLA-overdue" list.
    let terminal_ids: std::collections::BTreeSet<String> = spec_events.iter()
        .filter(|e| e.event_name == "close-issue"
            || (e.event_name == "audit.verdict" && e.outcome == "passed"))
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .collect();
    for (id, ts) in &last_block {
        if terminal_ids.contains(id) { continue; }
        if let Some(un) = last_unblock.get(id) {
            if un > ts { continue; }
        }
        let mins = (now - ts) / 60;
        if mins > BLOCK_SLA_MINS {
            overdue.push((id.clone(), mins));
        }
    }
    overdue.sort_by(|a, b| b.1.cmp(&a.1));
    // Little's Law consistency check: derive the average cycle time (implementation
    // start → done) from the event log so the check actually fires when telemetry
    // is broken (instead of a hardcoded pass).
    let first = all.iter().filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp())).min().unwrap_or(0);
    let last = all.iter().filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp())).max().unwrap_or(0);
    let span_hrs = ((last - first) as f64 / 3600.0).max(1.0);
    let throughput = spec_issues.len() as f64 / span_hrs;
    let mut cycle_hrs: Vec<f64> = Vec::new();
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let impl_start = evs.iter()
            .filter(|e| e.event_name == "phase.started" && e.phase == "implementation")
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        let done = evs.iter()
            .filter(|e| (e.event_name == "phase.started" && e.phase == "done") || (e.event_name == "phase.completed" && e.phase == "audit"))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        if let (Some(s), Some(d)) = (impl_start, done) {
            if d > s { cycle_hrs.push((d - s) as f64 / 3600.0); }
        }
    }
    let avg_cycle_hrs = if cycle_hrs.is_empty() { None } else { Some(cycle_hrs.iter().sum::<f64>() / cycle_hrs.len() as f64) };
    // Open WIP = specs that started implementation but have no terminal event
    // (audit pass or close). Little's Law: WIP ≈ throughput × avg cycle. The old
    // check compared against ALL issues and so could never fail (`w ≤ issues`).
    let open_wip = spec_issues.iter().filter(|id| {
        let starts = all.iter().any(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i.as_str() == id.as_str()).unwrap_or(false)
                && e.event_name == "phase.started" && e.phase == "implementation"
        });
        let terminal = all.iter().any(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i.as_str() == id.as_str()).unwrap_or(false)
                && ((e.event_name == "audit.verdict" && e.outcome == "passed") || e.event_name == "close-issue")
        });
        starts && !terminal
    }).count();
    let (wip_from_law, little_ok, cycle_note) = match avg_cycle_hrs {        Some(avg) => {
            let w = throughput * avg;
            let denom = open_wip.max(1) as f64;
            let ok = (w - open_wip as f64).abs() / denom < 1.0;
            (w, ok, format!("{:.1}h avg cycle ({} completed, open WIP {})", avg, cycle_hrs.len(), open_wip))
        }
        None => (0.0, true, "insufficient completed data — no false alarm".into()),
    };
    // First-pass rate + root-cause mix + guard-fire counts (SI-decision data).
    // Intention-to-treat: the denominator is ALL created specs (not only passing
    // ones), so abandoning a hard spec cannot flatter the rate. Guard-fire and
    // root-cause counts now span every spec, not just passed ones.
    let mut passed_issues = 0usize;
    let mut canceled_issues = 0usize;
    let mut first_pass_issues = 0usize;
    let mut guard_fired_total = 0usize;
    let mut root_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut size_total_pts: u64 = 0;
    let mut sized_issues: Vec<(u64, u64)> = Vec::new(); // (reworks, points)
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let has_pass = evs.iter().any(|e| e.event_name == "audit.verdict" && e.outcome == "passed");
        let canceled = evs.iter().any(|e| e.event_name == "close-issue" && e.attributes.get("closed_as").map(|v| v == "canceled").unwrap_or(false));
        if canceled { canceled_issues += 1; }
        if has_pass { passed_issues += 1; }
        let reworks = evs.iter().filter(|e| is_rework(e)).count();
        if has_pass && reworks == 0 { first_pass_issues += 1; }
        let mut sp: Option<u64> = None;
        for e in &evs {
            if e.event_name == "guard.fired" { guard_fired_total += 1; }
            if e.event_name == "rework.rootcause" {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *rework_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            if e.event_name == "audit.verdict" && e.outcome == "passed" {
                if let Some(v) = e.attributes.get("storyPoints") {
                    // Guard against a corrupt size (e.g. #2842 recorded its own issue
                    // number, 2842, which alone was 84% of all points and silently
                    // destroyed rework_per_10_points). Accept a plausible size only.
                    if let Ok(parsed) = v.parse::<u64>() {
                        if parsed > 0 && parsed <= 100 && parsed.to_string() != *issue_id {
                            sp = Some(parsed);
                        }
                    }
                }
            }
            if e.event_name == "audit.verdict" && e.outcome == "failed" {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *root_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
        }
        if let Some(pts) = sp {
            size_total_pts += pts;
            sized_issues.push((reworks as u64, pts));
        }
    }
    let first_pass_rate = if spec_issues.is_empty() { None } else { Some(first_pass_issues as f64 / spec_issues.len() as f64) };
    // Size-normalized rework intensity: total rework loops per 10 story points over
    // sized issues — comparable across specs of different sizes (the #2756-audit
    // confounder fix).
    let rework_per_10pts = if size_total_pts > 0 {
        Some(sized_issues.iter().map(|(r, _)| r).sum::<u64>() as f64 * 10.0 / size_total_pts as f64)
    } else { None };
    // Trunk-write bypass — measured once and shared by both renderings so the JSON
    // and text arms can never disagree about what landed on the trunk.
    let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issues": issues.len(), "spec_issues": spec_issues.len(), "events": all.len(), "blocked": blocked,
            "block_actions": block_actions, "guard_refusals": guard_refusals,
            "rework_total": rework, "spec_rework_total": spec_rework, "spec_canceled": canceled_issues,
            "audit_pass": audit_pass, "audit_fail": audit_fail,
            "first_pass_rate": first_pass_rate, "first_pass_of_passed": first_pass_issues, "passed_issues": passed_issues,
            "root_cause_mix_on_restarts": root_causes,
            "rework_cause_mix_on_rounds": rework_causes,
            "guard_fired_events": guard_fired_total,
            "story_points_total": size_total_pts, "sized_issues": sized_issues.len(), "rework_per_10_points": rework_per_10pts,
            "throughput_per_hr": throughput, "little_law": { "wip": open_wip, "computed_wip": wip_from_law, "consistent": little_ok, "avg_cycle_hrs": avg_cycle_hrs, "cycle_note": cycle_note },
            "by_agent": by_agent, "by_phase": by_phase,
            "overdue_blockers": overdue,
            "trunk_bypass": {
                "window_hours": TRUNK_BYPASS_WINDOW_HOURS,
                "count": match &bypass { Measured::Known(v) => serde_json::json!(v.len()), Measured::Unknown(w) => serde_json::json!(w) },
                "unknown": matches!(&bypass, Measured::Unknown(_)),
                "commits": match &bypass { Measured::Known(v) => serde_json::json!(v.iter().map(|c| serde_json::json!({"short": c.short, "author": c.author, "subject": c.subject})).collect::<Vec<_>>()), Measured::Unknown(_) => serde_json::json!([]) },
                "boundary": "detects ACCIDENTAL bypass: a commit whose subject lacks the squash-merge `(#N)` suffix. A spoofed suffix is invisible by design; the permission map is the control against evasion.",
            },
            "integrity": if integrity.is_empty() { "OK" } else { "TAMPER DETECTED" },
            "integrity_problems": integrity,
        }))?);
        return Ok(());
    }
    println!("=== Pipeline Health ===");
    println!("Issues tracked: {}", issues.len());
    println!("Total events: {}", all.len());
    println!("Blocked events: {}", blocked);
    println!("Rework transitions: {}", rework);
    println!("Audit verdicts: {} pass, {} fail", audit_pass, audit_fail);
    match first_pass_rate {
        Some(r) => println!("First-pass rate: {:.0}% ({}/{} passing issues had zero rework)", r * 100.0, first_pass_issues, passed_issues),
        None => println!("First-pass rate: (no passing issues yet)"),
    }
    if !root_causes.is_empty() {
        let mix: Vec<String> = root_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect();
        println!("Restart root causes: {}", mix.join(", "));
    }
    if !rework_causes.is_empty() {
        let mix: Vec<String> = rework_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect();
        println!("Rework cause mix (per round): {}", mix.join(", "));
    }
    println!("Guard fires recorded: {}", guard_fired_total);
    if size_total_pts > 0 {
        println!("Spec size: {} pts across {} sized issues; rework intensity {:.2} loops/10pts", size_total_pts, sized_issues.len(), rework_per_10pts.unwrap_or(0.0));
    }
    println!("Throughput: {:.3} issues/hr", throughput);
    println!("Little's Law: WIP={} computed={:.1} {} ({})", issues.len(), wip_from_law, if little_ok { "CONSISTENT" } else { "CHECK REQUIRED" }, cycle_note);
    // Trunk-write bypass: the direct-commit class that made seven unauthorised trunk
    // commits invisible to every gate on 2026-11-27/28. Surfaced in the health report
    // as a MEASUREMENT beside the other pipeline signals — reported, never gated, and
    // an unreadable log says so rather than reporting a clean zero.
    {
        let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
        match &bypass {
            Measured::Unknown(why) => println!("Trunk bypasses: unknown ({})", why),
            Measured::Known(v) if v.is_empty() => println!(
                "Trunk bypasses: none in the last {}h (last 0 commits did not arrive through a squash-merged PR)",
                TRUNK_BYPASS_WINDOW_HOURS
            ),
            Measured::Known(v) => {
                println!(
                    "Trunk bypasses: {} in the last {}h (ACCIDENTAL bypass only — a spoofed `(#N)` suffix is invisible)",
                    v.len(), TRUNK_BYPASS_WINDOW_HOURS
                );
                for c in v.iter().take(10) {
                    println!("  {} {} — {}", c.short, c.author, c.subject);
                }
                if v.len() > 10 { println!("  … (+{} more)", v.len() - 10); }
            }
        }
    }
    println!("Record integrity: {}", if integrity.is_empty() { "OK" } else { "TAMPER DETECTED" });
    for p in &integrity { println!("  {}", p); }
    println!("Calls by agent:");
    for (k, v) in &by_agent { println!("  {} : {}", k, v); }
    println!("Calls by phase:");
    for (k, v) in &by_phase { println!("  {} : {}", k, v); }
    if overdue.is_empty() {
        println!("SLA-overdue blockers (>{}m): none", BLOCK_SLA_MINS);
    } else {
        println!("SLA-overdue blockers (>{}m):", BLOCK_SLA_MINS);
        for (id, mins) in &overdue { println!("  #{} blocked for {}m", id, mins); }
    }
    Ok(())
}

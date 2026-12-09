//! The `metrics` read verb — per-issue and aggregate reports.

use crate::prelude::*;


/// `metrics` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if a.all {
        metrics_aggregate(a.json)?
    } else {
        match a.issue {
            Some(issue) => metrics_per_issue(issue, a.json)?,
            None => metrics_aggregate(a.json)?,
        }
    }
    Ok(())
}


pub(crate) fn metrics_per_issue(issue: u32, json: bool) -> anyhow::Result<()> {
    let events = read_issue_events(issue);
    if events.is_empty() {
        println!("No metric events recorded for issue #{} yet.", issue);
        return Ok(());
    }
    let mut phase_starts: BTreeMap<String, i64> = BTreeMap::new();
    let mut phase_completes: BTreeMap<String, i64> = BTreeMap::new();
    let mut calls = 0usize;
    let mut rework = 0usize;
    let mut blocked = 0usize;
    let mut failures = 0usize;
    let mut transitions: Vec<String> = Vec::new();
    for e in &events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        match e.event_name.as_str() {
            "state_machine.call" => calls += 1,
            "phase.started" => { phase_starts.entry(e.phase.clone()).or_insert(ts); }
            "phase.completed" => { phase_completes.insert(e.phase.clone(), ts); }
            "transition" => {
                transitions.push(e.message.clone());
                if is_rework(e) { rework += 1; }
            }
            "block" => blocked += 1,
            _ => {}
        }
        if e.outcome == "blocked" { blocked += 1; }
        if e.outcome == "failure" { failures += 1; }
    }
    let mut durations: BTreeMap<String, f64> = BTreeMap::new();
    for (p, s) in &phase_starts {
        if let Some(en) = phase_completes.get(p) {
            durations.insert(p.clone(), (en - s) as f64 / 60.0);
        }
    }
    // G4 retrospective fields: per-spec rework-cause mix + ad-hoc script load.
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut adhoc = 0usize;
    for e in &events {
        if e.event_name == "rework.rootcause" {
            if let Some(rc) = e.attributes.get("rootCause") {
                *rework_causes.entry(rc.clone()).or_insert(0) += 1;
            }
        }
        if e.event_name == "ad-hoc-scripts" {
            if let Some(c) = e.attributes.get("count").and_then(|c| c.parse::<usize>().ok()) {
                adhoc = adhoc.max(c);
            }
        }
    }
    let (current_round, _) = retry_state(issue);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issue": issue, "events": events.len(), "agent_calls": calls,
            "phase_durations_min": durations, "rework_loops": rework,
            "blocked_count": blocked, "failures": failures, "round": current_round,
            "rework_root_causes": rework_causes, "ad_hoc_scripts": adhoc,
            "transitions": transitions,
        }))?);
        return Ok(());
    }
    println!("=== Issue #{} Metrics ===", issue);
    println!("Agent calls: {}", calls);
    println!("Round: {}", current_round);
    println!("Phase durations (minutes):");
    for (k, v) in &durations { println!("  {} : {}", k, v); }
    println!("Rework loops (testing->implementation): {}", rework);
    println!("Rework root causes: {}", if rework_causes.is_empty() {
        "none".to_string()
    } else {
        rework_causes.iter().map(|(k, v)| format!("{}={}", k, v)).collect::<Vec<_>>().join(", ")
    });
    println!("Ad-hoc scripts: {}", adhoc);
    println!("Blocked count: {}", blocked);
    println!("Failures: {}", failures);
    if !transitions.is_empty() {
        println!("Transitions:");
        for t in &transitions { println!("  {}", t); }
    }
    Ok(())
}


/// Fixture/harness issue ids that must never enter aggregate metrics. #633 is the
/// offline harness fixture (a real create-issue chain), #0 the self-improver hardening
/// log — neither is a spec (G1).
pub(crate) fn is_fixture_issue(id: &str) -> bool {
    matches!(id, "0" | "633")
}

pub(crate) fn metrics_aggregate(json: bool) -> anyhow::Result<()> {
    let dir = issue_logs_dir()?;
    if !dir.exists() { println!("No metrics recorded yet."); return Ok(()); }
    let mut all: Vec<ReadEvent> = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    if all.is_empty() { println!("No metrics recorded yet."); return Ok(()); }
    let issues = all.iter().filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .collect::<std::collections::BTreeSet<_>>().len();
    // G1: headline counts and the agent/phase mix are computed over REAL specs only
    // (issues the machine created via `create-issue`). Harness/fixture logs (#0,
    // #633, temp fixtures) have no create-issue event and otherwise dominate
    // phase=unknown and the actor counts. Fall back to all events when the store
    // carries no create-issue record yet (fresh/test store).
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();
    let specs: Vec<&ReadEvent> = if spec_issues.is_empty() {
        all.iter().collect()
    } else {
        all.iter().filter(|e| {
            e.entity.as_ref().and_then(|x| x.issue_id.as_ref())
                .map(|id| spec_issues.contains(id)).unwrap_or(false)
        }).collect()
    };
    let blocked = specs.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    // AC-3 (ST-3): the aggregate blocked count carries its denominator and rate. The
    // population is the spec set, or ALL tracked issues on the empty-spec fallback.
    // A zero denominator yields a `null` rate, never a divide.
    let blocked_denominator = if spec_issues.is_empty() { issues } else { spec_issues.len() };
    let blocked_rate = if blocked_denominator == 0 { None } else { Some(blocked as f64 / blocked_denominator as f64) };
    let rework = specs.iter().filter(|e| is_rework(e)).count();
    let failures = specs.iter().filter(|e| e.outcome == "failure").count();
    let mut by_agent: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_phase: BTreeMap<String, usize> = BTreeMap::new();
    for e in &specs {
        *by_agent.entry(e.actor.clone()).or_insert(0) += 1;
        *by_phase.entry(e.phase.clone()).or_insert(0) += 1;
    }
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issues": issues, "events": all.len(), "blocked": blocked,
            "blocked_denominator": blocked_denominator, "blocked_rate": blocked_rate,
            "rework": rework, "failures": failures, "by_agent": by_agent, "by_phase": by_phase,
        }))?);
        return Ok(());
    }
    println!("=== Pipeline Metrics ===");
    println!("Issues tracked: {}", issues);
    println!("Total events: {}", all.len());
    match blocked_rate {
        Some(r) => println!("Blocked events: {} over {} spec issues ({:.2} per spec)", blocked, blocked_denominator, r),
        None => println!("Blocked events: {} over {} spec issues (rate n/a — empty population)", blocked, blocked_denominator),
    }
    println!("Rework transitions: {}", rework);
    println!("Failure events: {}", failures);
    println!("Calls by agent:");
    for (k, v) in &by_agent { println!("  {} : {}", k, v); }
    println!("Calls by phase:");
    for (k, v) in &by_phase { println!("  {} : {}", k, v); }
    Ok(())
}

//! The `metrics` read verb — per-issue, aggregate and by-build reports.

use crate::prelude::*;


/// `metrics` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if a.by_build {
        // R-5: the segmentation read's population is the WHOLE window — both sinks —
        // so narrowing it to one issue's log would silently measure something else.
        // Refused naming both flags, before any figure is computed.
        if let Some(issue) = a.issue {
            anyhow::bail!(
                "--by-build and --issue are mutually exclusive: --by-build segments the whole window \
                 (state/issues/*.jsonl + state/machine-landings.jsonl) by build identity, so it cannot \
                 be narrowed to issue {}",
                issue
            );
        }
        metrics_by_build(a.since.as_deref(), a.json)?;
    } else if a.all {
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


// ── `--by-build`: the segmentation read (R-5 / AC5) ─────────────────────────

/// The five segmented KPIs, in the frozen order — printed on the `KPIs segmented:`
/// line and echoed in `population.kpis`. A window-wide figure of any of these is
/// exactly what this read exists to replace, so none is ever printed unsegmented.
pub(crate) const BY_BUILD_KPIS: [&str; 5] = [
    "events",
    "state_machine_calls",
    "state_machine_failures",
    "failure_rate",
    "blocked",
];

/// One build's KPI bucket (a segment, or the `unstamped` bucket).
#[derive(Default)]
pub(crate) struct BuildBucket {
    pub(crate) events: usize,
    pub(crate) calls: usize,
    pub(crate) failures: usize,
    pub(crate) blocked: usize,
}

impl BuildBucket {
    /// `failures / calls`. `None` when the denominator is zero — printed as `null`
    /// in the JSON and `insufficient` in the human output. NEVER `0`: a segment too
    /// small to support the figure is a different reading from a measured zero, and
    /// `absent` stays reserved for a source that could not be read (this read
    /// REFUSES on one instead of printing a figure).
    pub(crate) fn failure_rate(&self) -> Option<f64> {
        if self.calls == 0 { None } else { Some(self.failures as f64 / self.calls as f64) }
    }

    pub(crate) fn observe(&mut self, e: &ReadEvent) {
        self.events += 1;
        if e.event_name == "state_machine.call" { self.calls += 1; }
        if e.event_name == "state_machine.failure" { self.failures += 1; }
        if e.outcome == "blocked" || e.event_name == "block" { self.blocked += 1; }
    }
}

/// The `failure_rate` as a JSON value: a number, or an explicit `null`.
fn rate_json(b: &BuildBucket) -> serde_json::Value {
    match b.failure_rate() {
        Some(r) => serde_json::Value::from(r),
        None => serde_json::Value::Null,
    }
}

/// The `failure_rate` as the human text: a percentage, or `insufficient`.
fn rate_text(b: &BuildBucket) -> String {
    match b.failure_rate() {
        Some(r) => format!("{:.1}%", r * 100.0),
        None => "insufficient".to_string(),
    }
}

fn segment_json(build: &str, b: &BuildBucket) -> serde_json::Value {
    let mut v = bucket_json(b);
    v["build"] = serde_json::Value::from(build.to_string());
    v
}

/// A bucket's five KPI keys — the frozen key set, with no `build` member. Used for
/// BOTH a segment (which then gains its `build`) and the `unstamped` bucket, whose
/// frozen key set is exactly these five.
fn bucket_json(b: &BuildBucket) -> serde_json::Value {
    serde_json::json!({
        "events": b.events,
        "state_machine_calls": b.calls,
        "state_machine_failures": b.failures,
        "failure_rate": rate_json(b),
        "blocked": b.blocked,
    })
}

/// Is this line's `ts` inside the resolved window? An unparseable `ts` cannot be
/// placed in a window, so it is EXCLUDED rather than counted at the epoch — a line
/// nobody can date must not silently inflate a segment.
fn in_window(ts: &str, since: &chrono::DateTime<chrono::FixedOffset>, until: &chrono::DateTime<chrono::FixedOffset>) -> bool {
    match chrono::DateTime::parse_from_rfc3339(ts) {
        Ok(t) => t >= *since && t <= *until,
        Err(_) => false,
    }
}

/// `metrics --by-build [--since <rfc3339>] [--json]` — R-5/AC5.
///
/// The population is `state/issues/*.jsonl` AND `state/machine-landings.jsonl`; the
/// per-issue fixture ids (`is_fixture_issue`) and `state/script-errors.jsonl` (a
/// different line shape with no `event_name`) are EXCLUDED, and the exclusion is
/// printed beside the figures. Each event is grouped by
/// `attributes["fredo.pipeline.build"]` — verbatim, so the key the writers stamp and
/// the key this read groups on cannot drift apart.
///
/// An identity that is PRESENT but unresolvable (`unresolved:<reason>`) is its own
/// segment: it is a stamped value. `unstamped` is ONLY the absent key, and it is a
/// SEPARATE top-level bucket, never an entry in `segments` — the structural guarantee
/// that pre-stamp history can never be folded into a build.
pub(crate) fn metrics_by_build(since: Option<&str>, json: bool) -> anyhow::Result<()> {
    let now_raw = ports().clock.now_rfc3339();
    let until = chrono::DateTime::parse_from_rfc3339(&now_raw)
        .map_err(|e| anyhow::anyhow!("cannot read the clock ({}): {}", now_raw, e))?;
    // R-5: `--since` defaults to 720 h before now, and the RESOLVED window is what
    // gets printed — never the flag as it was typed.
    let since = match since {
        Some(raw) => chrono::DateTime::parse_from_rfc3339(raw)
            .map_err(|e| anyhow::anyhow!("--since must be an RFC 3339 timestamp (got {:?}): {}", raw, e))?,
        None => until - chrono::Duration::hours(720),
    };
    if since > until {
        anyhow::bail!("--since ({}) is after the window's end ({}) — the window would be empty by construction", since.to_rfc3339(), until.to_rfc3339());
    }
    let hours = (until - since).num_hours();

    let mut buckets: BTreeMap<String, BuildBucket> = BTreeMap::new();
    let mut unstamped = BuildBucket::default();
    let mut issue_log_events = 0usize;
    let mut machine_events = 0usize;

    // Source 1: the per-issue logs. The fixture ids are excluded BY NAME, before the
    // file is read — the harness writes them and sweeps them (G1 / G-540).
    let dir = issue_logs_dir()?;
    let mut paths: Vec<PathBuf> = Vec::new();
    if dir.exists() {
        for entry in std::fs::read_dir(&dir)? {
            let path = entry?.path();
            if path.extension().map(|e| e == "jsonl").unwrap_or(false) { paths.push(path); }
        }
    }
    paths.sort();
    for path in paths {
        let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if is_fixture_issue(&stem) { continue; }
        let content = std::fs::read_to_string(&path)
            .map_err(|e| anyhow::anyhow!("cannot read {}: {}", path.display(), e))?;
        for e in parse_event_log(&content) {
            if !in_window(&e.ts, &since, &until) { continue; }
            issue_log_events += 1;
            match e.attributes.get(IDENTITY_KEY) {
                Some(build) => buckets.entry(build.clone()).or_default().observe(&e),
                None => unstamped.observe(&e),
            }
        }
    }

    // Source 2: the machine ledger. An ABSENT file is an empty source, not an
    // unreadable one; any other read error REFUSES rather than printing a figure.
    let machine_path = machine_log_path()?;
    match std::fs::read_to_string(&machine_path) {
        Ok(content) => {
            for e in parse_event_log(&content) {
                if !in_window(&e.ts, &since, &until) { continue; }
                machine_events += 1;
                match e.attributes.get(IDENTITY_KEY) {
                    Some(build) => buckets.entry(build.clone()).or_default().observe(&e),
                    None => unstamped.observe(&e),
                }
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => anyhow::bail!("cannot read {}: {}", machine_path.display(), e),
    }

    let population_events = issue_log_events + machine_events;
    let stamped = buckets.values().map(|b| b.events).sum::<usize>();

    if json {
        let segments: Vec<serde_json::Value> = buckets.iter()
            .map(|(build, bucket)| segment_json(build, bucket))
            .collect();
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "window": {
                "since": since.to_rfc3339(),
                "until": until.to_rfc3339(),
                "hours": hours,
            },
            "population": {
                "events": population_events,
                "stamped": stamped,
                "unstamped": unstamped.events,
                "sources": { "issue_logs": issue_log_events, "machine_ledger": machine_events },
                "excluded": ["state/script-errors.jsonl", "fixture issue ids 0/633"],
                "kpis": BY_BUILD_KPIS,
            },
            // Sorted by `build` ascending — BTreeMap iteration order, deterministic.
            "segments": segments,
            // A SEPARATE top-level key, never an entry in `segments`.
            "unstamped": bucket_json(&unstamped),
        }))?);
        return Ok(());
    }

    println!("=== Pipeline Metrics by Build ===");
    println!("Window: since {} until {} ({}h)", since.to_rfc3339(), until.to_rfc3339(), hours);
    println!("Population: {} events — state/issues/*.jsonl {}, state/machine-landings.jsonl {};",
        population_events, issue_log_events, machine_events);
    println!("  excluded: state/script-errors.jsonl (no event_name), fixture issue ids 0/633");
    println!("Grouping key: attributes[\"{}\"]; an unresolvable identity is its own", IDENTITY_KEY);
    println!("  `unresolved:<reason>` segment (a stamped value), never `unstamped`");
    println!("KPIs segmented: {}", BY_BUILD_KPIS.join(", "));
    for (build, bucket) in &buckets {
        println!("  {:<28} events {:>3}  calls {:>3}  failures {:>3}  rate {:<12} blocked {:>2}",
            build, bucket.events, bucket.calls, bucket.failures, rate_text(bucket), bucket.blocked);
    }
    println!("  {:<28} events {:>3}  calls {:>3}  failures {:>3}  rate {:<12} blocked {:>2}",
        "unstamped", unstamped.events, unstamped.calls, unstamped.failures, rate_text(&unstamped), unstamped.blocked);
    Ok(())
}

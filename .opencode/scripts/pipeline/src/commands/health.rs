//! The `health` read verb.

use crate::prelude::*;
// #3452: the pure renders/constants live in `commands/kpi.rs` (ST-1); the health
// verb wires them into both renderings. Imported explicitly so a name added to
// `kpi` cannot silently collide with the prelude.
use crate::commands::kpi::{
    AwaitingOperator, PipelineActiveThroughput, WipSet, CYCLE_MEANING, CYCLE_WINDOW,
    RATE_MEANING, RECORD_SOURCE, THROUGHPUT_WALL_MEANING, WIP_MEANING,
};


/// `health` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    // `--k` is a `health`-ONLY flag (#3365 ST-2): it is validated here (by name,
    // never clamped) and refused on every other verb at the CLI entry point, so a
    // flag that was accepted and discarded cannot exist.
    let k = requested_k(a.k.as_deref())?;
    health_report(a.json, k)
}


/// The ONE terminal predicate: a spec is terminal when it carries a `close-issue`
/// event or a PASSING `audit.verdict`. A restart (`phase.completed phase=="audit"`
/// with no passing verdict) is NOT terminal — `app/audit.rs:372` emits that phase
/// completion on a restart as well as a pass, so the old cycle `done` arm counted a
/// restarted spec as completed. Hoisted so WIP, the cycle endpoint and the SLA list
/// share one spelling (REQ-10 holds by construction, not by parallel edits).
fn is_terminal_event(e: &ReadEvent) -> bool {
    e.event_name == "close-issue" || (e.event_name == "audit.verdict" && e.outcome == "passed")
}


// ── Fold-in: pipeline-health ──────────────────────────────────────────────────

pub(crate) fn health_report(json: bool, k: u32) -> anyhow::Result<()> {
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
    // ── K1's other sink (#3365 ST-1) ─────────────────────────────────────────
    // The machine landing ledger is part of K1's ONE population. It is read ONCE
    // here and shared (no per-KPI re-read, no second parse of the same file): an
    // ABSENT file is an empty source, any OTHER read error REFUSES the read (the
    // `unreachable` state) rather than printing a figure over a source it could not
    // see.
    let machine_path = machine_log_path()?;
    let machine: Vec<ReadEvent> = match std::fs::read_to_string(&machine_path) {
        Ok(content) => parse_event_log(&content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(e) => anyhow::bail!("cannot read {}: {}", machine_path.display(), e),
    };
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
    // AC-3 (ST-3): the blocked count carries the population it was computed over and
    // the derived rate, so a bare count can be read against a growing corpus. The
    // denominator is the spec population, or ALL tracked issues on the empty-spec
    // fallback (`:43-50`). A zero denominator yields a `null` rate, never a divide.
    let blocked_denominator = if spec_issues.is_empty() { issues.len() } else { spec_issues.len() };
    let blocked_rate = if blocked_denominator == 0 { None } else { Some(blocked as f64 / blocked_denominator as f64) };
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
        .filter(|e| is_terminal_event(e))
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
    // Little's Law consistency check, AC-2 cycle + queue-wait, AC-1 in-flight WIP
    // and AC-6 band (ST-1/ST-2/ST-5). The cycle is planning -> terminal: planning is
    // pipeline-owned work and must be inside the cycle. The wait before the pipeline
    // picked the spec up is a SEPARATE measurement (backlog -> planning), reported
    // under its own label so no bare "cycle" figure hides it. The `done` endpoint is
    // the ONE terminal predicate (`is_terminal_event`) — the old `phase.completed
    // phase=="audit"` arm also fired on a RESTART (`app/audit.rs:372`), so a restarted
    // spec counted as completed.
    // Throughput's span is the SPEC POPULATION'S ARRIVAL window: the first event of
    // the earliest spec to the first event of the last-arriving spec (#3400 ST-2,
    // R-3b/R-5.4). This mirrors `commands/improvement.rs:124-128` EXACTLY (the same
    // per-spec min-ts, the same `(a-b) as f64 / 3600.0`, the same `.max(1.0)`, the
    // same `n as f64 / span`), so the two renderings of the same quantity are
    // bit-equal by construction; and because the window's endpoints are spec-population
    // events, a non-spec fixture log CANNOT move the figure. Fewer than two specs has
    // no arrival window -> `None`, never a fabricated `0.0`.
    let mut arrivals: Vec<i64> = spec_issues.iter()
        .filter_map(|id| all.iter()
            .filter(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i == id).unwrap_or(false))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min())
        .collect();
    arrivals.sort();
    let throughput_window_hrs: Option<f64> = if arrivals.len() >= 2 {
        Some(((arrivals[arrivals.len() - 1] - arrivals[0]) as f64 / 3600.0).max(1.0))
    } else { None };
    let throughput: Option<f64> = throughput_window_hrs.map(|span| arrivals.len() as f64 / span);
    let throughput_state = if throughput.is_some() { "present" } else { "unestablished" };
    let mut cycle_hrs: Vec<f64> = Vec::new();
    let mut queue_wait_vec: Vec<f64> = Vec::new();
    // #3452: the per-spec `[phase.started planning, terminal]` intervals — the SAME
    // completed-spec vector that feeds `cycle_hrs` (so the active-window population
    // equals `completed_specs` and `latency.n` by construction).
    let mut active_intervals: Vec<(i64, i64)> = Vec::new();
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let planning_start = evs.iter()
            .filter(|e| e.event_name == "phase.started" && e.phase == "planning")
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        let terminal = evs.iter()
            .filter(|e| is_terminal_event(e))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        if let (Some(s), Some(d)) = (planning_start, terminal) {
            if d > s {
                cycle_hrs.push((d - s) as f64 / 3600.0);
                active_intervals.push((s, d));
            }
        }
        // Queue wait: backlog -> planning. A spec with NO backlog anchor (created
        // directly into planning) is EXCLUDED from the mean and never treated as 0h.
        let backlog_start = evs.iter()
            .filter(|e| e.event_name == "phase.started" && e.phase == "backlog")
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|t| t.timestamp()))
            .min();
        if let (Some(b), Some(p)) = (backlog_start, planning_start) {
            if p > b { queue_wait_vec.push((p - b) as f64 / 3600.0); }
        }
    }
    let completed_specs = cycle_hrs.len();
    let avg_cycle_hrs = if cycle_hrs.is_empty() { None } else { Some(cycle_hrs.iter().sum::<f64>() / cycle_hrs.len() as f64) };
    // Awaiting operator (R-1): the SAME dwell vector as the queue wait — ONE binding
    // feeds `awaiting_operator` and `little_law.queue_wait_hrs`/`queue_wait_specs`,
    // so the two views are equal by construction (`awaiting_operator.hrs ==
    // queue_wait_hrs`, `measured_specs == queue_wait_specs`).
    let awaiting_operator = AwaitingOperator::from_waits(&queue_wait_vec);
    let queue_wait_specs = awaiting_operator.measured_specs;
    let queue_wait_hrs = awaiting_operator.hrs;
    // Pipeline-active throughput (R-2.4): completed specs over the UNION of their
    // `[phase.started planning, terminal]` intervals — EXCLUDES awaiting-operator time.
    // ONE binding, shared with Little's Law's rate input (`rate_per_hr`).
    let active_throughput = PipelineActiveThroughput::from_intervals(&active_intervals);
    let rate_per_hr = active_throughput.per_hr;
    let rate_window_hrs = active_throughput.window_hrs;
    // In-flight WIP (AC-1 / R-3): a spec whose LATEST `phase.started` names an active
    // pipeline phase (planning/implementation/testing/audit) AND which carries no
    // terminal event — the predicate is unchanged; the NAMES are now collected too
    // (sorted by numeric issue id). ONE binding feeds the human `WIP=`/WIP block, the
    // JSON `little_law.wip`/`in_flight`, the cycle_note and the verdict — so AC-5's
    // agreement holds by construction. NOT the tracked total (`issues.len()`), NOT
    // "started implementation", and awaiting-operator specs (latest phase.started
    // `backlog`) stay excluded.
    let mut in_flight_pairs: Vec<(String, String)> = Vec::new();
    for id in &spec_issues {
        if terminal_ids.contains(id) { continue; }
        let latest_started = all.iter()
            .rfind(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i.as_str() == id.as_str()).unwrap_or(false)
                && e.event_name == "phase.started")
            .map(|e| e.phase.as_str());
        if let Some(phase @ ("planning" | "implementation" | "testing" | "audit")) = latest_started {
            in_flight_pairs.push((id.clone(), phase.to_string()));
        }
    }
    let wip = WipSet::new(in_flight_pairs);
    let in_flight = wip.count();
    // The Little's Law band (AC-6 / ST-5): tolerance = max(0.25 * WIP, 1 item). The
    // old check used a 100% relative tolerance with a max(1) denominator, so it
    // reported CONSISTENT for any disagreement below the WIP count — the audit
    // recorded it as "cannot fire by construction". The verdict enum is exactly two
    // values; `measured:false` marks the unmeasured arms so a reader can tell
    // "inside the band" from "nothing measured" (never a confident claim).
    // #3452 (R-4): the rate input is the PIPELINE-ACTIVE rate (`rate_per_hr`, the
    // same binding as `throughput_pipeline_active_per_hr`) — both inputs now EXCLUDE
    // awaiting-operator time. The verdict floor is `completed_specs >= 2`: at exactly
    // one completed spec `computed_wip = sum/union` is identically 1.0, a figure that
    // can only ever print a number. Below the floor -> `measured: false`,
    // `computed_wip: null`, `deviation: null` (rate/window/cycle stay measured at 1).
    const BAND: f64 = 0.25;
    const FLOOR_ITEMS: f64 = 1.0;
    let cycle_definition = "planning_to_done";
    let cycle_display = cycle_definition.replace("_to_", "->");
    let tolerance = (BAND * in_flight as f64).max(FLOOR_ITEMS);
    let measured = completed_specs >= 2;
    let (computed_wip, deviation) = match (measured, rate_per_hr, avg_cycle_hrs) {
        (true, Some(rate), Some(avg)) => {
            let w = rate * avg;
            (Some(w), Some((w - in_flight as f64).abs()))
        }
        _ => (None, None),
    };
    let verdict_consistent = match deviation {
        Some(d) => d <= tolerance,
        None => true, // no verdict -> no alarm (the unmeasured arms)
    };
    let verdict = if verdict_consistent { "CONSISTENT" } else { "INCONSISTENT" };
    let queue_wait_note = match queue_wait_hrs {
        Some(qw) => format!("{:.1}h ({} measured)", qw, queue_wait_specs),
        None => format!("n/a ({} measured)", queue_wait_specs),
    };
    let cycle_note = match avg_cycle_hrs {
        Some(avg) => format!(
            "{:.1}h avg cycle {} ({} completed), queue wait {}, WIP {}, band +-{:.0}% floor {:.1}",
            avg, cycle_display, completed_specs, queue_wait_note, in_flight, BAND * 100.0, FLOOR_ITEMS
        ),
        None => format!(
            "insufficient completed data (0 completed), queue wait {}, WIP {}, band +-{:.0}% floor {:.1}",
            queue_wait_note, in_flight, BAND * 100.0, FLOOR_ITEMS
        ),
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
    let mut sized_issues: Vec<u64> = Vec::new(); // accepted story points per sized issue
    // ── K5's population (#3365 ST-4) ────────────────────────────────────────
    // The spec population, one observation per spec: a spec that needed TWO
    // interventions counts ONCE in the rate and TWICE in the raw action count.
    // `manual close` is deliberately NOT a component — `close-issue --to-phase done`
    // always leaves the issue open for the human, so it would read 100% by
    // construction forever.
    let mut intervened_specs = 0usize;
    let mut unblock_events = 0usize;
    let mut human_review_events = 0usize;
    for issue_id in &spec_issues {
        let evs: Vec<&ReadEvent> = all.iter().filter(|e| {
            e.entity.as_ref().and_then(|ent| ent.issue_id.as_ref()).map(|id| id == issue_id).unwrap_or(false)
        }).collect();
        let spec_unblocks = evs.iter().filter(|e| e.event_name == "unblock").count();
        let spec_reviews = evs.iter().filter(|e| e.event_name == "human.review").count();
        unblock_events += spec_unblocks;
        human_review_events += spec_reviews;
        if spec_unblocks + spec_reviews > 0 { intervened_specs += 1; }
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
                    // number, 2842, which alone was 84% of all points). Accept a
                    // plausible size only: a corrupt `storyPoints` would otherwise
                    // inflate the surviving `Spec size:` figure and the JSON counts.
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
            sized_issues.push(pts);
        }
    }
    let first_pass_rate = if spec_issues.is_empty() { None } else { Some(first_pass_issues as f64 / spec_issues.len() as f64) };
    // ── The four KPIs (#3365, AC1-AC4) ──────────────────────────────────────
    // Read-side aggregation only: no emit site, no event name, no attribute is added
    // by this slice. Each figure states its own population (see `commands/kpi.rs`),
    // and each is `null` + a `state` — never a fabricated `0` — when its denominator
    // is zero.
    //
    // K1's population is NOT the spec population: it is every action-outcome record
    // in both sinks, restricted by the outcome-event map. Fixture ids 0/633 are
    // excluded BY NAME, before the map is consulted (a fixture that counted would
    // move the live figure).
    let mut tool_call_accuracy = ToolCallAccuracy::default();
    for e in all.iter()
        .filter(|e| !e.entity.as_ref().and_then(|x| x.issue_id.as_deref()).map(is_fixture_issue).unwrap_or(false))
        .chain(machine.iter())
    {
        tool_call_accuracy.observe(e);
    }
    // K2: `p` is the JSON `first_pass_rate` — NOT the human parenthetical (the
    // correction of that line is follow-up #3400's work, so this KPI must not read it).
    let pass_k = PassK { p: first_pass_rate, k };
    // K4: the SAME `cycle_hrs` vector the Little's Law mean uses — one vector, so
    // `latency.n == little_law.completed_specs` by construction.
    let latency = Latency::from_cycles(&cycle_hrs);
    let human_intervention = HumanIntervention {
        intervened_specs,
        denominator: spec_issues.len(),
        raw_action_count: unblock_events + human_review_events,
        unblock: InterventionComponent::new(unblock_events),
        human_review: InterventionComponent::new(human_review_events),
    };
    // Size-normalised rework intensity is RETIRED: its denominator is the story-point
    // count the measured party writes about itself, so it measured self-report, not
    // rework. `story_points_total`/`sized_issues` survive as un-normalised counts and
    // feed the labelled `Spec size:` line.
    // Trunk-write bypass — measured once and shared by both renderings so the JSON
    // and text arms can never disagree about what landed on the trunk.
    let bypass = trunk_bypass_commits(TRUNK_BYPASS_WINDOW_HOURS);
    if json {
        // #3452: the little_law object and the new measure leaves are built in their
        // own `json!` values and merged into the report map — keeping each literal
        // small enough to stay inside the macro's recursion limit (the emitted order
        // is the map's alphabetical order, not literal order).
        let little_law_json = serde_json::json!({
            "wip": in_flight, "computed_wip": computed_wip, "consistent": verdict_consistent,
            "verdict": verdict, "measured": measured, "band": BAND, "floor_items": FLOOR_ITEMS,
            "deviation": deviation, "tolerance": tolerance,
            "cycle_definition": cycle_definition, "cycle_meaning": CYCLE_MEANING,
            "cycle_window": CYCLE_WINDOW, "avg_cycle_hrs": avg_cycle_hrs,
            "completed_specs": completed_specs, "queue_wait_hrs": queue_wait_hrs,
            "queue_wait_specs": queue_wait_specs, "cycle_note": cycle_note,
            "in_flight": wip.json(),
            "rate_meaning": RATE_MEANING, "rate_per_hr": rate_per_hr,
            "rate_population": completed_specs, "rate_window_hrs": rate_window_hrs,
            "source": RECORD_SOURCE, "wip_meaning": WIP_MEANING,
        });
        let mut report = serde_json::json!({
            "issues": issues.len(), "spec_issues": spec_issues.len(), "events": all.len(), "blocked": blocked,
            "blocked_denominator": blocked_denominator, "blocked_rate": blocked_rate,
            "block_actions": block_actions, "guard_refusals": guard_refusals,
            "rework_total": rework, "spec_rework_total": spec_rework, "spec_canceled": canceled_issues,
            "audit_pass": audit_pass, "audit_fail": audit_fail,
            "first_pass_rate": first_pass_rate, "first_pass_of_passed": first_pass_issues, "passed_issues": passed_issues,
            "root_cause_mix_on_restarts": root_causes,
            "rework_cause_mix_on_rounds": rework_causes,
            "guard_fired_events": guard_fired_total,
            "story_points_total": size_total_pts, "sized_issues": sized_issues.len(),
            "story_points_provenance": "self-reported, unvalidated, not used for normalisation",
            "throughput_per_hr": throughput, "little_law": little_law_json,
            "by_agent": by_agent, "by_phase": by_phase,
            "overdue_blockers": overdue,
            "tool_call_accuracy": tool_call_accuracy.json(),
            "pass_k": pass_k.json(),
            "latency": latency.json(),
            "human_intervention": human_intervention.json(),
            "trunk_bypass": {
                "window_hours": TRUNK_BYPASS_WINDOW_HOURS,
                "count": match &bypass { Measured::Known(v) => serde_json::json!(v.len()), Measured::Unknown(w) => serde_json::json!(w) },
                "unknown": matches!(&bypass, Measured::Unknown(_)),
                "commits": match &bypass { Measured::Known(v) => serde_json::json!(v.iter().map(|c| serde_json::json!({"short": c.short, "author": c.author, "subject": c.subject})).collect::<Vec<_>>()), Measured::Unknown(_) => serde_json::json!([]) },
                "boundary": "detects ACCIDENTAL bypass: a commit whose subject lacks the squash-merge `(#N)` suffix. A spoofed suffix is invisible by design; the permission map is the control against evasion.",
            },
            "integrity": if integrity.is_empty() { "OK" } else { "TAMPER DETECTED" },
            "integrity_problems": integrity,
        });
        let extra = serde_json::json!({
            "awaiting_operator": awaiting_operator.json(),
            "throughput_meaning": THROUGHPUT_WALL_MEANING,
            "throughput_source": RECORD_SOURCE,
            "throughput_specs": arrivals.len(),
            "throughput_state": throughput_state,
            "throughput_window_hrs": throughput_window_hrs,
        });
        // The `throughput_pipeline_active_*` leaves come from the ST-1 type's own
        // `json()` — the human line and these six leaves share one binding.
        let active_json = active_throughput.json();
        if let (Some(report_obj), Some(extra_obj), Some(active_obj)) =
            (report.as_object_mut(), extra.as_object(), active_json.as_object())
        {
            for (key, value) in extra_obj { report_obj.insert(key.clone(), value.clone()); }
            for (key, value) in active_obj { report_obj.insert(key.clone(), value.clone()); }
        }
        println!("{}", serde_json::to_string_pretty(&report)?);
        return Ok(());
    }
    println!("=== Pipeline Health ===");
    println!("Issues tracked: {}", issues.len());
    println!("Total events: {}", all.len());
    match blocked_rate {
        Some(r) => println!("Blocked events: {} over {} spec issues ({:.2} per spec)", blocked, blocked_denominator, r),
        None => println!("Blocked events: {} over {} spec issues (rate n/a — empty population)", blocked, blocked_denominator),
    }
    println!("Rework transitions: {}", rework);
    println!("Audit verdicts: {} pass, {} fail", audit_pass, audit_fail);
    // ONE population (#3400 ST-1, R-3a): the percentage and the parenthetical are BOTH
    // over the spec population. The pre-correction line printed the percentage over
    // `spec_issues.len()` beside a fraction over `passed_issues` — two denominators on
    // one line. `pass_k.p` still reads the JSON `first_pass_rate` (unchanged), which is
    // the green-green control this edit must not move.
    match first_pass_rate {
        Some(r) => println!("First-pass rate: {:.0}% ({}/{} specs passed with zero rework)", r * 100.0, first_pass_issues, spec_issues.len()),
        None => println!("First-pass rate: (no specs yet)"),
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
        println!("Spec size: {} pts across {} sized issues (self-reported, unvalidated, not used for normalisation)", size_total_pts, sized_issues.len());
    }
    // ── #3452: the measure block in the published order ──────────────────────
    // Awaiting operator -> Throughput wall -> Throughput active -> Cycle time ->
    // Queue wait -> Little's Law -> WIP block -> the four KPI lines (unchanged).
    for line in awaiting_operator.human_lines() { println!("{}", line); }
    match (throughput, throughput_window_hrs) {
        (Some(t), Some(window_hrs)) => println!(
            "Throughput (wall-clock, includes awaiting-operator): {:.3} issues/hr ({} specs over {:.1}h arrival window — earliest spec first event -> last-arriving spec first event) — {} [record: {}]",
            t, arrivals.len(), window_hrs, THROUGHPUT_WALL_MEANING, RECORD_SOURCE
        ),
        _ => println!(
            "Throughput (wall-clock, includes awaiting-operator): unmeasured (fewer than 2 specs — no arrival window) — {} [record: {}]",
            THROUGHPUT_WALL_MEANING, RECORD_SOURCE
        ),
    }
    for line in active_throughput.human_lines() { println!("{}", line); }
    match avg_cycle_hrs {
        Some(avg) => println!("Cycle time: {:.1}h avg (planning -> done, {} completed specs) — {} [record: {}]", avg, completed_specs, CYCLE_MEANING, RECORD_SOURCE),
        None => println!("Cycle time: n/a (planning -> done, {} completed specs) — {} [record: {}]", completed_specs, CYCLE_MEANING, RECORD_SOURCE),
    }
    match queue_wait_hrs {
        Some(qw) => println!("Queue wait: {:.1}h avg (backlog -> planning, {} measured specs) — this IS the awaiting-operator dwell (same vector; see Awaiting operator)", qw, queue_wait_specs),
        None => println!("Queue wait:  n/a (backlog -> planning, {} measured specs) — this IS the awaiting-operator dwell (same vector; see Awaiting operator)", queue_wait_specs),
    }
    // AC-6: `CONSISTENT`/`INCONSISTENT` mean "the three figures agree", NOT "the check
    // could not run". The three arms follow the pre-registered precedence: zero
    // completed specs -> below the verdict floor (exactly one) -> the verdict arm.
    // Both unmeasured arms make an explicit NON-CLAIM (n/a), never a confident
    // CONSISTENT — the JSON keeps the two-value `verdict` enum + `measured:false`.
    match (completed_specs, computed_wip, rate_per_hr, rate_window_hrs, avg_cycle_hrs) {
        (0, ..) => println!(
            "Little's Law: WIP={} computed=n/a (insufficient completed data — 0 completed specs; no planning -> terminal cycle) [record: {}]",
            in_flight, RECORD_SOURCE
        ),
        (1, ..) => println!(
            "Little's Law: WIP={} computed=n/a (insufficient completed data — 1 completed spec; a verdict needs at least 2 completed specs) [record: {}]",
            in_flight, RECORD_SOURCE
        ),
        (n, Some(cw), Some(rate), Some(window_hrs), Some(avg)) => println!(
            "Little's Law: WIP={} computed={:.1} {} (rate={:.3}/hr over {:.1}h pipeline-active [{} completed specs] — {}; cycle={:.1}h planning->done [{} completed specs] — {}; band +-{:.0}% floor {:.1}) [record: {}]",
            in_flight, cw, verdict, rate, window_hrs, n, RATE_MEANING, avg, n, CYCLE_MEANING, BAND * 100.0, FLOOR_ITEMS, RECORD_SOURCE
        ),
        // Unreachable by construction: every shipped completed spec is a positive-length
        // interval, so `n >= 2` implies the rate, the window, the cycle mean and
        // `computed_wip` are all measured on the same completed-spec vector. Prints an
        // explicit NON-CLAIM, never a fabricated figure.
        (n, ..) => println!(
            "Little's Law: WIP={} computed=n/a (insufficient completed data — {} completed specs; inputs unmeasured) [record: {}]",
            in_flight, n, RECORD_SOURCE
        ),
    }
    for line in wip.human_lines() { println!("{}", line); }
    // ── The four KPIs (#3365, AC1-AC4) — ONE render site, `health` only ─────
    // `metrics` gains no copy: it reads the same store through a different spec
    // filter, so a second copy of one aggregation would be a duplicate-population
    // defect of exactly the class this spec removes.
    for line in tool_call_accuracy.human_lines() { println!("{}", line); }
    println!("{}", pass_k.human_line());
    println!("{}", latency.human_line());
    println!("{}", human_intervention.human_line());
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
    println!("Events by agent:");
    for (k, v) in &by_agent { println!("  {} : {}", k, v); }
    println!("Events by phase:");
    for (k, v) in &by_phase { println!("  {} : {}", k, v); }
    if overdue.is_empty() {
        println!("SLA-overdue blockers (>{}m): none", BLOCK_SLA_MINS);
    } else {
        println!("SLA-overdue blockers (>{}m):", BLOCK_SLA_MINS);
        for (id, mins) in &overdue { println!("  #{} blocked for {}m", id, mins); }
    }
    Ok(())
}

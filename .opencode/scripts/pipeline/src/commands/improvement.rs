//! The `improvement` read verb.

use crate::prelude::*;


/// `improvement` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    improvement_report(a.json)
}


pub(crate) fn improvement_report(json: bool) -> anyhow::Result<()> {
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

    // Spec set: issues the machine created (the productive work). Excludes the
    // orchestrator/harness logs that pollute raw counts.
    let spec_issues: std::collections::BTreeSet<String> = all.iter()
        .filter(|e| e.event_name == "create-issue")
        .filter_map(|e| e.entity.as_ref().and_then(|x| x.issue_id.clone()))
        .filter(|id| !is_fixture_issue(id))
        .collect();

    // A spec is REVISED if any later spec declares `feature.revised{revises == id}`.
    // This is the revealed rejection signal; the link lives forward on the follow-up.
    // (There is no `done -> planning` reopen to fold in — a post-merge defect is a
    // follow-up spec, not a reopened one.)
    let mut revised_targets: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    for e in &all {
        if e.event_name == "feature.revised" {
            if let Some(rev) = e.attributes.get("revises") {
                if spec_issues.contains(rev) { revised_targets.insert(rev.clone()); }
            }
        }
    }

    // Order specs by first event timestamp.
    let mut ordered: Vec<(i64, String)> = spec_issues.iter().map(|id| {
        let t = all.iter()
            .filter(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i == id).unwrap_or(false))
            .filter_map(|e| chrono::DateTime::parse_from_rfc3339(&e.ts).ok().map(|d| d.timestamp()))
            .min().unwrap_or(0);
        (t, id.clone())
    }).collect();
    ordered.sort();

    let mut created = 0usize;
    let mut accepted = 0usize;
    let mut revised = 0usize;
    let mut canceled = 0usize;
    let mut in_flight = 0usize;
    let mut linked = 0usize;
    let mut outcomes: Vec<bool> = Vec::new(); // true = accepted, false = revised
    for (_t, id) in &ordered {
        let evs: Vec<&ReadEvent> = all.iter()
            .filter(|e| e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|i| i == id).unwrap_or(false))
            .collect();
        created += 1;
        if evs.iter().any(|e| e.event_name == "create-issue" && e.attributes.get("revises").map(|v| v != "none").unwrap_or(false)) {
            linked += 1;
        }
        let is_canceled = evs.iter().any(|e| e.event_name == "close-issue" && e.attributes.get("closed_as").map(|v| v == "canceled").unwrap_or(false));
        let done = evs.iter().any(|e| e.event_name == "close-issue" || (e.event_name == "phase.started" && e.phase == "done"))
            || evs.iter().any(|e| e.event_name == "audit.verdict" && e.outcome == "passed");
        if done {
            if is_canceled || revised_targets.contains(id) {
                if is_canceled { canceled += 1; } else { revised += 1; outcomes.push(false); }
            } else {
                accepted += 1; outcomes.push(true);
            }
        } else {
            in_flight += 1;
        }
    }

    // Acceptance rate over resolved (accepted + revised) specs: Beta(1,1) mean +
    // Wilson 95% interval.
    let resolved = accepted + revised;
    let posterior_mean = (1.0 + accepted as f64) / (2.0 + resolved as f64);
    let (ci_lo, ci_hi) = wilson_ci(accepted, resolved);

    // Change test: split the resolved outcome sequence in half and compare rates.
    let n = outcomes.len();
    let (delta, z, decision) = if n >= 4 {
        let half = n / 2;
        let (a1, a2) = (outcomes[..half].iter().filter(|x| **x).count(), outcomes[half..].iter().filter(|x| **x).count());
        let (n1, n2) = (half, n - half);
        let (p1, p2) = (a1 as f64 / n1 as f64, a2 as f64 / n2 as f64);
        let se = ((p1 * (1.0 - p1) / n1 as f64) + (p2 * (1.0 - p2) / n2 as f64)).sqrt();
        let z = if se > 0.0 { (p2 - p1) / se } else { 0.0 };
        let d = if z > 1.96 { "improving" } else if z < -1.96 { "regressing" } else { "no detectable change" };
        (p2 - p1, z, d.to_string())
    } else {
        (0.0, 0.0, "insufficient data".to_string())
    };

    // Crow-AMSAA growth on the cumulative revised count vs spec index (λ t^β).
    // β < 1 = failure intensity falling (improvement). Uses only indices where the
    // cumulative count is > 0 (ln is undefined at 0).
    let mut xs: Vec<f64> = Vec::new();
    let mut ys: Vec<f64> = Vec::new();
    let mut cum = 0.0_f64;
    for (idx, (_t, id)) in ordered.iter().enumerate() {
        if revised_targets.contains(id) { cum += 1.0; }
        if cum > 0.0 { xs.push(((idx + 1) as f64).ln()); ys.push(cum.ln()); }
    }
    let beta_amsaa: Option<f64> = if xs.len() >= 3 && revised_targets.len() >= 3 {
        let mx = xs.iter().sum::<f64>() / xs.len() as f64;
        let my = ys.iter().sum::<f64>() / ys.len() as f64;
        let num: f64 = xs.iter().zip(&ys).map(|(x, y)| (x - mx) * (y - my)).sum();
        let den: f64 = xs.iter().map(|x| (x - mx) * (x - mx)).sum();
        if den > 0.0 { Some(num / den) } else { None }
    } else { None };

    let spec_rework = all.iter().filter(|e| is_rework(e) && e.entity.as_ref().and_then(|x| x.issue_id.as_ref()).map(|id| spec_issues.contains(id)).unwrap_or(false)).count();
    let throughput = if ordered.len() >= 2 {
        let span_h = ((ordered.last().unwrap().0 - ordered[0].0) as f64 / 3600.0).max(1.0);
        ordered.len() as f64 / span_h
    } else { 0.0 };

    // Root-cause mix — the SI's routing input for which lever to strengthen
    // (playbooks/curator.md: Class → Lever). Restarts carry `audit.verdict`
    // rootCause; the per-round loop carries `rework.rootcause` (the Architect's fix-plan
    // class). Most rounds burn in the rework loop, so the round mix is the primary source
    // and the restart mix is the fallback.
    let mut restart_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    for e in &all {
        match e.event_name.as_str() {
            "audit.verdict" if e.outcome == "failed" => {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *restart_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            "rework.rootcause" => {
                if let Some(rc) = e.attributes.get("rootCause") {
                    *rework_causes.entry(rc.clone()).or_insert(0) += 1;
                }
            }
            _ => {}
        }
    }
    let (dominant_root_cause_class, dominant_source, dominant_n, dominant_total): (Option<String>, Option<&'static str>, usize, usize) =
        if !rework_causes.is_empty() {
            (rework_causes.iter().max_by_key(|(_, v)| **v).map(|(k, _)| k.clone()), Some("per-round rework"), rework_causes.values().copied().max().unwrap_or(0), rework_causes.values().sum())
        } else if !restart_causes.is_empty() {
            (restart_causes.iter().max_by_key(|(_, v)| **v).map(|(k, _)| k.clone()), Some("restarts"), restart_causes.values().copied().max().unwrap_or(0), restart_causes.values().sum())
        } else {
            (None, None, 0, 0)
        };

    // Human-review outcome counts (research/27 §4.1b): the operator's explicit
    // accept/reject at the done window — the outcome signal the acceptance metric
    // pairs with (a `reject` is a revealed rejection even when no follow-up spec is
    // ever filed). Raw counts only; never a target.
    let mut review_accept = 0usize;
    let mut review_reject = 0usize;
    for e in &all {
        if e.event_name == "human.review" {
            match e.attributes.get("decision").map(|s| s.as_str()) {
                Some("accept") => review_accept += 1,
                Some("reject") => review_reject += 1,
                _ => {}
            }
        }
    }

    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "acceptance": {
                "resolved": resolved, "accepted": accepted, "revised": revised,
                "posterior_mean": posterior_mean, "ci95": [ci_lo, ci_hi],
                "delta_half_to_half": delta, "z": z, "decision": decision,
            },
            "revise_growth_amsaa_beta": beta_amsaa,
            "link_coverage": if created > 0 { Some(linked as f64 / created as f64) } else { None },
            "root_cause_mix_on_restarts": restart_causes,
            "rework_cause_mix_on_rounds": rework_causes,
            "dominant_root_cause_class": dominant_root_cause_class,
            "human_review": { "accept": review_accept, "reject": review_reject },
            "raw": {
                "specs_created": created, "accepted": accepted, "revised": revised,
                "canceled": canceled, "in_flight": in_flight,
                "spec_rework_total": spec_rework, "throughput_per_hr": throughput,
            },
            "integrity": if check_log_integrity()?.is_empty() { "OK" } else { "TAMPER DETECTED" },
        }))?);
        return Ok(());
    }
    println!("=== Self-Improvement (are we improving?) ===");
    if resolved == 0 {
        println!("Acceptance: no resolved specs yet ({} in flight, {} canceled)", in_flight, canceled);
    } else {
        println!("Acceptance: {:.0}% ({} accepted / {} resolved)  95% CI [{:.0}%, {:.0}%]",
            posterior_mean * 100.0, accepted, resolved, ci_lo * 100.0, ci_hi * 100.0);
    }
    println!("Trend (half vs half): {} (delta {:+.0}pp, z {:.2})", decision, delta * 100.0, z);
    println!("Human review: {} accepted, {} rejected (raw counts)", review_accept, review_reject);
    match beta_amsaa {
        Some(b) => println!("Reliability growth (Crow-AMSAA beta): {:.2} ({})", b, if b < 0.95 { "growing" } else if b > 1.05 { "degrading" } else { "stable" }),
        None => println!("Reliability growth (Crow-AMSAA beta): insufficient revision events (need >= 3)"),
    }
    println!("Link coverage: {}/{} specs declared a revision (raw: {} revised, {} canceled, {} in flight, {} rework loops)",
        linked, created, revised, canceled, in_flight, spec_rework);
    if let (Some(dc), Some(src)) = (&dominant_root_cause_class, dominant_source) {
        println!("Dominant root-cause class: {} ({} of {} {} classifications) — strengthen this class's lever per the Class → Lever table",
            dc, dominant_n, dominant_total, src);
    } else {
        println!("Dominant root-cause class: none recorded yet");
    }
    println!("Raw: {} created, {} accepted, {} revised, {} canceled, {} in flight; throughput {:.3}/hr",
        created, accepted, revised, canceled, in_flight, throughput);
    Ok(())
}

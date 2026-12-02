//! The audit evidence bundle — what the auditor is shown.

use crate::prelude::*;


// ── Fold-in: pipeline-audit (evidence bundle) ─────────────────────────────────

pub(crate) fn audit_evidence(issue: u32, json: bool) -> anyhow::Result<()> {
    let events = read_issue_events(issue);
    let mut phase_counts: BTreeMap<String, usize> = BTreeMap::new();
    for e in &events {
        *phase_counts.entry(e.phase.clone()).or_insert(0) += 1;
    }
    let rework = events.iter().filter(|e| is_rework(e)).count();
    let blocked = events.iter().filter(|e| e.outcome == "blocked" || e.event_name == "block").count();
    let (current_round, _) = retry_state(issue);
    let evidence_count = events.iter()
        .filter(|e| (e.event_name == "comment" && (e.message.contains("Evidence") || e.message.contains("Tests Runs"))) || e.event_name == "upload-evidence")
        .count();
    let plan = find_impl_plan(issue);
    // Guardrail (Spec #1499 false-PASS): `has_record` must mean "a real ## Tests Runs
    // comment exists" (not the SI's own verdict comment containing the words
    // Evidence/Verdict), and the verification signals come from the shared helper.
    let (evidence_on_plan, verdict_pass, plan_policy, live_evidence, verification_ok, _reason) = verification_status(issue);
    let has_record = evidence_on_plan;
    // Spec #2944 CU-G (R-5.2): validate env-tagged evidence against the intended
    // environment. A present-but-mismatched record is REJECTED (never deleted).
    let env_check = check_env_evidence(issue);
    let env_ok = !env_check.present || env_check.valid;
    let audit_ok = verification_ok && env_ok;
    // Linked-artifact status: the leader's verdict must see what it actually
    // steered — the merged spec PR. (Sub-issues were removed; the spec branch +
    // the plan's Evidence are the work record.)
    let spec_merged = run_gh(&["pr", "list", "--head", &format!("spec/{}", issue), "--state", "merged", "--json", "number"])
        .ok()
        .and_then(|out| serde_json::from_str::<serde_json::Value>(&out).ok())
        .and_then(|v| v.as_array().map(|a| !a.is_empty()))
        .unwrap_or(false);
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "issue": issue, "events": events.len(), "phase_counts": phase_counts,
            "rework_loops": rework, "blocked_count": blocked,
            "round": current_round,
            "tester_evidence_events": evidence_count,
            "evidence_on_plan": evidence_on_plan,
            "verdict_is_pass": verdict_pass,
            "has_gh_record": has_record,
            "verification_policy": plan_policy,
            "live_telemetry_evidence": live_evidence,
            "verification_ok": verification_ok,
            "env_evidence_present": env_check.present,
            "env_evidence_valid": env_check.valid,
            "env_evidence_reason": env_check.reason,
            "env_evidence_path": env_check.path,
            "audit_ok": audit_ok,
            "spec_pr_merged": spec_merged,
        }))?);
        return Ok(());
    }
    println!("=== Audit Evidence — Issue #{} ===", issue);
    println!("Events recorded: {}", events.len());
    println!("Phase distribution:");
    for (k, v) in &phase_counts { println!("  {} : {}", k, v); }
    println!("Rework loops (testing->implementation): {}", rework);
    println!("Round: {}", current_round);
    println!("Blocked count: {}", blocked);
    println!("Tester Evidence comments: {}", evidence_count);
    println!("Evidence on plan #{}: {}", plan.map(|p| p.to_string()).unwrap_or_else(|| "none".into()), evidence_on_plan);
    println!("Verdict is PASS: {}", verdict_pass);
    println!("GitHub record has Evidence comment: {}", has_record);
    println!("Verification policy (plan): {}", plan_policy);
    println!("Live telemetry evidence (telemetry_spans refs): {}", live_evidence);
    println!("Verification OK (evidence PASS + policy-live has telemetry): {}", verification_ok);
    // Spec #2944 CU-G (R-5.2): env-tagged evidence attribution. A present record
    // that disagrees with the intended environment is REJECTED here (the audit
    // never deletes it); an absent record is not a rejection.
    if !env_check.present {
        println!("Env evidence: none evaluated ({})", env_check.reason);
    } else if env_check.valid {
        println!("Env evidence: OK — {} ({})", env_check.reason, env_check.path);
    } else {
        println!("ENV EVIDENCE REJECTED: {} ({})", env_check.reason, env_check.path);
    }
    println!("Audit OK (verification + env evidence attribution): {}", audit_ok);
    println!("Spec PR merged: {}", spec_merged);
    println!();
    println!("Record verdict: pipeline-state.rs --action audit-record --issue {} --verdict success|restart [--phase <p> --reason <why>] [--body-file <audit-verdict.md>]", issue);
    Ok(())
}

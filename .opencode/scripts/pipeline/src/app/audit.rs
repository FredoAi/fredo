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


/// `audit` — moved VERBATIM out of the dispatcher (ST-5 / AC2). UNGATED. The
/// integrity gate runs first and FAILS CLOSED (exit 3) with no bundle.
pub(crate) fn audit_flow(a: &ActionArgs) -> anyhow::Result<()> {
    // Fold-in of pipeline-audit.rs. The SI's judgment must never rest on a
    // tampered record — always run the integrity gate as part of the bundle.
    //
    // FAIL CLOSED (#3243 harness defect (c)). This arm used to PRINT the
    // tamper verdict and then fall straight through to `audit_evidence`,
    // emitting a bundle (and, in `--json`, an `audit_ok` field) for a reader
    // to consume. That is inverted: the one action whose stated purpose is
    // "the SI's judgment must never rest on a tampered record" was the action
    // that did not stop. Both refusal arms exit non-zero and emit NO bundle,
    // so no downstream reader can consume a green result over a record the
    // gate could not vouch for.
    //
    // TRI-STATE: `Unverified` (the scan could not complete) fails closed too.
    // It is NOT "tampered" — the message says which it was, because
    // "unreadable" and "altered" call for different operator responses.
    let issue = req_issue(a)?;
    match log_integrity_state() {
        IntegrityState::Clean => {}
        IntegrityState::Tampered(problems) => {
            println!("RECORD INTEGRITY: TAMPER DETECTED ({}) — refusing the audit bundle", problems.len());
            for p in &problems { println!("  {}", p); }
            println!("FAILED CLOSED: no audit bundle was emitted. An audit must never rest on a tampered record — resolve the record (see REPORT) before re-running.");
            append_event(issue, "audit", &a.actor, current_phase(issue).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate refused the audit bundle: tamper detected")?;
            std::process::exit(3);
        }
        IntegrityState::Unverified(why) => {
            println!("RECORD INTEGRITY: COULD NOT VERIFY — refusing the audit bundle");
            println!("  {}", why);
            println!("FAILED CLOSED: no audit bundle was emitted. This is a MEASUREMENT failure, not evidence of tampering — an unreadable record is not a clean one. Restore the read (a concurrent writer, a lock, or a missing record dir) and retry; do NOT treat this as a tamper verdict.");
            append_event(issue, "audit", &a.actor, current_phase(issue).map(|p| p.as_str()).unwrap_or("audit"), "blocked", "record integrity gate could not complete the scan; audit bundle refused")?;
            std::process::exit(3);
        }
    }
    audit_evidence(issue, a.json)?;
    Ok(())
}


/// `audit-record` — moved VERBATIM out of the dispatcher (ST-5 / AC2).
pub(crate) fn audit_record_flow(a: &ActionArgs) -> anyhow::Result<()> {
    // SI verdict: posts the `## Audit Verdict` comment AND records the metric
    // event — one write path, one event, no separate `comment` step.
    let issue = req_issue(a)?;
    let verdict = a.verdict.as_deref().ok_or_else(|| anyhow::anyhow!("audit-record requires --verdict success|restart"))?;
    // Guardrail (Spec #1499 false-PASS): `--verdict success` fails CLOSED
    // unless the tester evidence substantiates a PASS under the plan's
    // verification policy. A static-only PASS, a FAIL, or no Evidence
    // comment cannot close a feature as done — the SI must restart instead.
    if verdict == "success" {
        // Spec #2944 CU-G (R-5.2): env-tagged evidence must be attributable
        // to the intended environment — a forged/mismatched record blocks the
        // success verdict (reject, never delete). Evaluated first so the
        // rejection is surfaced independently of the comment verdict.
        let env_check = check_env_evidence(req_issue(a)?);
        if env_check.present && !env_check.valid {
            let msg = format!("cannot record success: env evidence rejected — {}", env_check.reason);
            append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
            println!("BLOCKED: {}", msg);
            return Ok(());
        }
        let (_, _, _, _, verification_ok, reason, vnotes) = verification_status_with_notes(req_issue(a)?);
        if !verification_ok {
            let msg = format!("cannot record success: {}", reason);
            append_event(req_issue(a)?, "audit-record", &a.actor, "audit", "blocked", &msg)?;
            println!("BLOCKED: {}", msg);
            return Ok(());
        }
        for n in &vnotes {
            println!("NOTE: {}", n);
        }
        // Spike run profile (#3541 R-4 / AC4): a success verdict on a spike-profile
        // issue ALSO requires the spike gate — the same artefact contract as the
        // testing exit (the record shape, the independent content review, the outcome
        // agreement). A standard-profile success verdict is unchanged.
        if recorded_profile(issue).0 == "spike" {
            let (gate_ok, gate_reason) = spike_gate(issue);
            if !gate_ok {
                let msg = format!("cannot record success: {}", gate_reason);
                append_event(issue, "audit-record", &a.actor, "audit", "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
        }
    }
    // `phase` is derived from --phase for the Audit Verdict comment / event
    // message — it is the RECORDED restart target (the phase the post-audit
    // will exit to once the specialists have run). "audit" (the default)
    // means a success verdict.
    let phase = a.to_phase.as_deref().unwrap_or("audit");
    let reason = a.reason.as_deref().unwrap_or("");
    // Validate the restart target before any write: only the four real restart
    // phases are legal, and they are the exits of the POST-AUDIT phase (the
    // restart now routes audit → post-audit → <phase>; the Orchestrator runs
    // the post-audit → <phase> transition after the specialists ran). `done`
    // is rejected explicitly (a close, not a restart) — otherwise
    // `--verdict restart --phase done` would leave the issue open in `done`
    // with no close.
    // Structured root cause (SI-decision data): restarts MUST classify WHY —
    // defect (product code), technique (evidence/test method), environment
    // (wedges/wedges-adjacent), scope (AC ambiguity/PO decision) — as an
    // event attribute so improvement trends per category are queryable.
    let mut root_cause_attr: Option<(&str, &str)> = None;
    let restart_to = if verdict == "restart" {
        let to = Phase::from_str(phase)
            .ok_or_else(|| anyhow::anyhow!("audit-record restart requires --phase <backlog|planning|implementation|testing>"))?;
        if to == Phase::Done {
            anyhow::bail!("illegal restart phase: done");
        }
        if !is_legal_transition(Phase::PostAudit, to) {
            anyhow::bail!("illegal restart phase: {}", phase);
        }
        if let Some(rc) = a.root_cause.as_deref() {
            if !["defect", "technique", "environment", "scope"].contains(&rc) {
                anyhow::bail!("invalid --root-cause: {} (expected defect|technique|environment|scope)", rc);
            }
            root_cause_attr = Some(("rootCause", rc));
        }
        Some(to)
    } else {
        None
    };
    // The Audit Verdict comment implies a label swap (audit → post-audit) —
    // refuse to post it unless the issue is actually in the audit phase, so a
    // failed label swap can never leave a posted verdict behind (no half-state).
    let current = current_phase(issue)?;
    if current != Phase::Audit {
        let msg = format!("audit-record requires the issue to be in the audit phase (current: {})", current.as_str());
        append_event(issue, "audit-record", &a.actor, current.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    // Machine-stamped round: the restart names the round the next dispatch is
    // completing, so the timeline is round-tagged and the reason (missed-AC
    // list) is scoped to that round.
    let (round, _) = retry_state(issue);
    // The Auditor's structured body: `--body-file` (the `## Audit Verdict`
    // template draft, `.opencode/tmp/<issue>/audit-verdict.md`) if given, else
    // the conventional draft path, else a machine-synthesized default. The
    // machine owns the `## Audit Verdict` header + the `Verdict:` line +
    // the footer (anti-spoofing); the Auditor owns the per-AC detail. The
    // verdict is machine-known (`--verdict`), never parsed from the prose.
    let default_body = if verdict == "success" {
        format!("Verdict: **SUCCESS**\n\n{}", reason)
    } else {
        let rc_line = match a.root_cause.as_deref() {
            Some(rc) => format!("Root cause: **{}**.\n\n", rc),
            None => String::new(),
        };
        format!("Verdict: **RESTART → {} (round {})**\n\n{}Missed ACs to complete in round {}:\n{}", phase, round, rc_line, round, reason)
    };
    let raw_body = match a.body_file.as_deref() {
        Some(f) => std::fs::read_to_string(f)
            .map_err(|e| anyhow::anyhow!("cannot read --body-file {}: {}", f, e))?,
        None => {
            let conventional = project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("audit-verdict.md");
            if conventional.exists() { std::fs::read_to_string(&conventional)? } else { default_body }
        }
    };
    let detail = strip_leading_heading(&raw_body, "## Audit Verdict");
    // Guarantee a machine-parseable verdict line (the template's first content
    // line) so the audit/cleanup exit guards can read the verdict from the
    // posted comment even when the Auditor's draft omitted it.
    let detail = if detail.lines().any(line_has_audit_verdict) {
        detail
    } else {
        let verdict_line = if verdict == "success" {
            "Verdict: **SUCCESS**".to_string()
        } else {
            format!("Verdict: **RESTART → {} (round {})**", phase, round)
        };
        if detail.trim().is_empty() { verdict_line } else { format!("{}\n\n{}", verdict_line, detail) }
    };
    // Audit completeness (Spec #3352, AC1/AC3): the issue body's
    // `## Acceptance criteria` numbered bullets declare the AC set this verdict is
    // judged against, and the verdict's per-AC table must judge every declared id.
    // The refusal sits AFTER the verdict-line guarantee and BEFORE the temp write
    // and post, so it is reachable on every verdict that would otherwise post —
    // and it follows the EXISTING guard shape in this flow (a `guard.fired` event,
    // a `BLOCKED:` line, `return Ok(())`): exit 0, nothing posted, no label swap,
    // the draft KEPT. A non-zero exit would break the `audit-record` contract and
    // the pins assert the posted-comment count, never an exit code.
    //
    // THE MALFORMED ARM IS ASYMMETRIC BY VERDICT, and that asymmetry is the fix for
    // a two-exit deadlock (#3357). `audit` has exactly ONE exit producer —
    // `audit-record` (domain/guards.rs `Phase::Audit` requires the `## Audit Verdict`
    // comment, and no other action posts one) — so an arm that refuses BOTH verdicts
    // makes the phase unreachable in both directions: `audit → post-audit` is closed
    // AND `audit → <restart phase>` is closed, and nothing else in the model can move
    // the issue. The two verdicts make DIFFERENT claims, so they do not deserve the
    // same gate:
    //   * `success` CLAIMS completeness ("every declared AC is MET"). A declaration
    //     the machine cannot parse is a claim it cannot judge, so it stays REFUSED —
    //     but the refusal must name a remedy a LIVE role can execute (see below),
    //     because a refusal whose only fix no dispatchable actor can perform is the
    //     same deadlock one layer out.
    //   * `restart` makes NO completeness claim ("the work is wrong, redo it"). It
    //     needs no per-AC table to be actionable, and blocking it bought no safety —
    //     it only froze the issue. It therefore takes the SAME documented path as the
    //     `Absent` arm: post, and SAY that no completeness check was applied.
    // The forcing function survives: a malformed body can never reach `done`, because
    // the success arm still refuses it on every round it is presented.
    let issue_body = get_issue(issue)?.map(|i| i.body).unwrap_or_default();
    match declared_ac_ids(&issue_body) {
        AcDeclaration::Absent => {
            // Legacy and fixture issues must stay postable: no declaration means
            // no completeness claim can be judged, and that is SAID, not silent.
            println!(
                "NOTE: #{} carries no `## Acceptance criteria` heading — the audit verdict is posted without a per-AC completeness check",
                issue
            );
        }
        AcDeclaration::Malformed(why) => {
            // `--verdict` is not validated elsewhere, so the arms are EXPLICIT: only a
            // literal `restart` takes the post path. Anything else (a `success` claim,
            // or an unrecognised value) is refused — never silently posted as if it
            // made no claim.
            if verdict != "restart" {
                // A success claim over an unreadable declaration is exactly the
                // silent-incompleteness class #3352 closed — keep it refused. The
                // remedy names the actor that can actually perform it: `edit-issue`
                // is refused in `audit` for every actor except `product-owner`
                // (app/issues.rs), so the body correction is the PO's, and the
                // Orchestrator dispatches the PO at intake.
                let msg = format!(
                    "cannot record a SUCCESS verdict: the issue body's acceptance-criteria declaration is malformed - {}. A success verdict claims every declared AC is MET, and that claim cannot be judged against a declaration the machine cannot read. Remedy: correct the issue body's `## Acceptance criteria` bullets to the NUMBERED form (`- [ ] <n>. <observable>`) via `edit-issue --body-file <draft>` as product-owner (the only actor permitted to replace the body once a round is live), then re-run audit-record. A RESTART verdict makes no completeness claim and may be recorded now.",
                    why
                );
                append_event_attrs(issue, "guard.fired", &a.actor, "audit", "blocked", &msg,
                    &[("guardId", "audit_ac_coverage"), ("guardKey", "audit_verdict_ac_declaration_malformed"), ("failureClass", "malformed_ac_declaration"), ("site", "audit-record")])?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
            // A restart: post it. Name the malformation AND the remedy, so the defect
            // is visible on stdout and can be corrected in parallel — never as a
            // precondition that freezes the round.
            println!(
                "NOTE: #{} carries a MALFORMED `## Acceptance criteria` declaration ({}) — a restart verdict makes no completeness claim, so it is posted without a per-AC completeness check. This still blocks a SUCCESS verdict: correct the body's numbered bullets (product-owner, `edit-issue`) before the round's success verdict.",
                issue, why
            );
        }
        AcDeclaration::Declared(ids) => {
            if let Some((guard_id, guard_key, failure_class, msg)) = audit_verdict_ac_refusal(&detail, &ids) {
                append_event_attrs(issue, "guard.fired", &a.actor, "audit", "blocked", &msg,
                    &[("guardId", guard_id), ("guardKey", guard_key), ("failureClass", failure_class), ("site", "audit-record")])?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
        }
    }
    let body = ensure_author_footer(&format!("## Audit Verdict\n\n{}", detail), "auditor");
    let tmp = project_root()?.join(".opencode").join("tmp").join(format!("audit-{}.md", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(tmp.parent().unwrap())?;
    std::fs::write(&tmp, body)?;
    run_gh(&["issue", "comment", &issue.to_string(), "--body-file", tmp.to_str().unwrap()])?;
clear_comment_cache(issue);
    let _ = std::fs::remove_file(&tmp);
    let mut verdict_attrs: Vec<(&str, &str)> = vec![("verdict", verdict), ("phase", phase)];
    if let Some(rc) = root_cause_attr { verdict_attrs.push(rc); }
    // Spec size (best-effort): parsed from the posted plan's Effort line so the
    // `health` read verb can report the un-normalised `Spec size:` figure and the
    // A1 cap can read the plan sizing — not a size-normalised rework denominator.
    let sp = if verdict == "success" { parse_story_points(issue) } else { None };
    let sp_str = sp.map(|pts| pts.to_string());
    if let Some(s) = &sp_str {
        verdict_attrs.push(("storyPoints", s.as_str()));
        println!("SPEC SIZE RECORDED: {} story points", s);
    } else if verdict == "success" {
        println!("{}", NO_EFFORT_NOTE);
    }
    append_event_attrs(issue, "audit.verdict", &a.actor, phase,
        if verdict == "success" { "passed" } else { "failed" },
        reason, &verdict_attrs)?;
    // Post any pending timeline-comment drafts (a restart's authored
    // `fix-plan.md`, ...) BEFORE the destination
    // `phase.started` is appended below. The plan-comment decision counts
    // prior `implementation` `phase.started` entries to stamp
    // `## Fix Plan (round N)`; flushing AFTER the destination entry
    // double-counted it and stamped an off-by-one round (#2974). Mirror the
    // `transition` handler's ordering.
    post_pending_comments(issue, &a.actor, "audit", None, None)?;
    // The verdict IS the decision — drive the audit → post-audit handoff.
    // The post-audit phase is where the pipeline's self-improvement + the gate
    // merge run: the Curator records the durable lesson (record-improvement),
    // the specialists' pipeline edits are committed with the product-doc sync,
    // and the product docs are synced. The RECORDED verdict (success, or
    // restart + target phase — stamped on the `audit.verdict` event above and
    // in the Audit Verdict comment) tells the Orchestrator where the post-audit
    // exits to once the specialists have run: `transition post-audit →
    // cleanup` on success, or `transition post-audit → <phase>` on a restart.
    append_event(issue, "transition", &a.actor, "post-audit", "success", "audit -> post-audit (audit verdict recorded)")?;
    append_event_attrs(issue, "phase.completed", &a.actor, "audit", "success", "completed audit", &[("phase", "audit"), ("to", "post-audit")])?;
    append_event_attrs(issue, "phase.started", &a.actor, "post-audit", "success", "started post-audit", &[("phase", "post-audit"), ("from", "audit")])?;
    // Mirror the post-audit phase onto the GitHub project Status field (R-3.4):
    // audit-record is a phase-change path and previously wrote only a label. Best-effort
    // and one-way — a failure is recorded + surfaced, never fatal, and never changes the
    // phase (the `phase.started` append above is the anchor).
    let sync_outcome = sync_project_status(issue, "post-audit");
    if let Some(reason) = sync_failure_reason(&sync_outcome) {
        println!("[project-status] audit-record sync failure for #{}: {}", issue, reason);
    }
    if verdict == "success" {
        println!("AUDIT PASS -> POST-AUDIT (auto): #{} entered post-audit", issue);
    } else if let Some(to) = restart_to {
        println!("AUDIT RESTART -> POST-AUDIT (auto): #{} entered post-audit (recorded target: {})", issue, to.as_str());
    }
    println!("AUDIT RECORDED: {} on #{}", verdict, issue);
    Ok(())
}

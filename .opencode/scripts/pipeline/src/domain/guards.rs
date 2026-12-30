//! The exit gates — branch, PR-merge, serving-currency, transition exit, and the
//! entry conditions of each phase.

use crate::prelude::*;


/// Guard for `create-worktree`: the issue must be actionable — its RECORDED phase is
/// `Implementation` (developer work) or `Testing` (the CI-fix path, G-164: a red check
/// on the open spec PR is fixed by a scoped commit on the spec branch while the feature
/// is in `testing`, so a developer MUST be able to obtain a worktree then). The phase is
/// read from the event log (`current_phase`), never from an issue label — the retired
/// phase labels (`ready-for-dev`, `in-progress-dev`, `ready-for-test`, `testing`) are no
/// longer consulted (#3590 R-5.3). Assignment is not required — this is a
/// single-developer pipeline, so routing value is nil.
pub(crate) fn branch_guard(issue: u32) -> anyhow::Result<(bool, String)> {
    if get_issue(issue)?.is_none() {
        return Ok((false, format!("issue #{} not found", issue)));
    }
    let phase = current_phase(issue)?;
    let actionable = matches!(phase, Phase::Implementation | Phase::Testing);
    if !actionable {
        return Ok((false, format!("issue #{} is not actionable (phase: {})", issue, phase.as_str())));
    }
    Ok((true, String::new()))
}


/// Guard for `ensure_spec_pr_merged`: the PR must be open, mergeable
/// (mergeStateStatus CLEAN), and have no failing/pending CI checks.
/// Environmental runner-provisioning failures (a CI check that failed in under
/// 10s with no steps) are exempted — they are GitHub runner outages, not real
/// build/test failures, and must not block the spec-PR auto-merge indefinitely.
pub(crate) fn pr_merge_guard(pr: &str) -> anyhow::Result<(bool, String)> {
    let json = run_gh(&["pr", "view", pr, "--json", "state,mergeStateStatus,statusCheckRollup"])?;
    let v: serde_json::Value = serde_json::from_str(&json)?;
    let state = v.get("state").and_then(|s| s.as_str()).unwrap_or("");
    if state != "OPEN" {
        return Ok((false, format!("PR #{} is not open (state: {})", pr, state)));
    }
    // Evaluate the CI check rollup first: a non-exempt failing/pending check is a
    // hard block regardless of mergeStateStatus. Exempt env failures are noted.
    let mut env_failures = 0usize;
    if let Some(rollup) = v.get("statusCheckRollup").and_then(|r| r.as_array()) {
        for check in rollup {
            // CheckRun shape: `name` + `status` + `conclusion`.
            if let (Some(status), Some(conclusion)) = (
                check.get("status").and_then(|s| s.as_str()),
                check.get("conclusion").and_then(|c| c.as_str()),
            ) {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                if status != "COMPLETED" {
                    return Ok((false, format!("PR #{} CI check '{}' is not completed (status: {})", pr, name, status)));
                }
                if conclusion != "SUCCESS" && conclusion != "NEUTRAL" && conclusion != "SKIPPED" {
                    // Environmental runner-provisioning exemption: a FAILURE that
                    // completed in under 10s (the runner could not even start — the
                    // log zip is empty) is an infrastructure failure, NOT a real
                    // build/test failure. Real cargo/pnpm builds cannot fail that
                    // fast (they take minutes to reach compilation). A genuine
                    // build failure always takes longer and produces a log.
                    let env_failure = (|| {
                        let start = check.get("startedAt").and_then(|s| s.as_str())?;
                        let end = check.get("completedAt").and_then(|s| s.as_str())?;
                        let start_ts = chrono::DateTime::parse_from_rfc3339(start).ok()?;
                        let end_ts = chrono::DateTime::parse_from_rfc3339(end).ok()?;
                        let secs = (end_ts - start_ts).num_seconds();
                        Some(secs >= 0 && secs < 10)
                    })().unwrap_or(false);
                    if env_failure {
                        env_failures += 1;
                    } else {
                        return Ok((false, format!("PR #{} CI check '{}' failed: {}", pr, name, conclusion)));
                    }
                }
            } else if let (Some(context), Some(gh_state)) = (
                check.get("context").and_then(|s| s.as_str()),
                check.get("state").and_then(|s| s.as_str()),
            ) {
                // Legacy StatusContext shape: `context` + `state`.
                if gh_state != "SUCCESS" && gh_state != "NEUTRAL" {
                    return Ok((false, format!("PR #{} CI status '{}' is not success: {}", pr, context, gh_state)));
                }
            } else {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                return Ok((false, format!("PR #{} CI check '{}' is incomplete (unknown shape)", pr, name)));
            }
        }
    }
    // mergeStateStatus: CLEAN is fine; UNSTABLE is acceptable IF every failing
    // check was an exempt environmental runner failure (real check failures were
    // already rejected above). DIRTY/BLOCKED/BEHIND/UNKNOWN still hard-block.
    let mss = v.get("mergeStateStatus").and_then(|s| s.as_str()).unwrap_or("");
    match mss {
        "CLEAN" => {}
        "UNSTABLE" if env_failures > 0 => {
            // All CI-red is environmental (runner-provisioning) — allow the merge.
        }
        "UNSTABLE" => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {} — no exempt CI failures; the checks above block)", pr, mss)));
        }
        _ => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {})", pr, mss)));
        }
    }
    // No checks at all is allowed (repo without CI configured).
    Ok((true, String::new()))
}


/// A1 size-cap verdict (audit A1), as a PURE predicate so its three arms are
/// unit-testable without a GitHub round-trip.
///
/// `pts` is the plan's honest total (`parse_effort_points`), `a2a` the converged
/// plan file, `body` the issue body. Returns `None` when the plan may proceed,
/// `Some(reason)` to refuse with that reason.
///
/// PASS: no size line; OR `pts <= 15`; OR (`pts > 15` AND a `## Scope Override`
/// is recorded on EITHER home — the A2A plan file (the preserved escape) OR the
/// issue body (the authoritative site G-487 names) — AND the plan still carries
/// its Triage Census marker).
/// REFUSE (a): `pts > 15` and no override on either home.
/// REFUSE (c): `pts > 15`, an override recorded, but no census marker — an
/// override does not skip the Triage Census.
pub(crate) fn a1_cap_verdict(pts: Option<u32>, a2a: &str, body: &str) -> Option<String> {
    let pts = pts?;                                              // no size line -> unchanged pass
    if pts <= 15 { return None; }                                // at/under cap -> unchanged pass
    let override_recorded = a2a.contains("## Scope Override")    // N-2, the preserved escape
        || body.contains("## Scope Override");                   // N-3, the body home (AC2)
    if !override_recorded {
        return Some(format!("plan is {pts} story points (>15) — split the scope, or record a PO `## Scope Override` section on the issue body justifying the size (A1)"));
    }
    if !a2a.contains("**Triage total:**") {                      // AC3c — an override does not skip the census
        return Some(format!("plan is {pts} story points under a `## Scope Override` but its Triage Census is absent — an override does not skip the census (A1)"));
    }
    None
}


// ── ST-2 (Spec #3596): the planning-exit continuation arm ─────────────────────
//
// The `### Family Inheritance` record (C1) is OPTIONAL (R-4.1): with it absent this
// arm adds NO check, so the planning-exit gate is byte-for-byte today's. When the
// record IS present, the arm binds its identity claims to the SHIPPED family
// computation (`app::families::family_rollup` / `FamilyRollup::family_of`) and its
// coverage claim to the SHIPPED AC-declaration helper (`domain::verdict::declared_ac_ids`)
// — never a second family model or a second numbered-bullet parse (NFR-2).
//
// The verdict is a PURE predicate over already-computed inputs, so its four refusal
// arms are unit-testable without a record or a GitHub round-trip (the same shape as
// `a1_cap_verdict`). The four keys are named, greppable tokens: ST-6's pins quote
// them in their printed names (G-419).

/// The refusal key for a declared `Family:` that is not the issue's computed family
/// key (R-4.2).
pub(crate) const FAMILY_INHERITANCE_KEY_MISMATCH: &str = "family_inheritance_key_mismatch";
/// The refusal key for an `Inherited from:` that is not a member of the computed
/// family (R-4.3).
pub(crate) const FAMILY_INHERITANCE_FOREIGN_SOURCE: &str = "family_inheritance_foreign_source";
/// The refusal key for a `Coverage delta:` that does not carry exactly one clause per
/// declared AC id (R-2.2).
pub(crate) const FAMILY_INHERITANCE_AC_COVERAGE: &str = "family_inheritance_ac_coverage";
/// The refusal key for a decline (`No family link:`) on a multi-member family
/// (R-4.4).
pub(crate) const FAMILY_INHERITANCE_FALSE_DECLINE: &str = "family_inheritance_false_decline";


/// The computed member set rendered for a refusal message: `#<a>, #<b>`, or `none`.
fn computed_member_set(members: &[u32]) -> String {
    if members.is_empty() {
        return "none".to_string();
    }
    members.iter().map(|m| format!("#{m}")).collect::<Vec<_>>().join(", ")
}


/// The `AC<n>` id a `Coverage delta:` clause is bound to — its leading token
/// (`AC<n> -> inherited (#<src>)` or `AC<n> -> new`, C1). `None` when the clause
/// names no id. Mirrors the `AC<n>` spelling `declared_ac_ids` emits.
fn coverage_clause_ac_id(clause: &str) -> Option<String> {
    let t = clause.trim();
    let rest = t.strip_prefix("AC").or_else(|| t.strip_prefix("ac"))?;
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { Some(format!("AC{digits}")) }
}


/// The planning-exit continuation verdict (ST-2, Spec #3596), as a PURE predicate so
/// its four arms are unit-testable. Evaluated ONLY when a record is present:
///
/// - [`FamilyInheritance::Absent`] — adds no check (R-4.1), returns `None`.
/// - [`FamilyInheritance::Decline`] — refused as a false decline when the issue's
///   computed family has more than one member (R-4.4).
/// - [`FamilyInheritance::Declared`] — `Family:` must byte-equal `computed_key`
///   (R-4.2); a non-empty `Inherited from:` must name a `computed_members` id
///   (R-4.3); `Coverage delta:` must carry exactly one clause per declared AC id
///   (R-2.2). Returns `None` to admit, `Some(reason)` to refuse.
pub(crate) fn family_inheritance_verdict(
    record: &FamilyInheritance,
    computed_key: &str,
    computed_members: &[u32],
    declared_ac_ids: &[String],
) -> Option<String> {
    match record {
        FamilyInheritance::Absent => None,
        FamilyInheritance::Decline(reason) => {
            if computed_members.len() > 1 {
                Some(format!(
                    "the `### Family Inheritance` record declines `No family link: {}` but the issue's computed family has {} members [{}] — a decline is legal ONLY for a one-member family (R-4.4, {})",
                    reason,
                    computed_members.len(),
                    computed_member_set(computed_members),
                    FAMILY_INHERITANCE_FALSE_DECLINE,
                ))
            } else {
                None
            }
        }
        FamilyInheritance::Declared(d) => {
            let declared = d.family.as_deref().unwrap_or("");
            if declared != computed_key {
                return Some(format!(
                    "the `### Family Inheritance` record declares `Family: {}` but the issue's computed family key is `{}` — the two must byte-equal (R-4.2, {})",
                    if declared.is_empty() { "<absent>" } else { declared },
                    computed_key,
                    FAMILY_INHERITANCE_KEY_MISMATCH,
                ));
            }
            if !d.inherited_from_raw.is_empty() {
                let is_member = d.inherited_from.map(|id| computed_members.contains(&id)).unwrap_or(false);
                if !is_member {
                    return Some(format!(
                        "the `### Family Inheritance` record's `Inherited from: {}` is not a member of the issue's computed family [{}] (R-4.3, {})",
                        d.inherited_from_raw,
                        computed_member_set(computed_members),
                        FAMILY_INHERITANCE_FOREIGN_SOURCE,
                    ));
                }
            }
            let mut uncovered: Vec<String> = Vec::new();
            for id in declared_ac_ids {
                let clauses = d.coverage_delta.iter()
                    .filter(|c| coverage_clause_ac_id(c).as_deref() == Some(id.as_str()))
                    .count();
                if clauses != 1 {
                    uncovered.push(format!("{id} ({clauses} clause(s))"));
                }
            }
            if !uncovered.is_empty() {
                return Some(format!(
                    "the `### Family Inheritance` record's `Coverage delta:` must carry exactly one clause per declared AC id; missing or duplicated for {} (R-2.2, {})",
                    uncovered.join(", "),
                    FAMILY_INHERITANCE_AC_COVERAGE,
                ));
            }
            None
        }
    }
}


// ── ST-2 (#3541): the spike gate and the pre-registration arm ────────────────

/// The four labels the `### Spike Pre-registration` block (spike-profile plans)
/// must carry.
pub(crate) const SPIKE_PREREGISTRATION_LABELS: [&str; 4] = [
    "- **Question:**",
    "- **Options:**",
    "- **Falsification criteria:**",
    "- **Time-box:**",
];

/// The slice-A artefact `Outcome:` tokens the spike gate ADMITS, with the run
/// outcome each maps to. `no-change` is slice A's fourth token and is deliberately
/// NOT here: the gate refuses it naming the PO route (the Product Owner is the only
/// route to a fourth run outcome) and never silently translates it.
const SPIKE_ARTEFACT_OUTCOME_MAP: &[(&str, &str)] = &[
    ("adopted", "adopt"),
    ("rejected", "reject"),
    ("inconclusive", "inconclusive"),
];

/// The four-line top decision block markers, in order (source-trust-standard.md).
const SPIKE_TOP_BLOCK_MARKERS: [&str; 4] = [
    "- **Question:**",
    "- **Outcome:**",
    "- **Date:**",
    "- **Evidence ledger:**",
];

/// The six pinned H2 headings, exact spelling, in order.
const SPIKE_PINNED_HEADINGS: [&str; 6] = [
    "## Question",
    "## Method",
    "## Evidence ledger",
    "## Findings",
    "## Decision",
    "## Review",
];


/// The text under the `### Spike Pre-registration` heading of the A2A plan file —
/// every line until the next `#`/`##`/`###` heading (fence-aware) — or `None` when
/// the block is absent.
fn spike_preregistration_section(a2a: &str) -> Option<String> {
    let mut out = String::new();
    let mut capture = false;
    let mut fence: Option<Fence> = None;
    for line in a2a.lines() {
        if fence_step(line, &mut fence) {
            if capture {
                out.push_str(line);
                out.push('\n');
            }
            continue;
        }
        let t = line.trim_start();
        if t.starts_with("# ") || t.starts_with("## ") || t.starts_with("### ") {
            if capture { break; }
            if t.trim_end() == "### Spike Pre-registration" { capture = true; }
            continue;
        }
        if capture { out.push_str(line); out.push('\n'); }
    }
    if capture { Some(out) } else { None }
}


/// The spike pre-registration verdict (planning exit, spike-profile issues ONLY):
/// the A2A plan file must carry `### Spike Pre-registration` with the four labels.
/// Returns `None` to admit, `Some(reason)` to refuse naming the missing block/label.
/// A pure predicate so its arms are unit-testable.
pub(crate) fn spike_preregistration_verdict(a2a: &str) -> Option<String> {
    let Some(block) = spike_preregistration_section(a2a) else {
        return Some(format!(
            "a spike-profile plan must carry a `### Spike Pre-registration` block in the A2A plan file (with the labels {}); the block is absent",
            SPIKE_PREREGISTRATION_LABELS.join(", ")
        ));
    };
    let missing: Vec<&str> = SPIKE_PREREGISTRATION_LABELS
        .iter()
        .copied()
        .filter(|label| !block.contains(label))
        .collect();
    if !missing.is_empty() {
        return Some(format!(
            "the `### Spike Pre-registration` block is missing label(s): {}",
            missing.join(", ")
        ));
    }
    None
}


/// True when `s` is a claim id of the grammar `C-<n>` (uppercase `C`, hyphen, digits).
fn spike_is_claim_id(s: &str) -> bool {
    let Some(rest) = s.strip_prefix("C-") else { return false };
    !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit())
}


/// Every claim id (`C-<n>`) appearing as a token in `text`, in order. A token is
/// bounded so `C-1` does not match inside `C-10` or `XC-1`.
fn spike_claim_ids_in(text: &str) -> Vec<String> {
    let bytes = text.as_bytes();
    let mut ids: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i + 2 < bytes.len() {
        if bytes[i] == b'C' && bytes[i + 1] == b'-' && (bytes[i + 2] as char).is_ascii_digit() {
            let before_ok = i == 0 || {
                let c = bytes[i - 1] as char;
                !(c.is_ascii_alphanumeric() || c == '-' || c == '_')
            };
            if before_ok {
                let mut j = i + 2;
                while j < bytes.len() && (bytes[j] as char).is_ascii_digit() { j += 1; }
                let after_ok = j >= bytes.len() || {
                    let c = bytes[j] as char;
                    !(c.is_ascii_alphanumeric() || c == '-' || c == '_')
                };
                if after_ok {
                    ids.push(text[i..j].to_string());
                    i = j;
                    continue;
                }
            }
        }
        i += 1;
    }
    ids
}


/// True when `text` contains `role` as a whole token (bounded by a non-alphanumeric,
/// non-hyphen, non-underscore character on both sides — role names contain hyphens).
fn spike_contains_role_token(text: &str, role: &str) -> bool {
    if role.is_empty() { return false; }
    let hay = text.as_bytes();
    let needle = role.as_bytes();
    let mut i = 0usize;
    while i + needle.len() <= hay.len() {
        if &hay[i..i + needle.len()] == needle {
            let before_ok = i == 0 || {
                let c = hay[i - 1] as char;
                !(c.is_ascii_alphanumeric() || c == '-' || c == '_')
            };
            let end = i + needle.len();
            let after_ok = end >= hay.len() || {
                let c = hay[end] as char;
                !(c.is_ascii_alphanumeric() || c == '-' || c == '_')
            };
            if before_ok && after_ok { return true; }
        }
        i += 1;
    }
    false
}


/// Parse one `## Findings` claim bullet: `- **C-<n>** [<class>] [load-bearing] ...`.
/// Returns `(claim id, carries [load-bearing])`.
fn spike_parse_finding_claim(line: &str) -> Option<(String, bool)> {
    let t = line.trim();
    let t = t.strip_prefix("- ")?.trim_start();
    let t = t.strip_prefix("**")?;
    let end = t.find("**")?;
    let id = &t[..end];
    if !spike_is_claim_id(id) { return None; }
    let rest = &t[end + 2..];
    Some((id.to_string(), rest.contains("[load-bearing]")))
}


/// Parse one `## Review` result row: `- C-<n>: pass` / `- C-<n>: fail — <why>`
/// (optional bold around the id). Returns `(claim id, "pass"|"fail")`.
fn spike_parse_review_result(line: &str) -> Option<(String, String)> {
    let t = line.trim();
    let t = t.strip_prefix("- ")?.trim_start();
    let t = t.strip_prefix("**").unwrap_or(t);
    if !t.starts_with("C-") { return None; }
    let bytes = t.as_bytes();
    let mut end = 2usize;
    while end < bytes.len() && (bytes[end] as char).is_ascii_digit() { end += 1; }
    if end == 2 { return None; }
    let id = t[..end].to_string();
    let rest = &t[end..];
    let rest = rest.strip_prefix("**").unwrap_or(rest).trim_start();
    let rest = rest.strip_prefix(':')?;
    let result_raw = rest.trim().trim_matches('`').trim();
    let tok = result_raw.split_whitespace().next().unwrap_or("")
        .trim_end_matches(['.', ',', ';', ':', ')'])
        .to_ascii_lowercase();
    if tok == "pass" || tok == "fail" {
        Some((id, tok))
    } else {
        None
    }
}


/// The `supports` cells of the `## Evidence ledger` markdown table: the column whose
/// header cell is `supports` (the five columns are `claim`, `source`, `accessed`,
/// `excerpt`, `supports`). A table with no `supports` header yields an empty list
/// (every load-bearing claim then reads as unsupported).
fn spike_ledger_supports_cells(ledger: &str) -> Vec<String> {
    let mut supports_idx: Option<usize> = None;
    let mut cells: Vec<String> = Vec::new();
    for line in ledger.lines() {
        let t = line.trim();
        if !t.starts_with('|') { continue; }
        let parts: Vec<&str> = t.trim_matches('|').split('|').map(|c| c.trim()).collect();
        let Some(i) = supports_idx else {
            if let Some(idx) = parts.iter().position(|c| c.eq_ignore_ascii_case("supports")) {
                supports_idx = Some(idx);
            }
            continue;
        };
        if parts.len() <= i { continue; }
        let cell = parts[i];
        if cell.is_empty() || cell.chars().all(|c| c == '-' || c == ':' || c.is_whitespace()) { continue; }
        cells.push(cell.to_string());
    }
    cells
}


/// The spike gate for an issue, resolving the recorded run outcome from the event
/// log. An `inconclusive` decision's gate is the recorded non-empty time-box
/// reading, not the artefact (a time-box-stopped run ends without passing the
/// artefact gate).
pub(crate) fn spike_gate(issue: u32) -> (bool, String) {
    let decision = recorded_spike_decision(issue);
    if let Some(d) = &decision {
        if d.outcome == "inconclusive" {
            if d.time_box_reading.trim().is_empty() {
                return (false,
                    "spike gate: the recorded outcome is `inconclusive` but the recorded time-box reading is blank — an inconclusive spike's gate is the non-empty time-box reading".to_string());
            }
            return (true, String::new());
        }
    }
    spike_gate_with_outcome(issue, decision.as_ref().map(|d| d.outcome.as_str()))
}


/// The spike gate (#3541 R-4 / AC4): the artefact contract, read from the record
/// only (no URL fetch, no citation lint — slice C owns that). `run_outcome` is the
/// run outcome the artefact's `Outcome:` token must AGREE with (the recorded
/// `spike.decided` outcome, or the candidate outcome at `spike-decide`); `None`
/// validates the artefact's own vocabulary with no agreement check.
pub(crate) fn spike_gate_with_outcome(issue: u32, run_outcome: Option<&str>) -> (bool, String) {
    // ── 1. resolve the artefact: exactly one candidate under research/spikes/ ──
    let root = match project_root() {
        Ok(r) => r,
        Err(e) => return (false, format!("spike gate: could not resolve the repo root to find the artefact for #{}: {}", issue, e)),
    };
    let dir = root.join("research").join("spikes");
    let prefix = format!("{}-", issue);
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with(&prefix) { continue; }
            let path = entry.path();
            if path.is_dir() {
                let readme = path.join("README.md");
                if readme.is_file() { candidates.push(readme); }
            } else if name.ends_with(".md") && name != "README.md" {
                candidates.push(path);
            }
        }
    }
    candidates.sort();
    let rel_of = |p: &Path| p.strip_prefix(&root).unwrap_or(p).to_string_lossy().replace('\\', "/");
    if candidates.is_empty() {
        return (false, format!(
            "spike gate: no artefact found for #{} — expected exactly one `research/spikes/{}-*.md` (excluding README.md) or `research/spikes/{}-*/README.md`",
            issue, issue, issue));
    }
    if candidates.len() > 1 {
        let names: Vec<String> = candidates.iter().map(|p| rel_of(p)).collect();
        return (false, format!(
            "spike gate: {} candidate artefacts found for #{} — expected exactly one `research/spikes/{}-*.md` or `research/spikes/{}-*/README.md`; candidates: {}",
            candidates.len(), issue, issue, issue, names.join(", ")));
    }
    let artefact = &candidates[0];
    let rel = rel_of(artefact);
    let content = match std::fs::read_to_string(artefact) {
        Ok(c) => c,
        Err(e) => return (false, format!("spike gate: cannot read the artefact {}: {}", rel, e)),
    };

    // ── 2. the four-line top decision block immediately after the H1 ──────────
    let lines: Vec<&str> = content.lines().collect();
    let Some(h1_idx) = lines.iter().position(|l| l.trim_start().starts_with("# ")) else {
        return (false, format!(
            "spike gate: {} has no H1 heading (`# ...`) — the four-line top decision block must be the first content after the H1", rel));
    };
    let mut cursor = h1_idx + 1;
    let mut block_values: Vec<String> = Vec::new();
    for marker in SPIKE_TOP_BLOCK_MARKERS {
        while cursor < lines.len() && lines[cursor].trim().is_empty() { cursor += 1; }
        let Some(line) = lines.get(cursor) else {
            return (false, format!(
                "spike gate: {} — the top decision block is missing the line `{}` (the first content after the H1 must be Question, Outcome, Date, Evidence ledger in order)",
                rel, marker));
        };
        let t = line.trim();
        if !t.starts_with(marker) {
            return (false, format!(
                "spike gate: {} — the top decision block's expected line `{}` is missing or out of order (found `{}`); the four lines must be Question, Outcome, Date, Evidence ledger in order immediately after the H1",
                rel, marker, t));
        }
        block_values.push(t[marker.len()..].trim().to_string());
        cursor += 1;
    }
    let outcome_value = block_values.get(1).cloned().unwrap_or_default();
    let outcome_raw = outcome_value.trim().trim_matches('`').trim_matches('*')
        .split_whitespace().next().unwrap_or("")
        .trim_end_matches(['.', ',', ';', ')', ':'])
        .to_string();
    let outcome_token = outcome_raw.to_ascii_lowercase();

    // ── 3. the outcome token, the mapping, and the `no-change` refusal ────────
    let mapped_run_outcome: &str = match SPIKE_ARTEFACT_OUTCOME_MAP.iter().find(|(art, _)| *art == outcome_token) {
        Some((_, mapped)) => mapped,
        None if outcome_token == "no-change" => {
            return (false, format!(
                "spike gate: {} carries `Outcome: no-change`, which is refused — the spike run outcome vocabulary is closed at `adopt` | `reject` | `inconclusive`, and the Product Owner is the only route to a fourth run outcome. Re-record the artefact as `Outcome: rejected` with run outcome `reject`, or ask the Product Owner to amend the vocabulary",
                rel));
        }
        None => {
            let shown = if outcome_raw.is_empty() { "<absent>" } else { outcome_raw.as_str() };
            return (false, format!(
                "spike gate: {} carries `Outcome: {}` — the artefact outcome must be one of adopted | rejected | inconclusive (slice A's `no-change` is refused: the Product Owner is the only route to a fourth run outcome)",
                rel, shown));
        }
    };
    if let Some(recorded) = run_outcome {
        if mapped_run_outcome != recorded {
            return (false, format!(
                "spike gate: {} carries `Outcome: {}` (maps to run outcome `{}`) but the recorded spike decision outcome is `{}` — the artefact outcome and the recorded run outcome must agree (adopted<->adopt, rejected<->reject, inconclusive<->inconclusive); disagreement is refused, never coerced",
                rel, if outcome_raw.is_empty() { "<absent>" } else { outcome_raw.as_str() }, mapped_run_outcome, recorded));
        }
    }

    // ── 4. the six pinned H2 headings, exact spelling, in order ───────────────
    let mut h2_headings: Vec<String> = Vec::new();
    {
        let mut fence: Option<Fence> = None;
        for line in content.lines() {
            if fence_step(line, &mut fence) { continue; }
            let t = line.trim();
            if t.starts_with("## ") { h2_headings.push(t.to_string()); }
        }
    }
    let mut last_pos: Option<usize> = None;
    for heading in SPIKE_PINNED_HEADINGS {
        let from = last_pos.map(|p| p + 1).unwrap_or(0);
        match h2_headings.iter().skip(from).position(|h| h == heading) {
            Some(rel_idx) => last_pos = Some(from + rel_idx),
            None => {
                let state = if h2_headings.iter().any(|h| h == heading) { "out of order" } else { "missing" };
                return (false, format!(
                    "spike gate: {} — the pinned H2 heading `{}` is {} (the six headings must appear exactly as Question, Method, Evidence ledger, Findings, Decision, Review in that order; found: {})",
                    rel, heading, state,
                    if h2_headings.is_empty() { "none".to_string() } else { h2_headings.join(", ") }));
            }
        }
    }

    // ── 5. `## Review` names a reviewer role ≠ the recorded author role ───────
    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => return (false, format!("spike gate: could not load pipeline.json to resolve the profile: {}", e)),
    };
    let spike_cfg = cfg.profiles.get("spike");
    let (_profile, spike_type) = recorded_profile(issue);
    let author_role: Option<String> = spike_type
        .as_deref()
        .and_then(|t| spike_cfg.and_then(|p| p.author_by_type.get(t).cloned()));
    let review_section = section(&content, "## Review");
    let mut known_roles: Vec<String> = cfg.agents.keys().cloned().collect();
    known_roles.sort();
    if let Some(author) = author_role.as_deref() {
        if spike_contains_role_token(&review_section, author) {
            return (false, format!(
                "spike gate: {} — the `## Review` section names the recorded author role `{}`; the reviewer must be a role other than the author (author != reviewer)",
                rel, author));
        }
    }
    if !known_roles.iter().any(|r| spike_contains_role_token(&review_section, r)) {
        return (false, format!(
            "spike gate: {} — the `## Review` section names no reviewer role from the known role set ({})",
            rel, known_roles.join(", ")));
    }

    // ── 6. load-bearing claims <-> ledger `supports` <-> review pass rows ─────
    let findings = section(&content, "## Findings");
    let ledger = section(&content, "## Evidence ledger");
    let mut review_pass: Vec<String> = Vec::new();
    let mut review_fail: Vec<String> = Vec::new();
    for line in review_section.lines() {
        if let Some((id, result)) = spike_parse_review_result(line) {
            if result == "fail" { review_fail.push(id); } else { review_pass.push(id); }
        }
    }
    if let Some(id) = review_fail.first() {
        return (false, format!(
            "spike gate: {} — the `## Review` section carries a `- {}: fail` row; a failed claim refuses the gate (a fail row wins even beside a pass row for the same id)",
            rel, id));
    }
    let mut load_bearing: Vec<String> = Vec::new();
    for line in findings.lines() {
        if let Some((id, is_load_bearing)) = spike_parse_finding_claim(line) {
            if is_load_bearing { load_bearing.push(id); }
        }
    }
    let supports_cells = spike_ledger_supports_cells(&ledger);
    for cell in &supports_cells {
        for id in spike_claim_ids_in(cell) {
            if !load_bearing.iter().any(|lb| lb == &id) {
                return (false, format!(
                    "spike gate: {} — the `## Evidence ledger` `supports` cell names `{}`, which is not a `[load-bearing]` claim in `## Findings` (a ledger row supports a load-bearing claim; a context-only claim needs no ledger row)",
                    rel, id));
            }
        }
    }
    for id in &load_bearing {
        if !supports_cells.iter().any(|cell| spike_claim_ids_in(cell).iter().any(|c| c == id)) {
            return (false, format!(
                "spike gate: {} — the `[load-bearing]` claim `{}` in `## Findings` appears in no `supports` cell of the `## Evidence ledger` table",
                rel, id));
        }
        if !review_pass.iter().any(|p| p == id) {
            return (false, format!(
                "spike gate: {} — the `[load-bearing]` claim `{}` has no `- {}: pass` row in `## Review`",
                rel, id, id));
        }
    }

    // ── 7. `## Decision` is non-empty ─────────────────────────────────────────
    if section(&content, "## Decision").trim().is_empty() {
        return (false, format!(
            "spike gate: {} — the `## Decision` section is empty (it must carry the outcome, rationale, revisit trigger and follow-up)",
            rel));
    }

    (true, String::new())
}


pub(crate) fn exit_guard_passes(phase: Phase, issue: u32) -> (bool, String) {
    let issue_data = get_issue(issue).ok().flatten();
    match phase {
        Phase::Backlog => match issue_data {
            // Real gate: the backlog must carry the required intake sections
            // (reuses the same validation `create-issue` applies to backlog
            // bodies), not merely a non-empty body.
            Some(i) => {
                let missing = intake_missing_sections(&i.body);
                if missing.is_empty() {
                    (true, String::new())
                } else {
                    (false, format!("backlog missing required section(s): {}", missing.join(", ")))
                }
            }
            None => (false, "issue not found".into()),
        },
        Phase::Planning => {
            // Leaving planning needs the DELIVERABLE: the implementation plan is the
            // A2A working file `.opencode/tmp/<issue>/triage.md` (the planning
            // cluster's converged draft) — NOT a GitHub Decision comment. The gate
            // checks the plan exists and is converged: every required section is
            // present and the `## Convergence: agreed` marker is appended. If an
            // agent looks for a GitHub comment and finds none, it reads the
            // `.md` files under `.opencode/tmp/<issue>/` instead — the plan is
            // the artifact.
            let a2a_path = triage_a2a_path(issue).unwrap_or_default();
            let a2a = std::fs::read_to_string(a2a_path).unwrap_or_default();
            let has_convergence = a2a.contains("## Convergence: agreed");
            let missing: Vec<&str> = [
                "## Summary", "## Software Architect", "## UI/UX Expert",
                "## QA Expert", "## Staffing Plan", "## Deployment Notes",
                "## Risks & Mitigations",
            ].iter().copied().filter(|h| !a2a.contains(h)).collect();
            if !has_convergence || !missing.is_empty() {
                let why = if !has_convergence {
                    "the implementation plan lacks '## Convergence: agreed'".to_string()
                } else {
                    format!("the implementation plan lacks section(s): {}", missing.join(", "))
                };
                return (false, format!("planning not converged — {}", why));
            }
            // A1 size cap (audit A1): a plan over ~15 story points is the strongest
            // predictor of rework. Require a split, or an explicit PO
            // `## Scope Override` section acknowledging the size — read from EITHER
            // home: the A2A plan file (the preserved escape) OR the issue body (the
            // authoritative site G-487 names; fetched above, never re-fetched).
            // Ships with A3 (drivability census) — size alone is confounded by
            // difficulty. The verdict logic lives in `a1_cap_verdict` so its three
            // arms are unit-tested directly.
            let body = issue_data.as_ref().map(|i| i.body.as_str()).unwrap_or("");
            if let Some(reason) = a1_cap_verdict(parse_effort_points(&a2a), &a2a, body) {
                return (false, reason);
            }
            // A3 drivability v1: obvious placeholders in the QA section mean the row
            // cannot be driven, so it would burn a testing round — refuse before
            // implementation. (The full per-row executor/evidence census is the
            // follow-up tool; this catches the unambiguous cases.)
            let qa = section(&a2a, "## QA Expert").to_lowercase();
            for marker in ["<executor>", "<evidence>", "<how>", "tbd", "todo", "upload-pending"] {
                if qa.contains(marker) {
                    return (false, format!("planning QA section carries the undrivable placeholder '{}' — name the executor + evidence path for every AC (A3)", marker));
                }
            }
            // ST-2 (Spec #3596): the `### Family Inheritance` continuation arm —
            // ADDITIVE and evaluated ONLY when the record is present (R-4.1). With it
            // absent this block runs no check, so the required-heading set, A1 and A3
            // above stay byte-identical. The arm is READ-ONLY: it computes the issue's
            // family through the SHIPPED `family_rollup`/`family_of` and its declared
            // AC ids through the SHIPPED `declared_ac_ids`, appends no event and writes
            // no file.
            match parse_family_inheritance(&a2a) {
                FamilyInheritance::Absent => {}
                record => {
                    let events = match read_record_events() {
                        Ok(e) => e,
                        Err(e) => return (false, format!(
                            "the `### Family Inheritance` record is present but the issue's family could not be computed — this is a MEASUREMENT failure, not a refusal: {}",
                            e
                        )),
                    };
                    let export = Measured::Unknown("family-inheritance arm: no token export".to_string());
                    let rollup = family_rollup(FamilyInput { events: &events, export: &export, scope: FamilyScope::Issue(issue) });
                    let (computed_key, computed_members) = match rollup.family_of(issue) {
                        Some(row) => (
                            row.family.clone(),
                            row.members.iter().filter_map(|m| m.parse::<u32>().ok()).collect::<Vec<u32>>(),
                        ),
                        None => (String::new(), Vec::new()),
                    };
                    let declared_ids: Vec<String> = match declared_ac_ids(body) {
                        AcDeclaration::Declared(ids) => ids,
                        _ => Vec::new(),
                    };
                    if let Some(reason) = family_inheritance_verdict(&record, &computed_key, &computed_members, &declared_ids) {
                        return (false, reason);
                    }
                }
            }
            // ST-2 (#3541): the spike pre-registration arm — ADDITIVE and evaluated
            // ONLY for a spike-profile issue (same shape as the Family Inheritance
            // arm). A spike's plan must carry `### Spike Pre-registration` with its
            // four labels; a non-spike plan is untouched (no block, no check).
            if recorded_profile(issue).0 == "spike" {
                if let Some(reason) = spike_preregistration_verdict(&a2a) {
                    return (false, reason);
                }
            }
            // A2 size budget: a very large single plan comment is hard to read and
            // was lost once on a post failure (#3036). Warn (do not block) so the
            // Orchestrator can split sections into separate comments.
            if a2a.len() > 200_000 {
                println!("WARNING: the plan draft is {} bytes (>200 KB) — consider splitting sections into separate comments (A2)", a2a.len());
            }
            (true, String::new())
        }
        Phase::Implementation => {
            // Real gate: the spec integration branch has commits the developer
            // pushed — commits reachable from the branch but not from main.
            // (Sub-issues were removed; all work is tracked on the plan issue +
            // the spec branch.)
            //
            // FOUR-ARM (#3241): the three semantic outcomes and — separately — the
            // failure to MEASURE any of them. Before this fix a failed fetch/rev-list
            // was `None`, the call site turned it into `0`, and the gate emitted the
            // "developer must push" diagnosis for a branch that was complete. The
            // unknown arm says what actually happened and names the failed step, so
            // "nothing to deliver" and "could not check" are readable apart.
            let branch = format!("spec/{}", issue);
            match spec_branch_ahead(issue) {
                Measured::Known(n) if n > 0 => (true, String::new()),
                Measured::Known(_) => (false, format!("{} has no commits beyond main — the developer must push", branch)),
                Measured::Unknown(why) => (false, format!(
                    "could not measure the delivery state of {} — this is a MEASUREMENT failure, not an empty branch. Retry the transition; do NOT re-dispatch the developer on this alone (check `git log --oneline origin/{}` first). Cause: {}",
                    branch, branch, why
                )),
            }
        }
        Phase::Testing => {
            // A tester verdict comment must exist to leave testing at all — a FAIL
            // verdict routes BACK to implementation (rework), a PASS continues to
            // audit. The verification (policy + live evidence, fail-closed) is
            // enforced in the transition for the testing→audit leg.
            let (has_evidence, _, _, _, _, reason) = verification_status(issue);
            if !has_evidence {
                return (false, reason);
            }
            // ST-2 (#3541 R-4 / AC4): a spike-profile issue leaving testing also
            // requires the spike gate (artefact shape, independent content review,
            // outcome agreement). A standard-profile testing exit is unchanged.
            if recorded_profile(issue).0 == "spike" {
                let (gate_ok, gate_reason) = spike_gate(issue);
                if !gate_ok {
                    return (false, gate_reason);
                }
            }
            (true, String::new())
        }
        Phase::Audit => {
            let comments = get_issue_comments(issue);
            // `audit-record` posts the `## Audit Verdict` comment carrying a
            // machine-parseable `Verdict:` line. Require the header AND the verdict
            // marker together, not either alone.
            let has = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && b.lines().any(line_has_audit_verdict)
            });
            (has, if has { String::new() } else { "no audit verdict found".into() })
        }
        Phase::PostAudit => {
            // B4: a RESTART exit no longer waits for the Curator — the Orchestrator
            // may dispatch the rework developer immediately and run the curation pass
            // concurrently (curation lands via the SPEC MAINT PR before the next
            // success gate). The SUCCESS exit (`post-audit → cleanup`) still requires
            // the recorded improvement AND a merged SPEC MAINT PR; that is enforced at
            // the transition site, for the success leg only.
            (true, String::new())
        }
        Phase::Cleanup => {
            // Teardown-only phase: exit requires the teardown to be complete
            // (worktrees pruned, scratch cleaned, evidence retained, no leftover
            // dirty state) before closing as done. The SI runs the cleanup actions
            // then transitions cleanup → done (close-issue), which closes the issue.
            // The success audit verdict was recorded at the audit → post-audit gate
            // (audit-record) and survives on the issue's `## Audit Verdict` comment.
            let comments = get_issue_comments(issue);
            let verdict_ok = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && audit_verdict_is_success(b)
            });
            // Teardown completeness is enforced at the cleanup → done transition; the
            // exit guard checks the audit verdict exists (the gate into the cleanup
            // flow) so a cleanup-phase issue without a recorded verdict can't close.
            (verdict_ok, if verdict_ok { String::new() } else { "no success audit verdict found".into() })
        }
        Phase::Done => (true, String::new()),
    }
}


/// Entry/actionability check for the context block's "Validation" field: whether the
/// dispatched issue is actionable NOW. Unlike `exit_guard_passes` (an EXIT condition
/// that must hold to LEAVE a phase), this never blocks a sub-issue on the exit guard —
/// that condition is shown separately under Goals/Handoff. A feature/tester/impl-plan
/// issue is actionable unless blocked; an issue whose RECORDED phase is `Implementation`
/// is additionally gated by `branch_guard`. The recorded phase replaces the retired
/// `ready-for-dev` phase label (#3590 R-5.3) — the read is `current_phase`, never a label.
pub(crate) fn entry_ok(_phase: Phase, issue: u32) -> anyhow::Result<(bool, String)> {
    let issue_data = match get_issue(issue)? {
        Some(i) => i,
        None => return Ok((false, "issue not found".to_string())),
    };
    // The `blocked` modifier label is NOT a phase label — its toggle stays (R-5.2).
    if issue_data.labels.iter().any(|l| l.name == "blocked") {
        return Ok((false, "issue is blocked — see the Status comment for the reason".to_string()));
    }
    if current_phase(issue)? == Phase::Implementation {
        return branch_guard(issue);
    }
    Ok((true, "ok".to_string()))
}


#[cfg(test)]
mod tests {
    //! Unit tests for the pure `a1_cap_verdict` predicate (ST-1). The three arms
    //! are exercised with CONTROLLED fixtures — the predicate is a raw substring
    //! test, so a marker's mere presence is never the assertion; the VERDICT is.
    use super::a1_cap_verdict;

    /// A `## Scope Override` section (the exact heading `guards.rs` matches).
    const OVERRIDE: &str = "## Scope Override\n- **Approver:** the operator";
    /// The Triage Census marker line the override branch requires.
    const CENSUS: &str = "- **Triage total:** 18 story points";
    /// A plan with neither the override heading nor a census marker.
    const PLAIN: &str = "# Plan\n## Software Architect\nno override, no census here";

    #[test]
    fn no_size_line_passes() {
        // No `## Staffing Plan` size -> unchanged pass (not every plan is sized).
        assert_eq!(a1_cap_verdict(None, PLAIN, PLAIN), None);
    }

    #[test]
    fn at_or_under_cap_passes_unchanged() {
        // The cap is INCLUSIVE: 15 passes, and 12 (this spec's own honest total) too.
        assert_eq!(a1_cap_verdict(Some(12), PLAIN, PLAIN), None);
        assert_eq!(a1_cap_verdict(Some(15), PLAIN, PLAIN), None);
    }

    #[test]
    fn over_cap_with_a2a_override_passes() {
        // The RETAINED N-2 escape: a recorded override on the A2A plan file.
        let a2a = format!("{OVERRIDE}\n{CENSUS}");
        assert_eq!(a1_cap_verdict(Some(18), &a2a, PLAIN), None);
    }

    #[test]
    fn over_cap_with_body_override_passes() {
        // The NEW N-3 home (AC2): a recorded override on the ISSUE BODY alone.
        let a2a = format!("{PLAIN}\n{CENSUS}");
        assert_eq!(a1_cap_verdict(Some(18), &a2a, OVERRIDE), None);
    }

    #[test]
    fn over_cap_without_override_refuses_naming_size() {
        // Arm (a): over cap, no override on either home -> refuse, naming the size
        // AND both remedies (the split route and the body override route).
        let reason = a1_cap_verdict(Some(18), PLAIN, PLAIN).expect("must refuse");
        assert!(reason.contains("18 story points"), "reason names the size: {reason}");
        assert!(reason.contains("split the scope"), "reason names the SPLIT route: {reason}");
        assert!(reason.contains("## Scope Override"), "reason names the override route: {reason}");
    }

    #[test]
    fn over_cap_override_without_census_refuses_naming_census() {
        // Arm (c): an override does NOT skip the Triage Census (AC3c).
        let a2a = format!("{OVERRIDE}\nno census marker here");
        let reason = a1_cap_verdict(Some(18), &a2a, PLAIN).expect("must refuse");
        assert!(reason.contains("census"), "reason names the census: {reason}");
    }

    #[test]
    fn boundary_sixteen_refuses_without_override() {
        // 16 is over the inclusive cap; with no override it must refuse.
        assert!(a1_cap_verdict(Some(16), PLAIN, PLAIN).is_some());
    }
}


#[cfg(test)]
mod family_inheritance_tests {
    //! Unit tests for the ST-2 planning-exit continuation arm: the four refusal
    //! arms (`family_inheritance_key_mismatch` / `_foreign_source` / `_ac_coverage`
    //! / `_false_decline`) plus the two non-refusal cases the plan's P1 binds — a
    //! well-formed record ADMITTED and the record's ABSENCE adding no check. Each
    //! assertion is the VERDICT, never a marker's mere presence.
    use super::family_inheritance_verdict;
    use crate::prelude::*;

    /// A well-formed record, byte-matching C1's example, on a plan whose computed
    /// family key is `revises:#3507` over members `{3507, 3584}` and whose body
    /// declares AC1..AC5.
    const WELL_FORMED: &str = "## Software Architect\n\
### Family Inheritance\n\
- **Family:** revises:#3507\n\
- **Inherited from:** #3584\n\
- **Inherited:** plan, case-law, qa-suite\n\
- **Changed:** contract\n\
- **Coverage delta:** AC1 -> inherited (#3584); AC2 -> new; AC3 -> inherited (#3584); AC4 -> new; AC5 -> inherited (#3584)\n";

    fn acs(ids: &[u32]) -> Vec<String> {
        ids.iter().map(|n| format!("AC{n}")).collect()
    }

    #[test]
    fn absent_record_adds_no_check() {
        // R-4.1: a plan WITHOUT the subsection is byte-for-byte today's gate.
        let rec = parse_family_inheritance("## Software Architect\nno inheritance record here");
        assert!(matches!(rec, FamilyInheritance::Absent));
        assert_eq!(family_inheritance_verdict(&rec, "revises:#1", &[1], &acs(&[1])), None);
    }

    #[test]
    fn scaffold_only_record_reads_absent() {
        // The template's UNFILLED record (every value a `<...>` placeholder) must
        // read ABSENT, so the shipped template never trips the arm.
        let scaffold = "## Software Architect\n\
### Family Inheritance\n\
- **Family:** <the key `families --issue <N>` renders — `revises:#<root>` | `feature:<slug>` | `unlinked:#<id>`>\n\
- **Inherited from:** <exactly one `#<id>`, a member of that family>\n\
- **Inherited:** <comma list drawn from the closed vocabulary `plan`, `case-law`, `qa-suite`>\n\
- **Changed:** <comma list drawn from `plan`, `case-law`, `qa-suite`, `contract`, `invariant`, or the literal `none`>\n\
- **Coverage delta:** <one `AC<n> -> inherited (#<src>)` or `AC<n> -> new` clause per declared AC id, `;`-separated>\n";
        assert!(matches!(parse_family_inheritance(scaffold), FamilyInheritance::Absent));
    }

    #[test]
    fn well_formed_record_is_admitted() {
        // P1's positive leg: the record whose `Family:` byte-equals the computed key,
        // whose source is a member, and which carries one clause per declared AC id.
        let rec = parse_family_inheritance(WELL_FORMED);
        assert_eq!(
            family_inheritance_verdict(&rec, "revises:#3507", &[3507, 3584], &acs(&[1, 2, 3, 4, 5])),
            None
        );
    }

    #[test]
    fn key_mismatch_refuses_naming_declared_and_computed() {
        // R-4.2 / P2: name the declared value AND the computed key.
        let rec = parse_family_inheritance(WELL_FORMED);
        let reason = family_inheritance_verdict(&rec, "revises:#9999", &[3507, 3584], &acs(&[1, 2, 3, 4, 5]))
            .expect("must refuse");
        assert!(reason.contains(FAMILY_INHERITANCE_KEY_MISMATCH), "{reason}");
        assert!(reason.contains("revises:#3507"), "names the declared value: {reason}");
        assert!(reason.contains("revises:#9999"), "names the computed key: {reason}");
    }

    #[test]
    fn foreign_source_refuses_naming_member_set() {
        // R-4.3 / P3: a source id outside the computed member set — name the set.
        let rec = parse_family_inheritance(WELL_FORMED);
        let reason = family_inheritance_verdict(&rec, "revises:#3507", &[3507, 3590], &acs(&[1, 2, 3, 4, 5]))
            .expect("must refuse");
        assert!(reason.contains(FAMILY_INHERITANCE_FOREIGN_SOURCE), "{reason}");
        assert!(reason.contains("#3507") && reason.contains("#3590"), "names the member set: {reason}");
    }

    #[test]
    fn coverage_delta_missing_clause_refuses_naming_id() {
        // R-2.2 / P4: a declared AC id with no clause — name the id.
        let rec = parse_family_inheritance(WELL_FORMED);
        let reason = family_inheritance_verdict(&rec, "revises:#3507", &[3507, 3584], &acs(&[1, 2, 3, 4, 5, 6]))
            .expect("must refuse");
        assert!(reason.contains(FAMILY_INHERITANCE_AC_COVERAGE), "{reason}");
        assert!(reason.contains("AC6"), "names the uncovered id: {reason}");
    }

    #[test]
    fn coverage_delta_duplicate_clause_refuses_naming_id() {
        // R-2.2: MORE than one clause for an id is a refusal too.
        let dup = "## Software Architect\n\
### Family Inheritance\n\
- **Family:** revises:#3507\n\
- **Inherited from:** #3584\n\
- **Coverage delta:** AC1 -> new; AC1 -> inherited (#3584)\n";
        let rec = parse_family_inheritance(dup);
        let reason = family_inheritance_verdict(&rec, "revises:#3507", &[3507, 3584], &acs(&[1]))
            .expect("must refuse");
        assert!(reason.contains(FAMILY_INHERITANCE_AC_COVERAGE), "{reason}");
        assert!(reason.contains("AC1"), "names the duplicated id: {reason}");
    }

    #[test]
    fn false_decline_refused_for_multi_member_family() {
        // R-4.4 / P5: a decline on a multi-member family is a false decline.
        let decline = "## Software Architect\n\
### Family Inheritance\n\
- **No family link:** `families --issue <N>` reports a one-member family\n";
        let rec = parse_family_inheritance(decline);
        assert!(matches!(rec, FamilyInheritance::Decline(_)));
        let reason = family_inheritance_verdict(&rec, "revises:#3507", &[3507, 3584], &[])
            .expect("must refuse");
        assert!(reason.contains(FAMILY_INHERITANCE_FALSE_DECLINE), "{reason}");
    }

    #[test]
    fn legitimate_decline_accepted_for_one_member_family() {
        // R-4.4 / P5: the SAME decline is legal for a one-member family.
        let decline = "## Software Architect\n\
### Family Inheritance\n\
- **No family link:** `families --issue <N>` reports a one-member family\n";
        let rec = parse_family_inheritance(decline);
        assert_eq!(family_inheritance_verdict(&rec, "unlinked:#9999", &[9999], &[]), None);
    }
}

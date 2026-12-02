//! Record integrity — the anti-tamper scan (states, never a bool).

use crate::prelude::*;


// ── Anti-tamper: verify the record is append-only ─────────────────────────────

/// The record-integrity verdict — THREE states, never a bool (#3243 harness defect (c)).
///
/// `Vec<String>` could only say "clean" or "tampered". The third state — **the scan
/// could not complete** — collapsed into "clean", because an unreadable directory or
/// file yielded no problems and an empty vector IS the clean verdict. That is the
/// same defect class the `Measured<T>` carrier exists for: a deciding gate must not
/// read an unmeasured world as a good one.
///
/// This is not hypothetical for THIS gate. The scan walks the whole record tree; a
/// file locked by a concurrent writer made `read_dir`/`read_to_string` fail, and the
/// old `?` turned that into a hard error for a human running `verify` but an EMPTY
/// problem list anywhere the error was swallowed. And the harness used to write
/// fixtures into this very tree, so "tampered" and "fixture noise" were
/// indistinguishable while "unmeasurable" read as clean.
#[derive(Debug)]
pub(crate) enum IntegrityState {
    /// The scan completed and found nothing.
    Clean,
    /// The scan completed and found these problems.
    Tampered(Vec<String>),
    /// The scan could NOT complete — names the failed step. Never `Clean`.
    Unverified(String),
}


/// The record-integrity verdict as a three-state value, for DECIDING callers.
///
/// A failure to enumerate or read the record is `Unverified`, not `Clean` and not
/// `Tampered`: the operator must be told "the scan did not run" rather than either
/// a clean bill or an accusation. `check_log_integrity` keeps its `Result` shape for
/// the reporting readers (health/improvement display a verdict and never gate on it).
pub(crate) fn log_integrity_state() -> IntegrityState {
    match check_log_integrity() {
        Ok(problems) if problems.is_empty() => IntegrityState::Clean,
        Ok(problems) => IntegrityState::Tampered(problems),
        Err(e) => IntegrityState::Unverified(format!("the record scan could not complete: {}", e)),
    }
}


/// Scan the append-only event log and return any integrity problems found.
/// Flags: unparseable lines, out-of-order timestamps, duplicate event IDs
/// (rewrite/replay), and non-JSON lines.
pub(crate) fn check_log_integrity() -> anyhow::Result<Vec<String>> {
    let issues_dir = issue_logs_dir()?;
    let st_dir = state_dir()?;
    let mut problems: Vec<String> = Vec::new();

    let mut check_file = |path: &std::path::Path, label: &str| -> anyhow::Result<()> {
        if !path.exists() { return Ok(()); }
        let content = std::fs::read_to_string(path)?;
        let content = content.strip_prefix('\u{feff}').unwrap_or(&content);
        let mut last_ts: Option<i64> = None;
        let mut seen_ids: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        for (idx, line) in content.lines().enumerate() {
            let lineno = idx + 1;
            if line.trim().is_empty() { continue; }
            if !line.trim_start().starts_with('{') {
                problems.push(format!("{}:{}: non-JSON line", label, lineno));
                continue;
            }
            // Normalize a torn append (two complete JSON objects on one physical
            // line — a writer race, observed #2745) into its fragments before
            // validating, so a benign torn append is not misreported as tampering
            // while genuine rewrites (out-of-order ts, duplicate ids, unparseable
            // fragments) are still flagged.
            let fragments = split_torn_json(line);
            for frag in &fragments {
                // Parse as generic JSON first (error-log schema differs from event schema),
                // then re-parse as ReadEvent when the shape matches.
                let v: serde_json::Value = match serde_json::from_str(frag) {
                    Ok(v) => v,
                    Err(_) => { problems.push(format!("{}:{}: malformed JSON", label, lineno)); continue; }
                };
                let ts_str = v.get("ts").or_else(|| v.get("timestamp"))
                    .and_then(|t| t.as_str()).unwrap_or_default();
                let ts = chrono::DateTime::parse_from_rfc3339(ts_str)
                    .map(|t| t.timestamp()).unwrap_or_else(|_| {
                        problems.push(format!("{}:{}: unparseable timestamp '{}'", label, lineno, ts_str));
                        i64::MIN
                    });
                if let Some(prev) = last_ts {
                    if ts < prev {
                        problems.push(format!("{}:{}: out-of-order timestamp", label, lineno));
                    }
                }
                if ts != i64::MIN { last_ts = Some(ts.max(last_ts.unwrap_or(ts))); }
                let event_id = v.get("eventId").or_else(|| v.get("event_id"))
                    .and_then(|e| e.as_str()).unwrap_or_default();
                if !event_id.is_empty() && !seen_ids.insert(event_id.to_string()) {
                    problems.push(format!("{}:{}: duplicate eventId '{}' — record was rewritten or replayed", label, lineno, event_id));
                }
            }
        }
        Ok(())
    };

    if issues_dir.exists() {
        for entry in std::fs::read_dir(&issues_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
                check_file(&path, &format!("issues/{}", path.file_name().unwrap_or_default().to_string_lossy()))?;
            }
        }
    }
    check_file(&st_dir.join("script-errors.jsonl"), "script-errors.jsonl")?;
    // The MACHINE landing ledger. It is NOT under `issues/`, so iterating that dir does
    // not reach it — this line is what makes `verify` cover it. Without it a new
    // append-only log would be invisible to the anti-tamper gate, which is a hole in the
    // same class as the one this file exists to avoid.
    check_file(&st_dir.join("machine-landings.jsonl"), "machine-landings.jsonl")?;
    Ok(problems)
}

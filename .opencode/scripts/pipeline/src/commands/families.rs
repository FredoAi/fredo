//! The `families` read verb (Spec #3592) — the ungated read over the REUSABLE
//! feature-family computation in `app::families`.
//!
//! READ-ONLY, UNGATED (`ACTION_SPECS` = any): it appends no event and writes no
//! file. `--issue <N>` resolves the ONE family containing spec `N` through
//! `FamilyRollup::family_of` — the SAME selector #3593's `## Final Status` path
//! uses, so the verb and the close path cannot diverge about "the family of N".

use crate::prelude::*;


/// The verbs that consume `--token-export`. The AUTHORITATIVE reading of this set
/// is this const; the argv guard (`main.rs::token_export_argv`) reads it, and
/// nothing else may restate the list — so #3593's extension (adding `close-issue`)
/// is a one-line widening here.
pub(crate) const TOKEN_EXPORT_VERBS: [&str; 1] = ["families"];


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    // `--issue <N>` and `--all` are two scopes on ONE read: refused by name. (The
    // GLOBAL `--token-export` refusal runs earlier, in `main.rs`, so it can never be
    // shadowed by this check.)
    if a.issue.is_some() && a.all {
        anyhow::bail!(
            "`families` refuses `--issue <N>` together with `--all`: they are two scopes on one read"
        );
    }
    let scope = match a.issue {
        Some(n) => FamilyScope::Issue(n),
        None => FamilyScope::All,
    };
    let events = read_record_events()?;
    let export = load_export(a.token_export.as_deref())?;
    let rollup = family_rollup(FamilyInput { events: &events, export: &export, scope });
    if a.json {
        println!("{}", serde_json::to_string_pretty(&rollup.json())?);
        return Ok(());
    }
    for line in rollup.human_lines() {
        println!("{}", line);
    }
    // A scoped `--issue <N>` for an id with no `create-issue` event is NOT an
    // error: the population block reads `family_rows: 0` and this named absence
    // line says why (exit 0).
    if let FamilyScope::Issue(n) = scope {
        if rollup.family_of(n).is_none() {
            println!(
                "family of #{}: absent — no create-issue event for #{} in the record (not a spec in the population)",
                n, n
            );
        }
    }
    Ok(())
}


/// Read `.opencode/state/issues/*.jsonl` into one event vector. A missing dir is
/// an empty record, not an error.
fn read_record_events() -> anyhow::Result<Vec<ReadEvent>> {
    let dir = issue_logs_dir()?;
    let mut all: Vec<ReadEvent> = Vec::new();
    if !dir.exists() {
        return Ok(all);
    }
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    Ok(all)
}


/// Load the optional `--token-export` artifact.
///
/// - no flag supplied, or the path is absent/unreadable → `Measured::Unknown(..)`
///   (tokens read `absent`, `population.token_export` reads `"absent"`, exit 0) —
///   "no artifact" is a valid state, never an error;
/// - the path reads but is not a bare JSON array → the parse REFUSES naming the
///   accepted shape (a supplied-but-wrong artifact is a caller error, and the
///   report does NOT print).
fn load_export(path: Option<&str>) -> anyhow::Result<Measured<TokenExport>> {
    let Some(p) = path else {
        return Ok(Measured::Unknown("no --token-export supplied".to_string()));
    };
    match std::fs::read_to_string(p) {
        Ok(raw) => Ok(Measured::Known(parse_token_export(&raw, p)?)),
        Err(e) => Ok(Measured::Unknown(format!("--token-export {}: {}", p, e))),
    }
}

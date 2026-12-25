//! The `families` read verb (Spec #3592) — the ungated read over the REUSABLE
//! feature-family computation in `app::families`.
//!
//! READ-ONLY, UNGATED (`ACTION_SPECS` = any): it appends no event and writes no
//! file. `--issue <N>` resolves the ONE family containing spec `N` through
//! `FamilyRollup::family_of` — the SAME selector #3593's `## Final Status` path
//! uses, so the verb and the close path cannot diverge about "the family of N".
//!
//! **This module is a DISPATCHER with no effect** (`test-scripts.ps1` pin A2-b): it
//! reads no file, spawns nothing and decides no phase. The record read and the
//! `--token-export` read live in the app layer (`app::families::read_record_events`,
//! `app::families::load_token_export`) — the same record seam the rest of the crate
//! uses — and this module only wires their results into the computation.

use crate::prelude::*;


/// The verbs that consume `--token-export`. The AUTHORITATIVE reading of this set
/// is this const; the argv guard (`main.rs::token_export_argv`) reads it, and
/// nothing else may restate the list — so #3593's extension (adding `close-issue`)
/// is a one-line widening here.
pub(crate) const TOKEN_EXPORT_VERBS: [&str; 2] = ["families", "close-issue"];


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
    let export = load_token_export(a.token_export.as_deref())?;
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

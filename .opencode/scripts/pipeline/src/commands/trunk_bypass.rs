//! The `trunk-bypass` read verb.

use crate::prelude::*;


/// `trunk-bypass` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    // Read-only: "how many commits reached the trunk without arriving through
    // a squash-merged PR?" — the measurement the 2026-11-27/28 direct-commit
    // class made invisible. Never a gate (a hotfix, a rotation and a human's
    // own change are all lawful trunk commits); `--hours` widens the window.
    let hours = a.hours.unwrap_or(TRUNK_BYPASS_WINDOW_HOURS);
    if hours == 0 {
        anyhow::bail!("--hours must be a positive number of hours (got 0)");
    }
    let measured = trunk_bypass_commits(hours);
    if a.json {
        let payload = match &measured {
            Measured::Unknown(why) => serde_json::json!({
                "window_hours": hours, "unknown": true, "reason": why,
            }),
            Measured::Known(v) => serde_json::json!({
                "window_hours": hours, "unknown": false, "count": v.len(),
                "commits": v.iter().map(|c| serde_json::json!({
                    "short": c.short, "author": c.author, "subject": c.subject,
                })).collect::<Vec<_>>(),
                "sanctioned_non_pr_writers": ["tests(<feature>): update <path> (tests-commit, Contents API)"],
                "boundary": "detects ACCIDENTAL bypass (no squash-merge `(#N)` suffix); a spoofed suffix is invisible by design — the permission map is the control against evasion",
            }),
        };
        println!("{}", serde_json::to_string_pretty(&payload)?);
    } else {
        match &measured {
            Measured::Unknown(why) => println!("TRUNK BYPASS: UNKNOWN — {}", why),
            Measured::Known(v) if v.is_empty() => println!(
                "TRUNK BYPASS: none — no commit in the last {}h reached `{}` outside a squash-merged PR ({} is the remote-tracking ref, not the local `main`)",
                hours, TRUNK_REF, TRUNK_REF
            ),
            Measured::Known(v) => {
                println!(
                    "TRUNK BYPASS: {} commit(s) in the last {}h reached `{}` WITHOUT arriving through a squash-merged PR:",
                    v.len(), hours, TRUNK_REF
                );
                for c in v {
                    println!("  {} {} — {}", c.short, c.author, c.subject);
                }
                println!(
                    "  Boundary: this detects ACCIDENTAL bypass (a subject lacking the `(#N)` squash suffix). \
A hand-committed change titled to look like a merge is invisible — the permission map, not this \
detector, is the control against evasion. A hotfix or a human's own deliberate commit is LAWFUL: \
this is a measurement, not a verdict."
                );
                println!("  Sanctioned non-PR trunk writer by this machine: `tests(<feature>): update <path>` (tests-commit).");
            }
        }
    }
    Ok(())
}


/// Render the bypass set as one line for the context block / health report. The
/// MEASUREMENT FAILURE is rendered distinctly from a clean zero — the whole point of
/// the `Measured` carrier.
pub(crate) fn trunk_bypass_text(hours: u64, measured: &Measured<Vec<TrunkBypassCommit>>) -> String {
    match measured {
        Measured::Unknown(why) => format!("unknown ({})", why),
        Measured::Known(v) if v.is_empty() => format!("none in the last {}h", hours),
        Measured::Known(v) => {
            let mut s = format!(
                "{} commit(s) in the last {}h did NOT arrive through a squash-merged PR — this detects ACCIDENTAL bypass, not evasion (a spoofed `(#N)` suffix is invisible):",
                v.len(), hours
            );
            for c in v.iter().take(5) {
                s.push_str(&format!(" [{} {} — {}]", c.short, c.author, c.subject));
            }
            if v.len() > 5 {
                s.push_str(&format!(" … (+{} more)", v.len() - 5));
            }
            s
        }
    }
}

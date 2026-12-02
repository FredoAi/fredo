//! The `trunk-bypass` read verb.

use crate::prelude::*;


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

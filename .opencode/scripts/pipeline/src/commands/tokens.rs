//! The `tokens` read verb — the token-attribution join + bucket skeleton (Spec #3361).

use crate::prelude::*;


/// `tokens` — thin command module (ST-6 / AC2 shape): READ-ONLY, UNGATED
/// (`ACTION_SPECS` = any). It appends no event and writes no file.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if a.all {
        tokens_for_all()?;
    } else {
        let issue = req_issue(a)?;
        tokens_for_issue(issue)?;
    }
    Ok(())
}

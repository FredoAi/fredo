//! `hardening-lock-open-issues` — thin command module (ST-2 / AC2): actor gate (G1b —
//! best-effort event), then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_best_effort(a)? {
        return Ok(());
    }
    crate::app::verb_flows::hardening_lock_open_issues(a)
}

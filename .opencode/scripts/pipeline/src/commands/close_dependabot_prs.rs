//! `close-dependabot-prs` — thin command module (ST-2 / AC2): actor gate (G1b —
//! best-effort event), then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_best_effort(a)? {
        return Ok(());
    }
    crate::app::verb_flows::close_dependabot_prs(a)
}

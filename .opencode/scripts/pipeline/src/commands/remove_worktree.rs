//! `remove-worktree` — thin command module (ST-2 / AC2): actor gate, then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    crate::app::verb_flows::run_remove_worktree(a)
}

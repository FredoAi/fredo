//! `record-improvement` — thin command module (ST-4 / AC2): actor gate, then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    crate::app::comments::record_improvement_flow(a)
}

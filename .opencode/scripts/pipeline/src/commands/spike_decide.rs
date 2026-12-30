//! `spike-decide` — thin command module: actor gate, then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    crate::app::comments::spike_decide_flow(a)
}

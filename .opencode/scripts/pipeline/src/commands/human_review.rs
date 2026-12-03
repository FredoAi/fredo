//! `human.review` — thin command module (ST-2 / AC2): actor gate (G2 — print only, no
//! event recorded), then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_silent(a) {
        return Ok(());
    }
    crate::app::verb_flows::human_review(a)
}

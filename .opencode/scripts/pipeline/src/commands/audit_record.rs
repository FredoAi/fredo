//! `audit-record` — thin command module (ST-5 / AC2): actor gate, then the app flow.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    assert_root_trunk_currency(a)?;
    audit_record_flow(a)
}

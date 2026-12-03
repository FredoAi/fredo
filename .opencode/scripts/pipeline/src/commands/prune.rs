//! `prune` — thin command module (ST-6 / AC2). **G3 preserved:** `prune` keeps its
//! bespoke escalate-only compare (`a.actor != "orchestrator"`) INSIDE the app flow and
//! records NO event — never routed through the shared gate helpers.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    crate::app::branches::prune_flow(a)
}

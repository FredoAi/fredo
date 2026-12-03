//! `post-comments` — thin command module (ST-2 / AC2). UNGATED (G4 preserved): the
//! inline arm applied no gate although `ACTION_SPECS` advertises `orchestrator | tester`.

use crate::prelude::*;


pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    crate::app::verb_flows::run_post_comments(a)
}

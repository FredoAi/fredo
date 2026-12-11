//! The `build-identity` read verb — the identity the RUNNING BINARY embedded, plus
//! its build-time provenance.

use crate::prelude::*;


/// `build-identity` — thin command module (ST-6 / AC2 shape): READ-ONLY, UNGATED
/// (`ACTION_SPECS` = any). It appends no event and writes no file.
///
/// The values it prints are compile-time constants: the crate reads them through
/// `env!` from the `cargo:rustc-env` stamps `build.rs` emitted, so this verb can
/// never disagree with what the writers are stamping (TD-3 — the receipt every
/// AC-3 and AC-4 arm prints).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if a.json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "attribute": IDENTITY_KEY,
            "identity": embedded(),
            "grammar": "<commit12>[+dirty][@<tree>] | unresolved:<reason>",
            "commit": env!("FREDO_PIPELINE_BUILD_COMMIT"),
            "dirty": env!("FREDO_PIPELINE_BUILD_DIRTY") == "true",
            "tree": env!("FREDO_PIPELINE_BUILD_TREE"),
            "packageRoot": env!("FREDO_PIPELINE_BUILD_ROOT"),
        }))?);
        return Ok(());
    }
    println!("=== Pipeline Build Identity ===");
    println!("Identity:     {}", embedded());
    println!("Attribute:    attributes[\"{}\"]", IDENTITY_KEY);
    println!("Grammar:      <commit12>[+dirty][@<tree>] | unresolved:<reason>");
    println!("Commit:       {}", env!("FREDO_PIPELINE_BUILD_COMMIT"));
    println!("Dirty:        {}", env!("FREDO_PIPELINE_BUILD_DIRTY"));
    println!("Tree:         {}", env!("FREDO_PIPELINE_BUILD_TREE"));
    println!("Package root: {}", env!("FREDO_PIPELINE_BUILD_ROOT"));
    Ok(())
}

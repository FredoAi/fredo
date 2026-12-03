//! The `verify` read verb (exit 3 on any flag).

use crate::prelude::*;


/// `verify` — thin command module (ST-6 / AC2). UNGATED (`ACTION_SPECS` = any).
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    verify_integrity(a.json)
}


/// Anti-tamper gate (principle 6 gate 3): report and fail on any tampering.
pub(crate) fn verify_integrity(json: bool) -> anyhow::Result<()> {
    let state = log_integrity_state();
    if json {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "integrity": match &state {
                IntegrityState::Clean => "OK",
                IntegrityState::Tampered(_) => "TAMPER DETECTED",
                IntegrityState::Unverified(_) => "COULD NOT VERIFY",
            },
            "problems": match &state {
                IntegrityState::Tampered(p) => p.clone(),
                IntegrityState::Unverified(why) => vec![why.clone()],
                IntegrityState::Clean => Vec::new(),
            },
        }))?);
    } else {
        println!("=== Record Integrity ===");
        match &state {
            IntegrityState::Clean => println!("INTEGRITY: OK — record is append-only and unmodified"),
            IntegrityState::Tampered(problems) => {
                println!("INTEGRITY: TAMPER DETECTED");
                for p in problems { println!("  {}", p); }
            }
            IntegrityState::Unverified(why) => {
                println!("INTEGRITY: COULD NOT VERIFY — {}", why);
            }
        }
    }
    if !matches!(state, IntegrityState::Clean) { std::process::exit(3); }
    Ok(())
}

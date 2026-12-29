// Spec #3548 (cargo-target) F-5/F-6 fixture: the deterministic artifact-lock HOLD.
//
// The driver (fixtures/two-builds.ps1) compiles this crate into the SHARED target
// directory while it holds cargo's artifact lock, so the two subject builds must
// queue behind it and each prints cargo's own waiting line.
//
// Env levers (all per-run, set by the driver and restored in its `finally`):
//   FREDO_HOLD_MARKER  - file written once this build script has started. The
//                        driver polls it: cargo's artifact lock is held from here.
//   FREDO_HOLD_SECONDS - how long to sleep (absent/0 = no sleep).
//   FREDO_HOLD_NONCE   - the rerun lever: cargo re-runs this build script whenever
//                        the value changes, so a WARM target directory cannot skip
//                        the hold (a hold that silently never happens would make
//                        the row a vacuous green).
use std::time::Duration;

fn main() {
    println!("cargo:rerun-if-env-changed=FREDO_HOLD_NONCE");
    println!("cargo:rerun-if-env-changed=FREDO_HOLD_SECONDS");
    println!("cargo:rerun-if-env-changed=FREDO_HOLD_MARKER");

    let marker = std::env::var("FREDO_HOLD_MARKER").unwrap_or_default();
    if !marker.is_empty() {
        let _ = std::fs::write(&marker, "started");
    }

    let secs: u64 = std::env::var("FREDO_HOLD_SECONDS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    if secs > 0 {
        std::thread::sleep(Duration::from_secs(secs));
    }
}

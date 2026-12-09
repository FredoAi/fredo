//! Spec #3357 ST-A2 — the dev-semantics probe.
//!
//! The `[profile.dev]` block sets `debug = "line-tables-only"`. That MUST be a
//! DEBUGINFO-ONLY change: the dev/test profile's runtime semantics —
//! `debug-assertions` and `overflow-checks` — must stay ON. These two probes
//! assert those semantics are still enforced by expecting a panic.
//!
//! They are `#[should_panic]` tests, never product assertions: each one goes RED
//! if the corresponding dev semantic is switched off, because then no panic
//! fires and `#[should_panic]` reports the test as failed. That is the point of
//! the probe — it proves the profile change did not weaken dev semantics.
//!
//! The test profile inherits `dev` (Cargo Book: `[profile.test] inherits =
//! "dev"`), so running this file exercises the same semantics the dev build
//! gets.

#[test]
#[should_panic]
fn debug_assertions_are_on_in_dev_profile() {
    // Fires only while `debug-assertions = true` (explicitly pinned by
    // `[profile.dev]`, and inherited by the test profile).
    debug_assert!(false, "debug assertions must be enabled in the dev profile");
}

#[test]
#[should_panic]
fn overflow_checks_are_on_in_dev_profile() {
    // Wrapping arithmetic on `u8::MAX` would yield 0; with `overflow-checks =
    // true` the add panics in debug/test builds. `black_box` keeps the compiler
    // from folding the constants so the overflow is evaluated at run time.
    let _ = std::hint::black_box(u8::MAX) + std::hint::black_box(1);
}

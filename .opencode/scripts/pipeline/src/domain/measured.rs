//! The measured reading a gate decides on (`Measured<T>`).



// ── Measured: a measurement a gate DECIDES on ────────────────────────────────
//
// "Could not measure" and "measured zero" are DIFFERENT facts, and a semantic
// triage that reads them identically reaches an arm it never evaluated (#3241).
// `Option` cannot help: `x.unwrap_or(0)` collapses the third state into the
// second, which is exactly how a transient `git fetch` blip was reported as
// "the developer must push" — a confident, role-accusing diagnosis for a state
// whose measurement never completed. The type keeps the third state
// unrepresentable-as-a-default: every DECIDING caller must say what an unknown
// means, so the meaning is visible at the site instead of implied by a default.
//
// `Unknown` carries a message that NAMES the failed step and its stderr
// ("could not fetch `origin/spec/N`: <git stderr>") — never a bare `None`, so
// the operator can tell "nothing to deliver" from "could not check".
#[derive(Debug, Clone)]
pub(crate) enum Measured<T> {
    Known(T),
    Unknown(String),
}


impl<T> Measured<T> {
    /// The value, else the measurement error VERBATIM behind `context`. For a site
    /// whose only correct response to "could not measure" is to fail closed with
    /// the reason named (never to fall into a semantic arm).
    pub(crate) fn or_fail(self, context: &str) -> anyhow::Result<T> {
        match self {
            Measured::Known(v) => Ok(v),
            Measured::Unknown(why) => anyhow::bail!("{} — {}", context, why),
        }
    }
}

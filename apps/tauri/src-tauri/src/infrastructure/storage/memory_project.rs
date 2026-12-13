//! The project-identity reader for the durable agent-memory family
//! (Spec #3142, ST-3).
//!
//! ## Why a reader and not a column
//!
//! A memory row is **project-scoped**: [`MemoryRecord::project_id`] is half of
//! the record's primary key, so every episode must resolve the project it
//! belongs to. The identity travels on the session's own telemetry as a **flat
//! attribute pair** — `project.id` and `project.directory` — stamped by the
//! OpenCode plugin on the `fredo.session` span. It therefore already reaches a
//! persisted canonical column: `raw_json` is the whole flat attribute payload,
//! verbatim. Resolving it here adds **no typed column** to `agent_session_rows`
//! and no rollup read change.
//!
//! ## The resolution rule (binding — R-4 / AC-4, R-5 / AC-5)
//!
//! `project.id` ⟶ else `project.directory` ⟶ else the literal
//! [`UNSCOPED_PROJECT_ID`].
//!
//! Two properties are deliberate and pinned by the tests below:
//!
//! - **A blank value is never a project id.** `{"project.id": "   "}` falls
//!   through to the directory and then to `'unscoped'`; the resolver never
//!   returns an empty or whitespace-only string, so a read helper can never be
//!   asked for `""` (which would be neither a real scope nor the honest
//!   sentinel).
//! - **The keys are flat and not `gen_ai.*`.** `project.id` is Fredo's own
//!   attribute, not an OTel GenAI convention key, so it can never collide with
//!   the `gen_ai.*` registry (a `gen_ai.project.id` lookalike resolves to
//!   nothing).
//!
//! This module is a **pure parse**: no I/O, no store, no logging side effect.
//! [`crate::infrastructure::storage::memory_projection::MemoryProjection`] is the
//! caller.
//!
//! [`MemoryRecord::project_id`]: super::memory_store::MemoryRecord

use serde_json::Value;

use crate::infrastructure::storage::memory_store::UNSCOPED_PROJECT_ID;

/// The flat session attribute carrying the canonical project identity
/// (Spec #3142, ST-6 emits it from the plugin's own project location).
///
/// Not a `gen_ai.*` key: the OTel GenAI registry defines no project attribute, so
/// minting one there would be a spec deviation (ENGINEERING_RULES).
pub const ATTR_PROJECT_ID: &str = "project.id";

/// The flat session attribute carrying the project's directory — the fallback
/// identity when the project carries no stable id.
pub const ATTR_PROJECT_DIRECTORY: &str = "project.directory";

/// Resolve the memory project scope from a session row's `raw_json` (the flat
/// attribute payload, verbatim).
///
/// Returns [`ATTR_PROJECT_ID`]'s non-blank value, else
/// [`ATTR_PROJECT_DIRECTORY`]'s non-blank value, else the literal
/// [`UNSCOPED_PROJECT_ID`] (`"unscoped"`). A malformed payload, a non-object
/// payload and a non-string value all resolve to `'unscoped'` — the honest
/// "not attributable" answer, never a guess and never an empty string.
pub fn resolve_project_id(raw_json: &str) -> String {
    let Ok(parsed) = serde_json::from_str::<Value>(raw_json) else {
        return UNSCOPED_PROJECT_ID.to_string();
    };
    let Some(record) = parsed.as_object() else {
        return UNSCOPED_PROJECT_ID.to_string();
    };
    for key in [ATTR_PROJECT_ID, ATTR_PROJECT_DIRECTORY] {
        if let Some(candidate) = record.get(key).and_then(Value::as_str) {
            let trimmed = candidate.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    UNSCOPED_PROJECT_ID.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The one sentinel spelling: the resolver and the store must agree, or AC-4's
    /// "unscoped rows are unreadable" would silently stop holding.
    #[test]
    fn the_unscoped_sentinel_is_the_stores_own() {
        assert_eq!(resolve_project_id("{}"), UNSCOPED_PROJECT_ID);
        assert_eq!(UNSCOPED_PROJECT_ID, "unscoped");
    }

    #[test]
    fn resolves_the_project_id_when_present() {
        let raw = r#"{"gen_ai.operation.name":"run_agent","project.id":"proj-alpha",
                      "project.directory":"/work/alpha"}"#;
        assert_eq!(resolve_project_id(raw), "proj-alpha");
    }

    #[test]
    fn falls_back_to_the_project_directory() {
        let raw = r#"{"project.directory":"/work/alpha"}"#;
        assert_eq!(resolve_project_id(raw), "/work/alpha");
    }

    #[test]
    fn an_absent_identity_is_unscoped() {
        assert_eq!(resolve_project_id("{}"), UNSCOPED_PROJECT_ID);
        assert_eq!(
            resolve_project_id(r#"{"gen_ai.operation.name":"run_agent"}"#),
            UNSCOPED_PROJECT_ID
        );
    }

    #[test]
    fn a_blank_id_falls_through_to_the_directory_then_unscoped() {
        assert_eq!(
            resolve_project_id(r#"{"project.id":"   ","project.directory":"/work/alpha"}"#),
            "/work/alpha",
            "a whitespace-only id is not an identity"
        );
        assert_eq!(
            resolve_project_id(r#"{"project.id":"","project.directory":""}"#),
            UNSCOPED_PROJECT_ID,
            "two blank values resolve to the sentinel, never to an empty string"
        );
        assert_eq!(
            resolve_project_id(r#"{"project.id":""}"#),
            UNSCOPED_PROJECT_ID
        );
    }

    #[test]
    fn a_non_string_or_malformed_payload_is_unscoped() {
        // A non-string identity is not a project id — never a rendered number.
        assert_eq!(
            resolve_project_id(r#"{"project.id":7}"#),
            UNSCOPED_PROJECT_ID
        );
        assert_eq!(
            resolve_project_id(r#"{"project.id":null,"project.directory":true}"#),
            UNSCOPED_PROJECT_ID
        );
        assert_eq!(resolve_project_id("not json at all"), UNSCOPED_PROJECT_ID);
        assert_eq!(resolve_project_id(""), UNSCOPED_PROJECT_ID);
        // A non-object payload has no attribute map to read.
        assert_eq!(resolve_project_id(r#"["project.id"]"#), UNSCOPED_PROJECT_ID);
    }

    #[test]
    fn a_resolved_identity_is_trimmed_and_never_empty() {
        assert_eq!(
            resolve_project_id(r#"{"project.id":"  proj-alpha \n"}"#),
            "proj-alpha"
        );
        let resolved = resolve_project_id(r#"{"project.id":" ","project.directory":"  "}"#);
        assert!(
            !resolved.trim().is_empty(),
            "a resolved scope is never blank"
        );
        assert_eq!(resolved, UNSCOPED_PROJECT_ID);
    }

    /// The flat-key contract (non-goal pin): no `gen_ai.*` spelling, and a
    /// `gen_ai.project.id` lookalike is NOT the identity carrier.
    #[test]
    fn the_attribute_keys_are_flat_and_never_gen_ai() {
        assert_eq!(ATTR_PROJECT_ID, "project.id");
        assert_eq!(ATTR_PROJECT_DIRECTORY, "project.directory");
        for key in [ATTR_PROJECT_ID, ATTR_PROJECT_DIRECTORY] {
            assert!(!key.starts_with("gen_ai."), "{key} must stay a Fredo key");
        }
        assert_eq!(
            resolve_project_id(r#"{"gen_ai.project.id":"proj-alpha"}"#),
            UNSCOPED_PROJECT_ID,
            "the convention namespace is not the carrier"
        );
    }

    #[test]
    fn two_projects_resolve_to_two_distinct_scopes() {
        // AC-5's half that this pure parse can prove: two payloads that differ only
        // in their identity produce two distinct project ids.
        let alpha = resolve_project_id(r#"{"project.id":"proj-alpha"}"#);
        let beta = resolve_project_id(r#"{"project.id":"proj-beta"}"#);
        assert_ne!(alpha, beta);
        assert_ne!(alpha, UNSCOPED_PROJECT_ID);
        assert_ne!(beta, UNSCOPED_PROJECT_ID);
    }
}

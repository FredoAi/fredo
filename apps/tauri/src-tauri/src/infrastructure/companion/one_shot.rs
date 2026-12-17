//! Shared companion one-shot seam (Spec #3491, ST-1).
//!
//! The installed-apps security check (`applications/installed_apps`) needs one
//! bounded, schema-constrained reply from the in-process companion engine
//! (`applications/llm_server`). Cross-application imports are forbidden
//! (`AGENTS.md`), so the contract BOTH applications compile against lives here
//! in the shared infrastructure layer — the same provider-agnostic companion
//! home as [`super::doom_decision`] and [`super::skills`].
//!
//! This module is the SINGLE producer of the one-shot contract: the request
//! shape, the typed failure vocabulary, the trait, the Tauri-managed holder and
//! the shared `SECURITY_CHECK_TIMEOUT` bound. Nothing here performs I/O, spawns
//! a thread, or touches the engine: the trait is the interface; the mechanism
//! adapter (`EngineCompanionOneShot`) lives in `applications/llm_server` and is
//! installed into the holder by the composition root (`lib.rs`).

use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;

/// The bounded wall-clock budget for one security-check one-shot turn.
///
/// Defined here — the shared infrastructure seam both `installed_apps` and
/// `llm_server` may import — so the engine adapter can await its one-shot turn
/// without importing the installed-apps application. `security_check.rs`
/// re-exports it as `security_check::SECURITY_CHECK_TIMEOUT`.
pub const SECURITY_CHECK_TIMEOUT: Duration = Duration::from_secs(60);

/// One bounded one-shot request: a system prompt, a user prompt, an optional
/// named JSON schema constraining the reply, and the completion token cap.
#[derive(Debug, Clone, PartialEq)]
pub struct CompanionOneShotRequest {
    /// The server-side system prompt. Never returned in any report.
    pub system_prompt: String,
    /// The bounded user prompt (the package digest for the security check).
    pub user_prompt: String,
    /// An optional `response_format` schema: its name and the schema itself.
    pub json_schema: Option<(String, serde_json::Value)>,
    /// The completion token budget for this turn.
    pub max_tokens: u32,
}

/// The typed failure vocabulary of one one-shot turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CompanionOneShotError {
    /// The companion is not available (no engine handle, unresolved paths).
    Unavailable,
    /// The companion is not ready (engine not healthy, busy channel).
    NotReady,
    /// The bounded await exceeded `SECURITY_CHECK_TIMEOUT`.
    TimedOut,
    /// The reply could not be used (adapter-level failure of the reply shape).
    Unusable,
}

/// One bounded single reply's source: the contract both the security check and
/// the engine adapter compile against.
///
/// `Send + Sync` makes `Arc<dyn CompanionOneShot>` storable in Tauri-managed
/// state.
#[async_trait]
pub trait CompanionOneShot: Send + Sync {
    /// Run one bounded turn and return its whole text reply.
    async fn one_shot_text(
        &self,
        request: CompanionOneShotRequest,
    ) -> Result<String, CompanionOneShotError>;
}

/// Tauri-managed holder of the active one-shot source.
///
/// `lib.rs` constructs the engine adapter and installs it once at startup; the
/// security-check command reads it. The `Mutex` guards only a short synchronous
/// critical section (clone the `Arc`) — it is NEVER held across an `.await`.
#[derive(Default)]
pub struct CompanionOneShotState(Mutex<Option<Arc<dyn CompanionOneShot>>>);

impl CompanionOneShotState {
    /// Install `source` as the active one-shot source, replacing any previous
    /// one.
    pub fn set(&self, source: Arc<dyn CompanionOneShot>) {
        *self
            .0
            .lock()
            .expect("one-shot source lock is not poisoned") = Some(source);
    }

    /// The active one-shot source, if one was installed.
    pub fn get(&self) -> Option<Arc<dyn CompanionOneShot>> {
        self.0
            .lock()
            .expect("one-shot source lock is not poisoned")
            .clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct FixedSource;

    #[async_trait]
    impl CompanionOneShot for FixedSource {
        async fn one_shot_text(
            &self,
            request: CompanionOneShotRequest,
        ) -> Result<String, CompanionOneShotError> {
            Ok(format!("{} {} {}", request.max_tokens, request.system_prompt, request.user_prompt))
        }
    }

    /// The holder starts empty, accepts a trait-object source and returns the
    /// same `Arc` — the composition-root install path.
    #[test]
    fn state_starts_empty_and_round_trips_an_installed_source() {
        let state = CompanionOneShotState::default();
        assert!(state.get().is_none());
        let source: Arc<dyn CompanionOneShot> = Arc::new(FixedSource);
        state.set(source);
        assert!(state.get().is_some());
    }

    /// The shared bound is exactly the bound the plan fixes (60 s).
    #[test]
    fn the_security_check_timeout_is_sixty_seconds() {
        assert_eq!(SECURITY_CHECK_TIMEOUT, Duration::from_secs(60));
    }
}

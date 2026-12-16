//! The companion's recorded target binding — the ONE authority (Spec #3293 ST-2).
//!
//! # What this owns
//!
//! `CompanionBinding` names the application a companion turn is about **and** the
//! window/instance it renders in. It is the wire mirror of the SHIPPED frontend type
//! (`apps/ui/src/shared/app-intelligibility/companionBinding.ts`) — a MIRROR, never
//! a second declaration of the concept.
//!
//! The binding is **HOST-owned** (one authority, G-124) because a per-webview value
//! cannot answer after the window that held it is gone, and a teleport can arrive in
//! a window other than the one that issued it. Every webview mirrors it
//! (`shared/companion/companionBindingStore.ts`), hydrated by
//! `companion_binding_get` on mount and kept current by `companion-binding:changed`.
//!
//! # It is NEVER persisted
//!
//! A restart must not resurrect a dead binding: there is no settings key, no
//! database row and no file. A fresh boot is always "no binding".
//!
//! # The vocabulary is CLOSED
//!
//! [`TeleportRefusalReason`] has exactly six members and [`BindingLossReason`]
//! exactly three; each wire value is a camelCase string and each member is
//! user-distinguishable (the refusal copy source,
//! `apps/ui/src/shared/app-intelligibility/boundTargetCopy.ts`, carries ONE sentence
//! per non-loss reason).
//!
//! This module performs no I/O and knows nothing about windows: the Tauri-facing
//! half (window lookup, the loss subscription, the broadcasts) is
//! [`super::commands`].

use std::collections::HashSet;
use std::sync::{Mutex, MutexGuard};

use serde::Serialize;

/// The global broadcast carrying the current binding to EVERY webview.
pub const COMPANION_BINDING_CHANGED_EVENT: &str = "companion-binding:changed";
/// The global broadcast announcing that the bound target was LOST.
pub const COMPANION_BINDING_LOST_EVENT: &str = "companion-binding:lost";

// ── The binding (camelCase over IPC) ─────────────────────────────────────────

/// The companion's recorded target: the application AND the window it renders in.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionBinding {
    /// The application the turn is about.
    pub app_id: String,
    /// The Tauri window label (`terminal` | `doom` | `app-<id>` |
    /// `installed-<id>`). `main` (home) is NOT a teleport destination — a
    /// teleport naming it is refused as
    /// [`TeleportRefusalReason::HomeDestination`], so it can never be recorded.
    ///
    /// `companion-overlay` is deliberately NOT in this vocabulary: it is the
    /// companion overlay's THIRD window class (Spec #3383), a rendering surface
    /// the host draws over an `installed-<id>` target — never an application and
    /// never a teleport destination. [`is_known_window_label`] and
    /// [`app_id_for_label`] answer `false`/`None` for it BY CONSTRUCTION, which is
    /// what stops it being read as an application id.
    pub hosting_id: String,
}

/// The read-back shape of `companion_binding_get`.
///
/// `binding` is an EXPLICIT `null` when nothing is bound — deliberately NOT an
/// absent key (G-413): "no binding" is a VALUE the caller must be able to
/// distinguish from "the command failed", and a failed command is the rejection
/// channel. Both sides pin this shape.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionBindingSnapshot {
    pub binding: Option<CompanionBinding>,
}

/// Why a teleport was refused. The vocabulary is CLOSED and each member is
/// user-distinguishable.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TeleportRefusalReason {
    /// The label names no window this host knows — not a window kind at all.
    UnknownWindow,
    /// The label names HOME (`main`): Fredo teleports only to other
    /// applications' windows, never home. Independent of window facts.
    HomeDestination,
    /// The label is a real window kind, but no such window is alive.
    WindowClosed,
    /// The window exists but is minimized, so it cannot host the companion.
    WindowMinimized,
    /// Another teleport is being recorded right now (re-entrant attempt).
    TeleportInFlight,
    /// The window exists but no application can be named at the landing point
    /// (a live non-destination window with no named application). Never a
    /// silent no-op.
    TargetNotAddressable,
}

/// The typed outcome of `companion_binding_teleport` — always returned, never a
/// hang and never a silent no-op.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TeleportOutcome {
    /// The binding was recorded (and replaces any previous one).
    Bound { binding: CompanionBinding },
    /// The teleport was refused; any previous binding is UNCHANGED.
    Refused { reason: TeleportRefusalReason },
}

/// Why a bound target was lost (R-3.5). The loss notice is the ONE sentence the
/// copy source owns for it (`boundInstanceGoneReply`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BindingLossReason {
    /// The bound window was asked to close.
    WindowClosed,
    /// The bound window was destroyed (closed for any other reason).
    WindowDestroyed,
    /// The bound application was removed.
    AppRemoved,
}

/// Why `companion-binding:changed` was broadcast.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BindingChangeReason {
    /// A successful teleport recorded a binding.
    Teleported,
    /// The binding was cleared (a loss, or an explicit host-internal clear).
    Cleared,
}

/// The `companion-binding:changed` payload — host → every webview.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionBindingChanged {
    /// The binding now in force, or an explicit `null` when none is.
    pub binding: Option<CompanionBinding>,
    pub reason: BindingChangeReason,
}

/// The `companion-binding:lost` payload — the target that was lost, so the notice
/// can name it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionBindingLost {
    pub binding: CompanionBinding,
    pub reason: BindingLossReason,
}

// ── Managed state ────────────────────────────────────────────────────────────

/// Tauri-managed companion-binding state. The mutex guards only a short
/// synchronous transition — it is never held across an `.await`.
#[derive(Default)]
pub struct CompanionBindingState(Mutex<CompanionBindingInner>);

#[derive(Default)]
struct CompanionBindingInner {
    /// The binding in force, if any. `None` is the shipped default.
    binding: Option<CompanionBinding>,
    /// A teleport recording is in progress (the re-entrancy guard).
    teleport_in_flight: bool,
    /// Window labels whose `CloseRequested`/`Destroyed` handler is already wired,
    /// so a repeated teleport to one window cannot accumulate handlers.
    subscribed_labels: HashSet<String>,
}

impl CompanionBindingState {
    /// A poisoned lock must never take down the app — recover the guard.
    fn lock(&self) -> MutexGuard<'_, CompanionBindingInner> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The binding in force, if any. Never mutates.
    pub fn get(&self) -> Option<CompanionBinding> {
        self.lock().binding.clone()
    }

    /// Record `binding`, returning the binding it REPLACED (if any).
    pub fn set(&self, binding: CompanionBinding) -> Option<CompanionBinding> {
        self.lock().binding.replace(binding)
    }

    /// Clear ONLY when the current binding is the one for `hosting_id`.
    ///
    /// This is the loss path: a stale window handler (one wired for an earlier
    /// binding) must never clear a binding recorded afterwards. Returns the cleared
    /// binding, or `None` when the event belongs to a superseded binding.
    pub fn clear_if(&self, hosting_id: &str) -> Option<CompanionBinding> {
        let mut inner = self.lock();
        if inner.binding.as_ref().map(|binding| binding.hosting_id.as_str())
            == Some(hosting_id)
        {
            return inner.binding.take();
        }
        None
    }

    /// Try to begin recording a teleport. `false` when another recording is already
    /// in flight — the host holds no animation state, so a re-entrant attempt is
    /// refused as [`TeleportRefusalReason::TeleportInFlight`] rather than silently
    /// racing the first.
    pub fn begin_teleport(&self) -> bool {
        let mut inner = self.lock();
        if inner.teleport_in_flight {
            return false;
        }
        inner.teleport_in_flight = true;
        true
    }

    /// End the recording window opened by [`Self::begin_teleport`]. Idempotent.
    pub fn end_teleport(&self) {
        self.lock().teleport_in_flight = false;
    }

    /// Claim the loss subscription for `label`. `true` when this caller must wire
    /// the handler; `false` when it is already wired.
    pub fn claim_loss_subscription(&self, label: &str) -> bool {
        self.lock().subscribed_labels.insert(label.to_string())
    }

    /// Release the loss subscription for `label` (the window is gone, so a future
    /// window with the same label needs its own handler).
    pub fn release_loss_subscription(&self, label: &str) {
        self.lock().subscribed_labels.remove(label);
    }

    /// Apply a teleport decision: a BOUND outcome records the binding and returns
    /// it (so the caller can broadcast it); a REFUSED outcome leaves the record
    /// BYTE-IDENTICAL and returns nothing to broadcast (R-3.4/R-3.6 — a refusal is
    /// never an invalidation).
    ///
    /// This is the ONE mutation point for a teleport, so "a refused teleport
    /// wrongly clears" is a defect this method's pin catches.
    pub fn apply_teleport(
        &self,
        decision: Result<CompanionBinding, TeleportRefusalReason>,
    ) -> (TeleportOutcome, Option<CompanionBinding>) {
        match decision {
            Ok(binding) => {
                // A successful teleport REPLACES the previous binding; the replaced
                // value is deliberately dropped (the superseded window's handler is
                // inert — `clear_if` guards it).
                self.set(binding.clone());
                (
                    TeleportOutcome::Bound {
                        binding: binding.clone(),
                    },
                    Some(binding),
                )
            }
            Err(reason) => (TeleportOutcome::Refused { reason }, None),
        }
    }
}

// ── The window-label vocabulary (pure) ───────────────────────────────────────

/// Is `label` one of the window kinds this host mints?
///
/// The vocabulary is TOTAL and fixed (`main` | `terminal` | `doom` | `app-<appId>`
/// | `installed-<id>`). A label outside it names no window at all, which is what
/// makes `unknownWindow` and `windowClosed` two DISTINCT refusals rather than one
/// catch-all: a real kind with no live window is closed, an unreal label is
/// unknown.
///
/// `companion-overlay` (Spec #3383's third window class) is deliberately OUTSIDE
/// this vocabulary — it is the companion's own rendering surface, not an
/// application, and never a teleport destination (R-2.6 pins both functions
/// byte-unchanged).
pub fn is_known_window_label(label: &str) -> bool {
    matches!(label, "main" | "terminal" | "doom")
        || label.starts_with("app-")
        || label.starts_with("installed-")
}

/// Is `label` a window Fredo may TELEPORT to (Spec #3465 ST-1)?
///
/// One rule, two mirrors: `isTeleportDestinationLabel` in
/// `apps/ui/src/shared/window-system/windowIdentity.ts` is the exact frontend
/// twin, so the emitters/listener and the host authority agree on the vocabulary.
///
/// True iff `label` is a built-in single-application window (`terminal`, `doom`)
/// or a non-empty `app-<appId>` / `installed-<id>` label. HOME (`main`) is NOT a
/// destination — it is refused as [`TeleportRefusalReason::HomeDestination`] — and
/// neither is the companion overlay's own rendering surface
/// (`companion-overlay`), the empty string, or any other label.
pub fn is_teleport_destination_label(label: &str) -> bool {
    matches!(label, "terminal" | "doom")
        || (label.starts_with("app-") && label.len() > "app-".len())
        || (label.starts_with("installed-") && label.len() > "installed-".len())
}

/// The application a SINGLE-APP destination hosts, derived from its own label.
///
/// `app-<appId>` and `installed-<id>` strip their shipped prefixes
/// (`infrastructure/app_window.rs`, `applications/installed_apps/authority.rs`);
/// `terminal` and `doom` are the window AND the application id. `main` (home) is
/// NOT a teleport destination (refused as [`TeleportRefusalReason::HomeDestination`]
/// before this is reached), so it still yields `None` here — the vocabulary answer
/// is kept byte-identical as the control pin.
pub fn app_id_for_label(label: &str) -> Option<String> {
    if let Some(rest) = label.strip_prefix("app-") {
        if !rest.is_empty() {
            return Some(rest.to_string());
        }
    }
    if let Some(rest) = label.strip_prefix("installed-") {
        if !rest.is_empty() {
            return Some(rest.to_string());
        }
    }
    match label {
        "terminal" | "doom" => Some(label.to_string()),
        _ => None,
    }
}

/// The window facts a teleport decision needs. The HOST reads them (a window lookup
/// and an `is_minimized()`); the DECISION itself is pure, so every refusal arm is
/// unit-pinned without a Tauri handle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TeleportWindowFacts {
    /// The label resolves to a live window.
    pub exists: bool,
    /// That window is minimized (it cannot host the companion).
    pub minimized: bool,
}

/// Decide what a teleport to `target_label` records — or WHY it is refused.
///
/// The order is the refusal vocabulary's precedence, and each step is a fact the
/// host can actually observe:
///
///   1. a blank label names no window (`unknownWindow`);
///   2. HOME (`main`) is not a teleport destination (`homeDestination`),
///      INDEPENDENT of window facts — checked before `exists`/`minimized` so a
///      closed or minimized home (or any caller app id) can never win over it;
///   3. a label outside the shipped vocabulary names no window (`unknownWindow`),
///      while a REAL window kind with no live window is CLOSED (`windowClosed`) —
///      two distinct faults, never one catch-all;
///   4. a minimized window cannot host the companion (`windowMinimized`);
///   5. a live, restored window whose application cannot be named — a live
///      non-destination window (e.g. the overlay) with an empty resolution — is
///      `targetNotAddressable`, never a silent guess.
///
/// A single-app destination derives its application from its OWN label (the label is
/// the authority there).
pub fn decide_teleport(
    target_label: &str,
    app_id: &str,
    facts: TeleportWindowFacts,
) -> Result<CompanionBinding, TeleportRefusalReason> {
    let label = target_label.trim();
    if label.is_empty() {
        return Err(TeleportRefusalReason::UnknownWindow);
    }
    if label == "main" {
        return Err(TeleportRefusalReason::HomeDestination);
    }
    if !facts.exists {
        return Err(if is_known_window_label(label) {
            TeleportRefusalReason::WindowClosed
        } else {
            TeleportRefusalReason::UnknownWindow
        });
    }
    if facts.minimized {
        return Err(TeleportRefusalReason::WindowMinimized);
    }
    let resolved_app_id = app_id_for_label(label).unwrap_or_else(|| app_id.trim().to_string());
    if resolved_app_id.is_empty() {
        return Err(TeleportRefusalReason::TargetNotAddressable);
    }
    Ok(CompanionBinding {
        app_id: resolved_app_id,
        hosting_id: label.to_string(),
    })
}

/// Test-only constructor helpers live in this module's `#[cfg(test)]` block.
#[cfg(test)]
mod tests {
    use super::*;

    fn binding(app_id: &str, hosting_id: &str) -> CompanionBinding {
        CompanionBinding {
            app_id: app_id.to_string(),
            hosting_id: hosting_id.to_string(),
        }
    }

    #[test]
    fn a_fresh_state_has_no_binding() {
        let state = CompanionBindingState::default();
        assert_eq!(state.get(), None);
    }

    #[test]
    fn set_reports_the_binding_it_replaced_and_get_reads_it_back() {
        let state = CompanionBindingState::default();
        assert_eq!(state.set(binding("wireframe", "app-wireframe")), None);
        assert_eq!(
            state.get(),
            Some(binding("wireframe", "app-wireframe"))
        );
        assert_eq!(
            state.set(binding("mission-monitor", "app-mission-monitor")),
            Some(binding("wireframe", "app-wireframe"))
        );
        assert_eq!(
            state.get(),
            Some(binding("mission-monitor", "app-mission-monitor"))
        );
    }

    #[test]
    fn clear_if_only_clears_the_binding_it_names() {
        let state = CompanionBindingState::default();
        state.set(binding("wireframe", "app-wireframe"));

        // A stale handler for a DIFFERENT window clears nothing.
        assert_eq!(state.clear_if("app-notes"), None);
        assert_eq!(
            state.get(),
            Some(binding("wireframe", "app-wireframe"))
        );

        // The bound window's own event clears it, exactly once.
        assert_eq!(
            state.clear_if("app-wireframe"),
            Some(binding("wireframe", "app-wireframe"))
        );
        assert_eq!(state.get(), None);
        assert_eq!(state.clear_if("app-wireframe"), None);
    }

    #[test]
    fn a_reentrant_teleport_is_refused_and_the_guard_is_released() {
        let state = CompanionBindingState::default();
        assert!(state.begin_teleport());
        assert!(
            !state.begin_teleport(),
            "a second recording while one is in flight must be refused"
        );
        state.end_teleport();
        assert!(state.begin_teleport(), "the guard is released after end");
    }

    #[test]
    fn the_loss_subscription_is_claimed_once_per_label() {
        let state = CompanionBindingState::default();
        assert!(state.claim_loss_subscription("app-wireframe"));
        assert!(!state.claim_loss_subscription("app-wireframe"));
        assert!(state.claim_loss_subscription("app-notes"));
        state.release_loss_subscription("app-wireframe");
        assert!(state.claim_loss_subscription("app-wireframe"));
    }

    // ── The pure teleport decision (R-3.1/R-3.4) ─────────────────────────────

    const LIVE: TeleportWindowFacts = TeleportWindowFacts {
        exists: true,
        minimized: false,
    };

    #[test]
    fn a_single_app_destination_derives_its_app_from_its_own_label() {
        assert_eq!(
            decide_teleport("app-wireframe", "", LIVE),
            Ok(binding("wireframe", "app-wireframe"))
        );
        assert_eq!(
            decide_teleport("installed-qa3244-untaught", "", LIVE),
            Ok(binding("qa3244-untaught", "installed-qa3244-untaught"))
        );
        assert_eq!(
            decide_teleport("terminal", "", LIVE),
            Ok(binding("terminal", "terminal"))
        );
        assert_eq!(decide_teleport("doom", "", LIVE), Ok(binding("doom", "doom")));
        // The label is the AUTHORITY: a mismatching caller value is ignored.
        assert_eq!(
            decide_teleport("app-wireframe", "mission-monitor", LIVE),
            Ok(binding("wireframe", "app-wireframe"))
        );
    }

    #[test]
    fn the_teleport_destination_vocabulary_is_the_set_of_application_windows() {
        // R-1: an application window is a teleport destination...
        for label in [
            "terminal",
            "doom",
            "app-wireframe",
            "installed-qa3244-untaught",
        ] {
            assert!(
                is_teleport_destination_label(label),
                "{label} is an application window and must be teleportable"
            );
        }
        // ...and HOME, the overlay surface, an empty/prefix-only id and any
        // other label are NOT destinations (the exact mirror predicate).
        for label in [
            "main",
            "companion-overlay",
            "",
            "app-",
            "installed-",
            "no-such-window",
            "terminal-2",
            "application-wireframe",
        ] {
            assert!(
                !is_teleport_destination_label(label),
                "{label:?} must NOT be a teleport destination"
            );
        }
    }

    #[test]
    fn a_main_destination_is_refused_as_home_destination() {
        let gone = TeleportWindowFacts {
            exists: false,
            minimized: false,
        };
        let minimized = TeleportWindowFacts {
            exists: true,
            minimized: true,
        };
        // Home is refused as its OWN typed reason, whatever the caller's app id.
        assert_eq!(
            decide_teleport("main", "mission-monitor", LIVE),
            Err(TeleportRefusalReason::HomeDestination)
        );
        // ...and INDEPENDENT of window facts: a closed or minimized home can
        // never win over the home refusal.
        assert_eq!(
            decide_teleport("main", "mission-monitor", gone),
            Err(TeleportRefusalReason::HomeDestination)
        );
        assert_eq!(
            decide_teleport("main", "mission-monitor", minimized),
            Err(TeleportRefusalReason::HomeDestination)
        );
        // The label is trimmed before the check (the same as the blank arm).
        assert_eq!(
            decide_teleport("  main  ", "mission-monitor", LIVE),
            Err(TeleportRefusalReason::HomeDestination)
        );
    }

    #[test]
    fn a_live_non_destination_window_with_no_named_app_is_target_not_addressable_never_a_guess() {
        // The control for "silently re-binds to the focused window": a live,
        // restored window whose application cannot be named is a TYPED refusal,
        // never a guess. Reached via a label the host knows but that is NOT a
        // destination (`companion-overlay`), so the `!exists` arm does not
        // pre-empt the empty-appId arm.
        assert_eq!(
            decide_teleport("companion-overlay", "", LIVE),
            Err(TeleportRefusalReason::TargetNotAddressable)
        );
        assert_eq!(
            decide_teleport("companion-overlay", "   ", LIVE),
            Err(TeleportRefusalReason::TargetNotAddressable)
        );
        // Home with an empty app id is STILL the home refusal (its own reason).
        assert_eq!(
            decide_teleport("main", "", LIVE),
            Err(TeleportRefusalReason::HomeDestination)
        );
        assert_eq!(
            decide_teleport("main", "   ", LIVE),
            Err(TeleportRefusalReason::HomeDestination)
        );
    }

    #[test]
    fn an_unknown_label_and_a_closed_window_are_two_distinct_refusals() {
        let gone = TeleportWindowFacts {
            exists: false,
            minimized: false,
        };
        // A real window kind with no live window is CLOSED...
        assert_eq!(
            decide_teleport("app-wireframe", "", gone),
            Err(TeleportRefusalReason::WindowClosed)
        );
        assert_eq!(
            decide_teleport("main", "wireframe", gone),
            Err(TeleportRefusalReason::HomeDestination)
        );
        // ...while a label outside the vocabulary is UNKNOWN.
        assert_eq!(
            decide_teleport("no-such-window", "wireframe", gone),
            Err(TeleportRefusalReason::UnknownWindow)
        );
        // A blank label names no window at all.
        assert_eq!(
            decide_teleport("   ", "wireframe", LIVE),
            Err(TeleportRefusalReason::UnknownWindow)
        );
    }

    #[test]
    fn a_minimized_window_is_refused() {
        let minimized = TeleportWindowFacts {
            exists: true,
            minimized: true,
        };
        assert_eq!(
            decide_teleport("app-wireframe", "", minimized),
            Err(TeleportRefusalReason::WindowMinimized)
        );
    }

    /// C11 (Spec #3383) — the overlay label is NOT an application id and NOT a
    /// teleport destination. Both functions stay byte-unchanged, so the masquerade
    /// Option A gave up (an `app-companion-overlay` namespace) cannot return.
    ///
    /// Non-vacuity close: the same two functions still answer `true` / `Some` for
    /// a REAL label — two empty readings are equal (G-469), so a function that
    /// returned `false`/`None` for everything must redden here.
    #[test]
    fn the_companion_overlay_label_is_not_an_application_id_or_a_teleport_destination() {
        assert!(
            !is_known_window_label("companion-overlay"),
            "the overlay is not a teleport destination"
        );
        assert_eq!(
            app_id_for_label("companion-overlay"),
            None,
            "the overlay label can never be read as an application id"
        );

        // Non-vacuity: real labels still answer.
        assert!(is_known_window_label("app-wireframe"));
        assert_eq!(
            app_id_for_label("app-wireframe"),
            Some("wireframe".to_string())
        );
        assert!(is_known_window_label("installed-fixture"));
        assert_eq!(
            app_id_for_label("installed-fixture"),
            Some("fixture".to_string())
        );
        assert!(is_known_window_label("terminal"));
        assert_eq!(app_id_for_label("terminal"), Some("terminal".to_string()));
    }

    #[test]
    fn a_refused_teleport_never_mutates_the_binding_and_a_bound_one_replaces_it() {
        // Control #3 of the plan's three: a build whose REFUSAL path clears the
        // binding reddens this pin (the record would become `None`).
        let state = CompanionBindingState::default();
        let (outcome, broadcast) = state.apply_teleport(Ok(binding("wireframe", "app-wireframe")));
        assert_eq!(
            outcome,
            TeleportOutcome::Bound {
                binding: binding("wireframe", "app-wireframe")
            }
        );
        assert_eq!(broadcast, Some(binding("wireframe", "app-wireframe")));

        let (refused, nothing) = state.apply_teleport(Err(TeleportRefusalReason::UnknownWindow));
        assert_eq!(
            refused,
            TeleportOutcome::Refused {
                reason: TeleportRefusalReason::UnknownWindow
            }
        );
        assert_eq!(nothing, None);
        // The previous binding is BYTE-IDENTICAL (R-3.6).
        assert_eq!(
            state.get(),
            Some(binding("wireframe", "app-wireframe"))
        );

        let (_, _) = state.apply_teleport(Ok(binding("mission-monitor", "app-mission-monitor")));
        assert_eq!(
            state.get(),
            Some(binding("mission-monitor", "app-mission-monitor"))
        );
    }

    #[test]
    fn the_read_back_shape_carries_an_explicit_null_binding() {
        // G-413: "no binding" is an explicit `null`, never an absent key.
        let json = serde_json::to_value(CompanionBindingSnapshot { binding: None })
            .expect("snapshot serializes");
        assert_eq!(json, serde_json::json!({ "binding": null }));
    }

    #[test]
    fn the_teleport_outcome_serializes_every_arm() {
        let bound = serde_json::to_value(TeleportOutcome::Bound {
            binding: binding("wireframe", "app-wireframe"),
        })
        .expect("bound serializes");
        assert_eq!(
            bound,
            serde_json::json!({
                "kind": "bound",
                "binding": { "appId": "wireframe", "hostingId": "app-wireframe" },
            })
        );

        for (reason, wire) in [
            (TeleportRefusalReason::UnknownWindow, "unknownWindow"),
            (TeleportRefusalReason::HomeDestination, "homeDestination"),
            (TeleportRefusalReason::WindowClosed, "windowClosed"),
            (TeleportRefusalReason::WindowMinimized, "windowMinimized"),
            (TeleportRefusalReason::TeleportInFlight, "teleportInFlight"),
            (
                TeleportRefusalReason::TargetNotAddressable,
                "targetNotAddressable",
            ),
        ] {
            let refused = serde_json::to_value(TeleportOutcome::Refused { reason })
                .expect("refused serializes");
            assert_eq!(refused, serde_json::json!({ "kind": "refused", "reason": wire }));
        }
    }

    #[test]
    fn the_loss_reason_serializes_every_arm() {
        for (reason, wire) in [
            (BindingLossReason::WindowClosed, "windowClosed"),
            (BindingLossReason::WindowDestroyed, "windowDestroyed"),
            (BindingLossReason::AppRemoved, "appRemoved"),
        ] {
            assert_eq!(
                serde_json::to_value(reason).expect("loss reason serializes"),
                serde_json::json!(wire)
            );
        }
    }

    #[test]
    fn the_changed_and_lost_payloads_serialize() {
        let changed = serde_json::to_value(CompanionBindingChanged {
            binding: Some(binding("wireframe", "app-wireframe")),
            reason: BindingChangeReason::Teleported,
        })
        .expect("changed serializes");
        assert_eq!(
            changed,
            serde_json::json!({
                "binding": { "appId": "wireframe", "hostingId": "app-wireframe" },
                "reason": "teleported",
            })
        );

        let cleared = serde_json::to_value(CompanionBindingChanged {
            binding: None,
            reason: BindingChangeReason::Cleared,
        })
        .expect("cleared serializes");
        assert_eq!(cleared, serde_json::json!({ "binding": null, "reason": "cleared" }));

        let lost = serde_json::to_value(CompanionBindingLost {
            binding: binding("wireframe", "app-wireframe"),
            reason: BindingLossReason::WindowClosed,
        })
        .expect("lost serializes");
        assert_eq!(
            lost,
            serde_json::json!({
                "binding": { "appId": "wireframe", "hostingId": "app-wireframe" },
                "reason": "windowClosed",
            })
        );
    }
}

//! The companion-binding commands, broadcasts and the loss subscription
//! (Spec #3293 ST-2).
//!
//! # The wire contract (camelCase over IPC)
//!
//! ```text
//! companion_binding_get       ()                                  -> { binding: CompanionBinding | null }
//! companion_binding_teleport  { targetLabel, appId, anchorX, anchorY } -> TeleportOutcome
//!
//! companion-binding:changed   { binding: CompanionBinding | null, reason: 'teleported' | 'cleared' }
//! companion-binding:lost      { binding: CompanionBinding, reason: 'windowClosed' | 'windowDestroyed' | 'appRemoved' }
//! ```
//!
//! # Where the binding comes from
//!
//! The SHIPPED `companion-teleport` path, extended — never a new transport. The
//! destination window's host listener (`apps/ui/src/shared/components/companion/
//! FredoCompanion.tsx`) claims the teleport, resolves the landing application for a
//! `main` destination, and calls [`companion_binding_teleport`] with its OWN label
//! as `targetLabel`. The record is written here, broadcast on
//! [`COMPANION_BINDING_CHANGED_EVENT`], and mirrored per webview.
//!
//! # Refusal is typed and never a silent no-op
//!
//! Every refusal leaves the PREVIOUS binding byte-identical (R-3.4/R-3.6). The
//! closed vocabulary is [`TeleportRefusalReason`]; the frontend owns ONE
//! user-observable sentence per non-loss reason
//! (`apps/ui/src/shared/app-intelligibility/boundTargetCopy.ts`), so a refusal is
//! never a raw window label and never borrows the loss sentence.
//!
//! # The loss subscription
//!
//! A successful teleport wires the bound window's `CloseRequested`/`Destroyed`
//! events (the shipped `on_window_event` idiom, as the `doom`/`terminal` windows
//! already do). The handler clears the binding ONLY when the event belongs to the
//! CURRENT binding ([`CompanionBindingState::clear_if`]), so a handler left over
//! from an earlier binding can never clear a later one, and the notice is raised
//! exactly once.

use tauri::{AppHandle, Manager};

use crate::infrastructure::comm::bus::EventBus;
use crate::infrastructure::companion_overlay;

use super::state::{
    decide_teleport, BindingChangeReason, BindingLossReason, CompanionBinding,
    CompanionBindingChanged, CompanionBindingLost, CompanionBindingSnapshot, CompanionBindingState,
    TeleportOutcome, TeleportRefusalReason, TeleportWindowFacts, COMPANION_BINDING_CHANGED_EVENT,
    COMPANION_BINDING_LOST_EVENT,
};

// ── Broadcasts (the sanctioned EventBus routes) ──────────────────────────────

/// Broadcast the binding now in force to EVERY webview.
fn publish_changed(
    app: &AppHandle,
    binding: Option<CompanionBinding>,
    reason: BindingChangeReason,
) {
    let bus = app.state::<EventBus>();
    bus.emit_global(
        COMPANION_BINDING_CHANGED_EVENT,
        &CompanionBindingChanged { binding, reason },
    );
}

/// Announce a LOST target: clear the mirrors (the `changed` broadcast) and raise
/// the ONE notice naming what was lost (the `lost` broadcast).
fn raise_loss(app: &AppHandle, binding: &CompanionBinding, reason: BindingLossReason) {
    publish_changed(app, None, BindingChangeReason::Cleared);
    // Spec #3383 ST-3 — the companion overlay was drawn for this binding, so it
    // closes with it (R-5.4: the surface must not remain over whatever is beneath
    // the closed target). Idempotent when no overlay exists.
    companion_overlay::close_overlay(app);
    let bus = app.state::<EventBus>();
    bus.emit_global(
        COMPANION_BINDING_LOST_EVENT,
        &CompanionBindingLost {
            binding: binding.clone(),
            reason,
        },
    );
}

// ── The loss subscription ────────────────────────────────────────────────────

/// Wire the bound window's close/destroy events, once per label.
///
/// A label whose window is gone needs no handler, and a re-created window with the
/// same label gets a fresh one (the claim is released on `Destroyed`).
fn subscribe_to_window_loss(app: &AppHandle, label: &str) {
    let state = app.state::<CompanionBindingState>();
    if !state.claim_loss_subscription(label) {
        return;
    }
    let Some(window) = app.get_webview_window(label) else {
        state.release_loss_subscription(label);
        return;
    };

    let handle = app.clone();
    let window_label = label.to_string();
    window.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { .. } => {
            // The close was REQUESTED: the binding is already lost to the user, so
            // clear it now. The claim stays held — `Destroyed` releases it.
            let lost = handle
                .state::<CompanionBindingState>()
                .clear_if(&window_label);
            if let Some(binding) = lost {
                raise_loss(&handle, &binding, BindingLossReason::WindowClosed);
            }
        }
        tauri::WindowEvent::Destroyed => {
            let state = handle.state::<CompanionBindingState>();
            // The window is truly gone: a future window with this label needs its
            // own handler.
            state.release_loss_subscription(&window_label);
            let lost = state.clear_if(&window_label);
            if let Some(binding) = lost {
                raise_loss(&handle, &binding, BindingLossReason::WindowDestroyed);
            }
        }
        _ => {}
    });
}

// ── Commands ─────────────────────────────────────────────────────────────────

/// The binding in force, or an EXPLICIT `null` (never an absent key, G-413).
#[tauri::command]
pub fn companion_binding_get(app: AppHandle) -> CompanionBindingSnapshot {
    CompanionBindingSnapshot {
        binding: app.state::<CompanionBindingState>().get(),
    }
}

/// Record the destination a successful teleport landed in.
///
/// `appId` is the landing-point application for a `main` destination (the caller
/// resolves it); for a single-app destination the label is the authority and the
/// derived id wins. A refusal never mutates the previous binding.
///
/// **ASYNC on purpose (Spec #3383 ST-3R-1).** A plain `fn` command runs INLINE on
/// the IPC thread; only an `async fn` command's body runs on
/// `tauri::async_runtime`. The `installed-*` branch spawns the overlay arrival,
/// which builds a webview window — and the runtime's own create path documents
/// that it "must be called from a separate thread, otherwise the channel will
/// introduce a deadlock". The SAME args and the SAME wire value: no manifest or
/// grant change.
#[tauri::command]
pub async fn companion_binding_teleport(
    app: AppHandle,
    target_label: String,
    app_id: String,
    anchor_x: f64,
    anchor_y: f64,
) -> TeleportOutcome {
    let state = app.state::<CompanionBindingState>();
    if !state.begin_teleport() {
        // The host holds no animation state, so a RE-ENTRANT attempt is the only
        // honest reading of "a teleport is already in flight".
        return TeleportOutcome::Refused {
            reason: TeleportRefusalReason::TeleportInFlight,
        };
    }
    let outcome = resolve_teleport(&app, &target_label, &app_id, anchor_x, anchor_y);
    state.end_teleport();
    outcome
}

/// Resolve and record one teleport. Pure of the in-flight guard so the guard's
/// release is unconditional (the caller owns it).
fn resolve_teleport(
    app: &AppHandle,
    target_label: &str,
    app_id: &str,
    anchor_x: f64,
    anchor_y: f64,
) -> TeleportOutcome {
    let label = target_label.trim();
    tracing::debug!(
        target: "fredo::companion_binding",
        label,
        app_id,
        anchor_x,
        anchor_y,
        "recording a teleport binding"
    );

    // The HOST reads the window facts; the DECISION is the pure `decide_teleport`
    // (so every refusal arm is unit-pinned without a Tauri handle).
    let window = app.get_webview_window(label);
    let facts = TeleportWindowFacts {
        exists: window.is_some(),
        minimized: window
            .as_ref()
            .map(|window| window.is_minimized().unwrap_or(false))
            .unwrap_or(false),
    };
    let decision = decide_teleport(target_label, app_id, facts);

    let state = app.state::<CompanionBindingState>();
    let (outcome, recorded) = state.apply_teleport(decision);
    if let Some(binding) = recorded {
        subscribe_to_window_loss(app, &binding.hosting_id);
        publish_changed(app, Some(binding.clone()), BindingChangeReason::Teleported);
        // Spec #3383 ST-3R — the overlay's ONE production call site. A teleport
        // whose recorded target is an `installed-*` window is drawn OVER that
        // window. The arrival is spawned on the ASYNC runtime: the overlay builds
        // a webview window, and building one on the IPC thread deadlocks the
        // runtime's create channel (the same reason `installed_app_open` is
        // `async`). The command returns the recorded outcome immediately; the
        // re-addressed arrival is emitted only once the overlay's surface reports
        // its listener is armed (ST-3R-3). The built-in in-window path (R-2.5)
        // re-addresses nothing.
        if binding.hosting_id.starts_with("installed-") {
            let handle = app.clone();
            let hosting = binding.hosting_id.clone();
            tauri::async_runtime::spawn(companion_overlay::run_arrival(
                handle,
                hosting,
                (anchor_x, anchor_y),
            ));
        }
    }
    outcome
}


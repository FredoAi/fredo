//! The companion overlay surface (Spec #3383 ST-1).
//!
//! The overlay is the dedicated, Fredo-owned window the companion is drawn into
//! when he is sent **over** a third-party application's own `installed-<id>`
//! window. It is a THIRD window class — never a fifth
//! [`crate::runtime::capability_guard::BUILT_IN_WINDOW_PATTERNS`] entry — so the
//! built-in ACL surface stays byte-unchanged and no built-in capability matches
//! it (Spec #3383, plan §G).
//!
//! # What this module owns
//!
//! | Item | What it is |
//! |---|---|
//! | [`OVERLAY_WINDOW_LABEL`] | the ONE label the window is built with, imported by the ACL guard |
//! | [`CompanionOverlay::generation`] | the host-issued `u64` identifying one overlay instance |
//! | [`CompanionOverlay::create_on_demand`] | create the window, or reuse the live one |
//! | [`CompanionOverlay::position`] / [`CompanionOverlay::resize`] | place the window (logical px) |
//! | [`CompanionOverlay::show`] / [`CompanionOverlay::hide`] | the visibility half of the lifecycle |
//!
//! # Host-internal by design (G-587)
//!
//! Nothing here is a `#[tauri::command]`: there is no IPC surface, no entry in
//! [`crate::runtime::command_manifest::COMMAND_MANIFEST`], no `generate_handler!`
//! registration and no permission grant. The host calls these functions
//! directly, so the overlay never becomes a webview-addressable command and no
//! built-in window gains a grant on its behalf. Adding one of these to the
//! three-place registration lockstep would create exactly the IPC widening the
//! architecture forbids.
//!
//! # Created on demand, never at startup
//!
//! No setup closure reaches this module: the window exists only after a teleport
//! names an `installed-*` destination. A launch that never teleports builds
//! nothing here.
//!
//! # The document is Fredo's OWN bundle
//!
//! [`OVERLAY_ROUTE`] is a `WebviewUrl::App` path, so the overlay loads the host
//! bundle at the host origin (and the host CSP). Nothing of Fredo's is ever
//! injected into the third-party document, and the overlay is never built with
//! `WebviewUrl::External` (the installed-app tier's counter-example lives in
//! `applications::installed_apps::window`).
//!
//! # Deliberately NOT in this slice (ST-1)
//!
//! No target-follow subscription (`on_window_event`), no focus gate, no
//! `companion_overlay_ready` show gate, no frontend route, no capability file, no
//! ACL guard change and no call site in `resolve_teleport` — those are ST-2…ST-4.
//! The `tracing` lines here are `debug!` on purpose: the INFO-level
//! `fredo::companion_overlay` transition lines the tester's fault readings need
//! are ST-3's deliverable.

use std::sync::atomic::{AtomicU64, Ordering};

use anyhow::{Context, Result};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The ONE window label of the companion overlay surface.
///
/// Single source: the window is built with it here and ST-2's ACL guard imports
/// it, so the constant the window carries and the constant the capability audit
/// asserts are the same value (G-494). Never duplicate the literal.
pub const OVERLAY_WINDOW_LABEL: &str = "companion-overlay";

/// The overlay's route inside Fredo's own bundle (`WebviewUrl::App`).
const OVERLAY_ROUTE: &str = "index.html?view=overlay";

/// The `tracing` target every line from this module carries (ST-3 owns the
/// INFO-level transition lines; this module logs at `debug!`).
pub const TRACE_TARGET: &str = "fredo::companion_overlay";

/// The generation of the live overlay instance; `0` means "none issued yet".
///
/// A generation identifies ONE overlay instance: it is stamped when the window is
/// created, so a reader can tell "the same overlay" from "a new one" after a
/// close/re-create cycle. It is NOT application state (no managed Tauri state, no
/// settings write) — it is the identity of a window this module owns.
static OVERLAY_GENERATION: AtomicU64 = AtomicU64::new(0);

/// Issue the next generation for a fresh overlay instance.
fn issue_generation() -> u64 {
    OVERLAY_GENERATION.fetch_add(1, Ordering::SeqCst) + 1
}

/// One live companion overlay window, plus the generation identifying it.
///
/// Holding this value is NOT a lifecycle guarantee: the underlying window can be
/// destroyed (the target went away), in which case every method returns an error
/// and [`CompanionOverlay::create_on_demand`] builds a new instance with a new
/// generation.
pub struct CompanionOverlay {
    window: WebviewWindow,
    generation: u64,
}

impl CompanionOverlay {
    /// Create the overlay window on demand, or reuse the live one.
    ///
    /// `x`/`y`/`width`/`height` are **logical** pixels (the same space
    /// [`WebviewWindowBuilder::position`] / [`WebviewWindowBuilder::inner_size`]
    /// speak); the host converts from the target's physical client rect.
    ///
    /// A live window carrying [`OVERLAY_WINDOW_LABEL`] is returned as-is with its
    /// generation — the window is NEVER rebuilt, so a repeated teleport cannot
    /// stack a second overlay.
    pub fn create_on_demand(
        app: &AppHandle,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    ) -> Result<Self> {
        Self::create(app, x, y, width, height, None)
    }

    /// [`Self::create_on_demand`], with an observer on the overlay webview's own
    /// page-load lifecycle.
    ///
    /// The hook runs on the webview's `on_page_load` before the window is
    /// returned, so a caller can stamp "the overlay's document started / finished
    /// loading" without a second window. It is what the ST-1 probe's `PAINT`
    /// reading is taken from, and what ST-3's `companion_overlay_ready` show gate
    /// needs: showing a window whose document has not loaded is the white-flash
    /// shape.
    ///
    /// A REUSED window does not receive the hook — it was built by the earlier
    /// call that already owned one. A caller that needs a fresh observation
    /// closes the window first.
    pub fn create_on_demand_observed(
        app: &AppHandle,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        on_page_load: impl Fn(PageLoadEvent) + Send + Sync + 'static,
    ) -> Result<Self> {
        Self::create(app, x, y, width, height, Some(Box::new(on_page_load)))
    }

    /// The ONE creation path: reuse the live window, else build it.
    fn create(
        app: &AppHandle,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        on_page_load: Option<Box<dyn Fn(PageLoadEvent) + Send + Sync>>,
    ) -> Result<Self> {
        if let Some(window) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            // A live window we did not stamp (created before this module ran)
            // still needs an identity, so it gets one without a rebuild.
            let generation = match OVERLAY_GENERATION.load(Ordering::SeqCst) {
                0 => issue_generation(),
                current => current,
            };
            tracing::debug!(
                target: TRACE_TARGET,
                label = OVERLAY_WINDOW_LABEL,
                generation,
                "reusing the live companion overlay window"
            );
            return Ok(Self { window, generation });
        }

        let generation = issue_generation();
        let mut builder = WebviewWindowBuilder::new(
            app,
            OVERLAY_WINDOW_LABEL,
            WebviewUrl::App(OVERLAY_ROUTE.into()),
        )
        // A surface, not a window: no title bar, no resize border.
        .decorations(false)
        // Drawn OVER the application the user is working in.
        .always_on_top(true)
        // Not a taskbar entry — it is the companion's seat, not an app.
        .skip_taskbar(true)
        // The body must paint transparent; an opaque body would be a solid
        // rectangle over the third-party app.
        .transparent(true)
        // A native shadow draws a white border artefact around a
        // decorationless transparent window.
        .shadow(false)
        // Creating the window must not activate it: the target keeps focus.
        .focused(false)
        // Created hidden; `show()` is the visibility half of the lifecycle.
        .visible(false)
        .inner_size(width, height)
        .position(x, y);

        if let Some(hook) = on_page_load {
            builder = builder.on_page_load(move |_window, payload| hook(payload.event()));
        }

        let window = builder
            .build()
            .context("the companion overlay window could not be created")?;

        tracing::debug!(
            target: TRACE_TARGET,
            label = OVERLAY_WINDOW_LABEL,
            generation,
            x,
            y,
            width,
            height,
            "created the companion overlay window"
        );

        Ok(Self { window, generation })
    }

    /// The generation identifying this overlay instance.
    pub fn generation(&self) -> u64 {
        self.generation
    }

    /// The underlying window, for the reads and the probe-only flags the seam
    /// does not wrap (`is_focused`, `is_visible`, `set_ignore_cursor_events`).
    pub fn window(&self) -> &WebviewWindow {
        &self.window
    }

    /// Move the window to `x`/`y` (logical pixels).
    ///
    /// The follow leg calls this once per target `Moved` / `Resized` /
    /// `ScaleFactorChanged` event with a FRESH geometry read; nothing here
    /// memoizes a position.
    pub fn position(&self, x: f64, y: f64) -> Result<()> {
        self.window
            .set_position(tauri::LogicalPosition::new(x, y))
            .context("the companion overlay could not be positioned")?;
        tracing::debug!(target: TRACE_TARGET, generation = self.generation, x, y, "positioned the companion overlay");
        Ok(())
    }

    /// Resize the window to `width`/`height` (logical pixels).
    pub fn resize(&self, width: f64, height: f64) -> Result<()> {
        self.window
            .set_size(tauri::LogicalSize::new(width, height))
            .context("the companion overlay could not be resized")?;
        tracing::debug!(
            target: TRACE_TARGET,
            generation = self.generation,
            width,
            height,
            "resized the companion overlay"
        );
        Ok(())
    }

    /// Show the overlay (restore leg).
    pub fn show(&self) -> Result<()> {
        self.window
            .show()
            .context("the companion overlay could not be shown")?;
        tracing::debug!(target: TRACE_TARGET, generation = self.generation, "showed the companion overlay");
        Ok(())
    }

    /// Hide the overlay while the target is not frontmost.
    ///
    /// The window is HIDDEN, never destroyed: its position, size and generation
    /// survive, so the restore leg is a `show()` at the same box.
    pub fn hide(&self) -> Result<()> {
        self.window
            .hide()
            .context("the companion overlay could not be hidden")?;
        tracing::debug!(target: TRACE_TARGET, generation = self.generation, "hid the companion overlay");
        Ok(())
    }
}

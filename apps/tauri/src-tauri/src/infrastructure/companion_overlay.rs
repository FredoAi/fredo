//! The companion overlay surface (Spec #3383 ST-1 seam, completed by ST-3).
//!
//! The overlay is the dedicated, Fredo-owned window the companion is drawn into
//! when he is sent **over** a third-party application's own `installed-<id>`
//! window. It is a THIRD window class — never a fifth
//! `runtime/capability_guard.rs`'s `BUILT_IN_WINDOW_PATTERNS` entry — so the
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
//! | [`show_over_target`] | the arrival: create, place the window at `avatarTopLeft − seat`, emit nothing |
//! | [`retrack`] | the follow subscription (`Moved`/`Resized`/`ScaleFactorChanged`, coalesced ≤16 ms) |
//! | [`apply_surface_report`] | the surface's paint gate + measured box + presence |
//! | [`on_target_focus_changed`] | hide on `Focused(false)`, restore on `Focused(true)`, the overlay's own focus EXCLUDED |
//! | [`close_overlay`] | the binding was lost: the surface closes with it |
//!
//! # ONE webview-facing command, and only for observability
//!
//! [`companion_overlay_ready`] is the single `#[tauri::command]` this module
//! registers (in `runtime/command_manifest.rs`, `lib.rs`'s `generate_handler![]`
//! and the `allow-companion-overlay-ready` grant of
//! `capabilities/overlay-commands.json` — the ONLY window class that holds it).
//! Everything else here is HOST-INTERNAL: called by host code, never registered,
//! never granted. A webview-callable show/hide would let the overlay re-show
//! itself after the host hid it for a covered target — the inverse of the guard
//! AC-5 asks for — so the webview reports FACTS (painted, box, present) and the
//! host decides visibility.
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
//! # The geometry contract (UI/UX §1, plan §E.3(c)) — the AVATAR is anchored
//!
//! The arrival payload's `{x, y}` are the avatar's seat in the DESTINATION
//! window's local coordinates; the host derives the window origin BACKWARDS from
//! where the avatar must land: `avatarScreenTopLeft − seat` (screen-clamped),
//! where `avatarScreenTopLeft` is the target's client origin plus the requested
//! anchor. It is never `rect.origin + anchor` — that double-offsets the avatar,
//! which the ST-1 probe leg (f) exists to catch.
//!
//! # The transition lines
//!
//! Every transition emits ONE line on [`TRACE_TARGET`] at `info!` carrying the
//! hosting label and its reason; anomalies (a stale generation, the watchdog, a
//! refused report) are `warn!`. The shipped default filter is
//! `EnvFilter::new("INFO")` (`lib.rs:436`), so a `debug!` line is invisible and a
//! transition would read as a hang.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::applications::screenshot::target::hosting_screen_rect;
use crate::infrastructure::comm::bus::EventBus;

/// The ONE window label of the companion overlay surface.
///
/// Single source: the window is built with it here and ST-2's ACL guard imports
/// it, so the constant the window carries and the constant the capability audit
/// asserts are the same value (G-494). Never duplicate the literal.
pub const OVERLAY_WINDOW_LABEL: &str = "companion-overlay";

/// The overlay's route inside Fredo's own bundle (`WebviewUrl::App`).
const OVERLAY_ROUTE: &str = "index.html?view=overlay";

/// The `tracing` target every line from this module carries.
pub const TRACE_TARGET: &str = "fredo::companion_overlay";

/// The shipped global teleport event name (`companion-teleport`) — re-addressed,
/// never a new event.
const COMPANION_TELEPORT_EVENT: &str = "companion-teleport";

/// The resting (floor) box the window is created at: the shipped `AVATAR_SM`
/// 80 × 100 plus 2 × the 8 px `REPLY_MARGIN` gutter (UI/UX §1).
const OVERLAY_FLOOR_SIZE: (f64, f64) = (96.0, 116.0);

/// The declared worst-case ceiling: `REPLY_MAX_W` 560 + 2 × 8 wide, the composer
/// box 314 high (UI/UX §1). A box FIXED at this ceiling is refused: a 576 × 314
/// transparent window resting over a third-party app blocks every click in that
/// rectangle.
const OVERLAY_CEILING_SIZE: (f64, f64) = (576.0, 314.0);

/// The shipped 8 px gutter (`REPLY_MARGIN`).
const OVERLAY_GUTTER: f64 = 8.0;

/// The shipped resting avatar height (`AVATAR_SM.height`).
const OVERLAY_AVATAR_HEIGHT: f64 = 100.0;

/// The avatar's seat inside the overlay's own FLOOR box — the shipped
/// bottom-left gutter cell `(REPLY_MARGIN, boxHeight − AVATAR_SM.height −
/// REPLY_MARGIN)` = `(8, 8)` at 96 × 116. The re-addressed arrival payload
/// carries THIS point (window-local), so the window origin is derived backwards
/// from where the avatar must land.
pub const ARRIVAL_SEAT: (f64, f64) = (8.0, 8.0);

/// The trailing-edge coalescing window for the follow tick (≤16 ms, plan §E.5).
const RETRACK_COALESCE_MS: u64 = 16;

/// How long the surface may stay silent before the show gate's watchdog says so.
const REPORT_WATCHDOG: Duration = Duration::from_secs(3);

/// The generation of the live overlay instance; `0` means "none issued yet".
///
/// A generation identifies ONE overlay instance: it is stamped when the window is
/// created, so a reader can tell "the same overlay" from "a new one" after a
/// close/re-create cycle. It is NOT application state (no managed Tauri state, no
/// settings write) — it is the identity of a window this module owns.
static OVERLAY_GENERATION: AtomicU64 = AtomicU64::new(0);

/// A follow tick is already scheduled; every further event inside the window
/// coalesces into it (a drag must not produce one IPC round-trip per pixel).
static RETRACK_PENDING: AtomicBool = AtomicBool::new(false);

/// Issue the next generation for a fresh overlay instance.
fn issue_generation() -> u64 {
    OVERLAY_GENERATION.fetch_add(1, Ordering::SeqCst) + 1
}

// ── The surface's report and the show gate (pure) ────────────────────────────

/// The surface's layout/presence report: its measured painted box and whether
/// the surface is present (the `auto-hidden` state renders `null`).
#[derive(Clone, Copy, Debug, PartialEq)]
struct SurfaceReport {
    width: f64,
    height: f64,
    present: bool,
}

/// What the show gate decided for one report.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ReportDecision {
    /// The report belongs to the CURRENT overlay instance: it opens the gate and
    /// its box/presence apply.
    Accepted,
    /// A superseded (or future, or absent) generation: refused, the gate stays
    /// closed and nothing is resized.
    StaleGeneration,
}

/// The show gate: one overlay instance's paint and presence facts.
///
/// The gate is CLOSED until the surface reports for the CURRENT generation, so a
/// window is never shown unpainted (the flash ST-1's probe leg (c) measured as a
/// visible-but-transparent interval). A report from a previous instance must not
/// open a new window's gate — that is the stale-generation refusal.
#[derive(Clone, Copy, Debug, Default)]
struct ShowGate {
    /// The generation this gate belongs to (`0` = no overlay).
    generation: u64,
    /// The surface has reported for this generation (its paint evidence).
    painted: bool,
    /// The last accepted report.
    report: Option<SurfaceReport>,
}

impl ShowGate {
    const fn new() -> Self {
        Self {
            generation: 0,
            painted: false,
            report: None,
        }
    }

    /// Apply one report. A generation that is not this gate's is REFUSED and
    /// changes nothing; the current generation's report is adopted.
    fn apply_report(&mut self, generation: u64, report: SurfaceReport) -> ReportDecision {
        if generation == 0 || generation != self.generation {
            return ReportDecision::StaleGeneration;
        }
        self.painted = true;
        self.report = Some(report);
        ReportDecision::Accepted
    }

    /// The gate is open when the surface painted AND it reports itself present.
    fn open(&self) -> bool {
        self.painted && self.report.is_some_and(|report| report.present)
    }
}

/// A monitor's work area, in PHYSICAL pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
struct WorkArea {
    origin: (f64, f64),
    size: (f64, f64),
}

/// The avatar's seat inside a box of `box_height` — the shipped bottom-left
/// gutter cell `(REPLY_MARGIN, boxHeight − AVATAR_SM.height − REPLY_MARGIN)`.
fn avatar_seat(box_height: f64) -> (f64, f64) {
    (
        OVERLAY_GUTTER,
        box_height - OVERLAY_AVATAR_HEIGHT - OVERLAY_GUTTER,
    )
}

/// The window origin (LOGICAL px) that puts the avatar's seat on
/// `avatar_screen` (PHYSICAL px), clamped so the whole box stays inside the
/// target's work area.
///
/// NEVER `rect.origin + anchor`: the anchor is target-LOCAL and the window origin
/// is where the BOX starts, so adding them double-offsets the avatar (the ST-1
/// probe leg (f) discriminator).
fn window_origin(
    avatar_screen: (f64, f64),
    box_size: (f64, f64),
    seat: (f64, f64),
    scale: f64,
    work: Option<WorkArea>,
) -> (f64, f64) {
    let scale = if scale.is_finite() && scale > 0.0 {
        scale
    } else {
        1.0
    };
    let mut x = avatar_screen.0 - seat.0 * scale;
    let mut y = avatar_screen.1 - seat.1 * scale;
    if let Some(work) = work {
        let width = box_size.0 * scale;
        let height = box_size.1 * scale;
        let min_x = work.origin.0;
        let min_y = work.origin.1;
        // A work area smaller than the box collapses the range; `max` keeps it
        // well-formed (the box then overhangs the bottom-right edge only).
        let max_x = (work.origin.0 + work.size.0 - width).max(min_x);
        let max_y = (work.origin.1 + work.size.1 - height).max(min_y);
        x = x.clamp(min_x, max_x);
        y = y.clamp(min_y, max_y);
    }
    (x / scale, y / scale)
}

/// Clamp a reported box to `[floor, ceiling]` and to the target's work area
/// (logical px), so the surface follows its PAINTED content — never the target's
/// rect, and never a fixed ceiling.
fn clamp_box(width: f64, height: f64, work: Option<WorkArea>, scale: f64) -> (f64, f64) {
    let mut width = width.max(OVERLAY_FLOOR_SIZE.0).min(OVERLAY_CEILING_SIZE.0);
    let mut height = height.max(OVERLAY_FLOOR_SIZE.1).min(OVERLAY_CEILING_SIZE.1);
    if let Some(work) = work {
        let scale = if scale.is_finite() && scale > 0.0 {
            scale
        } else {
            1.0
        };
        let max_width = (work.size.0 / scale).max(OVERLAY_FLOOR_SIZE.0);
        let max_height = (work.size.1 / scale).max(OVERLAY_FLOOR_SIZE.1);
        width = width.min(max_width);
        height = height.min(max_height);
    }
    (width, height)
}

// ── The live overlay's host state ────────────────────────────────────────────

/// Everything the host remembers about the ONE live overlay. Module-scoped (the
/// identity of a window this module owns), never Tauri-managed application state.
struct OverlayRuntime {
    /// The live overlay's generation (`0` = none).
    generation: u64,
    /// The target window label the overlay follows.
    hosting_id: Option<String>,
    /// The requested landing point in the TARGET's client coordinates (logical).
    anchor: (f64, f64),
    /// The avatar's screen top-left (physical), re-derived on every follow tick.
    avatar_screen: (f64, f64),
    /// The window's current inner box (logical px).
    box_size: (f64, f64),
    /// The show gate for `generation`.
    gate: ShowGate,
    /// The target holds OS focus.
    target_focused: bool,
    /// The overlay itself holds OS focus (the per-window focus flag).
    overlay_focused: bool,
    /// The `(label, generation)` whose target subscription is installed.
    tracked: Option<(String, u64)>,
    /// The generation whose OWN window events are subscribed.
    own_events: u64,
}

impl OverlayRuntime {
    const fn new() -> Self {
        Self {
            generation: 0,
            hosting_id: None,
            anchor: (0.0, 0.0),
            avatar_screen: (0.0, 0.0),
            box_size: OVERLAY_FLOOR_SIZE,
            gate: ShowGate::new(),
            target_focused: false,
            overlay_focused: false,
            tracked: None,
            own_events: 0,
        }
    }

    /// A fresh overlay instance: the gate is CLOSED until its own report arrives.
    fn begin(
        &mut self,
        generation: u64,
        hosting_id: &str,
        anchor: (f64, f64),
        avatar_screen: (f64, f64),
        box_size: (f64, f64),
        target_focused: bool,
    ) {
        self.generation = generation;
        self.hosting_id = Some(hosting_id.to_string());
        self.anchor = anchor;
        self.avatar_screen = avatar_screen;
        self.box_size = box_size;
        self.gate = ShowGate {
            generation,
            painted: false,
            report: None,
        };
        self.target_focused = target_focused;
        self.overlay_focused = false;
        self.tracked = None;
        self.own_events = 0;
    }

    /// A reused window: keep its paint evidence, retarget it at the new arrival.
    fn retarget(
        &mut self,
        hosting_id: &str,
        anchor: (f64, f64),
        avatar_screen: (f64, f64),
        box_size: (f64, f64),
        target_focused: bool,
    ) {
        let label_changed = self.hosting_id.as_deref() != Some(hosting_id);
        self.hosting_id = Some(hosting_id.to_string());
        self.anchor = anchor;
        self.avatar_screen = avatar_screen;
        self.box_size = box_size;
        self.target_focused = target_focused;
        self.overlay_focused = false;
        if label_changed {
            // The old target's handler stays installed but is inert (its label no
            // longer matches); the new target needs its own subscription.
            self.tracked = None;
        }
    }

    /// Should the window be VISIBLE? Painted + present, and either the target or
    /// the overlay itself is frontmost.
    ///
    /// The overlay's own focus is EXCLUDED from the covering test: clicking the
    /// surface to type a turn raises the overlay's `Focused(true)` and the
    /// target's `Focused(false)`, and that must not read as "the target was
    /// covered" — otherwise AC-2's interactivity and AC-5's hiding are mutually
    /// unsatisfiable.
    fn visible(&self) -> bool {
        self.generation != 0
            && self.gate.open()
            && (self.target_focused || self.overlay_focused)
    }

    fn reset(&mut self) {
        *self = Self::new();
    }
}

static RUNTIME: Mutex<OverlayRuntime> = Mutex::new(OverlayRuntime::new());

/// A poisoned lock must never take down the app — recover the guard.
fn runtime() -> MutexGuard<'static, OverlayRuntime> {
    RUNTIME
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

// ── The window seam ──────────────────────────────────────────────────────────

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
    /// reading is taken from; a REUSED window does not receive the hook (it was
    /// built by the earlier call that already owned one).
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

    /// The LIVE overlay window with the generation the host stamped, or `None`.
    pub fn live(app: &AppHandle, generation: u64) -> Option<Self> {
        let window = app.get_webview_window(OVERLAY_WINDOW_LABEL)?;
        Some(Self { window, generation })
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
        // Created hidden; the show gate is the visibility half of the lifecycle.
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
    /// The follow leg calls this once per coalesced target event with a FRESH
    /// geometry read; nothing here memoizes a position.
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

// ── The host-side lifecycle ──────────────────────────────────────────────────

/// The monitor work area of `target` (physical px), for the screen clamp.
fn work_area(target: &WebviewWindow) -> Option<WorkArea> {
    let monitor = target.current_monitor().ok().flatten()?;
    let area = monitor.work_area();
    Some(WorkArea {
        origin: (area.position.x as f64, area.position.y as f64),
        size: (area.size.width as f64, area.size.height as f64),
    })
}

/// Re-address the arrival: the SHIPPED `companion-teleport` event, emitted
/// GLOBALLY with `toWindow: OVERLAY_WINDOW_LABEL` and the avatar's seat.
///
/// Global, never `emit_to_window`: the window the user was in must observe a
/// non-matching `toWindow` to run its leave branch (`FredoCompanion.tsx`), or two
/// companions render during the arrival.
pub fn announce_arrival(app: &AppHandle, seat: (f64, f64)) {
    let bus = app.state::<EventBus>();
    bus.emit_global(
        COMPANION_TELEPORT_EVENT,
        &CompanionTeleportPayload {
            to_window: OVERLAY_WINDOW_LABEL.to_string(),
            x: seat.0,
            y: seat.1,
        },
    );
    tracing::info!(
        target: TRACE_TARGET,
        hosting = OVERLAY_WINDOW_LABEL,
        x = seat.0,
        y = seat.1,
        reason = "arrival",
        "re-addressed the arrival onto the companion overlay"
    );
}

/// The re-addressed arrival payload — the SHIPPED `companion-teleport` shape
/// (`{ toWindow, x, y }`), no new field.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CompanionTeleportPayload {
    to_window: String,
    x: f64,
    y: f64,
}

/// Draw the overlay over `hosting_id` for a teleport that landed at `seat`.
///
/// `seat` is the requested landing point in the TARGET window's client-local
/// coordinates (the teleport's `anchorX`/`anchorY`). The window is placed at
/// `avatarScreenTopLeft − ARRIVAL_SEAT`, screen-clamped — NEVER at the
/// target-local anchor (that double-offsets). Creates the window on demand and
/// is idempotent per hosting label.
pub fn show_over_target(app: &AppHandle, hosting_id: &str, seat: (f64, f64)) -> Result<()> {
    let label = hosting_id.trim();
    if label.is_empty() {
        bail!("a teleport with no hosting label cannot be drawn over");
    }
    let rect = hosting_screen_rect(app.clone(), label.to_string())
        .ok_or_else(|| anyhow!("the target window {label} has no live client rect"))?;
    let Some(target) = app.get_webview_window(label) else {
        bail!("the target window {label} is gone");
    };

    let scale = target.scale_factor().unwrap_or(1.0);
    // The avatar's screen point = the target's client origin + the requested
    // anchor (target-local, logical) × the target's scale factor.
    let avatar_screen = (rect.x + seat.0 * scale, rect.y + seat.1 * scale);
    let box_size = OVERLAY_FLOOR_SIZE;
    let origin = window_origin(
        avatar_screen,
        box_size,
        avatar_seat(box_size.1),
        scale,
        work_area(&target),
    );
    let target_focused = target.is_focused().unwrap_or(false);

    let overlay = CompanionOverlay::create_on_demand(
        app, origin.0, origin.1, box_size.0, box_size.1,
    )?;
    let generation = overlay.generation();

    let fresh = {
        let mut runtime = runtime();
        if runtime.generation == generation {
            runtime.retarget(label, seat, avatar_screen, box_size, target_focused);
            false
        } else {
            runtime.begin(generation, label, seat, avatar_screen, box_size, target_focused);
            true
        }
    };

    if !fresh {
        // A reused window is not repositioned by the builder.
        overlay.position(origin.0, origin.1)?;
        overlay.resize(box_size.0, box_size.1)?;
    }

    subscribe_overlay_events(app, generation);
    retrack(app)?;
    if fresh {
        arm_watchdog(generation);
    }

    tracing::info!(
        target: TRACE_TARGET,
        hosting = label,
        generation,
        x = origin.0,
        y = origin.1,
        width = box_size.0,
        height = box_size.1,
        reason = "arrival",
        "created the companion overlay for the teleport"
    );

    // A fresh window's gate is closed until its own report arrives (no flash); a
    // reused window may already be painted.
    let visible = runtime().visible();
    if visible {
        if let Err(error) = overlay.show() {
            tracing::warn!(
                target: TRACE_TARGET,
                hosting = label,
                generation,
                error = %error,
                "the companion overlay could not be shown on arrival"
            );
        } else {
            tracing::info!(
                target: TRACE_TARGET,
                hosting = label,
                generation,
                reason = "arrival",
                "showed the companion overlay"
            );
        }
    }
    Ok(())
}

/// Install the follow subscription on the TARGET window, once per
/// `(label, generation)`.
///
/// `Moved`/`Resized`/`ScaleFactorChanged` coalesce to a trailing edge of
/// [`RETRACK_COALESCE_MS`]; one geometry read and one position write per tick.
/// `Focused(bool)` is the covering test's signal (see
/// [`on_target_focus_changed`]).
pub fn retrack(app: &AppHandle) -> Result<()> {
    let (hosting, generation) = {
        let runtime = runtime();
        (runtime.hosting_id.clone(), runtime.generation)
    };
    let Some(label) = hosting else {
        return Ok(());
    };
    if generation == 0 {
        return Ok(());
    }
    {
        let mut runtime = runtime();
        if runtime.tracked.as_ref() == Some(&(label.clone(), generation)) {
            return Ok(());
        }
        runtime.tracked = Some((label.clone(), generation));
    }

    let Some(target) = app.get_webview_window(&label) else {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            "the follow subscription could not find its target"
        );
        return Ok(());
    };

    let handle = app.clone();
    let tracked = label.clone();
    target.on_window_event(move |event| match event {
        tauri::WindowEvent::Moved(_)
        | tauri::WindowEvent::Resized(_)
        | tauri::WindowEvent::ScaleFactorChanged { .. } => {
            schedule_retrack(handle.clone());
        }
        tauri::WindowEvent::Focused(focused) => {
            on_target_focus_changed(&handle, &tracked, *focused);
        }
        _ => {}
    });
    Ok(())
}

/// Coalesce a follow tick: one pending task per trailing-edge window, then ONE
/// fresh geometry read + ONE position write.
fn schedule_retrack(app: AppHandle) {
    if RETRACK_PENDING.swap(true, Ordering::SeqCst) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(RETRACK_COALESCE_MS)).await;
        RETRACK_PENDING.store(false, Ordering::SeqCst);
        if let Err(error) = retrack_once(&app) {
            tracing::warn!(
                target: TRACE_TARGET,
                error = %error,
                "the companion overlay follow tick failed"
            );
        }
    });
}

/// One follow tick: re-read the target's rect and re-apply the window ORIGIN.
///
/// Size is NOT re-derived from the target — the box is the surface's reported
/// painted content ([`apply_surface_report`]).
fn retrack_once(app: &AppHandle) -> Result<()> {
    let (hosting, anchor, box_size, generation) = {
        let runtime = runtime();
        (
            runtime.hosting_id.clone(),
            runtime.anchor,
            runtime.box_size,
            runtime.generation,
        )
    };
    let Some(label) = hosting else {
        return Ok(());
    };
    if generation == 0 {
        return Ok(());
    }
    let Some(target) = app.get_webview_window(&label) else {
        return Ok(());
    };
    let Some(overlay) = CompanionOverlay::live(app, generation) else {
        return Ok(());
    };

    let rect = hosting_screen_rect(app.clone(), label.clone())
        .ok_or_else(|| anyhow!("the target window {label} has no live client rect"))?;
    let scale = target.scale_factor().unwrap_or(1.0);
    let avatar_screen = (rect.x + anchor.0 * scale, rect.y + anchor.1 * scale);
    let origin = window_origin(
        avatar_screen,
        box_size,
        avatar_seat(box_size.1),
        scale,
        work_area(&target),
    );

    {
        let mut runtime = runtime();
        if runtime.generation != generation {
            // The overlay was closed while the tick was in flight.
            return Ok(());
        }
        runtime.avatar_screen = avatar_screen;
    }
    overlay.position(origin.0, origin.1)?;
    tracing::info!(
        target: TRACE_TARGET,
        hosting = %label,
        generation,
        x = origin.0,
        y = origin.1,
        reason = "follow",
        "positioned the companion overlay over its target"
    );
    Ok(())
}

/// Apply the surface's layout/presence report (the ONE webview-facing command's
/// body).
///
/// A report carrying a generation other than the live overlay's is REFUSED: a
/// `warn!` line, the show gate stays closed and the window is not resized. The
/// accepted report sizes the window to the measured painted box (clamped to
/// `[floor, ceiling]` and the target's work area), re-derives the origin so the
/// avatar stays put, and hides/shows the window on `present` + the focus rule.
pub fn apply_surface_report(
    app: &AppHandle,
    generation: u64,
    width: f64,
    height: f64,
    present: bool,
) {
    let (hosting, avatar_screen, previous_visible, previous_box) = {
        let mut runtime = runtime();
        let report = SurfaceReport {
            width,
            height,
            present,
        };
        if runtime.gate.apply_report(generation, report) == ReportDecision::StaleGeneration {
            let current = runtime.generation;
            drop(runtime);
            tracing::warn!(
                target: TRACE_TARGET,
                generation,
                current,
                reason = "stale-generation",
                "refused a stale companion overlay report (the show gate stays closed)"
            );
            return;
        }
        (
            runtime.hosting_id.clone(),
            runtime.avatar_screen,
            runtime.visible(),
            runtime.box_size,
        )
    };
    let Some(label) = hosting else {
        return;
    };
    let Some(overlay) = CompanionOverlay::live(app, generation) else {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            reason = "no-window",
            "a surface reported for an overlay window that is not live"
        );
        return;
    };

    let target = app.get_webview_window(&label);
    let scale = target
        .as_ref()
        .and_then(|window| window.scale_factor().ok())
        .unwrap_or(1.0);
    let work = target.as_ref().and_then(work_area);
    let box_size = clamp_box(width, height, work, scale);
    let origin = window_origin(
        avatar_screen,
        box_size,
        avatar_seat(box_size.1),
        scale,
        work,
    );
    let overlay_focused = overlay.window().is_focused().unwrap_or(false);

    let (visible, changed_visibility) = {
        let mut runtime = runtime();
        if runtime.generation != generation {
            return;
        }
        runtime.box_size = box_size;
        runtime.overlay_focused = overlay_focused;
        (runtime.visible(), runtime.visible() != previous_visible)
    };

    if let Err(error) = overlay.resize(box_size.0, box_size.1) {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            error = %error,
            "the companion overlay could not be resized to its reported box"
        );
    }
    if let Err(error) = overlay.position(origin.0, origin.1) {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            error = %error,
            "the companion overlay could not be repositioned after a report"
        );
    }

    if box_size != previous_box {
        tracing::info!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            width = box_size.0,
            height = box_size.1,
            reason = "surface-report",
            "resized the companion overlay to its painted content"
        );
    }

    if changed_visibility {
        if visible {
            if let Err(error) = overlay.show() {
                tracing::warn!(
                    target: TRACE_TARGET,
                    hosting = %label,
                    generation,
                    error = %error,
                    "the companion overlay could not be shown after a report"
                );
            } else {
                tracing::info!(
                    target: TRACE_TARGET,
                    hosting = %label,
                    generation,
                    reason = "surface-report",
                    "showed the companion overlay"
                );
            }
        } else {
            let reason = if present {
                "target-lost-focus"
            } else {
                "auto-hidden"
            };
            if let Err(error) = overlay.hide() {
                tracing::warn!(
                    target: TRACE_TARGET,
                    hosting = %label,
                    generation,
                    error = %error,
                    "the companion overlay could not be hidden after a report"
                );
            } else {
                tracing::info!(
                    target: TRACE_TARGET,
                    hosting = %label,
                    generation,
                    reason,
                    "hid the companion overlay"
                );
            }
        }
    }
}

/// The covering test: the target lost (`focused == false`) or regained OS focus.
///
/// The overlay's OWN focus is excluded (`is_focused()` + the per-window focus
/// flag) — a click on the surface must not read as "the target was covered".
pub fn on_target_focus_changed(app: &AppHandle, hosting_id: &str, focused: bool) {
    let (generation, hosting, previous, visible) = {
        let mut runtime = runtime();
        if runtime.generation == 0 || runtime.hosting_id.as_deref() != Some(hosting_id) {
            // A superseded target's event must never hide a newer overlay.
            return;
        }
        let previous = runtime.visible();
        runtime.target_focused = focused;
        let overlay_focused = runtime.overlay_focused
            || app
                .get_webview_window(OVERLAY_WINDOW_LABEL)
                .and_then(|window| window.is_focused().ok())
                .unwrap_or(false);
        runtime.overlay_focused = overlay_focused;
        (
            runtime.generation,
            runtime.hosting_id.clone().unwrap_or_default(),
            previous,
            runtime.visible(),
        )
    };
    if visible == previous {
        return;
    }
    let Some(overlay) = CompanionOverlay::live(app, generation) else {
        return;
    };
    if visible {
        if let Err(error) = overlay.show() {
            tracing::warn!(
                target: TRACE_TARGET,
                hosting = %hosting,
                generation,
                error = %error,
                "the companion overlay could not be restored"
            );
        } else {
            tracing::info!(
                target: TRACE_TARGET,
                hosting = %hosting,
                generation,
                reason = "target-focused",
                "restored the companion overlay (the target is frontmost again)"
            );
        }
    } else if let Err(error) = overlay.hide() {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %hosting,
            generation,
            error = %error,
            "the companion overlay could not be hidden"
        );
    } else {
        tracing::info!(
            target: TRACE_TARGET,
            hosting = %hosting,
            generation,
            reason = "target-lost-focus",
            "hid the companion overlay (the target is not frontmost)"
        );
    }
}

/// Close the surface (the binding was lost / the target is gone).
///
/// Idempotent: no live window is a no-op. The runtime is reset FIRST, so a report
/// that arrives while the window is closing is refused as stale.
pub fn close_overlay(app: &AppHandle) {
    let (generation, hosting) = {
        let mut runtime = runtime();
        let generation = runtime.generation;
        let hosting = runtime.hosting_id.take();
        runtime.reset();
        (generation, hosting)
    };
    let Some(window) = app.get_webview_window(OVERLAY_WINDOW_LABEL) else {
        return;
    };
    if let Err(error) = window.close() {
        tracing::warn!(
            target: TRACE_TARGET,
            generation,
            error = %error,
            "the companion overlay could not be closed"
        );
        return;
    }
    tracing::info!(
        target: TRACE_TARGET,
        hosting = hosting.as_deref().unwrap_or("none"),
        generation,
        reason = "binding-lost",
        "closed the companion overlay"
    );
}

/// The overlay's own window events: maintain the per-window focus flag, keep the
/// surface visible while it holds focus, and reset the runtime when it is
/// destroyed.
fn subscribe_overlay_events(app: &AppHandle, generation: u64) {
    {
        let mut runtime = runtime();
        if runtime.own_events == generation {
            return;
        }
        runtime.own_events = generation;
    }
    let Some(overlay) = CompanionOverlay::live(app, generation) else {
        return;
    };
    let handle = app.clone();
    overlay.window().on_window_event(move |event| match event {
        tauri::WindowEvent::Focused(focused) => {
            let (visible, changed, hosting) = {
                let mut runtime = runtime();
                if runtime.generation != generation {
                    return;
                }
                let previous = runtime.visible();
                runtime.overlay_focused = *focused;
                (
                    runtime.visible(),
                    runtime.visible() != previous,
                    runtime.hosting_id.clone().unwrap_or_default(),
                )
            };
            if !changed {
                return;
            }
            let Some(overlay) = CompanionOverlay::live(&handle, generation) else {
                return;
            };
            if visible {
                if let Err(error) = overlay.show() {
                    tracing::warn!(
                        target: TRACE_TARGET,
                        hosting = %hosting,
                        generation,
                        error = %error,
                        "the companion overlay could not be kept visible while focused"
                    );
                } else {
                    tracing::info!(
                        target: TRACE_TARGET,
                        hosting = %hosting,
                        generation,
                        reason = "overlay-focused",
                        "kept the companion overlay visible while it holds focus"
                    );
                }
            } else if let Err(error) = overlay.hide() {
                tracing::warn!(
                    target: TRACE_TARGET,
                    hosting = %hosting,
                    generation,
                    error = %error,
                    "the companion overlay could not be hidden after losing focus"
                );
            } else {
                tracing::info!(
                    target: TRACE_TARGET,
                    hosting = %hosting,
                    generation,
                    reason = "overlay-blurred",
                    "hid the companion overlay (neither the target nor the overlay is frontmost)"
                );
            }
        }
        tauri::WindowEvent::Destroyed => {
            let hosting = {
                let mut runtime = runtime();
                if runtime.generation != generation {
                    return;
                }
                let hosting = runtime.hosting_id.take();
                runtime.reset();
                hosting
            };
            tracing::info!(
                target: TRACE_TARGET,
                hosting = hosting.as_deref().unwrap_or("none"),
                generation,
                reason = "destroyed",
                "the companion overlay window was destroyed"
            );
        }
        _ => {}
    });
}

/// The watchdog: say so when a fresh window's surface never reports.
///
/// "Hidden" ≠ "never painted" ≠ "hung" (G-584): a create line with no ready line
/// is a never-painted surface, and no line at all would read as a hang.
fn arm_watchdog(generation: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(REPORT_WATCHDOG).await;
        let (silent, hosting) = {
            let runtime = runtime();
            (
                runtime.generation == generation && !runtime.gate.painted,
                runtime.hosting_id.clone().unwrap_or_default(),
            )
        };
        if silent {
            tracing::warn!(
                target: TRACE_TARGET,
                hosting = %hosting,
                generation,
                reason = "watchdog",
                "the companion overlay surface never reported; the show gate stays closed (hidden, not hung)"
            );
        }
    });
}

// ── The ONE webview-facing command ───────────────────────────────────────────

/// The overlay surface's paint gate AND layout/presence report (Spec #3383).
///
/// The surface reports (i) that its bundle has mounted and painted — the host
/// refuses to show an unpainted window — and (ii) its measured painted box plus
/// whether it is present (`present: false` is the `auto-hidden` state, on which
/// the host hides the window with the surface). The host decides visibility; this
/// command never shows or hides anything itself.
///
/// Granted ONLY to the `companion-overlay` class
/// (`capabilities/overlay-commands.json`), never to a built-in window.
#[tauri::command]
pub fn companion_overlay_ready(
    app: AppHandle,
    generation: u64,
    width: f64,
    height: f64,
    present: bool,
) {
    apply_surface_report(&app, generation, width, height, present);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(width: f64, height: f64, present: bool) -> SurfaceReport {
        SurfaceReport {
            width,
            height,
            present,
        }
    }

    /// F-34 / ST-3's stale-generation unit test: a report carrying a generation
    /// other than the live window's is REFUSED (the gate stays closed and the box
    /// is not adopted) while the CURRENT generation is ACCEPTED and opens it.
    /// The non-vacuity close is the accepted half — a gate that refuses
    /// everything would pass the stale half alone.
    #[test]
    fn a_stale_generation_report_is_refused_and_the_current_one_opens_the_gate() {
        let mut gate = ShowGate {
            generation: 7,
            ..ShowGate::new()
        };
        assert!(!gate.open(), "a fresh gate is closed");

        // A superseded instance's report is refused, and changes nothing.
        assert_eq!(
            gate.apply_report(6, report(416.0, 314.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open(), "a stale report must not open the gate");
        assert_eq!(
            gate.report, None,
            "a stale report must not be adopted (the window is not re-sized)"
        );

        // A FUTURE generation is not the current one either.
        assert_eq!(
            gate.apply_report(8, report(416.0, 314.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open());
        assert_eq!(gate.report, None);

        // No overlay (generation 0) accepts no report.
        assert_eq!(
            gate.apply_report(0, report(416.0, 314.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open());
        assert_eq!(gate.report, None);

        // Non-vacuity: the CURRENT generation IS accepted and opens the gate.
        assert_eq!(
            gate.apply_report(7, report(416.0, 314.0, true)),
            ReportDecision::Accepted
        );
        assert!(
            gate.open(),
            "the current generation's report must open the gate"
        );
        assert_eq!(
            gate.report.map(|adopted| (adopted.width, adopted.height)),
            Some((416.0, 314.0)),
            "the current report's box is adopted"
        );

        // present:false keeps the gate painted but the window must hide.
        assert_eq!(
            gate.apply_report(7, report(416.0, 314.0, false)),
            ReportDecision::Accepted
        );
        assert!(!gate.open(), "present:false (auto-hidden) hides the window");
    }

    /// The ST-1 probe leg (f) discriminator: the window origin is
    /// `avatarScreenTopLeft − seat`, never `rect.origin + anchor`.
    #[test]
    fn the_window_origin_is_avatar_top_left_minus_the_seat() {
        // Target at (80, 80), anchor (120, 80), scale 1.0. `rect.origin + anchor`
        // would read (200, 160) — the double offset the probe rejects.
        let rect = (80.0, 80.0);
        let anchor = (120.0, 80.0);
        let avatar_screen = (rect.0 + anchor.0, rect.1 + anchor.1);
        let seat = avatar_seat(OVERLAY_FLOOR_SIZE.1);
        assert_eq!(seat, ARRIVAL_SEAT);

        let origin = window_origin(avatar_screen, OVERLAY_FLOOR_SIZE, seat, 1.0, None);
        assert_eq!(origin, (192.0, 152.0));
        assert_ne!(
            origin,
            (200.0, 160.0),
            "rect.origin + anchor is the double offset the probe rejects"
        );
        // The avatar lands exactly on the requested anchor.
        assert_eq!(
            (origin.0 + seat.0, origin.1 + seat.1),
            avatar_screen,
            "the avatar's seat must land on the requested anchor"
        );

        // Scale 2.0: the avatar's screen point is physical, the origin logical.
        let avatar_screen = (80.0 + 120.0 * 2.0, 80.0 + 80.0 * 2.0);
        let origin = window_origin(avatar_screen, OVERLAY_FLOOR_SIZE, seat, 2.0, None);
        assert_eq!(origin, (152.0, 112.0));
        assert_eq!(
            (
                origin.0 * 2.0 + seat.0 * 2.0,
                origin.1 * 2.0 + seat.1 * 2.0
            ),
            avatar_screen
        );
    }

    /// The box follows the surface's PAINTED content: never below the resting
    /// box, never at (or beyond) the declared ceiling, and bounded by the
    /// target's work area.
    #[test]
    fn the_box_follows_the_reported_content_between_the_floor_and_the_ceiling() {
        assert_eq!(clamp_box(96.0, 116.0, None, 1.0), (96.0, 116.0));
        assert_eq!(clamp_box(416.0, 314.0, None, 1.0), (416.0, 314.0));
        // Never smaller than the resting box, never larger than the ceiling.
        assert_eq!(clamp_box(10.0, 10.0, None, 1.0), OVERLAY_FLOOR_SIZE);
        assert_eq!(clamp_box(900.0, 900.0, None, 1.0), OVERLAY_CEILING_SIZE);

        // The target's work area bounds it further...
        let work = WorkArea {
            origin: (0.0, 0.0),
            size: (300.0, 200.0),
        };
        assert_eq!(clamp_box(416.0, 314.0, Some(work), 1.0), (300.0, 200.0));
        // ... but never below the floor.
        let tiny = WorkArea {
            origin: (0.0, 0.0),
            size: (40.0, 40.0),
        };
        assert_eq!(clamp_box(416.0, 314.0, Some(tiny), 1.0), OVERLAY_FLOOR_SIZE);
    }

    /// The origin is clamped so the whole box stays inside the work area.
    #[test]
    fn the_origin_is_clamped_inside_the_work_area() {
        let work = WorkArea {
            origin: (0.0, 0.0),
            size: (1920.0, 1080.0),
        };
        let seat = avatar_seat(OVERLAY_FLOOR_SIZE.1);

        // Past the right/bottom edge: the box stays fully on screen.
        let origin = window_origin((5000.0, 5000.0), OVERLAY_FLOOR_SIZE, seat, 1.0, Some(work));
        assert_eq!(origin, (1920.0 - 96.0, 1080.0 - 116.0));

        // Past the top/left edge.
        let origin = window_origin((-500.0, -500.0), OVERLAY_FLOOR_SIZE, seat, 1.0, Some(work));
        assert_eq!(origin, (0.0, 0.0));

        // A second display left of the primary (negative origin).
        let left = WorkArea {
            origin: (-1920.0, 0.0),
            size: (1920.0, 1080.0),
        };
        let origin = window_origin((-2000.0, 100.0), OVERLAY_FLOOR_SIZE, seat, 1.0, Some(left));
        assert_eq!(origin.0, -1920.0);
    }

    /// The overlay's own focus is EXCLUDED from the covering test, and a
    /// never-painted / auto-hidden / absent surface is never visible.
    #[test]
    fn the_visibility_rule_keeps_the_surface_while_it_holds_focus() {
        let mut runtime = OverlayRuntime::new();
        runtime.generation = 3;
        runtime.gate = ShowGate {
            generation: 3,
            painted: true,
            report: Some(report(96.0, 116.0, true)),
        };
        runtime.target_focused = false;
        runtime.overlay_focused = false;
        assert!(
            !runtime.visible(),
            "a covered target with nothing focused hides the surface"
        );

        runtime.overlay_focused = true;
        assert!(
            runtime.visible(),
            "the surface stays while IT holds focus (the exclusion)"
        );

        runtime.overlay_focused = false;
        runtime.target_focused = true;
        assert!(
            runtime.visible(),
            "the surface shows while the target is frontmost"
        );

        runtime.gate.painted = false;
        assert!(!runtime.visible(), "an unpainted surface is never shown");

        runtime.gate.painted = true;
        runtime.gate.report = Some(report(96.0, 116.0, false));
        assert!(
            !runtime.visible(),
            "auto-hidden (present:false) hides the window"
        );

        runtime.gate.report = Some(report(96.0, 116.0, true));
        runtime.generation = 0;
        assert!(!runtime.visible(), "no overlay is never visible");
    }
}

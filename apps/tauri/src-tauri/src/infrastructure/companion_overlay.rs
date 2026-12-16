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
//! | [`show_over_target`] | the placement: create/reuse, position at `avatarTopLeft − seat`, install the follow subscription |
//! | [`run_arrival`] | the async arrival (Spec #3383 ST-3R): create hidden, bounded rect wait, position/size, gate-driven show |
//! | [`retrack`] | the follow subscription (`Moved`/`Resized`/`ScaleFactorChanged`, coalesced ≤16 ms) |
//! | `apply_surface_report` | the surface's paint gate + measured box + presence + the ONE arrival announcement |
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
//! [`overlay_route`] is a `WebviewUrl::App` path carrying the instance's
//! `generation` in the query, so the overlay loads the host bundle at the host
//! origin (and the host CSP) and its surface can report under the generation the
//! host stamped. Nothing of Fredo's is ever injected into the third-party
//! document, and the overlay is never built with `WebviewUrl::External` (the
//! installed-app tier's counter-example lives in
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
//! transition would read as a hang. This is ENFORCED by the module's
//! `every_lifecycle_transition_logs_at_info_or_warn` source-scan pin, not merely
//! documented.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use tauri::ipc::{CommandArg, CommandItem, InvokeBody, InvokeError};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::Notify;

use crate::applications::screenshot::target::hosting_screen_rect;
use crate::infrastructure::comm::bus::EventBus;

/// The ONE window label of the companion overlay surface.
///
/// Single source: the window is built with it here and ST-2's ACL guard imports
/// it, so the constant the window carries and the constant the capability audit
/// asserts are the same value (G-494). Never duplicate the literal.
pub const OVERLAY_WINDOW_LABEL: &str = "companion-overlay";

/// The overlay's route inside Fredo's own bundle (`WebviewUrl::App`), carrying
/// the instance's `generation` so the surface can report under it.
///
/// The generation is the ONE carrier the report command needs: the window is
/// built with it, the surface reads it from `location.search`, and a report
/// carrying any other generation is refused (the stale-generation gate).
fn overlay_route(generation: u64) -> String {
    format!("index.html?view=overlay&generation={generation}")
}

/// The `tracing` target every line from this module carries.
pub const TRACE_TARGET: &str = "fredo::companion_overlay";

/// The shipped global teleport event name (`companion-teleport`) — re-addressed,
/// never a new event.
const COMPANION_TELEPORT_EVENT: &str = "companion-teleport";

/// The shipped 8 px gutter (`REPLY_MARGIN`).
const OVERLAY_GUTTER: f64 = 8.0;

/// The shipped overlay avatar's height — the 1:1 80 × 80 box (`AVATAR_SM`).
const OVERLAY_AVATAR_HEIGHT: f64 = 80.0;

/// The resting (floor) box the window is created at: the stacked column's
/// avatar + 2 × the 8 px `REPLY_MARGIN` gutter = 96 × 96 (no reply, no composer).
const OVERLAY_FLOOR_SIZE: (f64, f64) = (
    OVERLAY_AVATAR_HEIGHT + 2.0 * OVERLAY_GUTTER,
    OVERLAY_AVATAR_HEIGHT + 2.0 * OVERLAY_GUTTER,
);

/// The declared worst-case ceiling, derived from the stacked union:
/// `REPLY_MAX_W` 560 + 2 × 8 wide; height `8 + 22 + 120 + 80 + 14 + 188 + 8` = 440
/// (gutter + reply offset + reply + avatar + composer facing offset + max composer
/// with ticker + gutter). A box FIXED at this ceiling is refused: a 576 × 440
/// transparent window resting over a third-party app blocks every click in that
/// rectangle.
const OVERLAY_CEILING_SIZE: (f64, f64) = (576.0, 440.0);

/// The avatar's seat inside the overlay's client box at the FLOOR (no reply part):
/// the stacked column's top-left gutter cell `(REPLY_MARGIN, REPLY_MARGIN)`. The
/// surface REPORTS its actual seat (`avatarSeatX`/`avatarSeatY`); this floor cell is
/// the fallback before the first report and the re-addressed arrival payload's
/// window-local seat.
const fn avatar_seat() -> (f64, f64) {
    (OVERLAY_GUTTER, OVERLAY_GUTTER)
}

/// The arrival seat = the floor cell `(8, 8)` at the 96 × 96 floor box. The
/// re-addressed arrival payload carries THIS point (window-local), so the window
/// origin is derived backwards from where the avatar must land.
pub const ARRIVAL_SEAT: (f64, f64) = avatar_seat();

/// The trailing-edge coalescing window for the follow tick (≤16 ms, plan §E.5).
const RETRACK_COALESCE_MS: u64 = 16;

/// How long the surface may stay silent before the show gate's watchdog says so.
const REPORT_WATCHDOG: Duration = Duration::from_secs(3);

/// How long a requested focus activation may stay unconfirmed before the
/// handshake guard gives up and re-evaluates visibility (Spec #3383 ST-3R-9).
///
/// The target's `Focused(false)` is dispatched synchronously before the overlay's
/// `WM_SETFOCUS`, so the covering test must tolerate a brief in-flight window —
/// bounded, so a failed focus can never pin the surface visible.
const FOCUS_INTENT_TIMEOUT: Duration = Duration::from_millis(250);

/// The bounded startup wait for the target's client rect (Spec #3383 ST-3R-2).
///
/// `installed_app_open` returns after `WebviewWindowBuilder::build()`, before the
/// window's client rect is readable (measured ~1 s later), so the arrival's rect
/// read is retried. It is NOT a polling loop for tracking: the follow leg stays
/// event-driven (one read + one write per coalesced event).
const RECT_WAIT_BOUND_SECS: f64 = 2.0;
/// One poll slice of the bounded startup wait.
const RECT_POLL: Duration = Duration::from_millis(50);

/// Is the bounded startup rect wait still allowed at `elapsed` seconds?
///
/// Pure, so the bound is unit-pinned: the wait is allowed strictly BELOW
/// [`RECT_WAIT_BOUND_SECS`] (a non-finite or negative reading is refused — a
/// clock that cannot answer must not extend the wait).
fn rect_wait_allows(elapsed: f64) -> bool {
    elapsed.is_finite() && (0.0..RECT_WAIT_BOUND_SECS).contains(&elapsed)
}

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

/// The RENDERED facts the overlay surface reports for the Tester's readings
/// (Spec #3383 observability follow-up).
///
/// The MCP bridge cannot reach a runtime-created webview, so the surface reports
/// what it actually RENDERED and the host logs it on the report line
/// (`telemetry_logs` is the Tester's channel). These values are OBSERVABILITY
/// ONLY — the show gate ignores every one of them — and every field is
/// optional/defaulted, so a partial report is still a valid report and a missing
/// block is simply `None`.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OverlayRenderedFacts {
    /// `getComputedStyle(document.body).backgroundColor` — must be transparent
    /// (`rgba(0, 0, 0, 0)`) so the third-party app shows through.
    pub body_background: Option<String>,
    /// The `--body-bg` token on `documentElement` — must stay NON-EMPTY so the
    /// cards' `bg.surface` / `accent.border` tokens still resolve.
    pub body_bg_token: Option<String>,
    /// The `.fredo-companion-avatar` bounding rect, when it is mounted.
    pub avatar_rect: Option<OverlayAvatarRect>,
    /// Does the composer render the region / screen-scope control?
    pub region_control: Option<bool>,
    /// Does the composer render the hold-to-speak (mic) affordance?
    pub mic_control: Option<bool>,
    /// Is an order confirmation rendered?
    pub order_confirm: Option<bool>,
    /// The reply surface's text length (`0` when nothing is on it).
    pub reply_text_length: Option<u32>,
    /// The FOCUSED element's stable name (its `data-testid`, else its `role`,
    /// else its tag), or `None` when nothing is focused (Spec #3383
    /// observability follow-up — the round-7 instrument's "is the textarea the
    /// focused element?" question).
    pub active_element: Option<String>,
}

impl OverlayRenderedFacts {
    /// One compact `KEY=value; …` summary for the report line.
    ///
    /// The Tester reads `telemetry_logs`; a value the surface did not report
    /// renders as `none` (never an empty string that could read as a measured
    /// zero, and never a zeroed avatar rect).
    fn log_summary(&self) -> String {
        let text = |value: Option<&str>| value.unwrap_or("none").to_string();
        let flag =
            |value: Option<bool>| value.map_or_else(|| "none".to_string(), |v| v.to_string());
        let avatar = self.avatar_rect.map_or_else(
            || "none".to_string(),
            |rect| {
                format!(
                    "{:.1},{:.1},{:.1},{:.1}",
                    rect.x, rect.y, rect.width, rect.height
                )
            },
        );
        format!(
            "bodyBackground={}; bodyBgToken={}; avatar={}; regionControl={}; micControl={}; \
             orderConfirm={}; replyTextLength={}; activeElement={}",
            text(self.body_background.as_deref()),
            text(self.body_bg_token.as_deref()),
            avatar,
            flag(self.region_control),
            flag(self.mic_control),
            flag(self.order_confirm),
            self.reply_text_length
                .map_or_else(|| "none".to_string(), |value| value.to_string()),
            text(self.active_element.as_deref()),
        )
    }
}

/// The avatar's bounding rect as the surface measured it (logical px).
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct OverlayAvatarRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// The rendered facts as ONE log value: the summary, or `none` when the report
/// carried no rendered block.
fn rendered_log(rendered: &Option<OverlayRenderedFacts>) -> String {
    rendered
        .as_ref()
        .map_or_else(|| "none".to_string(), OverlayRenderedFacts::log_summary)
}

/// The surface's layout/presence report: its measured painted box and whether
/// the surface is present (the `auto-hidden` state renders `null`).
#[derive(Clone, Copy, Debug, PartialEq)]
struct SurfaceReport {
    width: f64,
    height: f64,
    present: bool,
    /// The composer card is mounted (Spec #3383 ST-3R-9 — the focus edge).
    composer_open: bool,
    /// The avatar's seat inside the reported box (CSS px), REQUIRED on the wire
    /// (`avatarSeatX`/`avatarSeatY`). The origin is derived from THIS seat so the
    /// avatar's screen point stays fixed as the stacked box grows.
    avatar_seat: (f64, f64),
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

/// The arrival announcement state for the CURRENT instance (Spec #3383 ST-3R-3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum ArrivalState {
    /// Nothing is owed (none yet, or the owed announcement has been emitted).
    #[default]
    None,
    /// Owed to the FIRST accepted report — a fresh, not-yet-painted instance (the
    /// report proves its listener is armed).
    Deferred,
    /// Owed to the PLACEMENT, immediately after positioning — a reused,
    /// already-painted instance (its listener was armed by its earlier mount).
    Immediate,
}

/// What one report did to the live runtime (pure — no window handle).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct ReportOutcome {
    /// The report belonged to the current generation.
    accepted: bool,
    /// This was the FIRST accepted report for the generation (the paint evidence).
    first_paint: bool,
    /// This report owes the ONE re-addressed arrival announcement.
    announce: bool,
    /// This report is the USER's composer-open edge: the host should request OS
    /// focus (Spec #3383 ST-3R-9). Never true on the paint-gate report.
    focus_surface: bool,
}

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
    /// The avatar's seat inside the reported box (CSS px) — stored from the
    /// accepted surface report (`require`d wire fields) so the follow tick derives
    /// the origin from the REPORTED seat; the floor cell before the first report.
    reported_seat: (f64, f64),
    /// The show gate for `generation`.
    gate: ShowGate,
    /// The re-addressed arrival is still OWED for this instance (Spec #3383 ST-3R-3).
    ///
    /// A FRESH overlay owes it until the first accepted report (the proof its
    /// `companion-teleport` listener is armed); a REUSED, already-painted overlay
    /// owes it to the placement, immediately after positioning. Emitted at most
    /// once per arrival.
    arrival: ArrivalState,
    /// The composer's last reported open state (`None` = no report since the last
    /// placement). The FOCUS EDGE is the `Some(false) → true` transition only, so
    /// a placement can never produce it (Spec #3383 ST-3R-9).
    composer_open: Option<bool>,
    /// A focus activation is in flight: the covering test must not hide the
    /// surface until it is confirmed (or the bounded watchdog gives up).
    focus_intent: bool,
    /// The target holds OS focus.
    target_focused: bool,
    /// The overlay itself holds OS focus (the per-window focus flag).
    overlay_focused: bool,
    /// The `(label, generation)` whose target subscription is installed.
    tracked: Option<(String, u64)>,
    /// The generation whose OWN window events are subscribed.
    own_events: u64,
    /// The bounded rect wait's wake signal, armed once per target label.
    ///
    /// The handler lives on the TARGET window, so it outlives an overlay instance
    /// and is preserved across [`OverlayRuntime::reset`].
    rect_wake: Option<(String, Arc<Notify>)>,
}

impl OverlayRuntime {
    const fn new() -> Self {
        Self {
            generation: 0,
            hosting_id: None,
            anchor: (0.0, 0.0),
            avatar_screen: (0.0, 0.0),
            box_size: OVERLAY_FLOOR_SIZE,
            reported_seat: avatar_seat(),
            gate: ShowGate::new(),
            arrival: ArrivalState::None,
            composer_open: None,
            focus_intent: false,
            target_focused: false,
            overlay_focused: false,
            tracked: None,
            own_events: 0,
            rect_wake: None,
        }
    }

    /// A fresh overlay instance: the gate is CLOSED until its own report arrives,
    /// and the arrival is owed to that first report.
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
        self.reported_seat = avatar_seat();
        self.gate = ShowGate {
            generation,
            painted: false,
            report: None,
        };
        self.arrival = ArrivalState::Deferred;
        // A placement resets the remembered composer state: its first report can
        // never read as the user's open edge (ST-3R-9).
        self.composer_open = None;
        self.focus_intent = false;
        self.target_focused = target_focused;
        self.overlay_focused = false;
        self.tracked = None;
        self.own_events = 0;
    }

    /// A reused window: keep its paint evidence, retarget it at the new arrival.
    ///
    /// The new arrival is owed too: a painted, armed overlay announces it
    /// immediately after positioning; an unpainted one announces on its first
    /// accepted report.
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
        self.reported_seat = avatar_seat();
        self.arrival = if self.gate.painted {
            ArrivalState::Immediate
        } else {
            ArrivalState::Deferred
        };
        // Same rule as `begin`: a placement's first report is never the user's
        // composer-open edge (ST-3R-9).
        self.composer_open = None;
        self.focus_intent = false;
        self.target_focused = target_focused;
        self.overlay_focused = false;
        if label_changed {
            // The old target's handler stays installed but is inert (its label no
            // longer matches); the new target needs its own subscription.
            self.tracked = None;
        }
    }

    /// The SECOND phase of an arrival already begun: update the geometry only.
    ///
    /// The placement must never re-arm an arrival the report path already
    /// consumed (a surface that reported during the bounded rect wait would
    /// otherwise be announced twice).
    fn reposition(
        &mut self,
        hosting_id: &str,
        anchor: (f64, f64),
        avatar_screen: (f64, f64),
        box_size: (f64, f64),
        target_focused: bool,
    ) {
        self.hosting_id = Some(hosting_id.to_string());
        self.anchor = anchor;
        self.avatar_screen = avatar_screen;
        self.box_size = box_size;
        self.reported_seat = avatar_seat();
        self.target_focused = target_focused;
    }

    /// Take the arrival owed to the FIRST ACCEPTED REPORT (a fresh instance).
    fn take_arrival(&mut self) -> bool {
        if self.arrival == ArrivalState::Deferred {
            self.arrival = ArrivalState::None;
            return true;
        }
        false
    }

    /// Take the arrival owed to the PLACEMENT (a reused, already-painted instance).
    fn take_immediate_arrival(&mut self) -> bool {
        if self.arrival == ArrivalState::Immediate {
            self.arrival = ArrivalState::None;
            return true;
        }
        false
    }

    /// Apply one surface report: the gate decision, the ONE arrival announcement
    /// it may owe, whether it is the first paint, and the USER's composer-open
    /// focus edge (Spec #3383 ST-3R-9). Pure (no window handle), so the handshake
    /// and the focus edge are unit-pinned.
    fn apply_report(&mut self, generation: u64, report: SurfaceReport) -> ReportOutcome {
        let was_painted = self.gate.painted;
        if self.gate.apply_report(generation, report) == ReportDecision::StaleGeneration {
            return ReportOutcome {
                accepted: false,
                first_paint: false,
                announce: false,
                focus_surface: false,
            };
        }
        self.reported_seat = report.avatar_seat;
        let announce = self.take_arrival();
        let first_paint = !was_painted;
        // The focus edge is the USER's composer-open transition on an
        // ALREADY-PAINTED surface: the paint-gate report cannot produce it (the
        // composer mounts only on a click), a placement leaves the remembered
        // state `None`, and a repeated open never re-fires.
        let focus_surface =
            report.composer_open && self.composer_open == Some(false) && !first_paint;
        self.composer_open = Some(report.composer_open);
        ReportOutcome {
            accepted: true,
            first_paint,
            announce,
            focus_surface,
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
        // The rect wake's handler lives on the TARGET window and outlives this
        // overlay instance, so it survives the reset (a repeat teleport to the
        // same target reuses it instead of stacking handlers).
        let rect_wake = self.rect_wake.take();
        *self = Self::new();
        self.rect_wake = rect_wake;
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
            tracing::info!(
                target: TRACE_TARGET,
                label = OVERLAY_WINDOW_LABEL,
                generation,
                reason = "reuse",
                "reusing the live companion overlay window"
            );
            return Ok(Self { window, generation });
        }

        let generation = issue_generation();
        let mut builder = WebviewWindowBuilder::new(
            app,
            OVERLAY_WINDOW_LABEL,
            WebviewUrl::App(overlay_route(generation).into()),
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

        tracing::info!(
            target: TRACE_TARGET,
            label = OVERLAY_WINDOW_LABEL,
            generation,
            x,
            y,
            width,
            height,
            reason = "create",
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
        tracing::info!(target: TRACE_TARGET, generation = self.generation, x, y, reason = "position", "positioned the companion overlay");
        Ok(())
    }

    /// Resize the window to `width`/`height` (logical pixels).
    pub fn resize(&self, width: f64, height: f64) -> Result<()> {
        self.window
            .set_size(tauri::LogicalSize::new(width, height))
            .context("the companion overlay could not be resized")?;
        tracing::info!(
            target: TRACE_TARGET,
            generation = self.generation,
            width,
            height,
            reason = "resize",
            "resized the companion overlay"
        );
        Ok(())
    }

    /// Show the overlay (restore leg).
    pub fn show(&self) -> Result<()> {
        self.window
            .show()
            .context("the companion overlay could not be shown")?;
        tracing::info!(target: TRACE_TARGET, generation = self.generation, reason = "show", "showed the companion overlay");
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
        tracing::info!(target: TRACE_TARGET, generation = self.generation, reason = "hide", "hid the companion overlay");
        Ok(())
    }

    /// Ask the OS to focus the overlay window (Spec #3383 ST-3R-9).
    ///
    /// HOST-INTERNAL and called ONLY on the USER's composer-open edge: the overlay
    /// is created `focused(false)` and the show path must never steal focus (the
    /// ST-1 probe measured `show()` as non-activating). A user click opens the
    /// composer; that is the one transition allowed to request focus, so the
    /// composer's auto-focused textarea receives the keystrokes.
    pub fn focus(&self) -> Result<()> {
        self.window
            .set_focus()
            .context("the companion overlay could not take focus")?;
        tracing::info!(
            target: TRACE_TARGET,
            generation = self.generation,
            reason = "composer-focus",
            "focused the companion overlay for the composer"
        );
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

/// The bounded rect wait's wake signal for `label`: armed ONCE per target window,
/// so a target `Moved`/`Resized` shortens the wait instead of a full poll slice.
///
/// The handler stays installed for the window's life (Tauri has no unlisten); a
/// late event simply finds no waiter. The signal is stored in the runtime and
/// survives an overlay instance's reset.
fn rect_wake_for(app: &AppHandle, label: &str) -> Option<Arc<Notify>> {
    {
        let runtime = runtime();
        if let Some((armed, notify)) = &runtime.rect_wake {
            if armed == label {
                return Some(Arc::clone(notify));
            }
        }
    }
    let target = app.get_webview_window(label)?;
    let notify = Arc::new(Notify::new());
    let signal = Arc::clone(&notify);
    target.on_window_event(move |event| {
        if matches!(
            event,
            tauri::WindowEvent::Moved(_)
                | tauri::WindowEvent::Resized(_)
                | tauri::WindowEvent::ScaleFactorChanged { .. }
        ) {
            signal.notify_waiters();
        }
    });
    runtime().rect_wake = Some((label.to_string(), Arc::clone(&notify)));
    Some(notify)
}

/// The provisional placement used to CREATE the window before its target rect is
/// readable: the real geometry when the rect is already available, else a neutral
/// origin. The window is created hidden, so a provisional origin is never visible.
fn provisional_geometry(
    app: &AppHandle,
    label: &str,
    seat: (f64, f64),
) -> ((f64, f64), (f64, f64)) {
    if let Some(rect) = hosting_screen_rect(app.clone(), label.to_string()) {
        if let Some(target) = app.get_webview_window(label) {
            let scale = target.scale_factor().unwrap_or(1.0);
            let avatar_screen = (rect.x + seat.0 * scale, rect.y + seat.1 * scale);
            let origin = window_origin(
                avatar_screen,
                OVERLAY_FLOOR_SIZE,
                avatar_seat(),
                scale,
                work_area(&target),
            );
            return (origin, avatar_screen);
        }
    }
    ((0.0, 0.0), (0.0, 0.0))
}

/// Wait (bounded) until the target's client rect is readable (Spec #3383 ST-3R-2).
///
/// The read is the SAME `hosting_screen_rect` the follow leg performs; the
/// startup wait is that read retried — a target that is registered but not yet
/// mapped answers `None` (measured ~1 s after `installed_app_open` returned). The
/// wait is bounded: past [`RECT_WAIT_BOUND_SECS`] it refuses rather than guessing
/// a rectangle.
async fn wait_for_target_rect(app: &AppHandle, label: &str) -> Result<()> {
    let wake = rect_wake_for(app, label);
    let started = Instant::now();
    loop {
        if hosting_screen_rect(app.clone(), label.to_string()).is_some() {
            return Ok(());
        }
        if !rect_wait_allows(started.elapsed().as_secs_f64()) {
            bail!("the target window {label} has no live client rect after the declared wait");
        }
        match &wake {
            Some(notify) => {
                let _ = tokio::time::timeout(RECT_POLL, notify.notified()).await;
            }
            None => tokio::time::sleep(RECT_POLL).await,
        }
    }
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

/// Place the overlay over `hosting_id` for a teleport that landed at `seat`.
///
/// `seat` is the requested landing point in the TARGET window's client-local
/// coordinates (the teleport's `anchorX`/`anchorY`). The window is placed at
/// `avatarScreenTopLeft − ARRIVAL_SEAT`, screen-clamped — NEVER at the
/// target-local anchor (that double-offsets). The target's rect is read FRESH
/// here (as late as possible), the window is created on demand (reusing the one
/// [`run_arrival`] already created hidden), `set_position`/`set_size` are applied
/// on BOTH paths, and the window is shown only through the gate.
///
/// It NEVER emits the arrival: a FRESH window announces it from its first
/// accepted report (the proof its listener is armed); a REUSED, already-painted
/// window is armed and announces here, immediately after positioning.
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
        avatar_seat(),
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
            // The SECOND phase of an arrival `precreate` already began: geometry
            // only — never re-arm an arrival the report path may have consumed.
            runtime.reposition(label, seat, avatar_screen, box_size, target_focused);
            false
        } else {
            runtime.begin(generation, label, seat, avatar_screen, box_size, target_focused);
            true
        }
    };

    // The placement is applied on BOTH paths from THIS late read — one write each.
    overlay.position(origin.0, origin.1)?;
    overlay.resize(box_size.0, box_size.1)?;

    subscribe_overlay_events(app, generation);
    retrack(app)?;
    if fresh {
        arm_watchdog(generation);
    }

    // A reused, already-painted overlay is armed: announce its arrival now, then
    // show. A fresh one owes the announcement to its first accepted report.
    let (announce, visible) = {
        let mut runtime = runtime();
        if runtime.generation != generation {
            return Ok(());
        }
        (runtime.take_immediate_arrival(), runtime.visible())
    };
    if announce {
        announce_arrival(app, ARRIVAL_SEAT);
    }
    if visible {
        if let Err(error) = overlay.show() {
            tracing::warn!(
                target: TRACE_TARGET,
                hosting = label,
                generation,
                error = %error,
                "the companion overlay could not be shown on arrival"
            );
        }
    }
    Ok(())
}

/// The overlay's arrival (Spec #3383 ST-3R) — the ONE async entry point.
///
/// The exact sequence: **create hidden** at the floor box, **the bounded late
/// rect read**, **`set_position`/`set_size` from that read**, then a
/// **gate-driven `show()`**. The window is created `visible(false)` and is shown
/// only by the gate, so nothing is ever visible at a guessed position. Creating
/// first lets the bundle load while the target's client rect is still
/// unreadable; the follow subscription and the watchdog are armed immediately,
/// so an early surface report is ACCEPTED (the gate can open) rather than refused
/// as stale. On a rect-wait deadline the (never-shown) window is closed and the
/// arrival is not announced — the binding stays recorded (an honest failure,
/// never a guessed rect).
pub async fn run_arrival(app: AppHandle, hosting_id: String, seat: (f64, f64)) {
    let label = hosting_id.trim().to_string();
    if label.is_empty() {
        tracing::warn!(
            target: TRACE_TARGET,
            reason = "arrival",
            "a teleport with no hosting label cannot be drawn over"
        );
        return;
    }

    // (1) create hidden — the bundle starts loading now.
    if let Err(error) = precreate(&app, &label, seat) {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            error = %error,
            reason = "create",
            "the companion overlay could not be created"
        );
        return;
    }

    // (2) the late rect read, bounded (ST-3R-2).
    if let Err(error) = wait_for_target_rect(&app, &label).await {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            error = %error,
            reason = "rect-wait",
            "the companion overlay was not drawn: the target has no client rect after the declared wait"
        );
        close_overlay(&app);
        return;
    }

    // (3)+(4) place from a FRESH read, then the gate-driven show.
    if let Err(error) = show_over_target(&app, &label, seat) {
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            error = %error,
            reason = "arrival",
            "the companion overlay could not be placed over the teleport target"
        );
    }
}

/// Create (or reuse) the overlay window HIDDEN, begin its runtime, and arm the
/// follow subscription + watchdog BEFORE the rect wait.
///
/// Beginning the runtime here is what makes an early surface report acceptable:
/// the document can finish loading while the target's rect is still unreadable,
/// and its report must open the gate rather than be refused as stale.
fn precreate(app: &AppHandle, label: &str, seat: (f64, f64)) -> Result<()> {
    let (origin, avatar_screen) = provisional_geometry(app, label, seat);
    let overlay = CompanionOverlay::create_on_demand(
        app,
        origin.0,
        origin.1,
        OVERLAY_FLOOR_SIZE.0,
        OVERLAY_FLOOR_SIZE.1,
    )?;
    let generation = overlay.generation();
    let target_focused = app
        .get_webview_window(label)
        .and_then(|target| target.is_focused().ok())
        .unwrap_or(false);

    let fresh = {
        let mut runtime = runtime();
        if runtime.generation == generation {
            runtime.retarget(label, seat, avatar_screen, OVERLAY_FLOOR_SIZE, target_focused);
            false
        } else {
            runtime.begin(
                generation,
                label,
                seat,
                avatar_screen,
                OVERLAY_FLOOR_SIZE,
                target_focused,
            );
            true
        }
    };

    subscribe_overlay_events(app, generation);
    retrack(app)?;
    if fresh {
        arm_watchdog(generation);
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
        let runtime = runtime();
        if runtime.tracked.as_ref() == Some(&(label.clone(), generation)) {
            return Ok(());
        }
    }

    let Some(target) = app.get_webview_window(&label) else {
        // Do NOT claim the subscription: a later placement (once the window is
        // registered) must retry rather than silently skip.
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            reason = "no-window",
            "the follow subscription could not find its target; it will be retried on the next placement"
        );
        return Ok(());
    };
    runtime().tracked = Some((label.clone(), generation));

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
    let (hosting, anchor, box_size, seat, generation) = {
        let runtime = runtime();
        (
            runtime.hosting_id.clone(),
            runtime.anchor,
            runtime.box_size,
            runtime.reported_seat,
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
    // The origin is derived from the REPORTED seat (stored at the last accepted
    // surface report), never recomputed from the box height.
    let origin = window_origin(avatar_screen, box_size, seat, scale, work_area(&target));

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
///
/// The FIRST accepted report is also the arrival handshake (Spec #3383 ST-3R-3):
/// it proves the overlay's bundle mounted and its `companion-teleport` listener is
/// armed, so the ONE owed re-addressed arrival is emitted here — never before the
/// window exists, which is what let the source's leave branch run against an
/// absent surface.
///
/// `rendered` is the Tester's observability block (logged, never gating).
fn apply_surface_report(
    app: &AppHandle,
    generation: u64,
    report: SurfaceReport,
    rendered: Option<OverlayRenderedFacts>,
) {
    let (hosting, avatar_screen, previous_visible, previous_box, outcome) = {
        let mut runtime = runtime();
        let previous_visible = runtime.visible();
        let previous_box = runtime.box_size;
        let outcome = runtime.apply_report(generation, report);
        if !outcome.accepted {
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
            previous_visible,
            previous_box,
            outcome,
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

    // The ready line: the create/ready pair is what distinguishes "never painted"
    // from "hidden" and from "hung" (G-584). The RENDERED facts ride this line
    // (and the resize line below), so the Tester can read what the overlay
    // actually painted from `telemetry_logs` — the MCP bridge cannot reach this
    // runtime-created webview.
    if outcome.first_paint {
        tracing::info!(
            target: TRACE_TARGET,
            hosting = %label,
            generation,
            reason = "surface-report",
            rendered = %rendered_log(&rendered),
            "the companion overlay surface reported (the show gate is open)"
        );
    }

    // The surface's listener is armed (this report is the proof): deliver the ONE
    // owed arrival now.
    if outcome.announce {
        announce_arrival(app, ARRIVAL_SEAT);
    }

    // The window is provably live here, so this is the retry the async build's
    // earlier attempt may have needed (a subscription that silently skipped is a
    // lifecycle line that never fires).
    subscribe_overlay_events(app, generation);

    let target = app.get_webview_window(&label);
    let scale = target
        .as_ref()
        .and_then(|window| window.scale_factor().ok())
        .unwrap_or(1.0);
    let work = target.as_ref().and_then(work_area);
    let box_size = clamp_box(report.width, report.height, work, scale);
    // The origin follows the REPORTED seat (stored by `apply_report`), so the
    // avatar's screen point is fixed as the stacked box grows around it.
    let origin = window_origin(avatar_screen, box_size, report.avatar_seat, scale, work);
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
            rendered = %rendered_log(&rendered),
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
            let reason = if report.present {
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

    // Spec #3383 ST-3R-9 — the USER's composer-open edge. The surface is painted
    // and the user just opened the composer: request OS focus so the composer's
    // auto-focused textarea receives the keystrokes. The intent is recorded BEFORE
    // the OS call (so the confirming `Focused(true)` can never race past it) and
    // is bounded by its own watchdog. The SHOW path never reaches this: a first
    // report cannot produce the edge (`apply_report`), and a placement resets the
    // remembered composer state.
    if outcome.focus_surface {
        runtime().focus_intent = true;
        if let Err(error) = overlay.focus() {
            runtime().focus_intent = false;
            tracing::warn!(
                target: TRACE_TARGET,
                hosting = %label,
                generation,
                error = %error,
                "the companion overlay could not take focus for the composer"
            );
        } else {
            arm_focus_watchdog(app.clone(), generation);
        }
    }
}

/// Is a covering transition suppressed because a focus activation is in flight?
///
/// Pure so the handshake guard's decision is unit-pinned (Spec #3383 ST-3R-9): a
/// surface that is not visible would normally be hidden, but not while the host
/// is waiting for its own `set_focus()` to be confirmed.
fn hide_suppressed(visible: bool, focus_intent: bool) -> bool {
    !visible && focus_intent
}

/// The covering test: the target lost (`focused == false`) or regained OS focus.
///
/// The overlay's OWN focus is excluded (`is_focused()` + the per-window focus
/// flag) — a click on the surface must not read as "the target was covered".
pub fn on_target_focus_changed(app: &AppHandle, hosting_id: &str, focused: bool) {
    let (generation, hosting, previous, visible, focus_intent) = {
        let mut runtime = runtime();
        if runtime.generation == 0 || runtime.hosting_id.as_deref() != Some(hosting_id) {
            // A superseded target's event must never hide a newer overlay.
            return;
        }
        let previous = runtime.visible();
        runtime.target_focused = focused;
        if focused {
            // The target regaining the front ends any in-flight activation.
            runtime.focus_intent = false;
        }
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
            runtime.focus_intent,
        )
    };
    if visible == previous {
        return;
    }
    // Spec #3383 ST-3R-9 — tao dispatches the target's `Focused(false)`
    // synchronously from `WM_KILLFOCUS`, BEFORE the overlay's `WM_SETFOCUS`. While
    // a focus activation is in flight, a covering transition must not hide the
    // surface (it would vanish mid-activation). The intent is bounded by its own
    // watchdog, so this can never pin the surface visible (G-584).
    if hide_suppressed(visible, focus_intent) {
        tracing::info!(
            target: TRACE_TARGET,
            hosting = %hosting,
            generation,
            reason = "focus-handshake",
            "deferred hiding the companion overlay while its focus activation is in flight"
        );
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
        let runtime = runtime();
        if runtime.own_events == generation {
            return;
        }
    }
    let Some(overlay) = CompanionOverlay::live(app, generation) else {
        // Do NOT claim the subscription: a later placement (once the async build
        // has registered the window) must retry rather than silently skip.
        tracing::warn!(
            target: TRACE_TARGET,
            generation,
            reason = "no-window",
            "the companion overlay window is not registered yet; its own events are not subscribed"
        );
        return;
    };
    runtime().own_events = generation;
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
                // Spec #3383 ST-3R-9 — a focus activation is CONFIRMED by our own
                // `Focused(true)` and ABANDONED by `Focused(false)`: either way the
                // handshake is over.
                runtime.focus_intent = false;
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

/// The bounded focus-handshake watchdog (Spec #3383 ST-3R-9).
///
/// A requested activation must be CONFIRMED (the overlay's own `Focused(true)`,
/// which clears the intent) within [`FOCUS_INTENT_TIMEOUT`]. If it is not, the
/// intent is cleared, the failure is logged (`reason="focus-unconfirmed"`, G-584)
/// and visibility is re-evaluated so the suppression cannot pin the surface
/// visible.
fn arm_focus_watchdog(app: AppHandle, generation: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FOCUS_INTENT_TIMEOUT).await;
        let (pending, hosting) = {
            let mut runtime = runtime();
            if runtime.generation != generation || !runtime.focus_intent {
                return;
            }
            runtime.focus_intent = false;
            (true, runtime.hosting_id.clone().unwrap_or_default())
        };
        if !pending {
            return;
        }
        // The `Focused(true)` event can simply be late; a live read settles it.
        let focused = app
            .get_webview_window(OVERLAY_WINDOW_LABEL)
            .and_then(|window| window.is_focused().ok())
            .unwrap_or(false);
        if focused {
            return;
        }
        tracing::warn!(
            target: TRACE_TARGET,
            hosting = %hosting,
            generation,
            reason = "focus-unconfirmed",
            "the companion overlay did not confirm its focus within the handshake window"
        );
        let (visible, hosting) = {
            let mut runtime = runtime();
            if runtime.generation != generation {
                return;
            }
            runtime.overlay_focused = false;
            (runtime.visible(), runtime.hosting_id.clone().unwrap_or_default())
        };
        if !visible {
            if let Some(overlay) = CompanionOverlay::live(&app, generation) {
                if let Err(error) = overlay.hide() {
                    tracing::warn!(
                        target: TRACE_TARGET,
                        hosting = %hosting,
                        generation,
                        error = %error,
                        "the companion overlay could not be hidden after an unconfirmed focus"
                    );
                } else {
                    tracing::info!(
                        target: TRACE_TARGET,
                        hosting = %hosting,
                        generation,
                        reason = "focus-unconfirmed",
                        "hid the companion overlay (the focus activation failed)"
                    );
                }
            }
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
/// `rendered` is the OBSERVABILITY block (Spec #3383 follow-up): what the surface
/// actually rendered (body paint, `--body-bg` token, avatar rect, composer
/// controls, reply length). The show gate ignores it entirely; it is logged on
/// the report line so the Tester can read the values the MCP bridge cannot reach
/// in a runtime-created webview.
///
/// `composerOpen` is the host's focus edge (Spec #3383 ST-3R-9): an ABSENT key is
/// `None` (never an explicit null — G-413) and reads as "closed", so the host
/// focuses the overlay only on the closed→open transition of an already-painted
/// surface and never on the show path.
///
/// `avatar_seat_x`/`avatar_seat_y` are REQUIRED numbers (always sent by the
/// surface; an absent key is a command-arg decode failure): the avatar's seat
/// inside the reported stacked box, from which the host derives the window origin
/// (`avatarScreenTopLeft − seat`) on a resize and on every follow tick.
///
/// The arguments are bundled into [`OverlayReportArgs`] (one custom `CommandArg`
/// reading the FLAT invoke body) so the command keeps a focused argument list
/// (`clippy::too_many_arguments`) WITHOUT nesting the wire shape.
///
/// Granted ONLY to the `companion-overlay` class
/// (`capabilities/overlay-commands.json`), never to a built-in window.
#[tauri::command]
pub fn companion_overlay_ready(app: AppHandle, args: OverlayReportArgs) {
    apply_surface_report(
        &app,
        args.generation,
        SurfaceReport {
            width: args.width,
            height: args.height,
            present: args.present,
            composer_open: args.composer_open.unwrap_or(false),
            avatar_seat: args.avatar_seat,
        },
        args.rendered,
    );
}

/// The companion overlay report's decoded wire payload — the FLAT invoke body
/// `{ generation, width, height, present, composerOpen?, rendered?, avatarSeatX,
/// avatarSeatY }`. Both seat fields are REQUIRED numbers.
pub struct OverlayReportArgs {
    generation: u64,
    width: f64,
    height: f64,
    present: bool,
    composer_open: Option<bool>,
    rendered: Option<OverlayRenderedFacts>,
    avatar_seat: (f64, f64),
}

/// The camelCase JSON shape [`OverlayReportArgs`] is decoded from: `avatar_seat_x`
/// and `avatar_seat_y` have no default and are not `Option`, so a report that
/// omits either fails decoding (schema fail, never a box-derived fallback).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayReportWire {
    generation: u64,
    width: f64,
    height: f64,
    present: bool,
    composer_open: Option<bool>,
    rendered: Option<OverlayRenderedFacts>,
    avatar_seat_x: f64,
    avatar_seat_y: f64,
}

/// Decode the flat report body. Shared by the `CommandArg` impl and the unit pins
/// so the required-seat rule is exercised on the exact production path.
fn parse_overlay_report(payload: &serde_json::Value) -> Result<OverlayReportArgs, serde_json::Error> {
    let wire: OverlayReportWire = serde_json::from_value(payload.clone())?;
    Ok(OverlayReportArgs {
        generation: wire.generation,
        width: wire.width,
        height: wire.height,
        present: wire.present,
        composer_open: wire.composer_open,
        rendered: wire.rendered,
        avatar_seat: (wire.avatar_seat_x, wire.avatar_seat_y),
    })
}

impl<'de, R: Runtime> CommandArg<'de, R> for OverlayReportArgs {
    fn from_command(command: CommandItem<'de, R>) -> Result<Self, InvokeError> {
        match command.message.payload() {
            InvokeBody::Json(payload) => parse_overlay_report(payload).map_err(InvokeError::from_error),
            InvokeBody::Raw(_) => Err(InvokeError::from_error(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "the companion overlay report must be a JSON object",
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(width: f64, height: f64, present: bool) -> SurfaceReport {
        SurfaceReport {
            width,
            height,
            present,
            composer_open: false,
            avatar_seat: avatar_seat(),
        }
    }

    /// A report from a surface whose composer is OPEN (reply absent ⇒ floor seat).
    fn composer_report(width: f64, height: f64) -> SurfaceReport {
        SurfaceReport {
            width,
            height,
            present: true,
            composer_open: true,
            avatar_seat: avatar_seat(),
        }
    }

    /// A report from a surface with a reply present: the avatar's seat is the
    /// reply-aware cell (`REPLY_MARGIN, REPLY_MARGIN + 22 + replyHeight`).
    fn reply_report(width: f64, height: f64, present: bool, reply_height: f64) -> SurfaceReport {
        SurfaceReport {
            width,
            height,
            present,
            composer_open: false,
            avatar_seat: (OVERLAY_GUTTER, OVERLAY_GUTTER + 22.0 + reply_height),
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
            gate.apply_report(6, report(416.0, 316.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open(), "a stale report must not open the gate");
        assert_eq!(
            gate.report, None,
            "a stale report must not be adopted (the window is not re-sized)"
        );

        // A FUTURE generation is not the current one either.
        assert_eq!(
            gate.apply_report(8, report(416.0, 316.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open());
        assert_eq!(gate.report, None);

        // No overlay (generation 0) accepts no report.
        assert_eq!(
            gate.apply_report(0, report(416.0, 316.0, true)),
            ReportDecision::StaleGeneration
        );
        assert!(!gate.open());
        assert_eq!(gate.report, None);

        // Non-vacuity: the CURRENT generation IS accepted and opens the gate.
        assert_eq!(
            gate.apply_report(7, report(416.0, 316.0, true)),
            ReportDecision::Accepted
        );
        assert!(
            gate.open(),
            "the current generation's report must open the gate"
        );
        assert_eq!(
            gate.report.map(|adopted| (adopted.width, adopted.height)),
            Some((416.0, 316.0)),
            "the current report's box is adopted"
        );
        assert_eq!(
            gate.report.map(|adopted| adopted.avatar_seat),
            Some(ARRIVAL_SEAT),
            "the current report's avatar seat is adopted"
        );

        // present:false keeps the gate painted but the window must hide.
        assert_eq!(
            gate.apply_report(7, report(416.0, 316.0, false)),
            ReportDecision::Accepted
        );
        assert!(!gate.open(), "present:false (auto-hidden) hides the window");
    }

    /// ST-2 (#3465) — the constants are the re-derived stacked column: floor
    /// 96 × 96, ceiling 576 × 440, avatar height 80, floor seat (8, 8).
    #[test]
    fn the_floor_ceiling_and_avatar_height_are_the_stacked_constants() {
        assert_eq!(OVERLAY_FLOOR_SIZE, (96.0, 96.0));
        assert_eq!(OVERLAY_CEILING_SIZE, (576.0, 440.0));
        assert_eq!(OVERLAY_AVATAR_HEIGHT, 80.0);
        assert_eq!(avatar_seat(), ARRIVAL_SEAT);
        assert_eq!(ARRIVAL_SEAT, (8.0, 8.0));
        // The floor box IS the avatar + 2 × gutter, derived rather than nominal.
        assert_eq!(
            OVERLAY_FLOOR_SIZE,
            (
                OVERLAY_AVATAR_HEIGHT + 2.0 * OVERLAY_GUTTER,
                OVERLAY_AVATAR_HEIGHT + 2.0 * OVERLAY_GUTTER
            )
        );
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
        let seat = avatar_seat();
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
    /// target's work area. The stacked examples are the contract operands.
    #[test]
    fn the_box_follows_the_reported_content_between_the_floor_and_the_ceiling() {
        // Stacked arithmetic: floor 96 × 96; composer-only resting 416 × 174;
        // reply-only 256 × 238; reply + composer 416 × 316; worst case 416 × 440.
        assert_eq!(clamp_box(96.0, 96.0, None, 1.0), (96.0, 96.0));
        assert_eq!(clamp_box(416.0, 174.0, None, 1.0), (416.0, 174.0));
        assert_eq!(clamp_box(256.0, 238.0, None, 1.0), (256.0, 238.0));
        assert_eq!(clamp_box(416.0, 316.0, None, 1.0), (416.0, 316.0));
        assert_eq!(clamp_box(416.0, 440.0, None, 1.0), (416.0, 440.0));
        // Never smaller than the resting box, never larger than the ceiling.
        assert_eq!(clamp_box(10.0, 10.0, None, 1.0), OVERLAY_FLOOR_SIZE);
        assert_eq!(clamp_box(900.0, 900.0, None, 1.0), OVERLAY_CEILING_SIZE);

        // The target's work area bounds it further...
        let work = WorkArea {
            origin: (0.0, 0.0),
            size: (300.0, 200.0),
        };
        assert_eq!(clamp_box(416.0, 440.0, Some(work), 1.0), (300.0, 200.0));
        // ... but never below the floor.
        let tiny = WorkArea {
            origin: (0.0, 0.0),
            size: (40.0, 40.0),
        };
        assert_eq!(clamp_box(416.0, 440.0, Some(tiny), 1.0), OVERLAY_FLOOR_SIZE);
    }

    /// The origin is clamped so the whole box stays inside the work area.
    #[test]
    fn the_origin_is_clamped_inside_the_work_area() {
        let work = WorkArea {
            origin: (0.0, 0.0),
            size: (1920.0, 1080.0),
        };
        let seat = avatar_seat();

        // Past the right/bottom edge: the box stays fully on screen.
        let origin = window_origin((5000.0, 5000.0), OVERLAY_FLOOR_SIZE, seat, 1.0, Some(work));
        assert_eq!(origin, (1920.0 - 96.0, 1080.0 - 96.0));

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

    /// ST-2 (#3465) — the reported seat is stored on the runtime and drives the
    /// origin: a reply pushes the avatar down inside the box (8, 150), and the
    /// window origin moves up by the same amount so the avatar's screen point
    /// stays fixed. The stale-generation path must not overwrite the stored seat.
    #[test]
    fn a_reported_seat_is_stored_and_used_for_the_origin() {
        let mut runtime = OverlayRuntime::new();
        runtime.begin(
            3,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        assert_eq!(runtime.reported_seat, ARRIVAL_SEAT);

        let received = runtime.apply_report(3, reply_report(416.0, 316.0, true, 120.0));
        assert!(received.accepted);
        assert_eq!(runtime.reported_seat, (8.0, 150.0));

        // A stale report must not overwrite the reported seat.
        let stale = runtime.apply_report(9, report(96.0, 96.0, true));
        assert!(!stale.accepted);
        assert_eq!(runtime.reported_seat, (8.0, 150.0));

        // The origin derives from the REPORTED seat: the avatar's screen point is
        // fixed, and it differs from the floor-seat origin.
        let avatar_screen = (480.0, 300.0);
        let origin = window_origin(avatar_screen, (416.0, 316.0), runtime.reported_seat, 1.0, None);
        assert_eq!(origin, (472.0, 150.0));
        assert_eq!(
            (
                origin.0 + runtime.reported_seat.0,
                origin.1 + runtime.reported_seat.1
            ),
            avatar_screen
        );
        assert_ne!(
            origin.1,
            window_origin(avatar_screen, (416.0, 316.0), ARRIVAL_SEAT, 1.0, None).1
        );
    }

    /// Is `name` a REQUIRED `f64` parameter in a command signature (never `Option`)?
    fn required_f64_param(signature: &str, name: &str) -> bool {
        signature.contains(&format!("{name}: f64"))
            && !signature.contains(&format!("{name}: Option"))
    }

    /// ST-2 (#3465) — the `companion_overlay_ready` command requires the seat
    /// fields: an absent key fails the flat report decode (schema fail), so the
    /// host can never fall back to a bottom-left cell derived from the box height.
    #[test]
    fn the_ready_command_requires_the_avatar_seat_fields() {
        const SOURCE: &str =
            include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/companion_overlay.rs"));
        // The command carries the bundled flat args (never a long parameter list).
        assert!(SOURCE.contains("pub fn companion_overlay_ready(app: AppHandle, args: OverlayReportArgs)"));
        let start = SOURCE
            .find("struct OverlayReportWire {")
            .expect("the report wire shape is present");
        let end = SOURCE[start..]
            .find('}')
            .map(|index| start + index)
            .expect("the wire struct closes");
        let wire = &SOURCE[start..end];
        assert!(required_f64_param(wire, "avatar_seat_x"));
        assert!(required_f64_param(wire, "avatar_seat_y"));
        // Non-vacuity: an optional seat field reddens the predicate.
        let planted = "struct OverlayReportWire { avatar_seat_x: Option<f64>, avatar_seat_y: Option<f64> }";
        assert!(!required_f64_param(planted, "avatar_seat_x"));
        assert!(!required_f64_param(planted, "avatar_seat_y"));
    }

    /// ST-2 (#3465) — the flat report decode: the seat keys are present on the wire
    /// and read into the report; omitting either seat key FAILS the decode.
    #[test]
    fn the_report_decode_requires_the_avatar_seat_keys() {
        let full = serde_json::json!({
            "generation": 3,
            "width": 416.0,
            "height": 316.0,
            "present": true,
            "composerOpen": true,
            "rendered": null,
            "avatarSeatX": 8.0,
            "avatarSeatY": 150.0,
        });
        let decoded = parse_overlay_report(&full).expect("a complete report decodes");
        assert_eq!(decoded.generation, 3);
        assert_eq!((decoded.width, decoded.height), (416.0, 316.0));
        assert!(decoded.present);
        assert_eq!(decoded.composer_open, Some(true));
        assert_eq!(decoded.avatar_seat, (8.0, 150.0));

        let mut missing_x = full.clone();
        missing_x.as_object_mut().expect("object").remove("avatarSeatX");
        assert!(
            parse_overlay_report(&missing_x).is_err(),
            "an absent avatarSeatX must fail the decode"
        );
        let mut missing_y = full.clone();
        missing_y.as_object_mut().expect("object").remove("avatarSeatY");
        assert!(
            parse_overlay_report(&missing_y).is_err(),
            "an absent avatarSeatY must fail the decode"
        );

        // The optional composerOpen / rendered keys stay optional (absent = None).
        let minimal = serde_json::json!({
            "generation": 4,
            "width": 96.0,
            "height": 96.0,
            "present": false,
            "avatarSeatX": 8.0,
            "avatarSeatY": 8.0,
        });
        let minimal = parse_overlay_report(&minimal).expect("the optional keys may be absent");
        assert_eq!(minimal.composer_open, None);
        assert!(minimal.rendered.is_none());
        assert_eq!(minimal.avatar_seat, (8.0, 8.0));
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
            report: Some(report(96.0, 96.0, true)),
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
        runtime.gate.report = Some(report(96.0, 96.0, false));
        assert!(
            !runtime.visible(),
            "auto-hidden (present:false) hides the window"
        );

        runtime.gate.report = Some(report(96.0, 96.0, true));
        runtime.generation = 0;
        assert!(!runtime.visible(), "no overlay is never visible");
    }

    /// ST-3R-3 / ST-3R-6(a) — a FRESH overlay defers its arrival to the first
    /// accepted report (the proof its listener is armed); a REUSED, already-painted
    /// overlay announces its new arrival immediately after positioning. The
    /// announcement is owed at most ONCE per arrival — including when the surface
    /// reports during the bounded rect wait (the placement must not re-announce).
    #[test]
    fn a_fresh_overlay_defers_its_arrival_until_the_first_report_and_a_reused_one_announces_immediately() {
        let mut fresh = OverlayRuntime::new();
        fresh.begin(
            3,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        assert_eq!(
            fresh.arrival,
            ArrivalState::Deferred,
            "a fresh overlay defers its arrival"
        );

        // A stale report is refused AND must not consume the owed arrival.
        let stale = fresh.apply_report(2, report(96.0, 96.0, true));
        assert!(!stale.accepted);
        assert!(!stale.announce);
        assert_eq!(
            fresh.arrival,
            ArrivalState::Deferred,
            "a stale report must not consume the arrival"
        );

        // The FIRST accepted report consumes it and opens the gate.
        let first = fresh.apply_report(3, report(96.0, 96.0, true));
        assert!(first.accepted && first.first_paint && first.announce);
        assert!(fresh.gate.open(), "the first accepted report opens the gate");
        assert_eq!(fresh.arrival, ArrivalState::None);

        // A second report does not re-announce.
        let second = fresh.apply_report(3, report(416.0, 316.0, true));
        assert!(second.accepted);
        assert!(!second.first_paint);
        assert!(!second.announce, "a second report must not re-announce");

        // The SECOND phase of the same arrival (the placement) must not re-arm it.
        fresh.reposition(
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        assert!(
            !fresh.take_immediate_arrival(),
            "the placement must not re-announce an arrival the report consumed"
        );
        assert!(!fresh.take_arrival());

        // A REUSED, already-painted overlay owes a NEW arrival and announces it
        // immediately after positioning — never on a report.
        let mut reused = OverlayRuntime::new();
        reused.begin(
            4,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        assert!(reused.take_arrival(), "instance 4's own arrival");
        let _ = reused.apply_report(4, report(96.0, 96.0, true));
        assert!(reused.gate.open(), "the reused window is painted");
        reused.retarget(
            "installed-fixture",
            (300.0, 220.0),
            (380.0, 300.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        assert_eq!(reused.arrival, ArrivalState::Immediate);
        let while_immediate = reused.apply_report(4, report(96.0, 96.0, true));
        assert!(
            !while_immediate.announce,
            "an Immediate arrival is announced by the placement, not by a report"
        );
        assert!(
            reused.take_immediate_arrival(),
            "a reused painted overlay announces immediately"
        );
        assert!(!reused.take_immediate_arrival(), "and only once");
    }

    /// ST-3R-2 / ST-3R-6(b) — the bounded startup rect wait.
    #[test]
    fn a_missing_rect_is_waited_for_up_to_the_declared_bound_and_never_past_it() {
        assert!(rect_wait_allows(0.0));
        assert!(rect_wait_allows(1.95));
        assert!(!rect_wait_allows(2.0), "the bound is strict");
        assert!(!rect_wait_allows(5.0));
        assert!(!rect_wait_allows(-0.1), "a negative reading is refused");
        assert!(!rect_wait_allows(f64::NAN), "a clock that cannot answer must not extend the wait");
        assert!(!rect_wait_allows(f64::INFINITY));
        assert_eq!(RECT_WAIT_BOUND_SECS, 2.0);
    }

    /// ST-3R-4 / ST-3R-6(c) — the overlay route carries the generation the
    /// surface's report must use.
    #[test]
    fn the_overlay_route_carries_the_generation() {
        let route = overlay_route(7);
        assert!(
            route.contains("view=overlay"),
            "the route stays the overlay route: {route}"
        );
        assert!(
            route.contains("generation=7"),
            "the route carries the generation the report must use: {route}"
        );
        assert_ne!(
            overlay_route(7),
            overlay_route(8),
            "a new instance gets a new route"
        );
    }

    /// The levels of every `tracing::<level>!` call in `source`.
    fn tracing_levels(source: &str) -> Vec<&str> {
        let mut levels = Vec::new();
        let mut rest = source;
        while let Some(index) = rest.find("tracing::") {
            rest = &rest[index + "tracing::".len()..];
            let end = rest.find('!').unwrap_or(rest.len());
            let token = &rest[..end];
            if !token.is_empty() && token.chars().all(|c| c.is_ascii_lowercase()) {
                levels.push(token);
            }
        }
        levels
    }

    /// ST-3R-5 / ST-3R-6(d) — every lifecycle line passes the shipped
    /// `EnvFilter::new("INFO")`, and a future demotion to `debug!` reddens here.
    ///
    /// A doc comment is not enforcement: this pin scans the module's own source
    /// (the scan universe is the file, including this test module) and refuses a
    /// `debug`/`trace` level outright. The non-vacuity control builds a demoted
    /// token from parts, so the scanner is shown to REDDEN rather than trusted.
    #[test]
    fn every_lifecycle_transition_logs_at_info_or_warn() {
        const SOURCE: &str =
            include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/companion_overlay.rs"));

        let levels = tracing_levels(SOURCE);
        assert!(
            !levels.is_empty(),
            "the scan found no tracing calls; the scanner is vacuous"
        );
        let demoted: Vec<&str> = levels
            .iter()
            .copied()
            .filter(|level| *level == "debug" || *level == "trace")
            .collect();
        assert!(
            demoted.is_empty(),
            "the shipped filter is EnvFilter::new(\"INFO\"), so a debug!/trace! lifecycle line is \
             invisible; demoted levels: {demoted:?} (all levels: {levels:?})"
        );

        // The transition message literals the create/ready classification reads.
        for message in [
            "created the companion overlay window",
            "the companion overlay surface reported (the show gate is open)",
            "positioned the companion overlay",
            "resized the companion overlay",
            "showed the companion overlay",
            "hid the companion overlay",
        ] {
            assert!(
                SOURCE.contains(message),
                "the transition message {message:?} is missing from the module"
            );
        }

        // NON-VACUITY CONTROL: the scanner must SEE a demoted level. The token is
        // built from parts so this pin cannot count its own fixture as a hit.
        let planted = format!("tracing::{}!", "debug");
        assert_eq!(
            tracing_levels(&planted),
            vec!["debug"],
            "the scanner must see a planted demoted level"
        );
    }

    /// The observability follow-up: a PARTIAL or ABSENT rendered block is still a
    /// valid report (every field defaults; nothing panics), and the summary names
    /// every value so the Tester can read it from `telemetry_logs`.
    #[test]
    fn a_partial_rendered_report_deserializes_and_summarizes_without_failing() {
        // Absent block (the command's `Option` arg): `None`, never an error.
        let absent: Option<OverlayRenderedFacts> =
            serde_json::from_value(serde_json::Value::Null).expect("null is an absent block");
        assert!(absent.is_none());
        assert_eq!(rendered_log(&absent), "none");

        // A PARTIAL block keeps the fields it carries and defaults the rest.
        let partial: Option<OverlayRenderedFacts> = serde_json::from_value(serde_json::json!({
            "regionControl": true,
            "replyTextLength": 12,
        }))
        .expect("a partial block is a valid report");
        let facts = partial.expect("the partial block is present");
        assert_eq!(facts.region_control, Some(true));
        assert_eq!(facts.reply_text_length, Some(12));
        assert_eq!(facts.body_background, None);
        assert_eq!(facts.avatar_rect, None);
        assert_eq!(facts.active_element, None);

        // A FULL block carries every field into the ONE log summary.
        let full: OverlayRenderedFacts = serde_json::from_value(serde_json::json!({
            "bodyBackground": "rgba(0, 0, 0, 0)",
            "bodyBgToken": "#101010",
            "avatarRect": { "x": 8, "y": 8, "width": 80, "height": 80 },
            "regionControl": false,
            "micControl": false,
            "orderConfirm": false,
            "replyTextLength": 0,
            "activeElement": "fredo-companion-composer-input",
        }))
        .expect("a full block deserializes");
        let summary = full.log_summary();
        for expected in [
            "bodyBackground=rgba(0, 0, 0, 0)",
            "bodyBgToken=#101010",
            "avatar=8.0,8.0,80.0,80.0",
            "regionControl=false",
            "micControl=false",
            "orderConfirm=false",
            "replyTextLength=0",
            "activeElement=fredo-companion-composer-input",
        ] {
            assert!(
                summary.contains(expected),
                "the summary must carry {expected:?}; got {summary}"
            );
        }

        // A missing value reads `none`, never an empty string or a zeroed rect.
        let defaults = OverlayRenderedFacts::default().log_summary();
        assert!(defaults.contains("avatar=none"));
        assert!(defaults.contains("regionControl=none"));
        assert!(defaults.contains("replyTextLength=none"));
        assert!(defaults.contains("activeElement=none"));
    }

    /// ST-3R-9 / ST-3R-10(c) — the FOCUS EDGE is the USER's composer-open
    /// transition on an ALREADY-PAINTED surface: the paint-gate report, a
    /// placement's first report and a repeated open never focus.
    #[test]
    fn only_the_user_composer_open_edge_requests_focus() {
        // The paint-gate report (composer closed) never focuses.
        let mut runtime = OverlayRuntime::new();
        runtime.begin(
            3,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        let first = runtime.apply_report(3, report(96.0, 96.0, true));
        assert!(first.accepted && first.first_paint);
        assert!(!first.focus_surface, "the paint gate never focuses");

        // The user's open edge: closed → open on the painted surface.
        let opened = runtime.apply_report(3, composer_report(416.0, 174.0));
        assert!(opened.accepted && !opened.first_paint);
        assert!(opened.focus_surface, "the closed→open edge focuses");

        // A repeated open never re-fires.
        let repeated = runtime.apply_report(3, composer_report(416.0, 174.0));
        assert!(!repeated.focus_surface, "a repeated open must not re-focus");

        // A close re-arms the edge for the NEXT open.
        let closed = runtime.apply_report(3, report(96.0, 96.0, true));
        assert!(!closed.focus_surface);
        let reopened = runtime.apply_report(3, composer_report(416.0, 174.0));
        assert!(
            reopened.focus_surface,
            "a later closed→open edge focuses again"
        );

        // A FRESH instance whose FIRST report has the composer open: first paint.
        let mut fresh = OverlayRuntime::new();
        fresh.begin(
            4,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        let fresh_open = fresh.apply_report(4, composer_report(416.0, 174.0));
        assert!(fresh_open.first_paint);
        assert!(
            !fresh_open.focus_surface,
            "a fresh first report never focuses"
        );

        // A STALE generation never focuses AND never stores the composer state.
        let mut stale_runtime = OverlayRuntime::new();
        stale_runtime.begin(
            5,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        let _ = stale_runtime.apply_report(5, report(96.0, 96.0, true));
        let stale = stale_runtime.apply_report(9, composer_report(416.0, 174.0));
        assert!(!stale.accepted && !stale.focus_surface);
        assert_eq!(
            stale_runtime.composer_open,
            Some(false),
            "a stale report must not store the composer state"
        );

        // After a PLACEMENT (retarget), the first report with composer=open does
        // NOT focus; the NEXT closed→open does.
        let mut reused = OverlayRuntime::new();
        reused.begin(
            6,
            "installed-fixture",
            (120.0, 80.0),
            (200.0, 160.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        let _ = reused.apply_report(6, report(96.0, 96.0, true));
        reused.retarget(
            "installed-fixture",
            (300.0, 220.0),
            (380.0, 300.0),
            OVERLAY_FLOOR_SIZE,
            true,
        );
        let after_placement = reused.apply_report(6, composer_report(416.0, 174.0));
        assert!(
            !after_placement.focus_surface,
            "a placement's first report never focuses"
        );
        let _ = reused.apply_report(6, report(96.0, 96.0, true));
        let after_placement_edge = reused.apply_report(6, composer_report(416.0, 174.0));
        assert!(
            after_placement_edge.focus_surface,
            "the next closed→open edge focuses"
        );

        // The handshake guard's decision is pure: an in-flight activation
        // suppresses ONLY a hide, and never a visible surface.
        assert!(hide_suppressed(false, true), "an in-flight activation suppresses a hide");
        assert!(!hide_suppressed(false, false), "without an intent the hide runs");
        assert!(!hide_suppressed(true, true), "a visible surface is never suppressed");
    }
}

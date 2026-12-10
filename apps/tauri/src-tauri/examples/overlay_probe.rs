//! Standalone mechanism probe for the companion overlay surface (Spec #3383 ST-1).
//!
//! # What this is
//!
//! A PROBE ARTIFACT, not product behaviour. It is not shipped, it registers no
//! command and it adds no ACL surface. It builds its OWN small Tauri app (its own
//! `tauri::Builder` — no product setup closure, no tray, no PostgreSQL, no MCP
//! bridge), creates a normal opaque TARGET window, focuses it, creates the
//! overlay through the production seam
//! ([`fredo_lib::infrastructure::companion_overlay`]) and reports what the OS
//! actually did. The tester runs it in the probe-only gate; the developer never
//! executes it.
//!
//! # Invocation
//!
//! ```text
//! cargo run --example overlay_probe -- --show --rect 100 100 360 220 --hold 5000
//! cargo run --example overlay_probe -- --hide
//! cargo run --example overlay_probe -- --move 200 150
//! cargo run --example overlay_probe -- --resize 360 220
//! cargo run --example overlay_probe -- --ignore-cursor-events
//! cargo run --example overlay_probe -- --report
//! cargo run --example overlay_probe -- --click-probe --interactive --rect 100 100 360 220
//! cargo run --example overlay_probe -- --click-probe --tracking --rect 100 100 360 220
//! ```
//!
//! Exactly ONE leg is required. Zero legs, more than one leg, a malformed value
//! or a leg that cannot run prints a named `PROBE_REFUSAL=...` line and exits
//! non-zero — never a silent 0.
//!
//! # The `--click-probe` leg: real OS input, observer-only webviews
//!
//! This leg answers ONE question the mechanism depends on: **when the overlay is
//! on screen over the target, which webview actually receives a real click?** It
//! does NOT answer it by synthesising anything — a synthetic DOM click would be a
//! control that cannot reach its subject (G-577): `element.click()` /
//! `dispatchEvent()` fire in the page that called them and would prove nothing
//! about the OS hit test. The click is **real OS-level input injected from
//! outside** by the committed harness
//! (`.opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Click
//! -X <x> -Y <y>`, Win32 `SendInput`). This example installs a plain `mousedown`
//! listener in BOTH webviews as an **OBSERVER ONLY** — it records which window's
//! webview the OS actually delivered the click to and reports it; it never
//! generates an event.
//!
//! The leg runs in TWO states, selected explicitly (one per run):
//!
//! | Selector | `set_ignore_cursor_events` | The question it asks |
//! |---|---|---|
//! | `--interactive` | `false` | does the click land on the OVERLAY's webview (the surface owns input) |
//! | `--tracking` | `true` | does the click pass THROUGH to the TARGET's webview (the surface owns none) |
//!
//! The probe RECORDS both readings and asserts neither: the plan states which
//! state ships, the probe measures them.
//!
//! Flow: the overlay is shown, `READY_FOR_CLICK <x,y,w,h>` prints its **screen
//! rect in physical px** (plus `CLICK_AT <cx>,<cy>`, the centre to click), and
//! the process waits up to [`CLICK_TIMEOUT_MS`] for the harness's click. On a
//! click it prints `CLICK_RESULT=<target|overlay>` and exits 0. A click the
//! harness never delivered is `CLICK_RESULT=none` **and** a named refusal
//! (`PROBE_REFUSAL=no-click`, exit 3) — a failed instrument, never a PASS.
//!
//! How an observer reports without IPC (it cannot use IPC: neither probe window
//! label matches a capability, which is the very ACL property this spec ships, so
//! `invoke` is denied in both webviews): the listener sets a URL fragment marker
//! and attempts a top-level navigation to this app's own registered
//! `probeclick` scheme. The scheme handler answers `204` (so the document is not
//! replaced) and prints `CLICK_RECEIVED=<who>`; the fragment is the second,
//! independent channel polled through `WebviewWindow::url()`. Whichever channel
//! reports first is the reading.
//!
//! # Runtime prerequisite: the engine DLL set must sit beside the example binary
//!
//! The crate's `llama-cpp-4` dependency is `dynamic-link`, so ANY binary that
//! links this crate imports the ggml/llama DLLs at load time. Cargo copies those
//! into `target/debug/examples/` — but NOT the Vulkan loader `vulkan-1.dll`,
//! which comes from the Vulkan SDK rather than from cargo. `ggml-vulkan.dll`
//! imports `vulkan-1.dll` (exports `vkGetInstanceProcAddr`,
//! `vkGetDeviceProcAddr`, `vkGetPhysicalDeviceFeatures2`, `vkCmdCopyBuffer`, ...),
//! so the loader is resolved from the SYSTEM directory and a stale copy there
//! fails the process at load with `0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND`
//! BEFORE `main` runs (observed while building this probe: the example binary
//! died at load while `fredo.exe`, whose directory does carry `vulkan-1.dll`,
//! printed its version from the same shell). Stage the loader beside the binary
//! first:
//!
//! ```text
//! Copy-Item <repo>\apps\tauri\src-tauri\target\debug\vulkan-1.dll `
//!           <repo>\apps\tauri\src-tauri\target\debug\examples\
//! ```
//!
//! then `cargo run --example overlay_probe -- ...` from the repo root (a warm
//! tree, so the run is a second, not a rebuild).
//!
//! # Output contract
//!
//! ONE block per run on stdout, `KEY=value` per line, delimited by `PROBE_BEGIN`
//! / `PROBE_END` and terminated by `RESULT=OK`:
//!
//! | Key | What it reads |
//! |---|---|
//! | `LEG` | the leg that ran (`show`, `hide`, `move`, `resize`, `ignore-cursor-events`, `report`, `click-probe`) |
//! | `STATE` / `IGNORE_CURSOR_EVENTS` | `click-probe` only: `interactive`\|`tracking` and the flag actually applied |
//! | `CLICK_RESULT` | `click-probe` only: `target`\|`overlay`\|`none` — the webview the OS delivered the click to |
//! | `CLICK_RECEIVED` | `click-probe` only: printed the moment an observer reports, before the block |
//! | `READY_FOR_CLICK <x,y,w,h>` / `CLICK_AT <cx>,<cy>` | `click-probe` only: the overlay's screen rect (physical px) and its centre, for the harness |
//! | `CLICK_WAIT_MS` / `CLICK_AT_MS` | `click-probe` only: how long the wait ran, and when the click arrived |
//! | `RECT` | the overlay's creation rect, `x,y,w,h` in logical px |
//! | `TARGET_LABEL` / `TARGET_TITLE` / `TARGET_HWND` | the opaque target window |
//! | `OVERLAY_LABEL` / `OVERLAY_TITLE` / `OVERLAY_HWND` / `OVERLAY_GENERATION` | the overlay window |
//! | `FOREGROUND_BEFORE` / `FOREGROUND_AFTER` | which Fredo window holds the OS focus: `<label>;hwnd=<…>;title=<…>`, or `none` (a foreign window does) |
//! | `TARGET_FOCUSED_BEFORE` / `_AFTER` | the target's own `is_focused()` |
//! | `OVERLAY_FOCUSED_BEFORE` / `_AFTER` | the overlay's own `is_focused()` (`click-probe`: before the click prompt / after the click) |
//! | `OVERLAY_VISIBLE_BEFORE` / `_AFTER` | the overlay's `is_visible()` |
//! | `TARGET_FOCUS_EVENTS` | the target's `Focused(bool)` events, `Focused(true)@123ms,...` |
//! | `ACTION_CALL_MS` / `ACTION_RETURNED_MS` | monotonic ms since probe start, around the leg's action |
//! | `LOAD_STARTED_MS` / `PAINT_MS` | the overlay webview's first page-load `Started` / `Finished` (first paint proxy) |
//! | `SETTLE_MS` | the bounded settle between the action and the after-read |
//! | `HOLDING <ms>` | the windows stay alive this long after the block (0 = exiting now) |
//!
//! # Honest limits (disclosed, not hidden)
//!
//! * `FOREGROUND_*` is the OS focus read through **this process's own windows**
//!   (`is_focused()` per window). `none` therefore means "no Fredo window holds
//!   the foreground", which is exactly the reading the focus-steal leg needs — but
//!   it does not name the FOREIGN window. `GetForegroundWindow` is not reachable
//!   from here: this crate carries no `windows` crate dependency and the probe may
//!   not add one. The committed QA harness
//!   (`.opencode/tests/companion-overlay/fixtures/window-control.ps1`) reads the
//!   real OS foreground and is the instrument for that half.
//! * `PAINT_MS` is the overlay webview's **first document load**, not a
//!   compositor-level frame. The overlay is created hidden, so the load normally
//!   finishes BEFORE `show()` — both timestamps are printed so the reading is
//!   unambiguous. Whether the box flashes white on show is a screenshot reading.
//! * `--ignore-cursor-events` sets the flag and reports it; `--click-probe`
//!   measures whether a REAL click then reaches the overlay or the target. What
//!   the click does once it arrives (focus, activation, the composer) is still a
//!   screenshot/human reading — the probe reports delivery, not behaviour.
//! * A `CLICK_RESULT=none` is an instrument failure, not a product defect: it
//!   means the harness's click never reached either webview. It is reported as a
//!   named refusal with a non-zero exit so it can never be read as a PASS.

use std::borrow::Cow;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use clap::Parser;
use fredo_lib::infrastructure::companion_overlay::{CompanionOverlay, OVERLAY_WINDOW_LABEL};
use tauri::http::Response;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

/// The opaque target window the overlay is drawn over.
const TARGET_LABEL: &str = "probe-target";
const TARGET_TITLE: &str = "Fredo Overlay Probe Target";

/// The overlay's creation size when `--rect` is absent and the target has no
/// readable geometry yet.
const FALLBACK_RECT: (f64, f64, f64, f64) = (120.0, 120.0, 360.0, 220.0);

/// How long the windows get to settle after creation, before the BEFORE read.
const START_SETTLE_MS: u64 = 400;

/// The bounded settle between the leg's action and the AFTER read.
const SETTLE_MS: u64 = 250;

/// The registered scheme the click observers report through. Tauri serves a
/// custom scheme as `http://<scheme>.localhost/…` on Windows and as
/// `<scheme>://localhost/…` elsewhere, so the URL is built per platform.
const CLICK_SCHEME: &str = "probeclick";

/// The fragment marker the click observers set as the second, independent
/// reporting channel (read back through `WebviewWindow::url()`).
const CLICK_FRAGMENT_PREFIX: &str = "probe-click-";

/// How long a `--click-probe` run waits for the harness's real click. A wait that
/// expires is a named refusal, never a PASS.
const CLICK_TIMEOUT_MS: u64 = 20_000;

/// How long the click-probe waits for both documents to finish loading before it
/// refuses: the observers can only be installed on a loaded document.
const PAGE_LOAD_TIMEOUT_MS: u64 = 10_000;

/// The `--click-probe` state selector: what the overlay's cursor-event flag is.
#[derive(Debug, Clone, Copy)]
enum ClickState {
    /// The overlay is NOT click-through — the click should reach ITS webview.
    Interactive,
    /// The overlay ignores cursor events — the click should reach the TARGET.
    Tracking,
}

impl ClickState {
    fn name(&self) -> &'static str {
        match self {
            ClickState::Interactive => "interactive",
            ClickState::Tracking => "tracking",
        }
    }

    /// The value applied with `set_ignore_cursor_events`.
    fn ignore_cursor_events(&self) -> bool {
        match self {
            ClickState::Interactive => false,
            ClickState::Tracking => true,
        }
    }
}

/// The requested probe leg. Exactly one per run.
#[derive(Debug)]
enum Leg {
    Show,
    Hide,
    Move(f64, f64),
    Resize(f64, f64),
    IgnoreCursorEvents,
    Report,
    ClickProbe(ClickState),
}

impl Leg {
    fn name(&self) -> &'static str {
        match self {
            Leg::Show => "show",
            Leg::Hide => "hide",
            Leg::Move(_, _) => "move",
            Leg::Resize(_, _) => "resize",
            Leg::IgnoreCursorEvents => "ignore-cursor-events",
            Leg::Report => "report",
            Leg::ClickProbe(_) => "click-probe",
        }
    }
}

/// The probe's command line (clap owns parsing; the leg is resolved by hand so a
/// refusal can name what was wrong).
#[derive(Debug, Parser)]
#[command(
    name = "overlay_probe",
    about = "Spec #3383 ST-1 — standalone companion-overlay mechanism probe (not shipped)"
)]
struct ProbeArgs {
    /// Show the overlay (the flash / focus-steal leg).
    #[arg(long)]
    show: bool,

    /// Hide the overlay (the covered leg).
    #[arg(long)]
    hide: bool,

    /// Move the overlay to X Y (logical px).
    #[arg(long = "move", num_args = 2, value_names = ["X", "Y"])]
    move_to: Option<Vec<f64>>,

    /// Resize the overlay to W H (logical px).
    #[arg(long, num_args = 2, value_names = ["W", "H"])]
    resize: Option<Vec<f64>>,

    /// Set the overlay's ignore-cursor-events flag (click-through while tracking).
    #[arg(long)]
    ignore_cursor_events: bool,

    /// Take no action; report the current state.
    #[arg(long)]
    report: bool,

    /// Prove whether a REAL click over the overlay reaches the overlay or passes
    /// through to the target. Requires exactly one of --interactive/--tracking;
    /// the click itself is injected by the QA harness, never by this process.
    #[arg(long)]
    click_probe: bool,

    /// `--click-probe` state: cursor events are NOT ignored (the surface owns input).
    #[arg(long)]
    interactive: bool,

    /// `--click-probe` state: cursor events ARE ignored (the surface is click-through).
    #[arg(long)]
    tracking: bool,

    /// The overlay's creation rect X Y W H (logical px). Defaults to the target's
    /// client rect.
    #[arg(long, num_args = 4, value_names = ["X", "Y", "W", "H"])]
    rect: Option<Vec<f64>>,

    /// Keep the windows alive this many milliseconds after the leg, so the
    /// tester can capture them.
    #[arg(long, default_value_t = 0)]
    hold: u64,
}

impl ProbeArgs {
    /// Resolve the ONE requested leg, or return a named refusal.
    fn resolve_leg(&self) -> Result<Leg, String> {
        let mut legs: Vec<Leg> = Vec::new();
        if self.show {
            legs.push(Leg::Show);
        }
        if self.hide {
            legs.push(Leg::Hide);
        }
        if let Some(values) = &self.move_to {
            let (x, y) = pair(values, "--move")?;
            legs.push(Leg::Move(x, y));
        }
        if let Some(values) = &self.resize {
            let (width, height) = pair(values, "--resize")?;
            legs.push(Leg::Resize(width, height));
        }
        if self.ignore_cursor_events {
            legs.push(Leg::IgnoreCursorEvents);
        }
        if self.report {
            legs.push(Leg::Report);
        }
        if self.click_probe {
            // The state selector is REQUIRED and exclusive: a run that leaves it
            // implicit would make the two readings indistinguishable.
            let state = match (self.interactive, self.tracking) {
                (true, false) => ClickState::Interactive,
                (false, true) => ClickState::Tracking,
                (false, false) => {
                    return Err(
                        "bad-state (--click-probe needs exactly one of --interactive --tracking)"
                            .to_string(),
                    )
                }
                (true, true) => {
                    return Err(
                        "bad-state (--interactive and --tracking are exclusive)".to_string()
                    )
                }
            };
            legs.push(Leg::ClickProbe(state));
        } else if self.interactive || self.tracking {
            return Err(
                "bad-state (--interactive/--tracking only select a state for --click-probe)"
                    .to_string(),
            );
        }

        match legs.len() {
            1 => Ok(legs.remove(0)),
            0 => Err("no-leg (pass exactly one of --show --hide --move --resize \
                      --ignore-cursor-events --report --click-probe)"
                .to_string()),
            _ => Err("too-many-legs (pass exactly one leg per run)".to_string()),
        }
    }

    /// The overlay's creation rect, or the named refusal.
    fn resolve_rect(&self) -> Result<Option<(f64, f64, f64, f64)>, String> {
        match &self.rect {
            None => Ok(None),
            Some(values) if values.len() == 4 => Ok(Some((
                values[0], values[1], values[2], values[3],
            ))),
            Some(_) => Err("bad-rect (--rect needs four numbers: X Y W H)".to_string()),
        }
    }
}

/// Read a two-number argument, or return a named refusal.
fn pair(values: &[f64], flag: &str) -> Result<(f64, f64), String> {
    match values {
        [first, second] => Ok((*first, *second)),
        _ => Err(format!("bad-value ({flag} needs two numbers)")),
    }
}

/// The overlay webview's load lifecycle, as observed by the page-load hook the
/// seam installs. Written on the main thread, read by the leg task.
#[derive(Debug, Default)]
struct PaintSink {
    started_ms: Option<u128>,
    finished_ms: Option<u128>,
}

/// One observation of the windows' focus/visibility state.
#[derive(Debug)]
struct Snapshot {
    foreground: String,
    target_focused: String,
    overlay_focused: String,
    overlay_visible: String,
}

/// One click observer's report: WHICH webview the OS delivered the click to, and
/// which channel carried the reading.
#[derive(Debug, Clone)]
struct ClickReport {
    who: String,
    channel: String,
}

/// The `--click-probe` reading. `result` is `target`, `overlay` or `none`; a
/// `timed_out` reading is an instrument failure and is reported as a refusal.
#[derive(Debug)]
struct ClickReading {
    result: String,
    channel: String,
    wait_ms: u128,
    at_ms: String,
    timed_out: bool,
}

/// The probe's shared observation points: written on the main thread by Tauri's
/// callbacks and the scheme handler, read by the leg task. All `Arc`-owned, so the
/// task holds its own clones and the set stays one argument.
struct Observation {
    /// The target's `Focused(bool)` events.
    focus_events: Arc<Mutex<Vec<String>>>,
    /// The overlay webview's page-load lifecycle.
    overlay_load: Arc<Mutex<PaintSink>>,
    /// The target webview's page-load lifecycle.
    target_load: Arc<Mutex<PaintSink>>,
    /// The click observers' reports.
    click_reports: Arc<Mutex<Vec<ClickReport>>>,
}

fn main() {
    let args = ProbeArgs::parse();

    let leg = match args.resolve_leg() {
        Ok(leg) => leg,
        Err(refusal) => {
            println!("PROBE_REFUSAL={refusal}");
            std::process::exit(2);
        }
    };
    let rect = match args.resolve_rect() {
        Ok(rect) => rect,
        Err(refusal) => {
            println!("PROBE_REFUSAL={refusal}");
            std::process::exit(2);
        }
    };

    let started = Instant::now();
    let observation = Observation {
        focus_events: Arc::new(Mutex::new(Vec::new())),
        overlay_load: Arc::new(Mutex::new(PaintSink::default())),
        target_load: Arc::new(Mutex::new(PaintSink::default())),
        click_reports: Arc::new(Mutex::new(Vec::new())),
    };
    // The click observers' report channel (see the module header): a custom scheme
    // this app registers, reached by the observer's own navigation. Deliberately
    // NOT IPC — neither probe window label matches a capability, so `invoke` is
    // denied in both webviews, which is the ACL property this spec ships.
    let click_sink = observation.click_reports.clone();

    let builder = tauri::Builder::default()
        .register_uri_scheme_protocol(CLICK_SCHEME, move |_context, request| {
            let who = click_who(request.uri().query());
            println!("CLICK_RECEIVED={who}");
            use std::io::Write;
            let _ = std::io::stdout().flush();
            if let Ok(mut reports) = click_sink.lock() {
                reports.push(ClickReport {
                    who: who.to_string(),
                    channel: "scheme".to_string(),
                });
            }
            // 204 No Content: the REQUEST is the reading, and no document is
            // served, so the page the observer fired from is not replaced.
            Response::builder()
                .status(204)
                .body(Cow::Owned(Vec::<u8>::new()))
                .unwrap_or_else(|_| Response::new(Cow::Owned(Vec::<u8>::new())))
        })
        .setup(move |app| {
            if let Err(error) = start_probe(app, &args, leg, rect, started, &observation) {
                println!("PROBE_REFUSAL=setup-failed ({error})");
                std::process::exit(2);
            }
            Ok(())
        });

    let app = match builder.build(tauri::generate_context!()) {
        Ok(app) => app,
        Err(error) => {
            println!("PROBE_REFUSAL=app-build-failed ({error})");
            std::process::exit(2);
        }
    };

    app.run(|_app, _event| {});
}

/// Create the target and the overlay, wire the observation points, then hand the
/// requested leg to the async runtime (the event loop must be running for the
/// page-load and focus callbacks to be delivered).
fn start_probe(
    app: &tauri::App,
    args: &ProbeArgs,
    leg: Leg,
    rect: Option<(f64, f64, f64, f64)>,
    started: Instant,
    observation: &Observation,
) -> Result<()> {
    let handle = app.handle().clone();

    // The target's own page-load sink: the click-probe installs its observer only
    // on a LOADED document, so the leg has to know when that happened.
    let target_load_sink = observation.target_load.clone();

    let target = WebviewWindowBuilder::new(
        app,
        TARGET_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title(TARGET_TITLE)
    .inner_size(900.0, 600.0)
    .position(80.0, 80.0)
    .resizable(true)
    .on_page_load(move |_window, payload| {
        record_load(&target_load_sink, payload.event(), started);
    })
    .build()
    .context("the probe target window could not be created")?;
    target
        .show()
        .context("the probe target window could not be shown")?;
    target
        .set_focus()
        .context("the probe target window could not be focused")?;

    // The target's Focused(bool) stream: the OS-level signal the product's
    // hide/restore rule is built on.
    let focus_sink = observation.focus_events.clone();
    target.on_window_event(move |event| {
        if let WindowEvent::Focused(focused) = event {
            if let Ok(mut events) = focus_sink.lock() {
                events.push(format!("Focused({focused})@{}ms", elapsed_ms(started)));
            }
        }
    });

    let (x, y, width, height) = match rect {
        Some(rect) => rect,
        None => target_rect_logical(&target).unwrap_or(FALLBACK_RECT),
    };

    // The PAINT observation point: the seam installs this hook on the builder, so
    // the overlay webview's first load is stamped before `show()` is ever called.
    let paint_sink = observation.overlay_load.clone();
    let overlay = CompanionOverlay::create_on_demand_observed(
        &handle,
        x,
        y,
        width,
        height,
        move |event| {
            record_load(&paint_sink, event, started);
        },
    )?;

    let hold_ms = args.hold;
    let leg_name = leg.name();
    let target_handle = handle.clone();
    let focus_sink = observation.focus_events.clone();
    let paint_sink = observation.overlay_load.clone();
    let target_load = observation.target_load.clone();
    let click_sink = observation.click_reports.clone();
    let rect_text = format!("{x},{y},{width},{height}");

    tauri::async_runtime::spawn(async move {
        // Let the windows settle: creation, the page loads and the OS focus
        // assignment are all asynchronous.
        tokio::time::sleep(Duration::from_millis(START_SETTLE_MS)).await;

        let click_state = match &leg {
            Leg::ClickProbe(state) => Some(*state),
            _ => None,
        };

        let action_call_ms = elapsed_ms(started);
        let action = match &leg {
            Leg::Show => overlay.show(),
            Leg::Hide => overlay.hide(),
            Leg::Move(x, y) => overlay.position(*x, *y),
            Leg::Resize(width, height) => overlay.resize(*width, *height),
            Leg::IgnoreCursorEvents => overlay
                .window()
                .set_ignore_cursor_events(true)
                .context("the overlay's ignore-cursor-events flag could not be set"),
            Leg::Report => Ok(()),
            Leg::ClickProbe(state) => overlay.show().and_then(|()| {
                overlay
                    .window()
                    .set_ignore_cursor_events(state.ignore_cursor_events())
                    .context("the overlay's cursor-event flag could not be set")
            }),
        };
        let action_returned_ms = elapsed_ms(started);

        if let Err(error) = action {
            println!("PROBE_REFUSAL=action-failed ({leg_name}: {error})");
            target_handle.exit(3);
            return;
        }

        // A bounded settle, then read: `show()`/`hide()` reach the compositor
        // and the OS focus arbiter asynchronously.
        tokio::time::sleep(Duration::from_millis(SETTLE_MS)).await;

        // The BEFORE read. For `--click-probe` this is "just before the click
        // prompt"; for every other leg it is the settle after the action.
        let mut refusal: Option<String> = None;
        let mut click_result: Option<ClickReading> = None;
        let before = if let Some(state) = click_state {
            // The observers go in only on a LOADED document, so this waits
            // (bounded) for both loads: an unarmed observer would report `none`,
            // and `none` must never be read as a result.
            if let Err(error) =
                arm_click_observers(&target, &overlay, &target_load, &paint_sink).await
            {
                println!("PROBE_REFUSAL=observers-not-armed ({error})");
                target_handle.exit(3);
                return;
            }

            let snapshot = observe(&target_handle, &target, &overlay);

            // Prompt with the overlay's EXACT screen rect, then wait for the
            // harness's real click (nothing here synthesises one).
            if let Err(error) = print_ready_for_click(&overlay) {
                println!("PROBE_REFUSAL=rect-unreadable ({error})");
                target_handle.exit(3);
                return;
            }
            let reading = wait_for_click(&target, &overlay, &click_sink, started).await;
            if reading.timed_out {
                refusal = Some(format!(
                    "no-click (the harness delivered no click to either webview within \
                     {CLICK_TIMEOUT_MS} ms — a failed instrument, not a result; state {})",
                    state.name()
                ));
            }
            click_result = Some(reading);
            snapshot
        } else {
            observe(&target_handle, &target, &overlay)
        };

        let after = observe(&target_handle, &target, &overlay);

        let events = focus_sink
            .lock()
            .map(|events| {
                if events.is_empty() {
                    "none".to_string()
                } else {
                    events.join(",")
                }
            })
            .unwrap_or_else(|_| "unreadable".to_string());
        let (load_started_ms, paint_ms) = paint_sink
            .lock()
            .map(|sink| {
                (
                    sink.started_ms
                        .map(|ms| ms.to_string())
                        .unwrap_or_else(|| "unobserved".to_string()),
                    sink.finished_ms
                        .map(|ms| ms.to_string())
                        .unwrap_or_else(|| "unobserved".to_string()),
                )
            })
            .unwrap_or_else(|_| ("unreadable".to_string(), "unreadable".to_string()));

        println!("PROBE_BEGIN");
        println!("LEG={leg_name}");
        if let Some(state) = click_state {
            println!("STATE={}", state.name());
            println!("IGNORE_CURSOR_EVENTS={}", state.ignore_cursor_events());
        }
        if let Some(reading) = &click_result {
            println!("CLICK_RESULT={}", reading.result);
            println!("CLICK_CHANNEL={}", reading.channel);
            println!("CLICK_WAIT_MS={}", reading.wait_ms);
            println!("CLICK_AT_MS={}", reading.at_ms);
        }
        println!("RECT={rect_text}");
        println!("SETTLE_MS={SETTLE_MS}");
        println!("TARGET_LABEL={TARGET_LABEL}");
        println!("TARGET_TITLE={}", title_of(&target));
        println!("TARGET_HWND={}", hwnd_of(&target));
        println!("TARGET_FOCUSED_BEFORE={}", before.target_focused);
        println!("TARGET_FOCUSED_AFTER={}", after.target_focused);
        println!("TARGET_FOCUS_EVENTS={events}");
        println!("OVERLAY_LABEL={OVERLAY_WINDOW_LABEL}");
        println!("OVERLAY_TITLE={}", title_of(overlay.window()));
        println!("OVERLAY_HWND={}", hwnd_of(overlay.window()));
        println!("OVERLAY_GENERATION={}", overlay.generation());
        println!("OVERLAY_VISIBLE_BEFORE={}", before.overlay_visible);
        println!("OVERLAY_VISIBLE_AFTER={}", after.overlay_visible);
        println!("OVERLAY_FOCUSED_BEFORE={}", before.overlay_focused);
        println!("OVERLAY_FOCUSED_AFTER={}", after.overlay_focused);
        println!("FOREGROUND_BEFORE={}", before.foreground);
        println!("FOREGROUND_AFTER={}", after.foreground);
        println!("ACTION_CALL_MS={action_call_ms}");
        println!("ACTION_RETURNED_MS={action_returned_ms}");
        println!("LOAD_STARTED_MS={load_started_ms}");
        println!("PAINT_MS={paint_ms}");
        println!("PROBE_END");
        match &refusal {
            None => println!("RESULT=OK"),
            Some(reason) => {
                println!("RESULT=FAILED");
                println!("PROBE_REFUSAL={reason}");
            }
        }
        println!("HOLDING {hold_ms}");

        // Flush BEFORE holding: the tester reads the block while the windows are
        // still up, then captures them.
        use std::io::Write;
        let _ = std::io::stdout().flush();

        if hold_ms > 0 {
            tokio::time::sleep(Duration::from_millis(hold_ms)).await;
        }
        target_handle.exit(if refusal.is_some() { 3 } else { 0 });
    });

    Ok(())
}

/// Read the current focus/visibility state of both windows.
fn observe(handle: &AppHandle, target: &WebviewWindow, overlay: &CompanionOverlay) -> Snapshot {
    Snapshot {
        foreground: foreground_owner(handle),
        target_focused: flag(target.is_focused()),
        overlay_focused: flag(overlay.window().is_focused()),
        overlay_visible: flag(overlay.window().is_visible()),
    }
}

/// The label of the Fredo window that holds the OS focus, with its native handle
/// and OS title, or `none`.
///
/// Read through this process's own windows only — see the module header's honest
/// limits: a FOREIGN foreground window reads as `none`.
fn foreground_owner(handle: &AppHandle) -> String {
    let mut focused: Vec<(String, String)> = handle
        .webview_windows()
        .into_iter()
        .filter(|(_, window)| window.is_focused().unwrap_or(false))
        .map(|(label, window)| {
            let text = format!(
                "{label};hwnd={};title={}",
                hwnd_of(&window),
                title_of(&window)
            );
            (label, text)
        })
        .collect();
    focused.sort();
    if focused.is_empty() {
        "none".to_string()
    } else {
        focused
            .into_iter()
            .map(|(_, text)| text)
            .collect::<Vec<_>>()
            .join(",")
    }
}

/// A boolean read as a stable string; an unreadable flag is named, never guessed.
fn flag(value: tauri::Result<bool>) -> String {
    match value {
        Ok(value) => value.to_string(),
        Err(_) => "unknown".to_string(),
    }
}

/// A window's OS title, or a named absence.
fn title_of(window: &WebviewWindow) -> String {
    match window.title() {
        Ok(title) => title.replace(' ', "_"),
        Err(_) => "unavailable".to_string(),
    }
}

/// The window's native handle, on the platform that has one.
#[cfg(windows)]
fn hwnd_of(window: &WebviewWindow) -> String {
    match window.hwnd() {
        Ok(hwnd) => format!("{hwnd:?}"),
        Err(_) => "unavailable".to_string(),
    }
}

/// No native window handle is exposed on this platform by the probe.
#[cfg(not(windows))]
fn hwnd_of(_window: &WebviewWindow) -> String {
    "unsupported".to_string()
}

/// The target's client rect in LOGICAL pixels (the space the overlay's
/// `position`/`inner_size` speak), converted from the physical pixels Tauri
/// reports.
fn target_rect_logical(target: &WebviewWindow) -> Result<(f64, f64, f64, f64)> {
    let scale = target
        .scale_factor()
        .context("the target's scale factor could not be read")?;
    let position = target
        .inner_position()
        .context("the target's position could not be read")?;
    let size = target
        .inner_size()
        .context("the target's size could not be read")?;
    Ok((
        f64::from(position.x) / scale,
        f64::from(position.y) / scale,
        f64::from(size.width) / scale,
        f64::from(size.height) / scale,
    ))
}

/// Monotonic milliseconds since probe start.
fn elapsed_ms(started: Instant) -> u128 {
    started.elapsed().as_millis()
}

// ─────────────────────────────────────────────────────────────────────────────
// The click-probe leg
// ─────────────────────────────────────────────────────────────────────────────

/// Record a webview's page-load lifecycle in its sink (first event of each kind).
fn record_load(sink: &Arc<Mutex<PaintSink>>, event: PageLoadEvent, started: Instant) {
    let Ok(mut sink) = sink.lock() else {
        return;
    };
    if event == PageLoadEvent::Started && sink.started_ms.is_none() {
        sink.started_ms = Some(elapsed_ms(started));
    } else if event == PageLoadEvent::Finished && sink.finished_ms.is_none() {
        sink.finished_ms = Some(elapsed_ms(started));
    }
}

/// Whether that webview's first document load has finished.
fn load_finished(sink: &Arc<Mutex<PaintSink>>) -> bool {
    sink.lock()
        .map(|sink| sink.finished_ms.is_some())
        .unwrap_or(false)
}

/// The URL an observer navigates to when it reports, per platform (Tauri serves a
/// custom scheme as `http://<scheme>.localhost/…` on Windows).
fn click_url(who: &str) -> String {
    if cfg!(windows) {
        format!("http://{CLICK_SCHEME}.localhost/click?who={who}")
    } else {
        format!("{CLICK_SCHEME}://localhost/click?who={who}")
    }
}

/// The OBSERVER the click-probe installs in a webview.
///
/// It generates NOTHING: it runs only when the OS delivers a real mousedown to
/// this webview, and then reports through two independent channels — the URL
/// fragment marker (polled through `WebviewWindow::url()`) and a navigation to
/// this app's own registered scheme (whose handler answers `204`, so the page is
/// not replaced). Both say the same thing: THIS webview received the click.
fn click_observer_script(who: &str) -> String {
    format!(
        r##"(function () {{
  if (window.__FREDO_PROBE_CLICK__) {{ return; }}
  window.__FREDO_PROBE_CLICK__ = true;
  window.addEventListener("mousedown", function () {{
    if (window.__FREDO_PROBE_CLICK_FIRED__) {{ return; }}
    window.__FREDO_PROBE_CLICK_FIRED__ = true;
    try {{ window.location.hash = "#{fragment}{who}"; }} catch (error) {{}}
    try {{ window.location.href = "{url}"; }} catch (error) {{}}
  }}, true);
}})();"##,
        fragment = CLICK_FRAGMENT_PREFIX,
        who = who,
        url = click_url(who)
    )
}

/// Which webview an observer report is about, from the scheme request's query.
fn click_who(query: Option<&str>) -> &'static str {
    match query {
        Some(query) if query.contains("who=overlay") => "overlay",
        Some(query) if query.contains("who=target") => "target",
        _ => "unknown",
    }
}

/// Whether a webview's URL already carries the fragment marker an observer sets.
fn url_has_click_marker(window: &WebviewWindow, who: &str) -> bool {
    let marker = format!("#{CLICK_FRAGMENT_PREFIX}{who}");
    window
        .url()
        .map(|url| url.as_str().contains(&marker))
        .unwrap_or(false)
}

/// Wait (bounded) for both documents to finish loading, then install the
/// observers. A document that never loads is a named refusal: the observers can
/// only be armed on a loaded document, and an unarmed observer reports `none`.
async fn arm_click_observers(
    target: &WebviewWindow,
    overlay: &CompanionOverlay,
    target_load: &Arc<Mutex<PaintSink>>,
    overlay_load: &Arc<Mutex<PaintSink>>,
) -> Result<()> {
    let began = Instant::now();
    loop {
        let target_ready = load_finished(target_load);
        let overlay_ready = load_finished(overlay_load);
        if target_ready && overlay_ready {
            break;
        }
        if began.elapsed() >= Duration::from_millis(PAGE_LOAD_TIMEOUT_MS) {
            return Err(anyhow::anyhow!(
                "documents-not-loaded (target_finished={target_ready}, \
                 overlay_finished={overlay_ready} after {PAGE_LOAD_TIMEOUT_MS} ms; the click \
                 observers can only be installed on a loaded document)"
            ));
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }

    target
        .eval(click_observer_script("target"))
        .context("the target's click observer could not be installed")?;
    overlay
        .window()
        .eval(click_observer_script("overlay"))
        .context("the overlay's click observer could not be installed")?;
    Ok(())
}

/// Print the overlay's EXACT screen rect (physical px) and its centre, so the
/// harness clicks inside it.
fn print_ready_for_click(overlay: &CompanionOverlay) -> Result<()> {
    let position = overlay
        .window()
        .inner_position()
        .context("the overlay's screen position could not be read")?;
    let size = overlay
        .window()
        .inner_size()
        .context("the overlay's screen size could not be read")?;
    let (x, y) = (position.x, position.y);
    let (width, height) = (size.width, size.height);
    let centre_x = x + (width / 2) as i32;
    let centre_y = y + (height / 2) as i32;
    println!("READY_FOR_CLICK {x},{y},{width},{height}");
    println!("CLICK_AT {centre_x},{centre_y}");
    use std::io::Write;
    let _ = std::io::stdout().flush();
    Ok(())
}

/// Wait (bounded by [`CLICK_TIMEOUT_MS`]) for an observer report.
///
/// Two independent channels are polled: the registered scheme's handler (which
/// already printed `CLICK_RECEIVED`) and the URL fragment marker. The first one
/// that reports is the reading; nothing is ever synthesised here.
async fn wait_for_click(
    target: &WebviewWindow,
    overlay: &CompanionOverlay,
    reports: &Arc<Mutex<Vec<ClickReport>>>,
    started: Instant,
) -> ClickReading {
    let began = Instant::now();
    loop {
        let mut reading = None;
        if let Ok(reports) = reports.lock() {
            if let Some(report) = reports.first() {
                reading = Some(ClickReading {
                    result: report.who.clone(),
                    channel: report.channel.clone(),
                    wait_ms: began.elapsed().as_millis(),
                    at_ms: elapsed_ms(started).to_string(),
                    timed_out: false,
                });
            }
        }
        if reading.is_none() {
            for (who, window) in [("overlay", overlay.window()), ("target", target)] {
                if url_has_click_marker(window, who) {
                    println!("CLICK_RECEIVED={who}");
                    reading = Some(ClickReading {
                        result: who.to_string(),
                        channel: "fragment".to_string(),
                        wait_ms: began.elapsed().as_millis(),
                        at_ms: elapsed_ms(started).to_string(),
                        timed_out: false,
                    });
                    break;
                }
            }
        }
        if let Some(reading) = reading {
            return reading;
        }

        if began.elapsed() >= Duration::from_millis(CLICK_TIMEOUT_MS) {
            return ClickReading {
                result: "none".to_string(),
                channel: "none".to_string(),
                wait_ms: began.elapsed().as_millis(),
                at_ms: "never".to_string(),
                timed_out: true,
            };
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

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
//! ```
//!
//! Exactly ONE leg is required. Zero legs, more than one leg, a malformed value
//! or a leg that cannot run prints a named `PROBE_REFUSAL=...` line and exits
//! non-zero — never a silent 0.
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
//! | `LEG` | the leg that ran (`show`, `hide`, `move`, `resize`, `ignore-cursor-events`, `report`) |
//! | `RECT` | the overlay's creation rect, `x,y,w,h` in logical px |
//! | `TARGET_LABEL` / `TARGET_TITLE` / `TARGET_HWND` | the opaque target window |
//! | `OVERLAY_LABEL` / `OVERLAY_TITLE` / `OVERLAY_HWND` / `OVERLAY_GENERATION` | the overlay window |
//! | `FOREGROUND_BEFORE` / `FOREGROUND_AFTER` | which Fredo window holds the OS focus (`none` = a foreign window does) |
//! | `TARGET_FOCUSED_BEFORE` / `_AFTER` | the target's own `is_focused()` |
//! | `OVERLAY_FOCUSED_BEFORE` / `_AFTER` | the overlay's own `is_focused()` |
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
//! * `--ignore-cursor-events` sets the flag and reports; whether clicks then pass
//!   through is a human/screenshot reading, not a value this process can assert.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use clap::Parser;
use fredo_lib::infrastructure::companion_overlay::{CompanionOverlay, OVERLAY_WINDOW_LABEL};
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

/// The requested probe leg. Exactly one per run.
#[derive(Debug)]
enum Leg {
    Show,
    Hide,
    Move(f64, f64),
    Resize(f64, f64),
    IgnoreCursorEvents,
    Report,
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

        match legs.len() {
            1 => Ok(legs.remove(0)),
            0 => Err("no-leg (pass exactly one of --show --hide --move --resize \
                      --ignore-cursor-events --report)"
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
    let focus_events: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let paint: Arc<Mutex<PaintSink>> = Arc::new(Mutex::new(PaintSink::default()));

    let builder = tauri::Builder::default().setup(move |app| {
        if let Err(error) = start_probe(app, &args, leg, rect, started, &focus_events, &paint) {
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
    focus_events: &Arc<Mutex<Vec<String>>>,
    paint: &Arc<Mutex<PaintSink>>,
) -> Result<()> {
    let handle = app.handle().clone();

    let target = WebviewWindowBuilder::new(
        app,
        TARGET_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title(TARGET_TITLE)
    .inner_size(900.0, 600.0)
    .position(80.0, 80.0)
    .resizable(true)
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
    let focus_sink = focus_events.clone();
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
    let paint_sink = paint.clone();
    let overlay = CompanionOverlay::create_on_demand_observed(
        &handle,
        x,
        y,
        width,
        height,
        move |event| {
            let Ok(mut sink) = paint_sink.lock() else {
                return;
            };
            if event == PageLoadEvent::Started && sink.started_ms.is_none() {
                sink.started_ms = Some(elapsed_ms(started));
            } else if event == PageLoadEvent::Finished && sink.finished_ms.is_none() {
                sink.finished_ms = Some(elapsed_ms(started));
            }
        },
    )?;

    let hold_ms = args.hold;
    let leg_name = leg.name();
    let target_handle = handle.clone();
    let focus_sink = focus_events.clone();
    let paint_sink = paint.clone();
    let rect_text = format!("{x},{y},{width},{height}");

    tauri::async_runtime::spawn(async move {
        // Let the windows settle: creation, the target's page load and the OS
        // focus assignment are all asynchronous.
        tokio::time::sleep(Duration::from_millis(START_SETTLE_MS)).await;

        let before = observe(&target_handle, &target, &overlay);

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
        println!("RESULT=OK");
        println!("HOLDING {hold_ms}");

        // Flush BEFORE holding: the tester reads the block while the windows are
        // still up, then captures them.
        use std::io::Write;
        let _ = std::io::stdout().flush();

        if hold_ms > 0 {
            tokio::time::sleep(Duration::from_millis(hold_ms)).await;
        }
        target_handle.exit(0);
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

/// The label of the Fredo window that holds the OS focus, or `none`.
///
/// Read through this process's own windows only — see the module header's honest
/// limits.
fn foreground_owner(handle: &AppHandle) -> String {
    let mut focused: Vec<String> = handle
        .webview_windows()
        .into_iter()
        .filter(|(_, window)| window.is_focused().unwrap_or(false))
        .map(|(label, _)| label)
        .collect();
    focused.sort();
    if focused.is_empty() {
        "none".to_string()
    } else {
        focused.join(",")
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

//! Window lifecycle for installed applications (Spec #3147, ST-4).
//!
//! # What this module owns
//!
//! Exactly five things, and nothing else:
//!
//! 1. **The window route and the document URL (Spec #3502).** The window is built
//!    at the Fredo-bundle host route ([`installed_app_host_route`]:
//!    `index.html?view=installed-app&id=<id>`), so the host window loads Fredo's
//!    own bundle and can host the companion over the framed application. The
//!    third-party application's own document stays at the URL the `fredoapp`
//!    handler ([`super::scheme`]) actually serves — `<origin>/<id>/`
//!    ([`installed_app_document_url`]), where the origin is Tauri's own mapping of
//!    the registered scheme (`http://fredoapp.localhost` on Windows/Android,
//!    `fredoapp://localhost` elsewhere; tauri 2.10.3 `src/webview/mod.rs:1705-1717`)
//!    — and the host route frames it in a cross-origin iframe. The window URL is
//!    never the document URL.
//! 2. **The label.** `installed-<id>` — [`INSTALLED_APP_WINDOW_LABEL_PREFIX`]
//!    plus the id, derived by the ONE function in [`super::store`]
//!    ([`store::window_label_for`]). The prefix cannot match any shipped
//!    capability's `windows` glob (`main`, `terminal`, `doom`, `app-*`), which is
//!    what makes the child's ACL refusal real.
//! 3. **The singleton.** A live `installed-<id>` window is focused and returned
//!    from, never rebuilt — so "open" twice is one window (AC-5's re-open).
//! 4. **The close path.** Closing destroys the window, which destroys the
//!    document; that *is* how an installed application stops running (there is
//!    no `unmount` in the contract). No window → `false`, not an error.
//! 5. **The window geometry read (Spec #3244, ST-3).** [`installed_app_window_rect`]
//!    reports a live window's CLIENT area in physical pixels (and
//!    [`installed_app_screen_rect`] exposes it to the built-in window class), so
//!    the companion's screen-read seam can capture exactly the rectangle the
//!    application paints. Read-only: it neither builds nor focuses a window.
//!
//! # Nothing happens at startup (R-5.1 / R-5.5)
//!
//! No `installed-*` window exists until [`super::commands_window::installed_app_open`]
//! is called. This module is not reached from `lib.rs`'s setup closure, and no
//! const or static here reads the install root: building a window is the only
//! side effect in the file, and only a command performs it.
//!
//! # Verify before the window exists (AC-4.4) — the registry arm
//!
//! [`resolve_open_target`] resolves the application's **source** through the ONE
//! [`addon_source::resolve_published_app`]. For a **registry** app it also calls
//! [`super::scheme::verify_install`] over the whole install record **before** any
//! window is created: a tampered file therefore reports `integrity_mismatch` on
//! the launcher surface — where the user asked — instead of inside a child
//! document whose only content could be the failure, and a corrupt record reports
//! `integrity_record_corrupt` rather than being mistaken for "not installed". A
//! **folder-sourced** app has no `record.json` to verify (R-2.1b's no-copy rule),
//! so its arm resolves through the same addon source and builds the window from
//! those values.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use super::addon_source::{self, PublishedAppSource};
use super::local_backend::LocalBackendManager;
use super::manifest;
use super::scheme;
use super::store::{self, InstalledAppRecord};
use super::{InstalledAppError, InstalledAppRefusalCode, InstalledAppResult};
use super::INSTALLED_APP_WINDOW_LABEL_PREFIX;

/// The origin Tauri serves the `fredoapp` scheme from, in the platform's own
/// spelling.
///
/// Tauri maps a registered custom scheme to `http://<scheme>.localhost` on
/// Windows/Android and `<scheme>://localhost` everywhere else
/// (`tauri-2.10.3/src/webview/mod.rs:1705-1717`). Both spellings arrive at the
/// handler with `/<id>/<relative>` in the URL **path**, so the document URL is
/// built from this ONE platform constant and the routing below it is identical.
#[cfg(any(windows, target_os = "android"))]
pub const INSTALLED_APP_ORIGIN: &str = "http://fredoapp.localhost";
/// The origin Tauri serves the `fredoapp` scheme from (see the Windows/Android
/// spelling above).
#[cfg(not(any(windows, target_os = "android")))]
pub const INSTALLED_APP_ORIGIN: &str = "fredoapp://localhost";

/// The `?view=` token the installed-app host route carries (Spec #3502).
pub const INSTALLED_APP_HOST_VIEW: &str = "installed-app";

/// The ONE source of the installed-app host route — the URL the `installed-<id>`
/// window is built at (Spec #3502).
///
/// The window loads Fredo's own bundle at this route (the host document, which
/// mounts the companion); the host document frames the third-party application's
/// own document ([`installed_app_document_url`]) in a full-viewport cross-origin
/// iframe. The `App` URL variant resolves against the HOST origin, which is
/// exactly what this route wants: the host document is Fredo's bundle, never the
/// application's own document.
pub fn installed_app_host_route(id: &str) -> String {
    format!("index.html?view={INSTALLED_APP_HOST_VIEW}&id={id}")
}

/// The window's opening size, matching the built-in generic app window
/// (`infrastructure/app_window.rs:183-185`) so an installed application does not
/// arrive in a differently-shaped frame than the applications it sits beside.
pub const INSTALLED_APP_WINDOW_WIDTH: f64 = 900.0;
/// See [`INSTALLED_APP_WINDOW_WIDTH`].
pub const INSTALLED_APP_WINDOW_HEIGHT: f64 = 600.0;
/// The minimum size, matching the built-in generic app window.
pub const INSTALLED_APP_WINDOW_MIN_WIDTH: f64 = 560.0;
/// See [`INSTALLED_APP_WINDOW_MIN_WIDTH`].
pub const INSTALLED_APP_WINDOW_MIN_HEIGHT: f64 = 360.0;

/// The document URL for an installed application: the entry route the scheme
/// handler serves (`/<id>/`, relative `""` ⇒ the app's `entry.document`).
///
/// This is the FRAMED document's URL source (Spec #3502): the `installed-<id>`
/// window is built at [`installed_app_host_route`], and the host document frames
/// this URL. The id is already constrained to `[a-z0-9-]` by
/// [`manifest::is_valid_app_id`], so it needs no percent-encoding and can never
/// introduce a path segment.
pub fn installed_app_document_url(id: &str) -> String {
    format!("{INSTALLED_APP_ORIGIN}/{id}/")
}

/// The window label for an installed application (`installed-<id>`).
///
/// A thin, named alias of [`store::window_label_for`] so this module's callers
/// read the prefix rule from the module that owns it — the constant is defined
/// ONCE (in [`super`]) and derived ONCE (in [`store`]).
///
/// # The id charset IS the label charset
///
/// **Every id [`manifest::is_valid_app_id`] accepts yields a label Tauri
/// accepts.** The label is `installed-` + the id, and both parts are drawn from
/// the alphanumerics plus `-` — a strict subset of Tauri's own window-label
/// charset (alphanumeric, `-`, `/`, `:`, `_`; `tauri-runtime`'s
/// `window::is_label_valid` is the predicate, and `PendingWindow::new` refuses a
/// label it rejects). [`manifest::is_valid_app_id`] refuses `.` for exactly this
/// reason: the id is the application's identity (`authority.rs`'s
/// `strip_prefix(labels, "installed-")` recovers the id from the label), so a
/// dot-deleting sanitise here would be non-injective — two ids would collapse
/// onto one label, one window, one identity. Keeping the two charsets equal is
/// the invariant round 1 lacked: both halves were unit-pinned and neither ever
/// built a window, so a dotted id installed and then could never be opened.
/// See `the_label_is_the_installed_prefix_plus_the_id` and
/// `every_accepted_id_yields_a_label_tauri_accepts` in this module's tests.
pub fn installed_app_window_label(id: &str) -> String {
    store::window_label_for(id)
}

/// Everything the open path needs, resolved **before** any window is created.
///
/// Holding one means: the id is a well-formed installed-application id, it is
/// not a built-in id, it is a published application (a registry package or an
/// addon-folder app), and — for the registry arm — its whole record verified
/// against the bytes on disk and the record names the same application as its
/// directory. The folder arm has no record to verify (R-2.1b: no copy), so it is
/// resolved through the SAME [`addon_source::resolve_published_app`] the scheme
/// handler uses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenTarget {
    pub id: String,
    /// `installed-<id>` — the window's implementation identity.
    pub label: String,
    /// `<install root>/<id>` for a registry app, `<addon-folder>/<folder-name>`
    /// for a folder-sourced app.
    pub app_dir: PathBuf,
    /// The OS window title: the app's `displayName`, falling back to the id when
    /// the manifest omitted one. The label is what the host keys on; the title is
    /// what the user reads in the taskbar and the window switcher, so it must
    /// name the application rather than the label.
    pub title: String,
    /// The window URL: the Fredo-bundle host route (see
    /// [`installed_app_host_route`]). The third-party document's own URL is
    /// [`installed_app_document_url`], which the host document frames.
    pub url: String,
    /// Which published source this window was resolved from (Spec #3503). The
    /// registry arm verifies a record; the folder arm has none and reads its
    /// declaration from `fredo-app.json` (see
    /// [`super::commands_window`]'s declaration read).
    pub source: PublishedAppSource,
}

/// Normalise and validate the id a command was given.
///
/// Rejects (never panics on) a blank or malformed id with `id_invalid`, and
/// refuses a built-in application's id with `id_is_installed_app` — the second
/// check exists because "open `terminal`" must never be answered by the installed
/// application path (built-ins keep their own windows, untouched by this spec).
pub fn normalize_app_id(requested: &str) -> InstalledAppResult<String> {
    let id = requested.trim();
    if !manifest::is_valid_app_id(id) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IdInvalid,
            format!("{requested:?} is not a valid application id"),
        ));
    }
    if manifest::is_reserved_app_id(id) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IdIsInstalledApp,
            format!("{id} is an application Fredo ships with, not an installed application"),
        ));
    }
    Ok(id.to_string())
}

/// Resolve a published application for opening: the ONE source resolution, the
/// registry arm's integrity pre-flight, and the values the window is built from.
///
/// Pure apart from reading the install root and the addon folder, so every
/// refusal path is unit-testable without a window. `id` must already be
/// normalised by [`normalize_app_id`]; `data_dir` is the app-data dir the install
/// root lives under (the same dir [`addon_source::resolve_published_app`] reads
/// the addon-folder document from).
///
/// The source is decided by [`addon_source::resolve_published_app`] — the SAME
/// resolution the `fredoapp` scheme handler uses — so a folder-sourced app
/// travels the SAME open path as a zip install. The registry arm is byte-identical
/// in effect: it verifies its whole record before any window exists (AC-4.4). A
/// folder-sourced app has no record to verify and no development marker (R-2.1b:
/// no copy), so its title is the bare `displayName`.
///
/// Spec #3241: the OS title is surface **S1** of the development marking. A
/// development build's title is `Development — <displayName>` — the marker LEADS,
/// because an OS title bar elides the tail (see
/// [`store::DEVELOPMENT_TITLE_PREFIX`]). A released install's title is the bare
/// `displayName`, byte-identical to before. The title is the ONE carrier an
/// application itself cannot touch: the `installed-<id>` window's named
/// companion-host permission set carries no `core:window:*` grant, so the
/// framed third-party document's markup cannot unset its own chrome.
pub fn resolve_open_target(data_dir: &Path, id: &str) -> InstalledAppResult<OpenTarget> {
    let resolved = addon_source::resolve_published_app(data_dir, id)?;
    match resolved.source {
        PublishedAppSource::Installed => resolve_installed_target(data_dir, id),
        PublishedAppSource::AddonFolder => Ok(OpenTarget {
            id: resolved.id.clone(),
            label: installed_app_window_label(&resolved.id),
            // A folder-sourced app never travels the development-install path, so
            // there is no marker to lead with: the bare displayName is the title.
            title: resolved.display_name.clone(),
            url: installed_app_host_route(&resolved.id),
            app_dir: resolved.app_dir,
            source: PublishedAppSource::AddonFolder,
        }),
    }
}

/// The registry arm of [`resolve_open_target`]: resolve `<install_root>/<id>`,
/// prove the whole record against the bytes on disk, and read the title's mode.
///
/// Byte-identical in effect to the pre-#3503 open path — the addon arm did not
/// touch it.
fn resolve_installed_target(data_dir: &Path, id: &str) -> InstalledAppResult<OpenTarget> {
    let root = store::install_root(data_dir);
    let app_dir = store::app_dir(&root, id);

    // AC-4.4: the bytes are re-proven BEFORE a window exists, so the refusal is
    // reported by the surface the user clicked from.
    scheme::verify_install(&app_dir)?;

    let record = store::read_record(&app_dir)?;
    ensure_record_matches(&record, id)?;

    let display_name = record
        .display_name
        .clone()
        .unwrap_or_else(|| record.id.clone());
    // The ONE marker read: ST-3 never re-implements the presence check.
    let mode = store::read_development_marker(&app_dir);

    Ok(OpenTarget {
        id: record.id.clone(),
        label: installed_app_window_label(&record.id),
        title: open_target_title(&display_name, mode),
        url: installed_app_host_route(&record.id),
        app_dir,
        source: PublishedAppSource::Installed,
    })
}

/// The OS window title for a given display name and install mode (surface S1).
///
/// A development build LEADS with [`store::DEVELOPMENT_TITLE_PREFIX`]; a released
/// install returns `display_name` **unchanged** (byte-identical to the shipped
/// behaviour, including the id fallback the caller already applied).
pub fn open_target_title(display_name: &str, mode: store::InstalledAppMode) -> String {
    if mode.is_development() {
        format!("{}{display_name}", store::DEVELOPMENT_TITLE_PREFIX)
    } else {
        display_name.to_string()
    }
}

/// A record must describe the directory it was read from.
///
/// Without this, a record swapped in from another install would title and serve
/// one application under another's id — a per-app corruption (T-4.5's
/// per-directory property) reported as the wrong application.
fn ensure_record_matches(record: &InstalledAppRecord, id: &str) -> InstalledAppResult<()> {
    if record.id == id {
        return Ok(());
    }
    Err(InstalledAppError::new(
        InstalledAppRefusalCode::IntegrityRecordCorrupt,
        format!(
            "the install record in the {id} directory names {} instead",
            record.id
        ),
    ))
}

/// The window operations the close path needs, behind a seam so the decision
/// logic is unit-testable without a Tauri runtime.
pub trait InstalledWindowHost {
    /// Is a window with this label live?
    fn window_exists(&self, label: &str) -> bool;
    /// Ask the window with this label to close (tauri's close **request**).
    fn close_window(&self, label: &str) -> InstalledAppResult<()>;
    /// Force the window with this label gone (tauri's `destroy`, not a request).
    fn destroy_window(&self, label: &str) -> InstalledAppResult<()>;
}

/// The real host: Tauri's own window registry.
pub struct TauriWindowHost<'a> {
    app: &'a AppHandle,
}

impl<'a> TauriWindowHost<'a> {
    /// Wrap the running app's window registry.
    pub fn new(app: &'a AppHandle) -> Self {
        Self { app }
    }
}

impl InstalledWindowHost for TauriWindowHost<'_> {
    fn window_exists(&self, label: &str) -> bool {
        self.app.get_webview_window(label).is_some()
    }

    fn close_window(&self, label: &str) -> InstalledAppResult<()> {
        match self.app.get_webview_window(label) {
            Some(window) => window.close().map_err(|error| {
                InstalledAppError::new(
                    InstalledAppRefusalCode::IoError,
                    format!("the {label} window could not be closed: {error}"),
                )
            }),
            // The window disappeared between the existence check and the close:
            // there is nothing left to stop.
            None => Ok(()),
        }
    }

    fn destroy_window(&self, label: &str) -> InstalledAppResult<()> {
        match self.app.get_webview_window(label) {
            Some(window) => window.destroy().map_err(|error| {
                InstalledAppError::new(
                    InstalledAppRefusalCode::IoError,
                    format!("the {label} window could not be destroyed: {error}"),
                )
            }),
            // Gone between the existence check and the destroy: nothing to force.
            None => Ok(()),
        }
    }
}

/// Close an installed application's window: `true` iff a window was closed.
///
/// A missing window is **not** an error — the caller (the launcher) asks
/// "stop it if it is running", and "it was not running" is a successful answer.
/// Destroying the window destroys the document, which is what stops the
/// application's code.
///
/// **`true` must not outlive the window** (Fix Plan round 4, ST-R4-1). `close()`
/// is a close **request** (tauri 2.10.3 `webview_window.rs:1937-1940`), so a
/// registry entry can survive it and answer `true` for a window that is still
/// there — which is exactly how the read path ended up waiting on a dead
/// document. After a successful close, a label that is STILL present is force
/// closed with `destroy()` (`:1942-1945`). No re-check-and-error afterwards: a
/// transient registry lag on a legitimate close must not turn "stop it" into an
/// I/O failure.
pub fn close_installed_window(
    host: &impl InstalledWindowHost,
    requested_id: &str,
) -> InstalledAppResult<bool> {
    let id = normalize_app_id(requested_id)?;
    let label = installed_app_window_label(&id);
    if !host.window_exists(&label) {
        return Ok(false);
    }
    host.close_window(&label)?;
    // `close()` is a close REQUEST (tauri 2.10.3 `webview_window.rs:1937-1940`): a
    // registry entry that survives it must not survive our `true`. `destroy()` is
    // the force-close (`:1942-1945`) that makes "closed" mean gone.
    if host.window_exists(&label) {
        host.destroy_window(&label)?; // force (webview_window.rs:1942-1945)
    }
    Ok(true)
}

/// Every live installed-application window, sorted by label.
///
/// The cross-webview enumeration ST-5's live theme broadcast needs: only the
/// backend sees every webview, so the set of `installed-*` documents is resolved
/// here, from the label prefix, never from a frontend list. Nothing at startup
/// calls it — the set is empty until an application is opened.
pub fn installed_app_windows(app: &AppHandle) -> Vec<WebviewWindow> {
    let mut windows: Vec<(String, WebviewWindow)> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with(INSTALLED_APP_WINDOW_LABEL_PREFIX))
        .collect();
    windows.sort_by(|left, right| left.0.cmp(&right.0));
    windows.into_iter().map(|(_, window)| window).collect()
}

/// Stop one application's local-backend instance (Spec #3504, R-3.2).
///
/// The manager is Tauri-managed host state (`lib.rs`'s setup). An absent
/// manager is a no-op — a window event or a command must never fail because the
/// host state is missing. Idempotent: stopping an application with no live
/// instance (or a `NotRunning` document) clears the entry without a kill.
///
/// This is the synchronous entry: the `Destroyed` hook calls it directly on the
/// window-event thread, and the async commands wrap it in
/// [`stop_local_backend_off_thread`] so the bounded process-tree wait never runs
/// on the IPC thread.
pub fn stop_local_backend(app: &AppHandle, app_id: &str) -> bool {
    match app.try_state::<LocalBackendManager>() {
        Some(manager) => manager.stop(app_id),
        None => false,
    }
}

/// Stop one application's local backend on the blocking pool (Spec #3504,
/// R-3.2).
///
/// The command paths (`installed_app_close`, `installed_app_disable`,
/// `installed_app_remove`) are async: the bounded stop wait runs on
/// `tauri::async_runtime::spawn_blocking`, never on the IPC thread.
pub async fn stop_local_backend_off_thread(
    app: &AppHandle,
    app_id: &str,
) -> InstalledAppResult<()> {
    let handle = app.clone();
    let id = app_id.to_string();
    tauri::async_runtime::spawn_blocking(move || stop_local_backend(&handle, &id))
        .await
        .map_err(|error| {
            InstalledAppError::new(
                InstalledAppRefusalCode::IoError,
                format!("the local-backend stop for {app_id} could not be run: {error}"),
            )
        })?;
    Ok(())
}

/// Build (or focus) the singleton window for one resolved installation.
///
/// The caller has already refused everything [`resolve_open_target`] refuses, so
/// this function only performs the host-side act: focus an existing window, or
/// build a new one at [`OpenTarget::url`] with [`OpenTarget::title`] as the OS
/// title.
pub fn open_installed_app_window(app: &AppHandle, target: &OpenTarget) -> InstalledAppResult<()> {
    if let Some(window) = app.get_webview_window(&target.label) {
        tracing::debug!(
            target: scheme::TRACE_TARGET,
            label = %target.label,
            "focusing the existing installed-app window"
        );
        window.set_focus().ok();
        return Ok(());
    }

    // Spec #3502 — the window loads Fredo's own bundle at the installed-app host
    // route, and the host document frames the third-party application's own
    // `fredoapp` document. Label, title, size, singleton focus and the
    // `Destroyed` local-backend hook are unchanged.
    let builder = WebviewWindowBuilder::new(
        app,
        target.label.as_str(),
        WebviewUrl::App(installed_app_host_route(&target.id).into()),
    )
    .title(target.title.clone())
    .inner_size(INSTALLED_APP_WINDOW_WIDTH, INSTALLED_APP_WINDOW_HEIGHT)
    .min_inner_size(
        INSTALLED_APP_WINDOW_MIN_WIDTH,
        INSTALLED_APP_WINDOW_MIN_HEIGHT,
    )
    .resizable(true);

    let window = builder.build().map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the window for {} could not be created: {error}", target.id),
        )
    })?;

    // Spec #3504 (R-3.2) — the window's `Destroyed` hook stops the
    // application's local backend, so a user closing the window leaves no
    // orphan (the same lifecycle event as `installed_app_close`). The app id is
    // derived from the label via `INSTALLED_APP_WINDOW_LABEL_PREFIX` (the label
    // is `installed-<id>`). The hook attaches to the window this ONE builder
    // produced — there is no second build site.
    let destroyed_app_id = target
        .label
        .strip_prefix(INSTALLED_APP_WINDOW_LABEL_PREFIX)
        .unwrap_or(target.id.as_str())
        .to_string();
    let event_handle = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            stop_local_backend(&event_handle, &destroyed_app_id);
        }
    });

    tracing::debug!(
        target: scheme::TRACE_TARGET,
        label = %target.label,
        url = %target.url,
        "created the installed-app window"
    );
    Ok(())
}

/// The physical-pixel rectangle a window occupies on the desktop (Spec #3244).
///
/// This is the CLIENT-area geometry (`inner_position` + `inner_size`) — the
/// pixels the application's own document paints into, which is what a screen read
/// of the app must cover. Already PHYSICAL: Tauri reports window geometry in
/// physical pixels, so no CSS-to-physical rescale is applied here (unlike the
/// frontend's in-window DOM recipe, which must scale CSS pixels itself).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl WindowRect {
    /// Build a rectangle from physical-pixel components.
    pub fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }
}

/// Map raw Tauri window geometry (physical pixels) into a [`WindowRect`].
///
/// Pure, so the physical-pixel mapping is unit-pinned without a live window: the
/// integers Tauri reports are widened to `f64` verbatim, never rescaled.
pub fn window_rect_from(x: i32, y: i32, width: u32, height: u32) -> WindowRect {
    WindowRect::new(x as f64, y as f64, width as f64, height as f64)
}

/// The physical rectangle of a live installed application's window (Spec #3244).
///
/// `Ok(None)` when the application is not open — a missing window is the caller's
/// "not on screen" answer, not an error (mirrors [`close_installed_window`]). A
/// malformed or built-in id is refused by [`normalize_app_id`] before any window
/// is read. The geometry is the window's CLIENT area in physical pixels, so a
/// screen read of the rectangle covers exactly what the application paints.
pub fn installed_app_window_rect(
    app: &AppHandle,
    requested_id: &str,
) -> InstalledAppResult<Option<WindowRect>> {
    let id = normalize_app_id(requested_id)?;
    let label = installed_app_window_label(&id);
    let Some(window) = app.get_webview_window(&label) else {
        return Ok(None);
    };
    let position = window.inner_position().map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the {label} window's on-screen position could not be read: {error}"),
        )
    })?;
    let size = window.inner_size().map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the {label} window's on-screen size could not be read: {error}"),
        )
    })?;
    Ok(Some(window_rect_from(
        position.x,
        position.y,
        size.width,
        size.height,
    )))
}

/// Read a live installed application's window rectangle, in physical pixels
/// (Spec #3244, ST-3).
///
/// The host half of the companion's screen-read seam: the frontend cannot read a
/// SEPARATE window's position (its own `window.screenX/Y` describe the main
/// webview), so the host resolves it here and the caller captures exactly this
/// rectangle through the screenshot seam. Returns `null` when the application is
/// not open. Read-only — it never builds, focuses or mutates a window.
#[tauri::command]
pub fn installed_app_screen_rect(
    app: AppHandle,
    app_id: String,
) -> InstalledAppResult<Option<WindowRect>> {
    installed_app_window_rect(&app, &app_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::applications::installed_apps::store::InstalledFileRecord;
    use crate::applications::installed_apps::INSTALLED_RECORD_FILENAME;
    use std::cell::RefCell;
    use tauri::Url;

    // ── Fixtures ─────────────────────────────────────────────────────────────

    /// Write a minimal install directory: `<install root>/<id>/record.json` plus
    /// one `<install root>/<id>/files/<path>` per entry, hashed exactly as the
    /// installer would. Returns the app dir.
    fn install_fixture(
        data_dir: &Path,
        id: &str,
        files: &[(&str, &[u8])],
        display_name: Option<&str>,
    ) -> PathBuf {
        let app_dir = store::app_dir(&store::install_root(data_dir), id);
        let files_root = app_dir.join(super::super::INSTALLED_FILES_SUBDIR);
        std::fs::create_dir_all(&files_root).expect("create files dir");

        let mut records = Vec::new();
        for (path, bytes) in files {
            std::fs::write(files_root.join(path), bytes).expect("write file");
            records.push(InstalledFileRecord {
                path: (*path).to_string(),
                sha256: store::sha256_hex(bytes),
                bytes: bytes.len() as u64,
            });
        }
        records.sort_by(|left, right| left.path.cmp(&right.path));

        write_record(
            &app_dir,
            InstalledAppRecord {
                id: id.to_string(),
                version: "1.0.0".to_string(),
                manifest_version: 1,
                engines_fredo: ">=0.0.0".to_string(),
                entry_document: "index.html".to_string(),
                entry_module: "main.js".to_string(),
                installed_at: "2026-01-01T00:00:00Z".to_string(),
                aggregate_sha256: store::aggregate_digest(&records),
                manifest_sha256: None,
                files: records,
                description: None,
                display_name: display_name.map(str::to_string),
            },
        );
        app_dir
    }

    fn write_record(app_dir: &Path, record: InstalledAppRecord) {
        std::fs::write(
            app_dir.join(INSTALLED_RECORD_FILENAME),
            serde_json::to_vec(&record).expect("serialize record"),
        )
        .expect("write record");
    }

    fn standard_files() -> Vec<(&'static str, &'static [u8])> {
        vec![
            (
                "index.html",
                b"<!doctype html><html><body>app</body></html>" as &[u8],
            ),
            ("main.js", b"export function mount() {}" as &[u8]),
        ]
    }

    /// A host whose window registry is a plain list, so the close decision can
    /// be proven without a Tauri runtime.
    ///
    /// `stubborn` models the ONE fact the escalation exists for: tauri's
    /// `close()` is a close REQUEST, so a successful close can leave the label
    /// in the registry (tauri 2.10.3 `webview_window.rs:1937-1940`). A clean
    /// close removes it; a stubborn one does not.
    struct FakeHost {
        present: RefCell<Vec<String>>,
        closed: RefCell<Vec<String>>,
        destroyed: RefCell<Vec<String>>,
        fail_close: bool,
        stubborn: bool,
    }

    impl FakeHost {
        fn with(present: &[&str]) -> Self {
            Self {
                present: RefCell::new(present.iter().map(|label| label.to_string()).collect()),
                closed: RefCell::new(Vec::new()),
                destroyed: RefCell::new(Vec::new()),
                fail_close: false,
                stubborn: false,
            }
        }
    }

    impl InstalledWindowHost for FakeHost {
        fn window_exists(&self, label: &str) -> bool {
            self.present.borrow().iter().any(|known| known == label)
        }

        fn close_window(&self, label: &str) -> InstalledAppResult<()> {
            if self.fail_close {
                return Err(InstalledAppError::new(
                    InstalledAppRefusalCode::IoError,
                    format!("{label} could not be closed"),
                ));
            }
            self.closed.borrow_mut().push(label.to_string());
            if !self.stubborn {
                self.present.borrow_mut().retain(|known| known != label);
            }
            Ok(())
        }

        fn destroy_window(&self, label: &str) -> InstalledAppResult<()> {
            self.destroyed.borrow_mut().push(label.to_string());
            // A destroy really removes it — the escalation is what makes a
            // stubborn close end with the label gone.
            self.present.borrow_mut().retain(|known| known != label);
            Ok(())
        }
    }

    // ── 1. Label derivation ─────────────────────────────────────────────────

    #[test]
    fn the_label_is_the_installed_prefix_plus_the_id() {
        assert_eq!(INSTALLED_APP_WINDOW_LABEL_PREFIX, "installed-");
        assert_eq!(installed_app_window_label("qa3147"), "installed-qa3147");
        assert_eq!(
            installed_app_window_label("dev-example-tools"),
            "installed-dev-example-tools"
        );

        // The ONE derivation (store) and this module's alias cannot drift.
        for id in ["a", "qa3147", "dev-example-tools"] {
            assert_eq!(
                installed_app_window_label(id),
                store::window_label_for(id),
                "the label must be derived by the single store helper"
            );
            let label = installed_app_window_label(id);
            assert!(label.starts_with(INSTALLED_APP_WINDOW_LABEL_PREFIX));
        }

        // The installed namespace can never be produced by the built-in rule —
        // two owners for one label namespace would make AC-2's refusal bendable.
        assert!(!installed_app_window_label("qa3147").starts_with("app-"));
        assert_eq!(
            crate::infrastructure::app_window::app_window_label("qa3147"),
            "app-qa3147",
            "built-ins keep their own label namespace, untouched by this spec"
        );
    }

    /// WHY THIS PIN AND NOT A REAL WINDOW-CREATE (ST-7).
    ///
    /// The defect class round 1 shipped was "both halves were green unit pins
    /// and neither created a real window". The strongest closure is a real
    /// create — `tauri::test::mock_app()` + `WebviewWindowBuilder::build()`,
    /// which goes `PendingWindow::new` → `is_label_valid` → and it WAS written:
    /// enabling `tauri`'s `test` feature made the lib test binary fail to LOAD
    /// in this environment (`0xc0000139` STATUS_ENTRYPOINT_NOT_FOUND,
    /// reproducible on a second run), an environment/build-property regression
    /// unrelated to the label rule, so it was not landed. What IS landed is a
    /// direct binding to the SAME predicate the create path consults
    /// (`tauri-runtime-2.10.1/src/window.rs:494-498`, called from
    /// `PendingWindow::new` at `:514-515`), so a `.` cannot re-enter the id
    /// charset without reddening this test. The create-path leg remains
    /// available to any environment where the mock runtime links; it is
    /// recorded here so the fallback is visible and this class cannot recur
    /// silently.
    #[test]
    fn every_accepted_id_yields_a_label_tauri_accepts() {
        // The ids the parser accepts. `dev-example-tools` is the dotted-free
        // successor of round 1's `dev.example.tools`.
        let accepted = [
            "a",
            "a1",
            "9lives",
            "qa3147",
            "qa3147-sample",
            "dev-example-tools",
            "com-example-myapp",
            "trailing-dash-",
        ];
        for id in accepted {
            assert!(manifest::is_valid_app_id(id), "{id} must be an accepted id");
            let label = installed_app_window_label(id);
            assert!(
                tauri_runtime::window::is_label_valid(&label),
                "Tauri refuses the label {label:?} derived from the accepted id {id:?} — \
                 the id charset and the label charset have drifted apart"
            );
        }

        // The predicate is not vacuous — and it is Tauri's rule, not a
        // restatement of it: exactly the alphanumerics plus `-`, `/`, `:` and
        // `_`. Pinning its own boundary means a future widening of the id
        // charset is caught against the real rule, and the dotted label round 1
        // produced is refused, which is exactly why the id rule had to narrow.
        for accepted in ["a", "installed-qa3147", "installed-dev-example-tools", "A1_2/3:4"] {
            assert!(
                tauri_runtime::window::is_label_valid(accepted),
                "Tauri accepts {accepted:?}"
            );
        }
        for rejected in ["installed-com.example.my-app", "installed-a.b", "dot.ted"] {
            assert!(
                !tauri_runtime::window::is_label_valid(rejected),
                "a dot must be refused by Tauri's own label rule: {rejected:?}"
            );
        }
    }

    // ── 2. The document URL ─────────────────────────────────────────────────

    #[test]
    fn the_document_url_is_the_fredoapp_origin_and_never_the_host_origin() {
        let url = installed_app_document_url("qa3147-test");
        assert_eq!(url, format!("{INSTALLED_APP_ORIGIN}/qa3147-test/"));
        assert!(url.starts_with(INSTALLED_APP_ORIGIN));
        assert!(url.ends_with("/qa3147-test/"), "the entry route, not a file: {url}");

        // It parses, and its path is exactly the route the handler expects.
        let parsed = Url::parse(&url).expect("the document URL must parse");
        assert_eq!(parsed.path(), "/qa3147-test/");

        // The host origin would defeat AC-2, so it must appear nowhere.
        assert!(!url.contains("tauri.localhost"), "the host origin is off limits: {url}");
        assert!(!url.contains("index.html"), "the entry route is the directory: {url}");
        assert_ne!(parsed.scheme(), "tauri");

        // The platform spelling mirrors Tauri's own mapping.
        #[cfg(any(windows, target_os = "android"))]
        assert_eq!(parsed.scheme(), "http");
        #[cfg(not(any(windows, target_os = "android")))]
        assert_eq!(parsed.scheme(), "fredoapp");
    }

    // ── 2b. The host route (Spec #3502 ST-1) ───────────────────────────────

    /// The `installed-<id>` window loads Fredo's bundle at the host route:
    /// `index.html` with the `installed-app` view and the app id. The route is
    /// built from the ONE constant (the TS mirror pins equal to it), and the
    /// document-URL helper stays the framed document's source.
    #[test]
    fn the_host_route_is_the_installed_app_view_and_the_id() {
        assert_eq!(INSTALLED_APP_HOST_VIEW, "installed-app");
        assert_eq!(
            installed_app_host_route("qa3147-valid"),
            "index.html?view=installed-app&id=qa3147-valid"
        );
        // The route carries no `fredoapp` origin — it is Fredo's own bundle route.
        assert!(!installed_app_host_route("qa3147-valid").contains(INSTALLED_APP_ORIGIN));
        // The helper formats the ONE route template the ST-3 guard re-cut reads.
        let source = include_str!("window.rs");
        let product = source.split("#[cfg(test)]").next().unwrap_or(source);
        assert!(
            product.contains("index.html?view={INSTALLED_APP_HOST_VIEW}&id={id}"),
            "the host-route helper formats the one route template"
        );
        // The document-URL helper stays the framed document's source, unchanged.
        assert_eq!(
            installed_app_document_url("qa3147-valid"),
            format!("{INSTALLED_APP_ORIGIN}/qa3147-valid/")
        );
    }

    // ── 3. Id resolution: shape, built-ins, absence ─────────────────────────

    #[test]
    fn every_built_in_id_is_refused_as_an_installed_app() {
        for built_in in manifest::RESERVED_APP_IDS {
            let error = normalize_app_id(built_in).expect_err("a built-in id must be refused");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::IdIsInstalledApp,
                "{built_in} must be id_is_installed_app, not id_not_installed"
            );
            assert!(error.detail.contains(built_in));
        }
    }

    #[test]
    fn an_invalid_id_shape_is_refused_and_never_panics() {
        let too_long = "a".repeat(manifest::MAX_APP_ID_CHARS + 1);
        let cases = [
            "",
            "   ",
            "QA3147",
            "qa 3147",
            "qa/3147",
            "../qa3147",
            "qa3147\\x",
            "qa3147\0",
            ".qa3147",
            "qa3147.",
            "-qa3147",
            too_long.as_str(),
        ];
        for requested in cases {
            let error = normalize_app_id(requested).expect_err("must be refused");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::IdInvalid,
                "{requested:?} must be id_invalid"
            );
        }

        // A well-formed id passes through, trimmed.
        assert_eq!(normalize_app_id("  qa3147  ").expect("valid"), "qa3147");
        assert_eq!(
            normalize_app_id("dev-example-tools").expect("valid"),
            "dev-example-tools"
        );

        // A dotted id is refused here too — the same narrowed charset the
        // window label requires.
        assert_eq!(
            normalize_app_id("dev.example.tools")
                .expect_err("a dotted id must be refused")
                .code,
            InstalledAppRefusalCode::IdInvalid
        );
    }

    #[test]
    fn an_id_with_no_install_directory_is_not_installed() {
        let directory = tempfile::tempdir().expect("tempdir");
        let error = resolve_open_target(directory.path(), "qa3147-absent")
            .expect_err("nothing installed");
        assert_eq!(error.code, InstalledAppRefusalCode::IdNotInstalled);
        assert!(error.detail.contains("qa3147-absent"));
    }

    /// Write a valid addon-folder app (`<root>/<folder>/fredo-app.json` plus both
    /// entry files) and point the addon document at `root`.
    fn addon_fixture(data_dir: &Path, root: &Path, folder: &str, id: &str) {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("app dir");
        std::fs::write(
            dir.join(super::super::PACKAGE_MANIFEST_FILENAME),
            format!(
                r#"{{
  "manifestVersion": 1,
  "id": "{id}",
  "displayName": "QA3503 {id}",
  "version": "1.0.0",
  "engines": {{ "fredo": ">=0.0.0" }},
  "entry": {{ "document": "index.html", "module": "main.js" }}
}}"#
            ),
        )
        .expect("manifest");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
        super::super::addon_folder::write_addon_folder(data_dir, Some(root)).expect("set folder");
    }

    // ── 4c. The folder source (Spec #3503 ST-2) ──────────────────────────────

    /// A folder-sourced app resolves through the SAME open path and mints the
    /// SAME `installed-<id>` label and the SAME `fredoapp` document URL as a zip
    /// install — the "one open path" AC4 requires.
    #[test]
    fn a_folder_sourced_app_resolves_to_its_own_window_target() {
        let directory = tempfile::tempdir().expect("tempdir");
        let root = directory.path().join("addon");
        addon_fixture(directory.path(), &root, "probe-folder", "qa3503-probe");

        let target = resolve_open_target(directory.path(), "qa3503-probe").expect("resolvable");
        assert_eq!(target.id, "qa3503-probe");
        assert_eq!(target.label, "installed-qa3503-probe", "the SAME installed-<id> label");
        assert_eq!(target.title, "QA3503 qa3503-probe", "a folder app's title is its displayName");
        assert_eq!(
            target.url,
            installed_app_host_route("qa3503-probe"),
            "the window loads Fredo's bundle at the host route"
        );
        assert_eq!(target.app_dir, root.join("probe-folder"), "the app's own folder is the serve root");
        assert_eq!(target.source, PublishedAppSource::AddonFolder);

        // The SAME resolution the scheme handler uses names this app — one source.
        let resolved = super::addon_source::resolve_published_app(directory.path(), "qa3503-probe")
            .expect("resolves");
        assert_eq!(resolved.source, PublishedAppSource::AddonFolder);
        assert_eq!(resolved.app_dir, target.app_dir);
    }

    /// A registry install resolves as `Installed` through the same entry point.
    #[test]
    fn a_registry_install_resolves_as_installed() {
        let directory = tempfile::tempdir().expect("tempdir");
        install_fixture(directory.path(), "qa3147-test", &standard_files(), Some("QA3147 Test"));
        let target = resolve_open_target(directory.path(), "qa3147-test").expect("resolvable");
        assert_eq!(target.source, PublishedAppSource::Installed);
    }

    /// R-3.2 (resolve-time half) — a built-in id never resolves to a window.
    #[test]
    fn a_built_in_id_never_resolves_to_a_window_from_the_resolution() {
        let directory = tempfile::tempdir().expect("tempdir");
        let error = resolve_open_target(directory.path(), "terminal").expect_err("refused");
        assert_eq!(error.code, InstalledAppRefusalCode::IdIsInstalledApp);
    }

    // ── 4. Resolving a real install directory ──────────────────────────────

    #[test]
    fn the_open_target_carries_the_display_name_as_the_title() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3147-test",
            &standard_files(),
            Some("QA3147 Test"),
        );

        let target = resolve_open_target(directory.path(), "qa3147-test").expect("resolvable");
        assert_eq!(target.id, "qa3147-test");
        assert_eq!(target.label, "installed-qa3147-test");
        assert_eq!(
            target.title, "QA3147 Test",
            "the OS title is the displayName, never the label"
        );
        assert_ne!(target.title, target.label);
        assert_eq!(
            target.url,
            installed_app_host_route("qa3147-test"),
            "the window is built at the installed-app host route, not the raw document URL"
        );
        assert_eq!(target.app_dir, app_dir);
    }

    #[test]
    fn a_record_without_a_display_name_titles_the_window_with_the_id() {
        let directory = tempfile::tempdir().expect("tempdir");
        install_fixture(directory.path(), "qa3147-test", &standard_files(), None);

        let target = resolve_open_target(directory.path(), "qa3147-test").expect("resolvable");
        assert_eq!(target.title, "qa3147-test");
    }

    // ── 4b. S1 — the development marking (Spec #3241) ──────────────────────

    /// A development build's OS title LEADS with the marker prefix, and the whole
    /// composed title is asserted — so a missing marker, a marker appended as a
    /// SUFFIX, and a marker with the wrong separator all redden.
    #[test]
    fn the_open_target_title_marks_a_development_build() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3146-no-capabilities",
            &standard_files(),
            Some("QA3146 No Capabilities"),
        );
        // The marker file is PRESENCE-authoritative: writing it is what makes this
        // install a development build.
        store::write_development_marker(&app_dir).expect("write marker");

        let target = resolve_open_target(directory.path(), "qa3146-no-capabilities")
            .expect("resolvable");

        assert_eq!(
            target.title, "Development — QA3146 No Capabilities",
            "the marker LEADS the displayName (DEVELOPMENT_TITLE_PREFIX)"
        );
        assert!(
            target.title.starts_with(store::DEVELOPMENT_TITLE_PREFIX),
            "the marker must be the LEADING run, not a suffix and not merely present"
        );
        // The label is what the host keys on and never encodes a mode (INV-5).
        assert_eq!(target.label, "installed-qa3146-no-capabilities");
        assert!(!target.label.contains("development"));
    }

    /// The released control: the title is EXACTLY the displayName — no prefix, no
    /// marker token, no stray separator or space. Asserting equality (not merely
    /// "does not contain Development") reddens on a stray space or em dash too.
    #[test]
    fn the_open_target_title_leaves_a_released_install_unmarked() {
        let directory = tempfile::tempdir().expect("tempdir");
        install_fixture(
            directory.path(),
            "qa3147-valid",
            &standard_files(),
            Some("QA3147 Valid"),
        );

        let target = resolve_open_target(directory.path(), "qa3147-valid").expect("resolvable");
        assert_eq!(
            target.title, "QA3147 Valid",
            "a released install's title is byte-identical to its displayName"
        );
        assert!(
            !target.title.contains("Development"),
            "a normal install is never marked"
        );
    }

    /// A DAMAGED development build is still marked: a broken build is not a
    /// released one, and this is exactly the state a user most needs the mark in.
    #[test]
    fn a_damaged_development_build_still_titles_as_development() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3147-crash-on-load",
            &standard_files(),
            Some("QA3147 Crash On Load"),
        );
        store::write_development_marker(&app_dir).expect("write marker");

        let target =
            resolve_open_target(directory.path(), "qa3147-crash-on-load").expect("resolvable");
        assert_eq!(target.title, "Development — QA3147 Crash On Load");
    }

    /// The composition rule is pinned directly, including the constant's own
    /// leading token — the property that makes the prefix a POSITION claim rather
    /// than a containment one.
    #[test]
    fn the_development_title_prefix_carries_the_token() {
        assert_eq!(
            store::DEVELOPMENT_TITLE_PREFIX, "Development — ",
            "the constant is `Development`, then an em dash, then a space"
        );
        assert!(
            store::DEVELOPMENT_TITLE_PREFIX.starts_with("Development"),
            "the constant's own first word is the marker token"
        );
        // POSITION, not containment: a bare `contains("Development")` stays green
        // on the suffix form this decision replaced, which would make such a pin
        // vacuous against the very change it guards.
        let marked = open_target_title("Example Tools", store::InstalledAppMode::Development);
        assert!(
            marked.starts_with(store::DEVELOPMENT_TITLE_PREFIX),
            "the marker is the LEADING run: {marked}"
        );
        assert_eq!(marked, "Development — Example Tools");
        // The rejected suffix form must NOT satisfy the position claim.
        assert!(!format!("Example Tools — Development")
            .starts_with(store::DEVELOPMENT_TITLE_PREFIX));
        // The released arm is the bare name.
        assert_eq!(
            open_target_title("Example Tools", store::InstalledAppMode::Released),
            "Example Tools"
        );
    }

    // ── 5. Verify-before-window (AC-4.4) ───────────────────────────────────

    #[test]
    fn a_tampered_file_is_integrity_mismatch_before_any_window_is_built() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3147-test",
            &standard_files(),
            Some("QA3147 Test"),
        );
        std::fs::write(
            app_dir
                .join(super::super::INSTALLED_FILES_SUBDIR)
                .join("main.js"),
            b"export function Mount() {}",
        )
        .expect("tamper");

        let error =
            resolve_open_target(directory.path(), "qa3147-test").expect_err("tampered refused");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityMismatch);
        // The refusal happens before any `OpenTarget` exists — and a window can
        // only be built from one.
        assert!(!error.detail.is_empty(), "the refusal names the file it refused");
    }

    #[test]
    fn a_missing_or_unreadable_record_is_record_corrupt_not_not_installed() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3147-test",
            &standard_files(),
            Some("QA3147 Test"),
        );
        std::fs::write(app_dir.join(INSTALLED_RECORD_FILENAME), b"{ not a record")
            .expect("corrupt record");

        let error =
            resolve_open_target(directory.path(), "qa3147-test").expect_err("corrupt refused");
        assert_eq!(
            error.code,
            InstalledAppRefusalCode::IntegrityRecordCorrupt,
            "a damaged record is its own code, never id_not_installed"
        );
    }

    #[test]
    fn a_record_that_names_another_application_is_refused() {
        let directory = tempfile::tempdir().expect("tempdir");
        let app_dir = install_fixture(
            directory.path(),
            "qa3147-test",
            &standard_files(),
            Some("QA3147 Test"),
        );
        // Re-point the record at a different id, keeping the bytes valid.
        let mut record = store::read_record(&app_dir).expect("read record");
        record.id = "qa3147-other".to_string();
        write_record(&app_dir, record);

        let error =
            resolve_open_target(directory.path(), "qa3147-test").expect_err("mismatched refused");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityRecordCorrupt);
        assert!(error.detail.contains("qa3147-other"));
    }

    // ── 6. Close ───────────────────────────────────────────────────────────

    #[test]
    fn closing_an_absent_window_returns_false_and_closes_nothing() {
        let host = FakeHost::with(&["installed-qa3147-other"]);
        assert_eq!(
            close_installed_window(&host, "qa3147-test").expect("not an error"),
            false,
            "no window is not a failure"
        );
        assert!(host.closed.borrow().is_empty());
    }

    #[test]
    fn closing_a_present_window_returns_true_and_closes_that_label() {
        let host = FakeHost::with(&["installed-qa3147-test", "installed-qa3147-other"]);
        assert_eq!(
            close_installed_window(&host, " qa3147-test ").expect("closed"),
            true
        );
        assert_eq!(
            host.closed.borrow().as_slice(),
            ["installed-qa3147-test"],
            "exactly the requested app's window is destroyed — the other app is untouched"
        );
    }

    /// ST-R4-1 pin (a): a CLEAN close asks once and does not escalate. The
    /// escalation must not become an unconditional second destroy — that would
    /// make every close a force and hide a real close-request refusal.
    #[test]
    fn a_clean_close_returns_true_and_never_destroys() {
        let host = FakeHost::with(&["installed-qa3147-test"]);
        assert_eq!(
            close_installed_window(&host, "qa3147-test").expect("closed"),
            true
        );
        assert_eq!(host.closed.borrow().as_slice(), ["installed-qa3147-test"]);
        assert!(
            host.destroyed.borrow().is_empty(),
            "a close that really removed the window is not force-destroyed"
        );
        assert!(!host.window_exists("installed-qa3147-test"));
    }

    /// ST-R4-1 pin (b): a STUBBORN close (the request was accepted but the label
    /// survived — tauri's `close()` is a REQUEST) escalates to `destroy()`, and
    /// the answer `true` is then TRUE of the world: the window is gone.
    #[test]
    fn a_stubborn_close_escalates_to_destroy_and_still_returns_true() {
        let mut host = FakeHost::with(&["installed-qa3147-test"]);
        host.stubborn = true;
        assert_eq!(
            close_installed_window(&host, "qa3147-test").expect("closed"),
            true
        );
        assert_eq!(
            host.closed.borrow().as_slice(),
            ["installed-qa3147-test"],
            "the close request is still made first"
        );
        assert_eq!(
            host.destroyed.borrow().as_slice(),
            ["installed-qa3147-test"],
            "a surviving label is force-closed, so `true` cannot outlive the window"
        );
        assert!(
            !host.window_exists("installed-qa3147-test"),
            "after the escalation the registry really has no entry"
        );
    }

    /// ST-R4-1 pin (c), stated rather than assumed: the not-open arm is
    /// byte-identical — `false`, no close, no destroy.
    #[test]
    fn an_absent_window_never_reaches_close_or_destroy() {
        let host = FakeHost::with(&["installed-qa3147-other"]);
        assert_eq!(
            close_installed_window(&host, "qa3147-test").expect("not an error"),
            false
        );
        assert!(host.closed.borrow().is_empty());
        assert!(host.destroyed.borrow().is_empty());
    }

    /// A FAILED close must not escalate: the error is the answer, and a destroy
    /// would turn a reported refusal into a silent force.
    #[test]
    fn a_failed_close_does_not_escalate() {
        let mut host = FakeHost::with(&["installed-qa3147-test"]);
        host.fail_close = true;
        let error = close_installed_window(&host, "qa3147-test").expect_err("close failed");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
        assert!(
            host.destroyed.borrow().is_empty(),
            "a close that ERRORED is reported, never force-closed behind the caller's back"
        );
    }

    #[test]
    fn closing_a_built_in_id_is_refused_and_never_touches_the_host() {
        let host = FakeHost::with(&["installed-qa3147-test"]);
        for built_in in manifest::RESERVED_APP_IDS {
            let error =
                close_installed_window(&host, built_in).expect_err("a built-in id is refused");
            assert_eq!(error.code, InstalledAppRefusalCode::IdIsInstalledApp);
        }
        assert!(
            host.closed.borrow().is_empty(),
            "a built-in id can never reach a close call"
        );
    }

    #[test]
    fn a_failed_close_surfaces_the_host_error() {
        let mut host = FakeHost::with(&["installed-qa3147-test"]);
        host.fail_close = true;
        let error = close_installed_window(&host, "qa3147-test").expect_err("close failed");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
    }

    // ── 7. Nothing at startup ──────────────────────────────────────────────

    #[test]
    fn the_constants_are_the_plans_values() {
        assert_eq!(INSTALLED_APP_WINDOW_WIDTH, 900.0);
        assert_eq!(INSTALLED_APP_WINDOW_HEIGHT, 600.0);
        assert_eq!(INSTALLED_APP_WINDOW_MIN_WIDTH, 560.0);
        assert_eq!(INSTALLED_APP_WINDOW_MIN_HEIGHT, 360.0);

        let source = include_str!("window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        // Building a window is the only side effect in this module, and only
        // `open_installed_app_window` performs it — never a startup path.
        assert_eq!(
            product.matches(".build()").count(),
            1,
            "exactly ONE window build site in the product code"
        );
        assert_eq!(
            product.matches("WebviewUrl::App(").count(),
            1,
            "the ONE window build site uses the App (host-route) variant"
        );
        assert!(
            product.contains("WebviewUrl::App(installed_app_host_route(&target.id).into())"),
            "the window is built at the installed-app host route"
        );
        // The external-URL variant and the built-in label namespace are never
        // used here: the first would load the raw document instead of Fredo's
        // bundle, and the second would put the window in the built-in label
        // namespace. The external token is constructed rather than written out so
        // this guard does not match itself.
        let external_url_variant = ["WebviewUrl", "::", "External"].concat();
        assert!(
            !product.contains(&external_url_variant),
            "the external-URL window variant is gone from the module"
        );
        let built_in_prefix = ["GENERIC_APP_WINDOW_LABEL", "_PREFIX"].concat();
        assert!(!product.contains(&built_in_prefix));
    }

    // ── 8. The window-rect accessor (Spec #3244 ST-3) ──────────────────────

    /// The geometry mapping is the raw physical-pixel widening — never a
    /// CSS/logical rescale, and never a clamp (a monitor left of the primary
    /// yields a negative origin, a minimised window a zero size).
    #[test]
    fn window_rect_from_widens_physical_pixels_verbatim() {
        assert_eq!(
            window_rect_from(100, 200, 900, 600),
            WindowRect {
                x: 100.0,
                y: 200.0,
                width: 900.0,
                height: 600.0,
            }
        );
        let left_of_primary = window_rect_from(-1920, -50, 900, 600);
        assert_eq!(left_of_primary.x, -1920.0);
        assert_eq!(left_of_primary.y, -50.0);
        assert_eq!(
            window_rect_from(0, 0, 0, 0),
            WindowRect::new(0.0, 0.0, 0.0, 0.0)
        );
    }

    /// The wire shape the frontend receives: exactly `{x, y, width, height}` in
    /// camelCase, no optional key (G-413).
    #[test]
    fn the_window_rect_is_the_camel_case_physical_shape() {
        let value = serde_json::to_value(WindowRect::new(1.0, 2.0, 3.0, 4.0)).expect("serialize");
        let object = value.as_object().expect("object");
        assert_eq!(object.len(), 4, "exactly {{x,y,width,height}}: {value}");
        for key in ["x", "y", "width", "height"] {
            assert!(object.contains_key(key), "missing {key}: {value}");
        }
    }

    /// The accessor reads CLIENT-area PHYSICAL geometry and reports a missing
    /// window as `None` (never an error), and the module carries exactly the ONE
    /// new capture command.
    #[test]
    fn the_rect_accessor_reads_physical_window_geometry_and_never_rescales() {
        let source = include_str!("window.rs");
        let product = source.split("#[cfg(test)]").next().unwrap_or(source);

        assert!(product.contains("window.inner_position()"));
        assert!(product.contains("window.inner_size()"));
        // The host geometry is already physical: no ratio rescale here (the
        // frontend recipe owns the one CSS→physical scaling).
        assert!(!product.contains("device_pixel_ratio"));
        assert!(!product.contains("devicePixelRatio"));
        // A missing window is the caller's "not on screen", not an error.
        assert!(product.contains("return Ok(None)"));

        let attribute = ["#[tauri", "::command]"].concat();
        assert_eq!(
            product.matches(&attribute).count(),
            1,
            "window.rs owns exactly the ONE new `installed_app_screen_rect` command"
        );
        assert!(product.contains("pub fn installed_app_screen_rect("));
    }

    // ── 9. The local-backend lifecycle hook (Spec #3504 ST-4) ──────────────

    /// R-3.2 — the window's `Destroyed` hook stops the application's local
    /// backend, attached to the ONE built window (never a second build site).
    #[test]
    fn the_destroyed_hook_stops_the_local_backend_on_the_built_window() {
        let source = include_str!("window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        let build = product.find("builder.build()").expect("the ONE window build");
        let hook = product
            .find("window.on_window_event(move |event| {")
            .expect("the Destroyed hook attaches to the built window");
        assert!(
            build < hook,
            "the hook must attach AFTER the window is built (build at {build}, hook at {hook})"
        );
        assert!(
            product.contains("tauri::WindowEvent::Destroyed"),
            "the hook fires on the Destroyed window event"
        );
        assert!(
            product.contains("stop_local_backend(&event_handle, &destroyed_app_id)"),
            "the Destroyed hook stops the app's local backend"
        );
        assert!(
            product.contains(".strip_prefix(INSTALLED_APP_WINDOW_LABEL_PREFIX)"),
            "the app id is derived from the window label via the prefix constant"
        );
        assert_eq!(
            product.matches("WebviewWindowBuilder::new(").count(),
            1,
            "the hook attaches to the ONE built window — no second build site"
        );
        assert_eq!(
            product.matches("on_window_event(").count(),
            1,
            "exactly ONE Destroyed hook is attached"
        );
    }

    /// R-3.2 — the stop goes through the Tauri-managed manager, and an absent
    /// manager is a no-op (never a refusal); the async command path runs the
    /// bounded wait on the blocking pool.
    #[test]
    fn stop_local_backend_reads_the_managed_manager() {
        let source = include_str!("window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        assert!(
            product.contains("app.try_state::<LocalBackendManager>()"),
            "the stop reads the Tauri-managed local-backend manager"
        );
        assert!(
            product.contains("manager.stop(app_id)"),
            "the stop delegates to the manager's stop"
        );
        assert!(
            product.contains(
                "tauri::async_runtime::spawn_blocking(move || stop_local_backend(&handle, &id))"
            ),
            "the async command path runs the bounded stop on the blocking pool"
        );
        assert!(
            !product.contains("tokio::spawn"),
            "the stop never spawns on tokio directly"
        );
    }
}

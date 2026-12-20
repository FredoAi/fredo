//! The two window-lifecycle Tauri commands (Spec #3147, ST-4).
//!
//! Exactly two commands, and no others — an installed application's window is
//! opened on demand and closed on demand, and nothing else in this slice needs a
//! verb:
//!
//! | Command | Args (camelCase) | Success | Failure |
//! |---|---|---|---|
//! | [`installed_app_open`] | `appId: string`, `acknowledge?: boolean` (omitted unless true) | [`InstalledAppOpenOutcome`] (`opened` \| `acknowledgement_required`) | [`InstalledAppError`] |
//! | [`installed_app_close`] | `appId: string` | `bool` (true iff a window was closed) | [`InstalledAppError`] |
//!
//! # Order of operations on open
//!
//! 1. The id is normalised and refused if malformed or if it names a built-in
//!    application (`id_invalid` / `id_is_installed_app`).
//! 2. The disabled check (Spec #3144) refuses a turned-off application before
//!    anything is resolved (`id_not_installed`, no outcome recorded).
//! 3. [`window::resolve_open_target`] resolves the application's **source** (a
//!    registry package or an addon-folder app) through the ONE
//!    `addon_source::resolve_published_app`, and an id that resolves to neither
//!    source is `id_not_installed` — **before any window exists**, so the refusal
//!    is reported by the launcher the user clicked from (AC-4.4). For a registry
//!    package it also proves the whole install record against the bytes on disk
//!    (`integrity_mismatch` / `integrity_record_corrupt`); a folder-sourced app
//!    has no `record.json` to verify.
//! 4. The third-party acknowledgement gate (Spec #3463, R-3.1 / R-3.3 /
//!    R-3.4): an application with no recorded acknowledgement returns the
//!    structured [`InstalledAppOpenOutcome::AcknowledgementRequired`] with NO
//!    window built — unless the caller passed `acknowledge: true`, which records
//!    the acknowledgement for the id and continues. The store read fails closed
//!    (missing/corrupt/unknown-version reads as nothing acknowledged).
//! 5. The package's declared data tables (`capabilities.data.tables`) are
//!    MATERIALISED through the one declaration registry (Spec #3146 W-1), so the
//!    declared set exists before the document's first call. A package that
//!    declares no table does no database work at all here.
//! 6. Only then is the window built (or an existing one focused); a successful
//!    build records the open success and returns
//!    [`InstalledAppOpenOutcome::Opened`].
//!
//! # Nothing at startup
//!
//! Neither command is called from `lib.rs`'s setup closure; the app-data dir is
//! resolved per call, which is why startup cost does not grow with the number of
//! installed applications (R-5.5).
//!
//! # Why the filesystem work is off the IPC thread
//!
//! Verification reads and hashes every installed file, so it runs on the
//! blocking pool. The window itself is built on the async runtime's main thread
//! — a `WebviewWindowBuilder` cannot be constructed from a blocking worker.

use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use tauri::AppHandle;

use super::acknowledgement;
use super::addon_source::{self, PublishedAppSource};
use super::authority::CapabilityId;
use super::consent;
use super::lifecycle;
use super::local_backend::{self, LocalBackendManager};
use super::manifest::LocalBackendDeclaration;
use super::store;
use super::window;
use super::{InstalledAppError, InstalledAppRefusalCode, InstalledAppResult};
use crate::infrastructure::application_data::commands::ApplicationDataState;
use crate::infrastructure::application_data::declaration::ApplicationDataDeclaration;

/// The structured outcome of one open attempt (Spec #3463).
///
/// Serialized `snake_case` — the wire strings are `"opened"` and
/// `"acknowledgement_required"`, the contract the launcher and settings client
/// mirror as `InstalledAppOpenOutcome`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InstalledAppOpenOutcome {
    /// The application's window was built (or an existing one focused).
    Opened,
    /// No acknowledgement is recorded for the id and the caller did not pass
    /// `acknowledge: true`; NO window was built.
    AcknowledgementRequired,
}

/// Resolve the app-data dir through the ONE shipped resolver.
///
/// `infrastructure::storage::boot_config::resolve_app_data_dir` is the single
/// `FREDO_DATA_DIR`-aware rule the whole app follows (Spec #2977 G-275), so the
/// installed-app window path reads the same install root the installer wrote to.
fn app_data_dir(app: &AppHandle) -> InstalledAppResult<std::path::PathBuf> {
    use tauri::Manager;
    let os_dir = app.path().app_data_dir().map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("this build cannot resolve its application data directory: {error}"),
        )
    })?;
    Ok(crate::infrastructure::storage::boot_config::resolve_app_data_dir(&os_dir))
}

/// The third-party acknowledgement gate for one open attempt (Spec #3463).
///
/// Returns `Ok(Some(outcome))` when the open must stop early with that outcome
/// (no window built), or `Ok(None)` when the open may continue. An already
/// acknowledged id continues untouched; an unacknowledged id returns
/// [`InstalledAppOpenOutcome::AcknowledgementRequired`] unless the caller
/// explicitly passed `acknowledge: Some(true)`, in which case the
/// acknowledgement is recorded for the id and the open continues (R-3.1 / R-3.3).
fn open_acknowledgement_gate(
    data_dir: &Path,
    id: &str,
    acknowledge: Option<bool>,
) -> InstalledAppResult<Option<InstalledAppOpenOutcome>> {
    if acknowledgement::is_acknowledged(data_dir, id) {
        return Ok(None);
    }
    if acknowledge != Some(true) {
        return Ok(Some(InstalledAppOpenOutcome::AcknowledgementRequired));
    }
    acknowledgement::record_acknowledgement(data_dir, id)?;
    Ok(None)
}

/// Open an installed application in its own window (R-1.2's window half, R-5.4).
///
/// Creates the singleton `installed-<id>` window at the `fredoapp` document URL
/// with the application's `displayName` as the OS title; an already-open window
/// is focused and nothing is rebuilt. Every refusal is a named
/// [`InstalledAppError`], and **no window is created on a refusal**.
///
/// `acknowledge` is an optional `bool` (absent unless true): without it, an
/// application with no recorded acknowledgement returns
/// [`InstalledAppOpenOutcome::AcknowledgementRequired`] and NO window is built;
/// with `Some(true)` the acknowledgement is recorded before the open continues.
#[tauri::command]
pub async fn installed_app_open(
    app: AppHandle,
    app_id: String,
    acknowledge: Option<bool>,
) -> InstalledAppResult<InstalledAppOpenOutcome> {
    let id = window::normalize_app_id(&app_id)?;
    let data_dir = app_data_dir(&app)?;

    // Spec #3144 — a turned-off application is refused BEFORE the open check, so
    // it can never be opened or run. The refusal reuses the frozen
    // `id_not_installed` (no 23rd code); NO outcome is recorded, because the
    // disabled gate returns before the host ever tried to resolve a target.
    if lifecycle::is_disabled(&data_dir, &id) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::IdNotInstalled,
            "appId",
            format!("\"{id}\" is turned off, so it cannot be opened"),
        ));
    }

    // Verification + record reading is synchronous filesystem work; keep it off
    // the IPC thread.
    let resolve_dir = data_dir.clone();
    let resolve_id = id.clone();
    let target = match tauri::async_runtime::spawn_blocking(move || {
        window::resolve_open_target(&resolve_dir, &resolve_id)
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the open check could not be run: {error}"),
        )
    })? {
        Ok(target) => target,
        Err(error) => {
            // R-5.4 — a host refusal is recorded so the NEXT inventory read shows
            // the application as `Failing`. Best-effort: the refusal the user sees
            // is the one returned here, never a write failure.
            let _ = lifecycle::record_open_failure(&data_dir, &id, error.code);
            return Err(error);
        }
    };

    // Spec #3463 — the third-party acknowledgement gate sits AFTER the record
    // verification and BEFORE any table materialisation or window build: an
    // unacknowledged app returns `acknowledgement_required` with NO window
    // created (R-3.1), and `acknowledge: true` records the acknowledgement
    // persistently before continuing (R-3.3). The read fails closed (R-3.4).
    if let Some(outcome) = open_acknowledgement_gate(&data_dir, &id, acknowledge)? {
        return Ok(outcome);
    }

    // Materialise the package's declared data tables BEFORE the window exists
    // (Spec #3146 W-1): an installed application's first call must already find
    // the declaration it was installed with. Reading the canonical manifest is
    // filesystem work, so it stays off the IPC thread; a package that declares
    // no table returns `None` and never reaches the store.
    let manifest_dir = target.app_dir.clone();
    let manifest_source = target.source;
    let manifest_data_dir = data_dir.clone();
    let manifest_id = id.clone();
    let declaration = tauri::async_runtime::spawn_blocking(move || {
        open_declaration(&manifest_dir, &manifest_data_dir, &manifest_id, manifest_source)
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the declaration check for {} could not be run: {error}", target.id),
        )
    })??;
    if let Some(declaration) = declaration {
        materialize_open_declaration(&app, &declaration)?;
    }

    // Spec #3504 (R-1.1 / R-1.3 / R-3.1 / R-3.3) — the host-owned local-backend
    // step, between the declaration materialisation and the window build. The
    // declaration read, the pin verification, the spawn and the readiness poll
    // are blocking work, so they run on the blocking pool. A missing consent or
    // a failed start never refuses the open: the application opens in the
    // no-backend state (`consent_required` / `failed`), never wedged.
    let backend_app = app.clone();
    let backend_data_dir = data_dir.clone();
    let backend_id = id.clone();
    let backend_app_dir = target.app_dir.clone();
    let backend_source = target.source;
    tauri::async_runtime::spawn_blocking(move || {
        run_local_backend_step(
            &backend_app,
            &backend_data_dir,
            &backend_id,
            &backend_app_dir,
            backend_source,
        )
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!(
                "the local-backend step for {} could not be run: {error}",
                target.id
            ),
        )
    })??;

    let result = window::open_installed_app_window(&app, &target);
    if result.is_ok() {
        // A successful open clears any recorded failure (R-5.4). Best-effort: the
        // window is open either way.
        let _ = lifecycle::record_open_success(&data_dir, &id);
    }
    result.map(|()| InstalledAppOpenOutcome::Opened)
}

/// Compose the declaration a published application's own declared tables make.
///
/// `None` when the application declares no table — the zero-cost path: the caller
/// then performs no store lookup and no database work. The declaration is read
/// from the application's OWN declaration file, selected by its source (Spec
/// #3503): a registry package's canonical `<id>/manifest.json`, or a folder app's
/// `<id-folder>/fredo-app.json`. Anything that cannot be read or parsed as a
/// declaration is the caller's [`InstalledAppError`] (`integrity_record_corrupt`),
/// exactly as the open check treats it — and the addon arm re-reads and re-parses
/// its declaration here (R-4.4(b): a declaration is re-validated at each surface
/// that depends on it). The folder arm verifies the recorded declaration pin on
/// its ONE buffer before parsing (Spec #3504, R-2.5) — `data_dir` and `app_id`
/// are that pin lookup's context.
fn open_declaration(
    app_dir: &std::path::Path,
    data_dir: &std::path::Path,
    app_id: &str,
    source: PublishedAppSource,
) -> InstalledAppResult<Option<ApplicationDataDeclaration>> {
    let manifest = match source {
        PublishedAppSource::Installed => store::read_manifest_file(app_dir)?,
        PublishedAppSource::AddonFolder => {
            addon_source::read_folder_manifest(app_dir, data_dir, app_id)?
        }
    };
    Ok(manifest
        .capabilities
        .as_ref()
        .and_then(|capabilities| capabilities.data_declaration(&manifest.id, &manifest.version)))
}

/// Hand one package's declaration to the ONE registry, before the window exists.
///
/// Refusal: the existing `io_error` (no new code — the installer vocabulary is
/// frozen at 22), naming the application and the tables, because the alternative
/// is opening a document into a fence it cannot pass. The declaration is
/// idempotent (`EnsureOnly` for unchanged content, `CREATE TABLE IF NOT EXISTS`
/// otherwise), so a re-open and a restart leave every written row intact.
fn materialize_open_declaration(
    app: &AppHandle,
    declaration: &ApplicationDataDeclaration,
) -> InstalledAppResult<()> {
    use tauri::Manager;

    let Some(state) = app.try_state::<Arc<ApplicationDataState>>() else {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!(
                "the declared tables of application '{}' could not be materialized: the \
                 application-data store is not running",
                declaration.feature_id
            ),
        ));
    };
    state
        .registry
        .declare(declaration)
        .map_err(|errors| {
            InstalledAppError::new(
                InstalledAppRefusalCode::IoError,
                format!(
                    "the declared tables of application '{}' could not be materialized: {}",
                    declaration.feature_id,
                    errors.join("; ")
                ),
            )
        })?;
    Ok(())
}

/// Close an installed application's window (R-5.3).
///
/// Returns `true` iff a window was actually closed; `false` when the application
/// was not open — that is a successful answer, not an error. Closing destroys
/// the window and therefore the document, which is what stops the application's
/// code (there is no `unmount` in the contract).
///
/// Spec #3504 (R-3.2): the application's local backend is stopped FIRST, so no
/// backend process outlives the closed window. Both the stop and the close are
/// idempotent; the stop's bounded wait runs off the IPC thread.
#[tauri::command]
pub async fn installed_app_close(app: AppHandle, app_id: String) -> InstalledAppResult<bool> {
    let id = window::normalize_app_id(&app_id)?;
    window::stop_local_backend_off_thread(&app, &id).await?;
    window::close_installed_window(&window::TauriWindowHost::new(&app), &id)
}

/// The local-backend declaration for one open attempt (Spec #3504).
///
/// Read from the same declaration the open path uses — a registry package's
/// canonical `<id>/manifest.json`, or a folder-sourced app's own
/// `<folder>/fredo-app.json` — so both published sources share the ONE shipped
/// reader. `None` when the application declared no `capabilities.localBackend`.
/// The folder arm verifies the recorded declaration pin on its ONE buffer before
/// parsing (Spec #3504, R-2.5) — `data_dir` and `app_id` are that pin lookup's
/// context.
fn open_local_backend_declaration(
    app_dir: &Path,
    data_dir: &Path,
    app_id: &str,
    source: PublishedAppSource,
) -> InstalledAppResult<Option<LocalBackendDeclaration>> {
    let manifest = match source {
        PublishedAppSource::Installed => store::read_manifest_file(app_dir)?,
        PublishedAppSource::AddonFolder => {
            addon_source::read_folder_manifest(app_dir, data_dir, app_id)?
        }
    };
    Ok(manifest
        .capabilities
        .and_then(|capabilities| capabilities.local_backend))
}

/// The host-owned local-backend step of an open attempt (Spec #3504, §5).
///
/// Plans with the per-application `high-risk.local-backend` consent:
/// * `NotDeclared` — the application declared no `capabilities.localBackend`:
///   nothing is started and no state is recorded (R-1.2 / R-5.1);
/// * `ConsentRequired` — records the `consent_required` document and starts
///   nothing (R-1.3);
/// * `Launch` — `ensure_started` reuses a live instance or starts one fresh
///   (R-3.1); a failed start records the `failed` document and the open still
///   proceeds (R-3.3).
///
/// The manager is Tauri-managed host state (`lib.rs` setup). An absent manager
/// is a no-op: the open never fails because the backend state is missing.
fn run_local_backend_step(
    app: &AppHandle,
    data_dir: &Path,
    id: &str,
    app_dir: &Path,
    source: PublishedAppSource,
) -> InstalledAppResult<()> {
    use tauri::Manager;

    let declared = open_local_backend_declaration(app_dir, data_dir, id, source)?;
    let consented = consent::is_consented(data_dir, id, CapabilityId::HighRiskLocalBackend.as_str());
    match local_backend::plan_local_backend(declared.is_some(), consented) {
        local_backend::LocalBackendPlan::NotDeclared => Ok(()),
        local_backend::LocalBackendPlan::ConsentRequired => {
            if let Some(manager) = app.try_state::<LocalBackendManager>() {
                manager.record_consent_required(id);
            }
            Ok(())
        }
        local_backend::LocalBackendPlan::Launch => {
            if let (Some(manager), Some(declaration)) =
                (app.try_state::<LocalBackendManager>(), declared)
            {
                let _ = manager.ensure_started(
                    app,
                    local_backend::LocalBackendStartRequest {
                        app_id: id.to_string(),
                        data_dir: data_dir.to_path_buf(),
                        source,
                        app_dir: app_dir.to_path_buf(),
                        entry_relative: declaration.entry,
                    },
                );
            }
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        open_acknowledgement_gate, open_declaration, open_local_backend_declaration,
        InstalledAppOpenOutcome,
    };
    use crate::applications::installed_apps::acknowledgement;
    use crate::applications::installed_apps::acknowledgement::acknowledgement_store_path;
    use crate::applications::installed_apps::addon_source::PublishedAppSource;

    /// The command surface this module owns is exactly two functions — a guard
    /// so a later sub-task's command cannot be added here by accident (the plan
    /// assigns `install`/`list` to ST-2 and `push_theme` to ST-5).
    #[test]
    fn the_module_owns_exactly_the_two_window_commands() {
        // Scan the PRODUCT source only: the `#[cfg(test)]` module quotes the
        // attribute marker in its own assertions, and counting those would make
        // this guard count itself.
        let source = include_str!("commands_window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        let attribute = ["#[tauri", "::command]"].concat();
        assert_eq!(
            product.matches(&attribute).count(),
            2,
            "commands_window.rs must carry exactly installed_app_open + installed_app_close"
        );
        // The command's Rust parameter is `app_id`, so the serde/camelCase wire
        // key Tauri invokes with is `appId`.
        assert!(product.contains("pub async fn installed_app_open("));
        assert!(product.contains("pub async fn installed_app_close("));
        assert_eq!(
            product.matches("app_id: String").count(),
            2,
            "both commands take exactly one `appId: string` argument"
        );
        for other in [
            "installed_app_install",
            "installed_apps_list",
            "installed_apps_push_theme",
        ] {
            assert!(
                !product.contains(&format!("pub async fn {other}(")),
                "{other} belongs to another sub-task"
            );
        }

        // The return shapes are the plan's: open -> InstalledAppOpenOutcome,
        // close -> bool (Spec #3463 re-cut the open return shape).
        assert!(product.contains("InstalledAppResult<InstalledAppOpenOutcome>"));
        assert!(product.contains("InstalledAppResult<bool>"));

        // The re-cut open argument list (Spec #3463): appId plus the optional
        // acknowledge flag, on the open command only.
        let open_start = product
            .find("pub async fn installed_app_open(")
            .expect("the open command exists");
        let open_head = &product[open_start
            ..open_start
                + product[open_start..]
                    .find('{')
                    .expect("the open command has a body")];
        assert!(
            open_head.contains("app_id: String,"),
            "open keeps the appId argument: {open_head}"
        );
        assert!(
            open_head.contains("acknowledge: Option<bool>,"),
            "open takes the optional acknowledge flag: {open_head}"
        );
        assert!(
            open_head.contains("-> InstalledAppResult<InstalledAppOpenOutcome>"),
            "open returns the structured outcome: {open_head}"
        );
        let close_start = product
            .find("pub async fn installed_app_close(")
            .expect("the close command exists");
        let close_head = &product[close_start
            ..close_start
                + product[close_start..]
                    .find('{')
                    .expect("the close command has a body")];
        assert!(
            !close_head.contains("acknowledge"),
            "installed_app_close keeps its appId-only contract: {close_head}"
        );
    }

    /// No startup hook: nothing in the product code calls either command, and
    /// the setup closure performs no installed-app work.
    ///
    /// Spec #3504 (ST-4): the setup closure registers exactly ONE host-internal
    /// local-backend manager (`app.manage(LocalBackendManager::default())`) —
    /// the manager is empty at boot, reads no registry and starts no backend.
    /// The guard is restated over the required property (G-526): the one
    /// registration is present exactly once, and the setup closure still calls
    /// no installed-app command, builds no window and reads no install
    /// directory (R-5.1 / R-5.5).
    #[test]
    fn nothing_calls_the_commands_from_startup() {
        let setup_region = setup_closure_region();
        // Non-vacuity: the extractor must really have found the setup closure,
        // not an empty slice, or the absence assertions below prove nothing.
        assert!(
            setup_region.contains("EnvConfig::from_env()"),
            "the setup-closure extractor is vacuous: {} chars",
            setup_region.len()
        );
        assert!(
            setup_region.contains("get_webview_window(\"main\")"),
            "the setup closure really does touch windows, so an installed-window \
             creation here would have been visible"
        );
        // The region really ends at the setup closure: the `generate_handler!`
        // block (which DOES name both commands) is outside it.
        assert!(
            !setup_region.contains("generate_handler!"),
            "the extracted region must stop at the setup closure, not run into \
             the registration block"
        );

        // The ONE installed-app registration the setup closure performs: the
        // host-internal local-backend manager (empty at boot; no startup work).
        let manager_registration =
            "applications::installed_apps::local_backend::LocalBackendManager::default()";
        assert_eq!(
            setup_region.matches(manager_registration).count(),
            1,
            "the setup closure registers exactly ONE LocalBackendManager (empty at boot)"
        );
        assert!(
            setup_region.contains(&format!("app.manage({manager_registration})")),
            "the local-backend manager is Tauri-managed host state"
        );

        // Every installed-app command is still absent from the setup closure.
        for command in [
            "installed_app_open",
            "installed_app_close",
            "installed_apps_list",
            "installed_app_install",
            "installed_app_install_development",
            "installed_app_disable",
            "installed_app_enable",
            "installed_app_remove",
            "installed_app_invoke",
            "installed_app_consent_grant",
            "installed_app_consent_revoke",
            "installed_app_screen_rect",
            "installed_app_security_check",
            "installed_apps_addon_folder_get",
            "installed_apps_addon_folder_set",
            "installed_apps_addon_folder_clear",
            "installed_apps_push_theme",
        ] {
            assert!(
                !setup_region.contains(&format!("{command}(")),
                "{command} must never be called from lib.rs's setup closure (R-5.1)"
            );
        }

        // ... and the setup closure performs no installed-app work: no window
        // build/close, no backend start/stop, no registry read.
        for token in [
            "installed-apps",
            "open_installed_app_window",
            "close_installed_window",
            "spawn_backend",
            "ensure_started",
            "stop_all_on_exit",
            "record_consent_required",
            "read_record(",
            "read_manifest_file(",
            "install_root(",
        ] {
            assert!(
                !setup_region.contains(token),
                "the setup closure performs no installed-app work (found {token})"
            );
        }
    }

    /// The app's ONE setup closure's source text, balanced by braces from the real
    /// `lib.rs` — never a hand-kept copy.
    ///
    /// Anchored on the `.setup(` CALL, never on a receiver spelling: the builder is a
    /// chain (#3192: `builder.on_menu_event(..).setup(..)`), and `builder.` is
    /// incidental formatting. `tauri::Builder::setup` is the only way an app registers
    /// a setup closure, so COUNTING it asserts the property this guard means — "the
    /// app registers exactly ONE setup closure".
    fn setup_closure_region_from(source: &str) -> Result<String, String> {
        const SETUP_CALL: &str = ".setup(";
        let occurrences = source.matches(SETUP_CALL).count();
        if occurrences != 1 {
            return Err(format!(
                "lib.rs must register exactly ONE `{SETUP_CALL}` closure, found {occurrences} \
                 (if a non-Tauri builder gained a `.setup(` call, narrow this extractor — do not \
                 delete the guard)"
            ));
        }
        let start = source.find(SETUP_CALL).expect("counted exactly one occurrence");
        let mut depth: i32 = 0;
        for (index, character) in source[start..].char_indices() {
            match character {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        return Ok(source[start..start + index + 1].to_string());
                    }
                }
                _ => {}
            }
        }
        Err(format!("the `{SETUP_CALL}` closure in lib.rs is not brace-balanced"))
    }

    fn setup_closure_region() -> String {
        setup_closure_region_from(include_str!("../../lib.rs"))
            .expect("lib.rs registers one brace-balanced setup closure")
    }

    /// The extractor must be indifferent to the builder's receiver spelling: a chain
    /// (`builder.on_menu_event(..).setup(..)`, #3192's ST-2 shape) and the plain form
    /// extract the same region.
    #[test]
    fn the_setup_extractor_accepts_a_chained_builder() {
        let plain = setup_closure_region_from("builder.setup(|app| { body(); });")
            .expect("the plain form registers one setup closure");
        let chained = setup_closure_region_from(
            "builder\n    .on_menu_event(handler)\n    .setup(|app| { body(); });",
        )
        .expect("a chained builder registers one setup closure");
        assert!(plain.contains("body();"), "extracted the wrong region: {plain}");
        assert!(chained.contains("body();"), "extracted the wrong region: {chained}");
        assert_eq!(
            plain, chained,
            "the receiver spelling must not change the extracted region"
        );
    }

    /// The property is "exactly ONE setup closure": a second `.setup(` is refused, not
    /// silently extracted first-match, and a source with none is refused too.
    #[test]
    fn the_setup_extractor_refuses_two_setup_closures() {
        let two = setup_closure_region_from(
            "builder.setup(|app| { first(); }).setup(|app| { second(); });",
        )
        .expect_err("two setup closures must be refused");
        assert!(
            two.contains("exactly ONE"),
            "the refusal must name the property it means: {two}"
        );
        let none = setup_closure_region_from("builder.plugin(p);")
            .expect_err("no setup closure must be refused");
        assert!(
            none.contains("exactly ONE"),
            "the refusal must name the property it means: {none}"
        );
    }

    /// An unbalanced closure is an ERROR, never the file tail: the old `end = len`
    /// fallback made a broken extraction look like a (vacuous) success.
    #[test]
    fn the_setup_extractor_refuses_an_unbalanced_closure() {
        let unbalanced = setup_closure_region_from("builder.setup(|app| { body();")
            .expect_err("an unterminated closure must be refused");
        assert!(
            unbalanced.contains("not brace-balanced"),
            "the refusal must say why: {unbalanced}"
        );
    }

    // ── W-1: the declared tables are materialised on open ───────────────────

    /// Write a canonical `<dir>/manifest.json` with the given `capabilities`
    /// fragment (or none at all).
    fn write_manifest(dir: &std::path::Path, capabilities: Option<&str>) {
        let capabilities = capabilities
            .map(|fragment| format!(",\n  \"capabilities\": {fragment}"))
            .unwrap_or_default();
        let manifest = format!(
            r#"{{
  "manifestVersion": 1,
  "id": "qa3146-app-a",
  "displayName": "QA3146 App A",
  "version": "1.0.0",
  "engines": {{ "fredo": ">=0.0.0" }},
  "entry": {{ "document": "index.html", "module": "main.js" }}{capabilities}
}}"#
        );
        std::fs::write(
            dir.join(super::super::INSTALLED_MANIFEST_FILENAME),
            manifest,
        )
        .expect("write the canonical manifest");
    }

    /// W-1 — the composer the open path hands to the registry: the package's
    /// tables verbatim and in order, at the install validator's revision, and
    /// with no `source` projection.
    #[test]
    fn the_declaration_composed_for_open_carries_the_manifests_tables() {
        let data = tempfile::tempdir().expect("tempdir");
        write_manifest(
            data.path(),
            Some(
                r#"{
    "version": 1,
    "data": { "tables": [
      {"name": "notes", "primaryKey": ["id"], "columns": [
        {"name": "id", "type": "TEXT", "nullable": false, "owner": "application"},
        {"name": "body", "type": "TEXT", "nullable": true, "owner": "application"}
      ]},
      {"name": "shared_log", "primaryKey": ["id"], "columns": [
        {"name": "id", "type": "TEXT", "nullable": false, "owner": "application"}
      ]}
    ] }
  }"#,
            ),
        );

        let declaration = open_declaration(data.path(), data.path(), "qa3146-app-a", PublishedAppSource::Installed)
            .expect("a readable canonical manifest")
            .expect("a declaring package composes a declaration");
        assert_eq!(declaration.feature_id, "qa3146-app-a");
        assert_eq!(
            declaration
                .tables
                .iter()
                .map(|table| table.name.as_str())
                .collect::<Vec<_>>(),
            ["notes", "shared_log"],
            "the manifest's tables, verbatim and in order"
        );
        assert_eq!(declaration.declaration_revision, "manifest:1.0.0");
        for table in &declaration.tables {
            assert!(table.source.is_none(), "{table:?} must carry no source");
        }

        // A manifest that cannot be read is the open path's own refusal, not a
        // silent skip: an unreadable canonical manifest refuses the open.
        assert!(
            open_declaration(&data.path().join("not-installed"), data.path(), "qa3146-app-a", PublishedAppSource::Installed)
                .is_err(),
            "a missing canonical manifest must be refused"
        );
    }

    /// W-1 — a package that declares no data table composes NOTHING, so the open
    /// path performs no store lookup and no database work for it.
    ///
    /// Non-vacuity: the SAME directory, with a declared table, does compose one
    /// (the composer is not simply always `None`).
    #[test]
    fn a_package_without_data_tables_does_no_database_work() {
        let data = tempfile::tempdir().expect("tempdir");
        write_manifest(data.path(), None);
        assert_eq!(
            open_declaration(data.path(), data.path(), "qa3146-app-a", PublishedAppSource::Installed).expect("readable manifest"),
            None,
            "no capabilities ⇒ nothing to materialise ⇒ no database work"
        );

        // Non-vacuity: the same manifest shape WITH a table does compose.
        write_manifest(
            data.path(),
            Some(
                r#"{"version": 1, "data": { "tables": [
      {"name": "notes", "primaryKey": ["id"], "columns": [
        {"name": "id", "type": "TEXT", "nullable": false, "owner": "application"}
      ]}
    ] }}"#,
            ),
        );
        assert!(
            open_declaration(data.path(), data.path(), "qa3146-app-a", PublishedAppSource::Installed)
                .expect("readable manifest")
                .is_some(),
            "the same tree with a declared table must compose one"
        );

        // ... and a present-but-empty table list is the zero-cost path too.
        write_manifest(data.path(), Some(r#"{"version": 1, "data": { "tables": [] }}"#));
        assert_eq!(open_declaration(data.path(), data.path(), "qa3146-app-a", PublishedAppSource::Installed).expect("readable manifest"), None);
    }

    /// Spec #3503 — a folder-sourced app's declaration is read from its OWN
    /// `fredo-app.json` (there is no `<id>/manifest.json`), through the SHIPPED
    /// parser, so its declared tables compose exactly as a package's do.
    #[test]
    fn the_declaration_composed_for_a_folder_app_reads_fredo_app_json() {
        let data = tempfile::tempdir().expect("tempdir");
        let dir = data.path().join("folder");
        std::fs::create_dir_all(&dir).expect("dir");
        std::fs::write(
            dir.join("fredo-app.json"),
            r#"{
  "manifestVersion": 1,
  "id": "qa3503-probe",
  "displayName": "QA3503 Probe",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.0.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "capabilities": { "version": 1, "data": { "tables": [
    {"name": "notes", "primaryKey": ["id"], "columns": [
      {"name": "id", "type": "TEXT", "nullable": false, "owner": "application"}
    ]}
  ] } }
}"#,
        )
        .expect("fredo-app.json");

        let declaration = open_declaration(&dir, data.path(), "qa3503-probe", PublishedAppSource::AddonFolder)
            .expect("a readable folded declaration")
            .expect("a declaring folder app composes a declaration");
        assert_eq!(declaration.feature_id, "qa3503-probe");
        assert_eq!(
            declaration.tables.iter().map(|table| table.name.as_str()).collect::<Vec<_>>(),
            ["notes"]
        );

        // The folder arm reads `fredo-app.json`, never the registry's
        // `manifest.json`: a directory with only `manifest.json` composes nothing.
        let registry_shaped = data.path().join("registry-shaped");
        std::fs::create_dir_all(&registry_shaped).expect("dir");
        std::fs::write(registry_shaped.join("manifest.json"), b"{}").expect("manifest.json");
        assert!(
            open_declaration(&registry_shaped, data.path(), "qa3503-probe", PublishedAppSource::AddonFolder).is_err(),
            "the folder arm must read fredo-app.json, not manifest.json"
        );
    }

    /// W-1 — the open command materialises BEFORE it builds (or focuses) the
    /// window, so a document never starts against an empty declaration set.
    ///
    /// Anchored on the CALLS, asserting the ORDER property (G-468): the read,
    /// the guarded materialisation, then the window.
    #[test]
    fn the_open_path_materializes_before_the_window_is_built() {
        let source = include_str!("commands_window.rs");
        let start = source
            .find("pub async fn installed_app_open(")
            .expect("the open command exists");
        let body = &source[start..];
        let body = body
            .find("pub async fn installed_app_close(")
            .map(|end| &body[..end])
            .expect("the close command follows the open command");

        let read = body
            .find("open_declaration(&manifest_dir, &manifest_data_dir, &manifest_id, manifest_source)")
            .expect("the open command reads the package's declaration");
        let guarded = body
            .find("if let Some(declaration) = declaration {")
            .expect("the materialisation is guarded by the composed declaration");
        let materialize = body
            .find("materialize_open_declaration(&app, &declaration)")
            .expect("the open command materialises the declaration");
        let build = body
            .find("window::open_installed_app_window(&app, &target)")
            .expect("the open command builds the window");

        assert!(
            read < guarded && guarded < materialize && materialize < build,
            "order must be read (at {read}) → guard (at {guarded}) → \
             materialize (at {materialize}) → build (at {build})"
        );
    }

    // ── ST-1 (Spec #3463): the acknowledgment gate on open ─────────────────

    /// The wire outcome is the two documented snake_case strings (R-3.1).
    #[test]
    fn the_open_outcome_wire_strings_are_the_plans_values() {
        assert_eq!(
            serde_json::to_value(InstalledAppOpenOutcome::Opened).expect("serialize"),
            serde_json::json!("opened")
        );
        assert_eq!(
            serde_json::to_value(InstalledAppOpenOutcome::AcknowledgementRequired)
                .expect("serialize"),
            serde_json::json!("acknowledgement_required")
        );
        assert_ne!(
            InstalledAppOpenOutcome::Opened,
            InstalledAppOpenOutcome::AcknowledgementRequired
        );
    }

    /// R-3.1 — an unacknowledged app with no `acknowledge: true` yields
    /// `acknowledgement_required` and writes no acknowledgement.
    #[test]
    fn an_unacknowledged_open_without_acknowledge_requires_acknowledgement() {
        let data = tempfile::tempdir().expect("tempdir");
        for acknowledge in [None, Some(false)] {
            let outcome = open_acknowledgement_gate(data.path(), "qa3463-app-a", acknowledge)
                .expect("the gate evaluates");
            assert_eq!(
                outcome,
                Some(InstalledAppOpenOutcome::AcknowledgementRequired),
                "acknowledge={acknowledge:?} must not open an unacknowledged app"
            );
            assert!(
                !acknowledgement_store_path(data.path()).exists(),
                "a refused open records nothing"
            );
        }
    }

    /// R-3.3 — `acknowledge: true` records the acknowledgement persistently and
    /// later opens proceed with no option, while another id stays gated.
    #[test]
    fn acknowledge_true_records_persistently_and_later_opens_proceed() {
        let data = tempfile::tempdir().expect("tempdir");
        let first = open_acknowledgement_gate(data.path(), "qa3463-app-a", Some(true))
            .expect("the gate evaluates");
        assert_eq!(first, None, "the acknowledged open continues");
        assert!(acknowledgement::is_acknowledged(data.path(), "qa3463-app-a"));

        let second = open_acknowledgement_gate(data.path(), "qa3463-app-a", None)
            .expect("the gate evaluates");
        assert_eq!(second, None, "a recorded acknowledgement opens directly");

        let other = open_acknowledgement_gate(data.path(), "qa3463-app-b", None)
            .expect("the gate evaluates");
        assert_eq!(
            other,
            Some(InstalledAppOpenOutcome::AcknowledgementRequired),
            "another id is not enabled by A's acknowledgement"
        );
    }

    /// R-3.4 — a corrupt / unknown-version store fails closed at the open gate.
    #[test]
    fn a_damaged_store_fails_closed_at_the_open_gate() {
        let data = tempfile::tempdir().expect("tempdir");
        let path = acknowledgement_store_path(data.path());
        for raw in [
            "{ not json",
            r#"{"version":2,"acknowledged":["qa3463-app-a"]}"#,
        ] {
            std::fs::write(&path, raw).expect("write damaged store");
            let outcome = open_acknowledgement_gate(data.path(), "qa3463-app-a", None)
                .expect("the gate evaluates");
            assert_eq!(
                outcome,
                Some(InstalledAppOpenOutcome::AcknowledgementRequired),
                "damaged store must fail closed: {raw}"
            );
        }

        // Control: the valid version-1 document with the id opens directly.
        std::fs::write(&path, r#"{"version":1,"acknowledged":["qa3463-app-a"]}"#)
            .expect("write valid store");
        assert_eq!(
            open_acknowledgement_gate(data.path(), "qa3463-app-a", None).expect("gate"),
            None
        );
    }

    /// R-3.1 — the gate sits after `resolve_open_target` and BEFORE any declared
    /// table work or window build: an unacknowledged open returns early, so no
    /// window is ever constructed.
    #[test]
    fn the_open_path_gates_before_any_table_or_window_work() {
        let source = include_str!("commands_window.rs");
        let start = source
            .find("pub async fn installed_app_open(")
            .expect("the open command exists");
        let body = &source[start..];
        let body = body
            .find("pub async fn installed_app_close(")
            .map(|end| &body[..end])
            .expect("the close command follows the open command");

        let resolve = body
            .find("window::resolve_open_target(&resolve_dir, &resolve_id)")
            .expect("the open command verifies the record");
        let gate = body
            .find("open_acknowledgement_gate(&data_dir, &id, acknowledge)")
            .expect("the open command evaluates the acknowledgement gate");
        let early_return = body
            .find("return Ok(outcome);")
            .expect("the gate returns the structured outcome early");
        let read = body
            .find("open_declaration(&manifest_dir, &manifest_data_dir, &manifest_id, manifest_source)")
            .expect("the open command reads the declaration");
        let build = body
            .find("window::open_installed_app_window(&app, &target)")
            .expect("the open command builds the window");

        assert!(
            resolve < gate && gate < early_return && early_return < read && read < build,
            "order must be verify (at {resolve}) → gate (at {gate}) → early return \
             (at {early_return}) → declaration read (at {read}) → build (at {build})"
        );
    }

    // ── Spec #3504 (ST-4): the host-owned local-backend lifecycle hooks ──────

    /// R-1.1 / R-3.3 — the local-backend step runs on the blocking pool between
    /// the declaration materialisation and the window build.
    #[test]
    fn the_open_path_runs_the_local_backend_step_between_declaration_and_window() {
        let source = include_str!("commands_window.rs");
        let start = source
            .find("pub async fn installed_app_open(")
            .expect("the open command exists");
        let body = &source[start..];
        let body = body
            .find("pub async fn installed_app_close(")
            .map(|end| &body[..end])
            .expect("the close command follows the open command");

        let materialize = body
            .find("materialize_open_declaration(&app, &declaration)")
            .expect("the open command materialises the declaration");
        let step = body
            .find("run_local_backend_step(")
            .expect("the open command runs the local-backend step");
        let blocking = body[..step]
            .rfind("tauri::async_runtime::spawn_blocking(move || {")
            .expect("the local-backend step runs on the blocking pool");
        let build = body
            .find("window::open_installed_app_window(&app, &target)")
            .expect("the open command builds the window");

        assert!(
            materialize < blocking && blocking < step && step < build,
            "order must be materialize (at {materialize}) → blocking start (at {blocking}) → \
             local backend step (at {step}) → window build (at {build})"
        );
        assert!(
            !body.contains("tokio::spawn"),
            "the local-backend step never spawns on tokio directly"
        );
    }

    /// R-1.3 / R-3.1 / R-3.3 — the local-backend step reads the declaration,
    /// plans with the `high-risk.local-backend` consent, records the
    /// `consent_required` document, and launches through `ensure_started`; a
    /// missing consent or a failed start never refuses the open (every plan arm
    /// returns `Ok(())`).
    #[test]
    fn the_local_backend_step_plans_with_the_consent_and_never_refuses_the_open() {
        let source = include_str!("commands_window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        let start = product
            .find("fn run_local_backend_step(")
            .expect("the local-backend step exists");
        let body = &product[start..];

        assert!(
            body.contains("open_local_backend_declaration(app_dir, data_dir, id, source)?;"),
            "the step reads the application's declaration"
        );
        assert!(
            body.contains(
                "consent::is_consented(data_dir, id, CapabilityId::HighRiskLocalBackend.as_str())"
            ),
            "the step plans with the per-application high-risk.local-backend consent"
        );
        assert!(
            body.contains("local_backend::plan_local_backend(declared.is_some(), consented)"),
            "the step uses the pure start plan"
        );
        for arm in [
            "local_backend::LocalBackendPlan::NotDeclared => Ok(()),",
            "local_backend::LocalBackendPlan::ConsentRequired => {",
            "local_backend::LocalBackendPlan::Launch => {",
        ] {
            assert!(body.contains(arm), "the plan arm is missing: {arm}");
        }
        assert!(
            body.contains("manager.record_consent_required(id);"),
            "the ConsentRequired arm records the consent_required document"
        );
        assert!(
            body.contains("let _ = manager.ensure_started("),
            "the Launch arm starts through the manager and discards the outcome \
             (a failed start never refuses the open)"
        );
        assert!(
            body.contains("local_backend::LocalBackendStartRequest {"),
            "the Launch arm hands the manager the bundled start request"
        );
        for field in [
            "app_id: id.to_string(),",
            "data_dir: data_dir.to_path_buf(),",
            "app_dir: app_dir.to_path_buf(),",
            "entry_relative: declaration.entry,",
        ] {
            assert!(body.contains(field), "the start request is missing {field}");
        }
        assert_eq!(
            body.matches("Ok(())").count(),
            3,
            "every plan arm returns Ok(()): a missing consent or a failed start never refuses the open"
        );
    }

    /// R-3.2 — `installed_app_close` stops the application's local backend
    /// before the window is closed.
    #[test]
    fn the_close_path_stops_the_local_backend_before_the_window() {
        let source = include_str!("commands_window.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        let start = product
            .find("pub async fn installed_app_close(")
            .expect("the close command exists");
        let body = &product[start..];
        let body = body
            .find("\nfn open_local_backend_declaration(")
            .map(|end| &body[..end])
            .unwrap_or(body);

        let stop = body
            .find("window::stop_local_backend_off_thread(&app, &id).await?;")
            .expect("the close command stops the local backend");
        let close = body
            .find("window::close_installed_window(&window::TauriWindowHost::new(&app), &id)")
            .expect("the close command closes the window");
        assert!(
            stop < close,
            "the local backend must be stopped BEFORE the window closes \
             (stop at {stop}, close at {close})"
        );
    }

    /// Spec #3504 — the open path's local-backend declaration read: `Some` for
    /// a declaring manifest (both published sources), `None` for a
    /// non-declaring control.
    #[test]
    fn the_open_local_backend_declaration_reads_the_declared_entry() {
        let data = tempfile::tempdir().expect("tempdir");

        // Registry arm: the canonical <id>/manifest.json (manifestVersion 4).
        std::fs::write(
            data.path().join(super::super::INSTALLED_MANIFEST_FILENAME),
            r#"{
  "manifestVersion": 4,
  "id": "qa3504-app-a",
  "displayName": "QA3504 App A",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.0.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "capabilities": { "version": 1, "localBackend": { "entry": "backend/server.exe" } }
}"#,
        )
        .expect("write declaring manifest");
        let declared = open_local_backend_declaration(data.path(), data.path(), "qa3504-app-a", PublishedAppSource::Installed)
            .expect("a readable canonical manifest")
            .expect("a declaring package declares its local backend");
        assert_eq!(declared.entry, "backend/server.exe");

        // Non-declaring control: a v4 manifest with no localBackend key.
        std::fs::write(
            data.path().join(super::super::INSTALLED_MANIFEST_FILENAME),
            r#"{
  "manifestVersion": 4,
  "id": "qa3504-app-b",
  "displayName": "QA3504 App B",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.0.0" },
  "entry": { "document": "index.html", "module": "main.js" }
}"#,
        )
        .expect("write non-declaring manifest");
        assert_eq!(
            open_local_backend_declaration(data.path(), data.path(), "qa3504-app-a", PublishedAppSource::Installed)
                .expect("a readable canonical manifest"),
            None,
            "a package that declares no localBackend composes no declaration"
        );

        // Folder arm: read from the app's own fredo-app.json.
        let dir = data.path().join("folder-app");
        std::fs::create_dir_all(&dir).expect("dir");
        std::fs::write(
            dir.join("fredo-app.json"),
            r#"{
  "manifestVersion": 4,
  "id": "qa3504-folder",
  "displayName": "QA3504 Folder",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.0.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "capabilities": { "version": 1, "localBackend": { "entry": "backend/server.exe" } }
}"#,
        )
        .expect("fredo-app.json");
        let folder = open_local_backend_declaration(&dir, data.path(), "qa3504-folder", PublishedAppSource::AddonFolder)
            .expect("a readable folder declaration")
            .expect("a declaring folder app declares its local backend");
        assert_eq!(folder.entry, "backend/server.exe");
    }
}

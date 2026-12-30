//! The two consent Tauri commands (Spec #3146, ST-2/ST-5).
//!
//! | Command | Args | Success | Failure |
//! |---|---|---|---|
//! | [`installed_app_consent_grant`] | `appId`, `capability` | [`InstalledAppCapabilityStatus`] | [`InstalledAppError`] |
//! | [`installed_app_consent_revoke`] | `appId`, `capability` | [`InstalledAppCapabilityStatus`] | [`InstalledAppError`] |
//!
//! # Built-in tier only
//!
//! These are the commands the settings pane calls, and the settings pane is a
//! built-in window. The `installed-<id>` window holds the ordered eight-entry
//! named companion-host permission set
//! (`capabilities/installed-app-commands.json` with `windows: ["installed-*"]`,
//! shared with the framed `fredoapp` document), and neither consent command is
//! in that named set, so both stay ACL-refused to an installed window: there is
//! no permission that would let it, and `runtime::capability_guard` pins the
//! ordered set (which does name `allow-installed-app-invoke`). The
//! ACL refusal therefore happens before this module's code runs — a host-side
//! consent granted by untrusted code is unreachable by construction, not by a
//! check in here. Opening a third-party app is behind the #3463 insecurity
//! warning and recorded acknowledgement.
//!
//! # Returned status is the authority
//!
//! Both commands return the application's FULL [`InstalledAppCapabilityStatus`]
//! after the write, so the surface that called them renders the host's record
//! rather than a guess. A refusal changes nothing on disk (see
//! [`super::consent::grant`] / [`super::consent::revoke`]).
//!
//! # The `high-risk.local-backend` hooks (Spec #3504, R-2.5 / R-3.2 / R-3.4)
//!
//! The local-backend capability is the ONE capability whose grant and revoke
//! carry host-side effects beyond the consent document:
//!
//! * **grant** — a FOLDER-sourced application's declaration (`fredo-app.json`)
//!   is pinned at the moment the user allows the capability
//!   ([`record_declaration_pin_after_grant`]): the SHA-256 of the declaration
//!   bytes goes into `<app_data_dir>/installed-apps-declaration-pins.json`, so
//!   every later declaration read verifies the bytes against it
//!   (`addon_source::verify_declaration_pin_if_recorded`). A registry package's
//!   declaration is already pinned by its record's `manifestSha256`. A grant
//!   never starts a live window's backend — the next open starts it.
//! * **revoke** — the application's backend is stopped, its folder declaration
//!   pin is dropped, and a live `installed-<id>` window is reloaded
//!   ([`reload_live_installed_window`]) so it re-serves in the no-backend
//!   `consent_required` state. A later open never restarts the backend without
//!   a fresh grant.
//!
//! Nothing here runs at startup, and there is no background task.

use std::path::Path;

use tauri::Manager;

use super::addon_source::{self, PublishedAppSource};
use super::authority::CapabilityId;
use super::commands_install::app_data_dir;
use super::consent;
use super::local_backend;
use super::store::InstalledAppCapabilityStatus;
use super::window;
use super::{
    store, InstalledAppError, InstalledAppRefusalCode, InstalledAppResult,
    PACKAGE_MANIFEST_FILENAME,
};

/// The ONE statement a consent revoke evaluates into a live installed window: a
/// plain document reload, so the `fredoapp` handler re-serves the document in
/// its new no-backend state (Spec #3504, R-3.4).
const RELOAD_STATEMENT: &str = "window.location.reload()";

/// The capability whose grant and revoke carry the local-backend hooks.
///
/// Read from the CLOSED vocabulary ([`CapabilityId::HighRiskLocalBackend`]) so
/// the wire spelling has ONE owner and cannot drift from the manifest validator.
fn local_backend_capability() -> &'static str {
    CapabilityId::HighRiskLocalBackend.as_str()
}

/// Allow one declared high-risk capability for one application.
///
/// Refused with the frozen install vocabulary when the id is not installed
/// (`id_not_installed`) or the package did not declare `capability` as
/// high-risk (`manifest_invalid_field`, `field: "capability"`). A refusal
/// records nothing (R-4.5).
///
/// A successful `high-risk.local-backend` grant of a FOLDER-sourced application
/// also records the declaration pin (Spec #3504, R-2.5); a live window is not
/// started by the grant (R-3.4).
#[tauri::command]
pub async fn installed_app_consent_grant(
    app: tauri::AppHandle,
    app_id: String,
    capability: String,
) -> InstalledAppResult<InstalledAppCapabilityStatus> {
    let data_dir = app_data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let status = consent::grant(&data_dir, &app_id, &capability)?;
        record_declaration_pin_after_grant(&data_dir, &app_id, &capability)?;
        Ok(status)
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the consent task could not be run: {error}"),
        )
    })?
}

/// Revoke one capability for one application.
///
/// Idempotent, and never refused for an unrecognised capability: removing
/// authority is always safe. It never removes an application and never deletes
/// data.
///
/// A `high-risk.local-backend` revoke also stops the application's backend,
/// drops its folder declaration pin and reloads a live `installed-<id>` window
/// into the no-backend `consent_required` state (Spec #3504, R-3.2 / R-3.4).
#[tauri::command]
pub async fn installed_app_consent_revoke(
    app: tauri::AppHandle,
    app_id: String,
    capability: String,
) -> InstalledAppResult<InstalledAppCapabilityStatus> {
    let data_dir = app_data_dir(&app)?;
    let task_app = app.clone();
    let task_app_id = app_id.clone();
    let task_capability = capability.clone();
    let status = tauri::async_runtime::spawn_blocking(
        move || -> InstalledAppResult<InstalledAppCapabilityStatus> {
            let status = revoke_with_pin_recovery(&data_dir, &task_app_id, &task_capability)?;
            if task_capability == local_backend_capability() {
                let manager = task_app.try_state::<local_backend::LocalBackendManager>();
                stop_backend_and_drop_pin(manager.as_deref(), &data_dir, &task_app_id)?;
            }
            Ok(status)
        },
    )
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the consent task could not be run: {error}"),
        )
    })??;

    // The live window reloads AFTER the revoke, the stop and the pin drop, so
    // the document it re-fetches is served in the no-backend state (R-3.4).
    if capability == local_backend_capability() {
        reload_live_installed_window(&app, &app_id);
    }
    Ok(status)
}

/// Revoke the capability, recovering a folder-sourced application whose
/// declaration CHANGED since its pin was recorded.
///
/// Removing authority is always safe, so the revoke must not be blocked by the
/// thing it is revoking: the read the revoke performs is refused
/// `integrity_mismatch` while the changed declaration still carries its old
/// pin. Dropping the pin first (a consent with no pin fails closed at the start
/// gate, `manifest_not_pinned`) and retrying lets the revoke complete — and the
/// user's next grant re-pins the current declaration bytes (R-2.5).
fn revoke_with_pin_recovery(
    data_dir: &Path,
    app_id: &str,
    capability: &str,
) -> InstalledAppResult<InstalledAppCapabilityStatus> {
    match consent::revoke(data_dir, app_id, capability) {
        Ok(status) => Ok(status),
        Err(error)
            if error.code == InstalledAppRefusalCode::IntegrityMismatch
                && capability == local_backend_capability() =>
        {
            tracing::info!(
                target: super::scheme::TRACE_TARGET,
                app_id,
                "the declaration changed since its pin was recorded; dropping the pin so the \
                 revoke can complete"
            );
            local_backend::drop_folder_declaration_pin(data_dir, app_id)?;
            consent::revoke(data_dir, app_id, capability)
        }
        Err(error) => Err(error),
    }
}

/// Record the folder-source declaration pin a successful
/// `high-risk.local-backend` grant owes (Spec #3504, R-2.5 — the folder half).
///
/// A FOLDER-sourced application has no install record, so the SHA-256 of its
/// `fredo-app.json` bytes is pinned in
/// `<app_data_dir>/installed-apps-declaration-pins.json` at the moment the user
/// allows the capability. A REGISTRY package's declaration is already pinned by
/// its record's `manifestSha256` (ST-1), so nothing is recorded for it here —
/// the pin is a folder-source mechanism only.
///
/// A grant never starts a live window's backend: the next open starts it
/// (R-3.4).
fn record_declaration_pin_after_grant(
    data_dir: &Path,
    app_id: &str,
    capability: &str,
) -> InstalledAppResult<()> {
    if capability != local_backend_capability() {
        return Ok(());
    }
    let resolved = addon_source::resolve_published_app(data_dir, app_id)?;
    if resolved.source != PublishedAppSource::AddonFolder {
        return Ok(());
    }
    let declaration_path = resolved.app_dir.join(PACKAGE_MANIFEST_FILENAME);
    let bytes = std::fs::read(&declaration_path).map_err(|error| {
        InstalledAppError::io(&format!("reading {}", declaration_path.display()), &error)
    })?;
    let digest = store::sha256_hex(&bytes);
    local_backend::record_folder_declaration_pin(data_dir, app_id, &digest)
}

/// Stop the application's backend and drop its folder declaration pin — the two
/// host-side effects of a `high-risk.local-backend` revoke that need no window
/// (Spec #3504, R-3.2 / R-2.5).
///
/// Both are idempotent: a backend that is not running is removed without a kill
/// (a `None` manager — the state is not managed — is a successful no-op), and a
/// registry-sourced application has no declaration pin, so the drop rewrites
/// nothing.
fn stop_backend_and_drop_pin(
    manager: Option<&local_backend::LocalBackendManager>,
    data_dir: &Path,
    app_id: &str,
) -> InstalledAppResult<()> {
    if let Some(manager) = manager {
        manager.stop(app_id);
    }
    local_backend::drop_folder_declaration_pin(data_dir, app_id)
}

/// Reload a live `installed-<id>` window so it re-serves in the no-backend
/// `consent_required` state (Spec #3504, R-3.4).
///
/// A window that is not open is a successful no-op — the next open serves the
/// new state. Returns whether a window was reloaded. A failed eval is logged
/// and never fails the revoke: the consent is already revoked, the backend
/// already stopped and the pin already dropped, and the window may simply be
/// closing.
fn reload_live_installed_window(app: &tauri::AppHandle, app_id: &str) -> bool {
    let label = window::installed_app_window_label(app_id);
    let Some(target) = window::installed_app_windows(app)
        .into_iter()
        .find(|window| window.label() == label)
    else {
        return false;
    };
    match target.eval(RELOAD_STATEMENT) {
        Ok(()) => {
            tracing::info!(
                target: super::scheme::TRACE_TARGET,
                app_id,
                label = %label,
                "reloaded the live installed-app window after the local-backend consent revoke"
            );
            true
        }
        Err(error) => {
            tracing::warn!(
                target: super::scheme::TRACE_TARGET,
                app_id,
                label = %label,
                error = %error,
                "the live installed-app window refused the reload eval (closing?); the next \
                 open serves the no-backend state"
            );
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::applications::installed_apps::addon_folder;
    use std::path::PathBuf;

    /// A folder-sourced DECLARING app (Spec #3504): a v4 `fredo-app.json` with
    /// `capabilities.localBackend.entry`, the two entry files and the declared
    /// backend entry file. Returns the app folder.
    fn write_declaring_folder(root: &Path, folder: &str, id: &str, display_name: &str) -> PathBuf {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("create app dir");
        let manifest = format!(
            r#"{{
  "manifestVersion": 4,
  "id": "{id}",
  "displayName": "{display_name}",
  "version": "1.0.0",
  "engines": {{ "fredo": ">=0.0.0" }},
  "entry": {{ "document": "index.html", "module": "main.js" }},
  "capabilities": {{ "version": 1, "localBackend": {{ "entry": "backend/server.exe" }} }}
}}"#
        );
        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), manifest).expect("declaration");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
        std::fs::create_dir_all(dir.join("backend")).expect("backend dir");
        std::fs::write(dir.join("backend/server.exe"), b"MZ").expect("backend entry");
        dir
    }

    /// The capability's wire spelling comes from the CLOSED vocabulary.
    #[test]
    fn the_local_backend_capability_is_the_closed_vocabulary_wire_string() {
        assert_eq!(local_backend_capability(), "high-risk.local-backend");
    }

    /// F-20 / R-2.5 — a successful `high-risk.local-backend` grant of a FOLDER
    /// sourced application records the declaration pin: the SHA-256 of the
    /// `fredo-app.json` bytes, in `<app_data_dir>/installed-apps-declaration-pins.json`.
    #[test]
    fn a_local_backend_grant_pins_the_folder_declaration_bytes() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("addon");
        std::fs::create_dir_all(&root).expect("addon root");
        let dir = write_declaring_folder(&root, "declaring", "qa3504-addon-backend", "QA3504 addon");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set addon folder");

        let declaration =
            std::fs::read(dir.join(PACKAGE_MANIFEST_FILENAME)).expect("read declaration");
        let expected = store::sha256_hex(&declaration);

        // Nothing is pinned before the grant.
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), "qa3504-addon-backend"),
            None
        );

        record_declaration_pin_after_grant(
            data.path(),
            "qa3504-addon-backend",
            local_backend_capability(),
        )
        .expect("record the pin");

        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), "qa3504-addon-backend"),
            Some(expected.clone()),
            "the pin is the SHA-256 of the fredo-app.json bytes the grant resolved"
        );

        // The store's wire shape: { "version": 1, "pins": { "<id>": "<sha256 hex>" } }.
        let raw = std::fs::read_to_string(data.path().join(local_backend::DECLARATION_PINS_FILENAME))
            .expect("read the pin store");
        let value: serde_json::Value = serde_json::from_str(&raw).expect("json");
        assert_eq!(value["version"], 1);
        assert_eq!(
            value["pins"]["qa3504-addon-backend"].as_str(),
            Some(expected.as_str())
        );
    }

    /// R-2.5 — the pin is a FOLDER-source mechanism only: a grant of another
    /// capability records nothing, and a registry package (already pinned by its
    /// record's `manifestSha256`) records no declaration pin.
    #[test]
    fn another_capability_and_a_registry_app_record_no_declaration_pin() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("addon");
        std::fs::create_dir_all(&root).expect("addon root");
        write_declaring_folder(&root, "declaring", "qa3504-addon-other", "QA3504 addon");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set addon folder");

        record_declaration_pin_after_grant(
            data.path(),
            "qa3504-addon-other",
            "high-risk.database-query",
        )
        .expect("another capability is a no-op");
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), "qa3504-addon-other"),
            None,
            "a grant of another capability records no declaration pin"
        );

        // A registry package: the folder pin store is untouched.
        let registry_dir = store::app_dir(&store::install_root(data.path()), "qa3504-package");
        std::fs::create_dir_all(&registry_dir).expect("registry app dir");
        record_declaration_pin_after_grant(data.path(), "qa3504-package", local_backend_capability())
            .expect("a registry app is a no-op");
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), "qa3504-package"),
            None,
            "a registry package's declaration is pinned by its record, never here"
        );
        assert!(
            !data.path().join(local_backend::DECLARATION_PINS_FILENAME).exists(),
            "no pin store is written when nothing is pinned"
        );
    }

    /// R-3.2 / R-2.5 — the revoke's host-side effects: the backend is stopped
    /// (idempotently, with or without the managed state) and the folder
    /// declaration pin is dropped.
    #[test]
    fn the_revoke_stops_the_backend_and_drops_the_folder_pin() {
        let data = tempfile::tempdir().expect("tempdir");
        let id = "qa3504-addon-backend";
        local_backend::record_folder_declaration_pin(data.path(), id, "deadbeef")
            .expect("seed a pin");
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), id),
            Some("deadbeef".to_string())
        );

        let manager = local_backend::LocalBackendManager::default();
        stop_backend_and_drop_pin(Some(&manager), data.path(), id).expect("revoke effects");
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), id),
            None,
            "the revoke drops the folder declaration pin"
        );

        // Idempotent: a second pass with no managed state is a successful no-op.
        stop_backend_and_drop_pin(None, data.path(), id).expect("idempotent");
        assert_eq!(local_backend::folder_declaration_pin(data.path(), id), None);
    }

    /// F-20 — a folder declaration that CHANGED since its pin was recorded must
    /// not block a revoke: removing authority is always safe. The revoke's own
    /// read is refused `integrity_mismatch` while the changed declaration still
    /// carries its old pin, so the recovery drops the pin first and retries.
    #[test]
    fn a_changed_pinned_declaration_still_revokes_and_drops_the_pin() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("addon");
        std::fs::create_dir_all(&root).expect("addon root");
        let id = "qa3504-addon-backend";
        let dir = write_declaring_folder(&root, "declaring", id, "QA3504 addon");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set addon folder");

        // The grant + its pin.
        consent::grant(data.path(), id, local_backend_capability()).expect("grant");
        record_declaration_pin_after_grant(data.path(), id, local_backend_capability())
            .expect("record the pin");

        // Mutate the declaration (still a valid declaring declaration).
        let mutated = std::fs::read_to_string(dir.join(PACKAGE_MANIFEST_FILENAME))
            .expect("read declaration")
            .replace("QA3504 addon", "QA3504 addon changed");
        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), &mutated).expect("mutate");

        // RED leg: the plain revoke's declaration read is refused while the
        // changed declaration still carries its old pin.
        let error = consent::revoke(data.path(), id, local_backend_capability())
            .expect_err("the changed declaration is refused integrity_mismatch");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityMismatch);

        // The recovery drops the pin and completes the revoke.
        let status = revoke_with_pin_recovery(data.path(), id, local_backend_capability())
            .expect("the revoke completes");
        assert!(status.consented.is_empty(), "the grant is gone: {status:?}");
        assert_eq!(
            local_backend::folder_declaration_pin(data.path(), id),
            None,
            "the pin is dropped"
        );
        assert!(!consent::is_consented(data.path(), id, local_backend_capability()));
    }

    /// The command surface this module owns is exactly two functions — a guard so
    /// a later change cannot quietly add a third loaded/consented verb here.
    #[test]
    fn the_module_owns_exactly_the_two_consent_commands() {
        let source = include_str!("commands_consent.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        let attribute = ["#[tauri", "::command]"].concat();
        assert_eq!(
            product.matches(&attribute).count(),
            2,
            "commands_consent.rs must carry exactly grant + revoke"
        );
        assert!(product.contains("pub async fn installed_app_consent_grant("));
        assert!(product.contains("pub async fn installed_app_consent_revoke("));
    }

    /// The `high-risk.local-backend` hooks are WIRED into the two commands
    /// (Spec #3504, R-2.5 / R-3.2 / R-3.4): one pin-record call site, the pin
    /// drop on the revoke (the post-revoke drop plus the changed-declaration
    /// recovery), the manager stop, and the ONE reload eval of the ONE reload
    /// statement.
    #[test]
    fn the_local_backend_hooks_are_wired_into_the_consent_commands() {
        let source = include_str!("commands_consent.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        assert_eq!(
            product.matches("local_backend::record_folder_declaration_pin(").count(),
            1,
            "the grant hook records the pin at exactly one call site"
        );
        assert_eq!(
            product.matches("local_backend::drop_folder_declaration_pin(").count(),
            2,
            "the revoke drops the pin (post-revoke + the changed-declaration recovery)"
        );
        assert_eq!(
            product.matches("manager.stop(").count(),
            1,
            "the revoke stops the backend through the managed manager"
        );
        assert_eq!(
            product.matches("target.eval(RELOAD_STATEMENT)").count(),
            1,
            "the live window reload is exactly one eval of the reload statement"
        );
        assert!(product.contains("const RELOAD_STATEMENT: &str = \"window.location.reload()\";"));
        assert!(product.contains("window::installed_app_windows(app)"));
        assert!(product.contains("window::installed_app_window_label(app_id)"));
        // The capability is read from the CLOSED vocabulary, never re-spelled.
        assert!(product.contains("CapabilityId::HighRiskLocalBackend.as_str()"));
        // Both hooks run inside the command bodies (not only exported helpers).
        assert_eq!(
            product.matches("record_declaration_pin_after_grant(&data_dir").count(),
            1
        );
        assert_eq!(
            product.matches("stop_backend_and_drop_pin(manager.as_deref()").count(),
            1
        );
        assert_eq!(
            product.matches("reload_live_installed_window(&app, &app_id)").count(),
            1
        );
    }

    /// Both commands must be registered, or the settings surface's two calls are
    /// dead ends. The manifest list is the permission source; `lib.rs` is the
    /// handler source; the built-in permission set is what makes them reachable
    /// from the pane's window (the shipped guard requires one grant per
    /// registered command).
    #[test]
    fn the_two_commands_are_registered_manifested_and_granted() {
        for command in ["installed_app_consent_grant", "installed_app_consent_revoke"] {
            assert!(
                crate::runtime::command_manifest::COMMAND_MANIFEST.contains(&command),
                "{command} must be a COMMAND_MANIFEST entry"
            );
            let lib = include_str!("../../lib.rs");
            assert!(
                lib.contains(command),
                "{command} must be registered in lib.rs's generate_handler![]"
            );
            let grants = include_str!("../../../permissions/app/default.toml");
            let permission = format!("\"allow-{}\"", command.replace('_', "-"));
            assert!(
                grants.contains(&permission),
                "{command} must be granted in permissions/app/default.toml ({permission})"
            );
        }

        // ... and neither consent command is in the installed window's named
        // companion-host capability set (capabilities/installed-app-commands.json,
        // which the framed fredoapp document shares and which names the dispatcher).
        let installed =
            include_str!("../../../capabilities/installed-app-commands.json");
        assert!(!installed.contains("installed-app-consent"));
        assert!(installed.contains("\"allow-installed-app-invoke\""));
    }
}

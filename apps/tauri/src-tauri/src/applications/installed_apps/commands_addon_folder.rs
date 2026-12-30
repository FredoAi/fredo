//! The three addon-folder Tauri commands (Spec #3503, ST-1).
//!
//! Exactly three commands, and no others:
//!
//! | Command | Args (camelCase) | Success | Failure |
//! |---|---|---|---|
//! | [`installed_apps_addon_folder_get`] | none | [`AddonFolderStatus`] | [`InstalledAppError`] |
//! | [`installed_apps_addon_folder_set`] | `folderPath?: string` (absent/blank ⇒ native picker) | [`AddonFolderStatus`] | [`InstalledAppError`] |
//! | [`installed_apps_addon_folder_clear`] | none | [`AddonFolderStatus`] | [`InstalledAppError`] |
//!
//! All three are **webview-facing** and belong to the BUILT-IN window class only:
//! they are registered in `lib.rs`, listed in `runtime/command_manifest.rs`, and
//! granted in `permissions/app/default.toml` — and none of them is in the
//! `installed-<id>` window's ordered eight-entry named companion-host permission
//! set (`capabilities/installed-app-commands.json`, shared with the framed
//! `fredoapp` document), so an installed window cannot reach any of the three:
//! everything outside the named set stays ACL-refused.
//!
//! # `set` and `clear` close the windows a change invalidates
//!
//! When the configured folder changes or is cleared, an already-open
//! folder-sourced app whose id no longer resolves must not keep serving bytes
//! that are gone: both commands close every live `installed-<id>` window whose id
//! no longer resolves after the change, and never touch a window of an id that
//! still resolves. The close seam is the shipped
//! [`super::window::close_installed_window`].
//!
//! # Nothing runs at startup
//!
//! The folder is read when a command asks, never from `lib.rs`'s setup closure
//! (R-5.5: startup cost must not grow). The document is read per call, like the
//! consent and acknowledgement stores, so a folder changed outside Fredo is
//! observed on the next call with no restart.
//!
//! # Thread discipline
//!
//! The filesystem work (the native folder probe, the discovery scan, the write)
//! runs on [`tauri::async_runtime::spawn_blocking`]; the windows are closed from
//! the async runtime, never a blocking worker.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;

use super::addon_folder::{self, AddonFolderState};
use super::addon_source::{self, AddonIdConflict, AddonScanResult, InvalidAddonFolder};
use super::commands_install::app_data_dir;
use super::window;
use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, INSTALLED_APP_WINDOW_LABEL_PREFIX,
};

/// The native folder picker's title.
const ADDON_FOLDER_DIALOG_TITLE: &str = "Choose an addon folder";

/// One VALID app folder discovered in the addon folder, as the settings surface
/// lists it: the display name, the manifest id, and the folder name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonFolderApp {
    /// The manifest `id` (the app's identity, never the folder name).
    pub id: String,
    /// The manifest `displayName`.
    pub display_name: String,
    /// The direct subfolder's name.
    pub folder: String,
}

/// R-3.5 — a valid addon app whose id an installed PACKAGE already provides.
/// The registry wins; this reports the folder's copy so the drop is auditable,
/// never silent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShadowedAddonApp {
    /// The shared id.
    pub id: String,
    /// The addon folder's copy.
    pub folder: String,
    /// The frozen `already_installed` code (no 23rd code).
    pub code: InstalledAppRefusalCode,
}

/// The addon folder's status — the ONE wire shape every addon-folder command
/// returns.
///
/// `path` is an **ABSENT key** when no folder is configured (`state: "unset"`) —
/// never `null` (G-413).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonFolderStatus {
    /// The configured folder, ABSENT when none is configured.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    /// The folder's condition ([`AddonFolderState`]).
    pub state: AddonFolderState,
    /// The number of VALID app folders discovered (0 when unset/missing/
    /// unreadable; a shadowed folder is valid, so it is counted).
    pub app_count: usize,
    /// One row per VALID app folder (display name + id + folder name).
    pub apps: Vec<AddonFolderApp>,
    /// Every invalid direct subfolder, folder-name ascending.
    pub invalid_folders: Vec<InvalidAddonFolder>,
    /// The duplicate-id conflicts inside the addon folder, id ascending.
    pub conflicts: Vec<AddonIdConflict>,
    /// Every valid app whose id an installed package already provides, id
    /// ascending.
    pub shadowed: Vec<ShadowedAddonApp>,
}

/// Build the addon-folder status for `data_dir`. Pure (reads the filesystem).
pub fn build_status(data_dir: &Path) -> AddonFolderStatus {
    let scan = addon_source::scan_addon_apps(data_dir);
    status_from_scan(&scan)
}

/// Project a scan result into the wire status.
///
/// `shadowed` is assembled HERE (not inside the discovery scan): the scan stays
/// registry-agnostic, and the cross-origin precedence reads the registry ids the
/// scan already named.
pub fn status_from_scan(scan: &AddonScanResult) -> AddonFolderStatus {
    let apps: Vec<AddonFolderApp> = scan
        .folders
        .iter()
        .map(|app| AddonFolderApp {
            id: app.id.clone(),
            display_name: app.display_name.clone(),
            folder: app.folder.clone(),
        })
        .collect();

    let mut shadowed: Vec<ShadowedAddonApp> = scan
        .resolved
        .iter()
        .filter(|app| scan.registry_ids.contains(&app.id))
        .map(|app| ShadowedAddonApp {
            id: app.id.clone(),
            folder: app.folder.clone(),
            code: InstalledAppRefusalCode::AlreadyInstalled,
        })
        .collect();
    shadowed.sort_by(|left, right| {
        left.id.cmp(&right.id).then_with(|| left.folder.cmp(&right.folder))
    });

    AddonFolderStatus {
        path: scan
            .folder
            .as_ref()
            .map(|path| path.to_string_lossy().into_owned()),
        state: scan.state,
        app_count: apps.len(),
        apps,
        invalid_folders: scan.invalid.clone(),
        conflicts: scan.conflicts.clone(),
        shadowed,
    }
}

/// Read the addon folder's status without changing anything (AC1's read).
#[tauri::command]
pub async fn installed_apps_addon_folder_get(app: AppHandle) -> InstalledAppResult<AddonFolderStatus> {
    let data_dir = app_data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || build_status(&data_dir))
        .await
        .map_err(|error| {
            InstalledAppError::new(
                InstalledAppRefusalCode::IoError,
                format!("the addon-folder read could not be run: {error}"),
            )
        })
}

/// Point Fredo at an addon folder (AC1): persist the chosen folder and report
/// the new status.
///
/// `folderPath` absent **or blank** opens the native folder picker; a dismissed
/// picker is a successful no-op returning the unchanged status. A confirmed
/// selection is persisted (atomically) and every live `installed-<id>` window
/// whose id no longer resolves is closed.
#[tauri::command]
pub async fn installed_apps_addon_folder_set(
    app: AppHandle,
    folder_path: Option<String>,
) -> InstalledAppResult<AddonFolderStatus> {
    let data_dir = app_data_dir(&app)?;

    let named = folder_path
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);

    let chosen = match named {
        Some(path) => Some(path),
        None => pick_folder().await?,
    };

    let Some(chosen) = chosen else {
        // A dismissed picker changes nothing and returns the unchanged status.
        let read_dir = data_dir.clone();
        return tauri::async_runtime::spawn_blocking(move || build_status(&read_dir))
            .await
            .map_err(|error| {
                InstalledAppError::new(
                    InstalledAppRefusalCode::IoError,
                    format!("the addon-folder read could not be run: {error}"),
                )
            });
    };

    let work_dir = data_dir.clone();
    let scan = tauri::async_runtime::spawn_blocking(move || -> InstalledAppResult<AddonScanResult> {
        addon_folder::write_addon_folder(&work_dir, Some(&chosen))?;
        Ok(addon_source::scan_addon_apps(&work_dir))
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the addon-folder change could not be run: {error}"),
        )
    })??;

    close_unresolved_windows(&app, &scan);
    Ok(status_from_scan(&scan))
}

/// Clear the addon folder (AC1): no folder is configured afterwards, and the
/// document is kept (versioned) with no `addonFolder` key.
///
/// Every live `installed-<id>` window whose id no longer resolves (it was
/// folder-sourced and no folder remains) is closed.
#[tauri::command]
pub async fn installed_apps_addon_folder_clear(
    app: AppHandle,
) -> InstalledAppResult<AddonFolderStatus> {
    let data_dir = app_data_dir(&app)?;

    let work_dir = data_dir.clone();
    let scan = tauri::async_runtime::spawn_blocking(move || -> InstalledAppResult<AddonScanResult> {
        addon_folder::write_addon_folder(&work_dir, None)?;
        Ok(addon_source::scan_addon_apps(&work_dir))
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the addon-folder change could not be run: {error}"),
        )
    })??;

    close_unresolved_windows(&app, &scan);
    Ok(status_from_scan(&scan))
}

/// Open the native "choose a folder" dialog off the UI thread. A cancelled
/// dialog is `Ok(None)`.
async fn pick_folder() -> InstalledAppResult<Option<PathBuf>> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title(ADDON_FOLDER_DIALOG_TITLE)
            .pick_folder()
    })
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the folder picker could not be opened: {error}"),
        )
    })
}

/// Close every live `installed-<id>` window whose id no longer resolves.
///
/// "Resolves" is the union of the registry's id set and the addon folder's
/// resolved ids — the SAME precedence the listing applies (registry wins). A
/// window of an id that still resolves is never touched; a close failure is
/// logged and never fails the command (the change itself already landed).
fn close_unresolved_windows(app: &AppHandle, scan: &AddonScanResult) {
    let mut resolving: BTreeSet<String> = scan.registry_ids.clone();
    for app in &scan.resolved {
        resolving.insert(app.id.clone());
    }

    for window in window::installed_app_windows(app) {
        let label = window.label().to_string();
        let Some(id) = label.strip_prefix(INSTALLED_APP_WINDOW_LABEL_PREFIX) else {
            continue;
        };
        if resolving.contains(id) {
            continue;
        }
        if let Err(error) =
            window::close_installed_window(&window::TauriWindowHost::new(app), id)
        {
            tracing::warn!(
                target: "fredo::installed_apps::addon_folder",
                "the {label} window could not be closed after the addon-folder change: {error}"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::store;
    use super::super::store::AppOrigin;

    fn manifest_json(id: &str) -> String {
        format!(
            r#"{{
  "manifestVersion": 1,
  "id": "{id}",
  "displayName": "QA3503 {id}",
  "version": "1.0.0",
  "engines": {{ "fredo": ">=0.0.0" }},
  "entry": {{ "document": "index.html", "module": "main.js" }}
}}"#
        )
    }

    fn write_app(root: &Path, folder: &str, id: &str) {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("create app dir");
        std::fs::write(dir.join("fredo-app.json"), manifest_json(id)).expect("manifest");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
    }

    /// The module owns exactly three commands — a guard so a later sub-task's
    /// command cannot be added here by accident.
    #[test]
    fn the_module_owns_exactly_the_three_addon_folder_commands() {
        let source = include_str!("commands_addon_folder.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        let attribute = ["#[tauri", "::command]"].concat();
        assert_eq!(
            product.matches(&attribute).count(),
            3,
            "commands_addon_folder.rs must carry exactly get + set + clear"
        );
        for name in [
            "pub async fn installed_apps_addon_folder_get(",
            "pub async fn installed_apps_addon_folder_set(",
            "pub async fn installed_apps_addon_folder_clear(",
        ] {
            assert!(product.contains(name), "missing {name}");
        }
        // `set` takes exactly one optional argument (plus the AppHandle); `get`
        // and `clear` take none. No bundled args struct is needed.
        assert_eq!(
            product.matches("folder_path: Option<String>").count(),
            1,
            "only `set` takes the optional folderPath"
        );
    }

    #[test]
    fn the_status_omits_the_path_key_when_unset() {
        let status = AddonFolderStatus {
            path: None,
            state: AddonFolderState::Unset,
            app_count: 0,
            apps: Vec::new(),
            invalid_folders: Vec::new(),
            conflicts: Vec::new(),
            shadowed: Vec::new(),
        };
        let value = serde_json::to_value(&status).expect("serialize");
        let object = value.as_object().expect("object");
        assert!(
            !object.contains_key("path"),
            "an unset folder is an ABSENT key, never null: {value}"
        );
        assert_eq!(object.get("state").and_then(|state| state.as_str()), Some("unset"));
        // camelCase keys are the wire contract.
        for key in ["appCount", "apps", "invalidFolders", "conflicts", "shadowed"] {
            assert!(object.contains_key(key), "{key} must be present: {value}");
        }
    }

    #[test]
    fn the_status_carries_the_path_key_when_configured() {
        let status = AddonFolderStatus {
            path: Some("C:\\apps".to_string()),
            state: AddonFolderState::Ok,
            app_count: 0,
            apps: Vec::new(),
            invalid_folders: Vec::new(),
            conflicts: Vec::new(),
            shadowed: Vec::new(),
        };
        let value = serde_json::to_value(&status).expect("serialize");
        assert_eq!(
            value.get("path").and_then(|path| path.as_str()),
            Some("C:\\apps")
        );
    }

    #[test]
    fn build_status_reports_the_discovered_apps_and_the_count() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "one", "qa3503-one");
        write_app(&root, "two", "qa3503-two");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set");

        let status = build_status(data.path());
        assert_eq!(status.state, AddonFolderState::Ok);
        assert_eq!(status.app_count, 2);
        assert_eq!(status.apps.len(), 2);
        assert_eq!(status.path.as_deref(), Some(root.to_string_lossy().as_ref()));
        assert!(status.shadowed.is_empty());
    }

    #[test]
    fn build_status_reports_a_shadowed_app_and_counts_it() {
        let data = tempfile::tempdir().expect("tempdir");
        // An installed package with the SAME id.
        let registry = store::install_root(data.path());
        std::fs::create_dir_all(registry.join("qa3503-shadowed")).expect("registry app dir");
        // ...and the addon folder's copy.
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "shadowed-by-installed", "qa3503-shadowed");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set");

        let status = build_status(data.path());
        // The folder app is VALID, so appCount counts it.
        assert_eq!(status.app_count, 1);
        assert_eq!(status.shadowed.len(), 1);
        let shadow = &status.shadowed[0];
        assert_eq!(shadow.id, "qa3503-shadowed");
        assert_eq!(shadow.folder, "shadowed-by-installed");
        assert_eq!(shadow.code, InstalledAppRefusalCode::AlreadyInstalled);
    }

    #[test]
    fn status_from_scan_is_derived_from_the_folder_rows() {
        // Non-vacuity: a plain scan build produces the expected projections.
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "z-folder", "qa3503-app");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set");

        let scan = addon_source::scan_addon_apps(data.path());
        let status = status_from_scan(&scan);
        assert_eq!(status.apps.len(), 1);
        assert_eq!(status.apps[0].id, "qa3503-app");
        assert_eq!(status.apps[0].folder, "z-folder");
        assert_eq!(status.apps[0].display_name, "QA3503 qa3503-app");
        // The origin enum stays the repo-wide mirror (a compile-time cross-check).
        assert_eq!(AppOrigin::AddonFolder.as_str(), "addon-folder");
    }
}

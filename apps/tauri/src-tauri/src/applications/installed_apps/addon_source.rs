//! The addon-folder discovery scan (Spec #3503, ST-1) and the ONE published-app
//! resolution (Spec #3503, ST-2).
//!
//! `scan_addon_apps` is the ONE implementation shared by the listing
//! ([`super::commands_install::installed_apps_list`]) and the settings status
//! ([`super::commands_addon_folder::installed_apps_addon_folder_get`]), so the
//! two can never disagree about what the folder contains.
//!
//! # The ONE resolution (ST-2)
//!
//! [`resolve_published_app`] is the SINGLE resolution the window path
//! ([`super::window::resolve_open_target`]), the `fredoapp` scheme handler
//! ([`super::scheme::serve_request`]) and the installed-tier dispatcher
//! ([`super::dispatch::installed_app_invoke`]) all use, so the folder source
//! travels the SAME open and the SAME authority path as a zip install with no
//! addon-specific branch (R-2.3 / R-4.2). It consults exactly TWO roots — the
//! `<app_data_dir>/installed-apps/` registry and the configured addon folder —
//! and the registry WINS for a shared id (the SAME precedence the listing
//! applies, R-3.5).
//!
//! # What it reads — and what it deliberately does NOT
//!
//! It reads the configured folder from the persisted document
//! ([`super::addon_folder::read_addon_folder`]) and then its **direct
//! subdirectories** and each one's `fredo-app.json` plus the two entry files it
//! names. It never recurses into a sub-subfolder, never follows a symlinked
//! subfolder and never reads outside the configured root.
//!
//! The addon arm reads **no `record.json`**: the cross-origin precedence (R-3.5)
//! needs only the install root's directory NAMES, which [`registry_id_names`]
//! collects — the same enumeration `store::list_installed_resilient` performs
//! (`store.rs:594-651`), reading names and never a package's bytes.
//!
//! # `fredo-app.json` is validated by the SHIPPED rules ONLY
//!
//! A folder's manifest goes through [`super::manifest::parse_manifest`] — the
//! same parser the install path uses — so a folder app and an installed package
//! obey exactly one set of rules. There is deliberately **no second parser**.
//!
//! # The listing stays RESILIENT
//!
//! One malformed folder becomes ONE [`InvalidAddonFolder`] row with one of the
//! frozen [`InstalledAppRefusalCode`]s; every other folder still scans. A single
//! bad folder never aborts the scan and never suppresses a valid sibling.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::addon_folder::{probe_folder_state, read_addon_folder, AddonFolderState};
use super::manifest::{self, AppManifest};
use super::store;
use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, PACKAGE_MANIFEST_FILENAME,
    RESERVED_PATH_SEGMENT,
};

/// A direct subfolder of the addon folder that did NOT validate as a Fredo app
/// package. It is surfaced by NAME (the subfolder) plus one of the frozen 22
/// refusal codes and the code's human-readable detail — never dropped, never
/// allowed to abort the scan.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvalidAddonFolder {
    /// The direct subfolder's name (its directory name, not a manifest id).
    pub folder: String,
    /// One of the frozen 22 [`InstalledAppRefusalCode`]s (the addon arm grows no
    /// code — see §API Contracts H).
    pub code: InstalledAppRefusalCode,
    /// Human-readable detail. Rendered, never parsed.
    pub detail: String,
}

/// A duplicate id declared by two or more folders INSIDE the addon folder
/// (R-3.3): exactly one folder is picked (the code-unit-first folder name), and
/// the conflict is surfaced with the id and BOTH folder names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonIdConflict {
    /// The shared manifest id.
    pub id: String,
    /// Every folder declaring it, folder-name ascending (code-unit).
    pub folders: Vec<String>,
    /// The winning folder name (`folders[0]` — the code-unit-first name).
    pub picked: String,
}

/// A folder that validated as a Fredo app package.
///
/// The app's identity is the manifest's `id`, **not** the folder name (exactly
/// as a zip package's identity is its manifest id, not the archive's name).
#[derive(Debug, Clone, PartialEq)]
pub struct ScannedAddonApp {
    /// The manifest `id` — the app's identity.
    pub id: String,
    /// The manifest `displayName`.
    pub display_name: String,
    /// The direct subfolder's name (the app's folder inside the addon folder).
    pub folder: String,
    /// The validated manifest (already through [`manifest::parse_manifest`]).
    pub manifest: AppManifest,
}

/// The result of one addon-folder scan.
#[derive(Debug, Clone, PartialEq)]
pub struct AddonScanResult {
    /// The configured folder, or `None` when no folder is configured.
    pub folder: Option<PathBuf>,
    /// The configured folder's condition ([`AddonFolderState::Unset`] when none).
    pub state: AddonFolderState,
    /// Every VALID app folder discovered, folder-name ascending. Includes a
    /// conflict loser and a shadowed folder — both are VALID folders.
    pub folders: Vec<ScannedAddonApp>,
    /// One entry per id after the R-3.3 duplicate-id resolution (the winner).
    /// Registry-agnostic: the cross-origin precedence is applied by the caller.
    pub resolved: Vec<ScannedAddonApp>,
    /// Every invalid direct subfolder, folder-name ascending.
    pub invalid: Vec<InvalidAddonFolder>,
    /// The duplicate-id conflicts inside the addon folder, id ascending.
    pub conflicts: Vec<AddonIdConflict>,
    /// The install root's directory NAMES that are valid app ids — the registry's
    /// id set. Names only; no `record.json` is read.
    pub registry_ids: BTreeSet<String>,
}

/// The install root's directory NAMES that can be application ids.
///
/// This is the registry's id set, resolved from directory names ALONE — it reads
/// no `record.json` and no package bytes. A missing registry reads as the empty
/// set (a fresh install root has no packages).
pub fn registry_id_names(data_dir: &Path) -> BTreeSet<String> {
    let root = store::install_root(data_dir);
    let mut ids = BTreeSet::new();
    let Ok(entries) = std::fs::read_dir(&root) else {
        return ids;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !manifest::is_valid_app_id(&name) {
            continue;
        }
        if entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
            ids.insert(name);
        }
    }
    ids
}

/// Which published source provides an application (Spec #3503, §API Contracts D).
///
/// The two sources are the `<app_data_dir>/installed-apps/` registry (a zip
/// package) and a direct subfolder of the configured addon folder. Present so the
/// window path, the scheme handler and the dispatcher can decide the source from
/// ONE resolution rather than each re-deriving it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum PublishedAppSource {
    /// A package copied into `<app_data_dir>/installed-apps/<id>/`.
    Installed,
    /// An app read from a direct subfolder of the configured addon folder.
    AddonFolder,
}

/// ONE published application, resolved to its source (Spec #3503).
///
/// "Published" is the union of the two sources the user can open and run: a
/// registry package and an addon-folder app. The struct is the SINGLE shape the
/// window path and the scheme handler both consume, so the boundary is single
/// rather than doubled.
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedPublishedApp {
    /// The application's identity — the manifest id.
    pub id: String,
    /// The declared display name. For a folder-sourced app this is the manifest's
    /// `displayName`; for a registry app the registry arm's own record IS the
    /// authority for the title/name, read at its existing call site, so this
    /// carries the id as a harmless placeholder.
    pub display_name: String,
    /// Which source provides this application.
    pub source: PublishedAppSource,
    /// The application's own folder: `<install_root>/<id>` for a registry app,
    /// `<addon-folder>/<folder-name>` for a folder-sourced app. For a folder app
    /// this IS the serve root (R-2.3); for a registry app the serve root is its
    /// `files/` subdirectory.
    pub app_dir: PathBuf,
    /// A folder-sourced app's validated declaration (its `fredo-app.json`). `None`
    /// for a registry app, whose canonical declaration is `<id>/manifest.json`,
    /// read at its own call site.
    pub folder_manifest: Option<AppManifest>,
}

/// Resolve ONE published application to its source (Spec #3503, §API Contracts D).
///
/// # The ONE resolution
///
/// This is the SINGLE resolution the window path
/// ([`super::window::resolve_open_target`]), the scheme handler
/// ([`super::scheme::serve_request`]) and the dispatcher
/// ([`super::dispatch::installed_app_invoke`]) all use, so a folder-sourced app
/// travels the SAME open and the SAME authority path as a zip install with no
/// addon-specific branch (R-4.2).
///
/// # The two roots (exactly two, never a parent walk)
///
/// `<app_data_dir>/installed-apps/` (the registry, by directory NAME only) and the
/// configured addon folder (via [`scan_addon_apps`]). The registry WINS for a
/// shared id — the SAME precedence the listing applies (R-3.5), so the listing
/// and the open can never disagree.
///
/// # Refusals
///
/// A built-in id never resolves ([`InstalledAppRefusalCode::IdIsInstalledApp`]),
/// and an id that names no package in either root is
/// [`InstalledAppRefusalCode::IdNotInstalled`].
pub fn resolve_published_app(
    data_dir: &Path,
    id: &str,
) -> InstalledAppResult<ResolvedPublishedApp> {
    // A built-in id is a built-in application, never a published one (R-3.2,
    // resolve-time half). Refused before either root is read, so a folder that
    // declared a reserved id (already `id_reserved` at discovery) can never
    // resolve under it here.
    if manifest::is_reserved_app_id(id) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IdIsInstalledApp,
            format!("{id} is an application Fredo ships with, not a published application"),
        ));
    }

    // Root 1 — the registry. A directory IS a registry entry (the shipped rule),
    // and it WINS over a folder app declaring the same id (R-3.5).
    let root = store::install_root(data_dir);
    let app_dir = store::app_dir(&root, id);
    if app_dir.is_dir() {
        return Ok(ResolvedPublishedApp {
            id: id.to_string(),
            display_name: id.to_string(),
            source: PublishedAppSource::Installed,
            app_dir,
            folder_manifest: None,
        });
    }

    // Root 2 — the addon folder. `scan_addon_apps` already applied the R-3.3
    // duplicate-id resolution INSIDE the folder, so `resolved` holds the winner
    // per id.
    let scan = scan_addon_apps(data_dir);
    if let Some(app) = scan.resolved.into_iter().find(|app| app.id == id) {
        let folder = scan
            .folder
            .as_ref()
            .map(|root| root.join(&app.folder))
            .unwrap_or_default();
        return Ok(ResolvedPublishedApp {
            id: app.id.clone(),
            display_name: app.display_name.clone(),
            source: PublishedAppSource::AddonFolder,
            app_dir: folder,
            folder_manifest: Some(app.manifest),
        });
    }

    Err(InstalledAppError::new(
        InstalledAppRefusalCode::IdNotInstalled,
        format!("no published application with id {id}"),
    ))
}

/// Read the declaration of whichever published source provides `id` (Spec #3503).
///
/// The ONE declaration reader: a registry package's canonical
/// `<id>/manifest.json`, or a folder-sourced app's own `<folder>/fredo-app.json`.
/// The source is decided by [`resolve_published_app`], so the window/serve path,
/// the authority path AND the consent path all read a published app's declaration
/// through exactly ONE resolution — there is deliberately **no second dispatcher**
/// (plan §API Contracts D: "one place decides which source provides a declaration").
///
/// The refusal is [`resolve_published_app`]'s own — a built-in id is
/// [`InstalledAppRefusalCode::IdIsInstalledApp`], an id that names no package in
/// either root is [`InstalledAppRefusalCode::IdNotInstalled`]. A caller that owes a
/// more specific refusal shape maps it at its own boundary.
pub fn read_published_declaration(data_dir: &Path, id: &str) -> InstalledAppResult<AppManifest> {
    let resolved = resolve_published_app(data_dir, id)?;
    match resolved.folder_manifest {
        Some(manifest) => Ok(manifest),
        None => store::read_manifest_file(&resolved.app_dir),
    }
}

/// Read a folder-sourced app's declaration (`<dir>/fredo-app.json`).
///
/// The SHIPPED parser only — there is deliberately no second parser — so a folder
/// app's declaration is validated exactly as the install path validates a
/// package's.
pub fn read_folder_manifest(dir: &Path) -> InstalledAppResult<AppManifest> {
    let path = dir.join(PACKAGE_MANIFEST_FILENAME);
    let bytes = std::fs::read(&path)
        .map_err(|error| InstalledAppError::io(&format!("reading {}", path.display()), &error))?;
    manifest::parse_manifest(&bytes)
}

/// Scan the configured addon folder (Spec #3503).
///
/// `data_dir` is the app-data dir: the folder is read from its persisted
/// document and the registry ids from `<data_dir>/installed-apps/`. A folder
/// that is missing, unreadable or empty yields its STATE and no folders — the
/// caller still lists every installed package and every in-build app.
pub fn scan_addon_apps(data_dir: &Path) -> AddonScanResult {
    let mut result = AddonScanResult {
        folder: None,
        state: AddonFolderState::Unset,
        folders: Vec::new(),
        resolved: Vec::new(),
        invalid: Vec::new(),
        conflicts: Vec::new(),
        registry_ids: registry_id_names(data_dir),
    };

    let Some(root) = read_addon_folder(data_dir) else {
        return result;
    };
    result.folder = Some(root.clone());
    result.state = probe_folder_state(&root);
    if result.state != AddonFolderState::Ok {
        // missing / unreadable / empty: there are no subfolders to name.
        return result;
    }

    let Ok(entries) = std::fs::read_dir(&root) else {
        result.state = AddonFolderState::Unreadable;
        return result;
    };

    let mut valid: Vec<ScannedAddonApp> = Vec::new();
    for entry in entries {
        let Ok(entry) = entry else {
            continue;
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                result.invalid.push(InvalidAddonFolder {
                    folder: name.clone(),
                    code: InstalledAppRefusalCode::IoError,
                    detail: format!("the entry \"{name}\" could not be read: {error}"),
                });
                continue;
            }
        };

        // A subfolder that is not a REAL directory (a symlink/reparse point) is
        // never followed and never silently dropped (R-1.4's scan bounds, §H C3).
        if file_type.is_symlink() {
            result.invalid.push(InvalidAddonFolder {
                folder: name.clone(),
                code: InstalledAppRefusalCode::UnsafePath,
                detail: format!(
                    "\"{name}\" is a link or shortcut, not a real folder in the addon folder, so \
                     Fredo did not follow it"
                ),
            });
            continue;
        }
        // A plain file is not an app folder — discovery reads only direct
        // SUBDIRECTORIES.
        if !file_type.is_dir() {
            continue;
        }

        match validate_addon_folder(&entry.path(), &name) {
            Ok(app) => valid.push(app),
            Err(error) => result.invalid.push(InvalidAddonFolder {
                folder: name,
                code: error.code,
                detail: error.detail,
            }),
        }
    }

    let (resolved, conflicts) = resolve_duplicate_ids(valid.clone());
    result.folders = valid;
    result.folders.sort_by(|left, right| left.folder.cmp(&right.folder));
    result.resolved = resolved;
    result.resolved.sort_by(|left, right| left.folder.cmp(&right.folder));
    result.invalid.sort_by(|left, right| left.folder.cmp(&right.folder));
    result.conflicts = conflicts;
    result.conflicts.sort_by(|left, right| left.id.cmp(&right.id));
    result
}

/// Validate one direct subfolder as a Fredo app package.
///
/// The refusal ORDER is binding: `no_manifest` → the SHIPPED manifest rules →
/// `reserved_path` → `entry_missing`. A `__fredo/` subfolder is a host-reserved
/// SAFETY refusal and is checked before the entry-file existence, so a folder
/// claiming the host's namespace reports `reserved_path` regardless of its
/// entries.
fn validate_addon_folder(dir: &Path, folder_name: &str) -> InstalledAppResult<ScannedAddonApp> {
    // 1. `fredo-app.json` must be present at the folder's top level.
    let manifest_path = dir.join(PACKAGE_MANIFEST_FILENAME);
    let bytes = match std::fs::read(&manifest_path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(InstalledAppError::new(
                InstalledAppRefusalCode::NoManifest,
                format!(
                    "\"{folder_name}\" has no {PACKAGE_MANIFEST_FILENAME} in it, so Fredo cannot \
                     tell what app it is"
                ),
            ));
        }
        Err(error) => {
            return Err(InstalledAppError::io(
                &format!("reading {}", manifest_path.display()),
                &error,
            ))
        }
    };

    // 2. The SHIPPED manifest rules — the ONLY parser (no second parser).
    let manifest = manifest::parse_manifest(&bytes)?;

    // 3. The host-reserved `__fredo/` subfolder.
    if has_reserved_child(dir) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::ReservedPath,
            format!(
                "\"{folder_name}\" contains a {RESERVED_PATH_SEGMENT} folder, which is reserved \
                 for Fredo"
            ),
        ));
    }

    // 4. Both entry files the manifest names exist as regular files.
    require_entry_file(dir, &manifest.entry.document, "entry.document", folder_name)?;
    require_entry_file(dir, &manifest.entry.module, "entry.module", folder_name)?;

    Ok(ScannedAddonApp {
        id: manifest.id.clone(),
        display_name: manifest.display_name.clone(),
        folder: folder_name.to_string(),
        manifest,
    })
}

/// Does `dir` hold a direct child named exactly [`RESERVED_PATH_SEGMENT`]
/// (`__fredo`)? Only a WHOLE segment is reserved — `__fredo-like` is not.
fn has_reserved_child(dir: &Path) -> bool {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return false;
    };
    entries
        .flatten()
        .any(|entry| entry.file_name().to_string_lossy() == RESERVED_PATH_SEGMENT)
}

/// Require one entry file the manifest names to exist as a regular file.
///
/// The relative path was already validated by [`manifest::parse_manifest`]
/// (relative POSIX, no `..`, no absolute/drive/UNC form), so joining it under
/// the app folder cannot escape it.
fn require_entry_file(
    dir: &Path,
    relative: &str,
    field: &str,
    folder_name: &str,
) -> InstalledAppResult<()> {
    if dir.join(relative).is_file() {
        return Ok(());
    }
    Err(InstalledAppError::field(
        InstalledAppRefusalCode::EntryMissing,
        field,
        format!(
            "\"{folder_name}\" is missing \"{relative}\", which its {PACKAGE_MANIFEST_FILENAME} \
             names"
        ),
    ))
}

/// Resolve duplicate manifest ids inside the addon folder (R-3.3).
///
/// Exactly one folder per id survives — the code-unit-first folder name — and
/// every duplicate is reported. Deterministic: Rust's `&str` ordering is
/// byte/code-unit, never locale.
fn resolve_duplicate_ids(
    valid: Vec<ScannedAddonApp>,
) -> (Vec<ScannedAddonApp>, Vec<AddonIdConflict>) {
    let mut by_id: BTreeMap<String, Vec<ScannedAddonApp>> = BTreeMap::new();
    for app in valid {
        by_id.entry(app.id.clone()).or_default().push(app);
    }

    let mut resolved = Vec::new();
    let mut conflicts = Vec::new();
    for (id, mut group) in by_id {
        group.sort_by(|left, right| left.folder.cmp(&right.folder));
        if group.len() > 1 {
            let folders: Vec<String> = group.iter().map(|app| app.folder.clone()).collect();
            let picked = folders[0].clone();
            conflicts.push(AddonIdConflict {
                id,
                folders,
                picked,
            });
        }
        // `group` is non-empty by construction (it was created by an insert).
        if let Some(winner) = group.into_iter().next() {
            resolved.push(winner);
        }
    }
    (resolved, conflicts)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal valid `fredo-app.json` body.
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

    /// Write a valid app folder under `root`.
    fn write_app(root: &Path, folder: &str, id: &str) {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("create app dir");
        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), manifest_json(id)).expect("manifest");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
    }

    fn set_folder(data: &Path, folder: &Path) {
        super::super::addon_folder::write_addon_folder(data, Some(folder)).expect("set folder");
    }

    #[test]
    fn an_unset_folder_scans_nothing() {
        let data = tempfile::tempdir().expect("tempdir");
        let result = scan_addon_apps(data.path());
        assert_eq!(result.state, AddonFolderState::Unset);
        assert_eq!(result.folder, None);
        assert!(result.folders.is_empty());
        assert!(result.invalid.is_empty());
    }

    #[test]
    fn a_valid_app_is_discovered_by_its_manifest_id() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        // Folder name differs from the manifest id: the MANIFEST id is identity.
        write_app(&root, "some-folder", "qa3503-valid");
        set_folder(data.path(), &root);

        let result = scan_addon_apps(data.path());
        assert_eq!(result.state, AddonFolderState::Ok);
        assert_eq!(result.folders.len(), 1);
        assert_eq!(result.folders[0].id, "qa3503-valid");
        assert_eq!(result.folders[0].folder, "some-folder");
        assert_eq!(result.resolved.len(), 1);
        assert!(result.invalid.is_empty());
    }

    #[test]
    fn each_broken_folder_becomes_one_named_row_and_a_valid_sibling_survives() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");

        write_app(&root, "good", "qa3503-valid");

        // no_manifest
        std::fs::create_dir_all(root.join("broken-no-manifest")).expect("dir");

        // entry_missing: valid manifest, absent entry file
        let broken_entry = root.join("broken-entry");
        std::fs::create_dir_all(&broken_entry).expect("dir");
        std::fs::write(broken_entry.join(PACKAGE_MANIFEST_FILENAME), manifest_json("qa3503-broken"))
            .expect("manifest");
        std::fs::write(broken_entry.join("index.html"), b"<!doctype html>").expect("index");
        // main.js deliberately absent

        // reserved_path: valid manifest + a `__fredo` subfolder
        let reserved = root.join("reserved-path");
        std::fs::create_dir_all(reserved.join(RESERVED_PATH_SEGMENT)).expect("reserved dir");
        std::fs::write(reserved.join(PACKAGE_MANIFEST_FILENAME), manifest_json("qa3503-reserved"))
            .expect("manifest");
        std::fs::write(reserved.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(reserved.join("main.js"), b"export function mount() {}").expect("main");

        // reserved id: the SHIPPED parser refuses it.
        write_app(&root, "reserved-id", "terminal");

        set_folder(data.path(), &root);
        let result = scan_addon_apps(data.path());

        assert_eq!(result.folders.len(), 1, "one valid sibling survives");
        assert_eq!(result.folders[0].id, "qa3503-valid");

        let by_folder: BTreeMap<&str, InstalledAppRefusalCode> = result
            .invalid
            .iter()
            .map(|row| (row.folder.as_str(), row.code))
            .collect();
        assert_eq!(by_folder.get("broken-no-manifest"), Some(&InstalledAppRefusalCode::NoManifest));
        assert_eq!(by_folder.get("broken-entry"), Some(&InstalledAppRefusalCode::EntryMissing));
        assert_eq!(by_folder.get("reserved-path"), Some(&InstalledAppRefusalCode::ReservedPath));
        assert_eq!(by_folder.get("reserved-id"), Some(&InstalledAppRefusalCode::IdReserved));
        // Deterministic order: folder-name ascending.
        let order: Vec<&str> = result.invalid.iter().map(|row| row.folder.as_str()).collect();
        let mut sorted = order.clone();
        sorted.sort();
        assert_eq!(order, sorted, "invalid rows are folder-name ascending");
    }

    #[test]
    fn the_frozen_code_set_is_not_grown() {
        // The addon arm emits only codes from the frozen 22.
        assert_eq!(InstalledAppRefusalCode::ALL.len(), 22);
    }

    #[test]
    fn a_duplicate_id_is_resolved_code_unit_first() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "conflict-z", "qa3503-conflict");
        write_app(&root, "conflict-a", "qa3503-conflict");
        set_folder(data.path(), &root);

        let result = scan_addon_apps(data.path());
        // Two VALID folders...
        assert_eq!(result.folders.len(), 2);
        // ...resolve to ONE entry.
        assert_eq!(result.resolved.len(), 1);
        assert_eq!(result.resolved[0].folder, "conflict-a");
        assert_eq!(result.conflicts.len(), 1);
        let conflict = &result.conflicts[0];
        assert_eq!(conflict.id, "qa3503-conflict");
        assert_eq!(conflict.folders, vec!["conflict-a", "conflict-z"]);
        assert_eq!(conflict.picked, "conflict-a");
    }

    #[test]
    fn a_file_in_the_addon_root_is_not_an_app_folder() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "good", "qa3503-valid");
        std::fs::write(root.join("loose.txt"), b"x").expect("loose file");
        set_folder(data.path(), &root);

        let result = scan_addon_apps(data.path());
        assert_eq!(result.folders.len(), 1);
        assert!(
            result.invalid.is_empty(),
            "a plain file is not a subfolder and is not a failure row"
        );
    }

    #[test]
    fn the_registry_id_names_read_only_directories() {
        let data = tempfile::tempdir().expect("tempdir");
        let registry = store::install_root(data.path());
        std::fs::create_dir_all(registry.join("qa3503-installed")).expect("registry dir");
        std::fs::create_dir_all(registry.join("Not-An-Id")).expect("bad id dir");
        std::fs::write(registry.join("a-file"), b"x").expect("file");

        let ids = registry_id_names(data.path());
        assert!(ids.contains("qa3503-installed"));
        assert!(!ids.contains("Not-An-Id"), "a non-id directory name is not a registry id");
        assert_eq!(ids.len(), 1);
    }

    #[test]
    fn a_missing_folder_reports_missing_with_no_rows() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("gone");
        set_folder(data.path(), &root);
        let result = scan_addon_apps(data.path());
        assert_eq!(result.state, AddonFolderState::Missing);
        assert!(result.folders.is_empty());
        assert!(result.invalid.is_empty());
    }

    // ── The ONE resolution (ST-2) ────────────────────────────────────────────

    /// A registry directory resolves as `Installed`; the serve root's parent is
    /// its own `<install_root>/<id>`.
    #[test]
    fn a_registry_directory_resolves_as_installed() {
        let data = tempfile::tempdir().expect("tempdir");
        let registry_dir = store::app_dir(&store::install_root(data.path()), "qa3503-reg");
        std::fs::create_dir_all(&registry_dir).expect("registry dir");

        let resolved = resolve_published_app(data.path(), "qa3503-reg").expect("resolves");
        assert_eq!(resolved.source, PublishedAppSource::Installed);
        assert_eq!(resolved.id, "qa3503-reg");
        assert_eq!(resolved.app_dir, registry_dir);
        assert!(resolved.folder_manifest.is_none(), "a registry app has no folder manifest");
    }

    /// A folder app resolves as `AddonFolder`, carrying its validated declaration
    /// and the app's own folder as the app dir (the R-2.3 serve root).
    #[test]
    fn a_folder_app_resolves_as_addon_folder_with_its_manifest() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "probe-folder", "qa3503-probe");
        set_folder(data.path(), &root);

        let resolved = resolve_published_app(data.path(), "qa3503-probe").expect("resolves");
        assert_eq!(resolved.source, PublishedAppSource::AddonFolder);
        assert_eq!(resolved.id, "qa3503-probe");
        assert_eq!(resolved.display_name, "QA3503 qa3503-probe");
        assert_eq!(resolved.app_dir, root.join("probe-folder"));
        let manifest = resolved.folder_manifest.expect("a folder app carries its declaration");
        assert_eq!(manifest.id, "qa3503-probe");
    }

    /// R-3.5 / §API Contracts D — the registry WINS for a shared id, so the
    /// listing and the open can never disagree.
    #[test]
    fn the_registry_wins_for_a_shared_id() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "shadowed-by-installed", "qa3503-shared");
        set_folder(data.path(), &root);
        // The SAME id also has a registry directory.
        std::fs::create_dir_all(store::app_dir(&store::install_root(data.path()), "qa3503-shared"))
            .expect("registry dir");

        let resolved = resolve_published_app(data.path(), "qa3503-shared").expect("resolves");
        assert_eq!(
            resolved.source,
            PublishedAppSource::Installed,
            "the registry wins for a shared id (R-3.5)"
        );
    }

    /// R-3.2 (resolve-time half) — a built-in id never resolves, even when a
    /// folder alongside it declares a normal id.
    #[test]
    fn a_reserved_id_never_resolves() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_app(&root, "reserved-id", "terminal");
        write_app(&root, "valid", "qa3503-valid");
        set_folder(data.path(), &root);

        for built_in in manifest::RESERVED_APP_IDS {
            let error = resolve_published_app(data.path(), built_in).expect_err("refused");
            assert_eq!(error.code, InstalledAppRefusalCode::IdIsInstalledApp);
        }
        // Non-vacuity: a normal id in the same folder DOES resolve.
        assert_eq!(
            resolve_published_app(data.path(), "qa3503-valid").expect("resolves").source,
            PublishedAppSource::AddonFolder
        );
    }

    /// An id that names nothing in either root is `id_not_installed`.
    #[test]
    fn an_absent_id_is_id_not_installed() {
        let data = tempfile::tempdir().expect("tempdir");
        let error = resolve_published_app(data.path(), "qa3503-absent").expect_err("nothing");
        assert_eq!(error.code, InstalledAppRefusalCode::IdNotInstalled);
        assert!(error.detail.contains("qa3503-absent"));
    }

    /// `read_folder_manifest` validates through the SHIPPED parser (no second
    /// parser): a malformed declaration is refused with the parser's own code.
    #[test]
    fn read_folder_manifest_validates_through_the_shipped_parser() {
        let data = tempfile::tempdir().expect("tempdir");
        let dir = data.path().join("app");
        std::fs::create_dir_all(&dir).expect("dir");
        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), manifest_json("qa3503-valid"))
            .expect("manifest");
        assert_eq!(read_folder_manifest(&dir).expect("valid").id, "qa3503-valid");

        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), b"{ not json").expect("write");
        assert!(read_folder_manifest(&dir).is_err(), "a malformed declaration is refused");
    }
}

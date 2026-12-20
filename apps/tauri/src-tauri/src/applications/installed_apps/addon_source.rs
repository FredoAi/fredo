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
//! # The declaration pin (Spec #3504, R-2.5 — the folder half)
//!
//! A folder-sourced app has no install record, so its declaration
//! (`fredo-app.json`) is pinned at `high-risk.local-backend` consent grant
//! (`super::local_backend::record_folder_declaration_pin`, driven from
//! [`super::commands_consent`]). While a pin is recorded, **every** read of that
//! application's declaration verifies the bytes against it on the ONE buffer the
//! reader already holds, BEFORE the declaration is parsed or used —
//! [`verify_declaration_pin_if_recorded`], called from BOTH declaration readers
//! of this module: [`read_folder_manifest`] (the open path's declaration read)
//! and [`validate_addon_folder`] (the read [`resolve_published_app`] — and so the
//! open, serve, authority and consent paths — all travel). A digest mismatch is
//! `integrity_mismatch`: the folder is refused, the application does not
//! resolve, and the authority path fails closed to zero reach. A folder app with
//! NO recorded pin is not pinned and nothing is verified here — the local-backend
//! start gate refuses it `manifest_not_pinned` instead.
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
use super::local_backend;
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
    /// The folders whose declaration failed its RECORDED declaration pin (Spec
    /// #3504, R-2.5), keyed by the ID the declaration names — the association
    /// an [`InvalidAddonFolder`] row cannot carry (a row is keyed by the FOLDER,
    /// the declaration-pin store by the application id).
    ///
    /// Not a wire shape: the settings surface's `invalidFolders` rows are
    /// unchanged. This map exists so [`resolve_published_app`] can report the
    /// refusal as `integrity_mismatch` for the id the caller asked for instead
    /// of reading the application as absent.
    pub pin_refusals: BTreeMap<String, String>,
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
    if let Some(app) = scan.resolved.iter().find(|app| app.id == id) {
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
            folder_manifest: Some(app.manifest.clone()),
        });
    }

    // R-2.5 (folder half): a folder-sourced app whose declaration CHANGED since
    // its pin was recorded is refused `integrity_mismatch` — never read as an
    // absent application. The scan kept the folder out of `resolved` (discovery
    // stays resilient) and remembered the refusal under the id the pin store is
    // keyed by, so the refusal reaches the caller with its own code (zero reach:
    // no open, no serve, no authority grants).
    if let Some(detail) = scan.pin_refusals.get(id) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IntegrityMismatch,
            detail.clone(),
        ));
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
///
/// # The recorded declaration pin is verified BEFORE the parse (Spec #3504, R-2.5)
///
/// The bytes are read **once**, and a recorded declaration pin for `app_id` is
/// verified on that ONE buffer ([`verify_declaration_pin_if_recorded`]) before
/// [`manifest::parse_manifest`] runs — so a declaration that changed since its
/// pin was recorded is refused [`InstalledAppRefusalCode::IntegrityMismatch`]
/// (zero reach), even when the change would also break a manifest rule. With no
/// pin recorded the call is a no-op and the declaration reads exactly as before.
///
/// `data_dir` is the app-data dir the declaration-pin store lives in
/// (`<app_data_dir>/installed-apps-declaration-pins.json`); `app_id` is the
/// application the caller resolved this folder for — the pin store's key. This
/// module stays registry-agnostic: the pin store is a sibling of the registry,
/// never a `record.json` read.
pub fn read_folder_manifest(
    dir: &Path,
    data_dir: &Path,
    app_id: &str,
) -> InstalledAppResult<AppManifest> {
    let path = dir.join(PACKAGE_MANIFEST_FILENAME);
    let bytes = std::fs::read(&path)
        .map_err(|error| InstalledAppError::io(&format!("reading {}", path.display()), &error))?;
    verify_declaration_pin_if_recorded(data_dir, app_id, &bytes)?;
    manifest::parse_manifest(&bytes)
}

/// Verify a folder-sourced app's declaration bytes against its RECORDED
/// declaration pin, when one is recorded (Spec #3504, R-2.5 — the folder half).
///
/// A folder-sourced app has no install record, so its declaration
/// (`fredo-app.json`) is pinned at `high-risk.local-backend` consent grant
/// (`super::local_backend::record_folder_declaration_pin`). While a pin is
/// recorded, every read of that application's declaration verifies the bytes
/// against it on the ONE buffer the reader already holds, BEFORE the declaration
/// is parsed or used.
///
/// * **no pin recorded** ⇒ `Ok(())`: the application is not pinned, so there is
///   nothing to verify here. The local-backend start gate refuses a
///   consent-holding folder app with no pin `manifest_not_pinned` — this read is
///   not the gate that owns that refusal.
/// * **pin recorded, bytes equal** ⇒ `Ok(())`.
/// * **pin recorded, bytes differ** ⇒
///   [`InstalledAppRefusalCode::IntegrityMismatch`]: the caller refuses the
///   folder, the application does not resolve, and the authority path fails
///   closed to zero reach.
pub fn verify_declaration_pin_if_recorded(
    data_dir: &Path,
    app_id: &str,
    declaration_bytes: &[u8],
) -> InstalledAppResult<()> {
    if local_backend::folder_declaration_pin(data_dir, app_id).is_none() {
        return Ok(());
    }
    local_backend::verify_folder_declaration_pin(data_dir, app_id, declaration_bytes)
}

/// The `id` a declaration names, read from the ONE buffer the caller holds —
/// the only field the declaration-pin lookup needs, because the pin store is
/// keyed by the application id.
///
/// This is deliberately **not** the manifest validation: a buffer that is not a
/// JSON object carrying a string `id` yields `None` (no pin can be selected for
/// it), and the SHIPPED parser then refuses it with its own code.
fn declared_id_of(bytes: &[u8]) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    value.get("id")?.as_str().map(str::to_string)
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
        pin_refusals: BTreeMap::new(),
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

        let validation = validate_addon_folder(data_dir, &entry.path(), &name);
        match validation.outcome {
            Ok(app) => valid.push(app),
            Err(error) => {
                // A folder refused because its declaration changed since its
                // recorded pin (R-2.5) is remembered by the ID it declared —
                // the pin store's key — so `resolve_published_app` reports
                // `integrity_mismatch` for that id. The folder still becomes
                // its resilient `invalid` row below.
                if error.code == InstalledAppRefusalCode::IntegrityMismatch {
                    if let Some(id) = validation.declared_id {
                        result.pin_refusals.insert(id, error.detail.clone());
                    }
                }
                result.invalid.push(InvalidAddonFolder {
                    folder: name,
                    code: error.code,
                    detail: error.detail,
                });
            }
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

/// One folder's validation: the id its declaration names — read from the SAME
/// buffer the pin check ran on — and the validation outcome.
///
/// `declared_id` exists because a resilient [`InvalidAddonFolder`] row is keyed
/// by the FOLDER, while the declaration-pin store (Spec #3504, R-2.5) is keyed
/// by the application ID: a pin refusal has to be remembered under the id so
/// [`resolve_published_app`] reports it as `integrity_mismatch` for the id the
/// caller asked for.
struct FolderValidation {
    declared_id: Option<String>,
    outcome: InstalledAppResult<ScannedAddonApp>,
}

/// Validate one direct subfolder as a Fredo app package.
///
/// The refusal ORDER is binding: `no_manifest` → the recorded declaration pin
/// (Spec #3504, R-2.5; a no-op when no pin is recorded) → the SHIPPED manifest
/// rules → `reserved_path` → `entry_missing`. A `__fredo/` subfolder is a
/// host-reserved SAFETY refusal and is checked before the entry-file existence,
/// so a folder claiming the host's namespace reports `reserved_path` regardless
/// of its entries. The declared `capabilities.localBackend.entry` is required
/// beside `entry.document` / `entry.module` (R-2.3), else `entry_missing` at
/// `capabilities.localBackend.entry`.
fn validate_addon_folder(
    data_dir: &Path,
    dir: &Path,
    folder_name: &str,
) -> FolderValidation {
    // 1. `fredo-app.json` must be present at the folder's top level. ONE read:
    //    the declaration pin and the manifest rules both run on THIS buffer,
    //    never a re-read.
    let manifest_path = dir.join(PACKAGE_MANIFEST_FILENAME);
    let bytes = match std::fs::read(&manifest_path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return FolderValidation {
                declared_id: None,
                outcome: Err(InstalledAppError::new(
                    InstalledAppRefusalCode::NoManifest,
                    format!(
                        "\"{folder_name}\" has no {PACKAGE_MANIFEST_FILENAME} in it, so Fredo \
                         cannot tell what app it is"
                    ),
                )),
            };
        }
        Err(error) => {
            return FolderValidation {
                declared_id: None,
                outcome: Err(InstalledAppError::io(
                    &format!("reading {}", manifest_path.display()),
                    &error,
                )),
            }
        }
    };

    // The id the declaration names, read from the same buffer: the pin store is
    // keyed by the application id, and a recorded pin is verified BEFORE the
    // declaration is parsed or used.
    let declared_id = declared_id_of(&bytes);
    let outcome = validate_addon_folder_buffer(
        data_dir,
        dir,
        folder_name,
        declared_id.as_deref(),
        &bytes,
    );
    FolderValidation {
        declared_id,
        outcome,
    }
}

/// The rest of [`validate_addon_folder`], over the ONE buffer it read.
fn validate_addon_folder_buffer(
    data_dir: &Path,
    dir: &Path,
    folder_name: &str,
    declared_id: Option<&str>,
    bytes: &[u8],
) -> InstalledAppResult<ScannedAddonApp> {
    // 2. The recorded declaration pin (Spec #3504, R-2.5) — verified on the ONE
    //    buffer before the declaration is parsed or used. A no-op when no pin is
    //    recorded for the id the declaration names.
    if let Some(id) = declared_id {
        verify_declaration_pin_if_recorded(data_dir, id, bytes)?;
    }

    // 3. The SHIPPED manifest rules — the ONLY parser (no second parser).
    let manifest = manifest::parse_manifest(bytes)?;

    // 4. The host-reserved `__fredo/` subfolder.
    if has_reserved_child(dir) {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::ReservedPath,
            format!(
                "\"{folder_name}\" contains a {RESERVED_PATH_SEGMENT} folder, which is reserved \
                 for Fredo"
            ),
        ));
    }

    // 5. Every entry file the manifest names exists as a regular file —
    //    including the declared local-backend entry (Spec #3504, R-2.3).
    require_entry_file(dir, &manifest.entry.document, "entry.document", folder_name)?;
    require_entry_file(dir, &manifest.entry.module, "entry.module", folder_name)?;
    if let Some(declaration) = manifest
        .capabilities
        .as_ref()
        .and_then(|capabilities| capabilities.local_backend.as_ref())
    {
        require_entry_file(
            dir,
            &declaration.entry,
            "capabilities.localBackend.entry",
            folder_name,
        )?;
    }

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
        assert_eq!(
            read_folder_manifest(&dir, data.path(), "qa3503-valid")
                .expect("valid")
                .id,
            "qa3503-valid"
        );

        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), b"{ not json").expect("write");
        assert!(
            read_folder_manifest(&dir, data.path(), "qa3503-valid").is_err(),
            "a malformed declaration is refused"
        );
    }

    /// R-2.5 (folder half) — `read_folder_manifest` verifies the recorded
    /// declaration pin on its ONE buffer BEFORE the parser runs: a declaration
    /// that changed under a recorded pin is refused `integrity_mismatch` (even
    /// when the change would also break a manifest rule), and with NO pin
    /// recorded the same bytes read exactly as before.
    #[test]
    fn read_folder_manifest_verifies_the_recorded_pin_before_parsing() {
        let data = tempfile::tempdir().expect("tempdir");
        let id = "qa3504-read-pin";
        let dir = data.path().join("app");
        std::fs::create_dir_all(&dir).expect("dir");
        let declaration = local_backend_manifest_json(id, "backend/server.exe", "QA3504 read pin");
        let declaration_path = dir.join(PACKAGE_MANIFEST_FILENAME);
        std::fs::write(&declaration_path, &declaration).expect("write declaration");

        // CONTROL: no pin recorded — the declaration reads as before.
        assert_eq!(
            read_folder_manifest(&dir, data.path(), id)
                .expect("an unpinned declaration reads")
                .id,
            id
        );

        // A pin recorded over the CURRENT bytes: the same declaration reads.
        local_backend::record_folder_declaration_pin(
            data.path(),
            id,
            &store::sha256_hex(declaration.as_bytes()),
        )
        .expect("record pin");
        assert_eq!(
            read_folder_manifest(&dir, data.path(), id)
                .expect("pinned unchanged reads")
                .id,
            id
        );

        // The declaration CHANGES under its pin → `integrity_mismatch`.
        let mutated = declaration.replace("QA3504 read pin", "QA3504 changed");
        assert_ne!(mutated, declaration);
        std::fs::write(&declaration_path, &mutated).expect("write mutated declaration");
        let error = read_folder_manifest(&dir, data.path(), id).expect_err("changed bytes refuse");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityMismatch);

        // Verify-BEFORE-parse: a change that ALSO breaks a manifest rule
        // (`manifestVersion: 99`) still reports the PIN refusal, never the
        // parser's code.
        let rule_breaking = declaration.replace("\"manifestVersion\": 4", "\"manifestVersion\": 99");
        std::fs::write(&declaration_path, &rule_breaking).expect("write rule-breaking declaration");
        let error = read_folder_manifest(&dir, data.path(), id).expect_err("refused");
        assert_eq!(
            error.code,
            InstalledAppRefusalCode::IntegrityMismatch,
            "the pin is verified before the manifest rules run"
        );

        // CONTROL: dropping the pin (what a consent revoke does) leaves the
        // SAME rule-breaking bytes to the SHIPPED parser — the pin refusal is
        // gone and the parser's own code is what reports.
        local_backend::drop_folder_declaration_pin(data.path(), id).expect("drop pin");
        let error = read_folder_manifest(&dir, data.path(), id).expect_err("parser refuses");
        assert_eq!(
            error.code,
            InstalledAppRefusalCode::UnsupportedManifestVersion,
            "without a recorded pin the parser owns the refusal"
        );

        // ... and the changed-but-valid declaration reads again unpinned.
        std::fs::write(&declaration_path, &mutated).expect("write mutated declaration");
        assert_eq!(
            read_folder_manifest(&dir, data.path(), id)
                .expect("unpinned changed reads")
                .id,
            id
        );
    }

    // ── Spec #3504 — the folder declaration pin and the backend entry ────────

    /// A v4 manifest declaring `capabilities.localBackend.entry` (Spec #3504,
    /// R-2.2) — the shape the shipped parser accepts.
    fn local_backend_manifest_json(id: &str, entry: &str, display_name: &str) -> String {
        format!(
            r#"{{
  "manifestVersion": 4,
  "id": "{id}",
  "displayName": "{display_name}",
  "version": "1.0.0",
  "engines": {{ "fredo": ">=0.0.0" }},
  "entry": {{ "document": "index.html", "module": "main.js" }},
  "capabilities": {{ "version": 1, "localBackend": {{ "entry": "{entry}" }} }}
}}"#
        )
    }

    /// Write a DECLARING app folder (its `fredo-app.json` plus the two entry
    /// files). The declared backend entry file is written only when
    /// `with_backend_entry` is true, so the missing-entry case is expressible.
    fn write_declaring_app(
        root: &Path,
        folder: &str,
        id: &str,
        entry: &str,
        with_backend_entry: bool,
    ) -> PathBuf {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("create app dir");
        std::fs::write(
            dir.join(PACKAGE_MANIFEST_FILENAME),
            local_backend_manifest_json(id, entry, &format!("QA3504 {id}")),
        )
        .expect("manifest");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
        if with_backend_entry {
            let entry_path = dir.join(entry);
            if let Some(parent) = entry_path.parent() {
                std::fs::create_dir_all(parent).expect("entry parent");
            }
            std::fs::write(&entry_path, b"MZ").expect("backend entry");
        }
        dir
    }

    /// F-14(c) / R-2.3 — discovery requires the declared
    /// `capabilities.localBackend.entry` to exist as a regular file beside
    /// `entry.document` / `entry.module`, and reports `entry_missing` at the
    /// declaration's field. Non-vacuity: the same folder with the entry file
    /// present validates.
    #[test]
    fn a_declaring_folder_without_its_local_backend_entry_is_entry_missing_at_the_field() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        let dir = write_declaring_app(&root, "no-entry", "qa3504-noentry", "backend/server.exe", false);
        set_folder(data.path(), &root);

        let scan = scan_addon_apps(data.path());
        assert!(scan.resolved.is_empty(), "the folder does not resolve without its entry");
        let row = scan
            .invalid
            .iter()
            .find(|row| row.folder == "no-entry")
            .expect("one invalid row for the folder");
        assert_eq!(row.code, InstalledAppRefusalCode::EntryMissing);
        assert!(
            row.detail.contains("backend/server.exe"),
            "the detail names the missing entry: {}",
            row.detail
        );

        // The refusal carries the declaration's FIELD (the row is code+detail
        // only) — `capabilities.localBackend.entry`.
        let validation = validate_addon_folder(data.path(), &dir, "no-entry");
        let error = validation.outcome.expect_err("missing entry refuses");
        assert_eq!(error.code, InstalledAppRefusalCode::EntryMissing);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.localBackend.entry"),
            "the refusal names the declaration field"
        );

        // Non-vacuity: the SAME folder with the declared entry file validates
        // and resolves, carrying its local-backend declaration.
        std::fs::create_dir_all(dir.join("backend")).expect("backend dir");
        std::fs::write(dir.join("backend/server.exe"), b"MZ").expect("entry file");
        let scan = scan_addon_apps(data.path());
        assert_eq!(scan.resolved.len(), 1);
        assert_eq!(scan.resolved[0].id, "qa3504-noentry");
        assert!(
            scan.resolved[0]
                .manifest
                .capabilities
                .as_ref()
                .and_then(|capabilities| capabilities.local_backend.as_ref())
                .is_some(),
            "the resolved folder carries its declared local backend"
        );
        assert!(scan.invalid.is_empty());
    }

    /// R-2.5 (folder half) — `verify_declaration_pin_if_recorded` verifies the
    /// bytes against the recorded pin WHEN ONE IS RECORDED, and is a no-op for
    /// an unpinned application.
    #[test]
    fn verify_declaration_pin_if_recorded_verifies_only_a_recorded_pin() {
        let data = tempfile::tempdir().expect("tempdir");
        let id = "qa3504-pinned";
        let bytes = local_backend_manifest_json(id, "backend/server.exe", "QA3504 pinned")
            .into_bytes();

        // No pin recorded: nothing to verify — the bytes pass unchanged.
        verify_declaration_pin_if_recorded(data.path(), id, &bytes)
            .expect("an unpinned declaration is not verified");

        // A pin recorded: the same bytes pass...
        local_backend::record_folder_declaration_pin(
            data.path(),
            id,
            &store::sha256_hex(&bytes),
        )
        .expect("record pin");
        verify_declaration_pin_if_recorded(data.path(), id, &bytes).expect("pinned bytes pass");

        // ...and a changed byte is `integrity_mismatch`.
        let mut changed = bytes.clone();
        changed.extend_from_slice(b"\n");
        let error = verify_declaration_pin_if_recorded(data.path(), id, &changed)
            .expect_err("changed bytes refuse");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityMismatch);

        // Per-id: a DIFFERENT application has no pin, so it is not verified.
        verify_declaration_pin_if_recorded(data.path(), "qa3504-other", &changed)
            .expect("another id carries no pin");
    }

    /// F-20 / R-2.5 — a pinned folder declaration that CHANGED is refused
    /// `integrity_mismatch` on every read: the folder is not resolved, the
    /// resolution reports the code for the id, and the authority path reads
    /// zero reach. Controls: the untouched declaration resolves; dropping the
    /// pin (revoke) resolves the changed bytes again (no pin, nothing to
    /// verify).
    #[test]
    fn a_pinned_folder_declaration_that_changed_is_refused_integrity_mismatch() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        let id = "qa3504-addon-backend";
        let dir = write_declaring_app(&root, "declaring", id, "backend/server.exe", true);
        set_folder(data.path(), &root);

        // CONTROL: with no pin recorded, the declaring folder resolves.
        let resolved = resolve_published_app(data.path(), id).expect("unpinned resolves");
        assert_eq!(resolved.source, PublishedAppSource::AddonFolder);

        // The pin recorded at grant (the SHA-256 of the live declaration bytes).
        let declaration_path = dir.join(PACKAGE_MANIFEST_FILENAME);
        let original = std::fs::read(&declaration_path).expect("read declaration");
        local_backend::record_folder_declaration_pin(
            data.path(),
            id,
            &store::sha256_hex(&original),
        )
        .expect("record pin");

        // The untouched declaration still resolves under its pin.
        assert_eq!(
            resolve_published_app(data.path(), id).expect("pinned unchanged resolves").id,
            id
        );

        // Mutate one byte of the declaration (still valid JSON, same id).
        let mutated = local_backend_manifest_json(id, "backend/server.exe", "QA3504 changed")
            .into_bytes();
        assert_ne!(mutated, original);
        std::fs::write(&declaration_path, &mutated).expect("write mutated declaration");

        // The scan keeps the folder out of `resolved`, records the pin refusal
        // by the id it declared, and still emits its resilient invalid row.
        let scan = scan_addon_apps(data.path());
        assert!(scan.resolved.is_empty(), "a changed declaration never resolves");
        assert!(scan.pin_refusals.contains_key(id), "the pin refusal is keyed by the id");
        let row = scan
            .invalid
            .iter()
            .find(|row| row.folder == "declaring")
            .expect("the resilient invalid row");
        assert_eq!(row.code, InstalledAppRefusalCode::IntegrityMismatch);

        // The resolution reports `integrity_mismatch` for the id the caller
        // asked for (zero reach: no open, no serve, no authority grants).
        let error = resolve_published_app(data.path(), id).expect_err("refused");
        assert_eq!(error.code, InstalledAppRefusalCode::IntegrityMismatch);

        // CONTROL: dropping the pin (what a consent revoke does) leaves the
        // changed declaration unpinned, so it resolves again.
        local_backend::drop_folder_declaration_pin(data.path(), id).expect("drop pin");
        assert_eq!(
            resolve_published_app(data.path(), id).expect("unpinned resolves again").id,
            id
        );
    }

    /// The F-20 control: a declaring folder app with NO pin is never refused
    /// `integrity_mismatch` — its declaration reads as an ordinary declaring app.
    #[test]
    fn an_unpinned_declaring_folder_is_never_integrity_mismatch() {
        let data = tempfile::tempdir().expect("tempdir");
        let root = data.path().join("apps");
        std::fs::create_dir_all(&root).expect("root");
        write_declaring_app(&root, "declaring", "qa3504-addon-control", "backend/server.exe", true);
        set_folder(data.path(), &root);

        let scan = scan_addon_apps(data.path());
        assert!(scan.pin_refusals.is_empty());
        assert_eq!(scan.resolved.len(), 1);
        assert_eq!(scan.resolved[0].id, "qa3504-addon-control");
        assert!(scan.invalid.is_empty());
    }
}

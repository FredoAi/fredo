//! The host-owned addon-folder document (Spec #3503, ST-1).
//!
//! The addon folder is the directory a user points Fredo at so that each
//! **direct subfolder** holding a `fredo-app.json` becomes a third-party app —
//! with no archive and no copy step. This module owns only the PERSISTED
//! DOCUMENT that records which folder that is, plus the non-destructive probe of
//! that folder's CONDITION. Discovery of the apps inside it lives in
//! [`super::addon_source`].
//!
//! # Where the document lives
//!
//! `<app_data_dir>/installed-apps-addon-folder.json` — a SIBLING of
//! `<app_data_dir>/installed-apps/`, of the consent store
//! (`installed-apps-consent.json`), the lifecycle state
//! (`installed-apps-state.json`) and the acknowledgement store
//! (`installed-apps-acknowledgements.json`). Never inside the registry (a
//! registry directory name would become an "application") and never inside an
//! integrity-pinned `<id>/` tree (a folder write must not touch a package's
//! pinned bytes).
//!
//! # Fail-closed reads
//!
//! [`read_addon_folder`] never errors: a missing file, unparseable bytes, a
//! `version` this build does not implement, an unknown key, or a blank
//! `addonFolder` string all read as **no addon folder configured**. "Cannot read
//! it" therefore degrades to "unset", the safest state, and a document declaring
//! a version this build does not implement is plainly NO folder — never a crash.
//!
//! # Atomic writes
//!
//! [`write_addon_folder`] writes the whole document through a same-directory
//! temporary file and a rename (the [`super::acknowledgement`] pattern), so a
//! half-written document can never be read. The document is versioned; the
//! `addonFolder` key is **ABSENT** when no folder is configured (never `null`).
//!
//! # The condition probe is cheap and non-destructive
//!
//! [`probe_folder_state`] derives [`AddonFolderState`] from one metadata read
//! and, when that path is a directory, one directory read. Nothing is created,
//! nothing is written, and a path that is a regular FILE reads
//! [`AddonFolderState::Unreadable`] — it cannot be a folder.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, ADDON_FOLDER_STORE_FILENAME,
    ADDON_FOLDER_STORE_VERSION,
};

/// The addon folder's condition — a CLOSED, ORDERED set (mirrored in the
/// frontend as `AddonFolderState`).
///
/// | Value | Meaning |
/// |---|---|
/// | `unset` | No addon folder is configured (the document is absent, unreadable, a future version, or carries no folder). |
/// | `ok` | A readable directory holding at least one direct subdirectory. |
/// | `missing` | Nothing exists at the configured path. |
/// | `unreadable` | The path exists but cannot be read as a directory (a read failure, or a regular FILE). |
/// | `empty` | A readable directory with no direct subdirectory at all. |
///
/// Serialized `snake_case` to match the frontend mirror.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AddonFolderState {
    /// No addon folder is configured.
    Unset,
    /// A readable directory with at least one direct subdirectory.
    Ok,
    /// Nothing exists at the configured path.
    Missing,
    /// The path exists but is not a readable directory.
    Unreadable,
    /// A readable directory with no direct subdirectory.
    Empty,
}

impl AddonFolderState {
    /// Every state, in the plan's documented order. The frontend mirror and this
    /// enum must stay in lockstep.
    pub const ALL: [Self; 5] = [
        Self::Unset,
        Self::Ok,
        Self::Missing,
        Self::Unreadable,
        Self::Empty,
    ];

    /// The wire string. Kept beside the enum so a test can assert it equals the
    /// serde derivation (the frontend keys on the serde form).
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Unset => "unset",
            Self::Ok => "ok",
            Self::Missing => "missing",
            Self::Unreadable => "unreadable",
            Self::Empty => "empty",
        }
    }
}

/// The addon-folder document as stored on disk.
///
/// `deny_unknown_fields`: an unknown key is a parse failure, so the whole
/// document reads as *no folder* (fail closed) rather than being partially
/// trusted. `addon_folder` is an **absent key** when no folder is configured.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddonFolderDocument {
    /// [`ADDON_FOLDER_STORE_VERSION`].
    pub version: u32,
    /// The absolute path of the configured addon folder, or `None` (an ABSENT
    /// key) when none is configured.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub addon_folder: Option<String>,
}

/// `<app_data_dir>/installed-apps-addon-folder.json` — the host-owned document.
///
/// Deliberately a SIBLING of `<app_data_dir>/installed-apps/`, never inside it
/// and never inside an integrity-pinned `<id>/` tree.
pub fn addon_folder_store_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(ADDON_FOLDER_STORE_FILENAME)
}

/// Read the configured addon folder. Missing/corrupt/unknown-version/unknown-key
/// /blank ⇒ `None` (fail closed — see the module docs). Never errors.
pub fn read_addon_folder(app_data_dir: &Path) -> Option<PathBuf> {
    let path = addon_folder_store_path(app_data_dir);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            if error.kind() != std::io::ErrorKind::NotFound {
                tracing::warn!(
                    target: "fredo::installed_apps::addon_folder",
                    "the addon-folder record at {} could not be read, so no addon folder is \
                     configured: {error}",
                    path.display()
                );
            }
            return None;
        }
    };

    let document: AddonFolderDocument = match serde_json::from_slice(&bytes) {
        Ok(document) => document,
        Err(error) => {
            tracing::warn!(
                target: "fredo::installed_apps::addon_folder",
                "the addon-folder record at {} is not readable, so no addon folder is \
                 configured: {error}",
                path.display()
            );
            return None;
        }
    };

    if document.version != ADDON_FOLDER_STORE_VERSION {
        tracing::warn!(
            target: "fredo::installed_apps::addon_folder",
            "the addon-folder record at {} declares version {}, which this Fredo does not \
             implement (it writes version {ADDON_FOLDER_STORE_VERSION}); no addon folder is \
             configured",
            path.display(),
            document.version
        );
        return None;
    }

    // A blank `addonFolder` string is the unset form (R-1.2's edge case).
    let raw = document.addon_folder?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(PathBuf::from(trimmed))
}

/// Write the addon-folder document atomically (a temp file in the same
/// directory, then a rename). `None` clears the folder, keeping the document
/// with its `version` and NO `addonFolder` key.
pub fn write_addon_folder(app_data_dir: &Path, folder: Option<&Path>) -> InstalledAppResult<()> {
    let document = AddonFolderDocument {
        version: ADDON_FOLDER_STORE_VERSION,
        addon_folder: folder.map(|path| path.to_string_lossy().into_owned()),
    };

    std::fs::create_dir_all(app_data_dir)
        .map_err(|error| InstalledAppError::io(&format!("creating {}", app_data_dir.display()), &error))?;

    let path = addon_folder_store_path(app_data_dir);
    let tmp = app_data_dir.join(format!(
        "{ADDON_FOLDER_STORE_FILENAME}.{}.tmp",
        std::process::id()
    ));

    let bytes = serde_json::to_vec_pretty(&document).map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("serializing the addon-folder record: {error}"),
        )
    })?;

    std::fs::write(&tmp, &bytes)
        .map_err(|error| InstalledAppError::io(&format!("writing {}", tmp.display()), &error))?;

    if let Err(error) = std::fs::rename(&tmp, &path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(InstalledAppError::io(
            &format!("publishing {}", path.display()),
            &error,
        ));
    }

    Ok(())
}

/// Derive a configured folder's condition — cheap and non-destructive.
///
/// A missing path ⇒ [`AddonFolderState::Missing`]; a path that exists but is not
/// a readable directory (including a regular FILE) ⇒
/// [`AddonFolderState::Unreadable`]; a readable directory with no direct
/// subdirectory ⇒ [`AddonFolderState::Empty`]; otherwise [`AddonFolderState::Ok`].
/// Nothing is created and nothing is written.
pub fn probe_folder_state(path: &Path) -> AddonFolderState {
    match std::fs::metadata(path) {
        Ok(metadata) if metadata.is_dir() => match std::fs::read_dir(path) {
            Ok(entries) => {
                let has_subdirectory = entries
                    .flatten()
                    .any(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false));
                if has_subdirectory {
                    AddonFolderState::Ok
                } else {
                    AddonFolderState::Empty
                }
            }
            Err(_) => AddonFolderState::Unreadable,
        },
        // A regular FILE is not a folder: it can never be read AS one.
        Ok(_) => AddonFolderState::Unreadable,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => AddonFolderState::Missing,
        Err(_) => AddonFolderState::Unreadable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::applications::installed_apps::store;

    fn data_dir() -> tempfile::TempDir {
        tempfile::tempdir().expect("tempdir")
    }

    #[test]
    fn the_state_set_is_the_plans_ordered_exact_set() {
        let wire: Vec<&str> = AddonFolderState::ALL.iter().map(|state| state.as_str()).collect();
        assert_eq!(wire, vec!["unset", "ok", "missing", "unreadable", "empty"]);
        for state in AddonFolderState::ALL {
            let encoded = serde_json::to_string(&state).expect("serialize state");
            assert_eq!(encoded, format!("\"{}\"", state.as_str()), "{state:?}");
        }
    }

    #[test]
    fn the_store_file_lives_outside_the_integrity_pinned_install_root() {
        let data = data_dir();
        let path = addon_folder_store_path(data.path());
        let registry = store::install_root(data.path());
        assert_eq!(path, data.path().join(ADDON_FOLDER_STORE_FILENAME));
        assert_eq!(
            path.file_name().and_then(|name| name.to_str()),
            Some(ADDON_FOLDER_STORE_FILENAME)
        );
        assert!(
            !path.starts_with(&registry),
            "the addon document is a SIBLING of the registry, never inside it"
        );
        assert!(
            !path.starts_with(store::app_dir(&registry, "qa3503-app-a")),
            "never inside an application's installed tree"
        );
    }

    #[test]
    fn a_missing_store_reads_as_no_folder_configured() {
        let data = data_dir();
        assert_eq!(read_addon_folder(data.path()), None);
        assert!(
            !addon_folder_store_path(data.path()).exists(),
            "reading never creates the file"
        );
    }

    #[test]
    fn a_corrupt_future_or_blank_store_reads_as_no_folder_configured() {
        let data = data_dir();
        let path = addon_folder_store_path(data.path());
        for raw in [
            "{ not json".to_string(),
            r#"{"version":2,"addonFolder":"C:\\apps"}"#.to_string(),
            r#"{"version":1,"addonFolder":"C:\\apps","extra":true}"#.to_string(),
            r#"{"version":1,"addonFolder":"   "}"#.to_string(),
            r#"{"version":1}"#.to_string(),
        ] {
            std::fs::write(&path, &raw).expect("write damaged store");
            assert_eq!(read_addon_folder(data.path()), None, "fail closed for {raw}");
        }
    }

    #[test]
    fn a_set_folder_round_trips_and_an_unset_document_omits_the_key() {
        let data = data_dir();
        let folder = data.path().join("my-apps");
        write_addon_folder(data.path(), Some(&folder)).expect("write set");

        let raw = std::fs::read_to_string(addon_folder_store_path(data.path())).expect("read");
        let value: serde_json::Value = serde_json::from_str(&raw).expect("json");
        assert_eq!(value["version"], 1);
        assert_eq!(value["addonFolder"], folder.to_string_lossy().as_ref());
        assert_eq!(read_addon_folder(data.path()), Some(folder.clone()));

        write_addon_folder(data.path(), None).expect("write unset");
        let raw = std::fs::read_to_string(addon_folder_store_path(data.path())).expect("read");
        let value: serde_json::Value = serde_json::from_str(&raw).expect("json");
        assert_eq!(value["version"], 1);
        assert_eq!(
            value.as_object().expect("object").len(),
            1,
            "the unset document carries version ALONE — the addonFolder key is ABSENT (G-413): {value}"
        );
        assert!(
            !value.as_object().expect("object").contains_key("addonFolder"),
            "an unset optional is an absent key, never null"
        );
        assert_eq!(read_addon_folder(data.path()), None);
        assert!(
            addon_folder_store_path(data.path()).exists(),
            "clearing keeps the document; it is never deleted"
        );
    }

    #[test]
    fn a_write_leaves_no_tmp_file_behind() {
        let data = data_dir();
        write_addon_folder(data.path(), Some(Path::new("C:/apps"))).expect("write");
        let leftovers: Vec<String> = std::fs::read_dir(data.path())
            .expect("read dir")
            .filter_map(std::result::Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "atomic write must not leave {leftovers:?}");
    }

    #[test]
    fn a_failed_write_leaves_the_prior_document_intact() {
        let data = data_dir();
        let folder = data.path().join("first-apps");
        write_addon_folder(data.path(), Some(&folder)).expect("write first");

        // Force the atomic write's tmp path to be unwritable: a directory with
        // the exact tmp name makes `std::fs::write` fail.
        let blocked_tmp = data.path().join(format!(
            "{ADDON_FOLDER_STORE_FILENAME}.{}.tmp",
            std::process::id()
        ));
        std::fs::create_dir(&blocked_tmp).expect("occupy the tmp path");
        let error = write_addon_folder(data.path(), Some(Path::new("C:/other")))
            .expect_err("the blocked write must be reported");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
        assert_eq!(
            read_addon_folder(data.path()),
            Some(folder),
            "the failed write leaves the on-disk document intact"
        );
        std::fs::remove_dir(&blocked_tmp).expect("cleanup");
    }

    // ── The condition probe ─────────────────────────────────────────────────

    #[test]
    fn the_probe_reads_each_world_plainly() {
        let data = data_dir();

        // missing — nothing at the path.
        assert_eq!(probe_folder_state(&data.path().join("absent")), AddonFolderState::Missing);

        // unreadable — a regular FILE at the path (it cannot be a folder).
        let file = data.path().join("a-file");
        std::fs::write(&file, b"not a folder").expect("write file");
        assert_eq!(probe_folder_state(&file), AddonFolderState::Unreadable);

        // empty — a readable directory with no subdirectory.
        let empty = data.path().join("empty");
        std::fs::create_dir(&empty).expect("create empty");
        std::fs::write(empty.join("loose-file.txt"), b"x").expect("write loose file");
        assert_eq!(probe_folder_state(&empty), AddonFolderState::Empty);

        // ok — a readable directory with at least one subdirectory.
        let ok = data.path().join("ok");
        std::fs::create_dir_all(ok.join("app-one")).expect("create app dir");
        assert_eq!(probe_folder_state(&ok), AddonFolderState::Ok);
    }
}

//! `store.rs` - design / package / file persistence for the tscircuit Editor
//! local backend (Spec #3568, ST-1; the saved-design library: Spec #3581,
//! ST-1a; local fabrication export writes: Spec #3584, ST-1).
//!
//! EVERY write this backend makes lands under `FREDO_LOCAL_BACKEND_DATA_DIR`
//! (the host sets it, and makes it the process's `current_dir`) and nowhere
//! else:
//!
//! - `designs/<designId>.json` - the editor's design workspace, in the shape
//!   the plan's Binding Names Block pins:
//!   `{"version":1,"id":"<designId>","name":"<name>","files":{"<path>":"<text>"},"updatedAt":"<rfc3339>"}`
//!   This is the file the QA probe `-Action DesignFile` reads.
//! - `designs/saved/<designId>.json` - the saved-design library (Spec #3581,
//!   ST-1a): one saved copy per slugged design name, in the SAME shape as the
//!   working design. `save_design_copy` writes it from the working design's
//!   files; `list_saved_designs` lists the saved copies ordered by
//!   `design_id` ascending; `load_design_copy` replaces the working design's
//!   files + name from it and rewrites `designs/<designId>.json`.
//! - `packages.json` - the local package / package-release / package-file
//!   registry (the `/api/packages/*`, `/api/package_releases/*` and
//!   `/api/package_files/*` families).
//! - `backend-access.log` - one `<method> <path> <status>` line per request,
//!   never the bearer token (the D5 probe receipt).
//! - `exports/<designId>/<exportId>/<path>` - fabrication files written by
//!   `POST /api/exports/write` (Spec #3584, ST-1). `designId` is derived
//!   server-side from the working design's name (`design_slug`, fallback
//!   `DESIGN_ID`); every requested path is containment-validated and ALL
//!   validation precedes any directory creation or file write.
//!
//! THE DESIGN WORKSPACE IS THE EDITOR'S FILE SERVER. The editor core's
//! run-frame store persists a design as a set of text files through
//! `/api/files/upsert`, `/api/files/get`, `/api/files/list` and polls
//! `/api/events/list` for `FILE_UPDATED` events. This backend keeps that file
//! set as ONE design (`DESIGN_ID`, `DESIGN_NAME`) and rewrites
//! `designs/<designId>.json` on every upsert, so a saved design survives a
//! close + reopen (the next backend instance loads its files back out of the
//! design file at start-up).
//!
//! A package release snapshots the current design files as its package files
//! (each with a `package_file_id`), so `package_files/list`, `package_files/get`,
//! `package_files/download` and `package_releases/get_preview_circuit_json`
//! answer from local state with no hosted service.

use std::collections::BTreeMap;
use std::fs;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::json::{self, Json};

/// The design id this backend persists the editor workspace under
/// (`designs/<designId>.json`).
pub const DESIGN_ID: &str = "default";

/// The design's display name.
pub const DESIGN_NAME: &str = "default";

/// The design file's `version` field.
const DESIGN_VERSION: u64 = 1;

const DESIGNS_DIR: &str = "designs";

/// The saved-design subdirectory under `designs/` (Spec #3581, ST-1a):
/// saved copies live at `designs/saved/<designId>.json`.
pub const SAVED_DESIGNS_SUBDIR: &str = "saved";

/// The maximum length of a saved-design id (a slug, `^[a-z0-9][a-z0-9-]*$`).
const MAX_DESIGN_ID_LEN: usize = 64;

/// The per-export subdirectory under the data dir (Spec #3584, ST-1):
/// exports live at `exports/<designId>/<exportId>/<path>`.
pub const EXPORTS_DIR: &str = "exports";

/// The maximum number of files one export request may write: a `files` array
/// longer than this is refused as `400 invalid_request`.
const MAX_EXPORT_FILES: usize = 64;

/// The maximum length of an export id (a slug, `^[a-z0-9][a-z0-9-]*$`, the
/// same bound as `MAX_DESIGN_ID_LEN`).
const MAX_EXPORT_ID_LEN: usize = 64;

const PACKAGES_FILENAME: &str = "packages.json";
const ACCESS_LOG_FILENAME: &str = "backend-access.log";

/// The maximum number of `FILE_UPDATED` events kept for `/api/events/list`.
const MAX_EVENT_LOG: usize = 500;

/// The maximum length of a design file path.
const MAX_FILE_PATH_LEN: usize = 512;

// ---------------------------------------------------------------------------
// Stored shapes
// ---------------------------------------------------------------------------

/// One design-workspace change event (`/api/events/list`): `FILE_UPDATED` or
/// `FILE_DELETED` for a file path, stamped with an RFC 3339 instant.
#[derive(Debug, Clone)]
pub struct FileEvent {
    pub event_type: String,
    pub file_path: String,
    pub created_at: String,
}

/// A local package (`/api/packages/*`).
#[derive(Debug, Clone)]
pub struct Package {
    pub package_id: String,
    pub name: String,
    pub unscoped_name: String,
    pub description: String,
    pub is_private: bool,
    pub is_unlisted: bool,
    pub org_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub latest_package_release_id: Option<String>,
    pub latest_version: Option<String>,
    pub last_built_release_id: Option<String>,
}

/// One file inside a package release.
#[derive(Debug, Clone)]
pub struct StoredFile {
    pub package_file_id: String,
    pub file_path: String,
    pub content_text: String,
}

/// A local package release (`/api/package_releases/*`).
#[derive(Debug, Clone)]
pub struct PackageRelease {
    pub package_release_id: String,
    pub package_id: String,
    pub package_name: String,
    pub version: String,
    pub is_latest: bool,
    pub commit_sha: Option<String>,
    pub ready_to_build: bool,
    pub created_at: String,
    pub files: Vec<StoredFile>,
}

/// The fields `POST /api/package_releases/create` accepts.
pub struct ReleaseDraft<'a> {
    pub package_id: Option<&'a str>,
    pub package_name_with_version: Option<&'a str>,
    pub version: Option<&'a str>,
    pub is_latest: bool,
    pub commit_sha: Option<&'a str>,
    pub ready_to_build: bool,
}

/// The fields `POST /api/package_releases/update` accepts.
pub struct ReleaseUpdate<'a> {
    pub package_release_id: Option<&'a str>,
    pub package_name_with_version: Option<&'a str>,
    pub package_id: Option<&'a str>,
    pub is_latest: Option<bool>,
    pub commit_sha: Option<&'a str>,
    pub ready_to_build: Option<bool>,
}

/// One saved design's summary (`POST /api/designs/save`,
/// `GET /api/designs/list`; Spec #3581, ST-1a).
#[derive(Debug, Clone)]
pub struct SavedDesign {
    pub design_id: String,
    pub name: String,
    pub updated_at: String,
    pub file_count: usize,
}

/// The working design after a saved copy replaced its files + name
/// (`POST /api/designs/load`; Spec #3581, ST-1a).
#[derive(Debug, Clone)]
pub struct DesignSnapshot {
    pub version: u64,
    pub id: String,
    pub name: String,
    pub updated_at: String,
    pub files: BTreeMap<String, String>,
}

/// One export write's result (`POST /api/exports/write`; Spec #3584, ST-1):
/// the server-derived `design_id`, the validated `export_id`, the stored
/// relative paths in request order, and their count.
#[derive(Debug, Clone)]
pub struct ExportWriteResult {
    pub design_id: String,
    pub export_id: String,
    pub files: Vec<String>,
    pub file_count: usize,
}

/// A store refusal mapped onto an HTTP answer by the caller.
#[derive(Debug, Clone)]
pub enum StoreError {
    /// 400 `invalid_request` (or the named conflict code).
    Invalid(String),
    /// 404 `not_found`.
    NotFound(String),
    /// 400 with the given `error_code` (e.g. `version_already_exists`).
    Conflict(&'static str, String),
    /// 500 `internal_error` (a real filesystem failure).
    Io(String),
}

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

pub struct Store {
    data_dir: PathBuf,
    design_id: String,
    design_name: String,
    design_updated_at: String,
    files: BTreeMap<String, String>,
    events: Vec<FileEvent>,
    packages: Vec<Package>,
    releases: Vec<PackageRelease>,
    next_package_seq: u64,
    next_release_seq: u64,
    next_file_seq: u64,
}

impl Store {
    /// Open (creating if needed) the per-app data directory and load the
    /// persisted design workspace and package registry.
    pub fn open(data_dir: &Path) -> Result<Store, String> {
        let designs_dir = data_dir.join(DESIGNS_DIR);
        fs::create_dir_all(&designs_dir)
            .map_err(|error| format!("could not create {}: {error}", designs_dir.display()))?;
        let mut store = Store {
            data_dir: data_dir.to_path_buf(),
            design_id: DESIGN_ID.to_string(),
            design_name: DESIGN_NAME.to_string(),
            design_updated_at: now_rfc3339(),
            files: BTreeMap::new(),
            events: Vec::new(),
            packages: Vec::new(),
            releases: Vec::new(),
            next_package_seq: 1,
            next_release_seq: 1,
            next_file_seq: 1,
        };
        store.load_design();
        store.load_packages();
        Ok(store)
    }

    // -- access log ---------------------------------------------------------

    /// Append one `<method> <path> <status>` line to `backend-access.log`.
    /// Best-effort: a log write failure never fails the response. The bearer
    /// token is never part of `method` or `target`.
    pub fn log_access(&self, method: &str, target: &str, status: u16) {
        let line = format!(
            "{} {} {}\n",
            sanitize_field(method),
            sanitize_field(target),
            status
        );
        if let Ok(mut file) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.data_dir.join(ACCESS_LOG_FILENAME))
        {
            let _ = file.write_all(line.as_bytes());
        }
    }

    // -- design workspace (the editor's file server) -------------------------

    /// Upsert one text file into the design workspace and rewrite the design
    /// file on disk.
    pub fn upsert_file(&mut self, file_path: &str, text_content: &str) -> Result<(), StoreError> {
        let path = validate_file_path(file_path)?;
        self.files.insert(path.clone(), text_content.to_string());
        let now = now_rfc3339();
        self.design_updated_at = now.clone();
        self.push_event("FILE_UPDATED", path, now);
        self.save_design().map_err(StoreError::Io)
    }

    /// Delete one file from the design workspace (the editor's delete flow) and
    /// rewrite the design file on disk.
    pub fn delete_file(&mut self, file_path: &str) -> Result<(), StoreError> {
        let path = validate_file_path(file_path)?;
        self.files.remove(&path);
        let now = now_rfc3339();
        self.design_updated_at = now.clone();
        self.push_event("FILE_DELETED", path, now);
        self.save_design().map_err(StoreError::Io)
    }

    /// Read one file out of the design workspace.
    pub fn file(&self, file_path: &str) -> Option<&String> {
        self.files.get(file_path)
    }

    /// The design workspace's file paths, in ascending path order.
    pub fn file_paths(&self) -> Vec<&str> {
        self.files.keys().map(String::as_str).collect()
    }

    fn push_event(&mut self, event_type: &str, file_path: String, created_at: String) {
        self.events.push(FileEvent {
            event_type: event_type.to_string(),
            file_path,
            created_at,
        });
        if self.events.len() > MAX_EVENT_LOG {
            let excess = self.events.len() - MAX_EVENT_LOG;
            self.events.drain(0..excess);
        }
    }

    /// `FILE_UPDATED` events strictly after `since` (an RFC 3339 instant), or
    /// every retained event when `since` is absent.
    pub fn events_since(&self, since: Option<&str>) -> Vec<&FileEvent> {
        match since {
            Some(since) if !since.is_empty() => self
                .events
                .iter()
                .filter(|event| event.created_at.as_str() > since)
                .collect(),
            _ => self.events.iter().collect(),
        }
    }

    // -- saved-design library (Spec #3581, ST-1a) ----------------------------

    /// Save a copy of the working design under `designs/saved/<design_id>.json`
    /// (`POST /api/designs/save`). `name` omitted uses the working design's
    /// current name; a blank name is `400 invalid_request`. The design id is
    /// `design_slug(name)`; a same-id save overwrites the existing saved copy.
    /// Saving does NOT touch the working design (`designs/default.json`).
    pub fn save_design_copy(&self, name: Option<&str>) -> Result<SavedDesign, StoreError> {
        let resolved_name = match name {
            Some(value) => {
                let trimmed = value.trim();
                if trimmed.is_empty() {
                    return Err(StoreError::Invalid(
                        "name must not be blank.".to_string(),
                    ));
                }
                trimmed.to_string()
            }
            None => self.design_name.clone(),
        };
        if resolved_name.trim().is_empty() {
            return Err(StoreError::Invalid(
                "name must not be blank.".to_string(),
            ));
        }
        let design_id = design_slug(&resolved_name)?;
        let saved_dir = self.saved_designs_dir();
        fs::create_dir_all(&saved_dir).map_err(|error| {
            StoreError::Io(format!(
                "could not create {}: {error}",
                saved_dir.display()
            ))
        })?;
        let updated_at = now_rfc3339();
        let content = design_file_json(&design_id, &resolved_name, &self.files, &updated_at);
        fs::write(self.saved_design_path(&design_id), content.as_bytes())
            .map_err(|error| StoreError::Io(format!("could not write the saved design: {error}")))?;
        Ok(SavedDesign {
            design_id,
            name: resolved_name,
            updated_at,
            file_count: self.files.len(),
        })
    }

    /// List the saved designs under `designs/saved/`, ordered by `design_id`
    /// ascending (`GET /api/designs/list`). A missing directory is an empty
    /// list; unreadable or unparseable entries are skipped.
    pub fn list_saved_designs(&self) -> Result<Vec<SavedDesign>, StoreError> {
        let dir = self.saved_designs_dir();
        if !dir.is_dir() {
            return Ok(Vec::new());
        }
        let entries = fs::read_dir(&dir).map_err(|error| {
            StoreError::Io(format!("could not read {}: {error}", dir.display()))
        })?;
        let mut designs: Vec<SavedDesign> = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
                continue;
            }
            let text = match fs::read_to_string(&path) {
                Ok(text) => text,
                Err(_) => continue,
            };
            let parsed = match json::parse(&text) {
                Ok(parsed) => parsed,
                Err(_) => continue,
            };
            let fallback_id = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("")
                .to_string();
            let design_id = match parsed.get("id").and_then(Json::as_str) {
                Some(id) if !id.is_empty() => id.to_string(),
                _ => fallback_id,
            };
            if design_id.is_empty() {
                continue;
            }
            let name = parsed
                .get("name")
                .and_then(Json::as_str)
                .unwrap_or(&design_id)
                .to_string();
            let updated_at = parsed
                .get("updatedAt")
                .and_then(Json::as_str)
                .unwrap_or("")
                .to_string();
            let file_count = match parsed.get("files") {
                Some(Json::Object(files)) => files.len(),
                _ => 0,
            };
            designs.push(SavedDesign {
                design_id,
                name,
                updated_at,
                file_count,
            });
        }
        designs.sort_by(|left, right| left.design_id.cmp(&right.design_id));
        Ok(designs)
    }

    /// Replace the working design's files + name from
    /// `designs/saved/<design_id>.json` (`POST /api/designs/load`), rewrite
    /// `designs/<designId>.json` (`designs/default.json`), push a
    /// `FILE_UPDATED` event per loaded path, and return the resulting working
    /// design. An invalid id is `400 invalid_request`; a missing saved copy is
    /// `404 not_found`.
    pub fn load_design_copy(&mut self, design_id: &str) -> Result<DesignSnapshot, StoreError> {
        validate_design_id(design_id)?;
        let path = self.saved_design_path(design_id);
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(StoreError::NotFound(format!(
                    "No saved design matches {design_id}."
                )));
            }
            Err(error) => {
                return Err(StoreError::Io(format!(
                    "could not read the saved design: {error}"
                )));
            }
        };
        let parsed = json::parse(&text).map_err(|message| {
            StoreError::Io(format!("the saved design is unreadable: {message}"))
        })?;
        let saved_name = match parsed.get("name").and_then(Json::as_str) {
            Some(value) if !value.trim().is_empty() => value.to_string(),
            _ => design_id.to_string(),
        };
        let mut files: BTreeMap<String, String> = BTreeMap::new();
        if let Some(Json::Object(entries)) = parsed.get("files") {
            for (file_path, value) in entries {
                if let Some(content) = value.as_str() {
                    files.insert(file_path.clone(), content.to_string());
                }
            }
        }
        let now = now_rfc3339();
        self.design_name = saved_name;
        self.files = files;
        self.design_updated_at = now.clone();
        let loaded_paths: Vec<String> = self.files.keys().cloned().collect();
        for file_path in loaded_paths {
            self.push_event("FILE_UPDATED", file_path, now.clone());
        }
        self.save_design().map_err(StoreError::Io)?;
        Ok(DesignSnapshot {
            version: DESIGN_VERSION,
            id: self.design_id.clone(),
            name: self.design_name.clone(),
            updated_at: self.design_updated_at.clone(),
            files: self.files.clone(),
        })
    }

    // -- fabrication exports (Spec #3584, ST-1) ------------------------------

    /// Write one export's fabrication files under
    /// `exports/<designId>/<exportId>/<path>` (`POST /api/exports/write`).
    /// `designId` is derived server-side from the working design's current
    /// name (`design_slug`, falling back to `DESIGN_ID`) and is never taken
    /// from the request. `export_id` must match `^[a-z0-9][a-z0-9-]*$`
    /// (1..64 chars), `files` must be non-empty (at most `MAX_EXPORT_FILES`
    /// entries), every path must pass `validate_export_file_path` and appear
    /// once. ALL validation precedes any directory creation or write: a
    /// refused request creates no directory and writes no file. Each file is
    /// then written in request order, creating parent subdirectories; a
    /// filesystem failure is `500 internal_error` (earlier files of the same
    /// request may remain).
    pub fn write_export(
        &self,
        export_id: &str,
        files: &[(String, String)],
    ) -> Result<ExportWriteResult, StoreError> {
        validate_export_id(export_id)?;
        if files.is_empty() {
            return Err(StoreError::Invalid(
                "files must not be empty.".to_string(),
            ));
        }
        if files.len() > MAX_EXPORT_FILES {
            return Err(StoreError::Invalid(format!(
                "files must contain at most {MAX_EXPORT_FILES} entries."
            )));
        }
        let mut paths: Vec<String> = Vec::with_capacity(files.len());
        for (path, _content) in files {
            let validated = validate_export_file_path(path)?;
            if paths.contains(&validated) {
                return Err(StoreError::Invalid(format!(
                    "files path {validated} appears more than once."
                )));
            }
            paths.push(validated);
        }
        let design_id = design_slug(&self.design_name)
            .unwrap_or_else(|_| DESIGN_ID.to_string());
        let export_dir = self
            .data_dir
            .join(EXPORTS_DIR)
            .join(&design_id)
            .join(export_id);
        fs::create_dir_all(&export_dir).map_err(|error| {
            StoreError::Io(format!(
                "could not create {}: {error}",
                export_dir.display()
            ))
        })?;
        for ((_path, content), stored_path) in files.iter().zip(paths.iter()) {
            let mut target = export_dir.clone();
            for segment in stored_path.split('/') {
                target.push(segment);
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|error| {
                    StoreError::Io(format!(
                        "could not create {}: {error}",
                        parent.display()
                    ))
                })?;
            }
            fs::write(&target, content.as_bytes()).map_err(|error| {
                StoreError::Io(format!(
                    "could not write {}: {error}",
                    target.display()
                ))
            })?;
        }
        let file_count = paths.len();
        Ok(ExportWriteResult {
            design_id,
            export_id: export_id.to_string(),
            files: paths,
            file_count,
        })
    }

    // -- packages ------------------------------------------------------------

    pub fn create_package(
        &mut self,
        name: &str,
        description: &str,
        is_private: bool,
        is_unlisted: bool,
        org_id: Option<String>,
    ) -> Result<&Package, StoreError> {
        let package_id = format!("pkg_{}", self.next_package_seq);
        self.next_package_seq += 1;
        let now = now_rfc3339();
        let unscoped_name = name.rsplit('/').next().unwrap_or(name).to_string();
        self.packages.push(Package {
            package_id,
            name: name.to_string(),
            unscoped_name,
            description: description.to_string(),
            is_private,
            is_unlisted,
            org_id,
            created_at: now.clone(),
            updated_at: now,
            latest_package_release_id: None,
            latest_version: None,
            last_built_release_id: None,
        });
        let index = self.packages.len() - 1;
        self.save_packages().map_err(StoreError::Io)?;
        Ok(&self.packages[index])
    }

    pub fn package_by_id(&self, package_id: &str) -> Option<&Package> {
        self.packages
            .iter()
            .find(|package| package.package_id == package_id)
    }

    pub fn package_by_name(&self, name: &str) -> Option<&Package> {
        self.packages
            .iter()
            .find(|package| package.name == name || package.unscoped_name == name)
    }

    /// Every local package, newest first, optionally limited.
    pub fn list_packages(&self, limit: Option<usize>) -> Vec<&Package> {
        let mut packages: Vec<&Package> = self.packages.iter().collect();
        packages.sort_by(|left, right| {
            right
                .created_at
                .cmp(&left.created_at)
                .then_with(|| right.package_id.cmp(&left.package_id))
        });
        if let Some(limit) = limit {
            packages.truncate(limit);
        }
        packages
    }

    /// Local packages whose name or description contains `query`
    /// (case-insensitive).
    pub fn search_packages(&self, query: &str) -> Vec<&Package> {
        let needle = query.to_lowercase();
        self.list_packages(None)
            .into_iter()
            .filter(|package| {
                package.name.to_lowercase().contains(&needle)
                    || package.description.to_lowercase().contains(&needle)
            })
            .collect()
    }

    pub fn update_package(
        &mut self,
        package_id: &str,
        name: Option<&str>,
        description: Option<&str>,
        is_private: Option<bool>,
        is_unlisted: Option<bool>,
    ) -> Result<&Package, StoreError> {
        let index = self
            .packages
            .iter()
            .position(|package| package.package_id == package_id)
            .ok_or_else(|| StoreError::NotFound("No local package matches package_id.".to_string()))?;
        let package = &mut self.packages[index];
        if let Some(name) = name {
            if !name.trim().is_empty() {
                package.name = name.trim().to_string();
                package.unscoped_name = name
                    .rsplit('/')
                    .next()
                    .unwrap_or(name)
                    .to_string();
            }
        }
        if let Some(description) = description {
            package.description = description.to_string();
        }
        if let Some(is_private) = is_private {
            package.is_private = is_private;
        }
        if let Some(is_unlisted) = is_unlisted {
            package.is_unlisted = is_unlisted;
        }
        package.updated_at = now_rfc3339();
        self.save_packages().map_err(StoreError::Io)?;
        Ok(&self.packages[index])
    }

    pub fn delete_package(&mut self, package_id: &str) -> Result<(), StoreError> {
        let index = self
            .packages
            .iter()
            .position(|package| package.package_id == package_id)
            .ok_or_else(|| StoreError::NotFound("No local package matches package_id.".to_string()))?;
        self.packages.remove(index);
        self.releases
            .retain(|release| release.package_id != package_id);
        self.save_packages().map_err(StoreError::Io)
    }

    // -- package releases ----------------------------------------------------

    /// Create a release for a local package. The release snapshots the current
    /// design files as its package files. A duplicate version answers the
    /// `version_already_exists` conflict the editor core handles.
    pub fn create_release(&mut self, draft: &ReleaseDraft<'_>) -> Result<&PackageRelease, StoreError> {
        let package_index = self.resolve_package_index(
            draft.package_id,
            draft.package_name_with_version,
        )?;
        let package_name = self.packages[package_index].name.clone();
        let package_id = self.packages[package_index].package_id.clone();
        let version = resolve_version(draft.version, draft.package_name_with_version)?;
        let duplicate = self
            .releases
            .iter()
            .any(|release| release.package_id == package_id && release.version == version);
        if duplicate {
            return Err(StoreError::Conflict(
                "version_already_exists",
                format!("The release {package_name}@{version} already exists."),
            ));
        }
        let package_release_id = format!("pkgrel_{}", self.next_release_seq);
        self.next_release_seq += 1;
        let mut files = Vec::with_capacity(self.files.len());
        for (file_path, content_text) in &self.files {
            let package_file_id = format!("pf_{}", self.next_file_seq);
            self.next_file_seq += 1;
            files.push(StoredFile {
                package_file_id,
                file_path: file_path.clone(),
                content_text: content_text.clone(),
            });
        }
        if draft.is_latest {
            for release in &mut self.releases {
                if release.package_id == package_id {
                    release.is_latest = false;
                }
            }
        }
        let created_at = now_rfc3339();
        self.releases.push(PackageRelease {
            package_release_id: package_release_id.clone(),
            package_id: package_id.clone(),
            package_name: package_name.clone(),
            version: version.clone(),
            is_latest: draft.is_latest,
            commit_sha: draft.commit_sha.map(str::to_string),
            ready_to_build: draft.ready_to_build,
            created_at: created_at.clone(),
            files,
        });
        if draft.is_latest {
            let package = &mut self.packages[package_index];
            package.latest_package_release_id = Some(package_release_id);
            package.latest_version = Some(version);
            package.last_built_release_id = package.latest_package_release_id.clone();
            package.updated_at = created_at;
        }
        let index = self.releases.len() - 1;
        self.save_packages().map_err(StoreError::Io)?;
        Ok(&self.releases[index])
    }

    /// Resolve a release from any of the selector shapes the editor core sends:
    /// `package_release_id`, `package_name_with_version` (including the
    /// `@latest` form the editor sends after a save), a package name (its
    /// latest release), or a `package_id` (its latest release).
    pub fn resolve_release(
        &self,
        package_release_id: Option<&str>,
        package_name_with_version: Option<&str>,
        package_name: Option<&str>,
        package_id: Option<&str>,
    ) -> Option<&PackageRelease> {
        if let Some(id) = non_empty(package_release_id) {
            if let Some(release) = self.release_by_id(id) {
                return Some(release);
            }
        }
        if let Some(combined) = non_empty(package_name_with_version) {
            if let Some((name, version)) = split_name_with_version(combined) {
                if let Some(package) = self.package_by_name(name) {
                    if is_latest_version(version) {
                        if let Some(release) = self.latest_release_for(&package.package_id) {
                            return Some(release);
                        }
                    } else if let Some(release) =
                        self.release_by_package_version(&package.package_id, version)
                    {
                        return Some(release);
                    }
                }
            }
        }
        if let Some(name) = non_empty(package_name) {
            if let Some(package) = self.package_by_name(name) {
                return self.latest_release_for(&package.package_id);
            }
        }
        if let Some(id) = non_empty(package_id) {
            return self.latest_release_for(id);
        }
        None
    }

    pub fn update_release(
        &mut self,
        update: &ReleaseUpdate<'_>,
    ) -> Result<&PackageRelease, StoreError> {
        let index = self
            .release_index(
                update.package_release_id,
                update.package_name_with_version,
                update.package_id,
            )
            .ok_or_else(|| StoreError::NotFound("No local package release matches.".to_string()))?;
        let package_id = self.releases[index].package_id.clone();
        if let Some(is_latest) = update.is_latest {
            if is_latest {
                for release in &mut self.releases {
                    if release.package_id == package_id {
                        release.is_latest = false;
                    }
                }
            }
            self.releases[index].is_latest = is_latest;
        }
        if let Some(commit_sha) = update.commit_sha {
            self.releases[index].commit_sha = Some(commit_sha.to_string());
        }
        if let Some(ready_to_build) = update.ready_to_build {
            self.releases[index].ready_to_build = ready_to_build;
        }
        let release_id = self.releases[index].package_release_id.clone();
        let release_version = self.releases[index].version.clone();
        let release_is_latest = self.releases[index].is_latest;
        let release_created = self.releases[index].created_at.clone();
        if release_is_latest {
            if let Some(package) = self
                .packages
                .iter_mut()
                .find(|package| package.package_id == package_id)
            {
                package.latest_package_release_id = Some(release_id);
                package.latest_version = Some(release_version);
                package.last_built_release_id = package.latest_package_release_id.clone();
                package.updated_at = release_created;
            }
        }
        self.save_packages().map_err(StoreError::Io)?;
        Ok(&self.releases[index])
    }

    // -- package files -------------------------------------------------------

    /// Resolve one package file from `package_file_id`, or a release + path, or
    /// a package + path (the latest release of that package).
    pub fn find_package_file(
        &self,
        package_file_id: Option<&str>,
        package_release_id: Option<&str>,
        package_name_with_version: Option<&str>,
        package_id: Option<&str>,
        file_path: Option<&str>,
    ) -> Option<&StoredFile> {
        if let Some(id) = non_empty(package_file_id) {
            for release in &self.releases {
                if let Some(file) = release
                    .files
                    .iter()
                    .find(|file| file.package_file_id == id)
                {
                    return Some(file);
                }
            }
            return None;
        }
        let file_path = non_empty(file_path)?;
        let release = self.resolve_release(
            non_empty(package_release_id),
            non_empty(package_name_with_version),
            None,
            non_empty(package_id),
        )?;
        release
            .files
            .iter()
            .find(|file| file.file_path == file_path)
    }

    // -- internals -----------------------------------------------------------

    fn design_path(&self) -> PathBuf {
        self.data_dir
            .join(DESIGNS_DIR)
            .join(format!("{}.json", self.design_id))
    }

    fn saved_designs_dir(&self) -> PathBuf {
        self.data_dir
            .join(DESIGNS_DIR)
            .join(SAVED_DESIGNS_SUBDIR)
    }

    fn saved_design_path(&self, design_id: &str) -> PathBuf {
        self.saved_designs_dir().join(format!("{design_id}.json"))
    }

    fn load_design(&mut self) {
        let path = self.design_path();
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(_) => return,
        };
        let parsed = match json::parse(&text) {
            Ok(parsed) => parsed,
            Err(error) => {
                eprintln!(
                    "tscircuit-backend: ignoring unreadable design file {}: {error}",
                    path.display()
                );
                return;
            }
        };
        if let Some(id) = parsed.get("id").and_then(Json::as_str) {
            if !id.is_empty() {
                self.design_id = id.to_string();
            }
        }
        if let Some(name) = parsed.get("name").and_then(Json::as_str) {
            self.design_name = name.to_string();
        }
        if let Some(updated_at) = parsed.get("updatedAt").and_then(Json::as_str) {
            self.design_updated_at = updated_at.to_string();
        }
        if let Some(Json::Object(entries)) = parsed.get("files") {
            for (file_path, value) in entries {
                if let Some(text) = value.as_str() {
                    self.files.insert(file_path.clone(), text.to_string());
                }
            }
        }
    }

    fn save_design(&self) -> Result<(), String> {
        let out = design_file_json(
            &self.design_id,
            &self.design_name,
            &self.files,
            &self.design_updated_at,
        );
        fs::write(self.design_path(), out.as_bytes())
            .map_err(|error| format!("could not write the design file: {error}"))
    }

    fn packages_path(&self) -> PathBuf {
        self.data_dir.join(PACKAGES_FILENAME)
    }

    fn load_packages(&mut self) {
        let path = self.packages_path();
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(_) => return,
        };
        let parsed = match json::parse(&text) {
            Ok(parsed) => parsed,
            Err(error) => {
                eprintln!(
                    "tscircuit-backend: ignoring unreadable package registry {}: {error}",
                    path.display()
                );
                return;
            }
        };
        if let Some(value) = parsed.get("nextPackageSeq").and_then(Json::as_usize) {
            self.next_package_seq = value.max(1) as u64;
        }
        if let Some(value) = parsed.get("nextReleaseSeq").and_then(Json::as_usize) {
            self.next_release_seq = value.max(1) as u64;
        }
        if let Some(value) = parsed.get("nextFileSeq").and_then(Json::as_usize) {
            self.next_file_seq = value.max(1) as u64;
        }
        if let Some(packages) = parsed.get("packages").and_then(Json::as_array) {
            for package in packages {
                if let Some(parsed_package) = parse_package(package) {
                    self.packages.push(parsed_package);
                }
            }
        }
        if let Some(releases) = parsed.get("releases").and_then(Json::as_array) {
            for release in releases {
                if let Some(parsed_release) = parse_release(release) {
                    self.releases.push(parsed_release);
                }
            }
        }
    }

    fn save_packages(&self) -> Result<(), String> {
        let mut out = String::new();
        out.push_str("{\"version\":1,\"nextPackageSeq\":");
        out.push_str(&self.next_package_seq.to_string());
        out.push_str(",\"nextReleaseSeq\":");
        out.push_str(&self.next_release_seq.to_string());
        out.push_str(",\"nextFileSeq\":");
        out.push_str(&self.next_file_seq.to_string());
        out.push_str(",\"packages\":[");
        for (index, package) in self.packages.iter().enumerate() {
            if index > 0 {
                out.push(',');
            }
            out.push_str("{\"package_id\":\"");
            json::escape_into(&package.package_id, &mut out);
            out.push_str("\",\"name\":\"");
            json::escape_into(&package.name, &mut out);
            out.push_str("\",\"unscoped_name\":\"");
            json::escape_into(&package.unscoped_name, &mut out);
            out.push_str("\",\"description\":\"");
            json::escape_into(&package.description, &mut out);
            out.push_str("\",\"is_private\":");
            out.push_str(bool_text(package.is_private));
            out.push_str(",\"is_unlisted\":");
            out.push_str(bool_text(package.is_unlisted));
            out.push_str(",\"org_id\":");
            push_optional_string(&package.org_id, &mut out);
            out.push_str(",\"created_at\":\"");
            json::escape_into(&package.created_at, &mut out);
            out.push_str("\",\"updated_at\":\"");
            json::escape_into(&package.updated_at, &mut out);
            out.push_str("\",\"latest_package_release_id\":");
            push_optional_string(&package.latest_package_release_id, &mut out);
            out.push_str(",\"latest_version\":");
            push_optional_string(&package.latest_version, &mut out);
            out.push_str(",\"last_built_release_id\":");
            push_optional_string(&package.last_built_release_id, &mut out);
            out.push('}');
        }
        out.push_str("],\"releases\":[");
        for (index, release) in self.releases.iter().enumerate() {
            if index > 0 {
                out.push(',');
            }
            out.push_str("{\"package_release_id\":\"");
            json::escape_into(&release.package_release_id, &mut out);
            out.push_str("\",\"package_id\":\"");
            json::escape_into(&release.package_id, &mut out);
            out.push_str("\",\"package_name\":\"");
            json::escape_into(&release.package_name, &mut out);
            out.push_str("\",\"version\":\"");
            json::escape_into(&release.version, &mut out);
            out.push_str("\",\"is_latest\":");
            out.push_str(bool_text(release.is_latest));
            out.push_str(",\"commit_sha\":");
            push_optional_string(&release.commit_sha, &mut out);
            out.push_str(",\"ready_to_build\":");
            out.push_str(bool_text(release.ready_to_build));
            out.push_str(",\"created_at\":\"");
            json::escape_into(&release.created_at, &mut out);
            out.push_str("\",\"files\":[");
            for (file_index, file) in release.files.iter().enumerate() {
                if file_index > 0 {
                    out.push(',');
                }
                out.push_str("{\"package_file_id\":\"");
                json::escape_into(&file.package_file_id, &mut out);
                out.push_str("\",\"file_path\":\"");
                json::escape_into(&file.file_path, &mut out);
                out.push_str("\",\"content_text\":\"");
                json::escape_into(&file.content_text, &mut out);
                out.push_str("\"}");
            }
            out.push_str("]}");
        }
        out.push_str("]}");
        fs::write(self.packages_path(), out.as_bytes())
            .map_err(|error| format!("could not write the package registry: {error}"))
    }

    fn resolve_package_index(
        &self,
        package_id: Option<&str>,
        package_name_with_version: Option<&str>,
    ) -> Result<usize, StoreError> {
        if let Some(id) = non_empty(package_id) {
            if let Some(index) = self
                .packages
                .iter()
                .position(|package| package.package_id == id)
            {
                return Ok(index);
            }
            return Err(StoreError::NotFound("No local package matches package_id.".to_string()));
        }
        if let Some(combined) = non_empty(package_name_with_version) {
            let name = split_name_with_version(combined)
                .map(|(name, _)| name)
                .unwrap_or(combined);
            if let Some(index) = self
                .packages
                .iter()
                .position(|package| package.name == name || package.unscoped_name == name)
            {
                return Ok(index);
            }
            return Err(StoreError::NotFound(format!(
                "No local package matches {name}."
            )));
        }
        Err(StoreError::Invalid(
            "package_id or package_name_with_version is required.".to_string(),
        ))
    }

    fn release_by_id(&self, package_release_id: &str) -> Option<&PackageRelease> {
        self.releases
            .iter()
            .find(|release| release.package_release_id == package_release_id)
    }

    fn release_by_package_version(
        &self,
        package_id: &str,
        version: &str,
    ) -> Option<&PackageRelease> {
        self.releases
            .iter()
            .find(|release| release.package_id == package_id && release.version == version)
    }

    fn latest_release_for(&self, package_id: &str) -> Option<&PackageRelease> {
        let mut candidates: Vec<&PackageRelease> = self
            .releases
            .iter()
            .filter(|release| release.package_id == package_id)
            .collect();
        if candidates.is_empty() {
            return None;
        }
        candidates.sort_by(|left, right| {
            right
                .is_latest
                .cmp(&left.is_latest)
                .then_with(|| right.created_at.cmp(&left.created_at))
                .then_with(|| right.package_release_id.cmp(&left.package_release_id))
        });
        candidates.first().copied()
    }

    fn release_index(
        &self,
        package_release_id: Option<&str>,
        package_name_with_version: Option<&str>,
        package_id: Option<&str>,
    ) -> Option<usize> {
        if let Some(id) = non_empty(package_release_id) {
            if let Some(index) = self
                .releases
                .iter()
                .position(|release| release.package_release_id == id)
            {
                return Some(index);
            }
        }
        if let Some(combined) = non_empty(package_name_with_version) {
            if let Some((name, version)) = split_name_with_version(combined) {
                if let Some(package) = self.package_by_name(name) {
                    if is_latest_version(version) {
                        let latest_id = self
                            .latest_release_for(&package.package_id)
                            .map(|release| release.package_release_id.clone());
                        if let Some(latest_id) = latest_id {
                            if let Some(index) = self
                                .releases
                                .iter()
                                .position(|release| release.package_release_id == latest_id)
                            {
                                return Some(index);
                            }
                        }
                    } else if let Some(index) = self.releases.iter().position(|release| {
                        release.package_id == package.package_id && release.version == version
                    }) {
                        return Some(index);
                    }
                }
            }
        }
        if let Some(id) = non_empty(package_id) {
            let latest_id = self.latest_release_for(id).map(|release| {
                release.package_release_id.clone()
            });
            if let Some(latest_id) = latest_id {
                if let Some(index) = self
                    .releases
                    .iter()
                    .position(|release| release.package_release_id == latest_id)
                {
                    return Some(index);
                }
            }
        }
        None
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn non_empty(value: Option<&str>) -> Option<&str> {
    match value {
        Some(text) if !text.is_empty() => Some(text),
        _ => None,
    }
}

/// A design file's JSON body, shared by the working design
/// (`designs/<designId>.json`) and a saved copy
/// (`designs/saved/<designId>.json`): the pinned shape
/// `{"version":1,"id":"<designId>","name":"<name>","files":{"<path>":"<text>"},"updatedAt":"<rfc3339>"}`.
fn design_file_json(
    id: &str,
    name: &str,
    files: &BTreeMap<String, String>,
    updated_at: &str,
) -> String {
    let mut out = String::new();
    out.push_str("{\"version\":");
    out.push_str(&DESIGN_VERSION.to_string());
    out.push_str(",\"id\":\"");
    json::escape_into(id, &mut out);
    out.push_str("\",\"name\":\"");
    json::escape_into(name, &mut out);
    out.push_str("\",\"files\":{");
    for (index, (file_path, text)) in files.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push('"');
        json::escape_into(file_path, &mut out);
        out.push_str("\":\"");
        json::escape_into(text, &mut out);
        out.push('"');
    }
    out.push_str("},\"updatedAt\":\"");
    json::escape_into(updated_at, &mut out);
    out.push_str("\"}");
    out
}

/// Slug a saved design's display name into its `design_id`
/// (`^[a-z0-9][a-z0-9-]*$`, max 64): lowercase ASCII letters and digits,
/// every other run collapsed to one `-`, no leading/trailing `-`. Refuses a
/// name with no ASCII letter or digit as `400 invalid_request`.
pub fn design_slug(name: &str) -> Result<String, StoreError> {
    let mut slug = String::new();
    let mut pending_dash = false;
    for ch in name.chars() {
        let lower = ch.to_ascii_lowercase();
        if lower.is_ascii_lowercase() || lower.is_ascii_digit() {
            if pending_dash && !slug.is_empty() {
                slug.push('-');
            }
            pending_dash = false;
            slug.push(lower);
        } else if !slug.is_empty() {
            pending_dash = true;
        }
    }
    if slug.len() > MAX_DESIGN_ID_LEN {
        slug.truncate(MAX_DESIGN_ID_LEN);
        while slug.ends_with('-') {
            slug.pop();
        }
    }
    if slug.is_empty() {
        return Err(StoreError::Invalid(
            "name must contain a letter or digit.".to_string(),
        ));
    }
    Ok(slug)
}

/// A saved-design id must match `^[a-z0-9][a-z0-9-]*$` and be at most 64
/// characters (also the path-traversal guard for `designs/saved/<id>.json`).
fn validate_design_id(design_id: &str) -> Result<(), StoreError> {
    if design_id.is_empty() {
        return Err(StoreError::Invalid("design_id is required.".to_string()));
    }
    if design_id.len() > MAX_DESIGN_ID_LEN {
        return Err(StoreError::Invalid(format!(
            "design_id is longer than {MAX_DESIGN_ID_LEN} characters."
        )));
    }
    let bytes = design_id.as_bytes();
    let first = bytes[0];
    let valid_first = first.is_ascii_lowercase() || first.is_ascii_digit();
    let valid_rest = bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-');
    if !valid_first || !valid_rest {
        return Err(StoreError::Invalid(
            "design_id must match ^[a-z0-9][a-z0-9-]*$.".to_string(),
        ));
    }
    Ok(())
}

fn bool_text(value: bool) -> &'static str {
    if value {
        "true"
    } else {
        "false"
    }
}

fn push_optional_string(value: &Option<String>, out: &mut String) {
    match value {
        Some(text) => {
            out.push('"');
            json::escape_into(text, out);
            out.push('"');
        }
        None => out.push_str("null"),
    }
}

fn split_name_with_version(combined: &str) -> Option<(&str, &str)> {
    let (name, version) = combined.rsplit_once('@')?;
    if name.is_empty() || version.is_empty() {
        return None;
    }
    Some((name, version))
}

/// A `package_name_with_version` selector with version `latest` (e.g.
/// `user/demo@latest` — what the editor sends after a save, `iwe` and `nwe`)
/// selects the package's latest release rather than a literal `latest` version.
fn is_latest_version(version: &str) -> bool {
    version.eq_ignore_ascii_case("latest")
}

fn resolve_version(
    version: Option<&str>,
    package_name_with_version: Option<&str>,
) -> Result<String, StoreError> {
    if let Some(version) = non_empty(version) {
        return Ok(version.trim().to_string());
    }
    if let Some(combined) = non_empty(package_name_with_version) {
        if let Some((_, version)) = split_name_with_version(combined) {
            return Ok(version.to_string());
        }
    }
    Err(StoreError::Invalid("version is required.".to_string()))
}

fn sanitize_field(value: &str) -> String {
    value
        .chars()
        .map(|ch| {
            if ch.is_whitespace() || ch.is_control() {
                '_'
            } else {
                ch
            }
        })
        .collect()
}

/// A design file path must be a relative path inside the workspace: no leading
/// slash, no `..` segment, no backslash, no NUL, bounded length.
fn validate_file_path(file_path: &str) -> Result<String, StoreError> {
    if file_path.is_empty() {
        return Err(StoreError::Invalid("file_path is required.".to_string()));
    }
    if file_path.len() > MAX_FILE_PATH_LEN {
        return Err(StoreError::Invalid(format!(
            "file_path is longer than {MAX_FILE_PATH_LEN} characters."
        )));
    }
    if file_path.starts_with('/') || file_path.contains('\\') || file_path.contains('\0') {
        return Err(StoreError::Invalid(
            "file_path must be a relative POSIX path inside the design workspace.".to_string(),
        ));
    }
    for segment in file_path.split('/') {
        if segment == ".." {
            return Err(StoreError::Invalid(
                "file_path must not contain a '..' segment.".to_string(),
            ));
        }
    }
    Ok(file_path.to_string())
}

/// An export id must match `^[a-z0-9][a-z0-9-]*$` and be at most 64
/// characters (also the path-traversal guard for `exports/<designId>/<id>/`).
fn validate_export_id(export_id: &str) -> Result<(), StoreError> {
    if export_id.is_empty() {
        return Err(StoreError::Invalid("export_id is required.".to_string()));
    }
    if export_id.len() > MAX_EXPORT_ID_LEN {
        return Err(StoreError::Invalid(format!(
            "export_id is longer than {MAX_EXPORT_ID_LEN} characters."
        )));
    }
    let bytes = export_id.as_bytes();
    let first = bytes[0];
    let valid_first = first.is_ascii_lowercase() || first.is_ascii_digit();
    let valid_rest = bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-');
    if !valid_first || !valid_rest {
        return Err(StoreError::Invalid(
            "export_id must match ^[a-z0-9][a-z0-9-]*$.".to_string(),
        ));
    }
    Ok(())
}

/// The export containment predicate (Spec #3584, ST-1): a requested export
/// file path must be a relative POSIX path inside the per-export directory -
/// non-empty, at most 512 characters, no character below U+0020 (so no NUL),
/// no backslash, no colon, no leading or trailing slash, and every
/// `/`-separated segment non-empty and neither `.` nor `..`.
fn validate_export_file_path(file_path: &str) -> Result<String, StoreError> {
    if file_path.is_empty() {
        return Err(StoreError::Invalid("files path is required.".to_string()));
    }
    if file_path.chars().count() > MAX_FILE_PATH_LEN {
        return Err(StoreError::Invalid(format!(
            "files path is longer than {MAX_FILE_PATH_LEN} characters."
        )));
    }
    if file_path
        .chars()
        .any(|ch| ch < '\u{20}' || ch == '\\' || ch == ':')
    {
        return Err(StoreError::Invalid(
            "files path must not contain control characters, backslashes or colons.".to_string(),
        ));
    }
    if file_path.starts_with('/') || file_path.ends_with('/') {
        return Err(StoreError::Invalid(
            "files path must not start or end with '/'.".to_string(),
        ));
    }
    for segment in file_path.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err(StoreError::Invalid(
                "files path must not contain empty, '.' or '..' segments.".to_string(),
            ));
        }
    }
    Ok(file_path.to_string())
}

fn parse_package(value: &Json) -> Option<Package> {
    Some(Package {
        package_id: value.get("package_id").and_then(Json::as_str)?.to_string(),
        name: value.get("name").and_then(Json::as_str)?.to_string(),
        unscoped_name: value
            .get("unscoped_name")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        description: value
            .get("description")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        is_private: value
            .get("is_private")
            .and_then(Json::as_bool)
            .unwrap_or(false),
        is_unlisted: value
            .get("is_unlisted")
            .and_then(Json::as_bool)
            .unwrap_or(false),
        org_id: value
            .get("org_id")
            .and_then(Json::as_str)
            .map(str::to_string),
        created_at: value
            .get("created_at")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        updated_at: value
            .get("updated_at")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        latest_package_release_id: value
            .get("latest_package_release_id")
            .and_then(Json::as_str)
            .map(str::to_string),
        latest_version: value
            .get("latest_version")
            .and_then(Json::as_str)
            .map(str::to_string),
        last_built_release_id: value
            .get("last_built_release_id")
            .and_then(Json::as_str)
            .map(str::to_string),
    })
}

fn parse_release(value: &Json) -> Option<PackageRelease> {
    let mut files = Vec::new();
    if let Some(entries) = value.get("files").and_then(Json::as_array) {
        for entry in entries {
            let package_file_id = match entry.get("package_file_id").and_then(Json::as_str) {
                Some(id) => id.to_string(),
                None => continue,
            };
            let file_path = match entry.get("file_path").and_then(Json::as_str) {
                Some(path) => path.to_string(),
                None => continue,
            };
            let content_text = entry
                .get("content_text")
                .and_then(Json::as_str)
                .unwrap_or("")
                .to_string();
            files.push(StoredFile {
                package_file_id,
                file_path,
                content_text,
            });
        }
    }
    Some(PackageRelease {
        package_release_id: value
            .get("package_release_id")
            .and_then(Json::as_str)?
            .to_string(),
        package_id: value.get("package_id").and_then(Json::as_str)?.to_string(),
        package_name: value
            .get("package_name")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        version: value.get("version").and_then(Json::as_str)?.to_string(),
        is_latest: value
            .get("is_latest")
            .and_then(Json::as_bool)
            .unwrap_or(false),
        commit_sha: value
            .get("commit_sha")
            .and_then(Json::as_str)
            .map(str::to_string),
        ready_to_build: value
            .get("ready_to_build")
            .and_then(Json::as_bool)
            .unwrap_or(false),
        created_at: value
            .get("created_at")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string(),
        files,
    })
}

/// The current UTC instant as RFC 3339 with milliseconds
/// (`YYYY-MM-DDTHH:MM:SS.mmmZ`), built from the system clock with no crate.
pub fn now_rfc3339() -> String {
    let since_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let total_seconds = since_epoch.as_secs() as i64;
    let millis = since_epoch.subsec_millis();
    let days = total_seconds.div_euclid(86_400);
    let seconds_of_day = total_seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = seconds_of_day / 3_600;
    let minute = (seconds_of_day % 3_600) / 60;
    let second = seconds_of_day % 60;
    format!(
        "{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z"
    )
}

/// Days since 1970-01-01 -> (year, month, day); Howard Hinnant's civil-from-days
/// algorithm (public domain).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let shifted = days + 719_468;
    let era = if shifted >= 0 {
        shifted
    } else {
        shifted - 146_096
    } / 146_097;
    let day_of_era = shifted - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * month_prime + 2) / 5 + 1) as u32;
    let month = if month_prime < 10 {
        month_prime + 3
    } else {
        month_prime - 9
    } as u32;
    let year = if month <= 2 { year + 1 } else { year };
    (year, month, day)
}

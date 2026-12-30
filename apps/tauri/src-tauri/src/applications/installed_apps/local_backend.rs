//! The host-owned local-backend manager (Spec #3504, ST-2).
//!
//! This is the ONE owner of every third-party application's declared local
//! backend: a process launched from the application's own package, bound to a
//! host-chosen loopback port, carrying a per-instance bearer token, and tied to
//! the application's lifecycle.
//!
//! # Host-internal — no webview-facing surface (G-587)
//!
//! Nothing here is a command, a grant, a capability or an event. The manager is
//! Tauri-managed host state (`app.manage(LocalBackendManager::default())`,
//! ST-4) reached only by the host's own lifecycle hooks (`installed_app_open`,
//! `installed_app_close`, `installed_app_disable`, `installed_app_remove`,
//! `installed_app_consent_revoke`, the installed window's `Destroyed` hook, the
//! `fredoapp` scheme handler and `RunEvent::Exit`). The `installed-<id>` window
//! holds the ordered eight-entry named companion-host permission set
//! (`capabilities/installed-app-commands.json`, shared with the framed
//! `fredoapp` document; `installed_app_invoke` is one entry of it), everything
//! outside the named set stays ACL-refused, and this manager adds no command,
//! no permission and no capability to that set.
//!
//! # What a launch is (R-2.1)
//!
//! * **One instance per app id (R-3.1).** [`LocalBackendManager::ensure_started`]
//!   reuses a live child (`try_wait()` returns `Ok(None)`), reaps and replaces a
//!   dead one, and replaces a stale no-backend document. A re-open while the
//!   instance is live never spawns a second process.
//! * **Verified before launch (R-2.3, R-2.5).** A registry package's canonical
//!   manifest is checked against its recorded `manifestSha256` pin
//!   ([`super::store::verify_manifest_pin`]); a folder-sourced app's declaration
//!   bytes are checked against its recorded pin ([`folder_declaration_pin`]).
//!   The declared entry must be a recorded file of the package (registry) or a
//!   regular file inside the app folder (folder source) and its bytes must match
//!   the recorded pin (registry). Any refusal happens **before** a process is
//!   created.
//! * **Direct, package-contained (R-2.1).** The launch program is the resolved
//!   absolute path of the declared entry inside the package's own serve root
//!   (`<app_dir>/files/<entry>` for a registry package, `<app_dir>/<entry>` for
//!   a folder-sourced app). There is no shell, no command string, no interpreter
//!   and no `PATH` lookup: the program is never a bare name. `current_dir` is
//!   the per-app data directory (`<app_data_dir>/installed-apps-backend-data/<id>/`),
//!   and the EXACT environment set is the four `FREDO_LOCAL_BACKEND_*` variables
//!   ([`backend_environment`]) — the token is never logged.
//! * **Loopback only, fresh per instance (R-2.1).** The port is allocated by
//!   binding `127.0.0.1:0` (loopback only, OS-chosen ephemeral) and releasing
//!   the listener for the backend to bind; the token is a fresh `Uuid::new_v4()`
//!   (122 random bits, 36-character simple string).
//! * **Bounded readiness (R-3.3).** After the spawn the manager polls
//!   `TcpStream::connect_timeout(127.0.0.1:<port>, 150 ms)` every 100 ms up to
//!   [`LOCAL_BACKEND_READY_TIMEOUT_MS`] (8 s, inside the bootstrap's 10 s mount
//!   watchdog), checking `try_wait()` on every pass. An early exit is reaped and
//!   reported as `start_failed`; a timeout kills the child's process tree, waits
//!   (bounded) and is reported as `start_failed`. A failed start never refuses
//!   the open: the caller records the `failed` document and the app still opens
//!   (R-3.3).
//! * **Stop leaves no orphan (R-3.2).** [`LocalBackendManager::stop`] removes the
//!   entry and, for a live child, kills its process TREE (`taskkill /T /F /PID
//!   <pid>` on Windows) then waits (bounded); a dead child or a `NotRunning`
//!   entry is removed without a kill. [`LocalBackendManager::stop_all`] and the
//!   synchronous [`stop_all_on_exit`] hook sweep every instance.
//!
//! # Thread discipline
//!
//! Nothing here spawns on a runtime (`tokio::spawn` is never used — the callers
//! run the blocking start/stop on `tauri::async_runtime::spawn_blocking`), and
//! the manager's mutex is never held across a spawn, a readiness poll or a stop
//! wait. No work happens at startup: the manager is empty at boot and nothing
//! in `lib.rs`'s setup reads the registry or starts a backend.
//!
//! # Outcome vocabulary and the `backend` document (G-413)
//!
//! [`LocalBackendState`] is the ordered exact set `running`, `consent_required`,
//! `failed`; [`LocalBackendRefusalCode`] is the ordered exact set
//! `entry_missing`, `manifest_not_pinned`, `integrity_mismatch`, `start_failed`.
//! [`LocalBackendDocument`] carries only the keys its state owns: `running` ⇒
//! `port` + `token`; `consent_required` ⇒ none of the four optional keys;
//! `failed` ⇒ `code` + `detail`. An unset optional is an ABSENT key, never
//! `null`.
//!
//! # Honest limit
//!
//! There is **no OS sandbox**: the backend runs as the user with the user's own
//! OS privileges. Containment here is package-contained code, loopback-only
//! reachability, the per-instance token and the host-owned lifecycle — not
//! process isolation.
//!
//! # The folder declaration-pin store (R-2.5, folder half)
//!
//! A folder-sourced app has no install record, so its declaration
//! (`fredo-app.json`) is pinned at consent grant: the SHA-256 hex digest of the
//! bytes is stored in `<app_data_dir>/installed-apps-declaration-pins.json`
//! (a SIBLING of `installed-apps/`, never inside an integrity-pinned package
//! tree), in the document `{ "version": 1, "pins": { "<id>": "<sha256 hex>" } }`
//! with sorted keys. Reads are FAIL-CLOSED (missing, corrupt, unknown version or
//! unknown key all read as *no pins* — so a damaged store makes a
//! consent-holding folder app's start refuse `manifest_not_pinned`); writes are
//! atomic (same-directory temporary file, then rename).

use std::collections::BTreeMap;
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use super::addon_source::PublishedAppSource;
use super::scheme;
use super::store;
use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, INSTALLED_FILES_SUBDIR,
    PACKAGE_MANIFEST_FILENAME,
};

// ---------------------------------------------------------------------------
// Contract constants (Binding Names Block)
// ---------------------------------------------------------------------------

/// How long a started backend may take to accept a loopback connection before
/// the start is reported as `start_failed` (R-3.3).
///
/// 8 s sits inside the bootstrap's 10 s mount watchdog, so a hung backend
/// surfaces the `failed` state before the watchdog fires.
pub const LOCAL_BACKEND_READY_TIMEOUT_MS: u64 = 8_000;

/// The parent of every per-app backend data directory, under `<app_data_dir>/`:
/// `<app_data_dir>/installed-apps-backend-data/<id>/` is the backend's
/// `current_dir` and its `FREDO_LOCAL_BACKEND_DATA_DIR`.
pub const LOCAL_BACKEND_DATA_SUBDIR: &str = "installed-apps-backend-data";

/// The folder-source declaration-pin store's file name
/// (`<app_data_dir>/installed-apps-declaration-pins.json`).
///
/// A SIBLING of `<app_data_dir>/installed-apps/` (like the consent store, the
/// lifecycle state, the acknowledgement store and the addon-folder document) —
/// never inside the registry and never inside an integrity-pinned `<id>/` tree.
pub const DECLARATION_PINS_FILENAME: &str = "installed-apps-declaration-pins.json";

/// The one version of the declaration-pin store this build implements.
pub const DECLARATION_PINS_VERSION: u32 = 1;

/// `FREDO_LOCAL_BACKEND_PORT` — the host-chosen loopback port the backend binds.
pub const LOCAL_BACKEND_PORT_ENV: &str = "FREDO_LOCAL_BACKEND_PORT";

/// `FREDO_LOCAL_BACKEND_TOKEN` — the per-instance bearer token the backend
/// requires on every request.
pub const LOCAL_BACKEND_TOKEN_ENV: &str = "FREDO_LOCAL_BACKEND_TOKEN";

/// `FREDO_LOCAL_BACKEND_DATA_DIR` — the per-app data directory the backend
/// writes under (its `current_dir`).
pub const LOCAL_BACKEND_DATA_DIR_ENV: &str = "FREDO_LOCAL_BACKEND_DATA_DIR";

/// `FREDO_LOCAL_BACKEND_PACKAGE_DIR` — the package's own serve root, which the
/// backend reads its own files from (read-only by convention).
pub const LOCAL_BACKEND_PACKAGE_DIR_ENV: &str = "FREDO_LOCAL_BACKEND_PACKAGE_DIR";

/// The request header the backend requires: `Authorization: Bearer <token>`.
pub const LOCAL_BACKEND_TOKEN_HEADER: &str = "Authorization";

/// Readiness poll interval (ms) between loopback connect attempts.
const READY_POLL_INTERVAL_MS: u64 = 100;

/// Per-attempt loopback connect timeout (ms) during the readiness poll.
const READY_CONNECT_TIMEOUT_MS: u64 = 150;

/// Upper bound (ms) on the wait for a killed child to be reaped.
const STOP_WAIT_BOUND_MS: u64 = 2_000;

/// Poll interval (ms) while waiting for a killed child to be reaped.
const STOP_POLL_INTERVAL_MS: u64 = 25;

// ---------------------------------------------------------------------------
// Outcome vocabulary
// ---------------------------------------------------------------------------

/// The host-chosen port and per-instance bearer token of a running backend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBackendHandle {
    pub port: u16,
    pub token: String,
}

/// The backend's state in the served document — a CLOSED, ORDERED set of three.
///
/// Serialized `snake_case`; the frontend mirrors the wire strings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalBackendState {
    /// The backend is running on `port` with `token`.
    Running,
    /// The application declared a backend but its `high-risk.local-backend`
    /// consent is absent — no backend was started.
    ConsentRequired,
    /// The backend could not be started; `code` + `detail` say why.
    Failed,
}

impl LocalBackendState {
    /// Every state, in the plan's documented order (ordered exact set, 3).
    pub const ALL: [Self; 3] = [Self::Running, Self::ConsentRequired, Self::Failed];

    /// The wire string, kept beside the enum so a pin can assert it equals the
    /// serde derivation.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::ConsentRequired => "consent_required",
            Self::Failed => "failed",
        }
    }
}

/// Why a local backend could not be started — a CLOSED, ORDERED set of four
/// (never an [`InstalledAppRefusalCode`], never a `CapabilityRefusalCode`).
///
/// Serialized `snake_case`; reported in the `backend` document's `code`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalBackendRefusalCode {
    /// The declared entry is not a recorded file of the package / not a regular
    /// file inside the app folder.
    EntryMissing,
    /// The declaration is not pinned (a legacy record without `manifestSha256`,
    /// a folder app with no recorded declaration pin, or a damaged pin store).
    ManifestNotPinned,
    /// The declaration or the declared entry's bytes differ from the recorded
    /// pin.
    IntegrityMismatch,
    /// The process could not be spawned, exited before it was ready, or did not
    /// accept a loopback connection within [`LOCAL_BACKEND_READY_TIMEOUT_MS`].
    StartFailed,
}

impl LocalBackendRefusalCode {
    /// Every code, in the plan's documented order (ordered exact set, 4).
    pub const ALL: [Self; 4] = [
        Self::EntryMissing,
        Self::ManifestNotPinned,
        Self::IntegrityMismatch,
        Self::StartFailed,
    ];

    /// The wire string, kept beside the enum so a pin can assert it equals the
    /// serde derivation.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::EntryMissing => "entry_missing",
            Self::ManifestNotPinned => "manifest_not_pinned",
            Self::IntegrityMismatch => "integrity_mismatch",
            Self::StartFailed => "start_failed",
        }
    }
}

/// The `backend` object embedded in a declaring app's document config
/// (`__fredo-config.backend`) and `window.__FREDO_INSTALLED__.backend`.
///
/// Presence rule (G-413): `running` ⇒ `port` + `token` present, `code`/`detail`
/// absent; `consent_required` ⇒ all four optional keys absent; `failed` ⇒
/// `code` + `detail` present, `port`/`token` absent. An unset optional is an
/// ABSENT key, never `null`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBackendDocument {
    pub state: LocalBackendState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<LocalBackendRefusalCode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl LocalBackendDocument {
    /// The `running` document (port + token; no code, no detail).
    pub fn running(port: u16, token: impl Into<String>) -> Self {
        Self {
            state: LocalBackendState::Running,
            port: Some(port),
            token: Some(token.into()),
            code: None,
            detail: None,
        }
    }

    /// The `consent_required` document (state only — all four optional keys
    /// absent).
    pub fn consent_required() -> Self {
        Self {
            state: LocalBackendState::ConsentRequired,
            port: None,
            token: None,
            code: None,
            detail: None,
        }
    }

    /// The `failed` document (code + detail; no port, no token).
    pub fn failed(code: LocalBackendRefusalCode, detail: impl Into<String>) -> Self {
        Self {
            state: LocalBackendState::Failed,
            port: None,
            token: None,
            code: Some(code),
            detail: Some(detail.into()),
        }
    }
}

/// One application's start request — bundled so no entry point approaches
/// `clippy::too_many_arguments`.
///
/// `data_dir` is `<app_data_dir>` (the registry root and the sibling stores are
/// resolved from it); `app_dir` is the application's own folder
/// (`<install_root>/<id>` for a registry package, the app folder for a
/// folder-sourced app); `entry_relative` is the validated
/// `capabilities.localBackend.entry`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalBackendStartRequest {
    pub app_id: String,
    pub data_dir: PathBuf,
    pub source: PublishedAppSource,
    pub app_dir: PathBuf,
    pub entry_relative: String,
}

/// What the host should do for one application at open time — a pure plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LocalBackendPlan {
    /// The application did not declare `capabilities.localBackend`: nothing.
    NotDeclared,
    /// Declared, but `high-risk.local-backend` is not consented: open in the
    /// no-backend `consent_required` state.
    ConsentRequired,
    /// Declared and consented: launch (or reuse) the backend.
    Launch,
}

/// The pure start plan: a declaration without consent never launches, and a
/// non-declaring application is never touched.
pub fn plan_local_backend(declared: bool, consented: bool) -> LocalBackendPlan {
    if !declared {
        LocalBackendPlan::NotDeclared
    } else if !consented {
        LocalBackendPlan::ConsentRequired
    } else {
        LocalBackendPlan::Launch
    }
}

/// The result of [`LocalBackendManager::ensure_started`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LocalBackendOutcome {
    /// A backend is running (a reused or freshly started instance).
    Running { port: u16, token: String },
    /// No backend was started: the application lacks the consent.
    ConsentRequired,
    /// The backend could not be started; the app still opens without it.
    Failed {
        code: LocalBackendRefusalCode,
        detail: String,
    },
}

/// A start refusal: the refusal code plus a human-readable detail (never the
/// token).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalBackendFailure {
    pub code: LocalBackendRefusalCode,
    pub detail: String,
}

impl LocalBackendFailure {
    fn new(code: LocalBackendRefusalCode, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }
}

/// A launched backend: its child handle and the host-chosen port + token.
#[derive(Debug)]
pub struct SpawnedBackend {
    pub child: Child,
    pub handle: LocalBackendHandle,
}

/// The one entry the manager keeps per app id.
enum BackendEntry {
    Running {
        port: u16,
        token: String,
        child: Child,
    },
    NotRunning {
        document: LocalBackendDocument,
    },
}

// ---------------------------------------------------------------------------
// The manager
// ---------------------------------------------------------------------------

/// The host-owned owner of every local-backend instance, one per app id.
///
/// Managed as Tauri state (`app.manage(LocalBackendManager::default())`, ST-4)
/// and empty at boot — no startup work.
#[derive(Default)]
pub struct LocalBackendManager {
    entries: Mutex<BTreeMap<String, BackendEntry>>,
}

impl LocalBackendManager {
    /// Lock the instance map, recovering the guard from a poisoned mutex (a
    /// panicking holder must not wedge every later start/serve read).
    fn lock_entries(&self) -> MutexGuard<'_, BTreeMap<String, BackendEntry>> {
        self.entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Ensure at most one backend instance for `req.app_id`.
    ///
    /// Called from `installed_app_open` inside
    /// `tauri::async_runtime::spawn_blocking` when [`plan_local_backend`]
    /// returned [`LocalBackendPlan::Launch`]. Order:
    ///
    /// 1. **Reuse or replace** — a live child for the app id is reused (never a
    ///    second spawn); a dead child is reaped and replaced, and a stale
    ///    no-backend document is replaced.
    /// 2. **Verify the declaration pin** — registry:
    ///    [`store::verify_manifest_pin`] (`IntegrityMismatch` ⇒
    ///    `integrity_mismatch`, every other code including
    ///    `IntegrityRecordCorrupt` ⇒ `manifest_not_pinned`); folder: the
    ///    declaration bytes against [`verify_folder_declaration_pin`].
    /// 3. **Resolve the entry** — registry: the recorded file under
    ///    `<app_dir>/files/` (`recorded_file` + [`store::verify_file`] +
    ///    [`super::archive::join_under_root`]); folder: a regular file under
    ///    `<app_dir>/` (never a symlink, a directory or an absent file). An
    ///    unrecorded/non-regular entry is `entry_missing`.
    /// 4. **Spawn** — [`spawn_backend`]; on success the `Running` entry is
    ///    recorded, on failure the `NotRunning { failed }` document is recorded
    ///    and the failure returned (the app still opens — never wedged).
    pub fn ensure_started(
        &self,
        _app: &AppHandle,
        req: LocalBackendStartRequest,
    ) -> LocalBackendOutcome {
        self.ensure_started_inner(req)
    }

    /// The body of [`Self::ensure_started`], without the `AppHandle` (the
    /// handle is the caller's async-context seam; the manager needs no Tauri
    /// state to start an instance).
    fn ensure_started_inner(&self, req: LocalBackendStartRequest) -> LocalBackendOutcome {
        // (1) One instance per app id: reuse a live child, reap a dead one.
        let mut reused: Option<LocalBackendHandle> = None;
        let mut replace_entry = false;
        {
            let mut entries = self.lock_entries();
            match entries.get_mut(&req.app_id) {
                Some(BackendEntry::Running { port, token, child }) => match child.try_wait() {
                    Ok(None) => {
                        reused = Some(LocalBackendHandle {
                            port: *port,
                            token: token.clone(),
                        });
                    }
                    // `try_wait` reaped the dead child; the entry is replaced.
                    _ => replace_entry = true,
                },
                Some(BackendEntry::NotRunning { .. }) => replace_entry = true,
                None => {}
            }
            if replace_entry {
                entries.remove(&req.app_id);
            }
        }
        if let Some(handle) = reused {
            tracing::info!(
                target: scheme::TRACE_TARGET,
                "installed-app backend reused app_id={} port={}",
                req.app_id,
                handle.port
            );
            return LocalBackendOutcome::Running {
                port: handle.port,
                token: handle.token,
            };
        }

        // (2) Verify the declaration pin before resolving or launching anything.
        if let Err(failure) = verify_declaration_pin(&req) {
            return self.record_failed(&req.app_id, failure);
        }

        // (3) Resolve the entry to an absolute path inside the serve root.
        let resolved = match resolve_entry(&req) {
            Ok(resolved) => resolved,
            Err(failure) => return self.record_failed(&req.app_id, failure),
        };

        // (4) Launch, poll for readiness, and record the outcome.
        match spawn_backend(
            &req.data_dir,
            &req.app_id,
            &resolved.entry_absolute,
            &resolved.package_dir,
        ) {
            Ok(spawned) => {
                let port = spawned.handle.port;
                let token = spawned.handle.token.clone();
                {
                    let mut entries = self.lock_entries();
                    entries.insert(
                        req.app_id.clone(),
                        BackendEntry::Running {
                            port,
                            token: token.clone(),
                            child: spawned.child,
                        },
                    );
                }
                tracing::info!(
                    target: scheme::TRACE_TARGET,
                    "installed-app backend started app_id={} port={}",
                    req.app_id,
                    port
                );
                LocalBackendOutcome::Running { port, token }
            }
            Err(failure) => self.record_failed(&req.app_id, failure),
        }
    }

    /// Record the `failed` document for `app_id` and return the failure outcome.
    fn record_failed(&self, app_id: &str, failure: LocalBackendFailure) -> LocalBackendOutcome {
        let document = LocalBackendDocument::failed(failure.code, failure.detail.clone());
        {
            let mut entries = self.lock_entries();
            entries.insert(app_id.to_string(), BackendEntry::NotRunning { document });
        }
        tracing::warn!(
            target: scheme::TRACE_TARGET,
            "installed-app backend failed app_id={} code={} detail={}",
            app_id,
            failure.code.as_str(),
            failure.detail
        );
        LocalBackendOutcome::Failed {
            code: failure.code,
            detail: failure.detail,
        }
    }

    /// Record the no-backend `consent_required` document for `app_id` (R-1.3).
    ///
    /// A live instance, if one existed, is stopped first so the recorded state
    /// is never a stale running one. Idempotent.
    pub fn record_consent_required(&self, app_id: &str) {
        let previous = {
            let mut entries = self.lock_entries();
            entries.remove(app_id)
        };
        if let Some(BackendEntry::Running { mut child, .. }) = previous {
            if matches!(child.try_wait(), Ok(None)) {
                terminate_child(&mut child);
            }
        }
        {
            let mut entries = self.lock_entries();
            entries.insert(
                app_id.to_string(),
                BackendEntry::NotRunning {
                    document: LocalBackendDocument::consent_required(),
                },
            );
        }
        tracing::info!(
            target: scheme::TRACE_TARGET,
            "installed-app backend consent required app_id={app_id}"
        );
    }

    /// Stop one application's backend instance (idempotent).
    ///
    /// Returns whether a LIVE instance was stopped: a `NotRunning` entry (or a
    /// dead child) is removed without a kill and returns `false`.
    pub fn stop(&self, app_id: &str) -> bool {
        let entry = {
            let mut entries = self.lock_entries();
            entries.remove(app_id)
        };
        match entry {
            Some(BackendEntry::Running { mut child, .. }) => {
                let live = matches!(child.try_wait(), Ok(None));
                if live {
                    terminate_child(&mut child);
                }
                tracing::info!(
                    target: scheme::TRACE_TARGET,
                    "installed-app backend stopped app_id={app_id} live={live}"
                );
                live
            }
            Some(BackendEntry::NotRunning { .. }) => {
                tracing::info!(
                    target: scheme::TRACE_TARGET,
                    "installed-app backend cleared app_id={app_id}"
                );
                false
            }
            None => false,
        }
    }

    /// Stop every backend instance (the exit teardown path). Bounded per child
    /// and synchronous; no entry survives.
    pub fn stop_all(&self) {
        let entries = {
            let mut guard = self.lock_entries();
            std::mem::take(&mut *guard)
        };
        for (app_id, entry) in entries {
            if let BackendEntry::Running { mut child, .. } = entry {
                if matches!(child.try_wait(), Ok(None)) {
                    terminate_child(&mut child);
                }
                tracing::info!(
                    target: scheme::TRACE_TARGET,
                    "installed-app backend stopped on exit app_id={app_id}"
                );
            }
        }
    }

    /// The port of `app_id`'s live backend instance, reaping a dead child first;
    /// `None` when no instance is running.
    ///
    /// The scheme handler asks this per request to decide the per-document CSP.
    pub fn running_port(&self, app_id: &str) -> Option<u16> {
        let mut entries = self.lock_entries();
        let dead = match entries.get_mut(app_id) {
            Some(BackendEntry::Running { port, child, .. }) => match child.try_wait() {
                Ok(None) => return Some(*port),
                // `try_wait` reaped the dead child.
                _ => true,
            },
            _ => false,
        };
        if dead {
            entries.remove(app_id);
            tracing::info!(
                target: scheme::TRACE_TARGET,
                "installed-app backend reaped a dead child app_id={app_id}"
            );
        }
        None
    }

    /// The `backend` document to embed in a declaring app's served document:
    /// `running` (port + token), or the recorded `consent_required` / `failed`
    /// document. `None` for an application this manager has never seen — the
    /// scheme handler still asks the declaration (a declaring app with no
    /// manager entry yet is `consent_required` at first serve).
    pub fn document_for(&self, app_id: &str) -> Option<LocalBackendDocument> {
        let entries = self.lock_entries();
        match entries.get(app_id) {
            Some(BackendEntry::Running { port, token, .. }) => {
                Some(LocalBackendDocument::running(*port, token.clone()))
            }
            Some(BackendEntry::NotRunning { document }) => Some(document.clone()),
            None => None,
        }
    }
}

/// The `RunEvent::Exit` hook (synchronous, bounded): stop every backend
/// instance so no orphan survives Fredo's exit.
///
/// The manager is Tauri-managed in `lib.rs`'s setup; an exit that never managed
/// it has nothing to stop.
pub fn stop_all_on_exit(app: &AppHandle) {
    if let Some(manager) = app.try_state::<LocalBackendManager>() {
        manager.stop_all();
    }
}

// ---------------------------------------------------------------------------
// The start gates: pin verification and entry resolution
// ---------------------------------------------------------------------------

/// The resolved launch program and the package directory it reads from.
struct ResolvedEntry {
    /// The absolute path of the declared entry inside the package's serve root.
    entry_absolute: PathBuf,
    /// The package's own serve root (`<app_dir>/files` for a registry package,
    /// `<app_dir>` for a folder-sourced app).
    package_dir: PathBuf,
}

/// Verify the declaration pin of the request's source (R-2.5).
fn verify_declaration_pin(req: &LocalBackendStartRequest) -> Result<(), LocalBackendFailure> {
    match req.source {
        PublishedAppSource::Installed => store::verify_manifest_pin(&req.app_dir)
            .map_err(|error| map_pin_error(&req.app_id, error)),
        PublishedAppSource::AddonFolder => {
            let declaration_path = req.app_dir.join(PACKAGE_MANIFEST_FILENAME);
            let bytes = std::fs::read(&declaration_path).map_err(|error| {
                LocalBackendFailure::new(
                    LocalBackendRefusalCode::ManifestNotPinned,
                    format!(
                        "{app_id}: the declaration {} could not be read to verify its pin: \
                         {error}",
                        declaration_path.display(),
                        app_id = req.app_id
                    ),
                )
            })?;
            verify_folder_declaration_pin(&req.data_dir, &req.app_id, &bytes)
                .map_err(|error| map_pin_error(&req.app_id, error))
        }
    }
}

/// Map a declaration-pin refusal into the local-backend outcome vocabulary:
/// a digest mismatch is `integrity_mismatch`; every other code (an absent pin,
/// an unreadable record or a damaged pin store) is `manifest_not_pinned`.
fn map_pin_error(app_id: &str, error: InstalledAppError) -> LocalBackendFailure {
    let code = if error.code == InstalledAppRefusalCode::IntegrityMismatch {
        LocalBackendRefusalCode::IntegrityMismatch
    } else {
        LocalBackendRefusalCode::ManifestNotPinned
    };
    LocalBackendFailure::new(code, format!("{app_id}: {}", error.detail))
}

/// Resolve the declared entry to an absolute path inside the package's own
/// serve root, verifying its recorded pin for a registry package.
fn resolve_entry(req: &LocalBackendStartRequest) -> Result<ResolvedEntry, LocalBackendFailure> {
    match req.source {
        PublishedAppSource::Installed => resolve_registry_entry(req),
        PublishedAppSource::AddonFolder => resolve_folder_entry(req),
    }
}

/// Registry arm: the entry must be a recorded file under `<app_dir>/files/`
/// and its bytes must match the recorded pin.
fn resolve_registry_entry(req: &LocalBackendStartRequest) -> Result<ResolvedEntry, LocalBackendFailure> {
    let root = store::install_root(&req.data_dir);
    let app_dir = store::app_dir(&root, &req.app_id);
    let record = store::read_record(&app_dir).map_err(|error| {
        LocalBackendFailure::new(
            LocalBackendRefusalCode::ManifestNotPinned,
            format!(
                "{}: the install record could not be read: {}",
                req.app_id, error.detail
            ),
        )
    })?;

    let Some(recorded) = scheme::recorded_file(&record, &req.entry_relative) else {
        return Err(LocalBackendFailure::new(
            LocalBackendRefusalCode::EntryMissing,
            format!(
                "{}: the declared local-backend entry {} is not in the install record",
                req.app_id, req.entry_relative
            ),
        ));
    };

    let files_root = app_dir.join(INSTALLED_FILES_SUBDIR);
    let entry_absolute = super::archive::join_under_root(&files_root, &req.entry_relative)
        .map_err(|error| {
            LocalBackendFailure::new(
                LocalBackendRefusalCode::EntryMissing,
                format!(
                    "{}: the declared local-backend entry {} does not resolve inside the \
                     package: {}",
                    req.app_id, req.entry_relative, error.detail
                ),
            )
        })?;

    store::verify_file(&app_dir, recorded).map_err(|error| {
        let code = if error.code == InstalledAppRefusalCode::IntegrityMismatch {
            LocalBackendRefusalCode::IntegrityMismatch
        } else {
            LocalBackendRefusalCode::EntryMissing
        };
        LocalBackendFailure::new(
            code,
            format!(
                "{}: the declared local-backend entry {}: {}",
                req.app_id, req.entry_relative, error.detail
            ),
        )
    })?;

    ensure_regular_file(&entry_absolute, &req.app_id, &req.entry_relative)?;
    Ok(ResolvedEntry {
        entry_absolute,
        package_dir: files_root,
    })
}

/// Folder arm: the entry must be a regular file inside the app's own folder
/// (a symlink, a directory or an absent file is `entry_missing`).
fn resolve_folder_entry(req: &LocalBackendStartRequest) -> Result<ResolvedEntry, LocalBackendFailure> {
    let entry_absolute = super::archive::join_under_root(&req.app_dir, &req.entry_relative)
        .map_err(|error| {
            LocalBackendFailure::new(
                LocalBackendRefusalCode::EntryMissing,
                format!(
                    "{}: the declared local-backend entry {} does not resolve inside the app \
                     folder: {}",
                    req.app_id, req.entry_relative, error.detail
                ),
            )
        })?;
    ensure_regular_file(&entry_absolute, &req.app_id, &req.entry_relative)?;
    Ok(ResolvedEntry {
        entry_absolute,
        package_dir: req.app_dir.clone(),
    })
}

/// The resolved entry must be a REGULAR file: `symlink_metadata` does not follow
/// links, so a symlink's own type (never `is_file`) is what is judged — and a
/// directory or an absent file fails the same way.
fn ensure_regular_file(
    entry_absolute: &Path,
    app_id: &str,
    entry_relative: &str,
) -> Result<(), LocalBackendFailure> {
    match std::fs::symlink_metadata(entry_absolute) {
        Ok(metadata) if metadata.file_type().is_file() => Ok(()),
        _ => Err(LocalBackendFailure::new(
            LocalBackendRefusalCode::EntryMissing,
            format!(
                "{app_id}: the declared local-backend entry {entry_relative} is not a regular \
                 file in the package"
            ),
        )),
    }
}

// ---------------------------------------------------------------------------
// Spawn, readiness and stop primitives
// ---------------------------------------------------------------------------

/// Launch the declared entry directly, by its resolved absolute path, with the
/// host-chosen loopback port, the fresh per-instance token and the per-app data
/// directory, then poll for readiness up to [`LOCAL_BACKEND_READY_TIMEOUT_MS`].
///
/// The program is the resolved absolute path inside the package's own serve
/// root — never a bare name, never a shell, never a command string, no `PATH`
/// lookup. `stdin`/`stdout`/`stderr` are null (the backend talks to the app's
/// document over loopback, never to the host's console).
pub fn spawn_backend(
    data_dir: &Path,
    app_id: &str,
    entry_absolute: &Path,
    package_dir: &Path,
) -> Result<SpawnedBackend, LocalBackendFailure> {
    spawn_backend_with_timeout(
        data_dir,
        app_id,
        entry_absolute,
        package_dir,
        Duration::from_millis(LOCAL_BACKEND_READY_TIMEOUT_MS),
    )
}

/// [`spawn_backend`] with an injectable readiness budget (the unit pins take a
/// short budget instead of the 8 s contract timeout).
fn spawn_backend_with_timeout(
    data_dir: &Path,
    app_id: &str,
    entry_absolute: &Path,
    package_dir: &Path,
    ready_timeout: Duration,
) -> Result<SpawnedBackend, LocalBackendFailure> {
    let port = allocate_loopback_port().map_err(|error| {
        LocalBackendFailure::new(
            LocalBackendRefusalCode::StartFailed,
            format!("{app_id}: could not allocate a loopback port: {error}"),
        )
    })?;
    let token = generate_token();
    let per_app_data_dir = data_dir.join(LOCAL_BACKEND_DATA_SUBDIR).join(app_id);
    std::fs::create_dir_all(&per_app_data_dir).map_err(|error| {
        LocalBackendFailure::new(
            LocalBackendRefusalCode::StartFailed,
            format!(
                "{app_id}: could not create the backend data directory {}: {error}",
                per_app_data_dir.display()
            ),
        )
    })?;

    // The launch program is the resolved absolute path (`entry_absolute`),
    // never a bare name and never a shell.
    let mut command = std::process::Command::new(entry_absolute);
    command
        .current_dir(&per_app_data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for (key, value) in backend_environment(port, &token, &per_app_data_dir, package_dir) {
        command.env(key, value);
    }
    let mut child = command.spawn().map_err(|error| {
        LocalBackendFailure::new(
            LocalBackendRefusalCode::StartFailed,
            format!(
                "{app_id}: could not launch {}: {error}",
                entry_absolute.display()
            ),
        )
    })?;

    wait_until_ready(&mut child, port, ready_timeout)?;
    Ok(SpawnedBackend {
        child,
        handle: LocalBackendHandle { port, token },
    })
}

/// The EXACT environment set handed to a backend process: the port, the
/// per-instance bearer token, the per-app data directory (its `current_dir`)
/// and the package directory it reads its own files from. The token appears
/// here and in the declaring app's document only — never in a log line.
fn backend_environment(
    port: u16,
    token: &str,
    per_app_data_dir: &Path,
    package_dir: &Path,
) -> [(&'static str, String); 4] {
    [
        (LOCAL_BACKEND_PORT_ENV, port.to_string()),
        (LOCAL_BACKEND_TOKEN_ENV, token.to_string()),
        (
            LOCAL_BACKEND_DATA_DIR_ENV,
            per_app_data_dir.to_string_lossy().into_owned(),
        ),
        (
            LOCAL_BACKEND_PACKAGE_DIR_ENV,
            package_dir.to_string_lossy().into_owned(),
        ),
    ]
}

/// A fresh per-instance bearer token: `Uuid::new_v4()` (122 random bits,
/// 36-character simple string).
fn generate_token() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Bind an ephemeral port on loopback ONLY (`127.0.0.1:0`), read the port the
/// OS chose, and release the listener so the backend can bind it (R-2.1).
fn allocate_loopback_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    drop(listener);
    Ok(port)
}

/// Poll for the backend's readiness: a loopback connection on `port` succeeds
/// within `ready_timeout`, or the child exits early, or the budget elapses.
///
/// An early exit is reaped by `try_wait` and reported as `start_failed`; an
/// expired budget kills the child's process tree, waits (bounded) and is
/// reported as `start_failed`.
fn wait_until_ready(
    child: &mut Child,
    port: u16,
    ready_timeout: Duration,
) -> Result<(), LocalBackendFailure> {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let connect_timeout = Duration::from_millis(READY_CONNECT_TIMEOUT_MS);
    let deadline = Instant::now() + ready_timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                // `try_wait` reaped the early-exited child — no zombie.
                return Err(LocalBackendFailure::new(
                    LocalBackendRefusalCode::StartFailed,
                    format!("the local backend exited before it was ready ({status})"),
                ));
            }
            Ok(None) => {}
            Err(error) => {
                terminate_child(child);
                return Err(LocalBackendFailure::new(
                    LocalBackendRefusalCode::StartFailed,
                    format!("could not read the local backend's exit state: {error}"),
                ));
            }
        }
        if TcpStream::connect_timeout(&address, connect_timeout).is_ok() {
            return Ok(());
        }
        if Instant::now() >= deadline {
            terminate_child(child);
            return Err(LocalBackendFailure::new(
                LocalBackendRefusalCode::StartFailed,
                format!(
                    "the local backend did not accept a loopback connection on port {port} \
                     within {} ms",
                    ready_timeout.as_millis()
                ),
            ));
        }
        std::thread::sleep(Duration::from_millis(READY_POLL_INTERVAL_MS));
    }
}

/// Stop one child and its descendants: a tree kill on Windows (`taskkill /T /F`
/// against the child's pid), a direct kill elsewhere; then a BOUNDED wait for
/// the child to be reaped. A child that never dies cannot wedge the caller.
fn terminate_child(child: &mut Child) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("taskkill")
            .args(["/T", "/F", "/PID", &child.id().to_string()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = child.kill();
    }

    let deadline = Instant::now() + Duration::from_millis(STOP_WAIT_BOUND_MS);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return;
                }
                std::thread::sleep(Duration::from_millis(STOP_POLL_INTERVAL_MS));
            }
            Err(_) => return,
        }
    }
}

// ---------------------------------------------------------------------------
// The folder declaration-pin store (R-2.5, folder half)
// ---------------------------------------------------------------------------

/// `<app_data_dir>/installed-apps-declaration-pins.json` — the host-owned
/// document. Deliberately a SIBLING of `<app_data_dir>/installed-apps/`.
fn declaration_pins_path(data_dir: &Path) -> PathBuf {
    data_dir.join(DECLARATION_PINS_FILENAME)
}

/// The declaration-pin store as stored on disk:
/// `{ "version": 1, "pins": { "<id>": "<sha256 hex>" } }`.
///
/// `deny_unknown_fields`: an unknown key is a parse failure, so the whole
/// document reads as *no pins* (fail closed) rather than being partially
/// trusted. `BTreeMap` keeps the serialized keys sorted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DeclarationPinsDocument {
    version: u32,
    #[serde(default)]
    pins: BTreeMap<String, String>,
}

/// Read the pin map. FAIL-CLOSED: a missing file, unparseable bytes, an unknown
/// version or an unknown key all read as *no pins* — a damaged store therefore
/// makes a consent-holding folder app's declaration read fail closed
/// (`manifest_not_pinned` at start). Never errors.
fn read_declaration_pins(data_dir: &Path) -> BTreeMap<String, String> {
    let path = declaration_pins_path(data_dir);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            if error.kind() != std::io::ErrorKind::NotFound {
                tracing::warn!(
                    target: scheme::TRACE_TARGET,
                    "the declaration-pin store at {} could not be read, so no pins are \
                     recorded: {error}",
                    path.display()
                );
            }
            return BTreeMap::new();
        }
    };

    let document: DeclarationPinsDocument = match serde_json::from_slice(&bytes) {
        Ok(document) => document,
        Err(error) => {
            tracing::warn!(
                target: scheme::TRACE_TARGET,
                "the declaration-pin store at {} is not readable, so no pins are recorded: \
                 {error}",
                path.display()
            );
            return BTreeMap::new();
        }
    };

    if document.version != DECLARATION_PINS_VERSION {
        tracing::warn!(
            target: scheme::TRACE_TARGET,
            "the declaration-pin store at {} declares version {}, which this Fredo does not \
             implement (it writes version {}); no pins are recorded",
            path.display(),
            document.version,
            DECLARATION_PINS_VERSION
        );
        return BTreeMap::new();
    }

    document.pins
}

/// Write the pin document atomically: a same-directory temporary file, then a
/// rename. A failed rename removes the temporary file and leaves the previous
/// document untouched.
fn write_declaration_pins(
    data_dir: &Path,
    pins: &BTreeMap<String, String>,
) -> InstalledAppResult<()> {
    let document = DeclarationPinsDocument {
        version: DECLARATION_PINS_VERSION,
        pins: pins.clone(),
    };

    std::fs::create_dir_all(data_dir)
        .map_err(|error| InstalledAppError::io(&format!("creating {}", data_dir.display()), &error))?;

    let path = declaration_pins_path(data_dir);
    let tmp = data_dir.join(format!(
        "{DECLARATION_PINS_FILENAME}.{}.tmp",
        std::process::id()
    ));
    let bytes = serde_json::to_vec_pretty(&document).map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("serializing the declaration-pin store: {error}"),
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

/// Record the SHA-256 hex digest of a folder-sourced app's declaration bytes
/// (its `fredo-app.json`) at consent grant time (R-2.5, folder half).
pub fn record_folder_declaration_pin(
    data_dir: &Path,
    app_id: &str,
    sha256_hex: &str,
) -> InstalledAppResult<()> {
    let mut pins = read_declaration_pins(data_dir);
    pins.insert(app_id.to_string(), sha256_hex.to_string());
    write_declaration_pins(data_dir, &pins)?;
    tracing::info!(
        target: scheme::TRACE_TARGET,
        "installed-app folder declaration pin recorded app_id={app_id}"
    );
    Ok(())
}

/// Drop a folder-sourced app's recorded declaration pin (consent revoke).
///
/// Idempotent: dropping an id that has no pin records nothing and rewrites
/// nothing.
pub fn drop_folder_declaration_pin(data_dir: &Path, app_id: &str) -> InstalledAppResult<()> {
    let mut pins = read_declaration_pins(data_dir);
    if pins.remove(app_id).is_none() {
        return Ok(());
    }
    write_declaration_pins(data_dir, &pins)?;
    tracing::info!(
        target: scheme::TRACE_TARGET,
        "installed-app folder declaration pin dropped app_id={app_id}"
    );
    Ok(())
}

/// The recorded declaration pin for a folder-sourced app, if any.
///
/// A missing, corrupt, unknown-version or unknown-key store reads as NO pins
/// (fail closed).
pub fn folder_declaration_pin(data_dir: &Path, app_id: &str) -> Option<String> {
    read_declaration_pins(data_dir).remove(app_id)
}

/// Verify a folder-sourced app's declaration bytes against its recorded pin.
///
/// Requires the pin to be present AND equal:
/// * an absent pin (no grant recorded, or a damaged store) ⇒
///   [`InstalledAppRefusalCode::IntegrityRecordCorrupt`] — the local-backend
///   start gate maps it to `manifest_not_pinned`;
/// * a digest mismatch ⇒ [`InstalledAppRefusalCode::IntegrityMismatch`].
pub fn verify_folder_declaration_pin(
    data_dir: &Path,
    app_id: &str,
    declaration_bytes: &[u8],
) -> InstalledAppResult<()> {
    let Some(pinned) = folder_declaration_pin(data_dir, app_id) else {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IntegrityRecordCorrupt,
            format!(
                "{app_id} carries no recorded declaration pin; its folder declaration is not \
                 pinned"
            ),
        ));
    };
    let actual = store::sha256_hex(declaration_bytes);
    if actual != pinned {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::IntegrityMismatch,
            format!(
                "{app_id}'s declaration changed since its pin was recorded: recorded {pinned}, \
                 found {actual}"
            ),
        ));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Unit pins
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::super::{INSTALLED_MANIFEST_FILENAME, INSTALLED_RECORD_FILENAME};
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    // ── fixtures ──────────────────────────────────────────────────────────────

    /// A unique app id per test so a shared temp directory can never collide.
    fn unique_id(prefix: &str) -> String {
        static COUNTER: AtomicUsize = AtomicUsize::new(0);
        format!("qa3504-{prefix}-{}", COUNTER.fetch_add(1, Ordering::SeqCst))
    }

    fn file_record(relative: &str, bytes: &[u8]) -> store::InstalledFileRecord {
        store::InstalledFileRecord {
            path: relative.to_string(),
            sha256: store::sha256_hex(bytes),
            bytes: bytes.len() as u64,
        }
    }

    /// Seed a registry install directory `<data_dir>/installed-apps/<id>/` with
    /// the given manifest bytes, record pin, recorded files and on-disk payloads.
    fn seed_registry_app(
        data_dir: &Path,
        app_id: &str,
        manifest_bytes: &[u8],
        manifest_sha256: Option<String>,
        recorded_files: &[store::InstalledFileRecord],
        on_disk: &[(&str, &[u8])],
    ) -> PathBuf {
        let root = store::install_root(data_dir);
        let app_dir = store::app_dir(&root, app_id);
        let files_root = app_dir.join(INSTALLED_FILES_SUBDIR);
        std::fs::create_dir_all(&files_root).expect("create files dir");
        std::fs::write(app_dir.join(INSTALLED_MANIFEST_FILENAME), manifest_bytes)
            .expect("write manifest");
        for (relative, bytes) in on_disk {
            let path = files_root.join(relative);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).expect("create payload parent");
            }
            std::fs::write(&path, bytes).expect("write payload");
        }
        let record = store::InstalledAppRecord {
            id: app_id.to_string(),
            version: "1.0.0".to_string(),
            manifest_version: 4,
            engines_fredo: ">=0.0.0".to_string(),
            entry_document: "index.html".to_string(),
            entry_module: "main.js".to_string(),
            installed_at: "2026-01-01T00:00:00Z".to_string(),
            aggregate_sha256: String::new(),
            manifest_sha256,
            files: recorded_files.to_vec(),
            description: None,
            display_name: None,
        };
        std::fs::write(
            app_dir.join(INSTALLED_RECORD_FILENAME),
            serde_json::to_vec(&record).expect("serialize record"),
        )
        .expect("write record");
        app_dir
    }

    /// Seed a folder-sourced app: its declaration bytes plus an optional entry.
    fn seed_folder_app(app_dir: &Path, declaration_bytes: &[u8], entry: Option<(&str, &[u8])>) {
        std::fs::create_dir_all(app_dir).expect("create folder app");
        std::fs::write(app_dir.join(PACKAGE_MANIFEST_FILENAME), declaration_bytes)
            .expect("write declaration");
        if let Some((relative, bytes)) = entry {
            let path = app_dir.join(relative);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).expect("create entry parent");
            }
            std::fs::write(&path, bytes).expect("write entry");
        }
    }

    fn registry_request(data_dir: &Path, app_id: &str, entry_relative: &str) -> LocalBackendStartRequest {
        let root = store::install_root(data_dir);
        LocalBackendStartRequest {
            app_id: app_id.to_string(),
            data_dir: data_dir.to_path_buf(),
            source: PublishedAppSource::Installed,
            app_dir: store::app_dir(&root, app_id),
            entry_relative: entry_relative.to_string(),
        }
    }

    fn folder_request(data_dir: &Path, app_id: &str, app_dir: &Path, entry_relative: &str) -> LocalBackendStartRequest {
        LocalBackendStartRequest {
            app_id: app_id.to_string(),
            data_dir: data_dir.to_path_buf(),
            source: PublishedAppSource::AddonFolder,
            app_dir: app_dir.to_path_buf(),
            entry_relative: entry_relative.to_string(),
        }
    }

    #[cfg(target_os = "windows")]
    fn system_program(name: &str) -> PathBuf {
        let root = std::env::var_os("SystemRoot")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("C:\\Windows"));
        let path = root.join("System32").join(name);
        assert!(
            path.is_file(),
            "expected the Windows system program at {}",
            path.display()
        );
        path
    }

    /// Spawn a real, long-lived, non-listening child for the lifecycle pins.
    #[cfg(target_os = "windows")]
    fn spawn_live_child() -> Child {
        let child = std::process::Command::new(system_program("ping.exe"))
            .args(["-n", "20", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn the live test child");
        child
    }

    /// Wait until the child has exited (bounded), reaping it via `try_wait`.
    #[cfg(target_os = "windows")]
    fn wait_for_exit(child: &mut Child) {
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            match child.try_wait() {
                Ok(Some(_)) => return,
                Ok(None) if Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(20));
                }
                Ok(None) => panic!("the test child did not exit within 5 s"),
                Err(error) => panic!("try_wait failed: {error}"),
            }
        }
    }

    // ── plan truth table ──────────────────────────────────────────────────────

    #[test]
    fn plan_local_backend_truth_table() {
        assert_eq!(plan_local_backend(false, false), LocalBackendPlan::NotDeclared);
        assert_eq!(
            plan_local_backend(false, true),
            LocalBackendPlan::NotDeclared,
            "a non-declaring app is never launched, even with a stray grant"
        );
        assert_eq!(
            plan_local_backend(true, false),
            LocalBackendPlan::ConsentRequired
        );
        assert_eq!(plan_local_backend(true, true), LocalBackendPlan::Launch);
    }

    // ── ordered exact sets and wire strings ───────────────────────────────────

    #[test]
    fn the_local_backend_state_set_is_the_ordered_exact_three() {
        let expected = [
            (LocalBackendState::Running, "running"),
            (LocalBackendState::ConsentRequired, "consent_required"),
            (LocalBackendState::Failed, "failed"),
        ];
        assert_eq!(LocalBackendState::ALL.len(), 3);
        let actual: Vec<(&str, String)> = LocalBackendState::ALL
            .iter()
            .map(|state| {
                (
                    state.as_str(),
                    serde_json::to_string(state).expect("serialize state"),
                )
            })
            .collect();
        for (index, (state, wire)) in expected.iter().enumerate() {
            assert_eq!(
                LocalBackendState::ALL[index].as_str(),
                state.as_str(),
                "state {index} must be {state:?} in the ordered exact set"
            );
            assert_eq!(
                actual[index].1,
                format!("\"{wire}\""),
                "the serde wire string must agree with as_str() for {state:?}"
            );
        }
    }

    #[test]
    fn the_local_backend_refusal_code_set_is_the_ordered_exact_four() {
        let expected = [
            (LocalBackendRefusalCode::EntryMissing, "entry_missing"),
            (LocalBackendRefusalCode::ManifestNotPinned, "manifest_not_pinned"),
            (LocalBackendRefusalCode::IntegrityMismatch, "integrity_mismatch"),
            (LocalBackendRefusalCode::StartFailed, "start_failed"),
        ];
        assert_eq!(LocalBackendRefusalCode::ALL.len(), 4);
        for (index, (code, wire)) in expected.iter().enumerate() {
            assert_eq!(
                LocalBackendRefusalCode::ALL[index], *code,
                "code {index} must be {code:?} in the ordered exact set"
            );
            assert_eq!(code.as_str(), *wire);
            assert_eq!(
                serde_json::to_string(code).expect("serialize code"),
                format!("\"{wire}\""),
                "the serde wire string must agree with as_str() for {code:?}"
            );
        }
    }

    // ── document serialization (presence rule, G-413) ─────────────────────────

    #[test]
    fn the_running_document_carries_port_and_token_and_no_code_or_detail() {
        let value = serde_json::to_value(LocalBackendDocument::running(42421, "tok-1"))
            .expect("serialize running document");
        let object = value.as_object().expect("object");
        assert_eq!(
            object.keys().map(String::as_str).collect::<Vec<_>>(),
            vec!["port", "state", "token"],
            "running carries exactly state + port + token: {value}"
        );
        assert_eq!(object.get("state").and_then(|v| v.as_str()), Some("running"));
        assert_eq!(object.get("port").and_then(|v| v.as_u64()), Some(42421));
        assert_eq!(object.get("token").and_then(|v| v.as_str()), Some("tok-1"));
        assert!(!object.contains_key("code"), "code must be an ABSENT key");
        assert!(!object.contains_key("detail"), "detail must be an ABSENT key");
    }

    #[test]
    fn the_consent_required_document_carries_only_its_state() {
        let value = serde_json::to_value(LocalBackendDocument::consent_required())
            .expect("serialize consent_required document");
        let object = value.as_object().expect("object");
        assert_eq!(
            object.keys().map(String::as_str).collect::<Vec<_>>(),
            vec!["state"],
            "consent_required carries state only: {value}"
        );
        assert_eq!(
            object.get("state").and_then(|v| v.as_str()),
            Some("consent_required")
        );
    }

    #[test]
    fn the_failed_document_carries_code_and_detail_and_no_port_or_token() {
        let value = serde_json::to_value(LocalBackendDocument::failed(
            LocalBackendRefusalCode::StartFailed,
            "it did not start",
        ))
        .expect("serialize failed document");
        let object = value.as_object().expect("object");
        assert_eq!(
            object.keys().map(String::as_str).collect::<Vec<_>>(),
            vec!["code", "detail", "state"],
            "failed carries exactly state + code + detail: {value}"
        );
        assert_eq!(object.get("state").and_then(|v| v.as_str()), Some("failed"));
        assert_eq!(
            object.get("code").and_then(|v| v.as_str()),
            Some("start_failed")
        );
        assert_eq!(
            object.get("detail").and_then(|v| v.as_str()),
            Some("it did not start")
        );
        assert!(!object.contains_key("port"), "port must be an ABSENT key");
        assert!(!object.contains_key("token"), "token must be an ABSENT key");
    }

    // ── constants ─────────────────────────────────────────────────────────────

    #[test]
    fn the_contract_constants_are_the_plans_values() {
        assert_eq!(LOCAL_BACKEND_READY_TIMEOUT_MS, 8_000);
        assert_eq!(LOCAL_BACKEND_DATA_SUBDIR, "installed-apps-backend-data");
        assert_eq!(DECLARATION_PINS_FILENAME, "installed-apps-declaration-pins.json");
        assert_eq!(DECLARATION_PINS_VERSION, 1);
        assert_eq!(LOCAL_BACKEND_PORT_ENV, "FREDO_LOCAL_BACKEND_PORT");
        assert_eq!(LOCAL_BACKEND_TOKEN_ENV, "FREDO_LOCAL_BACKEND_TOKEN");
        assert_eq!(LOCAL_BACKEND_DATA_DIR_ENV, "FREDO_LOCAL_BACKEND_DATA_DIR");
        assert_eq!(LOCAL_BACKEND_PACKAGE_DIR_ENV, "FREDO_LOCAL_BACKEND_PACKAGE_DIR");
        assert_eq!(LOCAL_BACKEND_TOKEN_HEADER, "Authorization");
    }

    // ── the spawn contract: env set, port, token ──────────────────────────────

    #[test]
    fn the_backend_environment_is_the_exact_four_variable_set() {
        let data_dir = Path::new(r"C:\data\app");
        let per_app = data_dir.join(LOCAL_BACKEND_DATA_SUBDIR).join("qa3504-env");
        let package = Path::new(r"C:\data\app\installed-apps\qa3504-env\files");
        let env = backend_environment(54321, "token-value", &per_app, package);
        let keys: Vec<&str> = env.iter().map(|(key, _)| *key).collect();
        assert_eq!(
            keys,
            vec![
                "FREDO_LOCAL_BACKEND_PORT",
                "FREDO_LOCAL_BACKEND_TOKEN",
                "FREDO_LOCAL_BACKEND_DATA_DIR",
                "FREDO_LOCAL_BACKEND_PACKAGE_DIR",
            ],
            "the env set is exactly the four contract variables, in order"
        );
        assert_eq!(env[0].1, "54321");
        assert_eq!(env[1].1, "token-value");
        assert_eq!(env[2].1, per_app.to_string_lossy());
        assert_eq!(env[3].1, package.to_string_lossy());
    }

    #[test]
    fn the_loopback_port_is_ephemeral_and_bound_to_127_0_0_1_only() {
        let port = allocate_loopback_port().expect("allocate a loopback port");
        assert_ne!(port, 0, "the OS chose a concrete ephemeral port");
        // The listener was released: the backend can bind the same port, on
        // loopback. Re-binding proves the allocation really was on 127.0.0.1.
        let rebind = TcpListener::bind(("127.0.0.1", port));
        assert!(
            rebind.is_ok(),
            "the allocated port {port} must be free on 127.0.0.1 after allocation: {:?}",
            rebind.err()
        );
        // The product source binds loopback-only ephemeral, exactly once.
        let source = include_str!("local_backend.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        assert_eq!(
            product.matches("TcpListener::bind(\"127.0.0.1:0\")").count(),
            1,
            "the port allocation must bind 127.0.0.1:0 exactly once"
        );
    }

    #[test]
    fn the_token_is_a_fresh_uuid_v4_simple_string_with_122_random_bits() {
        let first = generate_token();
        let second = generate_token();
        assert_ne!(first, second, "every instance gets a fresh token");
        assert_eq!(first.len(), 36, "a UUID simple string is 36 characters");
        let parsed = uuid::Uuid::parse_str(&first).expect("the token parses as a UUID");
        assert_eq!(parsed.get_version_num(), 4, "the token is a v4 UUID (122 random bits)");
        assert_eq!(
            parsed.get_variant(),
            uuid::Variant::RFC4122,
            "the variant bits are the RFC 4122 form"
        );
        // The token is not a literal: two independent generations differ.
        assert!(
            !first.chars().all(|c| c.is_ascii_digit()),
            "the token is not a fixed numeric literal"
        );
    }

    #[test]
    fn spawn_backend_creates_the_per_app_data_dir_and_refuses_a_missing_program() {
        let data = tempfile::tempdir().expect("tempdir");
        let app_id = "qa3504-unit-missing-program";
        let package_dir = data.path().join("package");
        std::fs::create_dir_all(&package_dir).expect("package dir");
        let missing = data.path().join("no-such-backend-entry.exe");
        let failure = spawn_backend(data.path(), app_id, &missing, &package_dir)
            .expect_err("a missing program must not start");
        assert_eq!(failure.code, LocalBackendRefusalCode::StartFailed);
        assert!(
            failure.detail.contains("could not launch"),
            "the failure names the launch: {}",
            failure.detail
        );
        let per_app = data
            .path()
            .join(LOCAL_BACKEND_DATA_SUBDIR)
            .join(app_id);
        assert!(
            per_app.is_dir(),
            "the per-app data directory must be created at {}",
            per_app.display()
        );
    }

    // ── readiness: early exit and timeout ─────────────────────────────────────

    #[cfg(target_os = "windows")]
    #[test]
    fn wait_until_ready_reports_an_early_exit_as_start_failed_and_reaps_the_child() {
        // whoami prints and exits immediately: the backend exits before ready.
        let mut child = std::process::Command::new(system_program("whoami.exe"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn whoami");
        let port = allocate_loopback_port().expect("allocate a port");
        let started = Instant::now();
        let failure = wait_until_ready(&mut child, port, Duration::from_secs(5))
            .expect_err("an early-exited child must not become ready");
        assert_eq!(failure.code, LocalBackendRefusalCode::StartFailed);
        assert!(
            failure.detail.contains("exited before it was ready"),
            "the detail names the early exit: {}",
            failure.detail
        );
        assert!(
            started.elapsed() < Duration::from_secs(4),
            "the early exit is observed on the poll, not after the budget"
        );
        // try_wait already reaped the child — a second read still yields the
        // exit status (no zombie left behind).
        assert!(
            matches!(child.try_wait(), Ok(Some(_))),
            "the early-exited child must be reaped"
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn wait_until_ready_times_out_with_start_failed_and_kills_the_hung_child() {
        // ping stays alive ~19 s and binds nothing: the readiness budget expires.
        let mut child = std::process::Command::new(system_program("ping.exe"))
            .args(["-n", "20", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn ping");
        let port = allocate_loopback_port().expect("allocate a port");
        let started = Instant::now();
        let failure = wait_until_ready(&mut child, port, Duration::from_millis(300))
            .expect_err("a backend that never accepts must time out");
        assert_eq!(failure.code, LocalBackendRefusalCode::StartFailed);
        assert!(
            failure.detail.contains("did not accept a loopback connection"),
            "the detail names the readiness timeout: {}",
            failure.detail
        );
        let elapsed = started.elapsed();
        assert!(
            elapsed >= Duration::from_millis(300),
            "the wait honours the budget (elapsed {elapsed:?})"
        );
        assert!(
            elapsed < Duration::from_secs(5),
            "the wait is bounded by the budget, not by the child's lifetime (elapsed {elapsed:?})"
        );
        // The hung child was killed and reaped by terminate_child.
        assert!(
            matches!(child.try_wait(), Ok(Some(_))),
            "the timed-out child must be killed and reaped, not orphaned"
        );
    }

    // ── manager: reuse, dead-child reap, pin gates, entry resolution ──────────

    #[cfg(target_os = "windows")]
    #[test]
    fn ensure_started_reuses_a_live_instance_and_never_spawns_a_second_one() {
        let manager = LocalBackendManager::default();
        let data = tempfile::tempdir().expect("tempdir");
        let app_id = "qa3504-unit-reuse";
        let child = spawn_live_child();
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                app_id.to_string(),
                BackendEntry::Running {
                    port: 42424,
                    token: "reused-token".to_string(),
                    child,
                },
            );
        }

        // The request names an app that has NO install directory: if the reuse
        // short-circuit did not run, the pin gate would fail it.
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            app_id,
            "backend/server.exe",
        ));
        assert_eq!(
            outcome,
            LocalBackendOutcome::Running {
                port: 42424,
                token: "reused-token".to_string(),
            },
            "a live instance is reused, not replaced"
        );
        assert_eq!(manager.running_port(app_id), Some(42424));
        assert_eq!(
            manager.document_for(app_id),
            Some(LocalBackendDocument::running(42424, "reused-token"))
        );

        // Stop kills the one live child and removes the entry.
        assert!(manager.stop(app_id), "stopping a live instance reports true");
        assert_eq!(manager.running_port(app_id), None);
        assert_eq!(manager.document_for(app_id), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn ensure_started_reaps_a_dead_child_and_replaces_its_entry() {
        let manager = LocalBackendManager::default();
        let data = tempfile::tempdir().expect("tempdir");
        let app_id = "qa3504-unit-dead-child";
        let mut child = std::process::Command::new(system_program("whoami.exe"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn whoami");
        wait_for_exit(&mut child);
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                app_id.to_string(),
                BackendEntry::Running {
                    port: 42425,
                    token: "dead-token".to_string(),
                    child,
                },
            );
        }
        assert_eq!(
            manager.running_port(app_id),
            None,
            "a dead child is reaped and never reported as a running port"
        );

        // Re-insert a dead child and prove ensure_started does NOT reuse it: the
        // request is unpinned, so it must reach the pin gate and fail there.
        let mut child = std::process::Command::new(system_program("whoami.exe"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn whoami");
        wait_for_exit(&mut child);
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                app_id.to_string(),
                BackendEntry::Running {
                    port: 42426,
                    token: "dead-token-2".to_string(),
                    child,
                },
            );
        }
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            app_id,
            "backend/server.exe",
        ));
        match outcome {
            LocalBackendOutcome::Failed { code, .. } => {
                assert_eq!(code, LocalBackendRefusalCode::ManifestNotPinned);
            }
            other => panic!("a dead child must be replaced, not reused: {other:?}"),
        }
        let document = manager
            .document_for(app_id)
            .expect("the failed document must be recorded");
        assert_eq!(
            document.state,
            LocalBackendState::Failed,
            "the dead Running entry was replaced by the NotRunning failed document"
        );
        assert_eq!(document.code, Some(LocalBackendRefusalCode::ManifestNotPinned));
        assert!(
            document.detail.as_deref().is_some_and(|detail| !detail.is_empty()),
            "the failed document carries a non-empty detail"
        );
        assert_eq!(manager.running_port(app_id), None);
    }

    #[test]
    fn ensure_started_verifies_the_registry_manifest_pin_and_maps_each_refusal() {
        let data = tempfile::tempdir().expect("tempdir");
        let manifest_bytes = br#"{"manifestVersion":4,"id":"qa3504-pin"}"#;
        let entry_bytes = b"the declared backend bytes";

        // (a) a legacy record (no manifestSha256) → manifest_not_pinned.
        let legacy_id = unique_id("pin-legacy");
        seed_registry_app(
            data.path(),
            &legacy_id,
            manifest_bytes,
            None,
            &[file_record("backend/server.exe", entry_bytes)],
            &[("backend/server.exe", entry_bytes)],
        );
        let manager = LocalBackendManager::default();
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            &legacy_id,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::ManifestNotPinned,
                    ..
                }
            ),
            "a legacy record must be refused manifest_not_pinned: {outcome:?}"
        );

        // (b) a record whose pin differs from the manifest bytes → integrity_mismatch.
        let tampered_id = unique_id("pin-mismatch");
        seed_registry_app(
            data.path(),
            &tampered_id,
            manifest_bytes,
            Some(store::sha256_hex(b"a different manifest")),
            &[file_record("backend/server.exe", entry_bytes)],
            &[("backend/server.exe", entry_bytes)],
        );
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            &tampered_id,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::IntegrityMismatch,
                    ..
                }
            ),
            "a mismatched manifest pin must be integrity_mismatch: {outcome:?}"
        );

        // (c) a valid manifest pin but no recorded entry → entry_missing (F-14(b)).
        let no_entry_id = unique_id("pin-no-entry");
        seed_registry_app(
            data.path(),
            &no_entry_id,
            manifest_bytes,
            Some(store::sha256_hex(manifest_bytes)),
            &[],
            &[],
        );
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            &no_entry_id,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::EntryMissing,
                    ..
                }
            ),
            "an unrecorded entry must be entry_missing: {outcome:?}"
        );

        // (d) a recorded entry whose bytes differ from its pin → integrity_mismatch.
        let tampered_entry_id = unique_id("pin-tampered-entry");
        seed_registry_app(
            data.path(),
            &tampered_entry_id,
            manifest_bytes,
            Some(store::sha256_hex(manifest_bytes)),
            &[file_record("backend/server.exe", entry_bytes)],
            &[("backend/server.exe", b"tampered bytes")],
        );
        let outcome = manager.ensure_started_inner(registry_request(
            data.path(),
            &tampered_entry_id,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::IntegrityMismatch,
                    ..
                }
            ),
            "a tampered entry must be integrity_mismatch: {outcome:?}"
        );
        assert_eq!(manager.running_port(&legacy_id), None);
    }

    #[test]
    fn ensure_started_verifies_the_folder_declaration_pin_and_entry() {
        let data = tempfile::tempdir().expect("tempdir");
        let manager = LocalBackendManager::default();
        let declaration = br#"{"manifestVersion":4,"capabilities":{"version":1,"localBackend":{"entry":"backend/server.exe"}}}"#;
        let entry_bytes = b"folder backend bytes";

        // (a) no recorded pin → manifest_not_pinned.
        let unpinned_id = unique_id("folder-unpinned");
        let unpinned_dir = data.path().join("addons").join(&unpinned_id);
        seed_folder_app(
            &unpinned_dir,
            declaration,
            Some(("backend/server.exe", entry_bytes)),
        );
        let outcome = manager.ensure_started_inner(folder_request(
            data.path(),
            &unpinned_id,
            &unpinned_dir,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::ManifestNotPinned,
                    ..
                }
            ),
            "a folder app with no recorded pin must be manifest_not_pinned: {outcome:?}"
        );

        // (b) a recorded pin that differs from the current declaration bytes →
        //     integrity_mismatch.
        let changed_id = unique_id("folder-changed");
        let changed_dir = data.path().join("addons").join(&changed_id);
        seed_folder_app(
            &changed_dir,
            declaration,
            Some(("backend/server.exe", entry_bytes)),
        );
        record_folder_declaration_pin(
            data.path(),
            &changed_id,
            &store::sha256_hex(b"the declaration as it was at grant"),
        )
        .expect("record a pin");
        let outcome = manager.ensure_started_inner(folder_request(
            data.path(),
            &changed_id,
            &changed_dir,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::IntegrityMismatch,
                    ..
                }
            ),
            "a changed declaration must be integrity_mismatch: {outcome:?}"
        );

        // (c) a matching pin but no entry file → entry_missing.
        let no_entry_id = unique_id("folder-no-entry");
        let no_entry_dir = data.path().join("addons").join(&no_entry_id);
        seed_folder_app(&no_entry_dir, declaration, None);
        record_folder_declaration_pin(
            data.path(),
            &no_entry_id,
            &store::sha256_hex(declaration),
        )
        .expect("record a pin");
        let outcome = manager.ensure_started_inner(folder_request(
            data.path(),
            &no_entry_id,
            &no_entry_dir,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::EntryMissing,
                    ..
                }
            ),
            "a folder app whose entry is absent must be entry_missing: {outcome:?}"
        );

        // (d) a matching pin and an entry that is a DIRECTORY → entry_missing.
        let dir_entry_id = unique_id("folder-dir-entry");
        let dir_entry_dir = data.path().join("addons").join(&dir_entry_id);
        seed_folder_app(&dir_entry_dir, declaration, None);
        std::fs::create_dir_all(dir_entry_dir.join("backend/server.exe"))
            .expect("create a directory at the entry path");
        record_folder_declaration_pin(
            data.path(),
            &dir_entry_id,
            &store::sha256_hex(declaration),
        )
        .expect("record a pin");
        let outcome = manager.ensure_started_inner(folder_request(
            data.path(),
            &dir_entry_id,
            &dir_entry_dir,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::EntryMissing,
                    ..
                }
            ),
            "a non-regular entry must be entry_missing: {outcome:?}"
        );
    }

    #[test]
    fn document_for_is_none_for_an_unknown_app_and_records_each_state() {
        let manager = LocalBackendManager::default();
        assert_eq!(manager.document_for("qa3504-never-seen"), None);
        assert_eq!(manager.running_port("qa3504-never-seen"), None);
        assert!(!manager.stop("qa3504-never-seen"));

        manager.record_consent_required("qa3504-consent");
        assert_eq!(
            manager.document_for("qa3504-consent"),
            Some(LocalBackendDocument::consent_required())
        );
        assert_eq!(
            serde_json::to_value(
                manager
                    .document_for("qa3504-consent")
                    .expect("the recorded document")
            )
            .expect("serialize"),
            serde_json::json!({ "state": "consent_required" })
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn record_consent_required_stops_a_live_instance_and_clears_the_running_state() {
        let manager = LocalBackendManager::default();
        let app_id = "qa3504-unit-consent";
        let child = spawn_live_child();
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                app_id.to_string(),
                BackendEntry::Running {
                    port: 42427,
                    token: "consent-token".to_string(),
                    child,
                },
            );
        }
        manager.record_consent_required(app_id);
        assert_eq!(
            manager.document_for(app_id),
            Some(LocalBackendDocument::consent_required()),
            "recording consent_required replaces the running document"
        );
        assert_eq!(manager.running_port(app_id), None);
        // The child was stopped: no Running entry remains.
        assert!(!manager.stop(app_id), "the entry is NotRunning now");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn stop_is_idempotent_and_reports_only_a_live_instance_as_stopped() {
        let manager = LocalBackendManager::default();

        // NotRunning: removed without a kill, returns false.
        manager.record_consent_required("qa3504-unit-stop-nr");
        assert!(!manager.stop("qa3504-unit-stop-nr"));
        assert_eq!(manager.document_for("qa3504-unit-stop-nr"), None);
        assert!(!manager.stop("qa3504-unit-stop-nr"));

        // Running live child: stopped once (true), then false.
        let live_id = "qa3504-unit-stop-live";
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                live_id.to_string(),
                BackendEntry::Running {
                    port: 42428,
                    token: "live-token".to_string(),
                    child: spawn_live_child(),
                },
            );
        }
        assert!(manager.stop(live_id), "a live instance is stopped");
        assert_eq!(manager.document_for(live_id), None);
        assert!(!manager.stop(live_id), "a second stop is a no-op");

        // Running entry with a DEAD child: removed without a kill, returns false.
        let dead_id = "qa3504-unit-stop-dead";
        let mut dead = std::process::Command::new(system_program("whoami.exe"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn whoami");
        wait_for_exit(&mut dead);
        {
            let mut entries = manager.lock_entries();
            entries.insert(
                dead_id.to_string(),
                BackendEntry::Running {
                    port: 42429,
                    token: "dead-token".to_string(),
                    child: dead,
                },
            );
        }
        assert!(
            !manager.stop(dead_id),
            "a dead child is not a live instance stopped"
        );
        assert_eq!(manager.document_for(dead_id), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn stop_all_clears_every_instance() {
        let manager = LocalBackendManager::default();
        for index in 0..2 {
            let app_id = format!("qa3504-unit-stopall-{index}");
            {
                let mut entries = manager.lock_entries();
                entries.insert(
                    app_id,
                    BackendEntry::Running {
                        port: 42430 + index,
                        token: format!("stopall-token-{index}"),
                        child: spawn_live_child(),
                    },
                );
            }
        }
        manager.record_consent_required("qa3504-unit-stopall-nr");
        manager.stop_all();
        assert_eq!(manager.document_for("qa3504-unit-stopall-0"), None);
        assert_eq!(manager.document_for("qa3504-unit-stopall-1"), None);
        assert_eq!(manager.document_for("qa3504-unit-stopall-nr"), None);
        assert!(manager.lock_entries().is_empty(), "stop_all empties the map");
    }

    // ── the folder declaration-pin store ──────────────────────────────────────

    #[test]
    fn the_declaration_pin_store_round_trips_with_sorted_keys() {
        let data = tempfile::tempdir().expect("tempdir");
        assert_eq!(folder_declaration_pin(data.path(), "qa3504-pin-a"), None);

        record_folder_declaration_pin(data.path(), "qa3504-pin-b", "bbbb")
            .expect("record pin b");
        record_folder_declaration_pin(data.path(), "qa3504-pin-a", "aaaa")
            .expect("record pin a");
        assert_eq!(
            folder_declaration_pin(data.path(), "qa3504-pin-a"),
            Some("aaaa".to_string())
        );
        assert_eq!(
            folder_declaration_pin(data.path(), "qa3504-pin-b"),
            Some("bbbb".to_string())
        );

        // The store is a SIBLING of installed-apps/, versioned 1, keys sorted.
        let path = data.path().join(DECLARATION_PINS_FILENAME);
        let raw = std::fs::read_to_string(&path).expect("read the pin store");
        let value: serde_json::Value = serde_json::from_str(&raw).expect("parse the pin store");
        assert_eq!(value["version"], serde_json::json!(DECLARATION_PINS_VERSION));
        assert_eq!(value["pins"]["qa3504-pin-a"], serde_json::json!("aaaa"));
        assert_eq!(value["pins"]["qa3504-pin-b"], serde_json::json!("bbbb"));
        let a_at = raw.find("qa3504-pin-a").expect("pin a in the raw store");
        let b_at = raw.find("qa3504-pin-b").expect("pin b in the raw store");
        assert!(a_at < b_at, "the pins are written in sorted key order: {raw}");

        // Dropping one id keeps the other and is idempotent.
        drop_folder_declaration_pin(data.path(), "qa3504-pin-a").expect("drop pin a");
        assert_eq!(folder_declaration_pin(data.path(), "qa3504-pin-a"), None);
        assert_eq!(
            folder_declaration_pin(data.path(), "qa3504-pin-b"),
            Some("bbbb".to_string())
        );
        let after = std::fs::read_to_string(&path).expect("read after drop");
        let value: serde_json::Value = serde_json::from_str(&after).expect("parse after drop");
        assert_eq!(value["version"], serde_json::json!(1));
        assert!(value["pins"].get("qa3504-pin-a").is_none());
        assert_eq!(value["pins"]["qa3504-pin-b"], serde_json::json!("bbbb"));
        drop_folder_declaration_pin(data.path(), "qa3504-pin-a").expect("drop is idempotent");
        drop_folder_declaration_pin(data.path(), "qa3504-pin-b").expect("drop pin b");
        let empty = std::fs::read_to_string(&path).expect("read empty store");
        let value: serde_json::Value = serde_json::from_str(&empty).expect("parse empty store");
        assert_eq!(value["version"], serde_json::json!(1));
        assert_eq!(value["pins"], serde_json::json!({}));
    }

    #[test]
    fn the_declaration_pin_store_reads_fail_closed() {
        // Missing file → no pins.
        let missing = tempfile::tempdir().expect("tempdir");
        assert_eq!(folder_declaration_pin(missing.path(), "qa3504-x"), None);

        // Corrupt bytes → no pins.
        let corrupt = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            corrupt.path().join(DECLARATION_PINS_FILENAME),
            b"not json at all",
        )
        .expect("write corrupt store");
        assert_eq!(folder_declaration_pin(corrupt.path(), "qa3504-x"), None);

        // Unknown version → no pins.
        let version = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            version.path().join(DECLARATION_PINS_FILENAME),
            br#"{ "version": 2, "pins": { "qa3504-x": "aaaa" } }"#,
        )
        .expect("write future-version store");
        assert_eq!(folder_declaration_pin(version.path(), "qa3504-x"), None);

        // Unknown key → no pins.
        let unknown = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            unknown.path().join(DECLARATION_PINS_FILENAME),
            br#"{ "version": 1, "pins": { "qa3504-x": "aaaa" }, "extra": true }"#,
        )
        .expect("write unknown-key store");
        assert_eq!(folder_declaration_pin(unknown.path(), "qa3504-x"), None);

        // The fail-closed reading is what the start gate sees: a damaged store
        // makes a consent-holding folder app refuse manifest_not_pinned.
        let manager = LocalBackendManager::default();
        let declaration = b"the folder declaration";
        let app_dir = corrupt.path().join("addons").join("qa3504-x");
        seed_folder_app(&app_dir, declaration, Some(("backend/server.exe", b"entry")));
        let outcome = manager.ensure_started_inner(folder_request(
            corrupt.path(),
            "qa3504-x",
            &app_dir,
            "backend/server.exe",
        ));
        assert!(
            matches!(
                outcome,
                LocalBackendOutcome::Failed {
                    code: LocalBackendRefusalCode::ManifestNotPinned,
                    ..
                }
            ),
            "a damaged pin store fails closed as manifest_not_pinned: {outcome:?}"
        );
    }

    #[test]
    fn the_declaration_pin_store_writes_atomically_with_no_temp_debris() {
        let data = tempfile::tempdir().expect("tempdir");
        record_folder_declaration_pin(data.path(), "qa3504-atomic", "digest")
            .expect("record a pin");
        let entries: Vec<String> = std::fs::read_dir(data.path())
            .expect("read the data dir")
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(
            entries,
            vec![DECLARATION_PINS_FILENAME.to_string()],
            "the atomic write leaves no temporary file behind: {entries:?}"
        );

        // A failed rename (the destination is a directory) reports an I/O error,
        // removes its temporary file and leaves the destination untouched.
        let blocked = tempfile::tempdir().expect("tempdir");
        let destination = blocked.path().join(DECLARATION_PINS_FILENAME);
        std::fs::create_dir_all(&destination).expect("create a directory at the store path");
        let error = record_folder_declaration_pin(blocked.path(), "qa3504-atomic", "digest")
            .expect_err("a rename onto a directory must fail");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
        assert!(destination.is_dir(), "the destination directory is untouched");
        let leftovers: Vec<String> = std::fs::read_dir(blocked.path())
            .expect("read the blocked dir")
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect();
        assert!(
            leftovers.is_empty(),
            "a failed write removes its temporary file: {leftovers:?}"
        );
    }

    #[test]
    fn verify_folder_declaration_pin_requires_presence_and_equality() {
        let data = tempfile::tempdir().expect("tempdir");
        let declaration = b"the declaration bytes";

        // No recorded pin → IntegrityRecordCorrupt (the start gate maps it to
        // manifest_not_pinned).
        let absent = verify_folder_declaration_pin(data.path(), "qa3504-absent", declaration)
            .expect_err("an absent pin must refuse");
        assert_eq!(absent.code, InstalledAppRefusalCode::IntegrityRecordCorrupt);

        // Recorded pin equal to the bytes → Ok.
        record_folder_declaration_pin(
            data.path(),
            "qa3504-pinned",
            &store::sha256_hex(declaration),
        )
        .expect("record a pin");
        verify_folder_declaration_pin(data.path(), "qa3504-pinned", declaration)
            .expect("a matching declaration verifies");

        // A different declaration → IntegrityMismatch.
        let mismatch =
            verify_folder_declaration_pin(data.path(), "qa3504-pinned", b"edited after the grant")
                .expect_err("a changed declaration must refuse");
        assert_eq!(mismatch.code, InstalledAppRefusalCode::IntegrityMismatch);
    }
}

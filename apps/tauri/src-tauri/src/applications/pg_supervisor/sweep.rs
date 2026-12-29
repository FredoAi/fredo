//! Startup PID-marker bookkeeping + the image-guarded orphan sweep
//! (Spec #2974, ST-2).
//!
//! The `RunEvent::Exit` hook cannot run on a hard-kill (Task Manager / power
//! loss), so a managed `postgres.exe` can outlive Fredo. The start flow persists
//! its postmaster PID into the SettingsStore marker (`postgres_pid`); on the next
//! startup we inspect that PID and reclaim it — but ONLY after confirming the
//! live image is `postgres.exe`, so an OS-reused PID (or a wiped data dir with a
//! stale marker) is never killed (R-3.1/R-3.2/R-4.4).
//!
//! The marker is ALWAYS cleared when the sweep completes (R-3.3). A second
//! recovery pass reads the crate-owned `<data_dir>/postmaster.pid` to cover the
//! spawn-to-marker-write window (R-3.4): a live `postgres.exe` PID is reclaimed
//! under the same image guard, and any stale or malformed lock file (dead PID,
//! reused PID, unreadable/malformed contents) is QUARANTINED by rename to
//! `<data_dir>/postmaster.pid.stale-<unix_secs>` so the boot proceeds
//! (Spec #3551 ST-2, R-3/R-4/R-5).
//!
//! The mechanism is PORTED from `applications/llm_server/process.rs` (ST-7) — no
//! cross-application import (AGENTS.md). The kill primitive is ST-1's
//! [`super::runtime::kill_pid_tree`], reused rather than duplicated.
//!
//! # G-263 SAFETY
//!
//! Every process query here is a single bounded `tasklist` invocation; the kill
//! is a single bounded `taskkill /T /F`. The sweep performs no unbounded wait —
//! a dead PID is detected by `tasklist` reporting no match and handled without
//! blocking.

use std::path::{Path, PathBuf};

use crate::infrastructure::storage::SettingsStore;

use super::runtime::{kill_pid_tree, parse_postmaster_pid, KillTreeFn};
use super::{PG_PID_KEY, POSTGRES_IMAGE};

/// The PostgreSQL lock-file name inside the cluster data dir.
pub const POSTMASTER_PID_FILENAME: &str = "postmaster.pid";
/// Quarantine prefix: `<data_dir>/postmaster.pid.stale-<unix_secs>`
/// (`-1`, `-2`, … appended when that name already exists).
pub const POSTMASTER_PID_STALE_PREFIX: &str = "postmaster.pid.stale-";

/// Persist the managed postmaster PID marker; `None` clears it.
///
/// The boot-config JSON file (`<app_data_dir>/boot-config.json`, Spec #3005 ST-1)
/// is the single source of truth for the marker - this helper owns the key so the
/// write and clear paths can never drift. It is the ONLY pre-PostgreSQL key. A
/// failed write is ignored: the marker is best-effort recovery metadata, never
/// load-bearing state.
pub fn persist_pid(store: &SettingsStore, pid: Option<u32>) {
    let value = pid.map(|pid| pid.to_string()).unwrap_or_default();
    let _ = store.boot().set(PG_PID_KEY, &value);
}

/// Read the persisted postmaster PID marker (blank / malformed => `None`).
pub fn persisted_pid(store: &SettingsStore) -> Option<u32> {
    store
        .boot()
        .get(PG_PID_KEY)
        .and_then(|value| value.trim().parse().ok())
}

/// Pure PID-reuse guard: a persisted PID may be swept ONLY when the live process
/// image is exactly the `postgres.exe` basename (case- and
/// whitespace-insensitive). A reused PID (any other image), an empty name, or an
/// unreadable/gone image is NEVER killed.
pub fn is_postgres_image_name(image: Option<&str>) -> bool {
    match image {
        Some(name) => {
            let name = name.trim();
            !name.is_empty() && name.eq_ignore_ascii_case(POSTGRES_IMAGE)
        }
        None => false,
    }
}

/// The OS-reported image name for `pid`, or `None` when the process is gone or
/// unreadable. Windows queries `tasklist`; other platforms return `None` (this
/// Windows-first slice has no cross-platform process observer).
pub fn process_image_name(pid: u32) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        use std::process::{Command, Stdio};
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
            .stdin(Stdio::null())
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        parse_tasklist_image_name(&stdout).map(str::to_string)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pid;
        None
    }
}

/// First CSV field of the first `tasklist /FO CSV` data line
/// (`"image","pid",…`), or `None` for a no-match / info line.
#[cfg(target_os = "windows")]
fn parse_tasklist_image_name(output: &str) -> Option<&str> {
    let line = output
        .lines()
        .map(str::trim)
        .find(|line| line.starts_with('"'))?;
    let rest = line.strip_prefix('"')?;
    let end = rest.find('"')?;
    let name = &rest[..end];
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

/// Startup sweep of the SettingsStore PID marker.
///
/// Reads the persisted PID; kills that PID ONLY when its live image is
/// `postgres.exe` (the PID-reuse guard), then clears the marker UNCONDITIONALLY
/// (R-3.3). A missing marker, a gone process, a malformed marker, and a reused
/// PID are all safe no-kill paths, so the sweep can never terminate an unrelated
/// process (R-3.2/R-4.4). Returns the reclaimed PID when a kill was performed.
pub fn sweep_orphan(store: &SettingsStore) -> Option<u32> {
    sweep_orphan_with(store, process_image_name, kill_pid_tree)
}

/// Test seam for [`sweep_orphan`]: the image query and kill primitive are
/// injectable so the no-kill / kill paths are deterministic without a real
/// `postgres.exe`.
fn sweep_orphan_with<F>(store: &SettingsStore, image_query: F, kill: KillTreeFn) -> Option<u32>
where
    F: Fn(u32) -> Option<String>,
{
    let mut reclaimed = None;
    if let Some(pid) = persisted_pid(store) {
        if is_postgres_image_name(image_query(pid).as_deref()) {
            kill(pid);
            reclaimed = Some(pid);
        }
    }
    persist_pid(store, None);
    reclaimed
}

/// Why a `postmaster.pid` was treated as stale (no process was killed).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StalePidReason {
    /// The named PID is not running (image query returned None).
    DeadPid,
    /// The named PID is alive but its image is not postgres.exe (reused PID).
    ReusedPid,
    /// The file exists but its first line is not a decimal u32, or it is unreadable.
    Malformed,
}

/// What one recovery pass did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PostmasterPidRecovery {
    /// No postmaster.pid was present.
    Absent,
    /// The file named a live postgres.exe PID: the PID tree was killed under the
    /// image guard and the file quarantined.
    Reclaimed(u32),
    /// The file was stale; it was quarantined (no kill).
    Quarantined(StalePidReason),
}

/// The typed cause when a stale lock file could not be quarantined. Display:
///   "the stale PostgreSQL lock file {path} could not be quarantined ({detail});
///    close any process holding it or remove it, then restart Fredo"
#[derive(Debug)]
pub struct PostmasterPidError {
    pub path: PathBuf,
    pub detail: String,
}

impl std::fmt::Display for PostmasterPidError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            formatter,
            "the stale PostgreSQL lock file {} could not be quarantined ({}); \
             close any process holding it or remove it, then restart Fredo",
            self.path.display(),
            self.detail
        )
    }
}

impl std::error::Error for PostmasterPidError {}

/// Recover `<data_dir>/postmaster.pid` at the boot/start choke point
/// (R-3/R-4/R-5).
///
/// Production entry (image query = [`process_image_name`], kill =
/// [`kill_pid_tree`], quarantine stamp = the current unix time). Callers:
/// `PgRuntime::start` (runtime.rs) and `bootstrap` (state.rs).
pub fn recover_postmaster_pid_file(data_dir: &Path) -> anyhow::Result<PostmasterPidRecovery> {
    let at_unix_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0);
    recover_postmaster_pid_file_with(data_dir, process_image_name, kill_pid_tree, at_unix_secs)
}

/// Test seam for [`recover_postmaster_pid_file`]: the image query, the kill
/// primitive and the quarantine timestamp are injectable so every arm of the
/// recovery decision table is deterministic without a real `postgres.exe`.
///
/// Decision table (every arm reachable):
/// - file absent -> `Ok(Absent)`;
/// - unreadable or first line not a decimal `u32` -> quarantine -> `Ok(Quarantined(Malformed))`;
/// - parses to `pid`, live image is `postgres.exe` -> kill(pid), quarantine -> `Ok(Reclaimed(pid))`;
/// - parses to `pid`, live non-postgres image -> NO kill, quarantine -> `Ok(Quarantined(ReusedPid))`;
/// - parses to `pid`, image query `None` -> NO kill, quarantine -> `Ok(Quarantined(DeadPid))`;
/// - a required quarantine rename fails -> `Err(PostmasterPidError { path, detail })`.
fn recover_postmaster_pid_file_with<F>(
    data_dir: &Path,
    image_query: F,
    kill: KillTreeFn,
    at_unix_secs: u64,
) -> anyhow::Result<PostmasterPidRecovery>
where
    F: Fn(u32) -> Option<String>,
{
    let path = data_dir.join(POSTMASTER_PID_FILENAME);
    let contents = match std::fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(PostmasterPidRecovery::Absent);
        }
        Err(_) => {
            quarantine_postmaster_pid_file(data_dir, &path, at_unix_secs)?;
            return Ok(PostmasterPidRecovery::Quarantined(StalePidReason::Malformed));
        }
    };
    let Some(pid) = parse_postmaster_pid(&contents) else {
        quarantine_postmaster_pid_file(data_dir, &path, at_unix_secs)?;
        return Ok(PostmasterPidRecovery::Quarantined(StalePidReason::Malformed));
    };
    let image = image_query(pid);
    if is_postgres_image_name(image.as_deref()) {
        kill(pid);
        quarantine_postmaster_pid_file(data_dir, &path, at_unix_secs)?;
        return Ok(PostmasterPidRecovery::Reclaimed(pid));
    }
    let reason = if image.is_some() {
        StalePidReason::ReusedPid
    } else {
        StalePidReason::DeadPid
    };
    quarantine_postmaster_pid_file(data_dir, &path, at_unix_secs)?;
    Ok(PostmasterPidRecovery::Quarantined(reason))
}

/// Move a stale/malformed `postmaster.pid` aside by RENAME (never delete, never
/// overwrite): `<data_dir>/postmaster.pid.stale-<at_unix_secs>`, with `-1`,
/// `-2`, … appended when that name is already taken. A failed rename surfaces
/// the typed [`PostmasterPidError`] carrying the path and the io detail.
fn quarantine_postmaster_pid_file(
    data_dir: &Path,
    path: &Path,
    at_unix_secs: u64,
) -> anyhow::Result<()> {
    let stem = format!("{POSTMASTER_PID_STALE_PREFIX}{at_unix_secs}");
    let mut attempt = 0u32;
    loop {
        let target = if attempt == 0 {
            data_dir.join(&stem)
        } else {
            data_dir.join(format!("{stem}-{attempt}"))
        };
        if !target.exists() {
            return std::fs::rename(path, &target).map_err(|error| {
                anyhow::Error::new(PostmasterPidError {
                    path: path.to_path_buf(),
                    detail: error.to_string(),
                })
            });
        }
        attempt += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    static KILLS: Mutex<Vec<u32>> = Mutex::new(Vec::new());
    static KILL_LOCK: Mutex<()> = Mutex::new(());

    fn record_kill(pid: u32) {
        KILLS.lock().expect("kill recorder").push(pid);
    }

    fn recorded_kills() -> Vec<u32> {
        KILLS.lock().expect("kill recorder").clone()
    }

    fn clear_kills() {
        KILLS.lock().expect("kill recorder").clear();
    }

    fn open_store(dir: &Path) -> SettingsStore {
        use crate::infrastructure::storage::engine::EngineHandle;
        SettingsStore::open(EngineHandle::new_pending(), dir).expect("open app store")
    }

    #[test]
    fn marker_round_trips_and_clears() {
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());

        persist_pid(&store, Some(4242));
        assert_eq!(persisted_pid(&store), Some(4242));

        persist_pid(&store, None);
        assert_eq!(persisted_pid(&store), None);
    }

    #[test]
    fn the_pid_marker_lives_in_the_boot_config_file() {
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());
        persist_pid(&store, Some(777));
        assert!(
            dir.path()
                .join(crate::infrastructure::storage::BOOT_CONFIG_FILENAME)
                .exists(),
            "the postmaster PID marker must live in boot-config.json (ST-1)"
        );
        assert_eq!(persisted_pid(&store), Some(777));
    }

    #[test]
    fn blank_or_malformed_marker_is_none() {
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());

        for raw in ["", "   ", "not-a-pid", "12abc", "-1", "0x10"] {
            store.boot().set(PG_PID_KEY, raw).expect("seed marker");
            assert_eq!(
                persisted_pid(&store),
                None,
                "marker {raw:?} must not parse as a PID"
            );
        }
    }

    #[test]
    fn image_guard_accepts_only_the_exact_postgres_basename() {
        assert!(is_postgres_image_name(Some("postgres.exe")));
        assert!(is_postgres_image_name(Some("POSTGRES.EXE")));
        assert!(is_postgres_image_name(Some("  Postgres.Exe  ")));
        // Any other / partial / prefixed name is a reused-PID no-kill.
        assert!(!is_postgres_image_name(Some("postgresql.exe")));
        assert!(!is_postgres_image_name(Some("postgres")));
        assert!(!is_postgres_image_name(Some("postgres.exe.bak")));
        assert!(!is_postgres_image_name(Some("notpostgres.exe")));
        assert!(!is_postgres_image_name(Some("")));
        assert!(!is_postgres_image_name(Some("   ")));
        assert!(!is_postgres_image_name(None));
    }

    #[test]
    fn sweep_orphan_kills_an_image_guarded_postgres_and_always_clears() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());
        persist_pid(&store, Some(4242));

        let reclaimed = sweep_orphan_with(&store, |_| Some(POSTGRES_IMAGE.to_string()), record_kill);

        assert_eq!(reclaimed, Some(4242));
        assert_eq!(recorded_kills(), vec![4242]);
        assert_eq!(persisted_pid(&store), None, "the marker is always cleared");
    }

    #[test]
    fn sweep_orphan_never_kills_a_gone_or_reused_pid_and_still_clears() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());

        // Gone: the image query reports no process.
        persist_pid(&store, Some(4_000_000));
        assert_eq!(sweep_orphan_with(&store, |_| None, record_kill), None);

        // Reused by an unrelated process.
        persist_pid(&store, Some(31337));
        assert_eq!(
            sweep_orphan_with(&store, |_| Some("notepad.exe".to_string()), record_kill),
            None
        );

        assert!(
            recorded_kills().is_empty(),
            "a gone/reused PID is never killed"
        );
        assert_eq!(persisted_pid(&store), None, "the marker is always cleared");
    }

    #[test]
    fn sweep_orphan_clears_a_malformed_marker_without_killing() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());
        store.boot().set(PG_PID_KEY, "not-a-pid").expect("seed marker");

        let reclaimed =
            sweep_orphan_with(&store, |_| Some(POSTGRES_IMAGE.to_string()), record_kill);

        assert_eq!(reclaimed, None);
        assert!(recorded_kills().is_empty());
        assert_eq!(persisted_pid(&store), None);
    }

    #[test]
    fn own_pid_with_a_non_postgres_image_is_never_killed() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());
        let own = std::process::id();
        persist_pid(&store, Some(own));

        // Sanity: if the test binary itself were named `postgres.exe` this pin
        // could not distinguish a correct no-kill from a self-kill.
        if is_postgres_image_name(process_image_name(own).as_deref()) {
            return;
        }

        let reclaimed = sweep_orphan_with(&store, process_image_name, record_kill);

        assert_eq!(reclaimed, None, "our own test process is not postgres.exe");
        assert!(
            recorded_kills().is_empty(),
            "the sweep must never kill a non-postgres.exe image"
        );
        assert_eq!(persisted_pid(&store), None, "the marker is still cleared");
        #[cfg(target_os = "windows")]
        assert!(
            process_image_name(own).is_some(),
            "the non-postgres process must have survived the sweep"
        );
    }

    #[test]
    fn wiped_data_dir_with_a_stale_marker_never_kills_an_unrelated_process() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let store = open_store(dir.path());
        persist_pid(&store, Some(20_000_000));

        // Wiped data dir: no `postmaster.pid` for the backstop to lean on.
        assert!(!dir
            .path()
            .join(super::super::PG_DATA_SUBDIR)
            .join("postmaster.pid")
            .exists());
        let reclaimed = sweep_orphan_with(&store, |_| Some("unrelated.exe".to_string()), record_kill);

        assert_eq!(reclaimed, None);
        assert!(recorded_kills().is_empty());
        assert_eq!(persisted_pid(&store), None);
    }

    /// Q-7 (Spec #3551 ST-2): a dead PID's `postmaster.pid` is quarantined by
    /// RENAME (never deleted, never a kill), so the boot proceeds instead of
    /// failing closed at `stage=start`.
    #[test]
    fn dead_pid_is_quarantined_without_kill() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        std::fs::write(&pid_path, "4000000\n").expect("write postmaster.pid");

        let outcome = recover_postmaster_pid_file_with(dir.path(), |_| None, record_kill, 1_700_000_000)
            .expect("a dead PID is quarantined, never an error");

        assert_eq!(
            outcome,
            PostmasterPidRecovery::Quarantined(StalePidReason::DeadPid)
        );
        assert!(
            recorded_kills().is_empty(),
            "a dead PID must never reach the kill primitive"
        );
        assert!(
            !pid_path.exists(),
            "the stale lock file must be moved out of the way"
        );
        let quarantine = dir
            .path()
            .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"));
        assert_eq!(
            std::fs::read_to_string(&quarantine).expect("quarantine file exists"),
            "4000000\n",
            "the quarantine is a RENAME — the original bytes survive"
        );
    }

    /// Q-7 edge (Spec #3551 ST-2): a taken quarantine target gets `-1`, `-2`, …
    /// appended — an earlier quarantine file is never overwritten.
    #[test]
    fn quarantine_collision_appends_suffix_without_overwriting() {
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        let base = dir
            .path()
            .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"));
        std::fs::write(&base, "earlier run\n").expect("seed an existing quarantine file");
        std::fs::write(&pid_path, "4000001\n").expect("write postmaster.pid");

        let outcome = recover_postmaster_pid_file_with(dir.path(), |_| None, record_kill, 1_700_000_000)
            .expect("the collision is resolved with a suffix");

        assert_eq!(
            outcome,
            PostmasterPidRecovery::Quarantined(StalePidReason::DeadPid)
        );
        assert_eq!(
            std::fs::read_to_string(&base).expect("the pre-existing quarantine file survives"),
            "earlier run\n",
            "a collision must never overwrite an earlier quarantine file"
        );
        let suffixed = dir.path().join(format!(
            "{POSTMASTER_PID_STALE_PREFIX}1700000000-1"
        ));
        assert_eq!(
            std::fs::read_to_string(&suffixed).expect("the suffixed quarantine file exists"),
            "4000001\n"
        );
        assert!(!pid_path.exists());
    }

    /// An absent lock file is a clean no-op: `Absent`, no kill, nothing created.
    #[test]
    fn absent_pid_file_reports_absent_without_quarantining() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");

        let outcome = recover_postmaster_pid_file_with(
            dir.path(),
            |_| Some(POSTGRES_IMAGE.to_string()),
            record_kill,
            1_700_000_000,
        )
        .expect("an absent lock file is not an error");

        assert_eq!(outcome, PostmasterPidRecovery::Absent);
        assert!(recorded_kills().is_empty());
        assert_eq!(
            std::fs::read_dir(dir.path()).expect("read temp dir").count(),
            0,
            "an absent lock file creates nothing"
        );
    }

    /// Q-9 (Spec #3551 ST-2): a live `postgres.exe` PID is reclaimed under the
    /// image guard (kill + quarantine), so the boot proceeds.
    #[test]
    fn live_postgres_pid_is_reclaimed_and_quarantined() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        std::fs::write(&pid_path, "5150\n").expect("write postmaster.pid");

        let outcome = recover_postmaster_pid_file_with(
            dir.path(),
            |_| Some("POSTGRES.EXE".to_string()),
            record_kill,
            1_700_000_000,
        )
        .expect("a live postgres.exe postmaster is reclaimed");

        assert_eq!(outcome, PostmasterPidRecovery::Reclaimed(5150));
        assert_eq!(recorded_kills(), vec![5150]);
        assert!(!pid_path.exists(), "the reclaimed lock file is quarantined");
        let quarantine = dir
            .path()
            .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"));
        assert_eq!(
            std::fs::read_to_string(&quarantine).expect("quarantine file exists"),
            "5150\n",
            "the quarantine keeps the original bytes"
        );
    }

    /// Q-10 (Spec #3551 ST-2): a PID reused by a live non-postgres image is
    /// NEVER killed; the lock file is quarantined as `ReusedPid`.
    #[test]
    fn reused_pid_is_quarantined_without_kill() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        std::fs::write(&pid_path, "31337\n").expect("write postmaster.pid");

        let outcome = recover_postmaster_pid_file_with(
            dir.path(),
            |_| Some("notepad.exe".to_string()),
            record_kill,
            1_700_000_000,
        )
        .expect("a reused PID is quarantined, never an error");

        assert_eq!(
            outcome,
            PostmasterPidRecovery::Quarantined(StalePidReason::ReusedPid)
        );
        assert!(
            recorded_kills().is_empty(),
            "a reused PID must never be killed"
        );
        assert!(!pid_path.exists(), "the stale lock file is quarantined");
        assert!(dir
            .path()
            .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"))
            .exists());

        // Every non-postgres image name (including blank) is a no-kill reuse.
        for image in ["", "   ", "postgresql.exe", "notpostgres.exe", "postgres"] {
            std::fs::write(&pid_path, "31337\n").expect("rewrite postmaster.pid");
            let outcome = recover_postmaster_pid_file_with(
                dir.path(),
                |_| Some(image.to_string()),
                record_kill,
                1_700_000_000,
            )
            .expect("a reused PID is quarantined, never an error");
            assert_eq!(
                outcome,
                PostmasterPidRecovery::Quarantined(StalePidReason::ReusedPid),
                "image {image:?} must be a reused-PID no-kill"
            );
            assert!(
                recorded_kills().is_empty(),
                "image {image:?} must never reach the kill primitive"
            );
        }
    }

    /// Q-11 (Spec #3551 ST-2): a malformed first line OR an unreadable file (a
    /// directory named `postmaster.pid`) is quarantined as `Malformed` — never
    /// `Absent`, never an error, never a kill.
    #[test]
    fn malformed_or_unreadable_pid_file_is_quarantined() {
        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        for contents in ["not-a-pid\n", "", "   \n", "-1\n", "0x10\n", "12abc\n", "4294967296\n"] {
            let dir = tempfile::tempdir().expect("tempdir");
            let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
            std::fs::write(&pid_path, contents).expect("write postmaster.pid");

            let outcome = recover_postmaster_pid_file_with(
                dir.path(),
                |_| Some(POSTGRES_IMAGE.to_string()),
                record_kill,
                1_700_000_000,
            )
            .expect("a malformed pid file is quarantined, never an error");

            assert_eq!(
                outcome,
                PostmasterPidRecovery::Quarantined(StalePidReason::Malformed),
                "malformed contents {contents:?}"
            );
            assert!(recorded_kills().is_empty(), "no kill for {contents:?}");
            assert!(!pid_path.exists(), "the malformed file is quarantined");
            let quarantine = dir
                .path()
                .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"));
            assert_eq!(
                std::fs::read_to_string(&quarantine).expect("quarantine file exists"),
                contents,
                "the quarantine keeps the original bytes for {contents:?}"
            );
        }

        // Unreadable: a DIRECTORY named postmaster.pid.
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        std::fs::create_dir(&pid_path).expect("create a directory named postmaster.pid");

        let outcome = recover_postmaster_pid_file_with(
            dir.path(),
            |_| Some(POSTGRES_IMAGE.to_string()),
            record_kill,
            1_700_000_000,
        )
        .expect("an unreadable pid file is quarantined, never an error");

        assert_eq!(
            outcome,
            PostmasterPidRecovery::Quarantined(StalePidReason::Malformed)
        );
        assert!(recorded_kills().is_empty());
        assert!(!pid_path.exists());
        assert!(dir
            .path()
            .join(format!("{POSTMASTER_PID_STALE_PREFIX}1700000000"))
            .is_dir());
    }

    /// Q-12 (Spec #3551 ST-2): a failed quarantine rename surfaces the typed
    /// `PostmasterPidError` (path + io detail + remedy), never a silent `Ok`.
    /// The rename is blocked by holding the file open with `FILE_SHARE_READ`
    /// only — the read succeeds, the delete/rename access is refused.
    #[cfg(target_os = "windows")]
    #[test]
    fn quarantine_failure_surfaces_postmaster_pid_error() {
        use std::os::windows::fs::OpenOptionsExt;

        let _guard = KILL_LOCK.lock().expect("serialize recorder tests");
        clear_kills();
        let dir = tempfile::tempdir().expect("tempdir");
        let pid_path = dir.path().join(POSTMASTER_PID_FILENAME);
        std::fs::write(&pid_path, "4000000\n").expect("write postmaster.pid");
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&pid_path)
            .expect("hold postmaster.pid with FILE_SHARE_READ only");

        let error = recover_postmaster_pid_file_with(dir.path(), |_| None, record_kill, 1_700_000_000)
            .expect_err("a failed quarantine rename must surface a typed error");

        let typed = error
            .downcast_ref::<PostmasterPidError>()
            .expect("the error carries the typed PostmasterPidError");
        assert_eq!(typed.path, pid_path);
        assert!(!typed.detail.is_empty(), "the io detail must be carried");
        let rendered = typed.to_string();
        assert!(
            rendered.contains(&pid_path.display().to_string()),
            "the Display names the lock file path: {rendered}"
        );
        assert!(
            rendered.contains("could not be quarantined"),
            "the Display names the failure: {rendered}"
        );
        assert!(
            rendered
                .contains("close any process holding it or remove it, then restart Fredo"),
            "the Display carries the remedy: {rendered}"
        );
        assert!(
            recorded_kills().is_empty(),
            "no kill happens on a failed quarantine"
        );
        assert!(pid_path.exists(), "a failed quarantine never deletes the file");
        let stale_files = std::fs::read_dir(dir.path())
            .expect("read temp dir")
            .filter_map(|entry| entry.ok())
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(POSTMASTER_PID_STALE_PREFIX)
            })
            .count();
        assert_eq!(
            stale_files, 0,
            "no quarantine file may be created by a failed rename"
        );

        // Dropping the handle releases the lock: the failure was the lock, not
        // the file, so the very same recovery now quarantines it.
        drop(held);
        let outcome = recover_postmaster_pid_file_with(dir.path(), |_| None, record_kill, 1_700_000_000)
            .expect("after the handle is released the file is quarantined");
        assert_eq!(
            outcome,
            PostmasterPidRecovery::Quarantined(StalePidReason::DeadPid)
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn parse_tasklist_image_name_reads_the_first_csv_field() {
        let output = "\"postgres.exe\",\"4242\",\"Console\",\"1\",\"12,345 K\"\r\n";
        assert_eq!(parse_tasklist_image_name(output), Some("postgres.exe"));
        // A no-match / info line is not an image name.
        assert_eq!(
            parse_tasklist_image_name("INFO: No tasks are running which match\r\n"),
            None
        );
        assert_eq!(parse_tasklist_image_name(""), None);
    }
}

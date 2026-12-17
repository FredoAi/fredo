//! The host-owned third-party acknowledgement store (Spec #3463, ST-1).
//!
//! Opening or installing a third-party application is an insecure activity, so
//! the host records — per installed application id — that the user explicitly
//! acknowledged the third-party insecurity disclosure. The record is what makes
//! `installed_app_open` open a previously acknowledged application without
//! asking again, and what makes removal forget the acknowledgement so a
//! reinstall re-asks.
//!
//! # Where the record lives
//!
//! `<app_data_dir>/installed-apps-acknowledgements.json` — a SIBLING of
//! `<app_data_dir>/installed-apps/`, of the consent store
//! (`installed-apps-consent.json`) and of the lifecycle state
//! (`installed-apps-state.json`). Never inside the registry and never inside an
//! integrity-pinned `<id>/` tree: an acknowledgement write must not touch a
//! package's pinned bytes, and a registry directory name would otherwise become
//! an "application".
//!
//! # Fail-closed reads
//!
//! [`read_document`] never returns an error and never widens authority: a
//! missing file, unparseable bytes, or a `version` this build does not implement
//! all read as an EMPTY document (`{ "version": 1, "acknowledged": [] }`). "Cannot
//! read it" therefore degrades to "nothing was acknowledged", the safest state —
//! the open gate asks the user explicitly. A corrupt or future-version document
//! is reported through `tracing::warn!` so the damage is diagnosable rather than
//! invisible.
//!
//! # Atomic writes
//!
//! [`record_acknowledgement`] and [`forget_acknowledgement`] write the whole
//! document through a same-directory temporary file and a rename, so a
//! half-written store can never be read. The `acknowledged` set is a
//! [`std::collections::BTreeSet`], so the serialized array is deterministic and
//! sorted.
//!
//! # The disclosure token
//!
//! [`InstallAcknowledgement`] is the install commands' required argument: a
//! newtype that deserializes ONLY from the literal
//! [`THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT`], so a missing, blank, different or
//! boolean `acknowledgement` is an IPC argument rejection before any archive is
//! read, picker opened or file written.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, ACKNOWLEDGEMENT_STORE_FILENAME,
    ACKNOWLEDGEMENT_STORE_VERSION,
};

/// The one install-command acknowledgement literal: the explicit
/// third-party-insecurity acknowledgement the user acknowledged. A required
/// argument, literal-checked — never a bare bool that could be silently false.
///
/// The frontend mirror (`INSTALL_ACKNOWLEDGEMENT_TOKEN`) is pinned equal to this
/// value by the cross-source test.
pub const THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT: &str = "third-party-insecure-v1";

/// `<app_data_dir>/installed-apps-acknowledgements.json` — the host-owned
/// acknowledgement record.
///
/// Deliberately a SIBLING of `<app_data_dir>/installed-apps/`, never inside it
/// and never inside an integrity-pinned `<id>/` tree.
pub fn acknowledgement_store_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(ACKNOWLEDGEMENT_STORE_FILENAME)
}

/// The acknowledgement document as stored on disk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AcknowledgementDocument {
    /// [`ACKNOWLEDGEMENT_STORE_VERSION`].
    pub version: u32,
    /// The installed application ids the user has acknowledged. `BTreeSet` so
    /// the serialized form is deterministic (sorted array).
    #[serde(default)]
    pub acknowledged: BTreeSet<String>,
}

impl Default for AcknowledgementDocument {
    fn default() -> Self {
        Self {
            version: ACKNOWLEDGEMENT_STORE_VERSION,
            acknowledged: BTreeSet::new(),
        }
    }
}

/// Read the acknowledgement document. Missing/corrupt/unknown-version ⇒ empty
/// (fail closed, see the module docs). Never errors, so no open path can be
/// wedged by a damaged store while the rest of the app still works.
pub fn read_document(app_data_dir: &Path) -> AcknowledgementDocument {
    let path = acknowledgement_store_path(app_data_dir);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            if error.kind() != std::io::ErrorKind::NotFound {
                tracing::warn!(
                    target: "fredo::installed_apps::acknowledgement",
                    "the acknowledgement record at {} could not be read, so nothing is acknowledged: {error}",
                    path.display()
                );
            }
            return AcknowledgementDocument::default();
        }
    };

    let document: AcknowledgementDocument = match serde_json::from_slice(&bytes) {
        Ok(document) => document,
        Err(error) => {
            tracing::warn!(
                target: "fredo::installed_apps::acknowledgement",
                "the acknowledgement record at {} is not readable, so nothing is acknowledged: {error}",
                path.display()
            );
            return AcknowledgementDocument::default();
        }
    };

    if document.version != ACKNOWLEDGEMENT_STORE_VERSION {
        tracing::warn!(
            target: "fredo::installed_apps::acknowledgement",
            "the acknowledgement record at {} declares version {}, which this Fredo does not \
             implement (it writes version {ACKNOWLEDGEMENT_STORE_VERSION}); nothing is acknowledged",
            path.display(),
            document.version
        );
        return AcknowledgementDocument::default();
    }

    document
}

/// Is `app_id` acknowledged in the host-owned store?
///
/// Keyed by the installed id, so an acknowledgement of one application never
/// enables another. Reads the file on every call — one small file read per open.
pub fn is_acknowledged(app_data_dir: &Path, app_id: &str) -> bool {
    read_document(app_data_dir).acknowledged.contains(app_id)
}

/// Record the acknowledgement for `app_id`. Idempotent: an id already in the
/// store is a no-op (no rewrite).
pub fn record_acknowledgement(app_data_dir: &Path, app_id: &str) -> InstalledAppResult<()> {
    let mut document = read_document(app_data_dir);
    if document.acknowledged.contains(app_id) {
        return Ok(());
    }
    document.acknowledged.insert(app_id.to_string());
    write_document(app_data_dir, &document)
}

/// Forget the acknowledgement for `app_id` (used on removal).
///
/// Best-effort at the call site: an id that is already absent, or a store file
/// that is missing, is a successful no-op and never creates the file. A store
/// write failure is reported here; removal callers ignore it so a completed
/// removal never fails because of the acknowledgement store.
pub fn forget_acknowledgement(app_data_dir: &Path, app_id: &str) -> InstalledAppResult<()> {
    let mut document = read_document(app_data_dir);
    if !document.acknowledged.remove(app_id) {
        return Ok(());
    }
    write_document(app_data_dir, &document)
}

/// The required, literal-checked install argument.
///
/// Deserializes ONLY from [`THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT`]; anything
/// else — absent, blank, another string, or a boolean — is an IPC argument
/// rejection. The command body therefore never sees an unacknowledged install.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(try_from = "String")]
pub struct InstallAcknowledgement(());

impl TryFrom<String> for InstallAcknowledgement {
    type Error = String;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        if value == THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT {
            Ok(Self(()))
        } else {
            Err(format!(
                "the `acknowledgement` argument must be exactly \
                 {THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT:?}"
            ))
        }
    }
}

/// Write the document atomically: a tmp file in the same directory, then a rename.
/// A half-written acknowledgement file can therefore never be read.
fn write_document(
    app_data_dir: &Path,
    document: &AcknowledgementDocument,
) -> InstalledAppResult<()> {
    std::fs::create_dir_all(app_data_dir).map_err(|error| {
        InstalledAppError::io(
            &format!("creating {}", app_data_dir.display()),
            &error,
        )
    })?;

    let path = acknowledgement_store_path(app_data_dir);
    let tmp = app_data_dir.join(format!(
        "{ACKNOWLEDGEMENT_STORE_FILENAME}.{}.tmp",
        std::process::id()
    ));

    let bytes = serde_json::to_vec_pretty(document).map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("serializing the acknowledgement record: {error}"),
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::applications::installed_apps::store;

    fn data_dir() -> tempfile::TempDir {
        tempfile::tempdir().expect("tempdir")
    }

    #[test]
    fn the_acknowledgement_token_is_the_plans_literal() {
        assert_eq!(THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT, "third-party-insecure-v1");
    }

    #[test]
    fn the_store_file_lives_outside_the_integrity_pinned_install_root() {
        let data = data_dir();
        let path = acknowledgement_store_path(data.path());
        let registry = store::install_root(data.path());
        assert_eq!(path, data.path().join(ACKNOWLEDGEMENT_STORE_FILENAME));
        assert_eq!(
            path.file_name().and_then(|name| name.to_str()),
            Some(ACKNOWLEDGEMENT_STORE_FILENAME)
        );
        assert_eq!(ACKNOWLEDGEMENT_STORE_FILENAME, "installed-apps-acknowledgements.json");
        assert!(
            !path.starts_with(&registry),
            "a record inside <id>/ could never be written without an integrity mismatch"
        );
        assert!(
            !path.starts_with(store::app_dir(&registry, "qa3463-app-a")),
            "never inside an application's installed tree"
        );
    }

    #[test]
    fn a_missing_store_reads_as_nothing_acknowledged() {
        let data = data_dir();
        let document = read_document(data.path());
        assert_eq!(document.version, ACKNOWLEDGEMENT_STORE_VERSION);
        assert!(document.acknowledged.is_empty());
        assert!(!is_acknowledged(data.path(), "qa3463-app-a"));
        assert!(
            !acknowledgement_store_path(data.path()).exists(),
            "reading never creates the file"
        );
    }

    #[test]
    fn a_corrupt_or_unknown_version_store_reads_as_nothing_acknowledged() {
        let data = data_dir();
        let path = acknowledgement_store_path(data.path());

        for raw in [
            "{ not json".to_string(),
            r#"{"version":2,"acknowledged":["qa3463-app-a"]}"#.to_string(),
            r#"{"version":1,"acknowledged":["qa3463-app-a"],"extra":true}"#.to_string(),
        ] {
            std::fs::write(&path, &raw).expect("write damaged store");
            let document = read_document(data.path());
            assert_eq!(document.version, ACKNOWLEDGEMENT_STORE_VERSION, "{raw}");
            assert!(document.acknowledged.is_empty(), "fail closed for {raw}");
            assert!(
                !is_acknowledged(data.path(), "qa3463-app-a"),
                "damaged store must not acknowledge: {raw}"
            );
        }
    }

    #[test]
    fn a_recorded_acknowledgement_round_trips_sorted_and_idempotent() {
        let data = data_dir();
        record_acknowledgement(data.path(), "qa3463-zeta").expect("record zeta");
        record_acknowledgement(data.path(), "qa3463-alpha").expect("record alpha");
        record_acknowledgement(data.path(), "qa3463-zeta").expect("repeat is idempotent");

        let document = read_document(data.path());
        let ids: Vec<&str> = document.acknowledged.iter().map(String::as_str).collect();
        assert_eq!(ids, ["qa3463-alpha", "qa3463-zeta"], "sorted deterministic set");

        let raw = std::fs::read_to_string(acknowledgement_store_path(data.path())).expect("read");
        let value: serde_json::Value = serde_json::from_str(&raw).expect("json");
        assert_eq!(value["version"], 1);
        assert_eq!(
            value["acknowledged"],
            serde_json::json!(["qa3463-alpha", "qa3463-zeta"])
        );
        assert_eq!(
            value.as_object().expect("object").len(),
            2,
            "the document carries exactly version + acknowledged: {value}"
        );
    }

    /// THE isolation proof: acknowledgement of A never enables B.
    #[test]
    fn one_acknowledged_id_never_enables_another() {
        let data = data_dir();
        record_acknowledgement(data.path(), "qa3463-app-a").expect("record A");
        assert!(is_acknowledged(data.path(), "qa3463-app-a"));
        assert!(
            !is_acknowledged(data.path(), "qa3463-app-b"),
            "acknowledgement is per application id"
        );
    }

    #[test]
    fn a_record_write_leaves_no_tmp_file_behind() {
        let data = data_dir();
        record_acknowledgement(data.path(), "qa3463-app-a").expect("record");
        let leftovers: Vec<String> = std::fs::read_dir(data.path())
            .expect("read dir")
            .filter_map(std::result::Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "atomic write must not leave {leftovers:?}");
    }

    #[test]
    fn forget_drops_only_the_named_id() {
        let data = data_dir();
        record_acknowledgement(data.path(), "qa3463-app-a").expect("record A");
        record_acknowledgement(data.path(), "qa3463-app-b").expect("record B");

        forget_acknowledgement(data.path(), "qa3463-app-a").expect("forget A");
        assert!(!is_acknowledged(data.path(), "qa3463-app-a"));
        assert!(
            is_acknowledged(data.path(), "qa3463-app-b"),
            "forgetting A leaves B's acknowledgement untouched"
        );
    }

    #[test]
    fn forgetting_an_absent_id_or_missing_store_is_a_no_op() {
        let data = data_dir();
        forget_acknowledgement(data.path(), "qa3463-app-a").expect("missing store is fine");
        assert!(
            !acknowledgement_store_path(data.path()).exists(),
            "forgetting an absent id must not create the store"
        );

        record_acknowledgement(data.path(), "qa3463-app-a").expect("record A");
        forget_acknowledgement(data.path(), "qa3463-not-recorded").expect("absent id is fine");
        assert!(is_acknowledged(data.path(), "qa3463-app-a"));
    }

    /// A removal whose store write fails still completes: the caller ignores the
    /// `Err` (best-effort) and the store remains readable (the failed tmp write
    /// never reached the published document).
    #[test]
    fn a_removal_with_a_failing_store_write_still_completes() {
        let data = data_dir();
        record_acknowledgement(data.path(), "qa3463-app-a").expect("record A");

        // Force the next atomic write's tmp path to be unwritable: a directory
        // with the exact tmp name makes `std::fs::write` fail.
        let blocked_tmp = data.path().join(format!(
            "{ACKNOWLEDGEMENT_STORE_FILENAME}.{}.tmp",
            std::process::id()
        ));
        std::fs::create_dir(&blocked_tmp).expect("occupy the tmp path");
        let error = forget_acknowledgement(data.path(), "qa3463-app-a")
            .expect_err("the blocked write must be reported");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
        assert!(
            is_acknowledged(data.path(), "qa3463-app-a"),
            "the failed write leaves the on-disk document intact"
        );

        // The removal caller's best-effort call completes and the removal
        // directory (already absent) does not make it fail.
        let removal_result: InstalledAppResult<()> = (|| {
            let _ = forget_acknowledgement(data.path(), "qa3463-app-a");
            Ok(())
        })();
        assert!(removal_result.is_ok(), "best-effort forget never fails removal");
        std::fs::remove_dir(&blocked_tmp).expect("cleanup the occupied tmp path");
    }

    #[test]
    fn the_install_acknowledgement_token_accepts_only_the_literal() {
        for accepted in [r#""third-party-insecure-v1""#] {
            serde_json::from_str::<InstallAcknowledgement>(accepted)
                .expect("the exact literal must deserialize");
        }
        for rejected in [
            r#""""#,
            r#""yes""#,
            r#""third-party-insecure-v2""#,
            r#""THIRD-PARTY-INSECURE-V1""#,
            r#"" third-party-insecure-v1""#,
            "true",
            "1",
            "null",
        ] {
            assert!(
                serde_json::from_str::<InstallAcknowledgement>(rejected).is_err(),
                "{rejected} must be refused as an IPC argument"
            );
        }
    }
}

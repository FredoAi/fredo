//! The advisory package security-check Tauri command (Spec #3491, ST-3).
//!
//! Exactly ONE command lives here:
//!
//! | Command | Args (camelCase) | Success | Failure |
//! |---|---|---|---|
//! | [`installed_app_security_check`] | `archivePath?: string` (absent **or blank** ⇒ native picker; dismissed ⇒ `{"kind":"cancelled"}`) | [`InstalledAppSecurityCheckOutcome`] | [`InstalledAppError`] (one of the frozen 22) |
//!
//! # Order of operations
//!
//! 1. Resolve the package path through the SHIPPED `commands_install` helpers
//!    (`pick_archive` / `resolve_archive_path` — the same picker title and
//!    `zip` filter, the same blank-is-absent rule, the same non-existent-path
//!    `io_error`). A dismissed picker returns `Cancelled` and touches nothing.
//! 2. Run the SHARED validation preflight
//!    ([`super::store::validate_archive_for_install`]) BEFORE any companion
//!    call, so an invalid archive/manifest or an already-installed id rejects
//!    with the exact install-path refusal code, order and detail and returns
//!    **no report**.
//! 3. Build the bounded, data-only digest ([`super::security_check::build_digest`]).
//! 4. Read the composition-root-managed
//!    [`CompanionOneShotState`](crate::infrastructure::companion::CompanionOneShotState)
//!    (an absent holder is `could_not_complete` / `companion_unavailable`) and
//!    run [`super::security_check::run_security_check`].
//! 5. Return `Report { report }`.
//!
//! # Advisory only, nothing at startup
//!
//! This command is advisory: it installs nothing, writes no file, performs no
//! network I/O and starts no engine (the companion adapter refuses an unhealthy
//! engine instead of lazily starting it). No check result is an
//! [`super::InstalledAppRefusalCode`], and no code path blocks or refuses an
//! install because of a check result. Nothing calls this at startup — it runs
//! only when the user asks for a check.
//!
//! The cross-application rule is kept: this module imports the shared
//! infrastructure seam (`CompanionOneShotState`) and NEVER the companion engine
//! application; the composition root (`lib.rs`) installs the engine adapter.

use std::path::PathBuf;

use tauri::Manager;

use crate::infrastructure::companion::CompanionOneShotState;

use super::commands_install::{app_data_dir, pick_archive, resolve_archive_path};
use super::manifest::AppManifest;
use super::security_check::{self, InstalledAppSecurityCheckOutcome, SecurityCheckDigest};
use super::store;
use super::{InstalledAppError, InstalledAppRefusalCode, InstalledAppResult};

/// The resolved package path for one security check, or `None` when the user
/// dismissed the native picker.
///
/// Reuses the shipped [`resolve_archive_path`] rule so the check and the
/// install path cannot drift on what a blank argument means or on the
/// non-existent-path `io_error`. The ONLY difference is the dismissal: an
/// install refuses a dismissed picker with `io_error`, while the advisory check
/// reports [`InstalledAppSecurityCheckOutcome::Cancelled`] and installs nothing.
fn resolve_check_archive(
    archive_path: Option<&str>,
    picked: Option<PathBuf>,
) -> InstalledAppResult<Option<PathBuf>> {
    let named = archive_path.map(str::trim).filter(|value| !value.is_empty());
    if named.is_none() && picked.is_none() {
        return Ok(None);
    }
    resolve_archive_path(named, picked).map(Some)
}

/// Run the advisory companion security check for a picked package archive.
///
/// `archivePath` absent (or blank) opens the native picker; a dismissed picker
/// returns [`InstalledAppSecurityCheckOutcome::Cancelled`] and nothing else
/// happens. An invalid archive/manifest or an already-installed id rejects with
/// the SAME [`InstalledAppError`] the install path produces (one shared
/// preflight) and returns no report. Every companion or reply failure returns
/// `could_not_complete` with one closed reason — never `pass`.
#[tauri::command]
pub async fn installed_app_security_check(
    app: tauri::AppHandle,
    archive_path: Option<String>,
) -> InstalledAppResult<InstalledAppSecurityCheckOutcome> {
    // Resolve the package path with the SHIPPED picker/resolve helpers: absent
    // or blank opens the native picker, and a dismissed picker is `Cancelled`.
    let named = archive_path.as_deref().map(str::trim).filter(|value| !value.is_empty());
    let picked = if named.is_some() {
        None
    } else {
        pick_archive().await?
    };
    let Some(path) = resolve_check_archive(archive_path.as_deref(), picked)? else {
        return Ok(InstalledAppSecurityCheckOutcome::Cancelled);
    };

    let data_dir = app_data_dir(&app)?;

    // Steps 1–2: the SHARED validation preflight + the bounded, data-only
    // digest. Both are synchronous reads of archive-declared sizes, so they run
    // on the blocking pool exactly like the install path; every refusal is the
    // install path's own `InstalledAppError` and returns NO report. Nothing is
    // written and no archive member is executed.
    let checked_archive = path.clone();
    let checked = tauri::async_runtime::spawn_blocking(
        move || -> InstalledAppResult<(AppManifest, SecurityCheckDigest)> {
            let store::ValidatedInstallSource {
                mut archive,
                index,
                manifest,
            } = store::validate_archive_for_install(&data_dir, &checked_archive)?;
            let digest = security_check::build_digest(&mut archive, &index, &manifest);
            Ok((manifest, digest))
        },
    )
    .await
    .map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::IoError,
            format!("the security check task could not be run: {error}"),
        )
    })?;
    let (manifest, digest) = checked?;

    // Step 3: the active companion one-shot source from the shared holder. An
    // ABSENT holder is never a panic: `run_security_check(None, …)` reports
    // `could_not_complete` / `companion_unavailable`.
    let companion = app
        .try_state::<CompanionOneShotState>()
        .and_then(|state| state.get());

    // Step 4: the advisory check. Every companion or reply failure maps to an
    // honest `could_not_complete` report; no arm can return `pass` without a
    // well-formed `pass` reply, and nothing here installs or blocks anything.
    let archive_path_text = path.to_string_lossy().into_owned();
    let report =
        security_check::run_security_check(companion, &archive_path_text, &manifest, &digest)
            .await;
    Ok(InstalledAppSecurityCheckOutcome::Report { report })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A dismissed picker (absent/blank argument and no pick) resolves to
    /// `None` — the command maps that to `Cancelled` without validating,
    /// calling the companion or writing anything.
    #[test]
    fn a_dismissed_picker_resolves_to_none() {
        assert_eq!(
            resolve_check_archive(None, None).expect("dismissed"),
            None,
            "absent path + no pick is a dismissal"
        );
        assert_eq!(
            resolve_check_archive(Some("   "), None).expect("dismissed"),
            None,
            "a blank path is treated as absent, exactly like the install path"
        );
    }

    /// A blank argument falls back to the picked file, byte-identically to the
    /// install path's `resolve_archive_path` rule.
    #[test]
    fn a_blank_archive_path_falls_back_to_the_picked_file() {
        let picked = Some(PathBuf::from("C:/tmp/package.zip"));
        assert_eq!(
            resolve_check_archive(Some("   "), picked.clone()).expect("picked"),
            Some(PathBuf::from("C:/tmp/package.zip")),
            "a blank argument is not a file name"
        );
        assert_eq!(
            resolve_check_archive(None, picked).expect("picked"),
            Some(PathBuf::from("C:/tmp/package.zip"))
        );
    }

    /// An explicit non-existent path stays the shipped `io_error`, and an
    /// existing named path wins over any pick.
    #[test]
    fn a_named_path_keeps_the_shipped_existence_rule() {
        let error = resolve_check_archive(Some("C:/definitely/not/here.zip"), None)
            .expect_err("absent path");
        assert_eq!(error.code, InstalledAppRefusalCode::IoError);
        assert!(error.detail.contains("here.zip"));

        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("chosen.zip");
        std::fs::write(&path, b"not read here").expect("write");
        let resolved = resolve_check_archive(
            Some(path.to_string_lossy().as_ref()),
            Some(PathBuf::from("C:/ignored/other.zip")),
        )
        .expect("named path");
        assert_eq!(resolved, Some(path));
    }

    /// The command surface this module owns is exactly ONE command, with the
    /// two-argument shape the plan binds, and the order of operations is the
    /// one AC-1/AC-3/AC-4 require: picker → shared preflight → digest →
    /// companion holder → advisory report; no install, no write, no engine
    /// application import.
    #[test]
    fn the_module_owns_exactly_the_security_check_command_in_the_bound_order() {
        let source = include_str!("commands_security.rs");
        // Scan PRODUCT source only: the `#[cfg(test)]` module below quotes the
        // attribute marker in its own assertions, and counting those would make
        // this guard count itself.
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);

        let attribute = ["#[tauri", "::command]"].concat();
        assert_eq!(
            product.matches(&attribute).count(),
            1,
            "commands_security.rs must carry exactly installed_app_security_check"
        );
        assert!(product.contains("pub async fn installed_app_security_check("));
        assert!(
            product.contains("app: tauri::AppHandle,"),
            "the command takes the AppHandle for the managed holder and app-data dir"
        );
        assert!(
            product.contains("archive_path: Option<String>,"),
            "the command takes the optional archivePath argument"
        );
        assert!(
            product.contains("InstalledAppResult<InstalledAppSecurityCheckOutcome>"),
            "the command returns the bound outcome type"
        );

        // The picker/resolve helpers are the SHIPPED ones — never a local copy.
        assert!(product.contains("use super::commands_install::{app_data_dir, pick_archive, resolve_archive_path}"));
        assert!(product.contains("pick_archive().await"));
        assert!(product.contains("resolve_check_archive("));
        assert!(product.contains("InstalledAppSecurityCheckOutcome::Cancelled"));

        // Cast + order: the CODE sites (not the doc links, which carry the same
        // names without a call): picker → cancel arm → shared preflight → digest
        // → holder → companion call.
        let pick_at = product.find("pick_archive().await").expect("picker call");
        let cancel_at = product
            .find("return Ok(InstalledAppSecurityCheckOutcome::Cancelled)")
            .expect("cancelled arm");
        let validate_at = product
            .find("store::validate_archive_for_install(&data_dir, &checked_archive)")
            .expect("shared preflight call");
        let digest_at = product
            .find("security_check::build_digest(&mut archive, &index, &manifest)")
            .expect("digest builder call");
        let holder_at = product
            .find("try_state::<CompanionOneShotState>()")
            .expect("managed holder read");
        let check_at = product
            .find("security_check::run_security_check(companion")
            .expect("security check call");
        assert!(
            pick_at < cancel_at && cancel_at < validate_at,
            "picker/cancel precede the preflight"
        );
        assert!(
            validate_at < digest_at && digest_at < holder_at && holder_at < check_at,
            "preflight -> digest -> holder -> check"
        );

        // Advisory only: no install call, no file write, no network, no engine
        // application import, no engine command.
        for forbidden in [
            "install_archive",
            "install_archive_with_mode",
            "std::fs::write",
            "File::create",
            "TcpStream",
            "reqwest",
            "ureq",
            "http://",
            "https://",
            "llm_server",
            "EngineCommand",
            "tokio::spawn",
            "#[allow",
        ] {
            assert!(
                !product.contains(forbidden),
                "commands_security.rs must not contain `{forbidden}`"
            );
        }
        // The one spawn form the repo allows (the blocking pool) is used for the
        // synchronous archive reads, never a bare thread spawn.
        assert!(product.contains("tauri::async_runtime::spawn_blocking"));
    }
}

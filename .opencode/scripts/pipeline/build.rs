//! Resolve the identity of the tree THIS BUILD reads and stamp it into the binary
//! as `cargo:rustc-env` constants.
//!
//! This is the ONLY place the identity is resolved (AC-2): the emit path reads the
//! stamped value through a compile-time macro and performs no spawn, no file read
//! and no per-event resolution. The rule itself — the value grammar, the sentinel
//! grammar and the `git` argv — lives in `src/build_identity.rs`, which is
//! `#[path]`-included here AND declared by the crate, so the two sides cannot
//! drift.
//!
//! The three AC-3 traps this file answers:
//! 1. a worktree sha names *a* commit, not the artefact's — every query runs
//!    `git -C <CARGO_MANIFEST_DIR>`, i.e. against the tree the build read, and the
//!    value always names that tree (`@trunk` / `@<basename>`);
//! 2. a dirty tree is not that commit — `+dirty` from `git status --porcelain`;
//! 3. a stale build script keeps the OLD sha invisibly — `cargo:rerun-if-changed`
//!    is declared for the package root, `HEAD` and the RESOLVED REF, so a source
//!    edit and a ref-only move both re-run this script.

use std::process::Command;

#[path = "src/build_identity.rs"]
mod build_identity;

fn main() {
    // The crate reads `IDENTITY_KEY` from this same file; assert the frozen literal
    // once here so a rename reddens the build instead of stranding every reader
    // with a present-but-unreadable attribute.
    assert_eq!(
        build_identity::IDENTITY_KEY,
        "fredo.pipeline.build",
        "IDENTITY_KEY drifted from the frozen contract"
    );

    // The crate half of the shared module is gated on the `identity_reader` cfg,
    // which is declared in `Cargo.toml`'s `[lints.rust]` table and set HERE for
    // the package's own targets only — so `embedded()`'s `env!` cannot fire in this
    // script, where the variable it reads has not been emitted yet.
    println!("cargo::rustc-check-cfg=cfg(identity_reader)");
    println!("cargo::rustc-cfg=identity_reader");


    // CF-1: the build script's CWD is the package root and `CARGO_MANIFEST_DIR` is
    // set. Both are asserted, not assumed: the `#[path]` include above only
    // resolves because it is relative to THIS file, and the root is stamped below
    // as provenance so a reader can see which package was built.
    let pkg = match std::env::var("CARGO_MANIFEST_DIR") {
        Ok(dir) if !dir.trim().is_empty() => dir.trim().replace('\\', "/"),
        _ => {
            stamp(
                &build_identity::sentinel(build_identity::SENTINEL_GIT_FAILED),
                "",
                false,
                "unknown",
                "",
            );
            return;
        }
    };

    // CF-2: printing ANY `cargo:rerun-if-changed` DISABLES the package-wide default
    // rerun, so the package root is named explicitly — otherwise a source edit
    // would stop triggering this script and the value would go stale (trap 3).
    println!("cargo:rerun-if-changed={}", pkg);

    // CF-5: re-run this script when the lever's value changes (AC-4's build-time
    // switch). A RUNTIME value can never change what the binary carries.
    println!("cargo:rerun-if-env-changed=FREDO_PIPELINE_BUILD_IDENTITY");

    let lever = std::env::var("FREDO_PIPELINE_BUILD_IDENTITY").unwrap_or_default();
    if lever.trim() == build_identity::LEVER_DISABLED {
        stamp(
            &build_identity::sentinel(build_identity::SENTINEL_DISABLED),
            "",
            false,
            "unknown",
            &pkg,
        );
        return;
    }

    // Trap 3: the two files a ref-only move touches. `HEAD` covers a detached
    // checkout (a worktree is created detached) and a branch switch; the RESOLVED
    // REF covers an ordinary commit on the checked-out branch, where `HEAD` itself
    // does not move.
    if let Some(path) = git_path(&pkg, "HEAD") {
        println!("cargo:rerun-if-changed={}", path);
    }
    if let Some(branch) = git_stdout(&pkg, build_identity::GIT_REF_ARGV) {
        if branch != "HEAD" {
            if let Some(path) = git_path(&pkg, &format!("refs/heads/{}", branch)) {
                println!("cargo:rerun-if-changed={}", path);
            }
        }
    }

    // Trap 1: resolve FROM the package root, never from the process CWD.
    let toplevel = git_stdout(&pkg, build_identity::GIT_TOPLEVEL_ARGV);
    let tree = build_identity::tree_member(
        toplevel.as_deref().unwrap_or(&pkg),
        is_linked_worktree(&pkg),
    );
    let dirty = git_stdout(&pkg, build_identity::GIT_STATUS_ARGV)
        .map(|s| !s.is_empty())
        .unwrap_or(false);

    // Trap 2 + AC-4: the identity, or the sentinel naming WHY it could not be
    // resolved. Never blank, never omitted, never fabricated.
    let head = head_commit(&pkg);
    let identity = match &toplevel {
        None => build_identity::sentinel(build_identity::SENTINEL_NOT_A_GIT_TREE),
        Some(_) => match &head {
            Ok(commit) => build_identity::identity_or_sentinel(
                Some(commit.as_str()),
                dirty,
                &tree,
                build_identity::SENTINEL_GIT_FAILED,
            ),
            Err(reason) => build_identity::sentinel(reason),
        },
    };
    let commit = head.unwrap_or_default();

    stamp(&identity, &commit, dirty, &tree, &pkg);
}

/// Emit the five `cargo:rustc-env` constants. CF-4: a CHANGED value here
/// re-fingerprints the crate, so a build-script rerun with a new value
/// RECOMPILES the binary — which is what makes trap 3 observable at all.
fn stamp(identity: &str, commit: &str, dirty: bool, tree: &str, root: &str) {
    println!("cargo:rustc-env=FREDO_PIPELINE_BUILD_IDENTITY={}", identity);
    println!("cargo:rustc-env=FREDO_PIPELINE_BUILD_COMMIT={}", commit);
    println!(
        "cargo:rustc-env=FREDO_PIPELINE_BUILD_DIRTY={}",
        if dirty { "true" } else { "false" }
    );
    println!("cargo:rustc-env=FREDO_PIPELINE_BUILD_TREE={}", tree);
    println!("cargo:rustc-env=FREDO_PIPELINE_BUILD_ROOT={}", root);
}

/// `git -C <pkg> <argv>`, stdout trimmed. `None` when the command fails or answers
/// nothing — the caller decides which sentinel reason that is.
fn git_stdout(pkg: &str, argv: &[&str]) -> Option<String> {
    match git_capture(pkg, argv) {
        Some((true, stdout, _)) if !stdout.trim().is_empty() => Some(stdout.trim().to_string()),
        _ => None,
    }
}

/// The commit this build read. `Err(reason)` distinguishes an UNBORN/empty HEAD
/// (`no-commit`) from any other failure (`git-failed`), because the two are
/// different facts about the tree and AC-4 names them separately.
fn head_commit(pkg: &str) -> Result<String, &'static str> {
    match git_capture(pkg, build_identity::GIT_HEAD_ARGV) {
        Some((true, stdout, _)) if !stdout.trim().is_empty() => Ok(stdout.trim().to_string()),
        Some((_, _, stderr)) => {
            if stderr.to_lowercase().contains("head") {
                Err(build_identity::SENTINEL_NO_COMMIT)
            } else {
                Err(build_identity::SENTINEL_GIT_FAILED)
            }
        }
        None => Err(build_identity::SENTINEL_GIT_FAILED),
    }
}

/// A repo-relative git path, made ABSOLUTE (CF-3's absolute form) so the rerun
/// target is stable regardless of the build script's CWD. A git too old for
/// `--path-format` answers the plain form, which git already reports relative to
/// the package root — the `../`-relative fallback the plan names.
fn git_path(pkg: &str, path: &str) -> Option<String> {
    let absolute = [
        "rev-parse",
        "--path-format=absolute",
        "--git-path",
        path,
    ];
    if let Some(answer) = git_stdout(pkg, &absolute) {
        return Some(answer);
    }
    git_stdout(pkg, &["rev-parse", "--git-path", path])
}

/// Is this a LINKED worktree (a `.worktrees/<N>` checkout) rather than the primary
/// one? The git dir and the common git dir differ exactly when it is.
fn is_linked_worktree(pkg: &str) -> bool {
    match (
        git_stdout(pkg, build_identity::GIT_DIR_ARGV),
        git_stdout(pkg, build_identity::GIT_COMMON_DIR_ARGV),
    ) {
        (Some(dir), Some(common)) => dir != common,
        _ => false,
    }
}

/// Run `git -C <pkg> <argv>`, returning `(success, stdout, stderr)`.
fn git_capture(pkg: &str, argv: &[&str]) -> Option<(bool, String, String)> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(pkg).args(argv);
    let output = cmd.output().ok()?;
    Some((
        output.status.success(),
        String::from_utf8_lossy(&output.stdout).to_string(),
        String::from_utf8_lossy(&output.stderr).to_string(),
    ))
}

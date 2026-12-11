//! The build identity — ONE implementation of the value grammar, the sentinel
//! grammar and the `git` argv, `#[path]`-included by BOTH `build.rs` (which
//! RESOLVES the identity and stamps it) and the crate (which only ever READS the
//! stamped value).
//!
//! **Why one file for both.** AC-3 is about the BINARY, so the value must be
//! resolved before any writer can be trusted, and AC-1's stamp and AC-3's build
//! must agree on the grammar byte-for-byte. Two implementations of a grammar is
//! how a stamp and its reader drift apart, so the composition rule and the argv
//! live here and nowhere else.
//!
//! **Two compilation contexts, two halves.** A build script has no dependencies,
//! so everything here is std-only; and the crate must never be able to resolve
//! anything (AC-2's NFR is structural, not a review note), so the build-script
//! half is gated on `not(identity_reader)` — the cfg `build.rs` emits for the
//! package's own targets (`cargo::rustc-cfg`; declared in `Cargo.toml`'s
//! `[lints.rust]` table so the build script's own compilation, where the cfg is
//! legitimately absent, stays warning-free). The gate is also what keeps `env!`
//! out of the build script's compilation: `embedded()` reads the very variable
//! `build.rs` has not emitted yet at that point, so a plain `env!` there would be
//! a compile error rather than a value.
//!
//! Nothing in this file spawns, reads a file or touches the network.

// ── the frozen contract (compiled in BOTH contexts) ─────────────────────────

/// The attribute key every writer stamps and every reader groups on. FROZEN by
/// the plan's NAMES block: a rename here silently re-buckets every stamped event
/// into `unstamped`, so it is asserted at build time as well.
pub(crate) const IDENTITY_KEY: &str = "fredo.pipeline.build";

// ── the crate half: the value embedded at build time ───────────────────────

/// The identity the RUNNING BINARY embedded, read through a compile-time macro —
/// never a spawn, a file read or an env lookup at emit time (AC-2). `build.rs`
/// always emits the variable (a sentinel when resolution fails), so this is
/// non-blank by construction; the `#[cfg]` gate is only what keeps this function
/// out of the build script's own compilation.
#[cfg(identity_reader)]
pub(crate) fn embedded() -> &'static str {
    env!("FREDO_PIPELINE_BUILD_IDENTITY")
}

// ── the build-script half: the argv + the composition rule ─────────────────

/// The git argv the build script runs, resolved against the PACKAGE ROOT
/// (`git -C <CARGO_MANIFEST_DIR> …`). Named as data so the three facts AC-3
/// needs — which commit, which ref, whether the tree is dirty — are reviewable
/// in one place instead of embedded in shell strings.
#[cfg(not(identity_reader))]
pub(crate) const GIT_TOPLEVEL_ARGV: &[&str] = &["rev-parse", "--show-toplevel"];
#[cfg(not(identity_reader))]
pub(crate) const GIT_HEAD_ARGV: &[&str] = &["rev-parse", "HEAD"];
#[cfg(not(identity_reader))]
pub(crate) const GIT_REF_ARGV: &[&str] = &["rev-parse", "--abbrev-ref", "HEAD"];
#[cfg(not(identity_reader))]
pub(crate) const GIT_DIR_ARGV: &[&str] = &["rev-parse", "--git-dir"];
#[cfg(not(identity_reader))]
pub(crate) const GIT_COMMON_DIR_ARGV: &[&str] = &["rev-parse", "--git-common-dir"];
#[cfg(not(identity_reader))]
pub(crate) const GIT_STATUS_ARGV: &[&str] = &["status", "--porcelain"];

/// `<commit12>` — the identity names the commit, not the whole object id.
#[cfg(not(identity_reader))]
pub(crate) const COMMIT_LEN: usize = 12;

/// AC-4's four named sentinel reasons. Each is the `<reason>` of
/// `unresolved:<reason>`; there is no fifth spelling.
#[cfg(not(identity_reader))]
pub(crate) const SENTINEL_DISABLED: &str = "disabled";
#[cfg(not(identity_reader))]
pub(crate) const SENTINEL_NOT_A_GIT_TREE: &str = "not-a-git-tree";
#[cfg(not(identity_reader))]
pub(crate) const SENTINEL_NO_COMMIT: &str = "no-commit";
#[cfg(not(identity_reader))]
pub(crate) const SENTINEL_GIT_FAILED: &str = "git-failed";

/// The build-time lever's value that selects the `disabled` sentinel direction
/// (AC-4's unresolvable arm). Read at BUILD time only — a runtime value can never
/// change what the binary carries.
#[cfg(not(identity_reader))]
pub(crate) const LEVER_DISABLED: &str = "disabled";

/// The frozen value grammar: `<commit12>[+dirty][@<tree>]`.
#[cfg(not(identity_reader))]
pub(crate) fn compose(commit: &str, dirty: bool, tree: &str) -> String {
    let short: String = commit.trim().chars().take(COMMIT_LEN).collect();
    format!(
        "{}{}@{}",
        short,
        if dirty { "+dirty" } else { "" },
        tree
    )
}

/// The frozen sentinel grammar: `unresolved:<reason>`.
#[cfg(not(identity_reader))]
pub(crate) fn sentinel(reason: &str) -> String {
    format!("unresolved:{}", reason)
}

/// Compose the identity, or the sentinel when the commit could not be resolved.
/// `reason` names WHY (one of AC-4's four); the value is never blank and never
/// omitted, so a reader can tell "could not resolve" from "predates the stamp".
#[cfg(not(identity_reader))]
pub(crate) fn identity_or_sentinel(
    commit: Option<&str>,
    dirty: bool,
    tree: &str,
    reason: &str,
) -> String {
    match commit {
        Some(c) if !c.trim().is_empty() => compose(c, dirty, tree),
        _ => sentinel(reason),
    }
}

/// The tree member: `trunk` for the PRIMARY worktree, else the basename of the
/// linked worktree root (`.worktrees/3362` -> `3362`). A linked worktree's HEAD
/// is its own commit, so the value must name WHICH tree the build read.
#[cfg(not(identity_reader))]
pub(crate) fn tree_member(root: &str, linked: bool) -> String {
    if !linked {
        return "trunk".to_string();
    }
    let base = std::path::Path::new(root)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    if base.is_empty() {
        "worktree".to_string()
    } else {
        base
    }
}

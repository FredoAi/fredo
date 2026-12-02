//! Readings a gate decides on — the product-subtree measurement and its renderers.

use crate::prelude::*;


/// A short, single-line, quote-safe rendering of an external payload for an error
/// message: `<empty>` when blank, truncated to 120 chars. Never the whole blob.
pub(crate) fn summarise_payload(s: &str) -> String {
    let one = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.is_empty() {
        return "<empty>".to_string();
    }
    if one.chars().count() > 120 {
        let cut: String = one.chars().take(120).collect();
        return format!("`{}…`", cut);
    }
    format!("`{}`", one)
}


pub(crate) fn short_sha(s: &str) -> String {
    s.chars().take(8).collect()
}


/// Generated-artefact paths EXEMPT from the C1 product-subtree diff.
///
/// **This is a NAMED-PATH list, never a glob, never a directory, never a
/// predicate.** C1 exists to prove the product evidence was genuinely re-proved
/// against the tree that will ship, so a general "generated files don't count"
/// rule would let a slice ship real generated product output (a bundled asset, a
/// compiled manifest carrying behavioural content) and skip the re-serve that
/// proves it. Only a path whose content **cannot alter runtime behaviour** may
/// appear here, and each one carries its reason:
///
/// - `apps/tauri/src-tauri/gen/schemas/{acl-manifests,desktop-schema,windows-schema}.json`
///   — **derived from `COMMAND_MANIFEST` by `build.rs` (`tauri_build`), and
///   `COMMAND_MANIFEST` is what the tree is: behaviour is fixed by the manifest,
///   not by its own machine-readable self-description.** These files are the
///   published schema OF the command surface; regenerating them describes a
///   command-surface change that the manifest (a product path that is NOT exempt)
///   already forces a re-serve for. Exempting them only removes the re-serve for
///   the artefact-only commit the schema staleness gate now makes routine.
///
/// `gen/schemas/capabilities.json` is deliberately NOT exempt: it is not one of
/// the three files the gate validates, so it must keep owing a re-serve.
///
/// A candidate path passes this list only if it can be added with a reason of the
/// same shape — "it is derived from X, and X (not this file) determines the
/// behaviour". Red-then-green pins live in `test-scripts.ps1`.
pub(crate) const GENERATED_SCHEMA_ARTEFACTS: [&str; 3] = [
    ":(exclude)apps/tauri/src-tauri/gen/schemas/acl-manifests.json",
    ":(exclude)apps/tauri/src-tauri/gen/schemas/desktop-schema.json",
    ":(exclude)apps/tauri/src-tauri/gen/schemas/windows-schema.json",
];


/// The product subtree the pipeline's re-serve question is about: the paths whose
/// content can change how Fredo BEHAVES.
///
/// This is the ONE pathspec. Both consumers of "is this the same product?" — C1's
/// env-evidence check (`check_env_evidence`) and the close guard
/// (`verification_status` → `sha_ok`) — read it from here, so the two can never
/// disagree about what "product" means.
pub(crate) const PRODUCT_SUBTREE_PATHS: [&str; 5] = [
    "apps", "package.json", "pnpm-lock.yaml", "apps/tauri/src-tauri/Cargo.toml", "Cargo.lock",
];


/// Did the PRODUCT subtree change between two commits?
///
/// **ONE function, ONE exit-code mapping, and every reader goes through it.** The
/// out-of-process instrument `.opencode/scripts/product-subtree-diff.ps1` answers the
/// same question for an agent (`0 = UNCHANGED`, `2 = CHANGED`, anything else =
/// cannot measure), but a shell call from the machine would give this predicate a
/// SECOND exit-code-to-verdict mapping — and a tolerance implemented twice is a
/// tolerance that diverges. The divergence is invisible until one consumer admits
/// something the other refuses, which is exactly what #3243 hit: C1 tolerated a
/// docs-only commit after a serve, the close guard did not, and a COMPLETED spec
/// could not close. Both callers therefore call THIS function; the script keeps
/// serving the agent-facing leg only.
///
/// **Exit-code semantics, documented once (here):**
/// - `0` → `Measured::Known(true)`  — UNCHANGED (the product subtree is identical)
/// - `1` → `Measured::Known(false)` — CHANGED   (a product byte differs)
/// - anything else (2+, a signal, a timeout, an un-spawnable git) →
///   `Measured::Unknown(why)` — the measurement did NOT complete.
///
/// The third arm is G-523 applied to this guard: "unknown as unchanged" is exactly
/// the collapse the three-state carrier prevents. An unreadable diff is a
/// MEASUREMENT failure that the caller must surface, never a silent "same", and
/// never a confident "changed — re-serve" either.
///
/// The `GENERATED_SCHEMA_ARTEFACTS` exclusions are part of the pathspec here, not a
/// caller-side decoration, so both consumers inherit the same exemption.
pub(crate) fn product_subtree_unchanged(tested: &str, intended: &str) -> Measured<bool> {
    let tested = tested.trim();
    let intended = intended.trim();
    if tested.is_empty() || intended.is_empty() {
        return Measured::Unknown(format!(
            "a commit to compare is missing (tested '{}', intended '{}') — cannot measure the product subtree",
            tested, intended
        ));
    }
    if tested.eq_ignore_ascii_case(intended) {
        return Measured::Known(true);
    }
    let mut args: Vec<&str> = vec!["diff", "--quiet", tested, intended, "--"];
    args.extend(PRODUCT_SUBTREE_PATHS.iter().copied());
    args.extend(GENERATED_SCHEMA_ARTEFACTS.iter().copied());
    match run_cmd_exit("git", &args) {
        // 0 = UNCHANGED, 1 = CHANGED. These are the only two statuses `git diff
        // --quiet` defines for its verdict; everything else is the measurement
        // failing, and the caller fails CLOSED with the reason named.
        Ok((0, _, _)) => Measured::Known(true),
        Ok((1, _, _)) => Measured::Known(false),
        Ok((code, _, err)) => {
            let detail = err.trim();
            let suffix = if detail.is_empty() { String::new() } else { format!(" — {}", summarise_payload(detail)) };
            Measured::Unknown(format!(
                "`git diff --quiet {} {}` over the product subtree exited {} — not a verdict (0=UNCHANGED, 1=CHANGED){}",
                short_sha(tested), short_sha(intended), code, suffix
            ))
        }
        Err(e) => Measured::Unknown(format!(
            "`git diff --quiet {} {}` over the product subtree could not run: {}",
            short_sha(tested), short_sha(intended), e
        )),
    }
}


/// The product paths that DIFFER between two commits, for the refusal text only.
///
/// Called EXCLUSIVELY on the `Measured::Known(false)` (CHANGED) arm, where the
/// verdict is already decided, so a failure here degrades the MESSAGE and can
/// never widen or narrow the verdict: it returns an empty list and the refusal
/// still refuses. It is therefore deliberately NOT a second gate — it maps an
/// already-known oid difference to a path list for a human reader, and it holds
/// no exit-code-to-verdict mapping (that lives once, in
/// `product_subtree_unchanged`).
///
/// The alternative — refusing with "the product subtree CHANGED" and no paths —
/// names a verdict without naming its evidence: the reader cannot tell a
/// behaviour-bearing `apps/**` edit from a lockfile churn, so the only move left
/// is to re-diff by hand.
pub(crate) fn changed_product_paths(tested: &str, intended: &str) -> Vec<String> {
    let mut args: Vec<&str> = vec!["diff", "--name-only", tested, intended, "--"];
    args.extend(PRODUCT_SUBTREE_PATHS.iter().copied());
    args.extend(GENERATED_SCHEMA_ARTEFACTS.iter().copied());
    match run_cmd("git", &args) {
        Ok(out) => out
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect(),
        Err(_) => Vec::new(),
    }
}


/// Render a path list for a refusal: the paths, capped so a whole-subtree change
/// does not bury the message, with the true count always stated.
pub(crate) fn render_path_list(paths: &[String]) -> String {
    const SHOWN: usize = 12;
    if paths.is_empty() {
        return String::new();
    }
    let mut s = format!(" — changed product path(s), {} total: ", paths.len());
    s.push_str(&paths.iter().take(SHOWN).cloned().collect::<Vec<_>>().join(", "));
    if paths.len() > SHOWN {
        s.push_str(&format!(", … {} more", paths.len() - SHOWN));
    }
    s
}


/// A bare commit sha accepted from a verdict's `Tested commit:` line: 7–40 ASCII
/// hex characters (git's abbreviated..full range), with nothing else. The offline
/// simulator's synthetic ref id (`mock-sha`) is accepted ONLY under `FREDO_MOCK_GH=1`
/// — production verdicts must stamp a real hex sha.
pub(crate) fn is_hex_sha(s: &str) -> bool {
    // NAMED SURVIVOR (AC4): verdict-input validation, not a world selection. The
    // offline simulator's synthetic HEAD id (`mock-sha`) must be accepted only under
    // the simulated world; production verdicts still need a real hex sha.
    if crate::adapters::mock::mock_mode() && s == "mock-sha" {
        return true;
    }
    (7..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit())
}


/// Normalize a path for comparison: resolve against `root` when relative,
/// canonicalize when possible, forward slashes, trim a trailing separator.
pub(crate) fn normalize_path_for_compare(p: &str, root: &Path) -> String {
    let t = p.trim();
    if t.is_empty() { return String::new(); }
    let pb = PathBuf::from(t);
    let abs = if pb.is_absolute() { pb } else { root.join(pb) };
    let canon = abs.canonicalize().unwrap_or(abs);
    let mut s = canon.to_string_lossy().replace('\\', "/");
    while s.len() > 1 && s.ends_with('/') { s.pop(); }
    s
}

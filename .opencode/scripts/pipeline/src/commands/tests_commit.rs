//! `tests-commit` — persist a feature suite to `main`.

use crate::prelude::*;


/// `tests-commit` — thin command module (ST-6 / AC2): actor gate (G1a), then the app flow.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    crate::app::verb_flows::tests_commit_flow(a)
}


/// The result of a [`persist_tests`] run.
pub(crate) struct PersistReport {
    /// Number of commits added to `main` — one per CHANGED included path.
    pub(crate) written: usize,
    /// Number of included paths whose LF-normalized bytes already equal `main`.
    pub(crate) unchanged: usize,
}


/// Persist one feature-domain test suite `.opencode/tests/<feature>/` to `main`.
/// Returns a [`PersistReport`] counting the included paths COMMITTED (changed)
/// and the included paths ALREADY equal to `main` (`written == 0 && unchanged == 0`
/// when the suite does not exist yet). Reused by the `tests-commit` action and the
/// transition side-effect.
///
/// The WHOLE feature directory is persisted — every regular file at any depth that the
/// REPOSITORY'S IGNORE RULES DO NOT EXCLUDE — not just top-level `*.md`. A QA suite
/// legitimately carries executable levers (`scripts/*.ps1`) and fixtures (`fixtures/**`);
/// persisting only markdown dropped them from `main` SILENTLY and forced a developer to
/// commit them on the spec branch instead (#3197). Silence is the defect: anything that
/// cannot be persisted is collected and the call REFUSES LOUDLY, naming every unpersisted
/// path.
///
/// **The ignore filter (#3237).** `git check-ignore` decides which paths are excluded
/// (`git_ignored_paths` documents why the question must be asked of git), and every
/// EXCLUDED path is NAMED in the action's output. Dropping them silently would make the
/// "the whole feature dir is persisted" claim untrue without saying so — an ignored
/// evidence log is a legitimate resident of the suite directory, so the set difference is
/// information, not noise. There is deliberately NO bypass switch: the persisted set is
/// the set `git add` would accept, and a flag that commits ignored files would restore the
/// exact defect (`main` tracking 2 MB transcripts the spec branch does not).
///
/// TEXT content is persisted LF-normalized (CRLF→LF) and BINARY content is persisted
/// byte-exact — `normalize_line_endings` documents why. The Contents API write bypasses
/// git's clean filter, so an un-normalized write of a Windows working tree (CRLF) put
/// CRLF blobs on `main` while every git-committed blob on `spec/<N>` carries LF, and
/// `sync-spec-branch` then conflicted on EOL alone across whole files (#3145).
pub(crate) fn persist_tests(feature: &str) -> anyhow::Result<PersistReport> {
    let root = project_root()?;
    let dir = root.join(".opencode").join("tests").join(feature);
    if !dir.is_dir() {
        return Ok(PersistReport { written: 0, unchanged: 0 });
    }
    // Recursive, order-stable walk of the feature directory.
    fn walk(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out);
            } else if path.is_file() {
                out.push(path);
            }
        }
    }
    let mut files: Vec<std::path::PathBuf> = Vec::new();
    walk(&dir, &mut files);
    files.sort();
    if files.is_empty() {
        return Ok(PersistReport { written: 0, unchanged: 0 });
    }
    // (absolute path, repo-relative path) — the repo-relative form is what the Contents
    // API writes AND what `git check-ignore` must be asked about, so both derive from ONE
    // computation and cannot disagree.
    let entries: Vec<(std::path::PathBuf, String)> = files
        .iter()
        .map(|path| {
            let rel_suffix = path.strip_prefix(&dir).unwrap_or(path).to_string_lossy().replace('\\', "/");
            (path.clone(), format!(".opencode/tests/{}/{}", feature, rel_suffix))
        })
        .collect();
    // THE IGNORE FILTER: ask the repository which of these it excludes. A measurement
    // failure propagates (fail closed — see `git_ignored_paths`).
    let rels: Vec<String> = entries.iter().map(|(_, rel)| rel.clone()).collect();
    let ignored = git_ignored_paths(&root, &rels)?;
    let (excluded, included): (Vec<(std::path::PathBuf, String)>, Vec<(std::path::PathBuf, String)>) =
        entries.into_iter().partition(|(_, rel)| ignored.iter().any(|i| i == rel));
    if !excluded.is_empty() {
        println!(
            "IGNORED (NOT persisted — excluded by the repository's own ignore rules, as `git check-ignore` reports; named so the persisted set is never silently smaller than the directory): {}",
            excluded.iter().map(|(_, rel)| rel.as_str()).collect::<Vec<_>>().join(", ")
        );
    }
    if included.is_empty() {
        println!(
            "TESTS COMMITTED: feature '{}' (0 file(s)) to main — every path in the suite directory ({}) is excluded by the repository's ignore rules",
            feature,
            excluded.len()
        );
        return Ok(PersistReport { written: 0, unchanged: 0 });
    }
    let repo = gh_repo()?;
    let mut persisted: Vec<std::path::PathBuf> = Vec::with_capacity(included.len());
    let mut failed: Vec<String> = Vec::new();
    let mut written = 0usize;
    let mut unchanged = 0usize;
    for (path, rel) in &included {
        let rel_suffix = rel
            .strip_prefix(&format!(".opencode/tests/{}/", feature))
            .unwrap_or(rel.as_str())
            .to_string();
        let bytes = match std::fs::read(path) {
            Ok(b) => b,
            Err(e) => { failed.push(format!("{} (read failed: {})", rel, e)); continue; }
        };
        let bytes = normalize_line_endings(bytes);
        // The remote copy is compared inside `upsert_file_if_changed`: a path whose
        // LF-normalized bytes already equal `main` is NOT re-PUT (no commit).
        match upsert_file_if_changed(&repo, "main", rel, &bytes, &format!("tests({}): update {}", feature, rel_suffix)) {
            Ok(UpsertOutcome::Written) => { written += 1; persisted.push(path.clone()); }
            Ok(UpsertOutcome::Unchanged) => { unchanged += 1; persisted.push(path.clone()); }
            Err(e) => failed.push(format!("{} ({})", rel, e)),
        }
    }
    if !failed.is_empty() {
        anyhow::bail!(
            "{} of {} suite path(s) under .opencode/tests/{} were NOT persisted to main — nothing below is on `main`: {}",
            failed.len(), included.len(), feature, failed.join(", ")
        );
    }
    if written > 0 {
        println!("TESTS COMMITTED: feature '{}' ({} file(s) committed, {} already current) to main", feature, written, unchanged);
    } else if unchanged > 0 {
        println!("TESTS ALREADY CURRENT: feature '{}' — all {} path(s) already equal main; zero commits added", feature, unchanged);
    }
    // G-200: the Contents-API write advances `origin/main` while the ROOT
    // checkout keeps the seeded suite files dirty (and, on `main`, its local ref
    // lagging). A later branch switch then aborts with "Your local changes /
    // untracked working tree files would be overwritten" even when the content is
    // byte-identical upstream. Best-effort safe reconcile. Never fatal — the
    // upstream suite is already persisted.
    //
    // The note states BOTH facts in one clause: the delivery SUCCEEDED (the writes above
    // are already on `main`) and ONLY the local reconcile was skipped. The earlier
    // wording ("local checkout sync skipped: <git error>") read as a failure of the
    // delivery, one screen under a success line (#3237).
    if let Err(e) = sync_root_checkout_after_tests_commit(&persisted) {
        println!(
            "NOTE: delivery to `main` SUCCEEDED ({} file(s) persisted); only the best-effort local checkout sync was skipped: {}",
            persisted.len(), e
        );
    }
    Ok(PersistReport { written, unchanged })
}

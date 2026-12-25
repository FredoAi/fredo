//! The mock `git` world — refs, worktree registry, branch provenance and the
//! simulated serving record.

use crate::prelude::*;
use crate::adapters::mock::{mock_ensure_dir, mock_file, mock_read, mock_write};


// ── Mock worktree registry (#3197) ───────────────────────────────────────────
// A real linked worktree is REGISTERED with the main checkout (`git worktree
// list`). The mock keeps the same bookkeeping in a `worktrees` file (one absolute
// path per line) so the harness can pin identity behaviour — reuse, removal and
// registration — instead of an empty dir that merely looks like a worktree.

pub(crate) fn mock_worktree_list() -> Vec<String> {
    std::fs::read_to_string(mock_file(&["worktrees"]))
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}


pub(crate) fn mock_worktree_write(entries: &[String]) -> anyhow::Result<()> {
    let path = mock_file(&["worktrees"]);
    if entries.is_empty() {
        let _ = std::fs::remove_file(&path);
        return Ok(());
    }
    mock_write(&path, &format!("{}\n", entries.join("\n")))
}


pub(crate) fn mock_worktree_register(dir: &Path) -> anyhow::Result<()> {
    let key = norm_path(&dir.to_string_lossy());
    let mut entries = mock_worktree_list();
    if !entries.iter().any(|e| norm_path(e) == key) {
        entries.push(dir.to_string_lossy().to_string());
        mock_worktree_write(&entries)?;
    }
    Ok(())
}


pub(crate) fn mock_worktree_deregister(dir: &Path) -> anyhow::Result<()> {
    let key = norm_path(&dir.to_string_lossy());
    let entries: Vec<String> = mock_worktree_list().into_iter().filter(|e| norm_path(e) != key).collect();
    mock_worktree_write(&entries)
}


/// `git worktree prune` — drop registrations whose directory is gone.
pub(crate) fn mock_worktree_prune() -> anyhow::Result<()> {
    let entries: Vec<String> = mock_worktree_list()
        .into_iter()
        .filter(|e| std::path::Path::new(e).is_dir())
        .collect();
    mock_worktree_write(&entries)
}


/// A registered mock worktree, or a dir that carries its own `.git` marker, is
/// its own checkout root. (The marker case keeps the "reuse an existing worktree"
/// path exercisable without a real gitdir to link to.)
pub(crate) fn mock_is_worktree_root(dir: &Path) -> bool {
    let key = norm_path(&dir.to_string_lossy());
    mock_worktree_list().iter().any(|e| norm_path(e) == key) || dir.join(".git").exists()
}


/// Emulate the `git` commands the state machine uses, against the mock store.
pub(crate) fn mock_git(args: &[&str]) -> anyhow::Result<String> {
    // `git -C <dir> <sub> ...` — the worktree actions resolve a tree's identity
    // through `-C`, so the mock must honour that context: a plain directory must
    // resolve to the ENCLOSING checkout, exactly like real git (that identity is
    // what #3197's honesty gate compares against).
    if args.first() == Some(&"-C") {
        let dir = args.get(1).copied().unwrap_or("");
        let start = args.len().min(2);
        return mock_git_in(dir, &args[start..]);
    }
    mock_git_in("", args)
}


/// The mock's status-shaped git surface — for the callers that read git's exit
/// status as a VERDICT rather than as success/failure: `git diff --quiet` over the
/// product subtree (0 = UNCHANGED, 1 = CHANGED, anything else = could not measure)
/// and `git check-ignore` over a suite's paths (0 = some are ignored, 1 = none is,
/// anything else = the question could not be answered — #3237).
///
/// `mock_git` answers in `Result`, which cannot express "the command ran fine and the
/// answer is NO" — folding "they differ" into an error is exactly the G-523 collapse
/// the production predicate exists to avoid. This returns `(code, stdout, stderr)`
/// so the offline harness exercises the SAME three-arm mapping the live path uses.
///
/// The `--quiet` verdict is modelled EXPLICITLY and the default is FAIL-CLOSED:
///
/// - `product-subtree-same` → 0 (UNCHANGED) — the docs/pipeline-only delta the
///   tolerance exists for (#3243).
/// - `diff-fail`            → 2 (the measurement did not complete).
/// - anything else          → 1 (CHANGED).
///
/// That default is what keeps the existing pins honest: the superseded-head leg
/// stamps `pr-head-sha` with a different oid and NO `product-subtree-same` marker,
/// so the close guard still refuses it. A tolerance that admitted everything would
/// turn that pin green and prove nothing (G-520). Every other command routes through
/// `mock_git` and reports its own outcome honestly.
pub(crate) fn mock_git_status(args: &[&str]) -> anyhow::Result<(i32, String, String)> {
    // A leading `-C <dir>` is resolved by the mock ADAPTER (the simulated world has no
    // checkout directories), so the MODELLED arms below must look at the effective
    // (dir-stripped) argv — otherwise `git -C <root> <sub>` never reaches them and the
    // answer would depend on whether the caller prefixed a directory. The full argv is
    // still what `mock_git` receives, so every other command keeps its routing.
    let eff: &[&str] = if args.first() == Some(&"-C") { &args[args.len().min(2)..] } else { args };
    let sub = eff.first().copied().unwrap_or("");
    if sub == "diff" && eff.iter().any(|a| *a == "--quiet") {
        if mock_file(&["diff-fail"]).exists() {
            // 2 = the probe itself failed (a bad revision / a ref that will not
            // resolve) — the third state the predicate must not collapse.
            return Ok((2, String::new(), "fatal: bad object (mock)".to_string()));
        }
        if mock_file(&["product-subtree-same"]).exists() {
            return Ok((0, String::new(), String::new()));
        }
        return Ok((1, String::new(), String::new()));
    }
    // `git check-ignore -- <paths>` (#3237): `tests-commit` asks the repository which
    // suite paths its ignore rules exclude. The simulated world answers from a store
    // file (`check-ignore`, one repo-relative path per line = the EXCLUDED set), and
    // models all THREE arms so the offline harness can drive both directions plus the
    // measurement failure:
    //   0 (stdout names the ignored subset) — at least one path is excluded;
    //   1 (empty stdout)                   — a MEASURED ZERO, nothing is excluded;
    //   2 (stderr)                         — the question could not be answered
    //                                        (`check-ignore-fail`), which must never
    //                                        read as "nothing is ignored".
    if sub == "check-ignore" {
        if mock_file(&["check-ignore-fail"]).exists() {
            return Ok((2, String::new(), "fatal: not a git repository (mock)".to_string()));
        }
        let requested = eff.iter().skip_while(|a| **a != "--").skip(1).copied().collect::<Vec<_>>();
        let excluded = mock_read(&mock_file(&["check-ignore"]))
            .map(|raw| {
                raw.lines()
                    .map(|l| l.trim().replace('\\', "/"))
                    .filter(|l| !l.is_empty())
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        let hits: Vec<String> = requested
            .iter()
            .map(|p| p.trim().replace('\\', "/"))
            .filter(|p| excluded.iter().any(|e| e == p))
            .collect();
        if hits.is_empty() {
            return Ok((1, String::new(), String::new()));
        }
        return Ok((0, hits.join("\n"), String::new()));
    }
    // Every other command: its own result, mapped. A modelled failure carries the
    // failure code so the caller's third arm sees it (never a false verdict).
    match mock_git(args) {
        Ok(out) => Ok((0, out, String::new())),
        Err(e) => Ok((-1, String::new(), e.to_string())),
    }
}


pub(crate) fn mock_git_in(cwd: &str, args: &[&str]) -> anyhow::Result<String> {
    let sub = args.first().copied().unwrap_or("");
    match sub {
        "fetch" => {
            // git fetch origin / git fetch origin spec/N — refresh the
            // remote-tracking ref model and record the attempt. `remote-tip-sha`
            // holds the freshly-pushed tip; a fetch copies it into
            // `remote-tracking-sha`, so the machine can prove its resolve happened
            // AFTER the fetch (the stale-base harness leg).
            //
            // MEASUREMENT-FAILURE MODEL (#3241). A transient fetch failure is the
            // exact live trigger of the failure-vs-zero defect, so the harness must
            // be able to produce one:
            //   `fetch-fail-main`  → `git fetch origin main` fails with a TRANSPORT
            //                        error (non-empty stderr), modelling a network blip.
            //   `fetch-fail-spec`  → `git fetch origin spec/<N>` fails likewise.
            //   `fetch-fail-bare`  → `git fetch origin` (the broad refresh) fails.
            // The stderr is non-empty on purpose: a real transport failure always
            // prints something, and the machine's absence-vs-failure split keys on
            // that (a genuine "no matching ref" is silent).
            let target = args.iter().skip(2).find(|a| !a.starts_with('-')).copied().unwrap_or("origin");
            let failed = match target {
                "main" => mock_file(&["fetch-fail-main"]).exists(),
                "origin" => mock_file(&["fetch-fail-bare"]).exists(),
                other => mock_file(&["fetch-fail-spec"]).exists() && other.starts_with("spec/"),
            };
            if failed {
                anyhow::bail!(
                    "git fetch origin {} failed: fatal: unable to access 'https://github.com/fredo/mock.git/': Could not resolve host: github.com",
                    target
                );
            }
            mock_write(&mock_file(&["last-fetch"]), target)?;
            if let Some(fresh) = mock_read(&mock_file(&["remote-tip-sha"])) {
                let fresh = fresh.trim().to_string();
                if !fresh.is_empty() {
                    mock_write(&mock_file(&["remote-tracking-sha"]), &fresh)?;
                }
            }
            Ok(String::new())
        }
        "rev-list" => {
            // git rev-list --count origin/main..FETCH_HEAD
            if args.iter().any(|a| *a == "--count") {
                // ── root/trunk currency probes (AC-1, #3611) ──────────────────
                // A range-DISCRIMINATED branch keyed on the EXACT range token, so a
                // currency drive can never answer for `commits_beyond_main`'s
                // `origin/main..FETCH_HEAD` probe (G-524's dimension rule):
                //   `HEAD..origin/main`  -> `root-behind-trunk` (content = the behind
                //                           count; default 0)
                //   `origin/main..HEAD`  -> `root-ahead-trunk` (content = the ahead
                //                           count; default 0)
                //   any range, when `root-currency-fail` is present -> the probe BAILS
                //                           (drives R-1b's unmeasured arm)
                if mock_file(&["root-currency-fail"]).exists() {
                    anyhow::bail!("git rev-list --count failed: fatal: bad object origin/main (mock root-currency-fail)");
                }
                if args.contains(&"HEAD..origin/main") {
                    let n = mock_read(&mock_file(&["root-behind-trunk"]))
                        .and_then(|c| c.trim().parse::<u64>().ok())
                        .unwrap_or(0);
                    return Ok(n.to_string());
                }
                if args.contains(&"origin/main..HEAD") {
                    let n = mock_read(&mock_file(&["root-ahead-trunk"]))
                        .and_then(|c| c.trim().parse::<u64>().ok())
                        .unwrap_or(0);
                    return Ok(n.to_string());
                }
                // MEASUREMENT-FAILURE MODEL (#3241): `rev-list-fail` makes the count
                // itself fail (a corrupt object store / a ref that will not resolve),
                // and `rev-list-garbage` makes it succeed with an unparseable value —
                // the two ways step 3 of `spec_branch_ahead` can be unmeasurable.
                if mock_file(&["rev-list-fail"]).exists() {
                    anyhow::bail!("git rev-list --count failed: fatal: bad object origin/main");
                }
                if mock_file(&["rev-list-garbage"]).exists() {
                    return Ok("not-a-number".to_string());
                }
                let branch = mock_read(&mock_file(&["last-fetch"])).unwrap_or_default();
                let branch = branch.trim().trim_start_matches("origin/");
                return Ok(mock_commits_ahead(branch).to_string());
            }
            Ok(String::new())
        }
        "status" => {
            // git [-C <dir>] status --porcelain. When `-C` names a tree, the store
            // marker `worktree-dirty` (its content = the path, or `*` for any) makes
            // THAT tree report uncommitted changes — so the harness can prove the
            // removal guard judges the right tree (#3197). Without `-C` the marker
            // is irrelevant: a plain dir must never inherit a worktree's dirt.
            if !cwd.is_empty() {
                if let Some(marker) = mock_read(&mock_file(&["worktree-dirty"])) {
                    let m = marker.trim();
                    if m == "*" || norm_path(m) == norm_path(cwd) {
                        return Ok(" M dirty.txt".to_string());
                    }
                }
            }
            // git status --porcelain -- <paths>. The mock reports the named paths as
            // modified when the `maint-dirty` marker exists, so `maint-pr` can be
            // exercised offline (the test that drives it writes the marker).
            // `align-dirty` models the serving root's uncommitted set for align-root
            // (content = one path per line).
            if cwd.is_empty() && mock_file(&["align-dirty"]).exists() {
                let raw = mock_read(&mock_file(&["align-dirty"])).unwrap_or_default();
                let out: Vec<String> = raw.lines()
                    .map(|l| l.trim())
                    .filter(|l| !l.is_empty())
                    .map(|l| format!(" M {}", l))
                    .collect();
                return Ok(out.join("\n"));
            }
            if mock_file(&["maint-dirty"]).exists() {
                let mut out = String::new();
                let mut after = false;
                let mut specs: Vec<&str> = Vec::new();
                for a in args.iter().skip(1) {
                    if *a == "--" {
                        after = true;
                        continue;
                    }
                    if after {
                        specs.push(a);
                        out.push_str(&format!(" M {}\n", a));
                    }
                }
                // An UNTRACKED path is reported by a pathspec-scoped status too, when
                // its path falls under one of the pathspecs — real git unions them, and
                // a mock that dropped them made a declared set look stale (declared, not
                // dirty) for exactly the foreign-artefact shape this guard exists for.
                if let Some(raw) = mock_read(&mock_file(&["dirty-untracked"])) {
                    for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                        if specs.iter().any(|s| *s == l || l.strip_prefix(*s).map(|r| r.starts_with('/')).unwrap_or(false)) {
                            out.push_str(&format!("?? {}\n", l));
                        }
                    }
                }
                // Only a PATHSPEC-scoped call produces output; a full status falls
                // through to the union of the #3192 dirty markers below.
                if !out.is_empty() {
                    return Ok(out.trim_end().to_string());
                }
            }
            // #3192: the FULL working-tree dirty set (a `git status --porcelain` with
            // no pathspec) is modelled by two markers — `dirty-content` (REAL content
            // changes) and `dirty-eol-only` (EOL-only artefacts with no content
            // change). `maint-base-equal` (#3145) models a dirty path whose content
            // equals the PR base (`origin/main`) but not HEAD. All report as modified
            // here; `git diff --numstat` / `--ignore-cr-at-eol` tell them apart below.
            // `dirty-untracked` (#3243) declares newly created paths — the canonical
            // foreign-spec artefact shape.
            {
                let mut out = String::new();
                for marker in ["dirty-content", "dirty-eol-only", "maint-base-equal", "maint-base-idx-head"] {
                    if let Some(raw) = mock_read(&mock_file(&[marker])) {
                        for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                            out.push_str(&format!(" M {}\n", l));
                        }
                    }
                }
                if let Some(raw) = mock_read(&mock_file(&["dirty-untracked"])) {
                    for l in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                        out.push_str(&format!("?? {}\n", l));
                    }
                }
                // `status-trim-first` reproduces the #3145 ROOT bug offline: the real
                // `run_with_timeout` `.trim()`ed the whole result, stripping the FIRST
                // status line's leading space (a valid ` M` status char), which shifted
                // the first path by one byte and made `porcelain_path` return a WRONG
                // path (`.gitattributes` → `gitattributes`). Emit the same corruption
                // here so the parser's robustness is pinned by a test.
                if mock_file(&["status-trim-first"]).exists() && !out.is_empty() {
                    out = out[1..].to_string();
                }
                if !out.is_empty() {
                    return Ok(out.trim_end().to_string());
                }
            }
            Ok(String::new())
        }
        "add" => {
            // Record the `git add` argv so a pin can assert the STAGED set names only
            // the declared paths (#3336, M2/AC3) — mirroring `last-pr-merge-args`.
            // Reading the staged set off the source text would be a grep, not a
            // measurement of what RAN; the reviewer sees the exact argv the machine
            // handed `git`.
            let _ = mock_write(&mock_file(&["last-git-add-args"]), &args.join(" "));
            Ok(String::new())
        }
        "commit" => Ok(String::new()),
        "ls-remote" => {
            // MEASUREMENT-FAILURE MODEL (#3241): `ls-remote-fail` makes the READ
            // itself fail (a transport/auth error) — the fact that used to be
            // indistinguishable from "the ref is absent". The presence probe below
            // must report that as UNKNOWN, never as "gone".
            if mock_file(&["ls-remote-fail"]).exists() {
                anyhow::bail!(
                    "git ls-remote origin failed: fatal: unable to access 'https://github.com/fredo/mock.git/': Could not resolve host: github.com"
                );
            }
            // git ls-remote --exit-code origin refs/heads/<branch> — a legacy form
            // kept for any caller still using it: absent FAILS (that is the
            // conflating shape, and nothing in the machine may rely on it).
            if args.iter().any(|a| *a == "--exit-code") {
                let branch = args.last().map(|s| s.to_string()).unwrap_or_default();
                let branch = branch.strip_prefix("refs/heads/").map(|s| s.to_string()).unwrap_or(branch);
                let branch = branch.strip_prefix("origin/").map(|s| s.to_string()).unwrap_or(branch);
                if mock_ref_exists(&branch) {
                    return Ok(String::new());
                }
                anyhow::bail!("git ls-remote --exit-code: branch `{}` not found", branch);
            }
            // git ls-remote origin refs/heads/<branch> — the UNAMBIGUOUS presence
            // probe `remote_branch_state` uses: one line when present, EMPTY output
            // when absent, error only when the read itself failed. An explicit
            // `refs/heads/...` refspec is what distinguishes it from the `--heads`
            // listing below.
            if let Some(refspec) = args.iter().skip(1).find(|a| a.starts_with("refs/heads/")) {
                let branch = refspec.strip_prefix("refs/heads/").unwrap_or(refspec);
                if mock_ref_exists(branch) {
                    return Ok(format!("{}\t{}", "0".repeat(40), refspec));
                }
                return Ok(String::new());
            }
            // git ls-remote --heads origin — every remote head, one line each:
            // `<40-hex-sha>\trefs/heads/<branch>`.
            if args.iter().any(|a| *a == "--heads") {
                // `ls-remote-empty` models a read that EXITS 0 and returns NO heads at
                // all. That is the shape the landing-population scan must read as
                // UNMEASURABLE, never as "no other work exists" (G-524): without a
                // lever for it the fail-closed arm is unreachable offline and the pin
                // would prove only that an always-true branch is always true.
                if mock_file(&["ls-remote-empty"]).exists() {
                    return Ok(String::new());
                }
                let mut out = String::new();
                // The TRUNK is a fact of `origin`, not a pushed ref: a repository with
                // no heads is not a repository, so an empty listing must mean "the read
                // failed", never "nobody pushed yet". Modelling `main` here is what
                // makes that distinction real instead of assumed.
                out.push_str(&format!("{}\trefs/heads/main\n", mock_synth_tip_sha("main")));
                for name in mock_list_refs(&mock_file(&["refs"])) {
                    // PROVENANCE (#3243): `branch-paths/<branch>` declares a synthetic
                    // tree for that head (one repo-relative path per line) so the
                    // ownership guard can attribute a dirty path to ANOTHER live spec
                    // offline. The line carries a DETERMINISTIC sha derived from the
                    // branch — otherwise every head shares the one placeholder id and
                    // "the blob is that branch's committed copy" is indistinguishable
                    // from "every branch has the same blob" (an assertion that cannot
                    // fail, G-520). `main` and the closing spec's branch are given
                    // different shas the same way, so the byte-identity predicate is
                    // exercised in the direction it is meant to discriminate.
                    let sha = mock_synth_tip_sha(&name);
                    out.push_str(&format!("{}\trefs/heads/{}\n", sha, name));
                }
                return Ok(out.trim_end().to_string());
            }
            Ok(String::new())
        }
        "cat-file" => {
            // git cat-file -e <rev>:<path> — does `rev` carry the path? (the
            // ownership guard's PRESENCE signal). Exit 0 when the synthetic tree
            // declared for that branch lists it, else the exact "does not exist"
            // failure. Without a declaration the branch carries nothing — so a
            // harness that never declares a tree cannot accidentally attribute.
            let spec = args.iter().skip(1).find(|a| !a.starts_with('-')).copied().unwrap_or("");
            let (branch, path) = mock_split_rev_path(spec);
            if mock_branch_carries(&branch, &path) {
                return Ok(String::new());
            }
            anyhow::bail!("fatal: path '{}' does not exist in '{}'", path, spec);
        }
        "hash-object" => {
            // git hash-object -- <path> — the blob id of the WORKING TREE bytes. The
            // mock cannot hash real content, so it uses the file's byte length and a
            // short content digest: enough to tell two DIFFERENT files apart (which
            // is all the byte-identity predicate discriminates), and never the
            // branch-derived `rev_blob` form, so "worktree equals that branch's
            // committed copy" cannot be true by construction.
            let path = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied().unwrap_or("");
            let full = project_root()?.join(path);
            let Ok(bytes) = std::fs::read(&full) else {
                anyhow::bail!("fatal: could not open '{}' for reading", path);
            };
            let mut h: u64 = 0xcbf29ce484222325;
            for b in &bytes {
                h ^= *b as u64;
                h = h.wrapping_mul(0x100000001b3);
            }
            // Under mock mode a store-declared blob wins, so the harness can express
            // "these bytes are exactly that spec's committed copy" without shipping
            // the file into the repo root (two specs are live; the root is theirs).
            if let Some(raw) = mock_read(&mock_file(&["wt-blobs"])) {
                for line in raw.lines() {
                    let Some((p, blob)) = line.split_once('\t') else { continue };
                    if p.trim() == path {
                        return Ok(blob.trim().to_string());
                    }
                }
            }
            Ok(format!("w{:016x}{:x}", h, bytes.len()))
        }
        "rev-parse" => {
            // MEASUREMENT-FAILURE MODEL (#3201): `rev-parse-fail` makes the ref read
            // itself fail (a corrupt object store / an unreadable repo), so a caller
            // that must distinguish "the tip did not move" from "I could not read
            // the tip" can be driven into the third arm. Without it the mock always
            // resolves something and the UNMEASURED arm is unreachable offline.
            if mock_file(&["rev-parse-fail"]).exists() {
                anyhow::bail!("git rev-parse failed: fatal: bad revision (simulated unreadable repository)");
            }
            // git -C <path> rev-parse --show-toplevel — the worktree identity probe
            // (#3197). A `.git`-marked dir is its own root; any other existing dir
            // resolves to the ENCLOSING checkout (the repo root), and a missing dir
            // fails exactly like real git.
            if args.iter().any(|a| *a == "--show-toplevel") {
                if cwd.is_empty() {
                    return Ok(project_root()?.to_string_lossy().to_string());
                }
                let dir = PathBuf::from(cwd);
                if !dir.is_dir() {
                    anyhow::bail!("git -C {} rev-parse: cannot change to '{}'", cwd, cwd);
                }
                if mock_is_worktree_root(&dir) {
                    return Ok(dir.to_string_lossy().to_string());
                }
                return Ok(project_root()?.to_string_lossy().to_string());
            }
            // git rev-parse --verify --quiet refs/heads/<branch> (or
            // `refs/remotes/origin/<branch>` / `origin/<branch>` — the forms the
            // align-root / serving guards use).
            if args.iter().any(|a| *a == "--verify") {
                let raw = args.last().copied().unwrap_or("");
                let branch = raw
                    .strip_prefix("refs/remotes/origin/")
                    .or_else(|| raw.strip_prefix("refs/heads/"))
                    .or_else(|| raw.strip_prefix("origin/"))
                    .unwrap_or(raw);
                if mock_ref_exists(branch) || mock_local_ref_exists(branch) {
                    return Ok(mock_tracking_sha(raw));
                }
                anyhow::bail!("git rev-parse --verify: branch `{}` not found", branch);
            }
            // git rev-parse --abbrev-ref HEAD → the simulated checkout branch.
            if args.iter().any(|a| *a == "--abbrev-ref") {
                return Ok("spec/mock".into());
            }
            // git rev-parse <rev>:<path> — the blob id `rev` stores for `path` (the
            // ownership guard's BYTE-IDENTITY signal). Checked BEFORE the bare-ref
            // arm below, which would otherwise swallow it and hand back `mock-sha`.
            if let Some(spec) = args.iter().skip(1).find(|a| !a.starts_with('-') && a.contains(':')) {
                let (branch, path) = mock_split_rev_path(spec);
                if let Some(blob) = mock_branch_blob(&branch, &path) {
                    return Ok(blob);
                }
                anyhow::bail!("fatal: path '{}' exists on disk, but not in '{}'", path, spec);
            }
            // Bare `git rev-parse <ref>` (e.g. `origin/main`, `origin/spec/N`, `HEAD`):
            // the mock has no commit graph, so every resolvable ref is the one
            // synthetic commit id the mock store reports (`remote-tracking-sha` for a
            // remote-tracking ref when the refresh model is armed).
            if args.iter().skip(1).any(|a| !a.starts_with('-')) {
                let raw = args.iter().skip(1).find(|a| !a.starts_with('-')).copied().unwrap_or("");
                return Ok(mock_tracking_sha(raw));
            }
            Ok(String::new())
        }
        "merge" => {
            // git merge --no-ff -m <msg> origin/main — the `sync-spec-branch` merge in
            // its throwaway worktree. `spec-merge-conflict` makes it conflict so the
            // abort-and-report path is exercised offline; `--abort` always no-ops.
            if args.iter().any(|a| *a == "--abort") {
                return Ok(String::new());
            }
            if mock_file(&["spec-merge-conflict"]).exists() {
                anyhow::bail!("merge conflict");
            }
            Ok(String::new())
        }
        "checkout" => {
            // git checkout <source> -- <path> — the RECONCILE of a provably-lossless
            // dirty path to the revision its content already equals (maint-pr, #3145).
            // The mock has no worktree, so the observable is the recorded path.
            if args.iter().any(|a| *a == "--") {
                if let Some(p) = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied() {
                    // Record `<source>\t<path>`: the reconcile makes the path equal that
                    // source on BOTH parts, which the diff model below reflects — so the
                    // reconcile's post-write verification passes.
                    let source = args.get(1).copied().unwrap_or("");
                    let entry = format!("{}\t{}", source, p);
                    let mut cur = mock_read(&mock_file(&["maint-reconciled"])).unwrap_or_default();
                    if !cur.lines().any(|l| l == entry) {
                        cur.push_str(&entry);
                        cur.push('\n');
                        mock_write(&mock_file(&["maint-reconciled"]), &cur)?;
                    }
                }
                return Ok(String::new());
            }
            // git checkout -b|-B <branch> [start] (create/reset a LOCAL ref).
            if args.iter().any(|a| *a == "-b" || *a == "-B") {
                // Real git REFUSES the switch when a tracked path is modified against
                // the current branch and would be overwritten — even when its WORKTREE
                // content already equals the target (a ` M` path: index still at HEAD).
                // `maint-base-equal` (worktree+index == base) and `maint-base-idx-head`
                // (worktree == base, index == HEAD) both model such a path, so the mock
                // refuses until each has been reconciled above (recorded in
                // `maint-reconciled`) — the exact live error (#3145).
                let reconciled = mock_read(&mock_file(&["maint-reconciled"])).unwrap_or_default();
                let is_reconciled = |p: &str| reconciled.lines().any(|l| l.split('\t').nth(1) == Some(p));
                let mut unreconciled: Vec<String> = Vec::new();
                for marker in ["maint-base-equal", "maint-base-idx-head"] {
                    if let Some(raw) = mock_read(&mock_file(&[marker])) {
                        for p in raw.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                            if !is_reconciled(p) {
                                unreconciled.push(p.to_string());
                            }
                        }
                    }
                }
                if !unreconciled.is_empty() {
                    anyhow::bail!(
                        "error: Your local changes to the following files would be overwritten by checkout:\n\t{}\nPlease commit your changes or stash them before you switch branches.\nAborting",
                        unreconciled.join("\n\t")
                    );
                }
                let branch = args.get(2).copied().unwrap_or("");
                if !branch.is_empty() {
                    mock_local_ref_write(branch)?;
                }
                // Record the start point so the harness can assert the maint branch
                // was based on `origin/main` rather than the spec tip/HEAD (#3075).
                if let Some(start) = args.get(3) {
                    mock_write(&mock_file(&["checkout-base"]), start)?;
                }
            }
            Ok(String::new())
        }
        "diff" => {
            // git diff --name-only --diff-filter=U — the unmerged paths of a failed
            // merge (the `sync-spec-branch` conflict report). `spec-merge-conflict`
            // declares the conflict and its paths so the loud refusal is testable.
            if args.iter().any(|a| a.starts_with("--diff-filter")) {
                if mock_file(&["spec-merge-conflict"]).exists() {
                    return Ok("docs/SETUP.md\nFAQ.md".to_string());
                }
                return Ok(String::new());
            }
            // git diff --name-only HEAD origin/main -- <paths>: the mock does not
            // model commit trees, so an identical tree is the default. The
            // `maint-base-diverged` marker models main having moved a gate-edited
            // path, driving the loud-failure (G-1976) branch deterministically.
            if args.iter().any(|a| *a == "--name-only") {
                // #3192: the FULL HEAD↔origin/main changed set (`maint-pr`'s checkout
                // cleanliness check) — content = one path per line.
                if mock_file(&["head-diverged"]).exists() {
                    return Ok(mock_read(&mock_file(&["head-diverged"])).unwrap_or_default().trim().to_string());
                }
                // align-root: the paths whose content differs between HEAD and the
                // target commit (content = one path per line). Intersected with
                // `align-dirty`, this models the overwrite-conflict refusal.
                if mock_file(&["align-target-changed"]).exists() {
                    return Ok(mock_read(&mock_file(&["align-target-changed"])).unwrap_or_default().trim().to_string());
                }
                // PRODUCT-DOC path list (#3201 gate 3): the `maint-pr-waive` emptiness
                // measurement. Keyed on the PRODUCT-DOC pathspec so it cannot answer
                // for another spec's probe — and it MUST come before the
                // `maint-base-diverged` arm below, which returns
                // `docs/ARCHITECTURE.md` for ANY `--name-only` probe and would
                // otherwise make every waiver look owed (a false refusal that looks
                // like a working gate — G-524's dimension rule).
                // The discriminator must be the EXACT `PRODUCT_DOC_PATHS` set, not
                // "the pathspec happens to contain `docs/ARCHITECTURE.md`": `maint-pr`
                // passes its own ten-entry `PATHS`, which CONTAINS the five docs, so a
                // containment test answered for BOTH probes and shadowed the
                // `maint-base-diverged` arm below — making the G-1976 clobber refusal
                // unreachable and turning its pin red (arms that answer for a probe
                // they do not own: G-524's dimension rule).
                let doc_pathspec = args.iter().position(|a| *a == "--")
                    .map(|i| {
                        let mut spec: Vec<&str> = args[i + 1..].to_vec();
                        spec.sort_unstable();
                        let mut want: Vec<&str> = PRODUCT_DOC_PATHS.to_vec();
                        want.sort_unstable();
                        spec == want
                    })
                    .unwrap_or(false);
                if doc_pathspec {
                    // `waive-doc-diff` declares the paths the product-doc diff reports
                    // (one per line). Absent => EMPTY, which is the live #3201 state
                    // measured by command (`git diff origin/main -- <the five docs>`).
                    if let Some(raw) = mock_read(&mock_file(&["waive-doc-diff"])) {
                        return Ok(raw.trim().to_string());
                    }
                    return Ok(String::new());
                }
                // PRODUCT-SUBTREE path list (#3243): the close guard's CHANGED arm
                // names the product paths that differ. Keyed on the PRODUCT pathspec
                // (a `--`-delimited `apps` entry), so it cannot answer for an
                // unrelated `--name-only` probe — a marker that fires on every
                // `--name-only` would be indistinguishable from a real reading
                // (G-524's dimension rule).
                let product_pathspec = args.iter().position(|a| *a == "--")
                    .map(|i| args[i + 1..].iter().any(|a| *a == "apps"))
                    .unwrap_or(false);
                if product_pathspec {
                    if let Some(raw) = mock_read(&mock_file(&["product-subtree-paths"])) {
                        return Ok(raw.trim().to_string());
                    }
                    return Ok(String::new());
                }
                if mock_file(&["maint-base-diverged"]).exists() {
                    return Ok("docs/ARCHITECTURE.md".to_string());
                }
                return Ok(String::new());
            }
            // #3192 / #3145: the content-loss exemption. `git diff --numstat -- <path>`
            // and `git diff --ignore-cr-at-eol [--cached] <rev> -- <path>`: a path listed
            // in `dirty-eol-only` (EOL-only vs HEAD) or `align-redundant` (content equals
            // the align target) carries NO content change for the rev it models, so both
            // outputs are empty for ANY rev probe. `maint-base-equal` models the #3145
            // base-relative case: an uncommitted path whose content EQUALS the PR base
            // (`origin/main`) but DIFFERS from HEAD — empty ONLY for the base-relative
            // probe, a real change for every HEAD-equality probe (fail closed). Every
            // other path reports a real change — default-to-real is the fail-closed
            // direction.
            if args.iter().any(|a| *a == "--numstat" || *a == "--ignore-cr-at-eol") {
                let path = args.iter().position(|a| *a == "--").and_then(|i| args.get(i + 1)).copied().unwrap_or("");
                // The revision the caller compares against, when it names one (the
                // `git diff --ignore-cr-at-eol <rev> -- <path>` form); the no-rev form
                // (worktree vs index) names none.
                let rev = args.iter().copied()
                    .skip(1)
                    .take_while(|a| *a != "--")
                    .find(|a| !a.starts_with('-'))
                    .unwrap_or("");
                let listed = |marker: &str| mock_read(&mock_file(&[marker]))
                    .map(|raw| raw.lines().any(|l| l.trim() == path))
                    .unwrap_or(false);
                // A path already RECONCILED to `rev` now equals it (both parts) — model
                // that so the reconcile's post-write verification passes.
                if mock_read(&mock_file(&["maint-reconciled"]))
                    .map(|raw| raw.lines().any(|l| l == format!("{}\t{}", rev, path)))
                    .unwrap_or(false)
                {
                    return Ok(String::new());
                }
                let eol_only = listed("dirty-eol-only");
                let redundant = listed("align-redundant");
                if eol_only || redundant {
                    return Ok(String::new());
                }
                if listed("maint-base-equal") && rev == "origin/main" {
                    return Ok(String::new());
                }
                // `maint-base-idx-head` (#3145, the `.gitattributes` shape): the WORKTREE
                // equals the PR base, the INDEX still equals HEAD — empty for the
                // worktree-vs-base and index-vs-HEAD probes, a real change for
                // worktree-vs-HEAD and index-vs-base. The classifier must still send it
                // to the BASE, and the reconcile asserts on BOTH parts.
                if listed("maint-base-idx-head") {
                    let cached = args.iter().any(|a| *a == "--cached");
                    if (!cached && rev == "origin/main") || (cached && rev == "HEAD") {
                        return Ok(String::new());
                    }
                }
                if args.iter().any(|a| *a == "--numstat") {
                    return Ok(format!("1\t0\t{}", path));
                }
                return Ok(format!(
                    "diff --git a/{p} b/{p}\n--- a/{p}\n+++ b/{p}\n@@ -1 +1 @@\n-a\n+b\n",
                    p = path
                ));
            }
            // git diff --quiet <branch> origin/main — the G-421 squash signature
            // check. Success (exit 0) means the trees are identical. Modelled from
            // the branch's ahead-count: a branch with round work on it differs.
            //
            // The PRODUCT-SUBTREE probe (`product_subtree_unchanged`, #3243) takes the
            // same `--quiet` shape but its verdict is an EXIT STATUS, not stdout — it
            // routes to `mock_git_exit` (armed by `product-subtree-same` /
            // `diff-fail`, default CHANGED). The C1 leg that runs offline is pinned in
            // `test-scripts.ps1` ("C1 generated-artefact exemption") against a
            // throwaway REAL repo, which is where the pathspec's behaviour is real.
            if args.iter().any(|a| *a == "--quiet") {
                let branch = args.iter().skip(1)
                    .find(|a| a.starts_with("spec/") || a.starts_with("feat/"))
                    .map(|s| s.to_string());
                match branch {
                    Some(b) if mock_commits_ahead(&b) > 0 => anyhow::bail!("git diff --quiet: trees differ"),
                    _ => return Ok(String::new()),
                }
            }
            Ok(String::new())
        }
        "update-ref" => {
            // git update-ref refs/heads/<branch> origin/main — move a LOCAL ref
            // without touching any worktree (the G-421 reseed / post-merge recreate).
            // A ref moved onto `main` carries no commits beyond it, so the ahead
            // counter resets (real git re-derives that from the commit graph).
            if let Some(target) = args.get(1) {
                let name = target.strip_prefix("refs/heads/").unwrap_or(target);
                if !name.is_empty() && !name.starts_with('-') {
                    mock_local_ref_write(name)?;
                    if args.get(2).map(|s| *s == "origin/main").unwrap_or(false) {
                        mock_set_commits_ahead(name, 0)?;
                    }
                }
            }
            Ok(String::new())
        }
        "push" => {
            // git push -u origin spec/N            → write the REMOTE ref
            // git push origin --delete spec/N      → remove the REMOTE ref (local stays,
            //                                         i.e. a GONE upstream)
            let deleting = args.iter().any(|a| *a == "--delete" || *a == "-d");
            if let Some(branch) = args.last() {
                let branch = branch.strip_prefix("origin/").map(|s| s.to_string()).unwrap_or_else(|| branch.to_string());
                if !branch.is_empty() && !branch.contains(':') && branch != "origin" {
                    if deleting {
                        mock_ref_delete(&branch)?;
                    } else {
                        mock_ref_write(&branch)?;
                        let _ = mock_local_ref_write(&branch);
                    }
                }
            }
            Ok(String::new())
        }
        "worktree" => {
            let op = args.get(1).copied().unwrap_or("");
            match op {
                "add" => {
                    // git worktree add --detach <path> <base>. Faithful shape: a real
                    // linked worktree ALWAYS carries a `.git` marker file and is
                    // registered with the main checkout — the mock writes both, so a
                    // post-condition check cannot pass against a fabricated empty dir
                    // (#3197). Harness levers (store markers, like `maint-dirty`):
                    //  - `worktree-add-noop`  → exit 0 without creating anything: the
                    //    exact #3197 symptom the action must refuse to call success.
                    //  - `worktree-add-fail`  → fail with git's own words.
                    let path = args.windows(2).find(|w| w[0] == "--detach").and_then(|w| w.get(1)).copied().unwrap_or("");
                    if mock_file(&["worktree-add-fail"]).exists() {
                        anyhow::bail!("git worktree add --detach {}: simulated failure", path);
                    }
                    if mock_file(&["worktree-add-noop"]).exists() {
                        return Ok(String::new());
                    }
                    if !path.is_empty() {
                        let dir = PathBuf::from(path);
                        mock_ensure_dir(&dir);
                        let _ = std::fs::write(dir.join(".git"), format!("gitdir: {}\n", dir.display()));
                        mock_worktree_register(&dir)?;
                    }
                    Ok(String::new())
                }
                "remove" => {
                    let path = args.get(2).copied().unwrap_or("");
                    if !path.is_empty() {
                        // Simulate real `git worktree remove`: it refuses a directory
                        // that still holds anything beyond the `.git` marker (the
                        // gitignored `node_modules`/`dist` "Directory not empty"
                        // failure from #2688/#633/#2700).
                        let p = PathBuf::from(path);
                        if p.is_dir() {
                            let entries = std::fs::read_dir(&p)
                                .map(|r| r.filter_map(|e| e.ok()).filter(|e| e.file_name() != ".git").count())
                                .unwrap_or(0);
                            if entries > 0 {
                                anyhow::bail!("git worktree remove: Directory not empty: {}", path);
                            }
                        }
                        let _ = std::fs::remove_dir_all(&p);
                        mock_worktree_deregister(&p)?;
                    }
                    Ok(String::new())
                }
                "prune" => {
                    mock_worktree_prune()?;
                    Ok(String::new())
                }
                "list" => {
                    // git worktree list --porcelain — one `worktree <abs path>` line
                    // per registration (the main checkout is always listed).
                    let mut out = format!("worktree {}\n", project_root()?.to_string_lossy());
                    for p in mock_worktree_list() {
                        out.push_str(&format!("worktree {}\n", p));
                    }
                    Ok(out.trim_end().to_string())
                }
                _ => Ok(String::new()),
            }
        }
        "clean" => {
            // git [(-C <dir>)] clean -fdX [<path>] — the remove-worktree pre-clean of
            // gitignored build artifacts. Simulated: wipe everything in the target
            // dir except the `.git` marker (ignored files only in reality), so the
            // subsequent `worktree remove` no longer fails.
            let target = if !cwd.is_empty() {
                Some(PathBuf::from(cwd))
            } else {
                args.last()
                    .filter(|a| !a.is_empty() && !a.starts_with('-'))
                    .map(PathBuf::from)
            };
            if let Some(p) = target {
                if p.is_dir() {
                    if let Ok(entries) = std::fs::read_dir(&p) {
                        for e in entries.filter_map(|e| e.ok()) {
                            if e.file_name() == ".git" {
                                continue;
                            }
                            let _ = if e.path().is_dir() {
                                std::fs::remove_dir_all(e.path())
                            } else {
                                std::fs::remove_file(e.path())
                            };
                        }
                    }
                }
            }
            Ok(String::new())
        }
        "for-each-ref" => {
            // git for-each-ref --format=%(refname:short) refs/heads → LOCAL branches
            let mut names = mock_list_refs(&mock_file(&["local-refs"]));
            names.sort();
            Ok(names.join("\n"))
        }
        "log" => {
            // `git log <ref> --since=… --format=%h|%an|%s` — the trunk-write bypass
            // detector's read. The mock has no commit graph, so the store declares the
            // LOG: `trunk-log` holds the `%h|%an|%s` lines the detector parses. Two
            // levers make both arms of the pin reachable offline:
            //   `trunk-log`       → the declared log (absent = an empty history).
            //   `log-fail`        → the READ itself fails, so the detector's
            //                        third state (UNKNOWN, never a clean zero) is
            //                        exercised rather than asserted.
            // The `--format` and `--since` arguments are validated rather than
            // ignored: a caller whose shape the mock silently accepted would pass a
            // pin that proves nothing about the real invocation (G-520).
            if mock_file(&["log-fail"]).exists() {
                anyhow::bail!(
                    "git log {} failed: fatal: your current branch does not have any commits (simulated unreadable history)",
                    TRUNK_REF
                );
            }
            if !args.iter().any(|a| a.starts_with("--format=%h|%an|%s")) {
                anyhow::bail!(
                    "mock git log: unsupported format (expected `--format=%h|%an|%s`): {}",
                    args.join(" ")
                );
            }
            if !args.iter().any(|a| a.starts_with("--since=")) {
                anyhow::bail!("mock git log: unsupported window (expected `--since=`): {}", args.join(" "));
            }
            Ok(mock_read(&mock_file(&["trunk-log"])).unwrap_or_default().trim_end().to_string())
        }
        "merge-base" => {
            // git merge-base --is-ancestor <name> main
            if args.iter().any(|a| *a == "--is-ancestor") {                // `spec-behind-main` declares a spec branch that does NOT descend from
                // the trunk (the #3198 shape: the trunk advanced under a live spec),
                // driving the G-421 descent re-check deterministically.
                if mock_file(&["spec-behind-main"]).exists() {
                    anyhow::bail!("git merge-base --is-ancestor: origin/main is not an ancestor");
                }
                // THE PER-COMMIT REFUSAL ARM (the machine-close proof): `off-trunk-commits`
                // names the shas that are NOT on the trunk, one per line. A sha matches
                // case-insensitively and by PREFIX in either direction (a short sha in
                // the declaration names a full sha in the store and vice versa), so the
                // harness can drive "declared commit is off-trunk" without moving the
                // global `spec-behind-main` lever every other descent pin relies on.
                let tested = args.iter().skip(1).find(|a| !a.starts_with('-')).copied().unwrap_or("");
                if let Some(raw) = mock_read(&mock_file(&["off-trunk-commits"])) {
                    let t = tested.trim().to_ascii_lowercase();
                    let off = raw.lines().any(|l| {
                        let l = l.trim().to_ascii_lowercase();
                        !l.is_empty() && !t.is_empty() && (l.starts_with(&t) || t.starts_with(&l))
                    });
                    if off {
                        anyhow::bail!(
                            "git merge-base --is-ancestor: `{}` is not an ancestor of `origin/main`",
                            tested
                        );
                    }
                }
                return Ok(String::new());
            }
            Ok(String::new())
        }
        "branch" => {
            // git branch <name> <start> (create LOCAL ref) / git branch -D <name> (delete LOCAL)
            if args.iter().any(|a| *a == "-D" || *a == "-d") {
                if let Some(name) = args.get(2) {
                    if !name.is_empty() && !name.starts_with('-') {
                        mock_local_ref_delete(name)?;
                    }
                }
            } else if let Some(name) = args.get(1) {
                if !name.is_empty() && !name.starts_with('-') {
                    mock_local_ref_write(name)?;
                    // `git branch <name> origin/main` — a fresh ref at main carries no
                    // commits beyond it (a stale ahead-count from a deleted round must
                    // not survive the re-creation, G-421).
                    if args.get(2).map(|s| *s == "origin/main").unwrap_or(false) {
                        mock_set_commits_ahead(name, 0)?;
                    }
                }
            }
            Ok(String::new())
        }
        "ls-tree" => {
            // git ls-tree -r --name-only origin/main -- <path>
            let _ = args;
            Ok(String::new())
        }
        "prune" => Ok(String::new()),
        _ => anyhow::bail!("mock git: unsupported subcommand `{}` ({})", sub, args.join(" ")),
    }
}

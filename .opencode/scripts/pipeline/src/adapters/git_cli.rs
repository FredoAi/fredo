//! `GitCli` — the `git` CLI as the `Git` port.

use crate::prelude::*;


/// The live `git` CLI.
pub(crate) struct GitCli;


impl Git for GitCli {
    fn raw(&self, args: &[&str]) -> anyhow::Result<String> {
        let mut cmd = Command::new("git");
        cmd.args(args);
        run_with_timeout(cmd, &format!("git {}", args.join(" ")))
    }

    fn in_dir(&self, dir: &Path, args: &[&str]) -> anyhow::Result<String> {
        let mut owned: Vec<String> = vec!["-C".to_string(), dir.to_string_lossy().to_string()];
        owned.extend(args.iter().map(|a| (*a).to_string()));
        let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
        self.raw(&refs)
    }

    fn exit_status(&self, args: &[&str]) -> anyhow::Result<(i32, String, String)> {
        use std::io::Read;
        let label = format!("git {}", args.join(" "));
        let mut cmd = Command::new("git");
        cmd.args(args);
        cmd.stdin(std::process::Stdio::null());
        cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| anyhow::anyhow!("{} spawn failed: {}", label, e))?;
        let mut stdout = child.stdout.take().ok_or_else(|| anyhow::anyhow!("{} stdout unavailable", label))?;
        let mut stderr = child.stderr.take().ok_or_else(|| anyhow::anyhow!("{} stderr unavailable", label))?;
        let out_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stdout.read_to_end(&mut b); b });
        let err_reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = stderr.read_to_end(&mut b); b });
        let started = std::time::Instant::now();
        let timeout = command_timeout();
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let out = out_reader.join().unwrap_or_default();
                    let err = err_reader.join().unwrap_or_default();
                    // A signal-terminated child has no exit code — `-1` keeps it
                    // out of both the 0 and the 1 arm, so it can only be read as
                    // unmeasurable.
                    return Ok((
                        status.code().unwrap_or(-1),
                        String::from_utf8_lossy(&out).trim_end().to_string(),
                        String::from_utf8_lossy(&err).trim_end().to_string(),
                    ));
                }
                Ok(None) => {
                    if started.elapsed() > timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        let _ = out_reader.join();
                        let _ = err_reader.join();
                        anyhow::bail!("{} timed out after {}s", label, timeout.as_secs());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(e) => anyhow::bail!("{} wait failed: {}", label, e),
            }
        }
    }

    fn is_simulated(&self) -> bool {
        false
    }
}


/// The checkout root git resolves FROM `path` (`git -C <path> rev-parse
/// --show-toplevel`). For a plain directory inside a repo this is the ENCLOSING
/// checkout — which is exactly why it must never be used as "the worktree's state"
/// without an identity comparison.
pub(crate) fn git_toplevel(path: &str) -> Option<String> {
    run_cmd("git", &["-C", path, "rev-parse", "--show-toplevel"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}


/// The `--numstat` summary of `path` vs `rev`, for a reconcile failure message —
/// `added<TAB>deleted<TAB>path`, or `<no diff>` when empty/unreadable.
pub(crate) fn diff_numstat(dir: &std::path::Path, rev: &str, path: &str) -> String {
    run_git_in(dir, &["diff", "--numstat", rev, "--", path])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "<no diff>".to_string())
}


/// Does `rev` carry a copy of `path`? (`git cat-file -e <rev>:<path>`.) A failure
/// is `false` — "absent" and "unreadable" collapse here on purpose, because the
/// caller's safety direction is the same for both (unproven ownership is not
/// evidence of ownership, and an absent path is not evidence of foreignness
/// either — the caller requires a POSITIVE foreign hit before refusing).
pub(crate) fn rev_has_path(root: &std::path::Path, rev: &str, path: &str) -> bool {
    run_git_in(root, &["cat-file", "-e", &format!("{}:{}", rev, path)]).is_ok()
}


/// The git blob id of `path`'s uncommitted bytes (`git hash-object`), or `None`
/// when the file cannot be read. Exact bytes, no EOL normalisation — an ownership
/// claim wants identity, and the lossless-checkout predicates
/// (`worktree_matches_rev`) deliberately stay EOL-insensitive because THERE the
/// question is whether content can be lost.
pub(crate) fn worktree_blob(root: &std::path::Path, path: &str) -> Option<String> {
    run_git_in(root, &["hash-object", "--", path])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}


/// The blob id `rev` stores for `path` (`git rev-parse <rev>:<path>`), or `None`
/// when that revision does not carry the path.
pub(crate) fn rev_blob(root: &std::path::Path, rev: &str, path: &str) -> Option<String> {
    run_git_in(root, &["rev-parse", &format!("{}:{}", rev, path)])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}


/// Run `git` against a specific checkout root. After #2944 the served root may be
/// the per-issue `.serve/<issue>` checkout rather than the process CWD, so the
/// serving guards must resolve branch/HEAD from that checkout. The live adapter
/// prefixes `-C <dir>`; the offline adapter drops it (its store has no checkout
/// dirs) — that difference lives in the ADAPTER now, not in a branch here.
pub(crate) fn run_git_in(dir: &Path, args: &[&str]) -> anyhow::Result<String> {
    ports().git.in_dir(dir, args)
}

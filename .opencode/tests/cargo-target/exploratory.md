# cargo-target exploratory probes

Unscripted probes for the Tester. A confirmed finding is promoted to `functional.md` as a new `F-`
case (keep the origin note); it is never fixed by editing a probe.

- Probe the hold fixture directly: `cargo check --manifest-path <a copy of
  fixtures/hold/Cargo.toml> --target-dir <the shared dir>` with `FREDO_HOLD_SECONDS=0` and then
  with `FREDO_HOLD_NONCE` unchanged across two runs. Does the build script REALLY re-run on the
  second run (its marker appears again)? If it does not, F-5's wait could be measured against a
  hold that never happened — say what the marker read on each run.
- Probe the wrapper's `-CheckTargetDir` from a directory that is NOT the repo root (for example
  `workdir` = `apps/tauri/src-tauri`). Does it still print the shared directory? The wrapper
  resolves its own root, so a cwd-dependent answer would be a defect worth a row.
- Probe `-CheckTargetDir` with the `.cargo/config.toml` `[build]` key missing (a scratch checkout
  with no config, if one exists — never edit the untracked file itself). Does the wrapper fall back
  to `<manifest dir>/target` and does cargo agree, or does the check report a mismatch? Record
  which branch answered; the no-config fallback is pinned in `-SelfTest` (F-4) and this probe says
  whether the REAL binary path agrees with the pin.
- Probe the environment seam from the other direction: run the wrapper's default verb with
  `CARGO_TARGET_DIR` set to a distinct path and read which directory cargo actually builds into
  (`CARGO_ARGV=` still names `--target-dir <shared>`; cargo's command-line flag wins over the env
  var, so watch the printed receipt AND cargo's own behaviour). If they disagree about the winner,
  say which one the disk shows — that is a real divergence F-9's check mode may not name.
- Probe a second divergence spelling: an ABSOLUTE `target-dir` value in a scratch config vs a
  RELATIVE one. Does the wrapper resolve the relative value against the parent of `.cargo` (cargo's
  own rule) rather than against the manifest dir or the cwd? A single separator off is invisible on
  a Windows-normalised path but breaks the `OUT_DIR` cache hash.
- Probe the two-root census from F-13's other side: run the two guard scripts' own probes (the
  `build-output-gc` and `disk-space-guard` suites) and confirm they still report BOTH
  `apps/tauri/src-tauri/target` and `.opencode/state/cargo-target` on this host. If one root does
  not exist on disk, does the probe distinguish "absent" from "empty"? Say which.
- Probe the concurrency driver under load: run F-5 while another (unrelated) build is running, and
  record whether the `-GapMs` ordering still puts the wrapper behind the plain build. A swap in
  which child waited first is a timing observation, not a defect — but record it, because F-5's
  verdict depends on BOTH children waiting.
- Probe the F-16 worktree leg when the probe worktree already exists (a leftover from an
  interrupted round): does `git worktree add` refuse, and does the row then read FAIL or UNVERIFIED?
  Record the refusal text and remove the stale worktree with `git worktree remove` before re-running.

# cargo-dev-profile regression tests

The "must not change" baseline for the dev-profile bound (#3357, Part A). Receipts are the spec
PR diff, the two manifest blobs, the committed probes, and the harness run. No app/webview/OTLP
surface applies.

- [ ] R-1 No `[profile.release]` table appears, at any revision.
      `SUITE(cargo-dev-profile/scripts/probe-profile-block.ps1)` at HEAD and with `-Rev
      origin/main`.
      EXPECTED: `PROFILE_RELEASE=0` in both runs, and no `ENTRY table=profile.release ...` line.
      EDGE: a release key (`lto`, `opt-level`, `codegen-units`, `debug`) inside a `[profile.release]`
      table is the defect even when its value looks harmless -- the plan says the table is
      untouched, which means ABSENT from this diff.

- [ ] R-2 The llama CMake table stays byte-identical.
      `git show origin/main:apps/tauri/src-tauri/Cargo.toml` and `git show HEAD:apps/tauri/src-tauri/Cargo.toml`,
      then compare the `[package.metadata.llama-cpp-sys-4.cmake]` block line by line.
      EXPECTED: `LLAMA_OPENSSL = "OFF"` is present at both revisions with identical surrounding
      comment bytes, and the diff carries zero lines over the block.
      EDGE: this table is the SINGLE source of truth for `LLAMA_OPENSSL` (a `LLAMA_*` env var
      outranks it and would mask a deleted key). An EOL-only rewrite breaks byte identity while
      no key moved -- FAIL.

- [ ] R-3 No dependency change and no `cargo clean`.
      `git diff origin/main HEAD -- apps/tauri/src-tauri/Cargo.toml` restricted to the
      `[dependencies]` / `[dev-dependencies]` / `[build-dependencies]` / `[features]` /
      `[workspace]` regions, and the posted developer verification records.
      EXPECTED: zero diff lines in any of those regions, and no `cargo clean` invocation recorded
      anywhere in the round.
      EDGE: a `cargo clean` would invalidate the BEFORE/AFTER pair's basis (the reconfigure is
      paid by `rerun-if-changed`, not by a clean) and is a FAIL even if the numbers still pass.

- [ ] R-4 The `[profile.dev]` block does not set `incremental`.
      `SUITE(cargo-dev-profile/scripts/probe-profile-block.ps1)` at HEAD; read the
      `PROFILE_ENTRIES table=profile.dev` line.
      EXPECTED: the entry-name list is exactly `debug,debug-assertions,overflow-checks`.
      EDGE: `incremental` is deliberately absent so the Cargo default applies; setting it (either
      value) changes build-cache behaviour the spec does not own.

- [ ] R-5 `cargo-isolated.ps1`'s default resolves the CONVERGED SHARED target directory, and the
      explicit `-TargetDir` is the documented parallel-leg escape hatch. (RE-CUT by Spec #3548; the
      #3357 form of this row pinned the out-of-tree default, which #3548 deliberately retired.)
      `powershell -File .opencode/scripts/test-scripts.ps1` (the pins `cargo-isolated: default
      target dir is the converged shared path` and `cargo-isolated: -CheckTargetDir agrees with
      cargo's resolved target_directory`) plus the `cargo-target` suite's F-1/F-2:
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check` printing
      `TARGET_DIR=C:\Code\fredo\apps\tauri\src-tauri\target`, `TARGET_DIR_SOURCE=config`,
      `TARGET_DIR_SHARED=TRUE`.
      EXPECTED: the harness is green on both named pins, the verb receipt names the shared
      directory, and an explicit `-TargetDir <absolute path outside the worktree>` (e.g.
      `C:\Code\fredo\.opencode\state\cargo-target`) still selects that directory and prints
      `TARGET_DIR_SHARED=FALSE`.
      EDGE: the wrapper default is now the same directory plain `cargo` resolves through the
      repo-root `.cargo/config.toml`, so cargo's own artifact lock spans both invocation forms; the
      `os error 32` live-instance lock is avoided by the explicit `-TargetDir` escape hatch, no
      longer by the default. A default that resolves anywhere other than the shared directory is
      FAIL. **Harness sequencing:** the run takes the harness RUN LOCK and must not overlap a
      build -- run it AFTER the build rows. A refused run naming a live holder is a precondition
      violation: record the holder and wait, never delete the lock.

- [ ] R-6 Prior suites that overlap this surface stay green.
      The `build-output-gc` and `disk-space-guard` suites in this tree own the two scripts this
      spec adds; their functional cases are the cross-links for the script surface. The
      `workspace-layout` and `pipeline` suites are NOT implicated (this change touches no window,
      no UI and no state-machine code).
      EXPECTED: no `apps/ui/` path and no `.opencode/scripts/pipeline/src/` path appears in the
      round's diff (F-6 quotes the full set), so those suites' surfaces are byte-identical.

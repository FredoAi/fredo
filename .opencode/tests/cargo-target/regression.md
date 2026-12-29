# cargo-target regression tests

The "must not change" baseline for the ONE cargo target directory (#3548). What could break, and
which existing behaviour must stay identical when the wrapper's default moves onto the shared
`apps/tauri/src-tauri/target` directory.

- [ ] R-1 No new lock file or lock mechanism; the harness RUN LOCK is unchanged.
      `git diff origin/main HEAD -- .opencode/scripts/cargo-isolated.ps1` plus the harness run
      `powershell -File .opencode/scripts/test-scripts.ps1` (its run-lock pin lines read `... PASS`).
      EXPECTED: the wrapper takes no lock of its own (no lock file, no retry/poll loop); the ONE
      serialiser is cargo's artifact lock on the shared directory. The harness's run-lock pins stay
      `PASS` and `=== Results ===` prints no `Failed:` line.
      EDGE: the slice's constraint is convergence, NOT a second lock — a wrapper-side lock is FAIL
      even if the concurrency rows pass. The harness takes the RUN LOCK: run it AFTER the build
      rows, never overlapping a build.

- [ ] R-2 No build flag, profile, feature set or manifest change.
      `git diff origin/main HEAD -- apps/tauri/src-tauri/Cargo.toml`.
      EXPECTED: EMPTY diff (zero lines). F-1's `CARGO_ARGV=` still carries `--manifest-path`,
      `--locked`, `--target-dir` and nothing else new.
      EDGE: a zero-line diff is the reading here (the manifest is not in the landing set); the
      `llama-cpp-sys-4.cmake` table (`LLAMA_OPENSSL = "OFF"`) stays byte-identical. The prior
      `cargo-dev-profile` regression rows R-1..R-4 (profile block, CMake table, no dependency
      change, `[profile.dev]`) stay green and are the cross-link for the manifest surface.

- [ ] R-3 Untouched paths stay untouched.
      `git diff origin/main HEAD --name-only`.
      EXPECTED: the quoted file set contains NONE of `opencode.json`, `AGENTS.md`, `.cargo/config.toml`,
      `apps/ui/**`, `apps/tauri/src-tauri/src/**`. Every path in it belongs to the plan's landing
      set (the ST-1/ST-2/ST-3 files) or to this suite.
      EDGE: `.cargo/config.toml` is gitignored and must not be created or edited by the round; a
      path in the diff that no sub-task's Work bullet names and that is not a `.opencode/tests/`
      suite path is FAIL. Quote the file COUNT and each path.

- [ ] R-4 The wrapper's closed verb set, refusal set, comma form and `-ManifestPath` default are
      preserved.
      `powershell -File .opencode/scripts/test-scripts.ps1` (pins `cargo-isolated: -SelfTest
      passes (resolution, argv, refusals)` and `cargo-isolated: closed verb set, no free-form
      command seam` both read `... PASS`), plus `-SelfTest` exit 0 (F-4) and the static census
      `powershell -File .opencode/tests/build-output-gc/scripts/probe-script-static.ps1 -Script .opencode/scripts/cargo-isolated.ps1`
      reading `PARSE_ERRORS=0`.
      EXPECTED: the `Verb` ValidateSet is still exactly `check, clippy, test, nextest, build`; the
      `--target-dir`/`--manifest-path`/`--locked`/`--config`/`-Z`/`--runner` refusals and their
      controls are still asserted; the comma-form normalisation and the ASCII-only source rule
      hold; no free-form command seam exists.
      EDGE: a wrapper edit that relaxes any refusal to "make the check mode easier" is FAIL — the
      `-CheckTargetDir` mode is a MODE, not a general command seam. A re-worded refusal message is
      PASS if the refusal set is unchanged.

- [ ] R-5 Prior suites that overlap this surface stay green.
      The `cargo-dev-profile` suite (R-5 there is RE-CUT by this spec: it now pins the converged
      shared default + the explicit `-TargetDir` escape hatch; its `probe-artifact-size.ps1`
      default is the shared dir), `build-output-gc` and `disk-space-guard` (their two-root coverage
      of `apps/tauri/src-tauri/target` and `.opencode/state/cargo-target` is preserved — F-13),
      `ci-pipeline` / `release-pipeline` (the workflow comment cut is F-12: comment-only) and the
      harness itself (F-8).
      EXPECTED: each named suite's cases are unchanged or green; the re-cut `cargo-dev-profile`
      R-5 and its probe run against the shared dir without exit-2ing (the artifacts
      `fredo_lib.lib` / `fredo.exe` may legitimately be absent there: an exit-2 "artifact is
      missing" is the probe's instrument failure, recorded as not-yet-built, never a FAIL of R-5).
      EDGE: `workspace-layout`, `settings`, `mission-monitor` and the UI suites are NOT implicated
      (this change touches no window, no UI and no state-machine code): quote the `--name-only`
      set (R-3) to show none of their paths moved.

- [ ] R-6 The comments explain the CURRENT engine build (the Vulkan-only rationale), not the
      retired CUDA wording, and the wave-1 still-correct controls keep their historical rationale.
      `powershell -File .opencode/tests/cargo-target/scripts/probe-stale-shared-comments.ps1`
      (F-10) and `git diff origin/main HEAD -- apps/tauri/src-tauri/Cargo.toml`.
      EXPECTED: the Tier B control denominator reads `6/6`, and the wrapper's WHY-THE-DEFAULT
      paragraph names the Vulkan-only engine build.
      EDGE: the still-correct historical-rationale sites (`Cargo.toml` rationale lines,
      `validate.yml` rationale comment, the staged copy's rationale comment, `docs/FAQ.md`,
      `docs/THIRD_PARTY_NOTICES.md`, `docs/ENGINEERING_RULES.md`) are byte-identical — a round that
      "tidied" them is FAIL (the rule is to name the CURRENT build in comments that explain the
      shared target dir; the historical rationale for why CUDA is not compiled is still true).

# cargo-dev-profile functional tests

Durable suite for the dev-profile bound (#3357, AC-1 and AC-2): an explicit `[profile.dev]` with
bounded debuginfo, proven by a same-commit BEFORE/AFTER artifact delta, a manifest diff confined
to the profile hunk, and a `#[should_panic]` probe that proves the change is debuginfo-only.

Every receipt here is static: a `read` of the manifest, a `git show`/`git diff` of the two blobs,
the committed probes under `scripts/`, and the committed wrapper
`.opencode/scripts/run-exitcode.ps1`. No app, webview, IPC or OTLP surface exists for this slice
(see the plan's single verification-policy line; it is not restated here).

## Levers and the Tester's grants (never substitute a lever the Tester does not hold)

- `RC("X")` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "X"` -- the grant is
  `powershell -File .opencode/scripts/run-exitcode.ps1*`, which does NOT cover a leading
  `-NoProfile` on the wrapper. `-NoProfile` belongs to the INNER command.
- `SUITE(x)` = `RC("powershell -NoProfile -File .opencode/tests/x")` -- probes are run THROUGH the
  wrapper. The tester holds no direct `powershell -File .opencode/tests/*` grant that has been
  exercised on a nested path, so routing through `RC(...)` is the honest form.
- `CI(verb)` = `RC("powershell -NoProfile -File .opencode/scripts/cargo-isolated.ps1 -Verb <verb>")`
  with `-ExtraArgs` as named per case.
- `Get-Item` / `Get-Content` / `Select-String` are NOT tester shell patterns, so every read they
  would perform happens inside a `SUITE(...)` probe or a `read` of the file.

## The probes, and what each one refuses to say

Each probe prints a NAMED INSTRUMENT FAILURE (exit 2) distinctly from a subject reading (exit 0),
and never folds one into the other. A probe that cannot read its subject is not a statement about
the subject. **A probe that exits 2 makes its row UNVERIFIED, never PASS and never FAIL.**

---

- [ ] F-1 (R-1a) The `[profile.dev]` table exists, with bounded debuginfo, and no release table does.
      `SUITE(cargo-dev-profile/scripts/probe-profile-block.ps1)` at HEAD, then the same probe with
      `-Rev origin/main`.
      EXPECTED: HEAD prints `tables=1`, `PROFILE_DEV=present`, and exactly one
      `PROFILE_ENTRIES table=profile.dev names=...` line naming `debug`, `debug-assertions`,
      `overflow-checks`. `debug` reads `"line-tables-only"` (or the AC's conditional fallback
      `0`), `debug-assertions = true`, `overflow-checks = true`. NO `incremental` entry appears.
      `PROFILE_RELEASE=0` at BOTH revisions.
      EDGE / CONTROL: the `origin/main` run must print `tables=0` -- the same probe reading 1 in
      both worlds would mean it always prints 1. `debug = 0` is legitimate ONLY when the posted
      `## Developer ST-A1 — verification` record shows the `line-tables-only` measurement missed
      50%; a `debug = 0` with no failed attempt recorded is FAIL. `incremental` present is FAIL
      (the plan leaves it at its default deliberately).

- [ ] F-2 (R-1b) The measured artifact delta is at least 50% on ONE commit and ONE target dir.
      `SUITE(cargo-dev-profile/scripts/probe-artifact-size.ps1)` printing `SIZE_BYTES` for the one
      target dir the developer's record names, and `read` the posted
      `## Developer ST-A1 — verification` comment for the BEFORE value.
      EXPECTED: BEFORE and AFTER both name the SAME commit SHA, the SAME target dir and the SAME
      profile. AFTER `SIZE_BYTES` is at most 0.5 x BEFORE `SIZE_BYTES`. The record quotes both
      byte counts and both build commands verbatim.
      EDGE / CONTROL: `fredo_lib.lib` exists in BOTH live dirs, so the two numbers must come from
      ONE dir -- never one from each. The probe prints `TARGET_DIR_RESOLVED`, so a pair taken
      across two dirs is visible in the receipt. A BEFORE quoted without its commit SHA is
      UNVERIFIED, not PASS. Defect-world (no `[profile.dev]`, or `debug = true`) reads a ratio
      near 1.0.

- [ ] F-3 (R-1c) The llama CMake table is byte-identical and the manifest diff is confined.
      `git diff origin/main HEAD -- apps/tauri/src-tauri/Cargo.toml`, plus
      `git show origin/main:apps/tauri/src-tauri/Cargo.toml`. The `origin/main...HEAD` triple-dot
      form is NOT usable (`*..*` is a deny pattern).
      EXPECTED: the changed-line set is confined to the appended `[profile.dev]` block and its
      comment lines. Zero diff lines touch the
      `[package.metadata.llama-cpp-sys-4.cmake]` block (`LLAMA_OPENSSL = "OFF"`). Zero diff lines
      introduce or modify `[profile.release]` or any release key. The diff reports exactly ONE
      file.
      EDGE / CONTROL: the diff MUST be non-empty (the profile hunk is an addition), so the
      "no release lines" claim is a subset over a live diff, never two empty readings. An
      EOL-only rewrite of the manifest shows every line changed and is FAIL -- it breaks the
      table's byte identity even though no key moved. Defect-world: `LLAMA_OPENSSL` appears as a
      `-`/`+` pair (flipped to `"ON"`).

- [ ] F-4 (R-2a) The dev-semantics probe actually FIRES (2 assertions executed, not merely shipped).
      `RC("powershell -NoProfile -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs
      '-p,telemetry-domain,--test,profile_semantics'")`.
      EXPECTED: exit 0 and a `test result: ok. 2 passed` line for the `profile_semantics` binary.
      The two probes are `debug_assert!` and an overflow check, both `#[should_panic]`.
      EDGE / CONTROL: the COUNT is the non-vacuity guard -- a `--test` filter that selects nothing
      exits 0 and would otherwise read as a pass. Defect-world (`debug-assertions = false` and/or
      `overflow-checks = false`): neither probe panics, so each `#[should_panic]` test FAILS and
      cargo exits non-zero. `[profile.test]` inherits `dev`, so this leg proves the test profile
      too. A probe written as a product assertion instead of a `#[should_panic]` test is a plan
      defect, not a FAIL of the profile.

- [ ] F-5 (R-2b) The CI-parity set passes with zero warnings.
      `CI(check)`, `CI(build)`, `CI(clippy)` with `-ExtraArgs '--,-D,warnings'` on the clippy leg.
      EXPECTED: all three exit 0 and zero lines matching `^warning:` appear in any transcript.
      Because clippy runs `-D warnings`, a warning IS an error, so a non-zero clippy exit and a
      `warning:` line are the same reading.
      EDGE / CONTROL (role-split, disclosed): the reddening control is a DEVELOPER mutation --
      plant one unused import, observe clippy non-zero plus a `warning:` line, revert, all
      recorded in the posted `## Developer ST-A2 — verification` comment. The tester's `edit`
      grant does not reach product source, so the tester independently RE-RUNS the green set and
      quotes the developer's mutation record. **A green set with no recorded mutation is
      "not yet shown to discriminate", never PASS.** A file-lock WAIT line is not a FAIL -- re-run
      once and record both attempts. A leg that only ever ran on a warm tree and never compiled
      the changed crate is UNVERIFIED.

- [ ] F-6 (R-2c) No release setting and no release artifact changed.
      `git diff --name-only origin/main HEAD` (the round's full file set) plus the manifest diff
      from F-3.
      EXPECTED: the changed file set is a SUBSET of the round's declared paths -- the six owned
      paths (`apps/tauri/src-tauri/Cargo.toml`,
      `apps/tauri/src-tauri/crates/telemetry-domain/tests/profile_semantics.rs`,
      `.opencode/scripts/build-output-gc.ps1`, `.opencode/scripts/disk-space-guard.ps1`,
      `docs/agentic-pipeline/playbooks/orchestrator.md`,
      `research/spikes/3357-two-target-dirs.md`) PLUS the round's own `.opencode/tests/` suite
      paths. Zero `target/release` path appears. Zero `[profile.release]` line appears in the
      manifest diff. Quote the executed path COUNT and each path.
      EDGE / CONTROL: the count must be NON-ZERO -- a zero-file diff is an instrument failure, not
      a pass. A spec-branch commit carrying the QA suite or a plan doc is the round's own and is
      named explicitly, never absorbed silently. Defect-world: an extra path appears, or a
      `target/release` path appears, or a release key appears.

---

## Non-functional checks (this suite's share)

- [ ] N-1 (NFR-1) The reconfigure / build budget holds.
      `read` the posted developer verification records and name each build invocation with its
      wall clock.
      EXPECTED: at most 2 engine reconfigure cycles (one per live dir that builds after the
      `Cargo.toml` edit), and no two builds overlapping, and no build concurrent with
      `test-scripts.ps1`.
      EDGE / CONTROL: a third reconfigure cycle, two overlapping builds, or a build concurrent
      with the harness is FAIL. This row is a RECORD read, not a run: the count comes from the
      developer's own timings.

- [ ] N-2 (NFR-2, this suite's share) The manifest edit is ASCII and the two new scripts are in
      the harness's ASCII universe. `read` the `[profile.dev]` block for non-ASCII; the two
      scripts' ASCII/parse census is `build-output-gc` N-1's, not restated here.
      EXPECTED: the appended block and its comments carry no byte above 127.

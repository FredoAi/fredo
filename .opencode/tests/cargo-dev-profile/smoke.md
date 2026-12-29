# cargo-dev-profile smoke tests

The standard smoke boilerplate (app window, console, feature surface, settings, screenshot) does
NOT apply: this slice has no application, no webview and no telemetry surface. The smoke checks
below are the adapted equivalents -- the manifest parses, the two committed probes parse and run,
and the CI-parity set is green.

- [ ] S-1 The workspace manifest still parses as TOML with the tables the plan depends on.
      `SUITE(cargo-dev-profile/scripts/probe-profile-block.ps1)` (no arguments: HEAD).
      EXPECTED: exit 0, `READING=ok`, and a `TABLE name=package` / `TABLE name=lib` /
      `TABLE name=package.metadata.llama-cpp-sys-4.cmake` line in `TABLES_ALL`.
      EDGE: exit 2 with `INSTRUMENT FAILURE` means the probe could not read the manifest -- an
      instrument failure, never a product FAIL. A `TABLES_ALL` count of 0 is the same class.

- [ ] S-2 The artifact probe runs and names its subject.
      `SUITE(cargo-dev-profile/scripts/probe-artifact-size.ps1)`.
      EXPECTED: exit 0, `READING=ok`, `TARGET_DIR_RESOLVED=` and `SIZE_BYTES=` above 0.
      EDGE: exit 2 naming a missing artifact is the expected reading BEFORE ST-A1's rebuild lands;
      record it as "not yet built" rather than a failure. Since Spec #3548 the default dir is the
      CONVERGED SHARED dir `apps/tauri/src-tauri/target` (the one plain `cargo` and
      `cargo-isolated.ps1`'s default both resolve); the legacy out-of-tree dir
      `.opencode/state/cargo-target` is the EXPLICIT escape hatch and is read with `-TargetDir`.

- [ ] S-3 The two probe scripts parse under PowerShell 5.1.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/tests/cargo-dev-profile/scripts/probe-profile-block.ps1)` and the same for
      `probe-artifact-size.ps1`.
      EXPECTED: both exit 0 with `PARSE_ERRORS=0` and `NON_ASCII_IN_QUOTED_REGION=0`.
      EDGE: a probe that does not parse is a named instrument failure at its first real use --
      which is exactly what this smoke case exists to catch first.

- [ ] S-4 The CI-parity quick gate is green.
      `CI(check)`.
      EXPECTED: exit 0 and zero `^warning:` lines.
      EDGE: this is the FASTEST signal, not the full set -- F-5 runs check/build/clippy. A
      file-lock WAIT line is a precondition, not a failure.

# cargo-target smoke tests

The standard smoke boilerplate (app window, console, feature surface, settings, screenshot) does
NOT apply: this slice is build tooling — no application, no webview, no telemetry surface. The
smoke checks below are the adapted equivalents: the wrapper runs, the check mode answers, the QA
instruments parse, and the host precondition (the untracked `.cargo/config.toml`) is present.

These are the FASTEST signal, not the full set — `functional.md` (F-1..F-16) is the full set.

- [ ] S-1 The wrapper still starts and passes its own self-test.
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -SelfTest`.
      EXPECTED: exit 0 and a `SELFTEST: PASS` line.
      EDGE: a `SELFTEST FAIL: <detail>` line names the failing assertion — quote it (FAIL, not
      UNVERIFIED). An `ERROR: -Verb is required` line means the switch did not reach the script:
      re-run and record.

- [ ] S-2 The wrapper and cargo agree on the shared directory (the shortest AC1 reading).
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -CheckTargetDir`.
      EXPECTED: exit 0, `TARGET_DIR_WRAPPER=C:\Code\fredo\apps\tauri\src-tauri\target`,
      `TARGET_DIR_CARGO=` the same, `TARGET_DIR_CHECK=PASS`.
      EDGE: a PowerShell parameter-binding error is FAIL (the mode is absent).

- [ ] S-3 The QA instruments parse under PowerShell 5.1 and are ASCII-clean where it matters.
      `powershell -File .opencode/tests/build-output-gc/scripts/probe-script-static.ps1 -Script .opencode/tests/cargo-target/fixtures/two-builds.ps1`
      — the same invocation for `fixtures/check-divergence.ps1`,
      `scripts/probe-cargo-target-dir.ps1` and `scripts/probe-stale-shared-comments.ps1`.
      EXPECTED: exit 0 for each with `PARSE_ERRORS=0` and `NON_ASCII_IN_QUOTED_REGION=0`.
      EDGE: an exit 2 is an instrument failure (UNVERIFIED). The `hold` fixture's Rust sources are
      compiled by the driver, not parsed by PowerShell — their failure surfaces as the driver's
      `HOLD_EXIT=` / `HOLD_MARKER_SEEN=no` lines (F-5).

- [ ] S-4 The host precondition the whole convergence rests on is present.
      `Test-Path .cargo/config.toml` and `read .cargo/config.toml` (`[build]` / `target-dir`).
      EXPECTED: `True` and the line `target-dir = "apps/tauri/src-tauri/target"` under `[build]`.
      EDGE: the file is UNTRACKED (gitignored) — a pipeline role may not edit or create it. If it is
      absent or the key is missing, every row that reads the config-resolved default is UNVERIFIED
      for this environment: record that, do not FAIL the product (the plain-cargo half of AC1
      cannot be observed without it). Its stale comment wording is a human-local follow-up, out of
      scope.

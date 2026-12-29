# env-instruments - Regression

The "must not change" baseline for issue #3552: the two script instruments
(`dev-env.ps1 -Action Status`, `test-scripts.ps1` harness reporting) and their two skill
docs. Verification policy: `static` (see `functional.md`). Every case is read from the
served `spec/3552` tree at the tested tip; the F-n references are the functional rows of
this folder.

- [ ] **R-1 (healthy Status output is byte-identical apart from the ONE added probe line).**
  In F-1's healthy-env run, every pre-existing `Invoke-EnvStatus` line is present with its
  original label and value: `  ports            :`, `  pipe             :`, `  serving
  checkout :`, `  db               :`, `  manifest         :`, `  isolation        :`,
  `  manifest currency:`, `  processes        :` (F-1 asserts all 8). The legacy arm
  keeps `running (repo root on <branch> @ <sha>)`, `starting (Vite ready, waiting for
  more)` and `stopped` (F-5/F-6 assert `degraded`, `stopped` and `starting`; the healthy
  legacy `running` line is read from the source at `dev-env.ps1:2296-2299` — the token and
  shape are unchanged).
  **fails if:** a pre-existing label or the `running`/`starting`/`stopped` token changed
  shape. **Mutation:** rename a field label or reformat the state line -> F-1 red.

- [ ] **R-2 (Status still exits 0 in every state and stays read-only).**
  F-1..F-6 all report `STATUS_EXITCODE=0`; F-1 reports `MANIFEST_UNCHANGED=True` and the
  postmaster PID unchanged; the probe query is the literal `SELECT 1` through
  `.opencode/skills/telemetry-query/telemetry-query.ps1` (which forces
  `default_transaction_read_only=on`, `telemetry-query.ps1:228`); no kill and no `/IM` on
  the Status path (`dev-env.ps1: no global image-name kill (/IM), manifest-scoped
  teardown` pin is PASS in F-8). **fails if:** any Status row exits non-zero; Status
  rewrites the manifest, lease or audit; or a kill/`/IM` appears on the Status path.

- [ ] **R-3 (Status stays bounded, G-263).**
  The store probe is bounded by `$script:StatusProbeTimeoutSecs = 5` with child env
  `PGCONNECT_TIMEOUT=5`; the HTTP probe is bounded by `Get-HttpStatus`'s per-target 2 s
  timeout (`dev-env.ps1:1116-1145`); F-1's healthy call reports `STATUS_SECONDS` <= 60;
  F-2's dead-store call completes (bounded); E-1 probes the silent-store timeout path.
  **fails if:** a Status call hangs past the bound (`STATUS_BOUNDED=False`).

- [ ] **R-4 (Up / Down / Clean / Restart / Logs / Hygiene / AssertIsolation / WebviewOnly and the Up fast-path are untouched).**
  `git diff main...HEAD -- .opencode/scripts/dev-env.ps1` shows changes only in the
  Status path (`Invoke-EnvStatus` `:1642-1704`, the legacy `"Status"` arm `:2286-2308`),
  the new probe functions, and the header doc (`:25-29`); the Up fast-path
  (`:2064-2080`) and the Up readiness gate (`:850-862`) carry no diff; the env lifecycle
  itself still works (F-1's `Up` and the `Down` between lifecycle steps). The existing
  dev-env pins (listed in F-13) stay PASS. **fails if:** the diff touches any non-Status
  action arm or the Up fast-path.

- [ ] **R-5 (harness accounting and exit codes are unchanged in the unlocked world).**
  F-8: `Total:` = every pin block entered, `Passed:` = `Total:`, no `Failed:` line and no
  `Skipped:` line (both print only when non-zero, `test-scripts.ps1:23589-23590`),
  `All pipeline scripts validated.`, exit 0; the identity `Total = Passed + Failed +
  Skipped` holds in every world (F-8, F-9, F-10). A genuine failure still exits 1 with
  the `Failures:` list (F-10, and the existing harness pins). **fails if:** an unlocked
  run prints a `Skipped:` line or a reading line, or the accounting identity breaks.

- [ ] **R-6 (RUN LOCK behaviour and its pins are preserved).**
  F-11: the seven RUN LOCK pins PASS in F-8; a live holder still refuses and names the
  holder (F-11 leg (b)); the new path adds no second `.lock` spelling (`run lock: EXACTLY
  ONE lock path exists in the tree (two spellings is the same as none)` pin). **fails if:**
  any RUN LOCK pin fails, the refusal no longer names the holder, or a second lock path
  spelling appears.

- [ ] **R-7 (`-PinMatrix` and `-SelfTestWebviewOnly` paths untouched).**
  F-12: `test-scripts.ps1 -PinMatrix` exits 0, prints `PIN MATRIX: PASS ...`, and prints
  neither `RUN LOCK ACQUIRED:` nor `HARNESS ENV READING:`; the `-SelfTestWebviewOnly`
  branch still returns at `:258`, before `Enter-RunLock` (`:644`) and the pre-flight
  (after `:1088`, before `:1099`). **fails if:** the pre-flight leaks into either
  pre-lock mode.

- [ ] **R-8 (no new script, no permission change, no product code).**
  `git diff --name-only main...HEAD` names only the landing set (the two scripts, the two
  skills, `.opencode/tests/env-instruments/**`); no `apps/**`; no `opencode.json`; no
  `AGENTS.md`; no new `.opencode/scripts/*.ps1`. **fails if:** any other path appears.

- [ ] **R-9 (PowerShell 5.1 compatibility and ASCII-only quoted strings, G-315).**
  In F-8: `test-scripts.ps1 itself parses`, the `dev-env.ps1` syntax pin in the `Other
  scripts` loop (`:16963-17005`), and `no non-ASCII inside a quoted string in any pipeline
  script (the parser-breaker)` (`:1360-1440`) are all PASS; no PS7-only syntax or
  automatic variable (`$IsWindows`, ternary, `??`) and no `$Pid`/`$pid` variable name is
  added in either script. **fails if:** a parse pin or the ASCII pin fails.

- [ ] **R-10 (overlapping suites re-run).**
  Re-run the rows whose surface this slice touches: `.opencode/tests/env-isolation/`
  (dev-env.ps1 env pins), `.opencode/tests/pipeline-hygiene/` (harness pins),
  `.opencode/tests/multi-env-isolation/` (env lifecycle) and `.opencode/tests/pipeline/`
  (machine). A red row in any of them caused by this slice is a regression of this slice.
  **fails if:** any overlapping row that passed at the fork point turns red.

- [ ] **R-11 (evidence-doc pin stays green).**
  In F-8 the pin `evidence docs name the attach route and carry no retired mechanism`
  (`:20801-20849`) is PASS: the two edited SKILL.md files keep `--attach` and carry no
  `gh image check-token` / `GH_SESSION_TOKEN` / `signed-in` marker. **fails if:** the doc
  edit drops `--attach` or reintroduces a retired marker.

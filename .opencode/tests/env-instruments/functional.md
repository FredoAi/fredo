# env-instruments - Functional

Durable functional suite for the two pipeline environment instruments (issue #3552):

- `.opencode/scripts/dev-env.ps1 -Action Status` proves serving (app probe + store
  probe + `degraded` state + the `  probes: app=TOKEN store=TOKEN` line) instead of
  reading presence (bound ports) as health.
- `.opencode/scripts/test-scripts.ps1` reports an unreplaceable `pipeline.exe` ONCE as
  an environment reading and marks its dependent pins `SKIP` instead of printing N
  failure rows for one cause.

**Verification policy: `static`** (declared once, in the `## QA Expert` section of the
plan). AC1-AC4's observable is the stdout and exit code of two PowerShell scripts run by
the Tester; there is no app webview surface and no telemetry producer for these
instruments, so no `telemetry_spans` leg exists or applies (precedent #3612). A static
PASS certifies the script-level observables - state tokens, the probe line, the reading
line, the accounting identity, exit codes - read from EXECUTED runs on the served
`spec/3552` tree. It does NOT certify the Fredo app's own IPC timeout or stale
`postmaster.pid` boot recovery (out of scope, the product slice).

**Names BOUND to the Architect's Binding Names Block (G-255):**

- `dev-env.ps1`: state tokens `running`, `degraded`, `starting`, `stopped`; probe tokens
  `answered`, `not-answered`; probe line `  probes: app=answered store=answered` (two
  leading spaces, values `app=TOKEN store=TOKEN`, printed immediately after the state
  line in BOTH arms); `$script:StatusProbeTimeoutSecs = 5`; query literal `SELECT 1`
  via `.opencode/skills/telemetry-query/telemetry-query.ps1`; functions
  `Resolve-StatusState`, `Test-AppServing`, `Get-StoreProbe`, `Get-LegacyPgPort`.
- `test-scripts.ps1`: reading prefix `HARNESS ENV READING:`; artifact token
  `pipeline.exe`; reading line `HARNESS ENV READING: pipeline.exe UNREPLACEABLE -- cargo
  could not replace the pipeline artifact (locked: os error 32/5); dependent pins
  SKIPPED (counted as Skipped, not Failed)`; marker literal `HARNESS ENV READING:
  pipeline.exe UNREPLACEABLE`; pin disposition `SKIP (env: pipeline.exe unreplaceable)`;
  results status `Status = "SKIP"`, `Detail = "env: pipeline.exe unreplaceable"`;
  functions `Test-ArtifactLockSignature`, `Get-PipelineArtifactReading`; script state
  `$script:MachineUnavailable`, `$script:EnvReadingPrinted`; constant
  `$script:ArtifactProbeTimeoutSecs = 120`; closing line `INCOMPLETE: N pin(s) SKIPPED by
  an environment reading (pipeline.exe unreplaceable) -- the harness did not validate
  the machine.`; exit codes `0` / `1` / `2`; summary lines `Total:` / `Passed:` /
  `Failed:` / `Skipped:` with identity `Total = Passed + Failed + Skipped`.

**Executor and grants (G-517).** The Tester holds `powershell -File
.opencode/scripts/dev-env.ps1*` (`opencode.json:394`), `powershell -File
.opencode/scripts/test-scripts.ps1*` (`:395`), `powershell -File
.opencode/scripts/run-exitcode.ps1*` (`:432`), `powershell -File .opencode/tests/*`
(`:459`), `powershell -File .opencode/tmp/*` (`:441`), `tasklist*`/`taskkill*`
(`:438-439`), `git log|status|diff|show|branch` (`:387-391`), `gh issue view*` (`:382`).
No compound command is permitted (`|`, `;`, `&`, `&&`, `||`, `..` - `:415`, `:470-475`),
so every lever is ONE simple statement: `powershell -File
.opencode/tests/env-instruments/levers.ps1 -Lever <name> ...`. The Developer does NOT
hold `dev-env.ps1 -Action Status` (`test-scripts.ps1:8840-8844`) - every env-mode Status
row is Tester-executed.

**Shared env lifecycle (one env, two Ups; the Tester's budget).** All env-mode rows use
the spec's OWN env: `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec
3552 -EnvId spec3552 -EnvSlot 1 -TimeoutSecs 900` (the first Up may build; the env is at
`.opencode/tmp/envs/spec3552`, ports Vite 16000 / MCP 16001). Run in THIS order:

1. `Up` -> **F-1** (healthy; also F-8's facts) -> **F-4** (Vite dead, app alive) ->
   **F-3** (app dead) -> `Down -EnvId spec3552`.
2. `Up` again -> **F-2** (postmaster killed) -> `Down -EnvId spec3552`.
3. **F-5**, **F-6** (legacy synthetic rows; no env, no ports 5174/9223).
4. **F-7**, **F-13** static pins need no env; **F-8**, **F-12**, **F-11** run the harness
   with NO env up; **F-9**, **F-10** (locked runs) and **F-14** follow.

`fails if:` = the observation that reddens the row. A precondition reading (e.g.
`VITE_BOUND=False`) means the WORLD was not reached: record the row UNVERIFIED with its
reason, never PASS.

## Cases

- [ ] **F-1 (R-2, ST-1 - healthy env reads `running` with both probes answered; read-only + bounded).**
  **Tree:** served `spec/3552` tree at the tested tip, spec env up (lifecycle step 1).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusHealthy -EnvId spec3552 -EnvSlot 1`.
  **Expected:** `RESULT=PASS`; `STATUS_EXITCODE=0`; `STATUS_BOUNDED=True`;
  `STATE_LINE=env spec3552 (issue 3552) -- running`; `PROBE_LINE=  probes:
  app=answered store=answered` (printed immediately after the state line);
  `FIELD_LABELS_PRESENT=8` (the pre-existing `  ports            :`, `  pipe
  :`, `  serving checkout :`, `  db               :`, `  manifest         :`,
  `  isolation        :`, `  manifest currency:`, `  processes        :` lines are all
  still present); `MANIFEST_UNCHANGED=True`; `POSTMASTER_PID_BEFORE` equals
  `POSTMASTER_PID_AFTER` and > 0; `STATUS_SECONDS` <= 60.
  **fails if:** the state line reads anything but `-- running`; the probe line is absent,
  not immediately after the state line, or reads `not-answered` for either dimension on a
  healthy env; a pre-existing field label is missing; the manifest hash changed; the
  postmaster PID changed; or the call exceeded 60 s. Defect world (port-only Status):
  prints `-- running` with no probe line -> red. Second defect (probe always
  not-answered): reads `-- degraded` on a healthy env -> red.
  **Evidence class:** `live` (direct run of the shipped script against the spec's own
  running env).

- [ ] **F-2 (R-1, R-2, ST-1 - store not answering behind bound ports reads `degraded`, naming the dead dimension).**
  **Tree:** served `spec/3552` tree at the tested tip, spec env up (lifecycle step 2).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusStoreDown -EnvId spec3552 -EnvSlot 1`.
  **Lever:** reads the env postmaster PID from
  `.opencode/tmp/envs/spec3552/postgres/postmaster.pid` line 1, kills its tree
  (`taskkill /PID <pid> /T /F`), confirms the postmaster is dead and BOTH ports are still
  bound, then runs `dev-env.ps1 -Action Status -EnvId spec3552 -EnvSlot 1` bounded.
  **Expected:** `RESULT=PASS`; `POSTMASTER_DEAD=True`; `VITE_BOUND=True`; `MCP_BOUND=True`;
  `STATUS_EXITCODE=0`; `STATE_LINE=env spec3552 (issue 3552) -- degraded` (NEVER
  `running`); `PROBE_LINE=  probes: app=answered store=not-answered`; `STATUS_SECONDS`
  reported.
  **fails if:** the state line contains `running`; the probe line is missing or reads
  `store=answered`; or a precondition (`POSTMASTER_DEAD`, `VITE_BOUND`, `MCP_BOUND`) is
  False -> UNVERIFIED (the world was not reached), never PASS. Defect world (port-only
  Status): reads `-- running` over the dead store -> red.
  **Evidence class:** `seam` (the lever supplies the dead store - the incident world;
  production supplies the bound ports; the shipped script produces the reading).

- [ ] **F-3 (R-1, R-2, ST-1 - app process dead with both ports bound reads `degraded`).**
  **Tree:** served `spec/3552` tree at the tested tip, spec env up (lifecycle step 1, after
  F-4).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusAppDead -EnvId spec3552 -EnvSlot 1`.
  **Lever:** kills the manifest `app`-role PID; because the app OWNS the recorded MCP port
  (`dev-env.ps1:850-868`), killing it frees that port, so the lever holds the freed
  port(s) bound with throwaway TCP listeners (no process, no HTTP) so BOTH ports are bound
  while the app process is dead, then runs Status bounded; closes the listeners in
  `finally`.
  **Expected:** `RESULT=PASS`; `APP_DEAD=True`; `VITE_BOUND=True`; `MCP_BOUND=True`;
  `STATUS_EXITCODE=0`; `STATE_LINE` ends `-- degraded` (never `running`); `PROBE_LINE= 
  probes: app=not-answered store=answered`; `STATUS_SECONDS` reported.
  **fails if:** the state reads `running`; the probe line reads `app=answered` (a
  process-alive-only app probe would read answered here, or a port-only Status reads
  running) ; or a precondition is False -> UNVERIFIED. Defect world (port-only Status):
  `-- running` over a dead app -> red.
  **Evidence class:** `seam`.

- [ ] **F-4 (R-2, ST-1 - the app probe requires the HTTP read, not only the process check).**
  **Tree:** served `spec/3552` tree at the tested tip, spec env up (lifecycle step 1, right
  after F-1).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusAppHttpDown -EnvId spec3552 -EnvSlot 1`.
  **Lever:** kills the manifest `vite`-role process (fallback: the recorded Vite port's
  owner), binds a SILENT TCP listener on the Vite port (accepts the TCP handshake via its
  backlog, never answers HTTP) so the app process stays alive and both ports stay bound,
  then runs Status bounded; closes the listener in `finally`.
  **Expected:** `RESULT=PASS`; `APP_ALIVE_AFTER=True`; `VITE_BOUND=True`; `MCP_BOUND=True`;
  `STATUS_EXITCODE=0`; `STATE_LINE` ends `-- degraded`; `PROBE_LINE=  probes:
  app=not-answered store=answered`.
  **fails if:** the state reads `running`; the probe line reads `app=answered` (an app
  probe that only checks the process would read answered -> running -> red); or the app
  died with Vite (`APP_ALIVE_AFTER=False`) -> UNVERIFIED, re-Up and record the reason.
  **Evidence class:** `seam`.

- [ ] **F-5 (R-1, R-2, ST-1 - the LEGACY arm prints `degraded` and the probe line; a bound port alone is not the state).**
  **Tree:** served `spec/3552` tree at the tested tip; no env (no ports 5174/9223).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusLegacyDegraded`.
  **Lever:** picks two free ports, binds raw TCP listeners on them, writes a FIXTURE
  shared dir `.opencode/tmp/3552/fixture-shared/postgres/` (`postgresql.conf` marker +
  `postmaster.pid` with line 4 = a dead port), then runs `dev-env.ps1 -Action Status
  -VitePort <P> -McpPort <Q>` with `FREDO_SHARED_APPDATA_DIR` = the fixture dir (the real
  `%APPDATA%\com.fredo.app` is NEVER touched).
  **Expected:** `RESULT=PASS`; `VITE_BOUND=True`; `MCP_BOUND=True`; `STATUS_EXITCODE=0`;
  `STATE_LINE` matches `degraded (repo root on ...)` (never `running`); `PROBE_LINE= 
  probes: app=not-answered store=not-answered`.
  **fails if:** the legacy state line reads `running`; the probe line is absent from the
  legacy arm or reads `answered`; or the listeners are not bound -> UNVERIFIED.
  **Evidence class:** `seam`.

- [ ] **F-6 (R-1, R-2, ST-1 - the LEGACY arm keeps `stopped` and `starting` unchanged, each followed by the probe line).**
  **Tree:** served `spec/3552` tree at the tested tip; no env.
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  StatusLegacyStoppedAndStarting`.
  **Expected:** `RESULT=PASS`; leg (a) no port bound: `STATE_LINE_STOPPED=stopped`,
  `PROBE_LINE_STOPPED=  probes: app=not-answered store=not-answered`,
  `EXITCODE_STOPPED=0`; leg (b) one port bound (Vite listener only):
  `STATE_LINE_STARTING` matches `starting (Vite ready, waiting for more)`,
  `PROBE_LINE_STARTING=  probes: app=not-answered store=not-answered`,
  `EXITCODE_STARTING=0`.
  **fails if:** the `stopped` or `starting` token changed; the probe line is missing after
  either; or the exit code is non-zero.
  **Evidence class:** `seam`.

- [ ] **F-7 (R-2, ST-1 - static pins over the Status probe surface and the `Resolve-StatusState` truth table).**
  **Tree:** served `spec/3552` tree at the tested tip.
  **Expected:** in the F-8 harness run, both new pins print `PASS` with these exact
  titles: `dev-env.ps1: Status probe surface present (degraded + probes line +
  Resolve-StatusState)` and `dev-env.ps1: Resolve-StatusState maps ports+probes to
  running/degraded/starting/stopped`; the existing `dev-env.ps1: no global image-name kill
  (/IM), manifest-scoped teardown` pin is `PASS`; the tester also reads `dev-env.ps1` and
  confirms the literals `function Resolve-StatusState`, `function Test-AppServing`,
  `function Get-StoreProbe`, `function Get-LegacyPgPort`, `$script:StatusProbeTimeoutSecs
  = 5`, `SELECT 1`, `telemetry-query.ps1`, `degraded`, `  probes: app=` are present and
  the probe line is emitted from BOTH the env-aware (`Invoke-EnvStatus`) and the legacy
  `Status` arm (directly or through a same-file helper whose body carries the literal).
  **fails if:** either new pin is absent or not `PASS`; a required symbol/literal is
  missing; or the probe line is emitted from only ONE arm. Defect world: a port-only
  Status has no `degraded`, no probe line, no `Resolve-StatusState` -> both pins red.
  **Evidence class:** `structural` (source pins; never credited as behavioural - the
  behavioural proof is F-1..F-6).

- [ ] **F-8 (R-4, ST-2 - the UNLOCKED harness run with no env up is unchanged: exit 0, no reading, no skip, total = baseline + new pins).**
  **Tree:** served `spec/3552` tree at the tested tip; NO env up; no run lock held.
  **Command:** `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell
  -File .opencode/scripts/test-scripts.ps1" -TimeoutSecs 1800` (or the plain `powershell
  -File .opencode/scripts/test-scripts.ps1`; a full run is ~10-15 min).
  **Expected:** `EXITCODE=0`; the `=== Results ===` block reads `Total:  <N>`,
  `Passed: <N>` with NO `Failed:` line and NO `Skipped:` line; `All pipeline scripts
  validated.` printed; the literal `HARNESS ENV READING:` does NOT appear anywhere in
  the output; `Total:` equals the pre-change baseline quoted in the developer's `##
  Developer ST-2 - verification` comment PLUS the new pins landed by ST-2 (read the
  delta; a `Total:` that SHRINKS is an unconditional FAIL); the identity `Total = Passed
  + Failed + Skipped` holds with Failed=0, Skipped=0; the new pins P1..P6 (see the plan's
  pin list) print `PASS`; the 7 existing RUN LOCK pins print `PASS` (quoted in F-11);
  `test-scripts.ps1 itself parses`, `no non-ASCII inside a quoted string in any pipeline
  script (the parser-breaker)`, and the `dev-env.ps1` syntax pin in the `Other scripts`
  loop print `PASS`.
  **fails if:** a `HARNESS ENV READING:` line appears in an unlocked run; a `Skipped:`
  line appears; a `Failed:` line appears; exit is non-zero; `Total:` shrank below the
  pre-change baseline; or a new pin is absent/FAIL.
  **Evidence class:** `live` (the operator's own command against the shipped harness).

- [ ] **F-9 (R-3, R-4, R-5, ST-2 - a LOCKED `pipeline.exe` reports ONE environment reading, SKIPs the dependent pins, exit 2).**
  **Tree:** served `spec/3552` tree at the tested tip; no env up; the artifact at
  `apps/tauri/src-tauri/target/debug/pipeline.exe` exists (the lever builds it if absent).
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  HarnessLocked`.
  **Lever:** bumps `.opencode/scripts/pipeline/src/main.rs` mtime (content untouched; a
  FRESH artifact lets `cargo run` exit 0 with no lock error at all) and holds
  `pipeline.exe` open with `FileShare.Read` only (no write, no delete share), so cargo
  must replace the artifact and fails; runs `powershell -File
  .opencode/scripts/test-scripts.ps1` bounded (`-HarnessTimeoutSecs 1500`); restores the
  mtime in `finally`.
  **Expected:** `RESULT=PASS`; `ARTIFACT_PRESENT=True`; `READING_COUNT=1` and
  `READING_PREFIX_COUNT=1` (the literal `HARNESS ENV READING: pipeline.exe UNREPLACEABLE
  -- cargo could not replace the pipeline artifact (locked: os error 32/5); dependent
  pins SKIPPED (counted as Skipped, not Failed)` printed ONCE); `FAIL_ROWS=0`;
  `LOCK_SIGNATURE_FAIL_ROWS=0`; `SKIP_ROWS` > 0 and equal to `SUMMARY_SKIPPED`;
  `SUMMARY_FAILED=0`; `SUMMARY_TOTAL = SUMMARY_PASSED + SUMMARY_FAILED +
  SUMMARY_SKIPPED` (`ACCOUNTING_OK=True`); `HARNESS_EXITCODE=2`; `INCOMPLETE_LINE`
  matches `INCOMPLETE: <N> pin(s) SKIPPED by an environment reading (pipeline.exe
  unreplaceable) -- the harness did not validate the machine.` with
  `INCOMPLETE_N = SUMMARY_SKIPPED`; `MTIME_RESTORED=True`.
  **fails if:** the reading line appears 0 or >= 2 times; ANY `FAIL` row carries the lock
  signature (`failed to remove file` / `os error 32` / `os error 5` / `Access is denied`
  / `being used by another process` / `HARNESS ENV READING: pipeline.exe UNREPLACEABLE`);
  `SKIP_ROWS` is 0; the `Skipped:` line is absent; the exit code is 0 or 1; the
  `INCOMPLETE:` line is absent or its N differs from `Skipped:`; or the accounting
  identity breaks. Defect world (today's harness): N failure rows naming `pipeline.exe`,
  `Failed: N`, exit 1 -> red.
  **Evidence class:** `seam` (the lever supplies the lock condition - a running env
  holding the artifact; production supplies the stale artifact; the shipped harness
  produces the reading).

- [ ] **F-10 (R-4, ST-2 - a GENUINE failing pin in the same locked run is still reported as a failure; the env reading does not swallow it).**
  **Tree:** served `spec/3552` tree at the tested tip; no env up.
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  HarnessLockedWithFailure`.
  **Lever:** as F-9 PLUS a planted parse error (`if (`) appended to
  `.opencode/scripts/setup-version-shim.ps1` (backed up to
  `.opencode/tmp/3552/planted-setup-version-shim.ps1.bak`, restored in `finally` with a
  SHA-256 check).
  **Expected:** `RESULT=PASS`; `READING_COUNT=1`; `FAIL_ROWS=3` and
  `PLANTED_PIN_FAIL_ROWS=3` (the planted defect's genuine blast radius: its own
  `setup-version-shim.ps1 ... FAIL (parse errors in ...)` syntax pin +
  `shim: -ShimDir shadowing drops the host opencode (fixture wins)` +
  `shim: no installed opencode -> SHADOWED=none (no false shadow)`);
  `PLANTED_TITLE_HITS=3`; `STORE_PATH_FAIL_ROWS=0` (the 7 mock-store-path rows of the
  same locked run are SKIPs, never FAILs); `PLANTED_IN_FAILURES=True` (all three named
  in the `Failures:` list); `LOCK_SIGNATURE_FAIL_ROWS=0`; `SUMMARY_FAILED=3`;
  `SKIP_ROWS` = `SUMMARY_SKIPPED` > 0 (342 after the ST-2-R2 fix: 335 marker SKIPs +
  7 store-path SKIPs); `ACCOUNTING_OK=True` (`Total = Passed + Failed + Skipped`;
  after the fix `531 = 186 + 3 + 342`); `HARNESS_EXITCODE=1` (Failed > 0 outranks the
  exit-2 arm); `RESTORED=True`; `RESTORE_HASH_MATCH=True`; `MTIME_RESTORED=True`.
  **fails if:** the exit code is 0 or 2; `Failed:` is absent; any of the three
  planted-defect pins is not named in `Failures:`; `FAIL_ROWS` is not 3 (a fix that
  swallows the planted failures reads `FAIL_ROWS=0` and exit 2; a fix that leaves the
  mock-store rows FAILing reads `FAIL_ROWS=10` with `STORE_PATH_FAIL_ROWS=7`); the
  reading line is repeated; a lock-signature FAIL row appears; or `RESTORED=False` /
  `RESTORE_HASH_MATCH=False` (the planted defect was not removed - unconditional FAIL).
  **Evidence class:** `seam`.

  > **Round-2 re-cut (QA-R2, Fix Plan round 2 — Fix Scope item 2):** the planted parse
  > error's real blast radius is 3 pins, not 1, so the previous expectation
  > (`FAIL_ROWS=1`, `PLANTED_PIN_FAIL_ROWS=1`, `SUMMARY_FAILED=1`) was an expectation
  > mismatch, not a product defect. AC4 is NOT narrowed: the row still requires genuine
  > failures to be reported as failures (exit 1, the `Failed:` line, named in
  > `Failures:`); only the expected COUNT moved to the count the planted defect actually
  > produces. The row stays discriminating: the 7 store-path rows of the same run must
  > be SKIPs (a fix that leaves them FAILing reddens via `STORE_PATH_FAIL_ROWS` /
  > `FAIL_ROWS=10`). **F-9 needs no re-cut.**

- [ ] **F-11 (R-5, ST-2 - the RUN LOCK behaviour and its pins are preserved; the new path adds no second `.lock` spelling).**
  **Tree:** served `spec/3552` tree at the tested tip.
  **Command:** `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever
  RunLockLiveHolderRefuses` (plus the F-8 run's pin output).
  **Expected, leg (a):** in the F-8 run, all SEVEN existing RUN LOCK pins print `PASS`
  with these exact titles: `run lock: a LIVE holder is REFUSED and NAMED (never assumed
  stale)`, `run lock: a pid-DEAD holder is RECLAIMABLE (a crash must not deadlock the
  gate)`, `run lock: an UNREADABLE owner record is UNKNOWN, never treated as stale`,
  `run lock: the lock path is STABLE and outside the per-run store (else it is
  decorative)`, `run lock: a pid whose process started AFTER the lock is STALE (pid
  reuse, both directions)`, `run lock: a WEDGED live holder is reclaimed past the hold
  ceiling (never a deadlock)`, `run lock: EXACTLY ONE lock path exists in the tree (two
  spellings is the same as none)`. **Leg (b):** the lever writes a live holder record
  (its own live PID, a current `startedAt`) into `.opencode/tmp/harness-run.lock/` and
  runs `test-scripts.ps1` bounded 120 s: `RESULT=PASS`; `HARNESS_EXITCODE=1`;
  `REFUSAL_LINE_PRESENT=True` (`REFUSED: another test-scripts.ps1 run is in progress.`);
  `HOLDER_NAMED=True` (`holder pid : <pid>`); `READING_PRESENT=False` (the refusal
  precedes the pre-flight); `LOCK_PRESERVED=True`; the lever removes only its own lock.
  **fails if:** any RUN LOCK pin is not `PASS`; the live-holder run exits 0 or prints a
  `HARNESS ENV READING:` line; the refusal does not name the holder PID; or the refused
  run removed the lock. Defect world: the pre-flight moved BEFORE `Enter-RunLock` ->
  the live-holder run prints a reading and/or exits 2 instead of the refusal -> red.
  **Evidence class:** `seam` (leg (b)) with the F-8 pin output as structural leg (a).

- [ ] **F-12 (R-5, R-4, ST-2 - the `-PinMatrix` and `-SelfTestWebviewOnly` paths return before the lock and the pre-flight).**
  **Tree:** served `spec/3552` tree at the tested tip.
  **Command:** `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell
  -File .opencode/scripts/test-scripts.ps1 -PinMatrix" -TimeoutSecs 300`.
  **Expected:** `EXITCODE=0`; the output carries `PIN MATRIX: PASS (every hole reddens;
  the pristine tree stays green)`; NO `RUN LOCK ACQUIRED:` line; NO `HARNESS ENV
  READING:` line. Plus a source read: the `-SelfTestWebviewOnly` branch returns at
  `test-scripts.ps1:258` and the `-PinMatrix` branch at `:50-256`, both before
  `Enter-RunLock` (`:644`) and the pre-flight (after `:1088`, before `:1099`).
  **fails if:** the `-PinMatrix` run exits non-zero; prints `RUN LOCK ACQUIRED:` or a
  reading line (the pre-flight leaked into a pre-lock mode); or the early-return order
  changed.
  **Evidence class:** `live` (executed shipped mode) + `structural` (source read).

- [ ] **F-13 (R-2, R-3, ST-1, ST-2 - landing set, no new script, no permission change, PS 5.1 + ASCII-only).**
  **Tree:** served `spec/3552` tree at the tested tip.
  **Command:** `git diff --name-only main...HEAD` (tester grant) plus the F-8 pin output.
  **Expected:** the diff names ONLY `.opencode/scripts/dev-env.ps1`,
  `.opencode/scripts/test-scripts.ps1`, `.opencode/skills/dev-environment/SKILL.md`,
  `.opencode/skills/pipeline-state/SKILL.md` and `.opencode/tests/env-instruments/**`; NO
  `opencode.json`, NO `AGENTS.md`, NO new `.opencode/scripts/*.ps1`; in F-8 the pins
  `test-scripts.ps1 itself parses`, `no non-ASCII inside a quoted string in any pipeline
  script (the parser-breaker)` and the `dev-env.ps1` syntax pin are `PASS`; the existing
  dev-env pins stay `PASS`: `dev-env.ps1: no global image-name kill (/IM),
  manifest-scoped teardown`, `dev-env.ps1: Clean action declared in ValidateSet +
  dispatched`, `dev-env.ps1: accepts -EnvId / -EnvSlot / -ServingCheckout`,
  `same-issue env lease path + schema present (dev-env.ps1 + pipeline-state.rs)`,
  `dev-env.ps1: AssertIsolation action declared in ValidateSet + dispatched`,
  `dev-env.ps1: env-isolation guard surface present (Spec #3066)`, `dev-env.ps1: no /IM
  on the env teardown path (Spec #3066)`, `dev-env.ps1: emits no companion llama port in
  the manifest/evidence/status`.
  **fails if:** any out-of-set path appears in the diff; `opencode.json` is touched; a
  syntax/ASCII pin fails; or a retained dev-env pin fails.
  **Evidence class:** `structural` (diff + harness pins).

- [ ] **F-14 (ST-3, R-2, R-3 - the two pipeline skills document the new contract and keep every pinned token).**
  **Tree:** served `spec/3552` tree at the tested tip.
  **Command:** the F-8 pin output plus a read of the two docs.
  **Expected:** in F-8 the two new doc pins print `PASS`: `dev-environment skill pins the
  Status probe vocabulary (degraded + probes line)` and `pipeline-state skill pins the
  harness environment reading (SKIP + exit 2)`; the retained skill pins stay `PASS`:
  `dev-environment skill documents the cargo wrapper + child a11y read`, `dev-environment
  skill pins the Terminal-vs-shell span-drop recipe (G-345/G-452)`, `dev-environment
  skill pins the governed restart recipe`, `dev-environment skill pins the run-complete
  env teardown`, `pipeline-state skill pins the untruncated record-read recipe`,
  `evidence docs name the attach route and carry no retired mechanism`. The tester reads
  `.opencode/skills/dev-environment/SKILL.md`: the Status row names `degraded` and
  `  probes: app=TOKEN store=TOKEN`; and `.opencode/skills/pipeline-state/SKILL.md`: the
  harness bullet names `HARNESS ENV READING:`, `SKIP (env: pipeline.exe unreplaceable)`,
  `Skipped`, `exit 2`, `INCOMPLETE:`.
  **fails if:** either doc pin is absent or not `PASS`; a retained skill pin fails; or a
  doc lacks the named tokens. Defect world (stale doc): `dev-environment` still teaches
  `running / starting / stopped` alone -> the doc pin red.
  **Evidence class:** `structural`.

## Suite-level pass/fail

PASS = F-1..F-14 all green on the served `spec/3552` tree at the tested tip, every
`fails if:` clause observed false, the F-8 run exits 0 with `Passed:` = `Total:` and no
`Failed:`/`Skipped:` line, and the locked runs exit 2 / 1 with the accounting identity
`Total = Passed + Failed + Skipped`.

FAIL = any `fails if:` clause observed; a row left `UNVERIFIED` with a reachable-world
reason (report the blocker and the command); a planted defect not restored
(`RESTORED=False`); a `Total:` that shrank below the pre-change baseline; or a row that
could not run recorded as PASS.

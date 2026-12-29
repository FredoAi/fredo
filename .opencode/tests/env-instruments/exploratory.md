# env-instruments - Exploratory

Unscripted probes for the two environment instruments (#3552). Each probe names what a
FINDING would look like so a Tester who hits one promotes it to a `functional.md` row
(with the origin note) rather than improvising. Verification policy: `static` (see
`functional.md`). Levers live in `.opencode/tests/env-instruments/levers.ps1`.

- [ ] **E-1 (store probe timeout bound).**
  `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusStoreTimeout
  -EnvId spec3552 -EnvSlot 1` binds a SILENT listener on the store port (accepts the TCP
  handshake, never answers) via a fixture manifest copy, then runs Status.
  **Expected:** `RESULT=PASS`, `PROBE_LINE=  probes: app=answered store=not-answered`,
  `STATUS_SECONDS` <= 30 (the store probe is bounded by `$script:StatusProbeTimeoutSecs =
  5` with `PGCONNECT_TIMEOUT=5`, then killed).
  **A FINDING:** Status returns later than 30 s, or never returns
  (`STATUS_BOUNDED=False`), or reads `store=answered` against a silent listener -> the
  bound is not enforced or the probe treats a TCP connect as an answer. **Promotes to:**
  a functional row naming the timeout path.

- [ ] **E-2 (legacy cluster-dir layout: the `cluster` subdir).**
  The legacy `Get-LegacyPgPort` resolves the shared cluster dir by the product's
  `postgresql.conf` marker rule (`APPDATA\postgres` when it holds the marker, else
  `APPDATA\postgres\cluster`; `cluster_dir.rs:144-165`). Probe the SECOND layout: write a
  fixture shared dir with `postgres\cluster\postgresql.conf` and
  `postgres\cluster\postmaster.pid` (line 4 = a dead port) and NO `postgresql.conf` in
  `postgres\`, then run the legacy Status with `FREDO_SHARED_APPDATA_DIR` = that fixture
  (a variant of `StatusLegacyDegraded`). **Expected:** the store probe resolves the nested
  cluster dir and reads `store=not-answered` (a dead port) rather than `unresolved`/crash.
  **A FINDING:** the probe reads `postgres\postmaster.pid` only (nested layout
  unresolved) or throws.

- [ ] **E-3 (env-mode Status with NO manifest).**
  Run `dev-env.ps1 -Action Status -EnvId spec3552 -EnvSlot 1` when the env was never
  started (no manifest at `.opencode/tmp/envs/spec3552/manifest.json`).
  **Expected:** state line `env spec3552 (issue 3552) -- stopped`, the probe line
  immediately after it (`  probes: app=not-answered store=not-answered`), and the
  pre-existing `  manifest currency: unknown (no manifest -- env not started)` line still
  printed; exit 0. **A FINDING:** the probe line is missing in the no-manifest path, the
  probe crashes on the absent manifest, or the state reads `running`.

- [ ] **E-4 (app probe with a recycled PID / foreign image).**
  The env-mode app probe requires a manifest `app`-role record whose PID is alive AND
  whose live image matches `fredo.exe` (`$script:RoleImage.app`, `Test-RoleImageMatch`).
  Probe a manifest whose `app` record names a live FOREIGN process (e.g. a `cmd.exe` or
  the `node.exe` Vite PID) while both ports are bound.
  **Expected:** `app=not-answered` (image mismatch), state `degraded`.
  **A FINDING:** a live PID alone reads `app=answered` -> the image guard is missing.

- [ ] **E-5 (a NON-lock cargo failure is NOT an environment reading).**
  Plant a parse error in a pipeline crate source (e.g. append `fn (` to
  `.opencode/scripts/pipeline/src/main.rs`, restore in `finally`) with NO handle held on
  `pipeline.exe`, then run `powershell -File .opencode/scripts/test-scripts.ps1`.
  **Expected:** NO `HARNESS ENV READING:` line; the machine pins FAIL as they do today
  (cargo's compile error is not the lock signature); the run exits 1.
  **A FINDING:** a reading line is printed (or pins are SKIPped) for a non-lock cargo
  failure -> `Test-ArtifactLockSignature` is too broad. Restore `main.rs` before leaving.

- [ ] **E-6 (pre-flight probe that cannot start or times out is NOT locked).**
  Read the shipped `Get-PipelineArtifactReading` and confirm its non-lock arms (probe
  cannot start, probe times out past `$script:ArtifactProbeTimeoutSecs = 120`, probe
  exits non-zero without the signature) leave `$script:MachineUnavailable = $false` and
  print no reading. **A FINDING:** any non-lock arm sets the flag or prints the reading
  -> an unreachable probe would silently skip the machine pins. (Source read; no
  induction lever for a hanging probe is shipped.)

- [ ] **E-7 (the reading line prints ONCE when a pin discovers the lock first).**
  Read the shipped `Test-Script`/`Test-Script-Syntax` disposition and the
  `$script:EnvReadingPrinted` guard: a locked failure first seen in a pin body (the
  pre-flight read a healthy artifact moments earlier) must print the reading line ONCE
  and set `$script:MachineUnavailable = $true`; a later locked failure prints no second
  reading. **A FINDING:** the disposition prints the reading per pin (N readings for one
  cause) or skips without printing the reading at all.

- [ ] **E-8 (two `cargo build` mutation pins under the lock).**
  The two direct `cargo build --manifest-path .opencode/scripts/pipeline/Cargo.toml`
  pins (`test-scripts.ps1:11662`, `:23248`) do not call `rust-script`; under the lock
  their failure text carries cargo's lock signature and they must be SKIPped by the
  signature arm, not reported FAIL. Probe F-9's `FAIL_ROW:` lines and `SKIP_ROWS`:
  **A FINDING:** either pin prints a FAIL row naming `pipeline.exe` under the lock.

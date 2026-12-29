# env-instruments - Smoke

Fast sanity pass before the functional set. **Adaptation note (G-089):** this slice has no
product runtime, no webview and no `telemetry_spans` (verification policy `static`), so
the app-boot boilerplate does not apply. Each case is one command and one reading against
the served `spec/3552` tree at the tested tip.

- [ ] **S-1: the tree is the spec tree at the tested tip.**
  `git log -1 --format=%h` and `git status --short` (tester grant): the served checkout
  is `spec/3552`; the working tree carries no unexpected modification outside
  `.opencode/tmp/**`. **Reddens when:** the tester is on the wrong tree or a previous
  lever left a planted defect (`setup-version-shim.ps1` modified -> see F-10's
  `RESTORED`).

- [ ] **S-2: the Status probe surface is live in the served tree (no env needed).**
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -File
  .opencode/scripts/dev-env.ps1 -Action Status"`: `EXITCODE=0` and the output carries a
  probe line matching `  probes: app=` immediately after the state line (legacy arm, no
  env: state `stopped`, probe `  probes: app=not-answered store=not-answered`).
  **Reddens when:** ST-1 did not land (no probe line) or the legacy arm was missed.

- [ ] **S-3: the harness parses and its pre-lock matrix still passes.**
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -File
  .opencode/scripts/test-scripts.ps1 -PinMatrix" -TimeoutSecs 300`: `EXITCODE=0`, the
  output carries `PIN MATRIX: PASS (every hole reddens; the pristine tree stays green)`,
  and NO `RUN LOCK ACQUIRED:` / `HARNESS ENV READING:` line. **Reddens when:** the
  harness has a parse error (ST-2 edit broke it) or the pre-flight leaked into a pre-lock
  mode.

- [ ] **S-4: the levers script loads and lists its levers.**
  `powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever List`: prints the
  lever list and `RESULT=PASS`, exit 0. **Reddens when:** the lever script was not
  persisted or fails to parse.

- [ ] **S-5: the two new doc pins exist.**
  Read the F-8 output (or the `-PinMatrix`-free harness run): the pins `dev-environment
  skill pins the Status probe vocabulary (degraded + probes line)` and `pipeline-state
  skill pins the harness environment reading (SKIP + exit 2)` appear and print `PASS`.
  **Reddens when:** ST-2/ST-3 did not land the doc pins or the doc edit dropped a token.

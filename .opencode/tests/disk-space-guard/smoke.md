# disk-space-guard smoke tests

The standard smoke boilerplate (app window, console, feature surface, settings, screenshot) does
NOT apply: this slice has no application, no webview and no telemetry surface. The smoke checks
below are the adapted equivalents -- the guard's own self-test, the probe's parse, and the
machine-reference scan.

- [ ] S-1 The guard's own instrument is green.
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -SelfTest")`.
      EXPECTED: exit 0 and `SELFTEST: PASS (all 7 controls passed)`.
      EDGE: the guard measures the REAL volume, so a live free-space figure that moved between
      legs is normal -- the self-test asserts the VERDICTS and the threshold SOURCE, and
      `sameDirsNumbersAsLeg1` compares the two dirs figures, not the free-space number.

- [ ] S-2 The probe parses under PowerShell 5.1.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/tests/disk-space-guard/scripts/probe-machine-refs.ps1)`.
      EXPECTED: exit 0 with `PARSE_ERRORS=0` and `NON_ASCII_IN_QUOTED_REGION=0`.
      EDGE: a probe that does not parse is a named instrument failure at its first real use.

- [ ] S-3 The machine-reference probe runs and its universe is aimed.
      `SUITE(disk-space-guard/scripts/probe-machine-refs.ps1)`.
      EXPECTED: exit 0, `READING=ok`, `EXAMINED_FILES` above 0, and `CROSS_CHECK_HITS` above 0.
      EDGE: exit 2 naming a misaimed universe is the instrument failure this smoke case exists to
      catch FIRST -- the guard count is meaningless without it.

- [ ] S-4 The guard is reachable through the wrapper at all.
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -MinFreeGb 0 -Json")`.
      EXPECTED: a JSON receipt on stdout and `EXITCODE=0`.
      EDGE: a sandbox refusal here is a tool-access gap (the grants are restart-inert), never a
      product FAIL. If `RC(...)` cannot reach it either, record the gap and use F-3's `-SelfTest`
      leg from the developer's posted verification as the disclosed substitute.

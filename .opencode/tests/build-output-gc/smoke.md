# build-output-gc smoke tests

The standard smoke boilerplate (app window, console, feature surface, settings, screenshot) does
NOT apply: this slice has no application, no webview and no telemetry surface. The smoke checks
below are the adapted equivalents -- the GC's own self-test, the probes' parse, and the receipt's
shape.

- [ ] S-1 The GC's own instrument is green.
      `RC("powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -SelfTest")`.
      EXPECTED: exit 0 and a final `SELFTEST: PASS (9 controls: ...)` line.
      EDGE: exit 2 is the REFUSED / NOT MEASURED code and means nothing was deleted -- read the
      printed reason before calling it a failure. A control count other than the shipped one is a
      subject reading to record, not a smoke failure.

- [ ] S-2 The three probes parse under PowerShell 5.1.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/tests/build-output-gc/scripts/probe-receipt.ps1)`, and the same for
      `probe-count-files.ps1` and `probe-step13.ps1`.
      EXPECTED: all three exit 0 with `PARSE_ERRORS=0` and `NON_ASCII_IN_QUOTED_REGION=0`.
      EDGE: a probe that does not parse is a named instrument failure at its first real use.

- [ ] S-3 The receipt probe reads a receipt and names its fields.
      `SUITE(build-output-gc/scripts/probe-receipt.ps1 -Path .opencode/tmp/3357/gc-dryrun.json)`.
      EXPECTED: exit 0, `READING=ok`, `FIELD schema=fredo.build-output-gc/1`, `DIR_COUNT` at or
      above 1, and one `DIR <i> path=...` line per entry.
      EDGE: exit 2 with `INSTRUMENT FAILURE` means the receipt is missing or malformed -- run the
      GC with `-ReceiptPath` first. A `MISSING=` line is a schema failure, never a zero.

- [ ] S-4 The file-count probe enumerates a real directory.
      `SUITE(build-output-gc/scripts/probe-count-files.ps1)`.
      EXPECTED: exit 0, `READING=ok`, `FILE_COUNT=` above 0 and `POPULATION=non-empty` on a
      populated `deps/`.
      EDGE: `POPULATION=empty` is a legitimate reading of an empty dir and is printed as such --
      a row must not read it as a pass. Exit 2 naming a missing directory is the "not built yet"
      case, not a failure.

- [ ] S-5 The step-13 anchor resolves.
      `SUITE(build-output-gc/scripts/probe-step13.ps1)`.
      EXPECTED: exit 0 and `ANCHOR_HITS` at or above 1.
      EDGE: exit 2 naming a missing anchor means the playbook moved and the probe is misaimed --
      an instrument failure, not a product FAIL. This is the cheapest check that the R-4c row can
      read anything at all.

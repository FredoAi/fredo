# planning-census — Smoke

> The five-instrument sanity run for the planning-exit triage census (#3404). This slice has **no
> app, no webview, no console and no telemetry surface**, so the standard `S-1..S-5` webview
> boilerplate (DOM snapshot, console errors, screenshot) is **N/A here by subject** — those cases
> would have nothing to boot. The equivalents below are the instruments the feature actually lives
> in, each with the reading that proves it ran.
>
> Run from the repo root, ONE command per line. Read-base: planning tip `9510b7f`.

- [ ] **S-1 (the pin runs its own controls):** `CENSUS-SELFTEST`
      (`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -SelfTest"`).
      **Expected:** `EXITCODE=0`, every `CONTROL …` line PASS, and the final
      `RESULT: CLEAN (<n> controls)` line — quote `<n>` from the run. **FAILS IF:** the run exits
      non-zero, any control reads FAIL, or the RESULT line is absent (an empty capture is a failed
      instrument, never a pass).
- [ ] **S-2 (the census still judges the real plan surface):**
      `CENSUS(-File .opencode/tests/planning-census/fixtures/plan-full-skeleton-sized.md)`.
      **Expected:** `EXITCODE=0` and the census's OWN final line
      `RESULT: DRIVABLE (no undrivable QA rows)` — not a child's `RESULT: CLEAN`. **FAILS IF:** the
      sized fixture refuses (either the new predicate or a child gate reddened) or no final RESULT
      line prints.
- [ ] **S-3 (the harness is green, with its population):**
      `powershell -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** `Total:` at least 435 (the plan's floor, no drop), `Failed:` absent or 0, and
      `Skipped:` quoted. **FAILS IF:** the total fell below 435 (an existing test was deleted) or a
      case in the `Pipeline checks (P6)` group appears in the Failed list. A bare "green" is not the
      receipt — quote the figures.
- [ ] **S-4 (the ceiling ratchet holds):** `CEILINGS`
      (`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1"`).
      **Expected:** `RESULT: WITHIN CEILINGS (n=<n>)` and `EXITCODE=0`. **FAILS IF:** it reads
      `RESULT: GROWN` (an unpaid playbook growth) or `RESULT: FAIL-CLOSED` (the table could not judge).
- [ ] **S-5 (the committed instruments exist where the rows point):** Read each path and confirm it
      is present and non-empty — `.opencode/scripts/check-plan-drivability.ps1`,
      `.opencode/scripts/check-playbook-ceilings.ps1`, `.opencode/scripts/test-scripts.ps1`,
      `.opencode/scripts/run-exitcode.ps1`, `.opencode/scripts/guard-universe.ps1`, and the four
      fixtures plus three token files under `.opencode/tests/planning-census/fixtures/`.
      **Expected:** all present, and `git status --short` prints nothing afterwards (nothing the runs
      touched was modified). **FAILS IF:** a path is missing (Glob cannot prove absence in a
      dot-directory — use an exact-path Read or a directory listing, never a glob, G-024/G-093).

## N/A, with the reason

- **App boot / window render / console / screenshot (the standard S-1..S-4 boilerplate):** not
  applicable. The feature is the planning template, three docs and a committed PowerShell check —
  there is no process to launch and no rendered surface to capture. Recording this as N/A is the
  correct reading, not a skipped leg.
- **Telemetry:** not applicable and must not be manufactured — a `telemetry_spans` query would
  evidence nothing here (the slice emits no span and no event).

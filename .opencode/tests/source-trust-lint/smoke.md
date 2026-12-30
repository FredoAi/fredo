# source-trust-lint — Smoke

> The five-instrument sanity run for the citation/link linter (#3542). This slice has **no app, no
> webview, no console and no telemetry surface**, so the standard `S-1..S-5` webview boilerplate
> (DOM snapshot, console errors, screenshot) is **N/A here by subject** — those cases would have
> nothing to boot. The equivalents below are the instruments the feature actually lives in, each
> with the reading that proves it ran.
>
> Run from the repo root, ONE command per line. Read-base: the tested tip (`spec/3542` head). The
> linter runs go through the granted wrapper:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 <args>"`
> (the linter spellings and the `source-trust-lint` skill allow are the rules ST-1 lands).

- [ ] **S-1 (the harness is green, with its population):** `powershell -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** quote `Total:`, `Passed:`, and `Failed:` / `Skipped:` when printed; `Total:` is
      at least 568 (the 564 planning-tip reading plus the four named source-trust pins); the ONLY
      Failed line is the standing environment case
      `ui-composition: -SelfTest passes all nine controls` (`pnpm` not on the harness child's PATH).
      **FAILS IF:** any OTHER case appears in the `Failures:` list, `Total:` is below 568, or no
      `=== Results ===` block prints. A bare "green" is not the receipt — quote the figures.

- [ ] **S-2 (the linter answers on the conforming fixture):** run the wrapper around
      `check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md`.
      **Expected:** `FILE=docs/agentic-pipeline/source-trust-worked-example.md`,
      `LINK-CHECK: skipped (offline default; pass -ResolveLinks to attempt http(s) resolution)`,
      `RESULT: CONFORMING (violations=0)` and `EXITCODE=0`. **FAILS IF:** the command cannot run
      (the script is absent), any `VIOLATION` line prints, or the exit code is not 0.

- [ ] **S-3 (the linter self-test is clean):** run the wrapper around
      `check-source-trust.ps1 -SelfTest`. **Expected:** `EXITCODE=0`, printed control lines, and the
      terminator `RESULT: CLEAN (<n> controls)`. **FAILS IF:** the exit code is 1 or 2, a control
      line names a FAIL, or the terminator is absent. Quote `<n>`.

- [ ] **S-4 (the four named pins are present and PASS):** from the S-1 run quote the four lines
      `source-trust-lint: -SelfTest passes`;
      `source-trust-lint: the worked example is the conforming fixture`;
      `source-trust-lint: #3469 is the seeded-defect demonstration`;
      `source-trust-lint and websearch grants reach their documented holders and no others`.
      **Expected:** all four read PASS. **FAILS IF:** any of the four is absent (the pin family
      never landed) or reads FAIL.

- [ ] **S-5 (the landing paths and the instruments exist where the rows point):** `Read` the two
      created paths (`.opencode/scripts/check-source-trust.ps1`,
      `.opencode/skills/source-trust-lint/SKILL.md`), the seven edited paths (`opencode.json`,
      `docs/agentic-pipeline/permissions.md`, `.opencode/scripts/test-scripts.ps1`,
      `docs/agentic-pipeline/source-trust-standard.md`,
      `docs/agentic-pipeline/reference/software-architect-guidance.md`,
      `docs/agentic-pipeline/reference/developer-guidance.md`,
      `docs/agentic-pipeline/reference/tester-guidance.md`) and the two fixtures
      (`docs/agentic-pipeline/source-trust-worked-example.md`,
      `research/spikes/3469-settings-design-direction.md`); then `git status --short` and confirm
      nothing the runs touched was modified. **Expected:** all present and non-empty; `git status
      --short` shows only the tester's own suite edits and the pre-existing ` M opencode.json`.
      **FAILS IF:** a path is missing — prove presence by an exact-path `Read` or a directory
      listing, never a glob (dot-directories are invisible to it, G-024/G-093) — or a run left the
      tree modified.

## N/A, with the reason

- **App boot / window render / console / screenshot (the standard S-1..S-4 boilerplate):** not
  applicable. The feature is a PowerShell script, a skill, harness pins, permission rules and
  Markdown docs — there is no process to launch and no rendered surface to capture. Recording this
  as N/A is the correct reading, not a skipped leg.
- **Telemetry:** not applicable and must not be manufactured — a `telemetry_spans` query would
  evidence nothing here (the slice emits no span and no event).

---

## Evidence — pending testing

Seeded at the planning tip `3e446d33`: the linter script, the skill, the rules and the pins do not
exist there, so S-2 … S-5 are red pre-change and S-1 reads 564 pins with the one known environment
failure. The tester quotes the figures and posts the verdict as `## Tests Runs` on #3542.

# source-trust — Smoke

> The five-instrument sanity run for the source-trust standard (#3540). This slice has **no app, no
> webview, no console and no telemetry surface**, so the standard `S-1..S-5` webview boilerplate
> (DOM snapshot, console errors, screenshot) is **N/A here by subject** — those cases would have
> nothing to boot. The equivalents below are the instruments the feature actually lives in, each
> with the reading that proves it ran.
>
> Run from the repo root, ONE command per line. Read-base: the tested tip (`spec/3540` head).
> Every script run goes through the granted wrapper:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/<check>.ps1 ..."`.

- [ ] **S-1 (the docs prose absence guard runs green):** run the wrapper around
      `check-navigation-prose-retired.ps1`. **Expected:** `EXITCODE=0`, `Scanned files:` above 0
      (quote the count), `HITS: 0 (0 not covered by the evidence allowlist)`, and
      `RESULT: CLEAN (zero deleted-navigation references in the scanned prose roots)`. **FAILS IF:**
      the run exits non-zero, `Scanned files: 0` (a failed instrument), or no `RESULT:` line prints.
- [ ] **S-2 (the duplication check runs `new=0` in delta mode):** run the wrapper around
      `check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt`.
      **Expected:** `EXITCODE=0`, a
      `POPULATION files=… chars=… windows=… excluded=references.md` line, `hits=N new=0`, and
      `RESULT: CLEAN (files=… windows=… new=0)`. **FAILS IF:** `new` is above 0, a `NEWREGION` line
      appears, or the exit is 2 (an absent baseline fails closed).
- [ ] **S-3 (the harness is green, with its population):** `powershell -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** `Failed:` absent or 0, `Skipped:` quoted, and the two named pins read PASS —
      `playbook-duplication: pristine (delta form, new=0)` and
      `references-query P13: the 13 AC2 surfaces carry the route (the pre-change form is the control)`.
      Quote the `Total:` / `Passed:` / `Failed:` / `Skipped:` figures. **FAILS IF:** a case in the
      `Pipeline checks (P6)` group appears in the Failed list or either named pin FAILs. A bare
      "green" is not the receipt — quote the figures.
- [ ] **S-4 (the ceiling ratchet holds):** run the wrapper around `check-playbook-ceilings.ps1`.
      **Expected:** `RESULT: WITHIN CEILINGS (n=<n>)` and `EXITCODE=0`. **FAILS IF:** it reads
      `RESULT: GROWN` (an unpaid playbook growth) or `RESULT: FAIL-CLOSED` (the table could not
      judge).
- [ ] **S-5 (the landing paths and the instruments exist where the rows point):** `Read` each of
      the seven landing paths (`docs/agentic-pipeline/source-trust-standard.md`,
      `docs/agentic-pipeline/templates/research-record-template.md`,
      `docs/agentic-pipeline/source-trust-worked-example.md`,
      `docs/agentic-pipeline/common-rules.md`, `docs/agentic-pipeline/playbooks/references.md`,
      `docs/agentic-pipeline/README.md`, `research/spikes/README.md`) and the committed
      instruments the rows run (`check-navigation-prose-retired.ps1`,
      `check-playbook-duplication.ps1`, `check-playbook-ceilings.ps1`, `test-scripts.ps1`,
      `run-exitcode.ps1`, `research/spikes/3406-playbook-trim/baseline.txt`). **Expected:** all
      present and non-empty, and `git status --short` prints nothing afterwards (nothing the runs
      touched was modified). **FAILS IF:** a path is missing (Glob cannot prove absence in a
      dot-directory — use an exact-path Read or a directory listing, never a glob, G-024/G-093).

## N/A, with the reason

- **App boot / window render / console / screenshot (the standard S-1..S-4 boilerplate):** not
  applicable. The feature is three Markdown documents, four edited documents and the committed
  checks that read them — there is no process to launch and no rendered surface to capture.
  Recording this as N/A is the correct reading, not a skipped leg.
- **Telemetry:** not applicable and must not be manufactured — a `telemetry_spans` query would
  evidence nothing here (the slice emits no span and no event).

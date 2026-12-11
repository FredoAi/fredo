# kpi-census — Smoke

Run these SIX before the functional set. Each is one command and one reading, chosen to fail loudly
rather than plausibly.

> **Adaptation note (G-089):** the standard app-boot boilerplate (`tauri_webview_dom_snapshot`,
> `tauri_read_logs`, window render, screenshot) does **not** apply — this slice is the pipeline
> crate's CLI read verbs plus the committed census table and the offline harness, with no webview or
> product telemetry surface. The smoke set is adapted to the **system under test**: the state
> machine, the four read renderings, the census artifact, the offline harness, and the record's
> integrity.

> **The plan's single verification-policy declaration lives in the `## QA Expert` section of the
> plan**; this file restates no class. Where a step needs an exit code, use the committed wrapper
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "<cmd>"` and read its `EXITCODE=`
> line — a pin's word `PASS` alone is not a reading.

- [ ] **S-1: The crate builds and the state machine still runs.**
  `powershell -File .opencode/scripts/cargo-isolated.ps1` builds `.opencode/scripts/pipeline` clean,
  then `rust-script .opencode/scripts/pipeline-state.rs --issue 3400 --agent tester` prints the
  `=== PIPELINE STATE ===` block with a `Phase:` and a `Validation:` line.
  **Reddens when:** the census/retirement change does not compile, or a new argument in
  `ActionArgs` breaks parsing for every other action.

- [ ] **S-2: The record is intact.**
  `rust-script .opencode/scripts/pipeline-state.rs --action verify` prints
  `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The full clause matters —
  a prefix-only match is not this reading.
  **Reddens when:** a read appended an event or rewrote a line (R-9).

- [ ] **S-3: The offline harness is green.**
  `powershell -File .opencode/scripts/test-scripts.ps1` exits **0**, `Passed:` equals `Total:`, there
  is **no** `Failed:` line, and the total is **≥ 423** (the measured baseline — the count may only
  grow).
  **Reddens when:** a new census pin is red, a pre-existing health / Little's Law pin moved, or the
  total drops below 423 (R-1).

- [ ] **S-4: All four renderings emit and parse.**
  Each of `--action health --json`, `--action metrics --all --json`,
  `--action metrics --issue 3400 --json`, and `--action metrics --by-build --since 2025-12-31T00:00:00+00:00 --json`
  parses as JSON with `EXITCODE=0`; the by-build leg is invoked with an explicit `--since` that
  covers the fixture base (`2026-01-01T00:00:00+00:00`) because the default window is computed from
  *now*.
  **Reddens when:** a rendering is malformed by a hand-built string, or a verb exits non-zero on a
  store it used to read.

- [ ] **S-5: The census artifact exists, parses, and declares its own counts.**
  Read `.opencode/scripts/pipeline/KPI_CENSUS.md`: it carries the count line
  `health=75 metrics-all=9 metrics-issue=10 metrics-by-build=16 human=8 total=118`, and every table
  row has exactly five `|`-delimited cells with cell 5 ∈ {`PINNED`, `CORRECTED`, `RETIRED`}.
  **Reddens when:** the file is absent, a row is wrapped/4-cell, or the counts disagree with the
  table (F-5, C-6).

- [ ] **S-6: The retired spellings are absent from every human rendering.**
  `--action health` and `--action metrics --all` contain neither `Calls by agent` nor
  `Calls by phase`; `--action metrics --issue 3400` contains neither `Agent calls` nor
  `agent_calls`; `--action metrics --issue 3400 --json` carries no `agent_calls` property; and
  `--action health` prints `Events by agent:` / `Events by phase:`.
  **Reddens when:** a retired spelling survives in any rendering, or a corrected label is missing
  (F-15, F-16).

---

**Not a gate for this suite:** no `pnpm` build and no desktop app launch are required to run these
six. A smoke PASS obtainable only from a running webview would be a false gate — this spec has no
webview surface.

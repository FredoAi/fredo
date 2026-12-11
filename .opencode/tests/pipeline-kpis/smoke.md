# pipeline-kpis — Smoke

Run these SIX before the functional set. Each is one command and one reading, chosen to fail loudly
rather than plausibly.

> **Adaptation note (G-089):** the standard app-boot boilerplate (`tauri_webview_dom_snapshot`,
> `tauri_read_logs`, window render, screenshot) does **not** apply — this slice is the pipeline
> crate's CLI read verbs over the machine's own JSONL event log, with no webview or product
> telemetry surface. The smoke set is adapted to the **system under test**: the state machine, the
> crate's read verbs, the offline harness, and the record's integrity.

- [ ] **S-1: The crate builds and the state machine still runs.**
  `powershell -NoProfile -File .opencode/scripts/cargo-isolated.ps1` (the sanctioned wrapper) builds
  `.opencode/scripts/pipeline` clean, then `rust-script .opencode/scripts/pipeline-state.rs --issue
  3365 --agent tester` prints the `=== PIPELINE STATE ===` block with a `Phase:` and a `Validation:`
  line.
  **Reddens when:** the new `commands/kpi.rs` module does not compile, or a `--k` addition to
  `ActionArgs` breaks argument parsing for every other action.

- [ ] **S-2: The record is intact.**
  `rust-script .opencode/scripts/pipeline-state.rs --action verify` prints
  `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The full clause matters —
  a prefix-only match is not this reading.
  **Reddens when:** a KPI read rewrote a line or appended an event.

- [ ] **S-3: The offline harness is green.**
  `powershell -File .opencode/scripts/test-scripts.ps1` exits **0**, `Passed:` equals `Total:`, and
  there is **no** `Failed:` line.
  **Reddens when:** any new KPI pin is red, or a pre-existing health/Little's-Law pin moved. Fast
  form of F-38.

- [ ] **S-4: The four KPI objects are emitted and parse.**
  `rust-script .opencode/scripts/pipeline-state.rs --action health --json` parses as JSON and
  contains the four top-level objects `tool_call_accuracy`, `pass_k`, `latency` and
  `human_intervention`, each with a `state` (or per-percentile `*_state`) field.
  **Reddens when:** a KPI is emitted only in the human rendering (the AC requires both), or the JSON
  is malformed by a hand-built string.

- [ ] **S-5: The human rendering carries the four labelled lines.**
  `--action health` prints a line beginning `Tool-call accuracy:`, one beginning `Pass^`, one
  beginning `Latency:` and one beginning `Human intervention:` — and the `Tool-call accuracy:` line
  contains the literal phrase `action outcomes`.
  **Reddens when:** a figure exists in JSON but not on the operator's screen, or the denominator
  phrase is missing (the AC's "the reader can state what it is measured over without opening the
  code").

- [ ] **S-6: The neighbours this slice must NOT change are still exactly as `origin/main` has them.**
  `rust-script .opencode/scripts/pipeline-state.rs --action metrics --issue 3365 --json` still
  carries the `agent_calls` key and `--action metrics --issue 3365` still prints the
  `Agent calls:` line; `--action health` still prints the `First-pass rate:`, `Throughput:` and
  `Calls by agent:` lines in their current shape.
  **Reddens when:** this slice retires `agent_calls`, corrects `First-pass rate`/`Throughput`, or
  relabels `Calls by …` — all of that is **follow-up #3400's** AC5, and landing it here is a scope
  violation (regression cases R-2, R-3 and R-9).

---

**Not a gate for this suite:** no `pnpm` build and no desktop app launch is required to run these
six. A smoke PASS obtainable only from a running webview would be a false gate — this spec has no
webview surface.

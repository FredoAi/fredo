# pipeline-health-measures — Smoke

Run these SEVEN before the functional set. Each is one command and one reading, chosen to fail loudly
rather than plausibly.

> **Adaptation note (G-089):** the standard app-boot boilerplate (`tauri_webview_dom_snapshot`,
> `tauri_read_logs`, window render, screenshot) does **not** apply — this slice is the pipeline
> crate's CLI read verb over the machine's own JSONL event record, with no webview or product
> telemetry surface. The smoke set is adapted to the **system under test**: the state machine, the
> crate's `health` verb, the offline harness, and the record's integrity.

> **Reading rule.** The plan's single verification-policy declaration lives in the `## QA Expert`
> section of the plan; this file restates no class. Quote commands and outputs into the posted
> `## Tests Runs` verdict; a pin's word `PASS` alone is not a reading.

- [ ] **S-1: The crate builds and the state machine still runs.**
  `powershell -NoProfile -File .opencode/scripts/cargo-isolated.ps1` builds
  `.opencode/scripts/pipeline` clean, then
  `rust-script .opencode/scripts/pipeline-state.rs --issue 3452 --agent tester` prints the
  `=== PIPELINE STATE ===` block with a `Phase:` and a `Validation:` line.
  **Reddens when:** the new `kpi.rs`/`health.rs` changes do not compile, or a new argument breaks
  parsing for every other action.

- [ ] **S-2: The record is intact.**
  `rust-script .opencode/scripts/pipeline-state.rs --action verify` prints
  `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The full clause matters —
  a prefix-only match is not this reading.
  **Reddens when:** a health read appended an event or rewrote a line.

- [ ] **S-3: The offline harness is green.**
  `powershell -File .opencode/scripts/test-scripts.ps1` exits **0**, `Passed:` equals `Total:`,
  there is **no** `Failed:` line, and the total is **≥ the fork-point baseline**. The census count
  constants read 102/159 (`health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16
  families=14 human=8 total=159` — the `families=14`/`total=159` pair is Spec #3592's re-cut, made
  in F-40's landing; `human` stays 8).
  **Reddens when:** a new health-measure pin is red, a pre-existing health / Little's Law pin
  moved, or the total drops.

- [ ] **S-4: Both health renderings emit and parse.**
  `rust-script .opencode/scripts/pipeline-state.rs --action health --json` parses as JSON and
  carries `awaiting_operator` (7 keys), the `throughput_*` family (`throughput_per_hr`,
  `throughput_pipeline_active_per_hr`, `_specs`, `_window_hrs`, `_state`, `_meaning`, `_source`,
  `throughput_specs`, `throughput_window_hrs`, `throughput_state`, `throughput_meaning`,
  `throughput_source`) and `little_law` with `in_flight`, `rate_per_hr`, `rate_window_hrs`,
  `rate_population`, `cycle_window`, `source`, `cycle_meaning`, `rate_meaning`, `wip_meaning`;
  `--action health` exits 0.
  **Reddens when:** a rendering is malformed, or a key exists in only one rendering.

- [ ] **S-5: The human rendering carries the new labelled block and no unlabelled throughput.**
  `--action health` prints lines beginning `Awaiting operator:`, `Throughput (wall-clock, includes
  awaiting-operator):`, `Throughput (pipeline-active, excludes awaiting-operator):`, `Cycle time:`,
  `Queue wait:`, `Little's Law: WIP=` and `WIP: <n> in flight —`; **no** line matches
  `^Throughput:`.
  **Reddens when:** a figure exists only in JSON, the unlabelled throughput line survives, or a
  meaning/population clause is missing.

- [ ] **S-6: The population identities close on the real record.**
  On `--action health --json` over the real record: `little_law.wip == little_law.in_flight.length`;
  `little_law.completed_specs == latency.n == throughput_pipeline_active_specs ==
  little_law.rate_population`; `awaiting_operator.measured_specs == little_law.queue_wait_specs`;
  `awaiting_operator.hrs == little_law.queue_wait_hrs`;
  `little_law.rate_per_hr == throughput_pipeline_active_per_hr`;
  `little_law.rate_window_hrs == throughput_pipeline_active_window_hrs`;
  `little_law.measured == (little_law.completed_specs >= 2)`; `little_law.computed_wip ==
  little_law.rate_per_hr * little_law.avg_cycle_hrs` when measured; the two consecutive reads are
  byte-identical.
  **Reddens when:** any identity fails or two reads differ (full coverage is F-24).

- [ ] **S-7: The `families` verb renders and is read-only (Spec #3592).**
  `rust-script .opencode/scripts/pipeline-state.rs --action families --json` parses as JSON, carries
  `families[]` and `population`, and exits **0**; run `--action verify`, which prints
  `INTEGRITY: OK — record is append-only and unmodified`.
  **Reddens when:** the new verb crashes, emits no population block, or appended an event.

---

**Not a gate for this suite:** no `pnpm` build and no desktop app launch is required to run these
seven. A smoke PASS obtainable only from a running webview would be a false gate — this spec has no
webview surface.

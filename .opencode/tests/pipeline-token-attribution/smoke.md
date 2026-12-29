# pipeline-token-attribution — Smoke

Run these SIX before the functional set. Each is one command and one reading, chosen to fail loudly
rather than plausibly.

> **Adaptation note (G-089):** the standard app-boot boilerplate (`tauri_webview_dom_snapshot`,
> `tauri_read_logs`, window render) does **not** apply — this slice is the pipeline machine + a
> telemetry-query recipe, with no webview surface. The smoke set is adapted to the **system under
> test**: the state machine's `tokens` read, the dispatch record on disk, and the store read.

- [ ] **S-1: The state machine still runs.** `rust-script .opencode/scripts/pipeline-state.rs
  --issue 3361 --agent tester` prints the `=== PIPELINE STATE ===` block, its closing
  `====================` rule, a `Phase:` line and a `Validation:` line.
  **Reddens when:** a new action arm or the report module breaks `run_action` dispatch, or the
  context renderer panics on a record carrying the new `session` field.

- [ ] **S-2: The record is intact.** `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  prints `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The clause matters —
  a prefix-only match is not this reading.
  **Reddens when:** the settle path rewrote a line, or a timestamp shape changed.

- [ ] **S-3: The offline harness is green.** `powershell -File .opencode/scripts/test-scripts.ps1`
  exits **0**, `Passed:` equals `Total:`, and there is **no** `Failed:` line.
  **Reddens when:** the `ACTION_SPECS` / `run_action` set-equality pin (A2-a) fails — i.e. a new
  action landed in one file only — or an existing dispatch pin moved. Fast form of F-16.

- [ ] **S-4: The new surface is enumerable.** `rust-script .opencode/scripts/pipeline-state.rs
  --action help` lists **both** `dispatch-session` (gate `orchestrator`) and `tokens` (gate `any`),
  with the gate text beside each name.
  **Reddens when:** an action was added to `run_action` but not to `ACTION_SPECS` (or the reverse) —
  the `--action help` text is generated from `ACTION_SPECS`, so a missing row reads as a missing
  action. Fast form of F-10.

- [ ] **S-5: The store answers, or says why not — the gate for every store row.**
  `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT count(*) AS
  fredo_llm_spans FROM telemetry_spans WHERE span_name = 'fredo.llm'" -Manifest
  .opencode/tmp/envs/spec3361/manifest.json` — record **which of the three states** the read is in:
  a number (`N` rows), **`unreachable`** (quote the refusal — the M13 shape is
  `PostgreSQL port unresolved (0)`), or **`unestablished`** (no manifest / the query did not run).
  **Never record `0` for an unrun or refused read.**
  **Reddens when:** the port resolves from a **sibling** env's cluster, or the reading is taken
  without stating which store and which `PG_PASSWORD_SOURCE=` channel produced it. Fast form of
  F-6/F-7/F-8/F-9's gate.

- [ ] **S-6: The record shape moved, and the read side projects it.** Read `.opencode/tmp/<issue>/`
  (directory listing) and open each `dispatch-<role>.<stream>.json` written after the change:
  `session` is present with one of the three **written** literals (and never `legacy`), and `stream`
  matches `^[a-z0-9][a-z0-9-]{0,31}$` (`default` when `--stream` was omitted). The **pre-change**
  records — a legacy role-keyed `dispatch-<role>.json` (the planning-round roles, not re-dispatched)
  — still carry six fields and project `stream = "default"` — expected. Then run
  `rust-script .opencode/scripts/pipeline-state.rs --action tokens --issue <issue>` and confirm
  those pre-change records appear under `unattributed` with **`reason=legacy`** and
  `role/stream=<role>/default` (fast form of F-17), that the `unattributable: <n> of <m> records
  (unattributed=<a> pending=<p> unreadable=<u>) — role/stream: <comma list or none>` line is
  printed, and that a clean directory prints **`unattributable: 0 of 0 records (unattributed=0
  pending=0 unreadable=0) — role/stream: none`** rather than omitting the line (fast form of F-18).
  **Reddens when:** the writer omitted `session` or `stream` (a post-change record reads `legacy` or
  loses its stream), the reader drops the pre-change records instead of projecting them, or the
  `unattributable:` / `unreadable` coverage line is missing.

---

**Not a gate for this suite:** no `cargo`/`pnpm` build is required to run these six; a smoke PASS
obtainable only from a native build would be a false gate.

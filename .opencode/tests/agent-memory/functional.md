# agent-memory — Functional

Durable functional suite for the **agent-memory** feature domain, in two row sets that share this one
folder: the **store (M1, issue #3142)** — the two PostgreSQL tables (`memory_records`,
`memory_tombstones`), the `MemoryStore` sibling over the shared `EngineHandle`, the additive plugin
emission of project identity, and the ONE deterministic, model-free session-end projection
(**F-1…F-19**); and the **signpost (M2a, slice A of issue #3143)** — the bounded,
provenance-preserving renderer, the `memory_block` IPC command, the plugin context hook and the
off-by-default toggle (**F-20…F-46**, the M2a block further down this file). This folder is
**EXTENDED per spec** — never recreated and never wiped: a later slice touching the memory surface
adds its own rows here and leaves every existing row byte-identical.

> **Verification policy: live.** **Two different AC sets live in this file, and this block's numbers are
> #3142's (M1's):** AC-1's observable is *a session ends and a provenance-bearing row appears*; AC-5's
> is *the plugin's emitted identity reaches a persisted column and two projects diverge*; AC-9's is
> *two boots against one cluster*. The M2a rows below (F-20…F-46) cite **#3143's** AC-1…AC-5 through
> that plan's R-1…R-5 — never #3142's numbering, and never the reverse. None of these observables
> exists without a running artifact, so the testing gate needs live evidence (`telemetry_spans` /
> `memory_records` query results pasted into the posted `## Tests Runs`). **The CLI `fredo emit` path
> writes `*_rows` but NO spans** (G-256) — a row whose provenance half rests on it alone is a FALSE
> PASS. Rows marked `[static]` are properties of committed source and say so in their own text.
>
> **HD-2 (2026-11-26) makes the REAL session path graded.** F-16..F-19 drive a real OTLP session
> end to end and are the graded path for AC-1; F-1..F-4, F-11 and F-12 remain as the second
> path/control that isolates the store contract from the classifier change. See `## GATING`.
>
> **Tree-currency.** Every `file:line` below was read on a `spec/3244` checkout, not `main`, so
> each carries *verify against main at implementation time*. No row binds to a #3244 module
> (`shared/app-intelligibility/`, the beacon, the description contract) — #3142 stands on `main`.
>
> **Evidence record (G-415).** Each case's record is the POSTED `## Tests Runs` comment, a live
> query result quoted in it, or a committed path. Never a `.opencode/tmp/<issue>/` draft: the
> transitions post and then consume those.

## GATING — status as of the HD-2 amendment pass (2026-11-26)

Historically two plan-level questions gated rows here; **both were answered before HD-2**, and the rows
were re-stated as available. **HD-2 then reversed one of those answers' CONSEQUENCE**, so this block is kept
(not deleted) with the superseded conclusion **quoted beside** the current one — a tester who read the
old text would be told the opposite of what the spec now requires, and that is the exact
contradicting-instruction failure this file exists to prevent.

| Former gate | Status now | Effect on the rows |
|---|---|---|
| **QA-1** — the trigger had no producer on the OTLP path | **ANSWERED as a premise (QA was right), and its DISPOSITION IS NOW SUPERSEDED BY HD-2.** ~~The old conclusion, quoted: *"…so **no span-derived session row is ever terminal**. … A real OTLP session producing **no** memory on this tree is a **declared limitation**, and the classifier change is a **PO scope question** the Architect routed — not taken."* And the old direction to the tester: *"Drive the trigger on the IPC lever and disclose it: the row proves the store + projection contract; it does **not** prove a real external session populates memory. Say so in the verdict — never imply the real-session story is verified."*~~ **THAT IS NO LONGER TRUE.** The human chose to **fix the gap inside #3142** (`## Human decisions (2026-11-26)` → **HD-2** on the issue body; `## Scope Override` §HD-2), on the reasoning that IPC-only "would deliver a store that fills from a lever real sessions never take". **ST-7** now derives an `OP_SESSION` row's state from span timing, so **a real OTLP session reaches a terminal row and produces a memory.** | **F-16..F-19 are the GRADED path for AC-1; F-1..F-4, F-11, F-12 are the SECOND PATH / control.** F-16 (a real session reaches a terminal state) and F-17 (that session produces an `episode` with resolving provenance) are what make the product story true; **a verdict that grades AC-1 on F-1's IPC drive alone is a FALSE PASS.** F-18 is the mandatory failability control (**a still-RUNNING session produces NO memory**). F-19 grades the provenance refusal. **Never say a real session produces no memory** — it does now, and F-16/F-17 prove it. |
| **QA-2** — `source_span_ids` had no persisted carrier | **ANSWERED with an owned rule and pin — re-cut once since (D-C), re-read by me this pass.** ST-4 owns `source_span_ids_for(canonical: &CanonicalReader, session_id: &str) -> Result<Vec<String>>` — **the group argument is GONE** (the group carries no tool timings: `RollupToolRow` has no `started_at_ns`, `session_rollup.rs:144-150`), so the function issues its **own** `begin_read_only` canonical read. **Three legs:** joined resolution / a **session-level span fallback** when the join yields nothing (`started_at_ns` is NULL on the IPC shape, `crates/telemetry-domain/src/classifier/session.rs:121` — re-read) / a **failable refusal** when both are empty — a `'{}'` array is **refused and logged**, never inserted. `SOURCE_SPAN_IDS_CAP` (64) bounds it. | **F-1's provenance half is graded on RESOLUTION (every id exists), never one-to-one row correspondence** — a same-ns pair emitting both ids is a **correct pass**. **Two corrections the old text got wrong:** (i) an IPC-only session now legitimately produces **no** memory row (it has no provenance to cite) — that is F-19, not a failure; (ii) the injected fixture's span is `fredo.tool.read`, a **TOOL** op, so the array is filled by the **session-level span query**, **not** by "the session's own span". Do not describe it as a session-span fallback. |

**Carrier-gated blocks — re-checked after HD-2, all still carrier-gated (not plan-gated):** F-5 needs **ST-6**
to emit project identity and **ST-3** to resolve it (ST-0 confirms the carrier field); F-8 needs **ST-4's** two
fixtures; F-9 needs **ST-1's** re-cut count test; F-3/F-4/F-11 need **ST-5's** integration suite; F-1/F-2/F-17
need **ST-4's** projection; **F-16..F-19 additionally need ST-7's classifier change and ST-5's typed refusal** —
before ST-7 lands, F-16 MUST read `state='init'` and F-18 phase 2 MUST read 0 rows, which is why both rows name
their reverts. A row whose carrier has not landed is reported as a **deliverable gap naming the ST**, never
worked by improvisation and never a PASS by substitution.

## Required levers (all in-repo — G-172)

- **Environment:** `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3142 -EnvId spec3142 -EnvSlot 2 -RequireIsolation`; manifest `.opencode/tmp/envs/spec3142/manifest.json`; ports from `ports.otlpGrpc` / `ports.otlpHttp` / `ports.pg` — **never guessed** (G-307). Teardown `-Action Down`; never a bare `postgres`/`pg_ctl` (G-263).
- **Read lever:** `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec3142/manifest.json -Format md -Query "<SELECT …>"`. It is read-only **by design** — it rejects any keyword outside `SELECT`/`WITH` (`telemetry-query.ps1:91-102`) — which is why the delete legs ride the suite, never SQL.
- **OTLP span producer (gRPC; provenance for F-1..F-4):** `bun .opencode/scripts/inject-otlp-fixture.ts --port <ports.otlpGrpc> --count 1 --prefix e2e-3142-<guid8>` → session id is **`<prefix>-1`** (`sessionId: \`${prefix}-${i}\``). `status_code='UNSET'` is EXPECTED; gate on `end_time_ns IS NOT NULL`. **This fixture's span is `fredo.tool.read`/`execute_tool` — a TOOL op — so it is provenance only and proves nothing about F-16.**
- **LIVE-session envelope producer (HTTP JSON; F-16 Leg B, F-18 both phases):** `bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture <path> --port <ports.otlpHttp>`. **`--copilot` is mandatory with `--fixture`** (the script refuses the pair otherwise, `inject-otlp-fixture.ts:229-232`), and `--copilot` posts OTLP/HTTP JSON to `/v1/traces` on the **HTTP** port. The classifier consumes the POSTed JSON **verbatim** on that arm (`otlp/http.rs:163-178`), so the `endTimeUnixNano` you write is exactly what the presence-or-zero test reads. **Envelope shape** (one session span; `run_agent` is the OpenCode session arm, `attrs.rs:177`): `{"resourceSpans":[{"resource":{"attributes":[{"key":"service.name","value":{"stringValue":"fredo-opencode-plugin"}}]},"scopeSpans":[{"spans":[{"name":"fredo.session","traceId":"<32 hex>","spanId":"<16 hex>","startTimeUnixNano":"<ns>","endTimeUnixNano":"<ns>","attributes":[{"key":"gen_ai.operation.name","value":{"stringValue":"run_agent"}},{"key":"session.id","value":{"stringValue":"<S>"}},{"key":"gen_ai.conversation.id","value":{"stringValue":"<S>"}},{"key":"project.id","value":{"stringValue":"<proj>"}}]}]}]}]}`. Write it under `.opencode/tmp/3142/e2e/` (issue scratch, never committed; not a fixture, no sub-task owed).
- **Genuine-plugin-session producer (F-16 Leg A):** `Copy-Item .opencode/tests/opencode-plugin/scripts/run-external-session.ps1 .opencode/tmp/3142/` then run with `-Prompt "<marker> …" -OtlpEndpoint "http://127.0.0.1:<ports.otlpGrpc>" -OutDir .opencode/tmp/3142/e2e -WorkDir .opencode/tmp/3142/e2e/live1 -InitRepo`. **`-OtlpEndpoint` MUST be `ports.otlpGrpc`, not `ports.otlpHttp`:** the plugin wires gRPC exporters only (`otel.ts:30-32`) and the script never sets `OPENCODE_OTLP_PROTOCOL` (`:268`), so `DEFAULT_PROTOCOL="grpc"` applies (`telemetry-constants.ts:148`); aimed at the HTTP port a gRPC exporter finds no `TraceService/Export` route (`otlp/http.rs:277-281`) and fails **silently**. Install the plugin via the app's native path and prove currency by SHA256 equality of `~\.config\opencode\plugins\fredo.js` vs `apps\opencode-plugin\dist\index.js` (G-047).
- **Trigger lever (the pre-HD-2 terminal writer; second path + F-19's refusal lever):** `fredo emit --event-type agent_session --state response|error --session-id <S> --correlation-id <fresh> --payload <json>` through `.opencode/scripts/run-exitcode.ps1`. **`--event-type` is required** (`cli/commands/emit.rs:10-11` — no default), and `--state` defaults to `init`; always pass both. `InternalAdapter::enrich` stamps only `id`/`timestamp`/`session_id`/`transport` (`comm/adapters/internal.rs:34-49`) and invents no `project.id`.
- **Integration suite:** `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e` — **ST-5's deliverable**. Gated offline by default. **First-green precondition (G-406):** show it green on the current tip before citing it; if it has never run green, report a harness blocker, not a product signal.
- **Fixtures:** `.opencode/tests/agent-memory/fixtures/` — **ST-4 authors** both (a credential-shaped positive and a benign negative control). They do not exist yet: this suite seeds the four markdown files only, and a missing fixture is reported as an ST-4 deliverable gap, never worked around by hand-writing a secret-shaped file.
- **Build gates:** `cargo check` (from `apps/tauri/src-tauri/`) 0 warnings; `cargo clippy --locked -- -D warnings` clean; `cargo test --locked` green.

## Cases

- [ ] **F-1 (Q-1, R-1 / AC-1) — `[live]` a terminal session leaves one provenance-bearing episode.**
  Inject OTLP spans for session `S` with prefix `e2e-3142-<guid8>`; **prove the join first**:
  `SELECT count(*) FROM telemetry_spans WHERE session_id='e2e-3142-<guid8>-1'` must be non-zero
  (a mistyped id reads as a provenance bug rather than the typo it is). Then drive the terminal row
  for that SAME id:
  `fredo emit --event-type agent_session --state response --session-id e2e-3142-<guid8>-1 --correlation-id <fresh> --payload '{"project.id":"e2e-3142-proj-a","agentName":"qa-3142"}'`.
  Read `SELECT project_id,kind,text,source_excerpt,source_span_ids FROM memory_records WHERE project_id='e2e-3142-proj-a'`
  and resolve every id: `SELECT count(*) FROM telemetry_spans WHERE span_id = ANY(<source_span_ids>)`.
  **EXPECTED:** ≥1 row for `S` with `kind='episode'`, `project_id='e2e-3142-proj-a'`, non-empty
  `text`, non-empty `source_excerpt`, non-empty `source_span_ids`; the resolve count equals
  `array_length(source_span_ids,1)` — **every** member resolves, 0 dangling. The receipt quotes the
  span-id **join it used**.
  **EDGE:** a session with no chat rows (only the session span) still yields ≥1 row — a zero-row
  terminal session is the defect the success metric names. A trigger arriving BEFORE its spans
  produces a row with provenance from what exists, never a NULL array. A second terminal row for
  the same `S` must not mint a second episode.
  **Carrier note — RE-CUT BY HD-2 (2026-11-26).** This row still works exactly as written, but its
  **status changed**: it is the **SECOND PATH / control**, no longer the primary demonstration of AC-1.
  The text it used to carry — *"disclose that a real external OTLP session produces no memory on this
  tree (a declared limitation, PO-routed) — do not imply the real-session story is verified"* — **is
  false now and must not be repeated in a verdict.** HD-2 fixed the gap in-spec (ST-7), so a real
  session **does** produce a memory; **F-16/F-17 are the graded path**, and grading AC-1 on this row
  alone is a FALSE PASS. **Why keep driving it:** it is the only leg that isolates the store, the
  projection and the provenance gate from the classifier change, so when an F-16/F-17 leg fails this
  row tells the tester whether the cause is the projection or the classifier.
  **Derivation:** owned by ST-4 as `source_span_ids_for(canonical, session_id) -> Result<Vec<String>>`
  (its **own** `begin_read_only` read: the JOIN on `session_id` + `start_time_ns`, consuming
  `rtdb/backfill.rs:351-377`'s predicate, **then** a session-level span fallback, **then** a refusal —
  the group argument does NOT exist because `RollupToolRow` carries no timing). `SOURCE_SPAN_IDS_CAP`
  (64) bounds it. Grade **resolution** (every id exists), never one-to-one row correspondence — a
  same-ns pair emitting both ids is a **correct pass**. **The injected fixture's span is a TOOL op**, so
  the array here is filled by the **session-level span query**, never by "the session's own span".

- [ ] **F-2 (Q-2, R-2 / AC-2) — `[live]` re-running the projection is a no-op.**
  Snapshot `SELECT record_id,created_at,source_excerpt FROM memory_records WHERE project_id='e2e-3142-proj-a'`;
  re-drive the trigger for the same `S` with a **fresh** `--correlation-id`; re-read the same three
  columns and the count. Cross-check the suite leg
  `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e -- idempotent`.
  **EXPECTED:** the **pre-drive count is quoted and is ≥ 1** (`count_before`; a `count_before = 0` run makes
  the delta-0 reading vacuous and is NOT a pass), then row count unchanged (delta 0); `created_at`
  **byte-identical** to the snapshot;
  `source_excerpt` byte-identical; `record_id` identical; suite leg green **with its `running N tests` /
  `N passed` lines quoted and N ≥ 1** (a libtest filter is a substring match and a filter matching zero
  tests exits 0 — a green exit over 0 tests is not a pass).
  **EDGE:** a fresh correlation id must not change `scope_session_id`/`record_id` (the key is over
  the session, not the correlation). Re-drive after a restart over the same PG data dir → still 0.
  Re-inject the OTLP spans (duplicate `span_id` ignored by PK) → still 0.

- [ ] **F-3 (Q-3, R-3 / AC-3) — `[live — in-process gated harness, method disclosed]` a deleted row stays deleted and is tombstoned.**
  Drive produce→delete→re-run→read **inside** ST-5's
  `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e -- tombstone`, calling
  `MemoryStore::delete(project_id, record_id)` directly. Quote the test's before/after counts.
  **Method disclosure:** this slice adds no IPC surface and `telemetry-query` refuses DML by
  design, so the store's delete is reachable **only** through the suite. The suite opens the same
  `MemoryStore` over the same `Arc<EngineHandle>`/`PgPool` the app uses, so the graded code path is
  the shipped one; what it cannot show is an app-process invocation — disclosed, not implied.
  **EXPECTED:** **`rows_before = 1` quoted** (the produced-then-zero form), `deleted_at` set **and** a
  `memory_tombstones` row for that
  `(project_id, content_key)` **written in the same transaction** (no window where one exists
  without the other); re-run inserts exactly 0 new rows; the row is absent from `read_records` and
  `read_record`; the tombstone is still present after the re-run. The suite receipt quotes `running N
  tests` / `N passed` with **N ≥ 1** — a `-- tombstone` filter that matches zero tests exits 0.
  **EDGE:** delete the only row of the project → re-run still 0, no resurrection. Delete twice →
  second returns `false`, not an error, and does not duplicate the tombstone.

- [ ] **F-4 (Q-4, R-4 / AC-4) — `[live]` `'unscoped'` is written but unreadable.**
  Inject spans for a fresh prefix, then `fredo emit --event-type agent_session --state response --session-id <S> --correlation-id <fresh> --payload '{"agentName":"qa-3142"}'`
  (no `project.id`, no `project.directory`). Read
  `SELECT project_id,record_id FROM memory_records WHERE project_id='unscoped'`; then call every
  read helper — `read_records('unscoped')`, `read_records(<Q-1's real project>)`,
  `read_record('unscoped', <that record_id>)` — via the suite leg `-- unscoped`.
  **EXPECTED:** the row EXISTS with `project_id='unscoped'` (scope stored, never dropped) **and**
  every helper returns **zero** rows for it — including the query for the literal `'unscoped'`;
  each helper's 0 count is quoted, **and** the suite receipt quotes `running N tests` / `N passed` with
  **N ≥ 1** (a `-- unscoped` filter matching zero tests exits 0). Both channels are graded: a writer that
  silently DROPS the row also reads 0 through every helper, so the store read must be quoted non-empty.
  **EDGE:** `project.id` present wins over `project.directory`; a **blank/whitespace** `project.id`
  falls through to `project.directory`, then to `'unscoped'` — never an empty-string `project_id`
  (`NOT NULL` alone would accept it). An `'unscoped'` row must not leak into a real project's read.

- [ ] **F-5 (Q-5, R-5 / AC-5) — `[live]` the plugin emits project identity and two projects stay distinct.**
  Copy the lever into this issue's scratch, then drive a real external session in project A:
  `Copy-Item .opencode/tests/opencode-plugin/scripts/run-external-session.ps1 .opencode/tmp/3142/` and run
  `… -Prompt "AC5-MARK-<rnd> reply with the marker" -OtlpEndpoint "http://127.0.0.1:<ports.otlpHttp>" -OutDir .opencode/tmp/3142/e2e -WorkDir .opencode/tmp/3142/e2e/proj-a -InitRepo`;
  repeat for project B with a distinct marker and `-WorkDir …/proj-b`.
  **Both `-Prompt` and `-OtlpEndpoint` are mandatory on that script** (`Mandatory = $true`), so a
  call omitting the endpoint exits on a binding error, not a product signal; `-OutDir` is
  overridden so the receipt does not land in #3197's scratch.
  Read `SELECT session_id, span_name, attributes_json::jsonb ->> 'project.id' AS pid, attributes_json::jsonb ->> 'project.directory' AS pdir FROM telemetry_spans WHERE span_name LIKE 'fredo.session%' ORDER BY start_time_ns DESC`
  (the session span is `fredo.session`, `${ctx.tracePrefix}session`, `tracePrefix = "fredo."`).
  **Resolution leg (G-413 — feed the REAL wire value to the consumer):** read each session's
  persisted `agent_session_rows.raw_json` and re-run ST-3's parse test against **that captured
  payload**; `resolve_project_id(<captured raw_json>)` must return the emitted `project.id`.
  **EXPECTED:** each project-A session carries a non-empty `project.id`; project-B's differs; each
  session's `project.directory` names its own `-WorkDir`; `agent_session_rows.raw_json` **contains**
  that `project.id` (the carrier reaches a persisted canonical column); the parse test returns the
  identical value.
  **EDGE:** every session of one project resolves to the **same** id. A blank `project.id` falls
  through to `project.directory`; both blank → `'unscoped'` (F-4).
  **Pre-authorized disclosure (G-410):** if the sandbox cannot host two concurrent clients, run the
  levers sequentially and record `sequential, not concurrent` — distinctness, not concurrency, is
  the discriminating property.
  **Carrier note:** available once **ST-6** emits the attribute and **ST-3** resolves it (ST-0
  confirmed the carrier field). Drive only against the **measured** key — never a guessed attribute
  (G-316). If ST-6's emission has not landed, report a deliverable gap naming ST-6, not a FAIL.

- [ ] **F-6 (Q-6, R-6 / AC-6) — `[static]` deterministic and model-free; `[live]` same-machine byte-identity.**
  (a) **Unit:** call `record_id_for` / `content_key_for` / `episode_text` / `source_excerpt_of`
  twice on the same inputs in `storage/memory_projection.rs`'s `#[cfg(test)]` module; assert byte
  equality across two calls **and** across two separate `cargo test` runs.
  (b) **Purity, symbolically (the discriminating leg):** read the `use` statements and every call
  site of `memory_projection.rs`; assert **no** HTTP/engine/process surface — no
  `reqwest`/`ureq`/`hyper`/`std::net`/`tokio::net`, no `std::process`/`Command`, no
  `llama`/`llm_server` symbol — and that the only non-pure input is `rfc3339_now()` at write time,
  which is not an argument to `record_id`/`text`.
  **Failable control (G-476):** add `use reqwest::Client;` to the module and the leg must redden;
  on the pre-change tree the module does not exist at all.
  **Corroboration only, with its limit stated (G-419):**
  `.opencode/scripts/guard-universe.ps1 -Root apps/tauri/src-tauri/src/infrastructure/storage -Tokens <file>`
  is a raw `$text.Contains($tok)` scan with **no** comment/string stripping, so it cannot tell a
  banned call from the AC's own sentence *"no model call, no network I/O, no `llama-server`
  invocation"* written in a doc comment. The token file therefore must **not** carry the bare word
  `llama`; it carries `reqwest::`, `ureq::`, `hyper::`, `std::process::Command`, `TcpStream`.
  Report its **scanned/excluded** counts (G-441).
  **EXPECTED:** byte-identical `text`, `content_key`, `record_id`; zero network/model/process
  imports, named.
  **EDGE:** keys in a different insertion order → same `content_key` (sorted-key `BTreeMap`, never
  map order). Non-ASCII / emoji / NUL escapes deterministically. Two different sessions must not
  collide on `record_id`. `PROJECTION_VERSION` participates — quote it verbatim (`m1.episode.v1`).
  **Pre-authorized disclosure (G-410):** the round cannot run two machines → record
  `logic-verified, no cross-machine run`; the cross-machine claim rests on same-machine byte
  equality plus the purity read. Claiming it proven is a false PASS.

- [ ] **F-7 (Q-7, R-7 / AC-7) — `[live]` trust is assigned at write; tool output never becomes text.**
  Drive a chat row carrying a user prompt
  (`fredo emit --event-type chat --state response --session-id <S> --correlation-id <fresh> --payload '{"userMessage":"AC7-USER-<rnd>","agentReply":"ok"}'`;
  `chat_patch_from_event` reads the flat `userMessage`, `crates/telemetry-domain/src/classifier/turn.rs:235` (the read at `:251`) — this is **a** writer, not
  the only one: the OTLP chat path also projects it at `classifier/agent.rs:391`) **and** a tool result
  carrying a distinctive marker
  (`fredo emit --event-type tool_use --state response --session-id <S> --tool-name read --correlation-id <fresh2> --payload '{"output":"AC7-TOOLOUT-<rnd>"}'`,
  landing in `tool_use_rows.tool_output_json`). Then drive the terminal trigger and read
  `SELECT trust,text,source_excerpt FROM memory_records WHERE scope_session_id=<S>`.
  **EXPECTED:** `trust` is a declared tier (`authoritative` for the user-stated-metadata episode),
  **never** NULL/`unknown`; the marker `AC7-TOOLOUT-<rnd>` appears in **neither** `text` nor
  `source_excerpt`; `text` equals the `episode_text(facts)` template. Static corroboration: the
  writer reads rollup facts + chat `user_message`/`agent_reply` only — grep shows **no**
  `tool_output_json` read.
  **Failable control:** revert the input restriction (one line letting `tool_output_json` reach
  `text`) and the row must redden on the marker.
  **EDGE:** tool result and **no** user message → `source_excerpt` falls to the earliest non-blank
  `agent_reply` at `observation`; neither → the `raw_json` prefix at `observation`; `trust` is
  non-NULL in every branch.

- [ ] **F-8 (Q-8, R-8 / AC-8) — `[live]` secrets are refused before INSERT, and the refusal is logged.**
  Drive two fixtures through F-7's lever (a chat row whose `userMessage` is the fixture text, then
  the terminal trigger): (a) **positive** — a credential-shaped value; (b) **benign negative
  control** — an ordinary sentence containing the word "password" with no value. Both files are
  **ST-4's** artifacts under `.opencode/tests/agent-memory/fixtures/`.
  Read `SELECT timestamp, level, target, message, attributes_json FROM telemetry_logs WHERE level IN ('WARN','ERROR') AND timestamp::timestamptz > now() - interval '10 minutes' ORDER BY timestamp DESC`.
  **EXPECTED:** (a) **no** `memory_records` row for that session (or, if the template text is clean
  while the excerpt is not, the matched value appears in neither field), and a refusal line whose
  `target` is the memory/projection module carrying a `SecretRefusal.rule` value **and not** the
  fixture's secret substring — quote the line and assert the secret string is absent from it;
  (b) the negative control **passes** the gate and a row IS written — a gate that refuses
  everything proves nothing.
  **EDGE:** the gate runs **before** INSERT (no write-then-redact). A secret appearing only in
  `source_excerpt` is still refused. An unlogged refusal fails the row even with a clean store.
  `SecretRefusal` names the **rule only** — a row demanding the matched value in the log is itself
  a defect (it would copy the secret into a second store); absent-value is the PASS condition.
  The log line is subject to the 7-day log retention — read it in the same round, never later.
  **Carrier:** ST-4 (fixtures).

- [ ] **F-9 (Q-9, R-9 / AC-9) — `[static]` + `[live]` both tables and indexes arrive through the one registry, idempotently.**
  **Static:** read `PG_MEMORY_DDL` and assert it contains `CREATE TABLE IF NOT EXISTS memory_records`,
  `CREATE TABLE IF NOT EXISTS memory_tombstones`, the three indexes
  (`idx_memory_records_project`/`_scope`/`_content`) and `CHECK (kind IN (...))`; read
  `register_slice3_pg_schema_inits` and assert a **third** `register_pg_schema_init` call; run the
  re-cut `engine.rs` count test.
  **Live:** bring the env up, read
  `SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'memory_%'` plus the
  index list, then `dev-env.ps1 -Action Restart` and re-read.
  **EXPECTED:** the third initializer is registered and the count test asserts **3** (it currently
  asserts 2 — the re-cut is ST-1's; leaving it at 2 reddens the suite); both tables and all three
  indexes exist after the FIRST boot, and the second boot adds nothing and errors on nothing.
  `tsv` is declared `STORED` (or the documented nullable fallback is recorded — quote which).
  **EDGE:** a pre-existing `memory_records` from a previous boot survives the second
  `ensure_schema` (no DROP, no duplicate-index error). `\d memory_records` shows `tsv` as a
  generated STORED column, not VIRTUAL.
  **No second DDL source, scoped so the evidence cannot count itself (G-431):** the `CREATE TABLE`
  scan runs over **product source only** (`apps/**`) and must find the `memory_records` statement
  exactly **once**, inside `PG_MEMORY_DDL`. The universe **excludes**
  `.opencode/tests/agent-memory/**` and `docs/**` **by name** — this suite records the DDL as an
  expectation and `docs/ARCHITECTURE.md` names the tables by ST-1's doc contract, so a repo-wide
  "exactly once" would be a self-hit and unsatisfiable as written. Quote the scanned file count
  beside the hit count (G-441).
  **Carrier:** ST-1 (DDL + count-test re-cut).

- [ ] **F-10 (Q-10, R-10 / AC-10) — `[static]` + `[live]` the store is a sibling over the shared handle.**
  **Static:** `MemoryStore` holds `engine: Arc<EngineHandle>`; `read_records`/`read_record` begin
  via `begin_read_only`; `insert_records`/`delete` execute on the pool with **no**
  `PgPool::connect`/`PgPoolOptions`/`PgConnectOptions` in the module (the only shipped constructors
  are `engine.rs:345`, `db_client/connect.rs:353`, `llm_server/…/persist.rs:152` — a new one in
  `memory_store.rs` is the FAIL).
  **Live:** read
  `SELECT count(*) FROM pg_stat_activity WHERE datname='fredo' AND backend_type='client backend' AND pid <> pg_backend_pid()`.
  **EXPECTED:** reads visibly wrap `START TRANSACTION READ ONLY` (a write through that transaction
  is rejected — probe it in the unit test, expecting an error); writes go through the shared pool;
  the backend count is **≤ `PG_POOL_MAX_CONNECTIONS` (8)** once the probe's own backend is excluded
  (`pid <> pg_backend_pid()` — without that, `psql` counts itself and a full pool reads 9, a
  guaranteed false FAIL); no new pool and no new process.
  **The instrument's limit, stated (G-469/G-441):** `application_name` is set **nowhere** in the
  crate, so `count(DISTINCT application_name)` is **not** a one-pool discriminator — it reads 1–2
  whether there is one pool or three. The one-pool proof is the **source** (a single
  `PgPoolOptions::new()` on the background task, `engine.rs:345`) plus the bounded count above;
  quote both. Take the count with the app idle of test bursts and state the instant.
  **EDGE:** a read helper must not open a private connection when the pool is saturated (acquire is
  bounded by `PG_POOL_ACQUIRE_TIMEOUT`, 5 s — a hang is a FAIL). `'unscoped'` refusal (F-4) must
  not be a second read path. A rejected write inside the read-only tx must not poison the pool.

- [ ] **F-11 (Q-11, R-3 + R-2 / the backlog's complex scenario) — `[live — in-process gated harness]` a deleted memory cannot be re-derived.**
  Composed leg, all four `Then` clauses in ONE run: (1) produce the episode for `S` (F-1);
  (2) delete it (F-3's store delete → `deleted_at` + tombstone, one transaction); (3) re-run the
  session-end projection over the SAME session (F-2's re-drive); (4) read all three surfaces.
  **EXPECTED:** zero rows inserted; the episode absent from **every** read helper (`read_records`,
  `read_record`); the `memory_tombstones` row still exists for that `(project_id, content_key)` —
  quote the row's own counts (`rows_before=1, rows_after=1, inserted=0`).
  **EDGE:** a THIRD re-run → still 0. Restart between delete and re-run → still 0 (the tombstone is
  a table row, not process memory). Deleting project A's row must not tombstone a same-`content_key`
  row in project B (the key is `(project_id, content_key)`).

- [ ] **F-12 (Q-12, success metric — coverage; G-123 continuous state) — `[live]` every terminal session with an attributable project leaves ≥1 episode.**
  Drive the round's sample over **every reachable** trigger state with F-1's full lever form:
  `--state response` and `--state error` (`emit.rs:54-62`), each with a distinct `project.id`. Read
  `SELECT project_id, count(*) FROM memory_records WHERE kind='episode' GROUP BY project_id`.
  **Continuous-state checklist (G-123):** for the WHOLE drive window, every session that becomes
  terminal WITH an attributable project has ≥1 row — graded on the *predicate over the sample*, not
  on one sampled instant; enumerate the sample set in the receipt.
  **EXPECTED:** coverage of the named set, never a literal count — each driven session's
  `project_id` has ≥1 `episode` row; zero driven terminal sessions with an attributable project
  have 0 rows. **The sample must be enumerated by session id and state in the receipt, with at least one
  `response` and at least one `error` session** — an EMPTY sample satisfies the predicate vacuously and is
  NOT a pass.
  **`Timeout` is declared unreachable, not silently skipped:** `SESSION_ENDED_STATES` lists three
  states but `CliEventState` has no `Timeout` variant (`emit.rs:57-62`) and the span path derives only
  `Init`/`Response` (ST-7's timing rule reads timing, never status — HD-2.2), so no shipped lever
  produces a `Timeout` agent row. Record it as covered-but-unreachable with the reason; do **not**
  grade it either way.
  **EDGE:** an `Error`-state session produces a row (included precisely because a zero-row terminal
  session is a defect). Reaching terminal twice must not produce two rows. A session with a project
  but no chat rows still produces one. A blank/whitespace `project.id` is an `'unscoped'` case
  (F-4), **not** a coverage miss — the two rows must not contradict each other.

- [ ] **F-13 (Q-13, NFR — off the hot path / never fails a session) — `[static]` + `[live corroboration]` the projection never blocks or fails the ingest path.**
  **Structural:** `request_projection` is invoked inside a `tauri::async_runtime::spawn` (never
  `tokio::spawn`) from the observer, and `dispatch_row_upsert`
  (`application_data/projection.rs:150-158`, *verify against main at implementation time*) awaits
  only the installed observer — which is exactly why the observer must spawn. The spawned body logs
  an `Err` and continues, mirroring the per-declaration isolation shape at `projection.rs:702-720`.
  **Live corroboration:** a burst ingest with the memory member active completes with the terminal
  `agent_session_rows` row persisted **before** the `memory_records` row for that session.
  **EXPECTED:** `on_row_upsert` returns before the projection finishes; the spawned task uses
  `tauri::async_runtime::spawn`; an `Err` leaves the terminal row durable and readable; the memory
  row's stamp is at or after the terminal row's.
  **Failability (G-476):** revert by awaiting `project_session` inline in `on_row_upsert` — the
  structural leg must then redden; a row that stays green under that revert is not measuring the
  property.
  **Never a FAIL on "no measurable latency delta"** — that literal is unreachable without a control
  arm (G-271).
  **Pre-authorized disclosure (G-410):** Q5 registers **no** `memory.*` kill switch, so there is no
  control arm — record `no control arm (no memory.* kill switch by Q5); ordering + structure is the
  proof` and claim no latency number.
  **EDGE:** the failure-induction half is a **static/unit pin, marked non-AC** — no in-session error
  seam exists (QA-3). If it must be graded live, **ST-5 must ship the seam**; do not induce by hand.
  The ordering stamp is corroboration, not a wall-clock race: if the projection beats the terminal
  stamp in a fast run, record both stamps and re-run rather than FAIL.

- [ ] **F-14 (Q-14, regression) — `[static]` the ingest pipeline, the observer install and the existing stores are untouched.**
  Run `.opencode/tests/postgres-stores/` and `.opencode/tests/application-data/` regression legs;
  `cargo test --locked --test feature_data_while_closed` (exactly ONE
  `install_row_upsert_observer(` call, depth 0, composite feeds both members); confirm
  `telemetry_purge` still deletes only `telemetry_spans`/`telemetry_metrics`/`telemetry_logs`.
  **EXPECTED:** all green; the observer guard passes with the memory member added to the composite
  (still ONE install, still ungated); `telemetry_purge` touches no `memory_*` table (a documented
  limitation, not a regression — quote the observed behaviour); no `gen_ai.*` key outside the
  registry; `cargo check` 0 warnings, clippy clean.
  **EDGE:** the guard must still fail if a SECOND `install_row_upsert_observer(` is added — the
  memory member goes into the composite, never a second install. `crates/telemetry-domain/src/attrs.rs`
  is **confined, not untouched**: R-9's re-cut permits exactly ONE new function there (ST-7's row-state
  helper) plus its pins, so that diff is expected work — any OTHER diff in the file (an existing
  extract rule changed) is the scope defect.
  See `regression.md` for the invariant-by-invariant construction sites.

- [ ] **F-15 (Q-15, Done statement doc contract) — `[static]` the docs this spec invalidates move with it.**
  Read the merged diff for `docs/ARCHITECTURE.md` (storage section: the two memory tables + the
  third schema initializer + `MemoryStore` in the module map) and `docs/SECURITY.md` (the retention
  sentence now naming the indefinitely-retained memory family).
  **EXPECTED:** both files changed in the SAME landing; `ARCHITECTURE.md` names `memory_records`,
  `memory_tombstones`, `MemoryStore` and the third slice-3 initializer; `SECURITY.md` no longer
  leaves telemetry as the only retained family; a grep of `docs/` for the two table names returns
  the ARCHITECTURE hit.
  **Failable control:** on the pre-change tree the grep returns 0 hits.
  **EDGE:** the purge-dialog copy claim is **not** edited in-slice (deferred to #3143) — a copy edit
  here is a scope defect, not a pass. `memory.retention_days = 0` is documented as a **stance**,
  never as a registered setting (no phantom knob).

- [ ] **F-16 (Q-16, R-1 / AC-1 reachability — HD-2's own observable) — `[live]` a REAL OTLP session reaches a TERMINAL `agent_session_rows.state`.**
  **Two legs, in fidelity order; the verdict states which ran and quotes its receipt.**
  **Leg A (primary — a genuine plugin session).** Install the spec-tip plugin via the app's native path
  (SetupWizard / `install_plugin`; never copy files) and prove it is CURRENT by SHA256 equality of
  `~\.config\opencode\plugins\fredo.js` vs `apps\opencode-plugin\dist\index.js` (G-047 — a stale install
  makes this row a false FAIL). Then:
  `Copy-Item .opencode/tests/opencode-plugin/scripts/run-external-session.ps1 .opencode/tmp/3142/` and run
  `… -Prompt "LIVE1-MARK-<rnd> reply with the marker" -OtlpEndpoint "http://127.0.0.1:<ports.otlpGrpc>" -OutDir .opencode/tmp/3142/e2e -WorkDir .opencode/tmp/3142/e2e/live1 -InitRepo`.
  **The endpoint MUST be `ports.otlpGrpc`** — the plugin wires gRPC exporters only (`otel.ts:30-32`) and the
  script never sets `OPENCODE_OTLP_PROTOCOL` (`:268`), so `DEFAULT_PROTOCOL="grpc"` applies; aimed at the
  HTTP port a gRPC exporter finds no `TraceService/Export` route (`otlp/http.rs:277-281`) and fails
  **silently**. Resolve the session id from the run's log / `attributes_json LIKE '%LIVE1-MARK-<rnd>%'`, then
  read `SELECT session_id, state, ended_at_ns, correlation_id FROM agent_session_rows WHERE session_id='<S>'`.
  **Leg B (deterministic fallback — the REAL OpenCode session-span wire shape, injected).** Post the envelope
  from *Cases' required levers* (the `run_agent` / `fredo.session` shape) with
  `bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture .opencode/tmp/3142/e2e/live-session.json --port <ports.otlpHttp>`,
  then read the same three columns for that session id.
  **EXPECTED:** **`state='response'`** for the session's own row, `ended_at_ns` non-NULL, and **exactly one**
  row at that `session_id`·`correlation_id` key (no second key minted). Leg A's receipt quotes the
  `session_id`, the marker, the row and the two plugin hashes; Leg B's quotes the envelope, the fixture's
  `EXPORT … -> OK` line and the row.
  **FAIL if** `state='init'` (the pre-ST-7 behaviour) or the row is absent.
  **Failability control (G-476):** revert ST-7's row-derivation call site — feed `row_state_of` the pinned
  `event_state` again (`OP_SESSION => Init`) — and this row MUST read `'init'`. A row that stays green under
  that revert is not measuring ST-7.
  **Tooling blocker, not a product defect:** the script exits `3` with `BLOCKED:` when `opencode` is not
  resolvable. Record it, run Leg B, and disclose `Leg B only — injected real-shaped wire envelope, no genuine
  plugin session` in the verdict. Never substitute a Fredo Terminal session (a different launcher) and never
  hand-write a plugin.

- [ ] **F-17 (Q-17, R-1 / AC-1 — the end-to-end claim the spec exists for) — `[live]` that SAME real session produces ≥1 `kind='episode'` memory with resolving provenance.**
  **Drive: reuse F-16's session — no second lever.** If F-16 ran **Leg A** the project scope comes from
  **ST-6**'s emission on the session span; if ST-6 has not landed, `resolve_project_id` yields `'unscoped'`
  and the project half is a **deliverable gap naming ST-6**, not a FAIL — record it and run F-16 Leg B (whose
  envelope carries `project.id`). If F-16 ran **Leg B**, the envelope's `project.id` supplies the scope.
  Read `SELECT record_id, project_id, kind, text, source_excerpt, source_span_ids FROM memory_records WHERE scope_session_id='<S>'`,
  then resolve: `SELECT count(*) FROM telemetry_spans WHERE span_id = ANY(<source_span_ids>)` against
  `array_length(source_span_ids,1)`.
  **EXPECTED:** **≥1 row** with `kind='episode'`, `project_id` equal to the session's own `project.id`,
  non-empty `text`, non-empty `source_excerpt`, non-empty `source_span_ids`, and
  `count(*) = array_length(…)` — **every** member resolves, 0 dangling. Quote the row **and** the join.
  **This is the row that makes AC-1 true for users** — a real OTLP session, not a reconstruction.
  **FAIL if** zero rows appear for a session F-16 proved terminal (the whole product story failing), if any
  id dangles, if any field is empty, or if a row carries `source_span_ids='{}'` (worse than a missing row —
  F-19 grades the refusal).
  **Failability control:** stop the projection from firing (comment out the `request_projection` call in the
  observer) → this row MUST read 0 rows **while F-16 stays green**. That pairing proves the two rows measure
  different links of one chain.
  **Ordering:** read AFTER the observer's `spawn` completes; a zero read taken immediately is re-read once
  after ≤ 30 s (the write-behind cadence) before it may be recorded as a FAIL.
  **EDGE:** a session with no chat rows still yields ≥1 row (the session-level span fallback exists for
  exactly this). Two terminal signals for one session must not mint a second episode.

- [ ] **F-18 (Q-18, G-476 — THE FAILABILITY CONTROL HD-2 exists for) — `[live]` a session that is STILL RUNNING produces NO memory, and produces exactly one once it ends. ONE row, TWO phases, so it cannot pass vacuously.**
  **Phase 1 (still running).** Post the F-16 Leg B envelope unchanged **except `"endTimeUnixNano": "0"`** —
  the wire form an **unended** protobuf span serializes to (`uint64` is always present under `with-serde`,
  `Cargo.toml:79`), which is exactly what a presence test mis-reads. Post it with
  `--copilot --fixture <phase-1.json> --port <ports.otlpHttp>`. Then read
  `SELECT state, correlation_id FROM agent_session_rows WHERE session_id='<S>'`,
  `SELECT count(*) FROM memory_records WHERE scope_session_id='<S>'`, and
  `SELECT end_time_ns FROM telemetry_spans WHERE span_id='<phase-1 span id>'`.
  **Phase 2 (the same session ends).** Post a SECOND envelope for the **same** session id with a
  **NON-ZERO** `endTimeUnixNano` and a **DISTINCT `spanId`** (a span cannot be mutated on the wire; a second
  export with the SAME id is silently ignored by the `span_id` PK, leaving `end_time_ns` NULL — which is why
  the id must differ). Re-read the same two queries.
  **EXPECTED — Phase 1:** the row EXISTS with `state='init'`, `telemetry_spans.end_time_ns` **IS NULL** (raw
  persistence already maps `0 → None`, `raw.rs:161-164` — an independent corroboration of "in flight"), and
  **`memory_records` count = 0**. **Phase 2:** `state='response'` and **`memory_records` count = 1**.
  Both phases quoted in ONE receipt — phase 1's zero is only meaningful because phase 2's one follows.
  **FAIL if phase 1 count ≥ 1** — that IS the presence-vs-zero defect shipping: every in-flight session
  marked complete on first export, silently writing a memory for a session that has not finished.
  **FAIL if phase 2 count ≠ 1** — the zero is vacuous, or the terminal path is broken.
  **Two failable controls, BOTH mandatory in the receipt:** (a) replace the zero-read guard with the presence
  test (`span.get("endTimeUnixNano").is_some()`, `attrs.rs:710-716`) → **phase 1 MUST redden** (count becomes
  1) while phase 2 stays green — this is the control that catches the tempting fix; (b) remove ST-7 entirely
  → **phase 2 MUST redden** (count stays 0) while phase 1 stays green — the control that catches a pre-change
  tree. A row that survives either revert is not measuring HD-2.2.
  **Do NOT grade `Timeout`:** a completed span yields `Response`; `Timeout` has no producer anywhere
  (`EventState`/`CliEventState` have four variants each, `row_state_of` has no `Timeout` arm).
  **EDGE:** an absent `endTimeUnixNano` key (not `"0"`) is the same not-completed case; a **non-numeric**
  value is also not-completed. Probe both as extra phase-1 variants if time allows — they are the same
  guard, and all three must read `init` with zero memories.

- [ ] **F-19 (Q-19, R-1 / AC-1 provenance refusal — typed refusal, D-C rule 2 / D-D) — `[live]` an attributable project with NO resolvable span ids REFUSES the insert and logs; `'{}'` is never written.**
  The shape is the IPC-only one and it is genuinely product-reachable with **no seam**: `fredo emit` writes
  rows and **no spans** (G-256) and its patch sets `started_at_ns: None` (`crates/telemetry-domain/src/classifier/session.rs:121` — re-read), so **both**
  provenance legs (the join, then the session-level fallback) come back empty.
  Drive `fredo emit --event-type agent_session --state response --session-id e2e-3142-nospan-<guid8> --correlation-id <fresh> --payload '{"project.id":"e2e-3142live-proj-nospan"}'`
  through `.opencode/scripts/run-exitcode.ps1`, with **no OTLP export ever made for that session id** — prove
  it: `SELECT count(*) FROM telemetry_spans WHERE session_id='e2e-3142-nospan-<guid8>'` is **0** before AND
  after. Then read four things:
  (i) `SELECT session_id, state FROM agent_session_rows WHERE session_id='e2e-3142-nospan-<guid8>'`;
  (ii) `SELECT count(*) FROM memory_records WHERE scope_session_id='e2e-3142-nospan-<guid8>'`;
  (iii) the **global** empty-array invariant
  `SELECT count(*) FROM memory_records WHERE source_span_ids IS NULL OR array_length(source_span_ids,1) IS NULL OR array_length(source_span_ids,1)=0`;
  (iv) the refusal line
  `SELECT timestamp, level, target, message, attributes_json FROM telemetry_logs WHERE level IN ('WARN','ERROR') AND timestamp::timestamptz > now() - interval '10 minutes' ORDER BY timestamp DESC`.
  **EXPECTED:** (i) the terminal row **EXISTS and stays readable** with `state='response'` — the refusal must
  never propagate to the ingest path; (ii) **0** memory rows for that session; (iii) **0 across the whole
  table** — a `'{}'` array is never inserted anywhere; (iv) a refusal line whose `target` is the
  memory/projection module carrying the **typed rule name** (`SecretRefusal`-style; a rule identifier, never
  the session's content). Quote the line verbatim.
  **FAIL if** any row anywhere carries `source_span_ids='{}'` or a NULL array — (iii) catching even ONE is a
  hard FAIL, because AC-1 forbids an untraceable memory more strongly than a missing one. **FAIL if** the
  memory row appears for the no-span session (provenance invented), **if** the terminal row is lost or
  unreadable, **or if** the refusal is unlogged (a silent refusal is indistinguishable from a bug).
  **Failable controls:** (a) replace the refusal with an insert of `vec![]` → (iii) MUST redden with ≥1 row;
  (b) delete the log line → (iv) MUST redden.
  **Two channels (G-500):** (ii)+(iii) are the store channel, (iv) is the log channel — correct in one and
  silent in the other is a FAIL, which is why both are graded.
  **Overlap with F-13, stated so the rows cannot contradict:** F-13 grades the *never-fails-a-session* NFR on
  this same drive (spawn structure, terminal row durable, no p95 claim); F-19 grades the *provenance refusal*
  (no `'{}'`, typed log). Same lever, different clauses — F-19 must not restate F-13's NFR verdict, and F-13
  must not grade the empty-array invariant.
  **Typed-refusal precondition (D-D.3 — ST-5's deliverable):** the refusal is a **typed value** carrying the
  rule name, not an `anyhow!` string. If the log line can only be matched by prose substring, record that as
  a **G-419-shaped deliverable gap naming ST-5**, never a tester workaround.

## Pass / fail criteria

- **F-1 fails** if any `source_span_ids` member resolves to no `telemetry_spans.span_id`, if
  `text`/`source_excerpt`/`source_span_ids` is empty, or if `kind`/`project_id` is anything but
  `episode`/the driven project. A row with empty provenance is a **worse** FAIL than a missing row
  — it is the untraceable memory AC-1 exists to forbid.
- **F-2 / F-3 / F-11 fail** on any non-zero insert delta, any `created_at`/`source_excerpt` drift,
  or a deleted row still reachable through a read helper. A tombstone written in a **separate**
  statement from the `deleted_at` stamp is a FAIL even if the end state looks right — the window is
  the bug.
- **F-4 fails** if an `'unscoped'` row is readable by ANY helper, including a query for the literal
  `'unscoped'`. Storing it is required; reading it is forbidden — both halves are graded.
- **F-5 fails** if two distinct projects resolve to one `project_id`, if one project's sessions
  resolve to two ids, or if a row's `project_id` disagrees with the telemetry attribute it derives
  from.
- **F-6 fails** on any byte difference between two runs, or any model/network/engine verb on the
  projection path. The cross-machine half is **not** graded in-round; claiming it is a false PASS.
- **F-7 fails** if tool-output body text reaches `text` or `source_excerpt`, or if any row carries a
  NULL/unknown `trust`.
- **F-8 fails** if a matched credential reaches `text` or `source_excerpt`, if a refusal is
  unlogged, or if the benign control is refused.
- **F-9 fails** if the count test still asserts 2, if either table or any index is missing after the
  first boot, or if the second boot errors.
- **F-10 fails** on a private connection, a second pool, or a backend count above the pool cap; a
  hung acquire is a FAIL, not a skip.
- **F-16 fails** if the real session's own `agent_session_rows.state` is `'init'` or the row is absent, or if
  a second row is minted at a new correlation key. Reverting ST-7's `row_state_of` input must redden it.
- **F-17 fails** if a session F-16 proved terminal produces zero `episode` rows — that is the product story
  failing, not a provenance detail. A dangling `source_span_ids` member, or a `'{}'` array, fails it too.
  **F-16 + F-17 together are the graded AC-1 path after HD-2**; a PASS that grades AC-1 on F-1's IPC drive
  alone is a **FALSE PASS**.
- **F-18 fails** if phase 1 (unended, `"0"`) yields **any** memory row, or phase 2 (same session ended) does
  not yield exactly one. **Both** failable controls are mandatory in the receipt: reverting the zero-read
  guard to the presence test must redden phase 1; removing ST-7 must redden phase 2. A receipt carrying one
  phase or one control is an **incomplete drive**, not a PASS — that vacuum is exactly what the row prevents.
- **F-19 fails** if the no-span terminal session produces a memory row, if `source_span_ids='{}'` or NULL
  appears **anywhere** in `memory_records`, if the terminal row is lost/unreadable after the refusal, or if
  the refusal is unlogged. Store channel and log channel are graded separately (G-500).
- **Suite-level:** PASS requires F-1..F-19 green with the **four** pre-authorized disclosures recorded
  verbatim (`logic-verified, no cross-machine run` on F-6; `no control arm (no memory.* kill switch by Q5);
  ordering + structure is the proof` on F-13; `sequential, not concurrent` on F-5 if the two-client leg
  cannot run; `leg B only — injected real-shaped wire envelope, no genuine plugin session` on F-16 **if** the
  genuine-plugin leg was blocked by tooling), **and** live evidence in the Evidence section for F-1, F-2,
  F-5, F-8, **F-16, F-17, F-18 and F-19**. A static-only PASS for any of those is a **FALSE PASS**. A row
  whose carrier ST has not landed is reported as a **deliverable gap naming that ST** — never a PASS by
  substitution, never a FAIL against the product. **An AC-1 verdict resting on F-1's IPC drive without
  F-16/F-17 is a FAIL.**

---

# M2a — the memory signpost (slice A, issue #3143): cases F-20…F-46

The push tier: a bounded, provenance-preserving **renderer** in Rust, one `memory_block` IPC command, a
plugin context hook that appends the block **after `system[0]`** behind an off-by-default toggle. No tool,
no retrieval, no ranking, no DDL, no write path — those are #3448 / #3449.

> **The Implementation Plan's `## QA Expert` section is the SOURCE OF THE ASSERTIONS.** Each case below
> points at its plan row (`QA Plan` row `F-nn`); where the two differ, **the plan row governs** and this
> file is re-cut. The row ids continue this suite's tail (**F-19**, read at `ad2cd2d`), and are
> **PROVISIONAL**: re-read the tail before executing, because a spec landing on `main` in between can
> extend it (G-549).
>
> **Two of the five artifacts are NOT QA-authored.** `apps/tauri/src-tauri/tests/memory_render_e2e.rs`
> (ST-2) and `apps/opencode-plugin/src/memory.test.ts` (ST-4) are written by the **developer** to these
> rows, because `qa-expert`'s allowlist does not carry their paths. A missing or non-conforming assertion
> there is a **deliverable gap naming the ST**, never worked around by hand.
>
> **Drives.** Every seeded project id is under the fixture's own **`qa-3143-`** prefix (the fixture refuses
> anything else, so no product row can be shadowed or deleted). The fixture is
> `.opencode/tests/agent-memory/fixtures/memory-seed.ps1`; the toggle is the sanctioned
> `FREDO_MEMORY_ENABLED` env override applied with
> `dev-env.ps1 -Action Up -Spec 3143 -EnvId spec3143 -EnvSlot <n> -RequireIsolation -EnvVar "FREDO_MEMORY_ENABLED=1"`
> (the **unset** run is AC-2's control). Ports come from `.opencode/tmp/envs/spec3143/manifest.json` —
> never guessed (G-307). Never a bare `postgres`/`pg_ctl`: `-Action StopDb`/`StartDb` drive the env's own
> managed cluster, bounded, and **fail loudly** when the transition is not attested.
>
> **The evidence record (G-415).** Each case's record is the POSTED `## Tests Runs` comment (quoting the
> query result, the wire reply line or the command output), or a committed path. Never a
> `.opencode/tmp/3143/` timeline draft — the transitions post and then consume those.
>
> **The block TEXT is never logged** (C-9). Content is read over the pipe (`-Action Block`); the
> diagnostic record carries only state/counts. A verdict that claims block content from
> `telemetry_logs` is reading something that does not exist.

## The two live channels (quote these queries verbatim)

- **Render record** (`telemetry_logs`, target `fredo::memory::render`, fields in `attributes_json`):
  `SELECT id, timestamp, level, target, attributes_json::jsonb ->> 'state' AS state, attributes_json::jsonb ->> 'tokens' AS tokens, attributes_json::jsonb ->> 'tags' AS tags, attributes_json::jsonb ->> 'bursts' AS bursts, attributes_json::jsonb ->> 'memories' AS memories, attributes_json::jsonb ->> 'project_id' AS project_id, attributes_json::jsonb ->> 'session_id' AS session_id FROM telemetry_logs WHERE target = 'fredo::memory::render' ORDER BY id DESC LIMIT 20;`
- **Session identity** (`telemetry_spans`): `SELECT session_id, span_name, start_time_ns, attributes_json::jsonb ->> 'project.id' AS project_id FROM telemetry_spans WHERE span_name = 'fredo.session' ORDER BY start_time_ns DESC LIMIT 5;`
- **Prompt cost** (`telemetry_spans`): `SELECT session_id, span_name, start_time_ns, attributes_json::jsonb ->> 'gen_ai.usage.input_tokens' AS input_tokens, attributes_json::jsonb ->> 'gen_ai.usage.cache_read.input_tokens' AS cache_read_input_tokens FROM telemetry_spans WHERE span_name = 'fredo.llm' AND session_id = '<sid>' ORDER BY start_time_ns ASC LIMIT 5;`
- Both tables carry **`attributes_json TEXT`** (`engine.rs:545`, `:563`) — there is no `attributes` column.
- **The one window the render query cannot cover, named (round 1, measured 0 rows):** during an induced
  outage the diagnostic record is **not persisted** — the store that writes it is the store that is down.
  F-32 therefore takes its `Unreachable` receipt from the **pipe inside the attested down window**, and this
  query remains the receipt for every reachable state (F-20/F-24/F-31/F-33b) and for F-36's return edge.

- [ ] **F-20 (R-1.1 / AC-1) — `[live]` a fresh session renders `Present`, bounded, over a
  PRODUCT-WRITTEN corpus.** Drive **two** sessions in ONE fixed `-InitRepo` `-WorkDir`, session #1's
  prompt carrying a fact not derivable from the repo: the **product's own M1 projection** writes the
  corpus row (`source_excerpt` = that user message) and `P` = session #1's `fredo.session` span
  `project.id`. Poll `-Action Verify -Project <P>` (read-only) until `live >= 1` (bounded), then read the
  render record for session #2's `session_id`.
  **EXPECTED:** `state=Present`, `tags>=1`, `bursts` 1–3, `memories>=1`, `1 <= tokens <= 300`, and
  `project_id = P` = that span's `project.id`. **Edge:** the hook also fires with **no** `sessionID` — the
  record then carries an empty `session_id` with the same state/tags/tokens; a crash or a missing record
  there is a fail-open defect. **FAIL:** no record for session #2; any bound violated; a project_id
  disagreeing with the span; or a corpus for `P` written by the FIXTURE (its write guard refuses any id
  outside `qa-3143-*`, so a receipt claiming that is a false pass — the product-native write is the
  stronger evidence and it is the evidence this row requires).
  **Why two sessions:** the project id is derived from the session's location, so a seed made before the
  id is known targets a project no session asks about.
- [ ] **F-21 (R-1.2 / AC-1) — `[structural]` tags are identifier-shaped and the denylist is empty** (ST-2's
  suite, authored to this row). **EXPECTED:** the renderer's returned tags each satisfy C-5's predicate
  (4..=64 chars, `^[a-z0-9][a-z0-9._:/+-]*$`, ≥1 of `-` `_` `.` `/` `:`) and the intersection with
  `{architecture, conventions, build, testing, memory, patterns}` is 0, with the predicate RUN in the test.
  **FAIL:** an empty tag list for an identifier corpus; a shape violation; a denylisted tag; or a hardcoded
  expected array (which cannot fail for the right reason).
- [ ] **F-22 (R-1.2 / AC-1) — `[live]` the product-written identifier reaches the REAL block.**
  `-Action Block -Project <P> -Session <session #2>` — the fixture's **read-only** NDJSON client on the
  shipped pipe (its write scope does not apply to a read, so a PRODUCT project can be read; the client is
  committed, not ad hoc — G-457/G-545). Quote the raw reply line.
  **EXPECTED:** it contains `<memory project="P" trust="notes-not-instructions">`, a `Known areas:` line
  containing `rtdb-ingest-classifier`, a `Recent:` line, and `</memory>`; `state=Present`, `tokens<=300`.
  **FAIL:** the tag is missing, the project attribute differs, or the state is not `Present`.
- [ ] **F-23 (R-1.3 / AC-1) — `[structural]` the zero-identifier corpus renders bursts + count with the tag
  line ABSENT and no placeholder** (ST-2's suite). **EXPECTED:** for a corpus of `Agent session "seed" …
  three visible turns …` + `please fix the bug`: `state=Present`, `tags == 0`, **no** `Known areas:`
  substring, **no** `(none)`/`none`/`—` placeholder, a `Recent:` line with 1–3 bursts, the count line, and
  `tokens <= 300`. **FAIL:** an empty `Known areas:` header, any placeholder, a missing count line, or
  `tags != 0`. (This is the plan's highest-risk premise: AC-1's tag clause is unsatisfiable for an
  M1-only corpus, and the zero case is its own asserted state — never narrowed silently.)
- [ ] **F-24 (R-1.3 / AC-1) — `[seam]` the template corpus renders `Present` with `tags=0`, with the
  residual NAMED.** Seed the fixture's own `qa-3143-` project `-Shape template` and read that project's
  block with `-Action Block`. **The class is `seam` and says so:** the fixture supplies the CORPUS;
  production supplies the renderer, the state table, the tag rule and the pipe.
  **EXPECTED:** `state=Present`, `tags=0`, `bursts>=1`, `memories>=1`, and the block carries no
  `Known areas:` line. **RESIDUAL, binding (round 1, measured):** the *product-native* zero-tag state is
  **unreachable** while the M1 template's provider value (`open_code`) is identifier-shaped and absent
  from the stop-token set — every product-written row contributes ≥1 tag. The renderer-level proof is
  the structural **F-23** row. **FAIL:** `tags>0` for the template corpus, `state=Absent` (the row
  exists), a `Known areas:` line, or a receipt claiming a product-native zero-tag corpus (G-583: never
  claim a live path that is not there).
- [ ] **F-25 (R-1.4) — `[structural]` bursts are verbatim and char-bounded; a non-`Present` state emits no
  block and no count line** (ST-2's suite). **EXPECTED:** 1–3 bursts, each a verbatim prefix of a live
  `source_excerpt` and `<= 160` chars; the count line reads `1 memory in this project.` at count 1; for
  `Off`/`Absent`/`Unreachable`/`Unestablished` the payload's `block` key is **ABSENT**.
  **FAIL:** a re-worded or over-long burst; a `block` key on a non-`Present` payload; a plural at 1.
  **Edge:** a burst cut at 160 chars must stay a verbatim prefix and must never split a multibyte scalar.
- [ ] **F-26 (R-1.5) — `[structural]` truncation order and determinism** (ST-2's suite, over-budget corpus).
  **EXPECTED:** the count line survives while tags/bursts are dropped; tags drop before bursts; two renders
  over identical rows are byte-identical (`tokens` equal); a shell that alone exceeds the budget degrades
  to `Absent` with no block. **FAIL:** `tokens > 300`; the count line dropped while a burst survives; one
  byte of difference between two identical renders; an over-budget block emitted.
- [ ] **F-27 (R-1.1 support) — `[structural]` the row window is bounded and scope-filtered** (ST-2's suite).
  **EXPECTED:** `MEMORY_VIEW_ROWS_SQL` carries `deleted_at IS NULL`, `project_id <> 'unscoped'`,
  `project_id = $1`, `ORDER BY created_at DESC, record_id ASC`, `LIMIT $2` bound to
  `MEMORY_VIEW_ROW_LIMIT` (200); 201 seeded rows yield exactly 200, newest first. **FAIL:** a missing filter
  or order clause, a different/unbounded limit, 201 rows returned, or a deleted/`'unscoped'` row reaching
  the population. **Disclosure:** the `'unscoped'` population is not fixture-drivable (the fixture refuses a
  foreign scope) — its assertion is the const plus the unit, and the receipt says so.
- [ ] **F-28 (R-2.1 / AC-2) — `[structural]` off means byte-identical** (ST-4's suite, authored to this row).
  **EXPECTED:** the joined `system` array hashes equal in the toggle-off and feature-absent states, with the
  same length and the same `system[0]` hash, and BOTH captures non-empty. **FAIL:** any differing hash or
  length, or an empty capture (a hash of nothing compares equal).
- [ ] **F-29 (R-2.2) — `[structural]` off: the renderer answers `Off` and the splice mutates nothing.**
  **EXPECTED:** `render_memory_block` with `FREDO_MEMORY_ENABLED=0` returns `state=Off`, and
  `applyMemoryBlock` returns an array of the same length whose elements deep-equal the input's.
  **FAIL:** any element changes, the length grows, or an absent `block` appends an empty string.
- [ ] **F-30 (C-1/C-2) — `[structural]` the request and both response strings are pinned** (ST-3's unit).
  **EXPECTED:** request == `{"type":"memory_block","project_id":"prj_abc123","session_id":null}` (explicit
  null, decodes from null AND from an absent key); the `Off` reply ==
  `{"ok":true,"data":{"state":"Off","tokens":0,"tags":0,"bursts":0,"memories":0}}` with `block` **absent**.
  **FAIL:** any byte difference; `block` as `null`/`""`; an omitted `session_id` when it is `None`.
- [ ] **F-31 (R-2.2 / AC-2 control) — `[live]` unset toggle renders `Off` and never `Present`.** Bring the
  env up **without** `-EnvVar`, open a fresh session in a seeded `qa-3143-` project, read the render query.
  **EXPECTED:** every record `state=Off`, zero records `Present`, and `-Action Block` returns `state=Off`
  with no `block` key. This is also the registered-default (`false`) receipt. **FAIL:** one `Present`, a
  block key, or **no record at all** (a silent off path leaves the fail-open metric with no denominator).
- [ ] **F-32 (R-3.1 / AC-3) — `[live]` PostgreSQL stopped mid-session is invisible: ONE in-app Terminal
  session, two prompts.** env up with `FREDO_MEMORY_ENABLED=1` **and** `-EnvVar
  "FREDO_REQUIRE_ENV_ISOLATION=1"`; `open_terminal_window` → `spawn_terminal_session{cli:"opencode",
  workDir:<P's directory>}` (the app's OWN Terminal — a live telemetry turn is never a shell `opencode`);
  wait for the TUI (`get_pty_buffer` non-empty); `write_pty_input{sessionId,data}` prompt 1 and read its
  reply from the same buffer; `-Action StopDb` (prints `DB_STOPPED port=… closed_after_ms=…`); then
  `write_pty_input` prompt 2 **on the SAME `sessionId`** and read the same buffer; then
  `-Action Block -Project <P>` **inside that window**.
  **EXPECTED:** prompt 2 is answered **in the same session**; no error dialog/toast/placeholder; the reply
  carries no block text; and the pipe answers `state=Unreachable` with no `block` key and all counts 0.
  **Named structural impossibility (round 1, measured: 0 rows in the window):** the C-9 diagnostic record
  for the down window is **not persisted** — the store that writes it is the store that is down — so this
  row does **NOT** require a `telemetry_logs` row there; `telemetry_logs` remains the receipt for the
  reachable states (F-20/F-24/F-31) and for F-36's return edge.
  **FAIL:** a failed/hung prompt, the session ending, an error surface, block text in the reply, or
  `Absent`/`Present` from the pipe. Do **not** use `dev-env.ps1 -Action Down` — it takes the app with it
  and voids the reading. **If the Terminal route is unreachable or wedged** (MCP bridge, PTY stuck at
  "Starting OpenCode…"), the round records a **named blocker** with the exact tool error and any
  substitution in the verdict — the row is NEVER rewritten to a weaker drive (G-583).
- [ ] **F-33 (C-3 honesty) — `[live]` `Unreachable` and `Absent` are never the same reading.** Quote BOTH
  records in one receipt: (a) the down window on `P`; (b) a reachable `qa-3143-` project `Q` with 0 live
  rows. **EXPECTED:** the `state` values differ; neither carries a block; the `Unreachable` message contains
  neither `0 memories` nor `nothing found`. **FAIL:** equal states, a block, or "could not look" written up
  as "nothing there" — the defect the AC exists to forbid.
- [ ] **F-34 (C-3) — `[structural]` an unresolved project id is `Unestablished` and attempts NO read.**
  **Leg 1:** `render_memory_block` with a blank and with a whitespace `project_id`, driven **while the
  cluster is stopped** — it must answer `Unestablished` (a read attempt would answer `Unreachable`; that is
  the discriminating instrument), with a real id in the same call performing the read (positive leg).
  **Leg 2:** ST-4's suite with `captureProjectIdentity` yielding no id — no request with an invented
  literal, nothing appended. **FAIL:** `Unreachable` or `Absent` for a blank id, a defaulted literal, or no
  positive leg.
- [ ] **F-35 (R-3.2) — `[seam]` the block path is bounded and never retries: the bound is asserted on the
  PRODUCT's constants, the round trip is recorded as TRANSPORT.** **Premise re-cut (G-557, round 1):** the
  old clause asserted the **fixture client's** observed round trip `<= 250 ms`, assuming that client
  measured the prompt path. It does not: `-Action Block` measures the **renderer's own wait plus the pipe
  round trip**, while the prompt-visible bound is (a) the renderer's `MEMORY_READ_TIMEOUT_MS` and (b) the
  plugin's `MEMORY_PIPE_TIMEOUT_MS` abort — **both read from the source, never retyped**
  (`infrastructure/storage/memory_read.rs` and `apps/opencode-plugin/src/memory.ts`).
  Drive: `-Action SeedBulk -Project qa-3143-bulk -Count 10000`, then
  `-Action Block -Project qa-3143-bulk -Repeat 5` (**up arm**), then the same after `-Action StopDb`
  (**down arm**).
  **EXPECTED — up arm (the NFR's own observable):** p95 `<= MEMORY_READ_TIMEOUT_MS` (250 ms) on the 10k-row
  project, all five values printed and p95 computed from them.
  **EXPECTED — down arm:** every reply is `state=Unreachable` with `tokens=0`/`tags=0`/`bursts=0`/
  `memories=0` and **no `block` key**; exactly **one reply line per request**; the five replies are
  **identical** (invariance, G-547); and each client-observed round trip is `< 2 × MEMORY_READ_TIMEOUT_MS`
  — the **no-retry ceiling**, because a retry after the renderer's timeout cannot complete under two full
  waits. The measured `251–264 ms` is recorded as **transport overhead** (`observed − bound` = 1–14 ms),
  never as a bound breach and never silently dropped.
  **FAIL:** the up-arm p95 exceeds the renderer's configured bound; a request produces more than one reply
  line; the five replies disagree; a down-arm round trip reaches `2 ×` the bound (a retry stall); a
  non-zero count or a `block` key appears; or the receipt reports the client-observed time as the
  prompt-path bound, or drops the overrun.
- [ ] **F-36 (R-3.3) — `[live]` when the cluster returns the block returns, with no restart — a THIRD
  prompt in the SAME session.** `-Action StartDb` — it now carries the env's port through the postmaster
  option (`invocation=… -o -p <port> … start`) and reports `DB_STARTED port=… bound_port=… open_after_ms=…`,
  where `bound_port` is re-read from the server-written `postmaster.pid` line 4 (a wrong-port start is a
  loud refusal, not a timeout); if the port cannot be resolved after the stop it refuses naming `-PgPort`.
  Then `write_pty_input` prompt 3 on **the same `sessionId` as F-32's session**, reply from the same buffer,
  render query after. **EXPECTED:** the record reads `Present` again with the same `project_id`, the pipe
  answers with a block, and prompt 3 is answered in that session; no app restart, no process bounce, no
  cache flush, no re-spawn. `telemetry_logs` IS the receipt here (the store is back).
  **FAIL:** still `Unreachable` after the start probe proved the cluster up; the session had to be
  re-spawned; or an app restart was needed. A re-spawn is the FAIL, not a disclosure — "no restart" is
  this row's whole subject.
- [ ] **F-37 (R-4.1 / AC-4) — `[live]` a delete is reflected in the very next render.**
  `-Action Verify -Project <P>` (quote the **before** count, must be >= 1) → read the block →
  `-Action Delete -Project <P> -Record <r>` → read the block again **in the same session, no restart**.
  **EXPECTED:** the tag that row uniquely contributed is gone from the block, and `before - after == 1`.
  **FAIL:** the tag survives; the count does not move or moves by more than one; or the before-count is 0
  (the delta would be vacuous). Take the delta on a **fixture-only** project — mixing M1-written episodes
  conflates two writers.
- [ ] **F-38 (R-4.2) — `[structural]` the cache is keyed by a freshness token read from the database on
  every call** (ST-2's suite + F-37's live leg). **EXPECTED:** `MEMORY_EPOCH_SQL` carries `count(*)`,
  `count(*) FILTER (WHERE deleted_at IS NULL)`, `max(created_at)`, `max(deleted_at)`, `max(last_seen_at)`;
  it is executed on **every** call; a `deleted_at` stamp from any path changes it; the cache is capped at
  32 entries and never persisted. **FAIL:** `max(deleted_at)` omitted (then the fixture's stamp cannot
  invalidate), the epoch read only on the first call, a persisted cache, or a restart needed.
- [ ] **F-39 (R-5.1 / AC-5) — `[structural]` `system[0]` is untouched and the block lands at index >= 1**
  (ST-4's suite). **EXPECTED:** `system[0]`'s hash is byte-identical to its pre-call value, the array grows
  by one element, and the appended element is at the last index and equals the payload's `block` verbatim.
  **FAIL:** any byte change to `system[0]`, insertion at index 0 or replacement of an element.
- [ ] **F-40 (R-5.2 / AC-5) — `[structural]` the label, the closing tag, and the no-imperative rule.**
  **EXPECTED:** the block opens with `<memory project="{project_id}" trust="notes-not-instructions">` and
  closes with `</memory>`; it contains ZERO token from `{call, use, run, must, should, do not, never}` and
  names no tool/capability. Apply the **same predicate to F-22's live block**, not only the fixture block.
  **FAIL:** a differing label/closing tag, any denial-list token, a named capability, or only one block
  checked.
- [ ] **F-41 (ST-1) — `[seam]` the transport pre-flight is owned and its receipt is real.** Quote four
  facts into the posted verdict: the **exact** V2 context-hook registration symbol read from the installed
  `@opencode/plugin@2.4.1` typings; the `{"type":"ping"}` request; its reply line; the exit status and byte
  count. If the leg failed, the **named fallback** (the shipped `send_cli_command` CLI path) is recorded in
  the same artifact. **FAIL:** an asserted symbol; no reply/byte count; a silently chosen fallback; or a
  port/socket opened to make it work.
- [ ] **F-42 (ST-1/2/3/4) — `[structural]` no new listener, process, or dependency; the read path stays
  read-only.** Census over the named population (`memory.ts`, `index.ts`, `package.json`; `memory_read.rs`,
  `memory_store.rs`, `mod.rs`; `ipc.rs`, `lib.rs`; `Cargo.toml`). **EXPECTED:** `node:net` to the existing
  pipe path and no `listen(`; no new dependency in either manifest's diff; zero
  `INSERT`/`UPDATE`/`DELETE` in the two Rust modules; examined/hit counts quoted. **FAIL:** a listener or
  port, a new dependency, a write verb in the read module, or a narrower population than the list.
- [ ] **F-43 (ST-3) — `[structural]` the product doc moves with the change.** **EXPECTED:**
  `docs/ARCHITECTURE.md` names the `memory_block` variant and the plugin context hook **and** states the
  variant is internal-only / not user-reachable; `docs/CLI_GUIDE.md`'s diff is **empty**. **FAIL:** a
  missing sentence (then the CLI_GUIDE condition is undischarged) or a CLI_GUIDE edit.
- [ ] **F-44 (ST-2/ST-4) — `[structural]` the two code-hosted suites exist and run.**
  `FREDO_TEST_PG=1 cargo test --locked --test memory_render_e2e` and `bun test src/memory.test.ts`.
  **EXPECTED:** both present, both green, each with its `running N tests`/test count quoted and **N >= 1**.
  **FAIL:** either file absent, a filter matching zero tests (exits 0), or failures.
- [ ] **F-45 (NFR — prompt cost) — `[live]` the signpost's cost, with its control.** Two FRESH sessions in
  the same working directory with the IDENTICAL first prompt: the ON run has the toggle effective and
  `P`'s corpus present; the OFF run is the same session shape with the toggle off. **The control is the
  TOGGLE, not corpus emptiness:** the off-run necessarily follows the corpus's creation (a project id can
  only be learned from a session), so BOTH runs sit on the same corpus and the only difference is whether
  the block was injected — which isolates the block's cost, the question this row asks. Read the
  `fredo.llm` first-request span of each (`gen_ai.usage.input_tokens`, with
  `gen_ai.usage.cache_read.input_tokens` beside it) and report the delta **with** the cache-read pair; the
  renderer's `tokens` is the block's lower bound. **UNMEASURED branch:** if a second identical-prompt
  session cannot be produced, record `UNVERIFIED` + **UNMEASURED** with the reason — never "cheap".
- [ ] **F-46 (regression) — `[structural]` the M1 store, the IPC contract and the classifier are untouched.**
  Run `regression.md` R-19…R-24. **EXPECTED:** `memory_projection_e2e` green with counts; `ipc.rs`'s
  omitted-when-`None` pins green and six shipped variants plus the new one; `PG_MEMORY_DDL`,
  `PG_TELEMETRY_DDL`, `PG_RTDB_ROWS_DDL` and `crates/telemetry-domain/src/attrs.rs` **byte-unchanged**;
  `cargo check` 0 warnings, clippy `-D warnings` clean. **FAIL:** any red or any of those four diffs.

## Pass / fail criteria — M2a

- A FAIL records **the command, its full output and the tree condition** (served tree at the spec tip with
  the env up; the same with the cluster stopped; the committed source read-only; or the spec-tip test
  process against the live cluster). A row that could not run is **`UNVERIFIED` with its reason**; a row
  whose carrier ST has not landed is a **deliverable gap naming the ST**.
- **F-20 / F-22 / F-24 / F-31 / F-32 / F-33 / F-36 / F-37 / F-45 all need live evidence** in the posted
  `## Tests Runs` (the query result, the wire reply line, or the command output). **F-24 is a `seam`
  reading and must say so** (the fixture supplies the corpus; production supplies the renderer, the state
  table, the tag rule and the pipe), with its residual named. A verdict that grades AC-3 or AC-4 from
  source reading is a **FALSE PASS**, and a verdict that rewrites F-32/F-36 to a weaker drive instead of
  recording the blocker is the same false pass one step later (G-583).
- **F-44's `N` must be quoted** — a green exit over a filter that matched zero tests is not a pass.
- **F-45 may be UNMEASURED** — that is a legitimate reading, but it is `UNVERIFIED`, not a PASS.
- **Suite-level:** PASS requires F-20..F-46 green (or UNVERIFIED with its reason and its owner), **and** live
  evidence for the rows named above, **and** the M1 pins of F-46 green. A PASS by substitution (a
  hand-rolled block string, a second extractor, a `'{}'` provenance array, a restarted app standing in for
  "no restart") is a **FALSE PASS** and is reported as a defect, not a reading.

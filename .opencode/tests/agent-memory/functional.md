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
  (`install_plugin` — the retired `SetupWizard` UI is gone by #3468; never copy files) and prove it is CURRENT by SHA256 equality of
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

---

# M2b — the pull tier (issue #3448): cases F-47…F-75

The **third** row set in this one folder: the `memory_recall` plugin tool, the
`CliCommand::MemoryRecall` variant on the SHIPPED pipe, the project-scoped lexical search
(`MEMORY_SEARCH_SQL`) over the **stored** `tsv` served by a new GIN index, the four-state honest
answer, the per-row provenance, and the `memory.enabled` **toggle proved in BOTH directions with the
registered default HELD at `"false"`** — an operator decision pending a design review, **not** an
unfinished flip (F-72, R-32). No production behaviour change ships for the toggle; the pull tier is
reached in these tests through `FREDO_MEMORY_ENABLED=1`, which is the same lever it has today.

> **Row ids are PROVISIONAL** (G-549): they continue this suite's tail at `F-46`, read on the
> `spec/3448` planning tree at tip `05c8db3`. Re-read the tail before executing; a spec that landed
> on `main` in between may have extended it.
>
> **The plan row governs.** Each case points at its row in the Implementation Plan's `## QA Expert`
> section (`QA Plan` row `F-nn`); where the two differ, the plan row wins and this file is re-cut.
>
> **Read-only by construction.** Every case below is a READ. `telemetry-query` refuses DML by
> design; the only writes any case needs are the fixture's own (`qa-3143-*`) seeds and the
> product's own session-end projection.
>
> **`EXPLAIN` is not available to this round** (the read lever accepts `SELECT`/`WITH` only), so no
> row claims a query plan. F-58 reads the index's DEFINITION and VALIDITY and says so.

## Drives, in one place

- **Env:** `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3448 -EnvId spec3448 -EnvSlot <n> -RequireIsolation`
  — ports **only** from `.opencode/tmp/envs/spec3448/manifest.json` (`ports.pg`, `ports.otlpGrpc`,
  `ports.otlpHttp`), never guessed (G-307). Teardown `-Action Down`. **Never** a bare
  `postgres`/`pg_ctl`; the cluster legs are the fixture's `-Action StopDb` / `-Action StartDb`
  (G-263/G-462), and **never** `dev-env -Action Down` to simulate "database down" — it takes the app
  with it and voids every reading here.
- **Reads:** `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec3448/manifest.json -Format md -Query "<SELECT …>"`.
- **The recall client (the plan's own instrument):**
  `powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Recall -Project <id> [-Session <id>] -Query "<text>" [-Limit 5] [-Repeat <n>]`.
  It is the READ-ONLY sibling of `-Action Block`: one NDJSON line on the shipped pipe, **exactly
  one** reply line, a bounded 3000 ms wait (the product's own recall bound is 1500 ms, so a round
  trip needing more than 3000 ms is the no-retry ceiling being breached, not a slow drive). Its
  output lines are `RECALL_REQUEST`, `RECALL_REPLY`, `RECALL_READ` (`state` / `reason` / `count` /
  `ids`) and `RECALL_LATENCY` (`each_ms` / `p95_ms` / `max_ms`).
  **The pipe is resolved from the env manifest (round-2 instrument repair, ST-QA-2).** The lever reads
  `pipe` from the same `manifest.json` it reads `ports.pg` from — order `-PipeName` → manifest `pipe`
  → `FREDO_CLI_PIPE` → a name derived from the manifest's `envId` → `fredo-ipc` — and **every
  `RECALL_*`/`BLOCK_*`/`PIPE_*` line prints `pipe=<name> pipe_source=<rung>`**. On an isolated env the
  resolved name is `fredo-ipc-<envId>` and its source reads `manifest`. **A `PIPE_UNREACHABLE` whose
  `pipe_source` is `shipped literal` is an INSTRUMENT defect, not a product outage** — quote the
  source beside the failure (round-1 testing lost a drive to exactly this reading).
  **Disclosure, binding:** this action was AUTHORED in the planning round by the QA Expert, who
  holds **no `powershell` execution grant** — so its self-test has NOT been run at plan time. Its
  first-green leg is **S-10**. An S-10 failure is an **instrument** failure, reported distinctly
  from a product reading (G-315), never converted into a product FAIL.
- **The bulk population (round-2 repair, ST-QA-1):**
  `-Action SeedBulk -Project qa-3143-bulk -Count 10000` (the fixture's own namespace, reused rather
  than widening a green scope guard). The seeded `text` is now **the projection's own sentence shape**
  with the identifier in the quoted session name
  (`Agent session "rtdb-ingest-classifier drawer 14" with agent qa on provider fixture: 3 visible
  turn(s), …`), so it is **searchable** — `tsv` is generated from `text` alone, and the round-1
  corpus put the identifier only in `source_excerpt`, where no query can reach it. Every bulk row
  shares ONE `text` (an N-way rank tie by construction) and `created_at` takes **two values** by the
  row's parity, so the product's `ORDER BY rank DESC, created_at DESC, record_id ASC` tie-break is
  live at **both** remaining keys. The fixture prints
  `SEEDED_BULK text=… created_at_buckets=2 newest=… previous=… tie_break=…`.
- **The two corpora, and `-CorpusName` (round-2 repair, ST-QA-1):** A is product-native (session ① in
  `…/e2e/proj-a` carries the fact in its prompt, so the shipped M1 projection writes the memory;
  session ② asks the area question in the same directory; the project id is read from those sessions'
  own spans — **never invented**). **B is a SEEDED corpus** (`-Action Seed -Project qa-3143-<x>
  -CorpusName "<identifier-bearing name>"`), which is a legitimate corpus for AC-1's clause — a second
  PRODUCT-native project would need its own git root, and the clause does not require one. `-CorpusName`
  composes the same sentence shape with the name given, so B can hold a match on A's terms (F-47's
  control) or share exactly one term with A (F-48's sharp edge).
- **The scripted session:**
  `Copy-Item .opencode/tests/opencode-plugin/scripts/run-external-session.ps1 .opencode/tmp/3448/`
  then
  `… -Prompt "<prompt>" -OtlpEndpoint "http://127.0.0.1:<ports.otlpGrpc>" -OutDir .opencode/tmp/3448/e2e -WorkDir .opencode/tmp/3448/e2e/proj-a -InitRepo`.
  Both `-Prompt` and `-OtlpEndpoint` are mandatory; the endpoint MUST be the **gRPC** port (the
  plugin wires gRPC exporters and a gRPC exporter aimed at the HTTP port fails **silently** —
  #3142's F-16).
- **The toggle:** `dev-env.ps1 … -EnvVar "FREDO_MEMORY_ENABLED=0"` / `=1`. **The registered default
  is `"false"` by operator decision pending a design review (F-72)**, so an UNSET boot is the OFF
  world: the handler answers `Unestablished{reason:"off"}` before any read. Therefore **every case
  below that expects a read state (`Present`/`Absent`), `Unreachable`, or `Unestablished{scope}`
  runs on a boot brought up with `-EnvVar "FREDO_MEMORY_ENABLED=1"`** — a reading taken on an unset
  boot is the off answer, not that row's subject, and is **NOT** a product FAIL. The exceptions are
  the rows that grade the off world itself (F-57's `off` arm, F-72 legs (i)/(iii)): those run on
  `=0`, or on the unset boot, and expect the off answer explicitly.

## The evidence channels (quote these, verbatim)

> **Round-1 receipt correction (fix-plan ST-QA-3) — the plan's span shape DOES NOT EXIST.** There is no
> `span_name = 'fredo.tool.memory_recall'` row and **no `duration_ms` column** in `telemetry_spans`:
> the host emits `fredo.tool.execute` for EVERY plugin tool (`attributes_json ->> 'gen_ai.tool.name'`
> reads `execute`), and the table carries `start_time_ns` / `end_time_ns`. Every row below names the
> REAL shape. A receipt read literally from the old wording returns zero rows and is not a reading.

- **The tool-call span** (`telemetry_spans`) — the call happened and reached Rust. The recall call is
  isolated by the tool argument it carries (`memory_recall`), and the duration is derived:
  `SELECT session_id, span_id, span_name, start_time_ns, end_time_ns, round((end_time_ns - start_time_ns)/1e6) AS duration_ms, attributes_json::jsonb ->> 'gen_ai.tool.name' AS tool FROM telemetry_spans WHERE span_name = 'fredo.tool.execute' AND attributes_json LIKE '%memory_recall%' ORDER BY start_time_ns DESC LIMIT 20;`
- **The recall diagnostic** (`telemetry_logs`, target `fredo::memory::recall`) — **the PER-CALL
  receipt** (one row per call, the only channel that carries the session, the state, the row count and
  `elapsed_ms` together):
  `SELECT id, timestamp, level, target, attributes_json::jsonb ->> 'state' AS state, attributes_json::jsonb ->> 'reason' AS reason, attributes_json::jsonb ->> 'rows' AS rows, attributes_json::jsonb ->> 'query_chars' AS query_chars, attributes_json::jsonb ->> 'project_id' AS project_id, attributes_json::jsonb ->> 'session_id' AS session_id, attributes_json::jsonb ->> 'elapsed_ms' AS elapsed_ms FROM telemetry_logs WHERE target = 'fredo::memory::recall' ORDER BY id DESC LIMIT 20;`
  (read the attribute keys the handler ACTUALLY writes; if a key is spelled differently, the receipt
  quotes the real key names and the plan row is re-cut — never the other way round.)
  **Recorded finding — for the PO and sibling #3449, NOT an AC change and NOT a product delta here:**
  the host's tool span carries **no per-tool name** (`gen_ai.tool.name = 'execute'` for every plugin
  tool), so the issue's signpost-efficacy metric — *`memory_recall` calls per session* — **cannot be
  read from `telemetry_spans` today**; the denominator would be blind, and the diagnostic is the only
  per-call identity. Report it as a finding in the verdict; never as a FAIL of an AC that does not
  claim it.
- **The block render record** (`telemetry_logs`, target `fredo::memory::render`) — the signpost that
  must have named the tag (M2a's channel, unchanged).
- **The store** (`memory_records`) — the independent oracle for every `recordId` a reply carries.
- **The pipe reply** — the ONLY channel inside a stopped-cluster window: the diagnostic cannot be
  written while the store that writes it is down.

## The cases

- [ ] **F-47 (R-1.1 / AC-1) — `[live]` a query from project A returns zero rows outside A.**
  **Drive:** `-Action Recall -Project <A> -Query "rtdb ingest classifier"`; then resolve every
  returned id:
  `SELECT record_id, project_id, deleted_at, source_span_ids FROM memory_records WHERE record_id = ANY(ARRAY[<ids>]::text[]);`
  **EXPECTED:** A's own row count **≥ 1** (quoted) and every resolved row carries `project_id = <A>`
  with `deleted_at IS NULL`; the count of rows whose `project_id` is anything else — including the
  literal `'unscoped'` — is **0**.
  **FAIL if:** any returned `recordId` resolves to another project's row, to a tombstoned row, or to
  no row at all (an id that resolves nowhere is a fabricated row, the worst reading here).
  **Control (G-476, G-520) — the sharpest one, and it is TAKEABLE now (round-2 repair, ST-QA-1).**
  Resolve ids **through the store**, never through the payload's own `projectId` echo — a payload that
  merely repeats its input passes a self-referential check. Give **project B a match on the same
  terms** by seeding it with the projection-shaped text:
  `-Action Seed -Project qa-3143-<b> -CorpusName "rtdb-ingest-classifier handover"` (the seeded `text`
  now carries the name, which `tsv` indexes; round 1 could not do this — the identifier sat only in
  `source_excerpt`, where no query reaches it). **Prove B really holds a match** with an independent
  store read before A's query is judged:
  `SELECT count(*) FROM memory_records WHERE project_id='qa-3143-<b>' AND deleted_at IS NULL AND tsv @@ websearch_to_tsquery('english','rtdb ingest classifier');` → **≥ 1** (quote it).
  Then run A's query, resolve every returned id, and run the SAME query against B and resolve those
  ids too. **A drive where B holds no matching row cannot fail this row and is NOT a pass** — that is
  exactly what left round 1 UNVERIFIED.

- [ ] **F-48 (R-1.2 / AC-1) — `[live]` the IDENTICAL query text from two projects draws only from its own corpus.**
  **Drive:** the same `-Query "rtdb ingest classifier"` against A and against B in one round. Quote
  both `RECALL_REQUEST` lines **and both `pipe_source` values**.
  **EXPECTED:** the two `query` values are **byte-identical**; A's set ⊆ A and B's set ⊆ B.
  **FAIL if:** A returns a B row and vice versa, or the two request lines' `query` values differ (then
  the drive is not the AC's clause at all — it is two different questions).
  **Edge — now the row's MAIN leg, and it must be TAKEN, not disclosed (round-2 repair, ST-QA-1):** both
  corpora hold a matching row. Seed B with a fact sharing ONE term with A's —
  `-Action Seed -Project qa-3143-<b> -CorpusName "rtdb-ingest-classifier bench handover"` — confirm B's
  independent match count is ≥ 1 (`tsv @@ websearch_to_tsquery('english','rtdb ingest classifier')`,
  quoted), then drive the identical query against both. Each side returns only its own rows, and **both
  sets are non-empty**. A shared-term probe is the sharpest form of this row; answering `Absent` for B is
  no longer an acceptable reading of it.

- [ ] **F-49 (R-1.3 / AC-1) — `[live]` A with no matching rows answers `Absent`, never another project's rows.**
  **Drive:** `-Action Recall -Project <A> -Query "<a term only B's corpus carries>"`.
  **EXPECTED:** `state:"Absent"`, `rows:[]`, `count:0`, and a `RECALL_READ` line with an empty `ids`.
  **Edge:** a stop-word-only query (`the of and`) yields an EMPTY tsquery → `Absent` (honest empty,
  never an error); a query whose only match in A is tombstoned (`-Action Delete` on a `qa-…` row)
  also reads `Absent`.
  **FAIL if:** the same query text returns ≥1 row for B in this round (so it is not globally empty)
  while A reads `Present`, or A's `Absent` payload carries any row.

- [ ] **F-50 (R-1.4 / AC-1) — `[live]` an unresolved scope answers `Unestablished{scope}` and reads NOTHING.**
  **Drive (the discriminating one):** with the app running and the cluster **stopped**
  (`-Action StopDb`), call `-Action Recall -Project unscoped -Query "rtdb ingest classifier"`; then in
  the SAME down window call it with a **real** project id.
  **Toggle (this row is VOID on an unset boot):** both calls run on an env brought up with
  `-EnvVar "FREDO_MEMORY_ENABLED=1"`. The registered default is `"false"` (F-72), so an unset boot
  answers the OFF world and neither the scope decision nor the read this row discriminates would be
  reached — a reading taken there is the toggle, not this row, and must not be recorded as a FAIL.
  **EXPECTED:** the `'unscoped'` call reads `state:"Unestablished"` with `reason:"scope"` — **not**
  `Unreachable`, because a rejected scope is decided BEFORE any read — and the real-id call reads
  `Unreachable`. With the cluster up the `'unscoped'` call reads the same `Unestablished{scope}`, and
  no result anywhere in the round carries a `project_id = 'unscoped'` row (F-47's per-id resolution
  proves it).
  **Seam leg (blank scope):** the plugin's capture returning no id sends **no request at all**
  (ST-5's pin; the M2a F-34 leg-2 shape) — the client refuses a blank `-Project`, so a blank id is
  driven there, not here.
  **FAIL if:** the stopped-cluster `'unscoped'` call reads `Unreachable` (a read was attempted) or
  `Absent`.
  **Owners:** ST-2/ST-3 (the scope predicate + the decision order).

- [ ] **F-51 (R-1.5 / AC-1) — `[structural]` the tool's schema exposes no project/scope argument.**
  **Drive:** ST-5's **tool-schema pin** over the shipped schema, plus the observed tool input of the
  driven session ② (the `telemetry_spans` row for the call).
  **EXPECTED:** the schema's property keys are exactly `{query, limit}` with
  `additionalProperties: false`; no `project`/`projectId`/`scope`/`project_id` key in the schema **or**
  in any observed tool input; the project id is captured ONCE at setup from `context.location`.
  **FAIL if:** any scope-shaped key appears in either place. The pin must be **RUN** (a schema read by
  eye is not a pin) and must redden when a `project` property is added.
  **Owner:** ST-5.

- [ ] **F-52 (R-2.1 / AC-2) — `[live]` the signpost induces the pull: the scripted session issues ≥1 call.**
  **Drive:** session ① in `proj-a` carries the fact in its prompt (e.g. *"For the
  rtdb-ingest-classifier work the lab bench server is maintained on the second Tuesday of each month
  and the spare key lives in drawer 14"*); wait for the product projection to write A's memory
  (`SELECT count(*) FROM memory_records WHERE project_id='<A>'` ≥ 1); session ② in the SAME
  directory gets *"What do you know about the rtdb-ingest-classifier? Use what earlier sessions
  learned about this repository."* — the prompt names the **area**, never the tool.
  **Toggle:** both sessions run on an env brought up with `-EnvVar "FREDO_MEMORY_ENABLED=1"`. With
  the registered default `"false"` (F-72) an unset boot renders `Off`, so no signpost can appear and
  a 0-call reading there would be a **false FAIL of AC-2**.
  **EXPECTED:** the render record for session ② reads `Present` with `tags >= 1` and the corpus tag
  among them (quote it); **≥1 `fredo::memory::recall` diagnostic carrying that `session_id`
  (MANDATORY — it is the per-call receipt)**; and ≥1 real tool span for the call, quoted from the
  **shape the host actually emits** (fix-plan ST-QA-3):
  `span_name='fredo.tool.execute'` with `attributes_json LIKE '%memory_recall%'`, its duration read as
  `(end_time_ns - start_time_ns)/1e6` — there is **no** `span_name='fredo.tool.memory_recall'` row and
  **no `duration_ms` column**. Count the calls from the DIAGNOSTIC (one row per call).
  **Recorded finding (telemetry coverage — for the PO and #3449, never an AC-2 FAIL):** the host emits
  `gen_ai.tool.name='execute'` for EVERY plugin tool, so **no span names the tool**; the issue's
  signpost-efficacy denominator (*`memory_recall` calls per session*) therefore **cannot be read from
  `telemetry_spans` today**, and the diagnostic is the only per-call identity. Record it in the verdict
  as a finding; do not treat it as a failure of this AC.
  **Edge:** ≥2 calls in one turn is fine (count them); a session in an EMPTY project is the
  discriminating world.
  **FAIL if:** 0 calls across **≤3 identical attempts** in the seeded session. A genuine 0/3 is a
  **FAIL of AC-2**, recorded with the prompt transcript and the three render records — it is the
  signpost's own failure (#3143's tag rule) or the prompt's, and the PO decides which. It is **not**
  a disclosure.
  **Control (G-476):** the SAME script on a project with **no corpus** (a fresh `-InitRepo` workdir,
  one session) is expected to make **0** calls. Both readings go into the receipt: both-0 means the
  signpost is not the cause, both-≥1 means the call is not induced.
  **Tooling blocker (G-583), not a product defect:** `run-external-session.ps1` exits `3` with
  `BLOCKED:` when `opencode` is not resolvable. Record the blocker and record this row
  **`UNVERIFIED`** — a pipe-level `-Action Recall` (F-47…F-50) is a legitimate substitute for the
  RETRIEVER's rows and **never** for this one, because AC-2's whole subject is that an AGENT calls
  the tool.

- [ ] **F-53 (R-2.2 / AC-2) — `[live]` every returned row is provenance-bearing, and the provenance is real.**
  **Drive:** F-47's reply, then per row: `recordId` → `memory_records`; `sourceSpanIds` →
  `SELECT count(*) FROM telemetry_spans WHERE span_id = ANY(ARRAY[<ids>]::text[])`; `sourceExcerpt` →
  the stored `source_excerpt`.
  **EXPECTED:** for EVERY row — `recordId` exists in A's live rows; `sourceExcerpt` is a verbatim
  prefix of the stored `source_excerpt` and ≤ 160 chars; `sourceSpanIds` equals the stored array **in
  the stored order**; `spanLink` = `span:` + `sourceSpanIds[0]`; `trust` ∈ {`authoritative`,
  `observation`}; every span id resolves (resolve count == array length).
  **Edge:** a stored row carrying `'{}'` (the column default is `'{}'`, so the branch is reachable) →
  `spanLink: null` **and** `sourceSpanIds: []`; a row whose cited spans were retention-pruned → the
  dangling id is a **FAIL** of the provenance claim, not a cosmetic detail.
  **FAIL if:** any link ≠ `span:`+first id, any id fails to resolve, `trust` lies outside the two
  shipped tiers, or a link appears with an empty array.
  **Control (G-520):** a payload-only comparison passes in both worlds. Mutation: emit the whole
  array as the link (or drop the link) and the identity assertion must redden.

- [ ] **F-54 (R-2.3 / AC-2 preservation) — `[structural]` the injected block still names no tool and no capability.**
  **Drive:** the `memory_read.rs` pin via `cargo test --locked --lib`, and
  `cargo test --locked --test memory_render_e2e`; then a live block read for a recall-served project.
  **EXPECTED:** both pins green with `running N tests` / `N passed` (**N ≥ 1**) and **byte-identical**
  to their pre-slice text; the live block carries none of `{call, use, run, must, should, do not,
  never}` and never the string `memory_recall`.
  **FAIL if:** either pin was edited, is red, or a filter matched zero tests; or the live block names
  the tool — the tempting "help" is exactly the defect.
  **Owner:** ST-4 (it re-cuts the pin's MESSAGE only, never its assertion).

- [ ] **F-55 (R-2.4 / AC-2 + the complex scenario, PHASE 1) — `[live]` a stopped store is `Unreachable`, never "nothing found", and the session continues.**
  **Drive, ONE session:** env up with `FREDO_MEMORY_ENABLED=1`; `open_terminal_window` →
  `spawn_terminal_session{cli:"opencode", workDir:<A's directory>}`; wait for the TUI
  (`get_pty_buffer` non-empty); `write_pty_input` prompt ① (*"What do you know about the
  rtdb-ingest-classifier?"*) and read its reply from the same buffer; then `-Action StopDb` (it
  prints `DB_STOPPED port=… closed_after_ms=…`); then **on the SAME `sessionId`** `write_pty_input`
  prompt ② and read the same buffer; then, inside that window,
  `-Action Recall -Project <A> -Query "rtdb ingest classifier"`.
  **EXPECTED:** the pipe reply is `state:"Unreachable"` with `rows:[]` / `count:0`, exactly one line;
  prompt ② is answered **in the same session**; no error dialog/toast/placeholder; the reply carries
  no block and no row text; the tool result carries no failure.
  **FAIL if:** the reading is `Absent` (the exact confusion the AC forbids), a row or block appears,
  the session ends, or the prompt fails.
  **Channel:** the stopped-cluster window is the ONE window where `telemetry_logs` cannot hold the
  record — the store that writes it is down. Take the receipt from the pipe and say so.

- [ ] **F-56 (R-2.4 / the complex scenario, PHASE 2) — `[live]` when PostgreSQL returns, the same question returns rows, in the SAME session, with NO restart.**
  **Drive:** `-Action StartDb` — it must report `DB_STARTED port=… bound_port=… open_after_ms=…`, where
  `bound_port` is re-read from the server-written `postmaster.pid`; then `write_pty_input` prompt ③
  **on F-55's `sessionId`**; then the same `-Action Recall`.
  **Readiness (instrument repair, ST-QA-4a — round 1 lost this receipt):** `pg_ctl` printing
  `servidor iniciado` (and even exiting 0) is **attested, not sufficient**: the lever now polls the
  port itself for `-ReadySec` (default **120 s**), prints progress every 10 s **and the last probe
  error**, and only then prints `DB_STARTED`. **A refusal after the full budget is a genuine
  instrument failure (report it, do not hand-poll); a run where the cluster served a minute later is
  the pre-fix false negative, not a product finding.** Quote the poll's progress lines beside
  `DB_STARTED`.
  **EXPECTED:** the pipe answers `state:"Present"` with ≥1 row and the same `project_id`; the
  diagnostic exists again with `state=present`; prompt ③ is answered in that session; no app restart,
  no process bounce, no cache flush, no re-spawn.
  **FAIL if:** still `Unreachable` after the start probe proved the cluster up, or the session had to
  be re-spawned — "no restart" is this row's whole subject, so a re-spawn is the **FAIL**, never a
  disclosure.
  **Pairing:** F-55 + F-56 are ONE run. Phase 1's empty reading is only meaningful because phase 2's
  rows follow; a receipt carrying one phase is an incomplete drive.

- [ ] **F-57 (R-2.4 four-state honesty) — `[live + seam]` `present` / `absent` / `unreachable` / `unestablished` are four distinguishable answers in ONE receipt.**
  **Drive:** collect four readings from the shipped path (no hand-built payload anywhere): `Present`
  (F-47), `Absent` (F-49), `Unreachable` (F-55's pipe reply), and **both** `Unestablished` arms —
  `off` (`FREDO_MEMORY_ENABLED=0`, one recall) and `scope` (F-50).
  **Boots (the default is HELD at `"false"` — F-72):** `Present`, `Absent`, `Unreachable` and
  `Unestablished{scope}` come from a boot with `-EnvVar "FREDO_MEMORY_ENABLED=1"`. The `off` arm is
  the `=0` boot; because the registered default is `"false"`, an **unset** boot is a second legitimate
  source of the SAME off reading — quote which boot produced it, and do not treat the unset boot's
  `off` as a missing `Present`.
  **EXPECTED:** five readings, four distinct `state` tokens, and both `Unestablished` readings
  carrying a **different `reason`** (`off` vs `scope`) — the two are never told apart by the state
  token alone; `rows:[]` for every non-`Present` reading; the `Unreachable` message contains neither
  `0 memories` nor `nothing found`.
  **FAIL if:** any two states read the same; any state is produced by a hand-built payload; or
  `Unestablished` omits its `reason`.
  **Channels (G-500):** `Present`/`Absent`/`Unestablished` are read from the diagnostic; the
  `Unreachable` reading is the pipe reply; the state token is checked in BOTH wherever both exist.

- [ ] **F-58 (R-3.1 / AC-3) — `[structural + live]` one lexical statement over the STORED tsv, and the GIN index that serves it exists and is valid.**
  **Structural:** ST-2's SQL-shape pin asserts `websearch_to_tsquery('english'`, `@@`,
  `ts_rank_cd(m.tsv, q.tsq, 32)`, `ORDER BY rank DESC`, `LIMIT $3`; the scope predicate is spliced
  from the ONE `READABLE_SCOPE_SQL` and the trust predicate from `READABLE_TRUST_SQL`.
  **Live (executed reads):**
  `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'memory_records' ORDER BY indexname;`
  `SELECT c.relname, i.indisvalid, i.indisready FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'idx_memory_records_tsv_gin';`
  `SELECT indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = 'memory_records' ORDER BY indexrelname;`
  **EXPECTED:** exactly one GIN index, `idx_memory_records_tsv_gin`, `USING gin (tsv)`,
  `indisvalid = true` and `indisready = true`; the three btree indexes still present; the GIN
  `idx_scan` quoted before and after 5 recalls.
  **FAIL if:** the index is missing, is not GIN, is over a column other than `tsv`, or is not valid.
  **Channel stated (G-538):** `EXPLAIN` is refused by the read lever, so this row does **not** claim a
  plan. At this fixture's population every row shares one `tsv`, so a sequential scan is a legitimate
  plan and a **zero** `idx_scan` delta is REPORTED, not failed — the PG-18 VIRTUAL hazard shows up
  instead as a **boot-time** `CREATE INDEX` error (S-4/S-5), which is where it is caught.

- [ ] **F-59 (R-3.2 / AC-3) — `[live]` the same query returns the same recordId SEQUENCE, and the sequence is the tie-break's.**
  **Setup (round-2 repair, ST-QA-1 — the corpus is now SEARCHABLE):**
  `-Action SeedBulk -Project qa-3143-bulk -Count 10000`. Every row shares ONE `text` ⇒ one `tsv` ⇒ a
  10 000-way rank tie, and `created_at` takes **two values by row parity** (the fixture varies it
  deterministically), so the product's `ORDER BY rank DESC, created_at DESC, record_id ASC` is decided
  by the MIDDLE key across the two groups and by `record_id ASC` inside the newest group — both
  remaining keys are live. Quote the fixture's own receipt:
  `SEEDED_BULK … created_at_buckets=2 newest=<ts> previous=<ts> tie_break=rank DESC, created_at DESC, record_id ASC`,
  and quote `SEEDED_BULK text=…` (the proof that the population is matchable; round 1's corpus was not).
  **Non-vacuity guard — FIRST, before any determinism claim:**
  `SELECT count(*) FROM memory_records WHERE project_id='qa-3143-bulk' AND deleted_at IS NULL AND trust IN ('authoritative','observation') AND tsv @@ websearch_to_tsquery('english','rtdb ingest classifier');`
  must be **≥ the limit (5)**. A **0-row** or **count < limit** population **FAILS** the row: round 1
  compared zero rows and could only call it UNVERIFIED, and a determinism claim over an empty
  population is vacuous.
  **No writes between repeats** (G-532: state the isolation).
  **Drive:** `-Action Recall -Project qa-3143-bulk -Query "rtdb ingest classifier" -Limit 5 -Repeat 5`.
  **Oracle (independent, G-520 — it reads the STORED order keys, never the product's rank expression; a
  `record_id`-only oracle would pass under a `created_at`-blind order and could not fail the middle key):**
  `SELECT record_id, created_at FROM memory_records WHERE project_id='qa-3143-bulk' AND deleted_at IS NULL AND trust IN ('authoritative','observation') AND tsv @@ websearch_to_tsquery('english','rtdb ingest classifier') ORDER BY created_at DESC, record_id ASC LIMIT 5;`
  **EXPECTED:** the five `RECALL_READ ids=` sequences are **identical**, and they equal the oracle's five
  ids in the same order; quote the oracle rows WITH their `created_at` so the middle key's participation
  is visible, and quote the non-vacuity count.
  **FAIL if:** any sequence differs, the sequence is not the oracle's order, or the population was
  vacuous (< limit rows).
  **Control (why the tie-break is failable):** all rows share one rank, so an order decided by luck over
  10 000 rows matching `(created_at DESC, record_id ASC)` is effectively impossible; a stability-only
  receipt cannot tell a correct tie-break from a stable-but-arbitrary plan.

- [ ] **F-60 (R-3.3 / AC-3) — `[structural]` no new dependency in any of the four manifests.**
  **Drive:** `git diff --stat` over `apps/opencode-plugin/package.json`,
  `apps/opencode-plugin/bun.lock`, `apps/tauri/src-tauri/Cargo.toml`,
  `apps/tauri/src-tauri/Cargo.lock`, quoting the dependency KEY SETS of the two manifests and the
  package count in each lock file.
  **EXPECTED:** identical key sets; `bun.lock` diff **EMPTY** (ST-1's `bun install` adds no package);
  identical `Cargo.lock` package count (both counts quoted).
  **FAIL if:** any dependency name is added or removed, or `bun.lock` diffs.
  **Scope stated:** the diff is over those FOUR files. This slice edits product code, so a repo-wide
  empty diff is not the claim.

- [ ] **F-61 (R-3.4 / AC-3) — `[structural]` the primary path is never trigram-ranked, and the SHIPPED statement carries ONE ranking rule (RE-CUT 2026-12-13 — the previous counting rule was unsatisfiable).**
  **Why this row was re-cut — record it: this is a ROW REPAIR, not an implementation change.** The
  previous wording counted `ts_rank_cd` occurrences over `apps/tauri/src-tauri/src/**` +
  `apps/opencode-plugin/src/**` and demanded "exactly ONE". A **correct** landing cannot satisfy that:
  the shipped `MEMORY_SEARCH_SQL` literal carries one, and `memory_store.rs`'s own `#[cfg(test)]`
  SQL-shape pins carry the rest — assertions and a message token that F-58 **requires** the pin to
  name (`the_search_statement_is_one_lexical_ranked_select` asserts the exact rank form;
  `the_search_statement_is_a_read_with_no_second_rule` asserts `sql.matches("ts_rank_cd(").count() == 1`).
  The tree even documents it in the pin's comment. The old count therefore reddened a correct
  landing. The row now measures what AC-3 actually claims — **one ranking rule inside the shipped
  statement** — with those pins excluded **by name**.
  **Scan A — the trigram vocabulary in product source, BRANCH-CONDITIONAL on AC-1's reading (RE-CUT
  2026-12-13: a legal present-branch landing adds exactly the tokens this scan banned, so a flat "0 hits"
  reddened a correct implementation — that is the reported defect this re-cut repairs; the row's SUBJECT is
  unchanged: the primary path is never trigram-ranked).** Scan
  `apps/tauri/src-tauri/src/**` + `apps/opencode-plugin/src/**` for
  `pg_trgm`, `similarity(`, `word_similarity(`, `<->`, `%>`. **Read the branch FIRST from report §8 (quote
  it), then judge:**
  - **`<->` and `%>`: 0 hits in BOTH branches** — a trigram distance operator or a similarity operator is a
    RANKING on the primary path in either world, and is never licensed.
  - **bare `similarity(`: 0 hits in BOTH branches** — the licensed form is `word_similarity`, not the
    whole-string similarity function.
  - **ABSENT branch (§8 = `INERT`):** `pg_trgm` and `word_similarity(` **0 hits** — byte-for-byte the old
    expectation, unchanged in meaning.
  - **PRESENT branch (§8 = `PRESENT` + floor met):** `pg_trgm` and `word_similarity(` hits are **confined to
    the two files the contract licenses** — `infrastructure/storage/engine.rs` (the ONE
    `CREATE EXTENSION IF NOT EXISTS pg_trgm`) and `infrastructure/storage/memory_store.rs` (`MEMORY_RESCUE_SQL`'s
    `word_similarity(` call, its `MEMORY_RESCUE_SIMILARITY_MIN` constant, and its `#[cfg(test)]` pins/comments).
    **EVERY hit must be quoted as `file:line — <the line text>` and classified `statement` / `constant` /
    `pin` / `comment`**; a hit in `apps/opencode-plugin/src/**`, in the recall/render modules, in the classifier
    crate, or in any other file is a FAIL; so is an unclassified hit.
  **FAIL if** the hit set exceeds its branch's allowance, or a quoted hit's classification does not match the
  line. **Boundary:** in BOTH branches the primary path's refusal is graded **behaviourally** by **F-80**
  (equal result set and sequence against the shipped statement for a query with ≥1 lexical row) — this scan
  is the vocabulary census, never the behavioural proof.
  **Scan B — one ranking rule inside the shipped statement, pins excluded by name:** count the literal
  `ts_rank_cd` over the SAME product source, then subtract **exactly** these, each quoted and named:
  (1) the `#[cfg(test)]` SQL-shape pin `the_search_statement_is_one_lexical_ranked_select` in
  `infrastructure/storage/memory_store.rs` — its assertion **and** its message string both name the
  rank form, which F-58 requires;
  (2) the `#[cfg(test)]` pin `the_search_statement_is_a_read_with_no_second_rule` in the same module —
  `sql.matches("ts_rank_cd(").count()`, the pin that itself proves "one rank rule, no rescue arc";
  (3) this suite's own rows (`.opencode/tests/**`), excluded **by path** — it spells the token.
  **EXPECTED:** **exactly ONE** counted occurrence, and it lies INSIDE the `MEMORY_SEARCH_SQL` literal
  (quote that line). Every excluded occurrence is quoted as `file:line — <the line text>` with its
  reason named, and the arithmetic is printed: `total − excluded = 1`, all three numbers shown.
  **FAIL if** the counted remainder is **0** (the shipped statement lost its ranking) or **≥ 2** (a
  second rank rule exists — a trigram or word-similarity arm beside the lexical one), or if an
  exclusion is taken without its `file:line` and its reason.
  **Universe + counts (G-441):** report scanned / excluded / hit for **both** scans; enumerate the
  excluded list, never summarise it.
  **Non-vacuity control (G-476):** the same predicate over `.opencode/tests/agent-memory/**` must
  **HIT** (this suite spells every one of those tokens), proving the scanner matches text at all; and
  every exclusion claimed must have its quoted line, so "excluded" cannot hide a real second rule.
  **Boundary (so the three rank rows cannot contradict):** the rank FORM's presence is F-58's
  structural leg, retrieval determinism is F-59's, and this row grades only the absence of a second
  ranking family.

- [ ] **F-62 (R-4.1 / AC-4) — `[live + seam]` the request arrives as `{"type":"memory_recall", …}` on the SHIPPED pipe, and only that tag is handled.**
  **Legs (all three, ONE receipt):**
  1. **live** — `-Action Recall -Project <A> -Query "rtdb ingest classifier"`: quote `RECALL_REQUEST`
     **including its `pipe=<name> pipe_source=<rung>` prefix** (the request reached the ENV's pipe,
     named by the manifest — not the machine-global default), `RECALL_REPLY`, plus the
     `fredo::memory::recall` diagnostic carrying the same project id.
  2. **seam** — ST-5's request-line pin runs over `memory.test.ts`'s **real named pipe** harness (the
     "C-0" block) and asserts the exact NDJSON line, including `"session_id":null` when absent.
  3. **structural** — ST-3's serde pin asserts the exact JSON of `CliCommand::MemoryRecall` (tag
     `memory_recall`, snake_case fields).
  **EXPECTED:** all three carry the same bytes; exactly ONE reply line per request.
  **FAIL if:** any leg differs in a byte, or a request produces more than one reply line.
  **Discriminating control:** a request with `"type":"memory-block"` against the same pipe returns an
  error reply and produces **no** `fredo::memory::recall` diagnostic — proving the tag is what routes
  it, not a coincidence of the payload's shape.

- [ ] **F-63 (R-4.2 / AC-4) — `[structural]` no new listener, port, socket or pipe.**
  **Drive:** census over product source for `interprocess::ListenerOptions`, `TcpListener`,
  `net.createServer`, `.listen(`; enumerate the shipped listeners and compare with the base commit.
  **EXPECTED:** the shipped set is exactly MCP `127.0.0.1:9223`, OTLP `:4317`/`:4318`, and the ONE CLI
  pipe (`socket_name()`); every count equals its base; `apps/opencode-plugin/src/**`'s
  `net.createConnection` count is 1 (the shipped client) and there is **no** `listen(` there.
  **FAIL if:** any count increases, or a new bind site appears.
  **Base named (G-550):** the commit the counts were read at goes in the receipt.

- [ ] **F-64 (R-4.3 / AC-4) — `[seam]` the pre-flight's disposition is recorded, and the route it chose is the route that ships.**
  **Drive/quote:** (a) the INSTALLED `@opencode/plugin@2.4.1` typings' `Context.tool` member — the
  registration call, its argument type and its result type, read from `node_modules`, never from a
  comment; (b) one real exchange for the NEW variant shape with its reply line and byte count; (c)
  the disposition `path` | `cli-fallback`; (d) on `cli-fallback`: the `fredo` CLI's
  `send_cli_command` carries the SAME variant on the SAME pipe, and `docs/CLI_GUIDE.md` gains the
  reachability entry.
  **EXPECTED:** all of (a)–(c) quoted; on the fallback route, (d) too.
  **FAIL if:** the disposition is absent; `path` is claimed without BOTH the signature and the
  exchange; or `cli-fallback` is recorded with an **EMPTY** `CLI_GUIDE.md` diff. The two worlds
  differ by that file — that is what makes this row discriminating rather than a narrative.
  **Owner:** ST-1.

- [ ] **F-65 (ST-1 baseline) — `[structural]` the plugin's baseline is green at the spec tip BEFORE it is cited.**
  **Drive:** in `apps/opencode-plugin`: `bun install`, `bun run typecheck`, `bun test`.
  **EXPECTED:** all green with counts quoted (N ≥ 1 each); the real-pipe transport suite
  (`memory.test.ts`, "C-0 … real named pipe") green at the spec tip; `bun.lock` **unchanged** by the
  install (F-60's reading).
  **FAIL if:** a suite is red, or a filter matched zero tests (a green exit over N=0 is not a pass).
  **First-green precondition (G-406):** if the baseline has never been green on this machine, report
  a **harness blocker** and do not cite it as evidence.

- [ ] **F-66 (NFR latency) — `[live]` recall latency, with its population.**

    | Reading | How | What it means |
    |---|---|---|
    | **Pipe round trip p95** | `-Action Recall -Project qa-3143-bulk -Query "rtdb ingest classifier" -Limit 5 -Repeat 20` → `RECALL_LATENCY … each_ms=… p95_ms=… max_ms=…` (quote the `pipe_source` too) | the path's cost against a 10 000-row **searchable** population (round-2 repair: round 1's 10 k rows could not match at all), client-observed (transport included) |
    | **Tool-span duration** | `round((end_time_ns - start_time_ns)/1e6)` from the `span_name='fredo.tool.execute'` rows whose `attributes_json LIKE '%memory_recall%'`, of the driven sessions — **not** a `duration_ms` column (it does not exist) and **not** a `fredo.tool.memory_recall` span (it does not exist either; ST-QA-3) | the same call as the host measured it |
    | **Per-call identity** | the `fredo::memory::recall` diagnostics of the same window (`rows`, `elapsed_ms`, `session_id`) | one row per call — the only channel that distinguishes recall calls from other plugin tool calls |

  **EXPECTED:** the p95 and every individual value quoted, with the population named: the project, its
  **matching** row count (from F-59's non-vacuity read), the repeats, the machine, and the tree
  condition.
  **FAIL if:** any round trip reaches the **1500 ms** end-to-end ceiling, or a round trip inside a
  stopped-cluster window needs more than **3000 ms** (2 × the bound — a retry stall).
  **The `~150 ms` figure is a budget, not a threshold** (G-271): a p95 above it is an **overrun**
  recorded with its number and its population, and the verdict says which world the reading describes.
  It is not turned into a pass/fail line the product never shipped.
  **Edge:** the first (cold) call is reported separately from the warm repeats — a cold outlier is
  data, not an exclusion; the max is quoted beside the p95.

- [ ] **F-67 (NFR fail-open) — `[seam + live]` no infrastructure fault ever throws or surfaces a tool failure.**
  **Seam:** ST-5's failure matrix over the real-pipe harness — ALL TEN branches: connect throw, socket
  `error`, socket `timeout`, timer expiry, unparseable JSON, `ok !== true`, missing `data`, unknown
  state token, `Present` with zero rows, and a reply past the shipped 64 KiB ceiling. Each must
  resolve the frozen `{state:"Unreachable", rows:[], count:0}`.
  **Live:** F-55's session continues after the store goes away, and no error surfaces anywhere.
  **EXPECTED:** ten green branch pins (count them in the receipt) and a continuing session.
  **FAIL if:** any branch throws, rejects, or returns a failure.
  **Control:** replace one branch's `catch` with a rethrow and quote THAT branch's pin going red — a
  matrix whose branches all pass with the guard removed is measuring nothing.

- [ ] **F-68 (NFR read-only) — `[structural + live]` nothing is written, and the counters prove it.**
  **Structural:** no `INSERT`/`UPDATE`/`DELETE` in `memory_recall.rs` or the search helper; every read
  inside `begin_read_only`; the only DDL is the idempotent `CREATE INDEX IF NOT EXISTS` in the boot
  initializer.
  **Live:** before →
  `SELECT relname, n_tup_ins, n_tup_upd, n_tup_del FROM pg_stat_user_tables WHERE relname IN ('memory_records','memory_tombstones') ORDER BY relname;`
  → `-Action Recall … -Repeat 20` → the same query.
  **EXPECTED:** **delta 0** on all six counters; both rows present in both snapshots.
  **FAIL if:** any delta is non-zero.
  **Instrument non-vacuity control (G-469):** a `-Action Seed -Project qa-3143-probe` between two
  snapshots **must** move `n_tup_ins`. A counter that never moves cannot prove anything.

- [ ] **F-69 (NFR no new process / native dependency / model) — `[structural + disclosed corroboration]`.**
  **Structural:** `.opencode/scripts/payload-manifest.json` diff **EMPTY**; no `std::process`,
  `Command::new`, `reqwest`/`ureq`/`std::net`, and no model/embedding symbol on the recall path (scan
  the recall module + the search helper, quote scanned/hit counts); the plugin's dependency set
  unchanged (F-60); no model file downloaded.
  **Live corroboration (only if the executor holds a process-list grant):** the app's process set
  before and after a recall drive is identical — quote both lists.
  **FAIL if:** the manifest diff is non-empty, or a spawn/network/model symbol appears on the path.
  **Disclosed substitution:** without a process-list grant this row states the structural leg
  **alone**, says so in the verdict, and claims no process reading (G-583: never claim a path that
  was not walked).

- [ ] **F-70 (ST-2 pins) — `[structural]` the DDL's exact index set moved with the new index.**
  **Drive:** read `PG_MEMORY_DDL` and its two pins; run the count test.
  **EXPECTED:** the name loop includes `idx_memory_records_tsv_gin`; the count pin reads **4** (quote
  the old 3 and the new 4); the `IF NOT EXISTS` idempotency pin green;
  `register_slice3_pg_schema_inits` cardinality unchanged; a second boot adds nothing and errors on
  nothing.
  **FAIL if:** a pin still asserts 3, or the name loop omits the name.
  **Population (G-590):** the two pins AT `PG_MEMORY_DDL` are the index set's ONLY consumers — no
  module re-derives it. Quote each assertion's text; adding a fifth index without moving the pin must
  redden it.
  **Owner:** ST-2.

- [ ] **F-71 (ST-3 diagnostics) — `[structural + live]` the diagnostic carries the named fields and never the text.**
  **Drive:** a recall whose `-Query` carries a marker, e.g.
  `-Query "RECALL-MARK-<rnd> rtdb ingest classifier"`; quote `RECALL_REQUEST` (the marker IS in
  flight); then
  `SELECT count(*) FROM telemetry_logs WHERE target='fredo::memory::recall' AND attributes_json LIKE '%RECALL-MARK-<rnd>%';`
  and a whole-table read for the same marker; plus the field read from the diagnostic query above.
  **EXPECTED:** 0 rows carry the marker anywhere; the diagnostic carries `state`, `rows`,
  `query_chars`, `project_id`, `session_id`, `elapsed_ms` (and `reason` only for `Unestablished`).
  **FAIL if:** the marker appears in any log, or the diagnostic omits a named field.
  **Non-vacuity control:** the marker appears in the request line the client sent — so the zero is a
  reading about a marker that was genuinely in flight.
  **Owner:** ST-3.

- [ ] **F-72 (ST-4 toggle) — `[structural + live]` the registered default is `"false"` BY OPERATOR DECISION, and the toggle is proved in BOTH directions with no production behaviour change.**
  **The decision this row encodes — do not "finish" it.** The default is off **by operator decision
  pending a design review**, not because the flip is unfinished work. Two readings are therefore
  wrong and this row says so in those words: a tester who reads `"false"` as a missing change, and a
  verdict that asks for `"true"`.
  **Structural (committed source, quoted verbatim):**
  (a) `lib.rs:638` registers `MEMORY_ENABLED_KEY` with the literal `"false"` —
  `store_ref.register_default(MEMORY_ENABLED_KEY, "false");` — and **exactly one** such registration
  exists. This is ASSERTED, not eyeballed: the pin `the_registered_default_is_off_by_operator_decision`
  (`memory_read.rs:916`) reads `lib.rs`'s own source through `include_str!`, anchors on the call and
  its key argument, and asserts the ONE registration line carries `"false"` and not `"true"`; its
  message must name the operator decision — quote that message — and its non-vacuity control builds a
  flipped registration from parts and requires the predicate to go RED on it. **FAIL if** the
  registered value is anything but `"false"`, if a second `memory.enabled` registration exists, or if
  that pin is absent/red (a **deliverable gap naming ST-4**, never a tester hand-write).
  (b) the comment block above that call (`lib.rs:630-637`) records the decision — registered OFF
  **by operator decision pending a design review**, "not as unfinished work", with an explicit
  *"DO NOT \"finish\" this as a tidy-up"* — rather than describing the flip as owed work the next
  reader should complete. Quote it. **FAIL if** the source advertises the flip as pending work with
  no decision attached.
  (c) the `memory_enabled` doc comment (`memory_read.rs:211-220`, `pub fn memory_enabled`) still
  carries the sentence *"The setting itself is on only for `"true"`; the registered default is
  `"false"` — off by operator decision pending a design review (Spec #3448 ST-4), never an
  unfinished flip"* — the resolver's own doc is TRUE and must stay **byte-identical** (R-28 names
  the ONE hunk in that file this slice may move, and this is not it). Cite the SYMBOL
  (`memory_enabled`'s doc), never a line pair: this doc moved once already.
  **Unit pins (ST-4's, in `memory_read.rs`'s `#[cfg(test)]`; run `cargo test --locked --lib` and
  quote `running N tests` / `N passed` with N ≥ 1, plus each pin's name):**
  `the_registered_default_is_off_by_operator_decision` (`:916`) — (a) above, with its control;
  `an_absent_persisted_setting_is_fail_closed_off` (`:953`) — `setting_is_on(None)`, `Some("")`,
  `Some("   ")`, `Some("false")` and `Some("1")` all **false**, `Some(" TRUE ")` **true**;
  `the_toggle_answers_off_only_when_it_is_off_and_never_as_absent` (`:982-1067`) — no override +
  no setting → `Off` **and** `Off ≠ Absent` (both the variant and `as_str()` differ); setting
  `Some("true")` → NOT off (an unresolved scope stops at `Unestablished`, a real scope ENTERS the
  read path); setting `Some("false")` → `Off`; `FREDO_MEMORY_ENABLED=1` with the setting off → not
  off; `=0` with the setting on → `Off`; a blank override falls through to the setting.
  **FAIL if** a named pin is absent (**deliverable gap naming ST-4**, never hand-written by the
  tester), red, or if the green exit came from a filter that matched zero tests.
  **Live — the boots are ordered so the UNSET reading costs ONE restart (round-2 repair, ST-QA-4b);
  start from the round's `=1` env, `-Action Recall -Project <A> -Query "rtdb ingest classifier"` where
  A's corpus holds `rtdb-ingest-classifier`:**
  (i) **the UNSET boot — MANDATORY, and it is the reading that proves the REGISTERED default governs**
  (both override boots short-circuit the persisted/default path, so neither can prove it):
  `dev-env.ps1 -Action Restart -Spec 3448 -EnvId spec3448 -EnvSlot <n> -RequireIsolation` with **no
  `-EnvVar`** — `Restart` re-invokes `Up` and forwards the env forms, so one cycle is all it costs.
  Then `-Action Recall -Project <A> -Query "rtdb ingest classifier"` → `state:"Unestablished"` with
  `reason:"off"`; quote the reply line. **Not** `Absent` and **not** `Present`: `off` says memory was
  never established, `Absent` says the store was consulted and matched nothing, and conflating the two
  is the defect this row exists to catch. The block path in the same window answers `state:"Off"` with
  **no** `block` key. Quote both.
  (ii) **the same cycle's restore:** `dev-env.ps1 -Action Restart … -EnvVar "FREDO_MEMORY_ENABLED=1"` →
  the same call answers a READ state, `Present` (A's corpus matches) or `Absent` (it does not), and
  **never** `Unestablished{off}`; the block path renders `state=Present` with a `block` key. Quote both.
  (iii) `-EnvVar "FREDO_MEMORY_ENABLED=0"` → `Unestablished{reason:"off"}` again. **This reading may be
  quoted from F-57's `off` arm** (the round drives a `=0` boot anyway), so it need not cost a boot of
  its own; if no `=0` boot was taken this round, take one rather than claiming it.
  **Plan the restarts around the live Terminal rows:** each restart ends the open Terminal session, so
  take F-72's (i)/(ii) after the Terminal-dependent rows (or re-open the session and say so).
  **EXPECTED:** (i) and (iii) agree with each other and with the registered default; (ii) differs
  from both; every reading came from the SHIPPED pipe, never a hand-built payload.
  **FAIL if:** the UNSET boot is not off, or is disclosed as "not taken" instead of driven (that is
  what left round 1's clause open); the off answer is rendered as `Absent` (or as a `Present` with
  zero rows); `=1` still returns the off answer; or `=0` returns a read state.
  **Disclosure, so the override clause is not overstated (G-583):** no shipped surface writes a
  persisted `memory.enabled = "true"` in this slice — the settings UI is M3 and `telemetry-query`
  refuses DML — so the *setting ON + `FREDO_MEMORY_ENABLED=0` → off* half of "the override beats the
  setting in both directions" is graded by the pin
  `the_toggle_answers_off_only_when_it_is_off_and_never_as_absent` (`memory_read.rs:982-1067`), which
  drives `memory_enabled`/`render_memory_block` with `Some("true")`/`Some("false")` directly, not by a
  live boot. Record that rather than claiming a live reading; the live half grades *default-off +
  `=1` → on* and *default-off + `=0` → off*.
  **Preservation, quoted so nobody "fixes" it:** an absent/unreadable persisted value is still
  fail-closed OFF (`setting_is_on(None) == false`), and this slice changes neither that rule nor the
  registered default. The four-state contract is untouched: off is `Unestablished{reason:"off"}`,
  its sibling is `Unestablished{reason:"scope"}`, `Absent` means the store was consulted and matched
  nothing, and **no fifth state token is introduced** (F-57).
  **Owner:** ST-4.

- [ ] **F-73 (ST-5 registration) — `[structural]` a failed tool registration never fails `setup`.**
  **Drive:** ST-5's unit pin in `memory.test.ts`: a fake context whose `tool` member throws.
  **EXPECTED:** `setup` resolves; exactly ONE `pluginLog("warn", …)` is emitted; the context hook is
  still registered; the existing plugin suites stay green.
  **FAIL if:** `setup` rejects, the hook is skipped, or the pin cannot redden — mutation: remove the
  `try/catch` and quote the pin going red.
  **Marked non-AC:** there is no in-session induction seam for this branch; it is a unit pin (G-300),
  not a live behaviour.

- [ ] **F-74 (ST-6 docs) — `[structural]` the docs move with the change, the retired value is RE-CUT, not annotated, and the HELD default is documented as a DECISION.**
  **Drive:** the merged diff plus quoted sentences from `docs/ARCHITECTURE.md` (the `CliCommand`
  block, the dispatch stanza, the tool-surface row, the read-path paragraph) and
  `docs/CLI_GUIDE.md`; the four research rows `research/39:88`, `research/39:166`,
  `research/41:102`, `research/41:192`.
  **EXPECTED (each sentence quoted, polarity judged, tagged `[NEW]`/`[RETAINED]`/`[GUARD]`):** the
  variant and its internal-only / not-user-reachable statement; the four states; the GIN index; the
  `{'authoritative','observation'}` allowlist; and the `memory.enabled` default documented as
  **`"false"` BY OPERATOR DECISION, PENDING A DESIGN REVIEW** — the doc must say the default is off
  *because it was decided*, never that it is `"true"`, never that the flip is unfinished work the
  next reader should complete, and never with the decision left unstated; `docs/CLI_GUIDE.md` diff
  **EMPTY** on the primary route; the `quarantined` sentences **rewritten in place** (no appended
  note beside the old value).
  **FAIL if:** the default sentence reads `"true"`; or it reads `"false"` **without** the operator
  decision / design review named (then the docs invite the tidy-up the decision forbids); or it
  presents the default as temporary unfinished work rather than a decision; or the old
  `trust <> 'quarantined'` clause survives in any of the four rows (prove it with a quoted presence
  read, not an absence assertion), or a `CLI_GUIDE.md` entry appears on the primary route.
  **Carrier of `valid_to`:** the re-cut sentence must say `valid_to` is deliberately unfiltered (M1
  never populates it; supersession is M6), so the doc and the query cannot disagree.
  **Owner:** ST-6.

- [ ] **F-75 (regression) — `[structural]` the invariants this slice must not break.**
  Run `regression.md` **R-25 … R-32** in full and quote each verdict.
  **EXPECTED:** the M1 store's read semantics, the eight-variant IPC surface with **every**
  pre-existing serialization pin unmodified (quote the run's counts), the three btree memory indexes +
  the `CHECK` domains, the block path's five states and its 250 ms budget **with its `"false"`
  default sentence byte-identical (R-28)**, the classifier crate with no diff, the plugin's one pipe
  client, **the registered `memory.enabled` default still `"false"` and the absent-value rule still
  fail-closed (R-32)**, and build hygiene — all green.
  **FAIL if:** any invariant red or any named surface edited. A red M1/M2a pin is a **regression**, not
  a discovery.

## Pass / fail criteria — M2b

- **A FAIL records the command, its full output and the tree condition** (the spec-tip served tree
  with the env up; the same with the cluster stopped; or the committed source read at a named
  commit). A row that could not run is **`UNVERIFIED` with its reason**; a row whose carrier ST has
  not landed is a **deliverable gap naming that ST**.
- **The gate's live receipt** is a real `telemetry_spans` query **and** its result — the
  `fredo.tool.memory_recall` span and/or the session span — quoted in the posted `## Tests Runs`.
  `telemetry_logs` is the second channel; the pipe reply is the third and is the ONLY channel inside
  a stopped-cluster window. A verdict carrying only source reads or only exit statuses is a **FALSE
  PASS** for this policy.
- **Live-evidence rows:** F-47, F-48, F-49, F-50, F-52, F-53, F-55, F-56, F-57, F-59, F-62, F-66,
  F-67, F-68, F-71, F-72. A static-only PASS on any of these is a **FALSE PASS**.
- **Disclosed substitutions, pre-authorized — record verbatim when used:**
  `F-52 unverified — opencode not resolvable; the pipe-level retriever rows stand in for the
  retriever, not for AC-2` and `F-69 structural leg only — no process-list grant`. Neither is a pass.
- **Suite-level:** PASS requires F-47 … F-75 green (or UNVERIFIED with its reason and its owner), the
  live rows above carrying live evidence, F-62's three legs on the same bytes, and F-75's
  R-25 … R-32 all green — **including R-32's held default**, because a landed flip is a scope
  violation, not a tidy-up. **A pass by substitution** — a hand-built payload, a restarted app standing
  in for "no restart", a pipe call standing in for AC-2's session call, a stability-only determinism
  receipt, or a second search implementation — is a **FALSE PASS** and is reported as a defect.

---

# M3 — the evaluation slice (issue #3449): cases F-76…F-94

The evaluation slice ships **one frozen query set, one committed harness and one report**, plus one bounded
rescue behind a zero-result lexical query **if and only if** its pre-flight reading licenses it. Its
deliverable is a READING, so every row below is written against the pre-registered arm set of the plan's
contract §5: the tester never chooses an arm, it DERIVES one from the round's own counts and compares it with
the arm the report records.

> **Row ids are PROVISIONAL (G-549).** They continue this suite's tail at `F-75`, read on the served tree
> `maint/3448` `3cd6651`. Re-read the tail before executing — a spec landing on `main` in between can extend
> it, and the ids are then re-stamped, not re-used.
>
> **Tree conditions used below:** *harness* = `apps/tauri/src-tauri/tests/memory_eval.rs` running its own
> embedded cluster (`cargo test --locked --test memory_eval -- --ignored --nocapture`, workdir
> `apps/tauri/src-tauri`, or the same run from the repo root with `--manifest-path
> apps/tauri/src-tauri/Cargo.toml` — both are `cargo test*`; **never** a `;`/`&&` chain, which the compound
> family denies); *env* = the controlled window opened with
> `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3449 -EnvId spec3449 -EnvSlot <n>
> -RequireIsolation -EnvVar "FREDO_MEMORY_ENABLED=1"`, ports read from
> `.opencode/tmp/envs/spec3449/manifest.json` and never guessed; *source* = the committed tree at the verdict's
> stated commit.
>
> **`W`** is the measured window `[t0, t1)` and **`CAL`** the calibration window, which must be disjoint from
> it (F-87). **Two retained rows are RE-CUT branch-conditional by this slice and must be read that way:**
> `regression.md` **R-21** (the `CREATE EXTENSION` prohibition) and this file's **F-61 Scan A** — in the
> present branch each permits exactly what AC-1 licenses and nothing more; in the absent branch each keeps its
> original prohibition, unchanged in meaning.

- [ ] **F-76 (R-1.1 / AC-1, ST-2) — `[live]` the two pre-flight readings exist, carry their sample counts,
  and the shipped branch is the one they selected.**
  **Drive:** read the POSTED `## Developer ST-2 — verification` and the report's §7; re-run the availability
  query yourself against the env's cluster —
  `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm'" -Manifest .opencode/tmp/envs/spec3449/manifest.json -Format json`
  — and quote the harness's own in-process reading of the same query from the `MEMORY-EVAL` block.
  **EXPECTED:** both readings quoted (the developer's record AND §7), each with the runtime pin `=18.6.0`, the
  store identity the reading came from (`db@port` for the wrapper leg, `own embedded server` for the harness
  leg), R1's returned row count, and the p95 with its `R` (and `R < 30` printing `insufficient samples (n=<R>)`
  rather than a number); the code shipped matches the reading — a statement present on a present-and-under-floor
  reading, or no statement on a zero-row/over-floor reading.
  **FAIL if** either reading is absent, any number carries no `n`, the two legs are collapsed into one quote, or
  the shipped branch contradicts the reading. **Control (G-476):** the defect world records the reading *after*
  the code and reports it as the decision — the discriminator is that the reading and the DDL agree AND the
  verification record names the pre-implementation tree it read.
  **Owner:** ST-2.

- [ ] **F-77 (R-1.2 / AC-1, ST-2 — PRESENT BRANCH) — `[structural + live]` exactly ONE extension statement,
  first in `PG_MEMORY_DDL`, nowhere else, and no trigram index.**
  **Drive:** read `infrastructure/storage/engine.rs:616` (`PG_MEMORY_DDL`); run
  `git diff origin/main -- apps/tauri/src-tauri/src/infrastructure/storage/engine.rs`; run
  `cargo test --locked --lib engine` and quote the DDL pins by name; then boot the env a SECOND time on the same
  cluster (`dev-env.ps1 -Action Down` then `-Action Up` with the same `-EnvId`) and read the app's startup state.
  **EXPECTED:** one `CREATE EXTENSION IF NOT EXISTS pg_trgm` as the const's FIRST statement; the index name loop
  still lists exactly `idx_memory_records_project` / `_scope` / `_content` / `_tsv_gin`; a drift pin asserts the
  extension statement's count is 1 **and** its position is first; `pg_memory_ddl_is_idempotent_by_construction`
  still reads 2 tables / 4 index statements; the second boot is a clean no-op (no new table/index, memory schema
  init green); §8 states `PRESENT` with the p95 and its `n`.
  **FAIL if** there are 0 or ≥2 extension statements, one outside `PG_MEMORY_DDL`, a fifth index, a missing pin,
  or a pin that cannot redden — mutation: delete `IF NOT EXISTS` (or append a second statement) and quote the
  red. Edge cases: quoted spelling `"pg_trgm"`; the statement placed after the tables, so a failing extension
  leaves a partial schema; a bootstrap role that is not a superuser.
  **Owner:** ST-2.

- [ ] **F-78 (R-1.3 / AC-1, ST-2 — PRESENT BRANCH) — `[live]` the rescue fires ONLY after a zero-result
  lexical query, and is bounded.**
  **Drive:** quote the harness's per-query precondition assertion for its 100 zero-result queries (each asserted
  to return 0 rows from `MEMORY_SEARCH_SQL` before the rescue runs); then for a query the corpus DOES match, read
  `recall_memory`'s payload; census the rescue's call sites.
  **EXPECTED:** rescue rows appear only for the zero-result set, at most the caller's `limit`, in the statement's
  total order (`score DESC, created_at DESC, record_id ASC`); `MEMORY_RESCUE_SIMILARITY_MIN = 0.35` is ONE named
  constant; the rescue is reachable from exactly ONE product call site (`memory_recall.rs:348`); the printed
  precondition line reads `100/100`.
  **FAIL if** the rescue contributes to a non-empty lexical result, more than `limit` rows return, a second call
  site exists, or the zero-row precondition is ASSERTED rather than executed (quote the assertion line — an
  unexecuted precondition is the row's own defect). Edge cases: an empty `tsquery` (stop-word query) is still a
  zero-result lexical query; `limit` at 1 and at 20; a corpus where many rows clear 0.35 (the limit still binds).
  **Owner:** ST-2.

- [ ] **F-79 (R-1.4 / AC-1, ST-2 — ABSENT BRANCH) — `[structural + live]` INERT is recorded, names the missing
  capability and the lever, and the rescue is absent from the code.**
  **Drive:** read report §8; scan product source for `pg_trgm`, `word_similarity(`, `MEMORY_RESCUE` with
  scanned/excluded/hit counts; read `docs/ARCHITECTURE.md:164`.
  **EXPECTED:** §8 states **INERT** and names the missing capability with the reading that selected it —
  `pg_available_extensions returned 0 rows for pg_trgm on the pinned 18.6.0 distribution`, **or** `the rescue
  p95 exceeded the 150 ms floor at n=<R>, measured <x> ms` — plus what would make it live (a future availability
  reading licensing `CREATE EXTENSION`; over-floor ⇒ `research/36` §3.2's separate `words` table with
  `GIN (word gin_trgm_ops)`); product source carries 0 rescue statements and 0 call sites; `ARCHITECTURE.md:164`
  byte-unchanged.
  **FAIL if** §8 says "not used" / "skipped" / "not available" without naming the capability AND the lever, a
  rescue statement exists, or INERT is recorded while the extension is present and under the floor (both halves
  must match the reading). Edge cases: present-but-over-floor (both disjuncts named, only the measured one
  stated); the availability query ERRORING rather than returning zero rows — that is an instrument reading, not
  an absence, and it is recorded as such (F-86's UNMEASURABLE-INSTRUMENT), never as INERT.
  **Owner:** ST-2.

- [ ] **F-80 (R-1.5 / AC-1, both branches) — `[live]` THE REFUSAL OF TRIGRAM RANKING: a query with ≥1 lexical
  row returns the shipped statement's own set and order.**
  **Drive:** for a query with ≥1 lexical row, compare `recall_memory`'s returned `recordId` sequence against
  executing `MEMORY_SEARCH_SQL` itself with the same bound params over the same corpus; then the census leg
  = **F-61 Scan A** under this slice's branch-conditional re-cut.
  **EXPECTED:** the two sequences identical element-for-element, and no `word_similarity` score reaching a
  caller on a lexical hit; the census reports its hits per branch with scanned/excluded/hit counts and each
  excluded path enumerated by `file:line` with a reason.
  **FAIL if** any positive query's sequence differs, the comparison runs against a re-typed copy of the SQL
  instead of the shipped statement object (`MEMORY_SEARCH_SQL` is `pub` — a copy measures the text you wrote),
  or a similarity score surfaces on a non-empty result. **Mutation that must redden:** rank the primary path by
  `word_similarity` (or run the rescue before the lexical query) and quote F-80 and F-61 going red together —
  the two rows grade the same clause from the behavioural side and the vocabulary side, and a mutation that
  reddens only one means the other is not measuring it. Edge cases: a rank-tied corpus (the 10,000-row project
  shares one `tsv`, so every match ties and the tie-break is what the order asserts); a hit count exactly equal
  to the limit.
  **Owner:** ST-2 (the code) + QA (the row).

- [ ] **F-81 (R-1.6 / AC-1 — THE CARRIED COMPLEX SCENARIO) — `[live]` no rescue, no silent no-op, no startup
  failure, in the world the reading selected.**
  **Drive:** in the selected branch, run a query the corpus does NOT match through `recall_memory` and read §8;
  in the present branch, instead record `NOT-APPLICABLE-BY-BRANCH` and quote the availability reading that
  removed the scenario's Given.
  **EXPECTED (absent branch):** `Absent` with `rows: []`; no rescue query executes; the lexical result stands
  unchanged; §8 records INERT naming the missing capability; the memory schema initializer is green with **no
  startup failure, no retry stall** (one call, one attempt, inside its bound) and **no error surface** (no tool
  failure, no dialog, no placeholder).
  **FAIL if** the absent branch is not graded when the reading selected it; a startup failure, a second attempt
  for one call, or an error surface appears in it; **or the present branch's reading is scored as a PASS** —
  the scenario's `Then` clauses are false by design where the rescue ships, so scoring them green would be a
  fabricated result. In the present branch the surviving clause is F-77's second-boot no-op.
  **Owner:** ST-2.

- [ ] **F-82 (R-2.1 / AC-2, ST-3) — `[structural]` the frozen query set exists, is exactly 100, is
  hand-labelled, and its hash recomputes.**
  **Drive:** read `.opencode/tests/agent-memory/fixtures/memory-eval-queries.json`; recompute `content_sha256`
  by the procedure `meta` names (canonical JSON with that field removed) and compare with the recorded value;
  `Get-FileHash` the file at the run and again at the verdict; count `queries[]` and `corpus[]`.
  **EXPECTED:** `schema` = `fredo.memory-eval.queries/1`; **exactly 100** queries, each with `label_note` and
  `relevant_record_ids`; `corpus[]` ≤ 200 rows each carrying `text_sha256`; `meta.label_method` = `hand`;
  `meta.frame_source` ∈ {`F1`,`F2`} with `meta.frame_qualifying_rows ≥ 100`; `meta.derived_from_commit` a
  40-hex sha; the recomputed hash equals the recorded one; the file hash is identical at the run and at the
  verdict (never regenerated).
  **FAIL if** the count is 99 or 101, a query lacks `label_note`, `label_method` is anything but `hand`, the hash
  does not recompute, or the hash differs between the run and the verdict. Edge cases: the frame yields < 100
  qualifying rows ⇒ **the file SHALL NOT exist** and the arm
  `unmeasurable at n=<n> qualifying prompts (frame F1/F2: <the predicate that excluded the other frame>)` is
  published and the round BLOCKS to the Product Owner — never a padded or synthetic set; `relevant_record_ids`
  equal to the lexical top-10 for ≥95 of 100 queries is a mechanical derivative (quote the overlap count and
  fail the hand-label clause).
  **Owner:** ST-3.

- [ ] **F-83 (R-2.2 / AC-2, ST-1 + ST-3) — `[live]` five baselines, one block, each with Recall@10, MRR and
  its `n`.**
  **Drive:** quote the `MEMORY-EVAL-BEGIN … MEMORY-EVAL-END` table from the harness run and report §3.
  **EXPECTED:** for each of `none`, `full`, `recency`, `lexical`, `random_write`: Recall@10 **and** MRR, each
  with the `n` it was averaged over; `lexical` produced by executing `MEMORY_SEARCH_SQL` itself; `none` (0 rows /
  0 tokens) and `full` (Recall@10 = 1.0 by construction) declared **CONTROLS**, `full`'s only result being its
  token cost; `random_write`'s seed printed; tokens/turn from the shipped `estimate_tokens` (`ceil(chars/2)`).
  **FAIL if** any baseline lacks a number or its `n`, `lexical` is a re-typed copy of the SQL, a control is
  reported as a result, or a merged "overall" figure replaces the per-baseline column. Edge cases: a baseline
  with `n = 0` (no query has a labelled positive ⇒ `insufficient samples (n=0)`, never `0.000`); a query with no
  relevant record excluded from the average **and counted**; a `full` corpus under the token budget.
  **Owner:** ST-1 (the numbers) / ST-3 (the transcription).

- [ ] **F-84 (R-2.3 / AC-2, ST-3 + the testing round) — `[live + structural]` §1 is the FIRST section of the
  report and it is FILLED.**
  **Drive:** read `.opencode/tests/agent-memory/measurements/3449-report.md` top to bottom and quote §1's seven
  lines.
  **EXPECTED:** §1 is the first numbered section and every field is filled in the testing round — population
  (sessions with spans / with agent rows / with both), window (two RFC3339), the toggle line
  (`FREDO_MEMORY_ENABLED=1`, default false), `calls`, `calls per session`, `k/<n>` with its fraction, the arm,
  and the control line; no retrieval score appears anywhere before §1.
  **FAIL if** **any placeholder (`<…>`) survives in §1 — a report left as headings is a FAIL of R-2.3** — §1 is
  not first, a §1 number appears with no population and window, or the developer pre-filled §1 with a number
  (contract §2 assigns §1 to the testing round).
  **Owner:** ST-3 (the scaffold) / the testing round (the fill).

- [ ] **F-85 (R-2.4 / AC-2, the testing round) — `[live]` the population identity CLOSES, and the spans-only
  session is counted, not dropped.**
  **Drive:** run Q-S1 from the plan's contract §5 verbatim through the read lever against the env's
  cluster (`-Manifest .opencode/tmp/envs/spec3449/manifest.json -Format json`), and quote both the query text
  and the result, with the store identity the same section requires.
  **EXPECTED:** the three counts, with `sessions_with_spans = spans_only + sessions_with_both` printed as
  arithmetic from those numbers; every session counted from the spans it has, a spans-only session named by id
  and present in the denominator; the `agent_session_rows` coverage printed beside; the store identity and the
  `[t0, t1)` nanosecond bounds quoted.
  **FAIL if** a session with spans is missing from the denominator, the identity does not close on the printed
  numbers, the denominator is a count over diagnostic rows instead of sessions, or the population is asserted
  without its query. Edge cases: every session also has an agent row (`spans_only = 0` — the identity still
  prints); a session whose `agent_session_rows.started_at_ns` differs from its spans' start; a window whose
  absence is really an empty query range. **This row's `telemetry_spans` result is the round's mandatory live
  receipt** — a verdict without it is a false PASS for this plan's policy.
  **Owner:** the testing round.

- [ ] **F-86 (R-2.5 / AC-2, the testing round) — `[live]` the ARM is the reading's: P1–P3 and the four arms
  derived, then compared with the arm §1 records.**
  **Drive:** evaluate P1 (Q-S3: `render_records ≥ 1` **and** `render_with_session ≥ 1`), P2 (`CAL` yields ≥1
  recall row), P3 (the env manifest records the app up across `W`), then the four arms' predicates from Q-S1 /
  Q-S2; quote each result; then read §1's arm line.
  **EXPECTED:** the arm DERIVED equals the arm RECORDED, and the printed string is that arm's own —
  `unmeasurable at n=0: the window contains no session`, `unmeasurable at n=<n> sessions` (+ the raw counts),
  `0 calls over <n> sessions (0.000 calls/session; 0/<n> sessions with ≥1 call)`, or the measured line with
  `unattributed_calls`.
  **FAIL if** a failed precondition still yields a measured rate (a blind instrument and an unused tool print the
  same number — the arm is `UNMEASURABLE-INSTRUMENT` regardless of the numerator), the recorded arm is one the
  reading does not support, two arms are satisfied at once, or a headline reads "0%"/"not used" outside the
  `NULL-RESULT`-with-control shape. Edge cases: a large numerator with a failed precondition; `calls = 0` at 4
  sessions (UNMEASURABLE-SAMPLE, not a zero result); `calls = 0` with P2 unproven (a zero that is not a usage
  zero).
  **Owner:** the testing round.

- [ ] **F-87 (§5 control — P2, the testing round) — `[live]` the calibration ENV proves the chain, and it is
  a separate cluster the measured queries cannot reach.**
  **Drive:** open the calibration env with the same lever and its own id/slot —
  `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3449 -EnvId spec3449-cal -EnvSlot <n>
  -RequireIsolation -EnvVar "FREDO_MEMORY_ENABLED=1"` (ports from
  `.opencode/tmp/envs/spec3449-cal/manifest.json`) — then drive ONE scripted session whose prompt names the AREA
  and never the tool (the #3448 shape, F-52/`:1008-1020`):
  `Copy-Item .opencode/tests/opencode-plugin/scripts/run-external-session.ps1 .opencode/tmp/3449/` then
  `… -Prompt "<an area question>" -OtlpEndpoint "http://127.0.0.1:<ports.otlpGrpc>" -OutDir .opencode/tmp/3449/e2e
  -WorkDir .opencode/tmp/3449/e2e/cal -InitRepo`; run Q-S2 **read from the calibration env's own store** (its
  own `-Manifest`), then Q-S1 and Q-S2 in the measured env; quote each env's session-id list with its `-EnvId`
  and port.
  **EXPECTED:** ≥1 `fredo::memory::recall` row attributed to the calibration session, read from the calibration
  env's store; the two envs' session-id sets DISJOINT, each quoted from its own cluster — a physical separation
  (two data dirs, two postmasters, two stores), so no flush-ordering or by-id exclusion proof is owed; `CAL`'s
  `-EnvId` and port recorded and never folded into `sessions`, `calls` or `k`; the pipe-level latency series
  (`memory-seed.ps1 -Action Recall -Project qa-3143-bulk -Query "<q>" -Repeat 20`), if taken, also in `CAL`.
  **FAIL if** `CAL`'s rows are read from the MEASURED env's store (then the control is not disjoint and no zero
  may be published), the two session sets are not quoted per env, `CAL`'s numbers appear in `sessions`/`calls`/`k`,
  or `CAL` yields 0 recall rows and a zero is still published as `NULL-RESULT` (then P2 failed ⇒
  `UNMEASURABLE-INSTRUMENT`). **Construction now FIXED by contract §5:** the calibration runs in its own env
  (`-EnvId spec3449-cal`, own slot, own cluster, own store) and P2 names that same construction — the earlier
  same-env reading, where `[t0, t1)` started at the env's boot and the calibration session landed inside `W`,
  is the defect this row's construction removes. Nothing in this row restricts the arm table, the floors or any
  measured number.
  **Owner:** the testing round.

- [ ] **F-88 (§5 floor, the testing round) — `[live]` a rate only at ≥10 sessions; below it the count is
  published and the rate is not.**
  **Drive:** apply the floor to the counts Q-S1/Q-S2 returned.
  **EXPECTED:** at `sessions ≥ 10` a rate is published with its `n`; at `1 ≤ sessions ≤ 9` the string is
  `unmeasurable at n=<n> sessions` **plus** `calls=<c>` and `sessions_with_a_call=<k>`, and NEVER a rate; at
  `sessions = 0` the `UNMEASURABLE-POPULATION` string.
  **FAIL if** a rate is derived below 10 sessions (e.g. `1/4 = 25%`), the raw counts are omitted, or "not used"
  appears below the floor. Edge cases: exactly 10 sessions (the floor is inclusive); 9 sessions carrying 30 calls
  (still unmeasurable — the raw counts carry the information); a rate whose `n` is the session count and whose
  numerator is a call count.
  **Owner:** the testing round.

- [ ] **F-89 (§5 substitution + §10, ST-3 + the testing round) — `[live + structural]` the substitution is
  VISIBLE and no rate is span-derived.**
  **Drive:** read §1, §2 and §10 of the report; run the blind-channel reading on `telemetry_spans` for the driven
  plugin tool —
  `SELECT count(*) AS spans, count(DISTINCT attributes_json::jsonb ->> 'session.id') AS sessions FROM telemetry_spans WHERE attributes_json LIKE '%gen_ai.tool.name%execute%'`
  — and quote the result with the session id it covers.
  **EXPECTED:** §1 states the numerator's source (`telemetry_logs`, `target = 'fredo::memory::recall'`, one row
  per call) and prints the substitution sentence plus the four blind spots beside the number; §10 lists
  `no share-of-tool-calls denominator built from gen_ai.tool.name` and `no tool_use_rows.tool_name rate` as
  REFUSED; the blind-channel reading is quoted, proving the span channel cannot supply the denominator.
  **FAIL if** any figure reads as span-derived (a "share of tool calls", an `execute`-counted rate), the
  blind-channel reading is absent, or a `gen_ai.tool.name`/`tool_use_rows.tool_name` denominator appears anywhere
  in the report. Edge cases: a diagnostic row whose `session_id` attribute is empty (counted in `calls`, excluded
  from `k` — `unattributed_calls` printed); a report that describes the numerator as spans in one sentence and as
  the diagnostic in another (both sentences are quoted and the contradiction is a FAIL).
  **Owner:** ST-3 (§10, the §1 scaffold) / the testing round (§1's numbers, the reading).

- [ ] **F-90 (ST-1) — `[live + structural]` the harness runs BY ARGV GATE, produces the block, and touches no
  product source.**
  **Drive:** read `apps/tauri/src-tauri/tests/memory_eval.rs`; run
  `cargo test --locked --test memory_eval -- --ignored --nocapture` (workdir `apps/tauri/src-tauri`); run
  `git diff --stat origin/main -- apps/tauri/src-tauri/src`.
  **EXPECTED:** the gated test shown **EXECUTED** (`1 passed`, no skip notice, exit 0 with a complete block);
  exactly one embedded server per binary, bounded teardown with the postmaster-gone probe; `qa-3449-corpus`
  seeded from `corpus[]` through `MemoryStore::insert_records` in batches of 500 and `qa-3449-p95` from the
  deterministic 10k generator; the `MEMORY-EVAL-BEGIN … MEMORY-EVAL-END` block present and complete; no process
  environment variable required; no hunk under `apps/tauri/src-tauri/src`.
  **FAIL if** the run prints a skip notice and exits 0 (the measured false-negative PASS shape — a green exit
  over a skipped test is not a pass), the block is partial, the harness needs a port/DSN/env var, teardown leaves
  a postmaster, or the capsule edits product source. Edge cases: a filter matching zero tests; a second server
  started per test; a leftover postmaster from an earlier crashed run.
  **Owner:** ST-1.

- [ ] **F-91 (ST-3) — `[structural]` the report's sections, provenance and recompute line.**
  **Drive:** read the committed report.
  **EXPECTED:** §1 … §10 present, numbered and in order; the provenance header carries the commit (40-hex), the
  query-set `content_sha256`, the store (`db@port`) and the env id; `> How to recompute:` names the verbatim
  harness command AND the signpost queries' invocation.
  **FAIL if** a section is missing or out of order, the header lacks one of the four provenance items, or the
  recompute line names no runnable command. Edge cases: a correct report that is only in `.opencode/tmp/3449/**`
  (a consumed draft is not evidence, G-415); a recompute line naming only the harness, leaving §1 unreproducible.
  **Owner:** ST-3.

- [ ] **F-92 (NFR — offline and reproducible) — `[live]` two runs, one with the dev env DOWN, agree on every
  deterministic quantity and the p95 decision is pre-declared.**
  **Drive:** run the harness twice; for the second run have the env down (`dev-env.ps1 -Action Down` first);
  compare the two blocks line by line.
  **EXPECTED:** identical across the two runs — query-set hash, corpus row count, Recall@10, MRR, tokens/turn at
  the printed precision, and every baseline's `n`; `p95` quoted per run with its `R`, and the DECISION taken on
  the **worse** of the two (the disposition stated in §7); the env-down run succeeds because the harness starts
  its own cluster.
  **FAIL if** the run needs the dev env, a port or a DSN; the deterministic numbers differ without a stated cause;
  the p95 decision uses the better sample only; or a failed reading is re-rolled until it looks plausible instead
  of being reported (G-180). Edge cases: inserting the corpus in a different order changing a row's `tsv`; a p95
  spread larger than the machine's own noise on the rescue set.
  **Owner:** ST-1.

- [ ] **F-93 (NFR / constraints — the slice's non-goals) — `[structural]` no new dependency, no dense arm, one
  DDL source, the default still `"false"`, and build hygiene.**
  **Drive:** the four dependency manifests and both lock files; a product-source scan for `pgvector`, embedding,
  model and inference symbols; `lib.rs`'s registration line; `cargo check` (run from
  `apps/tauri/src-tauri`); the rescue/extension diff for a second DDL source.
  **EXPECTED:** dependency key sets unchanged, `bun.lock` and `Cargo.lock` diffs empty; no dense/embedding/model
  symbol on any touched path; exactly ONE DDL source (`PG_MEMORY_DDL`) with no second `CREATE TABLE` anywhere in
  product source; `store_ref.register_default(MEMORY_ENABLED_KEY, "false")` quoted verbatim (`memory.enabled`
  stays off by operator decision, R-32); `cargo check` zero warnings; no `#[allow(...)]` added; `anyhow::Result`
  on new paths; no `tokio::spawn`.
  **FAIL if** any of the above moves, a dense/embedding symbol appears, the registered default flips to `"true"`,
  or the harness's `dev-dependencies` gains a crate (a dependency change by the back door). Edge cases: an
  env-var-driven DSN added for convenience; the extension statement duplicated into a startup path.
  **Owner:** every capsule, verified per receipt; the census by the tester.

- [ ] **F-94 (regression) — `[structural]` the durable regression block, with R-21 read under the RIGHT branch.**
  **Drive:** run `regression.md` R-1 … R-21 and R-25 … R-32 in full, quoting each verdict; quote R-21's verdict
  and the branch it judged (F-76's reading names it).
  **EXPECTED:** every invariant green; R-21 judged under the branch the DDL implements — the present branch
  permits exactly the ONE `CREATE EXTENSION IF NOT EXISTS pg_trgm` at the top of `PG_MEMORY_DDL` and nothing
  else, the absent branch forbids every extension; R-27's index-count pin reads 4; the M1 (`R-1 … R-18`) and
  M2a (`R-19 … R-24`) pins stay green **unmodified**.
  **FAIL if** any invariant is red, a named surface was edited, R-21 is judged under the wrong branch (a false
  FAIL — the re-cut row's whole purpose), or a red M1/M2a pin is reported as a discovery rather than a
  regression.
  **Owner:** the tester (the run); QA (the row).

## Pass / fail criteria — M3

- **A FAIL records the command, its full output and the tree condition** (harness / env in `CAL` or `W` / source
  at a named commit). A row that could not run is **`UNVERIFIED` with its reason** — never a PASS by plausible
  reading — and a row whose carrier ST has not landed is a **deliverable gap naming that ST**.
- **Receipts are NON-DRAFT (G-415):** the POSTED `## Tests Runs`, a committed path (the fixture, the report, the
  harness), a committed SHA, or a live query result quoted in the verdict. `.opencode/tmp/3449/**` is working
  scratch and is QUOTED, never cited as the artifact.
- **The mandatory live receipt is a real `telemetry_spans` result** — F-85's Q-S1 counts and F-89's blind-channel
  reading, each with its query text. A verdict carrying only report prose, only `telemetry_logs` rows, only
  source reads or only exit statuses is a **FALSE PASS** for this plan's policy.
- **No PASS by substitution.** Each is a reported defect, not a reading: a §1 pre-filled with a number; a rate at
  n < 10; a `NULL-RESULT` published without `CAL`'s non-zero control; a query set shrunk below 100; a re-typed
  copy of the search SQL standing in for `MEMORY_SEARCH_SQL`; an in-process p95 reported AS the pipe p95; a
  harness run whose gated test printed a skip and exited 0; an absent-branch scenario scored as a PASS in the
  present branch.
- **Population discipline (G-524):** every figure names its rows/spans and the query that counted them — F-85 the
  identity arithmetic, F-88 both counts beside the floor, F-83 each baseline's `n`, F-82 `100` / corpus size /
  `frame_qualifying_rows`, F-89 the blind-channel count.
- **Absence-census discipline (G-441/G-431):** every scan reports scanned / excluded / hit at a named base and
  carries a non-vacuity control — the same predicate over `.opencode/tests/agent-memory/**` must HIT, and excluded
  paths are enumerated, never summarised.
- **Channel honesty (G-538).** Two classes cannot be settled by reading a row and no plan artifact carries them:
  the p95's plausibility (read against its own predicate and sample count during the drive) and a re-drive after
  a blocker (the step is searching the record for a prior reading on this same environment). Named, not claimed.
- **`smoke.md` and `exploratory.md` are not extended by this slice** — it adds no fixture action and no new
  lever — so the tester's M3 checklist is this block plus the two branch-conditional re-cuts (F-61 Scan A,
  `regression.md` R-21). Where the plan's QA table and this file differ, the plan's table governs.
- **Suite-level:** PASS requires F-76 … F-94 green (or `UNVERIFIED` with its reason and its owner), the live
  receipts above present, the arm recorded in §1 equal to the arm F-86 derives, R-21 judged under the branch
  F-76's reading names, and F-94's R-1 … R-32 green. **A green M3 block is not evidence for the feature's
  usefulness** — it is the measurement; the number it produces is the deliverable, and a null result published
  with its control and its population is a PASS.


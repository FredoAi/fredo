# agent-memory — Regression

> "Must NOT change" baseline for the **agent-memory** feature domain, in two row sets: the **store
> (M1, issue #3142)** — **R-1…R-18**; and the **signpost (M2a, slice A of issue #3143)** —
> **R-19…R-24**, where the renderer, the one new IPC variant, the settings key and the context hook
> must leave the store's read/write semantics, the IPC contract, the DDL, the ingest classifier and
> the plugin's emitters untouched. Any FAIL is a regression. Run on every testing phase that touches
> the storage layer, the ingest classifier path, the IPC surface, or the plugin emitter. This file is
> extended per spec, never recreated: a later slice adds its own rows here and leaves every existing
> row byte-identical.
>
> **Verification policy: static-leaning, with live corroboration where the invariant is a runtime
> fact.** These rows assert that something is UNCHANGED, so most are provable from committed source
> and the committed suites. Where the invariant is a behaviour of the running store (the tombstone
> gate, `'unscoped'` unreadability, the classifier's terminal derivation) the executor runs the
> integration leg or the live drive named in the row.
>
> **HD-2 amendment (2026-11-26): R-9 was RE-CUT and R-16..R-18 were ADDED.** ST-7 edits
> `crates/telemetry-domain/src/attrs.rs` and `crates/telemetry-domain/src/classifier/agent.rs`, which
> the original baseline declared untouched — the old absolute "any diff to `attrs.rs` is a FAIL"
> would now fail a **correct** build, so R-9 states the confined-and-justified shape instead (one new
> helper, every existing extract rule byte-identical), with the old contract quoted. R-16..R-18 pin
> what HD-2 must preserve.
>
> **Every invariant names its CONSTRUCTION SITE and its OWNER (G-514).** "X stays green" is not a
> work item — each row states which artifact/call/seam produces the invariant's precondition, which
> sub-task owns keeping it, and the re-point line where this change alters that precondition.
>
> **Tree-currency (re-pointed 2026-12-13).** The classifier and its classification RULES moved out of
> `apps/tauri/src-tauri/src/infrastructure/rtdb/` into the **`telemetry-domain`** crate
> (`apps/tauri/src-tauri/crates/telemetry-domain/src/`): `attrs.rs`, `merge.rs`, `rows.rs`,
> `event.rs` moved with it and `ingest.rs` was split into
> `classifier/{mod,agent,session,turn,tool,relationship}.rs` — **`infrastructure/rtdb/ingest.rs` no
> longer exists**. Rows below cite the current paths; a line number is only cited where it was
> re-read against the tree, otherwise the citation carries *verify against main at implementation
> time*. No row binds to a #3244 module.

## Must NOT change (regression invariants)

- [ ] **R-1 — the tombstone contract: delete stamps `deleted_at` AND writes the tombstone in ONE transaction, and the writer skips tombstoned `(project_id, content_key)`.**
  **Construction site:** `MemoryStore::delete` (ST-2, `infrastructure/storage/memory_store.rs`) emits
  the `deleted_at` UPDATE and the `memory_tombstones` INSERT in a single `sqlx` transaction; the
  tombstone gate lives in the projection's pre-insert filter (ST-4, `memory_projection.rs`), reading
  `memory_tombstones` before every `insert_records`.
  **Owner:** ST-2 (the atomic delete) + ST-4 (the gate that honours it).
  **Precondition this change alters:** none — both are NEW in this slice. This row exists so a later
  refactor cannot split the pair.
  **Executable leg:** `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e -- tombstone`
  (ST-5's deliverable). A delete whose tombstone lands in a SEPARATE statement is a FAIL even if the
  final state matches — the window is the bug.
  **FAIL:** `deleted_at` set with no tombstone row, a tombstone written outside the delete's
  transaction, or a re-run that resurrects the row.

- [ ] **R-2 — `'unscoped'` rows are STORED but unreadable by every helper, including a query for the literal `'unscoped'`.**
  **Construction site:** `UNSCOPED_PROJECT_ID = "unscoped"` and the refusal inside
  `MemoryStore::read_records` / `read_record` (ST-2). It must be a guard **inside the one read path**,
  never a second read path — a separate "scoped" query would leave `read_records('unscoped')`
  reachable.
  **Owner:** ST-2 (the refusal) + ST-3 (`resolve_project_id` writes the literal, never an empty
  string).
  **Precondition this change alters:** none — new. Later specs (#3143's read path) must inherit the
  refusal rather than re-implement it.
  **Executable leg:** the suite leg `-- unscoped`; quote each helper's 0 count.
  **FAIL:** any helper returning an `'unscoped'` row, an empty-string `project_id` accepted by
  `NOT NULL`, or the refusal implemented as a second read path.

- [ ] **R-3 — the frozen refusal-code vocabulary is untouched.**
  **Construction site:** `InstalledAppRefusalCode::ALL` — the frozen 22-code vocabulary declared at
  `applications/installed_apps/mod.rs:165` (*verify against main at implementation time*), surfaced to
  consumers through the `x-fredo-refusal-codes` manifest extension
  (`applications/installed_apps/manifest.rs:2087`) and pinned by the schema assertions at
  `manifest.rs:2174` and `scheme.rs:1362` ("the bootstrap must not author the host's refusal code").
  **Owner:** **nobody in this slice** — and that is the point. #3142 adds no refusal code (it ships no
  IPC surface and no installed-app path). The invariant is that no capsule quietly extends this
  vocabulary while adding the memory store.
  **Precondition this change alters:** none. A new code here would be a vocabulary change belonging to
  the Product Owner, never a silent extension (G-505).
  **FAIL:** any diff to `InstalledAppRefusalCode`, to `x-fredo-refusal-codes`, or to the two pins
  above.

- [ ] **R-4 — `PG_TELEMETRY_DDL` and `PG_RTDB_ROWS_DDL` are byte-unchanged.**
  **Construction site:** `PG_RTDB_ROWS_DDL` (`infrastructure/storage/engine.rs:457`) and
  `PG_TELEMETRY_DDL` (`engine.rs:533`), both *verify against main at implementation time*. The memory
  DDL lands as a NEW const beside them (`PG_MEMORY_DDL`), registered as the third slice-3 initializer
  in `register_slice3_pg_schema_inits` (`engine.rs:614-617`).
  **Owner:** ST-1 (it edits `engine.rs` and is the only capsule allowed to).
  **Re-point line (G-514) — this change DOES alter a neighbouring precondition:** the count test
  `register_slice3_pg_schema_inits_registers_one_init_per_store` (`engine.rs:1121-1131`, currently
  asserting **2**) MUST be re-cut to assert **3** by ST-1 in the same landing. A `cargo check`-clean
  tree that leaves it at 2 reddens the suite — expected work, not a discovery (G-512).
  **FAIL:** any byte change inside the two existing DDL consts, or a count test still asserting 2.

- [ ] **R-5 — no second DDL source: the memory tables are created ONLY by `PG_MEMORY_DDL`.**
  **Construction site:** the single `PG_MEMORY_DDL` const + `ensure_memory_schema_on_pg`, registered
  in `register_slice3_pg_schema_inits`. There is no runtime `CREATE TABLE` for memory anywhere else and
  no `application_data` table (its declared columns cap at TEXT/INTEGER/REAL/BLOB and cannot carry
  `tsvector`, generated columns or `SET STORAGE`).
  **Owner:** ST-1 (the DDL) + ST-2 (`ensure_schema` delegating to it, never authoring its own).
  **Evidence allowlist (G-431) — scoped so the proof cannot count itself:** the `CREATE TABLE` scan
  runs over **product source only** (`apps/**`) and must find the `memory_records` statement exactly
  **once**. It **excludes** `.opencode/tests/agent-memory/**` (this suite records the DDL as an
  expectation) and `docs/**` (`ARCHITECTURE.md` names the tables by ST-1's doc contract) — a
  repo-wide "exactly once" would self-hit and be unsatisfiable as written. Quote the scanned file
  count beside the hit count (G-441).
  **FAIL:** a second `CREATE TABLE.*memory_records` in product source, or a test-only DDL path that
  production uses.

- [ ] **R-6 — no `pgvector`, no external vector DB, no second process for storage.**
  **Construction site:** `apps/tauri/src-tauri/Cargo.toml` — verified to contain **no** `pgvector`
  dependency today. The DDL declares `embedding BYTEA` (populated in a later slice), and the
  embeddings columns are declared-and-unpopulated, which is what makes the dependency unnecessary.
  **Owner:** ST-1 (DDL) + ST-4 (the projection, which must not embed).
  **Precondition this change alters:** none. This is a forbidden-change invariant carried from the
  backlog's `research/41` §5 non-goals.
  **FAIL:** a `pgvector`/vector-DB dependency added, an embedding column typed as a vector, or a
  second storage process/`llama-server` spawn.

- [ ] **R-7 — the store stays a SIBLING over the shared `EngineHandle`: reads inside `begin_read_only`, writes on the shared pool, no private connection/pool/process.**
  **Construction site:** `MemoryStore { engine: Arc<EngineHandle> }` (ST-2, `memory_store.rs`),
  mirroring `SpanStore` (`span_store.rs:77-86`). Reads route through
  `begin_read_only(pool)` (`engine.rs:163-169`); the ONE pool is built at `engine.rs:345` on the
  background task and installed once into the handle (`EngineHandle::install`, `engine.rs:211-216`,
  swap-once/first-wins). No `PgPoolOptions::new()` may appear in `memory_store.rs` — the only shipped
  constructors are `engine.rs:345`, `db_client/connect.rs:353` and
  `llm_server/…/persist.rs:152`.
  **Owner:** ST-2.
  **Precondition this change alters:** none — the seam already exists and is used by both sibling
  stores.
  **Executable leg:** the live count
  `SELECT count(*) FROM pg_stat_activity WHERE datname='fredo' AND backend_type='client backend' AND pid <> pg_backend_pid()`
  must be ≤ `PG_POOL_MAX_CONNECTIONS` (8) with the probe's own backend excluded.
  **Instrument limit, stated (G-469):** `application_name` is set nowhere in the crate, so
  `count(DISTINCT application_name)` cannot discriminate one pool from three — do not use it as the
  one-pool proof; use the source plus the bounded count.
  **FAIL:** a private connection/pool, `MemoryStore::open` dialling its own URL, a read outside
  `begin_read_only`, or a backend count above the cap.

- [ ] **R-8 — the single canonical-upsert observer install is unchanged in CARDINALITY and placement.**
  **Construction site:** `install_row_upsert_observer(Arc::new(ApplicationDataUpsertObserver { … }))`
  in `lib.rs:806-809` (*verify against main at implementation time*) — exactly ONE call, a direct
  depth-0 statement of the Tauri setup closure, never gated by a subscription or an open UI.
  **Owner:** **ST-5** (it re-cuts the guard and adds the memory member to the composite).
  **Re-point line (G-514) — this change DOES alter the composite:** the guard
  `tests/feature_data_while_closed.rs:132-180` asserts the composite feeds `watches.on_canonical_row`
  and `engine.on_row_upsert`; ST-5 adds the memory member to the SAME composite and re-cuts the
  guard's positive assertions in the same landing. The install COUNT stays exactly 1 — the memory
  member must never become a second `install_row_upsert_observer(` call.
  **FAIL:** a second install call, an install moved behind a gate or into a nested block, or the
  guard red without being re-cut.

- [ ] **R-9 — the ingest classifier's extraction rules are untouched — RE-CUT BY HD-2: `attrs.rs` GAINS ONE HELPER and no extract rule changes.**
  **The old text, quoted because it is no longer true:** *"the ingest classifier's extraction rules are untouched: `rtdb/attrs.rs` does not change. … **FAIL:** any diff to `rtdb/attrs.rs` in this spec's landing."*
  **That FAIL condition is now WRONG and would fail a correct build**, because HD-2 assigns the helper's home to ST-7 (`row_event_state_from_op` + its pins, in `crates/telemetry-domain/src/attrs.rs` or beside `span_timing_ns` in `crates/telemetry-domain/src/classifier/agent.rs` — ONE of the two, never a second parse). The re-cut invariant, stated in a form that can still fail:
  **Construction site:** `crates/telemetry-domain/src/attrs.rs` is the ONE shared extract implementation (NFR-6) — the live classifier and the canonical backfill both call it. AC-5's project emission lives in the **plugin** (ST-6) and its resolution in `memory_project.rs` (ST-3), so neither needs `attrs.rs`.
  **The re-cut invariant:** `attrs.rs` may gain **exactly one new function** — ST-7's row-state helper — **plus** its `#[cfg(test)]` pins. **Every existing extract rule must remain byte-identical**, and `req_11_event_state_from_span` in particular must keep its own contract unchanged for non-session spans (`crates/telemetry-domain/src/attrs.rs:718-727` — re-read; it still tests `endTimeUnixNano` by **presence**, which is why R-17's zero-read guard may not reuse it verbatim).
  **Owner:** **ST-7** (the one permitted addition). No other capsule may touch this file.
  **FAIL:** a second symbol added to `attrs.rs`; any byte change to an existing extract function (especially `req_11_event_state_from_span`, `resolve_op_name`, `otlp_attrs_to_payload`, `resolve_provider_token`); or a change that forks a shared rule rather than adding the row-state helper.

- [ ] **R-10 — `telemetry_purge` still deletes exactly the three telemetry tables and nothing else.**
  **Construction site:** `SpanStore::purge_all` (`span_store.rs:265-285`,
  *verify against main at implementation time*) issues exactly three `DELETE`s —
  `telemetry_spans`, `telemetry_metrics`, `telemetry_logs` — and `telemetry_purge`
  (`applications/telemetry/commands.rs:26-30`) calls it.
  **Owner:** **no capsule in this slice.** This is a recorded LIMITATION, not something #3142 fixes:
  a memory row survives the purge, and `docs/SECURITY.md`'s retention sentence is corrected by ST-1
  (G-398). The purge-dialog copy fix is deferred to **#3143**.
  **What this row grades:** the purge's SCOPE is unchanged — it must not START deleting `memory_*`
  in this slice (that would silently destroy retained memories), and it must not STOP deleting the
  three telemetry tables. Quote the observed behaviour.
  **FAIL:** a `memory_*` DELETE added to `purge_all` in this slice, or a telemetry table dropped from
  it.

- [ ] **R-11 — no new `gen_ai.*` attribute outside the OTel GenAI registry.**
  **Construction site:** `crates/telemetry-domain/src/attrs.rs` (extraction) + the plugin's `genai-conventions.ts` and
  `telemetry-constants.ts` (emission). The project-identity carrier is deliberately **flat and
  non-`gen_ai.*`** — `project.id` / `project.directory` (`ATTR_PROJECT_ID` / `ATTR_PROJECT_DIRECTORY`,
  ST-3/ST-6).
  **Owner:** ST-6 (emitter) with ST-3 (constants).
  **Precondition this change alters:** none — the carrier is additive and namespaced outside the
  registry, so the registry-vocabulary rule is satisfied by construction.
  **FAIL:** any `gen_ai.*` key invented for project identity, or a registry key emitted under a
  retired name (`gen_ai.system` instead of `gen_ai.provider.name`).

- [ ] **R-12 — build hygiene: `cargo check` 0 warnings, clippy clean, no `#[allow(...)]`, `anyhow::Result` throughout.**
  **Construction site:** the crate's own gates — `cargo check` and
  `cargo clippy --locked -- -D warnings` from `apps/tauri/src-tauri/`, plus `cargo test --locked`.
  **Owner:** every capsule, verified per developer receipt.
  **FAIL:** any warning, a clippy error, an added `#[allow(...)]`, or a red test. `cargo check` alone
  does NOT clear the gate.

## Linked suites (overlapping surface — run alongside)

- [ ] **R-13:** inherit and run `.opencode/tests/postgres-stores/regression.md` — the store engine
  seam, the shared pool, and the RTDB row-pipeline preservation contract (it pins the write-behind
  constants, the sole emission path, and merge/seq semantics this slice must not disturb).
- [ ] **R-14:** inherit and run `.opencode/tests/application-data/regression.md` — the dynamic-identifier
  surface and the declared-table read/watch/write layer, which shares the `EngineHandle` this store
  becomes a third sibling of.
- [ ] **R-15:** re-run `.opencode/tests/opencode-plugin/functional.md` F-23..F-45 legs that assert the
  emitted key vocabulary (the V2 port contract). AC-5's emission is ADDITIVE, so those PASSes must
  stay green — a changed existing attribute is a regression, not an addition.

## HD-2 classifier invariants (added by the 2026-11-26 amendment pass — ST-7)

> **Why these are REGRESSION rows and not functional ones.** They assert a behaviour that must hold
> **after** the change, guarding against the change being made wrongly or being reverted by accident.
> HD-2 is the one part of this slice that edits the shared ingest classifier, so its invariants are
> the ones a later refactor is most likely to break silently.

- [ ] **R-16 — an `OP_SESSION` row derives its state from span timing, and the old blanket `Init` pin is DELIBERATELY re-cut (not silently flipped).**
  **Old contract, quoted (this is what the tree did before ST-7):** `let event_state = if op_name == OP_SESSION { EventState::Init } else { req_11_event_state_from_span(span) };` (`infrastructure/rtdb/ingest.rs:508-512` — **that file no longer exists**; today's equivalent is `crates/telemetry-domain/src/classifier/agent.rs:139-144`) — every span that resolved to `OP_SESSION` produced `RowState::Init` **however complete the span**, so no OTLP-derived agent-session row was ever terminal.
  **New contract:** a new helper `row_event_state_from_op(span, &op_name)` decides the **row** state; for `OP_SESSION` it yields `Response` iff the span has a real end time, and it defers to the existing helper byte-identically for every other op. `row_state_of` receives that value at the row build (`crates/telemetry-domain/src/classifier/agent.rs:335`, applied at `:346`).
  **The pins that MUST be re-cut in the same landing (named; a silent flip is a defect):**
  `tests/copilot_capture_pg.rs:344` `assert_eq!(session.state, RowState::Init)` → `RowState::Response`, with a comment recording that the pin was REQ-609's **delivery** contract and is now row-scoped; and `attrs.rs`'s `is_subagent_span_and_req_11_state_pins` (`crates/telemetry-domain/src/attrs.rs:1218-1232`), whose two existing assertions on `req_11_event_state_from_span` stay **verbatim** while the new helper's pins are added beside them (`OP_SESSION` + completed → `Response`; `"0"` → `Init`; absent → `Init`; non-numeric → `Init`).
  **Construction site:** `crates/telemetry-domain/src/attrs.rs` (helper + its `#[cfg(test)]` module) and `crates/telemetry-domain/src/classifier/agent.rs` (the row-state derivation only).
  **Owner:** **ST-7.**
  **FAIL:** `tests/copilot_capture_pg.rs:344` still asserting `Init` (a red suite, not a discovery); any diff to `row_state_of` (`crates/telemetry-domain/src/classifier/mod.rs:532-539`), the correlation-minting path (`classifier/mod.rs:405-491`) or the composite copy (`classifier/session.rs:53-67`); or a completed `OP_SESSION` span yielding anything but `Response`.

- [ ] **R-17 — the ZERO-READ guard: a missing, non-numeric, or `0` end time is NOT completed.**
  **Why this row exists (the defect it prevents):** `req_11_event_state_from_span` tests `endTimeUnixNano` by **presence** (`.is_some()`, `crates/telemetry-domain/src/attrs.rs:718-727`), and the classifier's input is protobuf→JSON with `with-serde` (`Cargo.toml:99`), where an **unended** `uint64` serializes as `"0"`. A naive reuse of that helper therefore marks **every in-flight session complete on its first export** — a worse bug than the one HD-2 fixes, and silent.
  **The invariant:** the `OP_SESSION` arm treats a missing key, a non-numeric value, and the string `"0"` all as **NOT completed**, mirroring `span_timing_ns`'s own `ns == 0 → None` rule (`crates/telemetry-domain/src/classifier/agent.rs:475-491`, guard at `:485-487` — re-read) so the row `state` and `ended_at_ns` agree by construction.
  **Construction site:** `row_event_state_from_op` (`attrs.rs`, or beside `span_timing_ns` in `classifier/agent.rs`) — the guard lives in the helper, not at the call site, so it cannot be bypassed.
  **Owner:** **ST-7.**
  **Executable legs:** the four unit pins above **plus** functional **F-18** (the live two-phase control).
  **FAIL:** a `"0"` end time yielding `Response`; or a `"0"` end time starting a projection (F-18 phase 1 count ≥ 1).

- [ ] **R-18 — the HD-2 blast radius: every consumer of `agent_session_rows.state` is dispositioned, and REQ-609 keeps its subject.**
  **Why:** ST-7 moves the `state` of every span-derived agent row from `Init` to `Response`, and that value is read by shipped declarations. A change without a per-surface disposition is the defect HD-2 deliverable 4 exists to prevent.
  | Surface | Disposition | What the tester verifies |
  |---|---|---|
  | `application_data/session_rollup.rs:632` — `terminal_states: [Response, Timeout]` | **UNCHANGED — re-validated** | The config filters **chat** rows for `visible_turn_count` (`compute_facts` `:246-255` reads `chat.state`), not agent rows; `Response` is already a member, so the predicate cannot change. **Verify the literal is byte-identical** — no edit is the correct outcome, and its absence is not an omission. |
  | `application_data/declaration.rs:570` — the same literal (registry default) | **UNCHANGED — re-validated** | Identical reasoning, same field, same consumer. Byte-identical. |
  | `apps/ui/src/applications/mission-monitor/lib/dataDeclaration.ts:63` — `terminalStates: ['Response','Timeout']` | **UNCHANGED — re-validated** | Frontend echo of the same declared rollup; it consumes the rollup, not agent rows. Byte-identical. |
  | `infrastructure/telemetry/mod.rs:292-296` — the REQ-609 comment | **UNCHANGED — subject explicitly preserved** | Its subject is the **event-path** `EventState` (the ECE delivery contract), not the classifier's row `state`; HD-2 scopes the change to row derivation. **Verify ST-7 made NO edit to this file**, and that the comment still describes its own (unchanged) path truthfully. |
  | `useMissionMonitor` / `rowDerivation.ts` agent-session node builders | **CLOSED — provably unaffected (re-validated by the tester)** | HD-2.3 ran this check instead of deferring it: `useMissionMonitor.ts:4` imports only `ChatRow, ToolUseRow` (no `AgentSessionRow`), so **no UI surface ever receives an agent row** and `chatRowStatus(row: ChatRow)` (`rowDerivation.ts:174`) never sees one. The tester re-runs the same read and records it; a changed import is the FAIL. |
  | `rtdb/store.rs:254-261` + `crates/telemetry-domain/src/rows.rs:36-42` — the `Timeout` vocabulary | **UNAFFECTED** | No new `RowState` variant is introduced; a completed span yields `Response`, and the span path still derives no `Error` for sessions. `Timeout`'s unreachable status is unchanged by HD-2. |
  **Owner:** **ST-7** (the dispositions) — the tester only verifies them.
  **Executable leg:** `cargo test --locked` (the re-cut capture test + the attrs pins green) and, for the UI row, a static read of the two import sites named above.
  **FAIL:** any edit to a "UNCHANGED — re-validated" surface; `AgentSessionRow` appearing in `useMissionMonitor.ts`'s import; `tests/copilot_capture_pg.rs:344` still `Init`; or an audit that finds ST-7 edited `telemetry/mod.rs`.

## Suite-level pass/fail

PASS = R-1..R-18 green. Any split delete/tombstone, any readable `'unscoped'` row, a touched refusal
vocabulary, a byte change in `PG_TELEMETRY_DDL`/`PG_RTDB_ROWS_DDL`, a second DDL source, a
`pgvector`/vector-DB dependency, a private connection or second pool, a second observer install,
**more than the ONE permitted addition to `crates/telemetry-domain/src/attrs.rs` (R-9's re-cut)**, a `memory_*` delete inside
`telemetry_purge`, a new non-registry `gen_ai.*` key, **a `"0"`/absent end time yielding `Response`
(R-17)**, **an unre-cut `tests/copilot_capture_pg.rs:344` or a missing HD-2 disposition (R-16/R-18)**,
or any build warning = **FAIL**.

> **Two notes that keep this section honest after HD-2.**
> **(1) `attrs.rs` is no longer absolutely untouchable.** It was, before the human's decision;
> R-9's re-cut replaces the absolute ban with a confinable one because ST-7 legitimately owns one new
> function there. A tester who greps this file for "any diff" and fails on ST-7's helper is applying a
> superseded rule — the re-cut row governs.
> **(2) A green regression suite is not evidence of the feature.** R-16..R-18 can all pass while the
> projection produces nothing; that is `functional.md` F-16/F-17's job. Never let this file's PASS
> stand in for them.

---

# M2a — the memory signpost (slice A, issue #3143): R-19…R-24

The push tier adds a renderer, one IPC command, a settings key and a plugin hook. It is **additive by
construction**, so these rows assert what it must leave alone — and each names the artifact that produces
the invariant and the artifact that would change it. The plan row **F-46** binds them.

> **Tree condition:** the committed source at the spec tip, plus the spec-tip test process against the
> env's live cluster (`FREDO_TEST_PG=1 cargo test --locked`). "Byte-unchanged" rows are read from the
> merged diff, not from a memory of the file.
>
> **A green row here is not evidence for the feature** — that is `functional.md` F-20..F-46's job, and
> never let this file's PASS stand in for them.

- [ ] **R-19 — the M1 store's read/write semantics are unchanged.** **Construction site:**
  `infrastructure/storage/memory_store.rs` — `MEMORY_COLUMNS` still **omits** `tsv`; `READABLE_SCOPE_SQL`
  (`deleted_at IS NULL AND project_id <> 'unscoped'`) still governs every read; `read_records` ordering
  (`created_at ASC, record_id ASC`) unchanged; the tombstone gate unchanged; `MemoryStore` still a sibling
  over the shared `EngineHandle` with **no** `PgPoolOptions::new()` in the module. This slice **adds** two
  SQL consts (`MEMORY_EPOCH_SQL`, `MEMORY_VIEW_ROWS_SQL`) and no write path. **Executable leg:**
  `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e` (quote `running N tests` / `N passed`,
  N >= 1). **FAIL:** a changed read filter, a changed ordering, a private pool/connection, a write verb
  added to the module, or a red M1 suite.
- [ ] **R-20 — the IPC surface grows by exactly one variant and the contract rules hold.** **Construction
  site:** `infrastructure/ipc.rs` — the six shipped variants (`EmitEvent`, `OpenApp`, `OpenTerminal`,
  `OpenMainWindow`, `Ping`, `DoomExportDataset`) plus **one** new `MemoryBlock`; the enum-level
  `#[serde(tag="type", rename_all="snake_case")]` still renames VARIANTS only, so `project_id` stays
  snake_case on the wire; `CliResponse`'s omitted-when-`None` rule is unchanged. **Executable leg:**
  `cargo test --locked --lib ipc` — every pre-existing serialization pin must stay green
  **unmodified**. Cite them **by name**, never by the old `:519-529` line pair (the pin module now
  starts at `ipc.rs:529` and #3448 added two variants to the enum, so the offsets moved):
  `open_app_command_serializes_with_snake_case_tag`,
  `open_terminal_command_serializes_with_snake_case_tag_and_fields`,
  `doom_export_dataset_command_serializes_with_snake_case_tag_and_fields`,
  `ping_command_serializes_to_the_pinned_wire_shape`,
  `open_main_window_command_serializes_to_the_pinned_wire_shape` — plus #3448's own
  `memory_recall_command_serializes_to_the_pinned_wire_shape`, which is NOT a preservation target.
  **FAIL:** a
  seventh shipped variant, a changed `CliResponse` rule, a camelCase field on the wire, or a modified
  existing pin.
- [ ] **R-21 — no DDL, no migration, no second schema source — BRANCH-CONDITIONAL on AC-1's reading (RE-CUT 2026-12-13: the flat "a `CREATE EXTENSION`" prohibition is falsified by Spec #3449's present branch, and `PG_MEMORY_DDL`'s "byte-unchanged" clause was already superseded by #3448's GIN index — R-27 owns that const's index set).**
  **Construction site:** `infrastructure/storage/engine.rs` — `PG_TELEMETRY_DDL` and `PG_RTDB_ROWS_DDL` are
  **byte-unchanged in BOTH branches**; `PG_MEMORY_DDL` (`:616`) remains the ONE memory DDL source, and
  `register_slice3_pg_schema_inits` (`:700`) still registers the same number of initializers. This slice
  issues `SELECT`s on every product read path; its only DDL surface is the ONE extension statement AC-1's
  pre-flight licenses, if it licenses one.
  **Read the branch FIRST from `.opencode/tests/agent-memory/measurements/3449-report.md` §8 (quote it), then
  judge the matching arm:**
  - **ABSENT branch (§8 = `INERT`):** `PG_MEMORY_DDL` carries **zero** `CREATE EXTENSION` statements. The
    prohibition stands byte-for-byte in meaning, and the FAIL list below applies unchanged.
  - **PRESENT branch (§8 = `PRESENT` + floor met):** `PG_MEMORY_DDL` carries **exactly ONE**
    `CREATE EXTENSION IF NOT EXISTS pg_trgm`, as its **first statement**; `git diff origin/main --
    apps/tauri/src-tauri/src/infrastructure/storage/engine.rs` shows that statement plus #3448's GIN index and
    nothing else in the const. A second `CREATE EXTENSION` (quoted spelling included), an extension statement in
    `PG_TELEMETRY_DDL` / `PG_RTDB_ROWS_DDL` / any other product file, one without `IF NOT EXISTS`, or one not
    placed first — each is a FAIL.
  **Executed scan, quoted with scanned / excluded / hit (G-441):** `CREATE EXTENSION` over
  `apps/tauri/src-tauri/src/**` + `apps/opencode-plugin/src/**` reads **0** at the pre-slice base
  (`3cd6651`), and the post-change reading is `0` (absent) or `1` (present, in `engine.rs`). **Non-vacuity
  control (G-476):** the same predicate is **non-zero** outside product source — repo-wide it reads 5
  (`research/36-postgres-vector-retrieval.md:41`, this suite's own R-21 line, and
  `apps/tools-mcp_DEPRECATED/database/init-complete.sql:5-7`) — so a scanner that reports 0 cannot be a scanner
  that sees nothing.
  **FAIL:** any byte change in `PG_TELEMETRY_DDL`/`PG_RTDB_ROWS_DDL`; a `CREATE TABLE`/`CREATE INDEX` anywhere
  in product source (a fifth `PG_MEMORY_DDL` index reddens R-27); a second DDL source; a schema initializer
  added/reordered; **or a landing that mismatches its own §8 branch** — an extension statement in the absent
  branch, or none in the present one.
- [ ] **R-22 — the ingest classifier is UNTOUCHED (unlike #3142's HD-2).** **Construction site:**
  `crates/telemetry-domain/src/attrs.rs` and `crates/telemetry-domain/src/classifier/**` — this slice has
  **no** classifier change, so the permitted-addition rule from #3142 does **not** apply: any diff is a
  scope defect. **Executable leg:** the merged diff shows no hunk in those paths, and
  `cargo test --locked -p telemetry-domain` is green. **FAIL:** any diff under `crates/telemetry-domain/`,
  or a red crate suite. (Contrast, stated so a reader does not carry #3142's R-9 re-cut across: R-9 allowed
  **one** helper because HD-2 changed a row-state derivation. Slice A changes nothing here.)
- [ ] **R-23 — the plugin's existing emitters and their setup are unchanged.** **Construction site:**
  `apps/opencode-plugin/src/index.ts` — the OTel providers remain the **only** emission seam; the
  project-identity capture (`captureProjectIdentity(context.location)` → `project.id` /
  `project.directory`) is unchanged; `FREDO_TELEMETRY=0` still suppresses emission; the V2 `setup`
  registration is additive (the context hook is added, nothing is replaced). **Executable leg:** the
  plugin's existing suites (`otel.test.ts`, `contract.test.ts`, `message.test.ts`) green with their counts
  quoted. **FAIL:** a moved/re-ordered provider, a changed attribute key, a changed opt-out behaviour, or a
  red existing suite.
- [ ] **R-24 — build hygiene.** **Construction site:** the crate's own gates — `cargo check` (0 warnings),
  `cargo clippy --locked -- -D warnings`, `cargo test --locked`, and the plugin's typecheck/tests.
  `anyhow::Result` throughout; no `#[allow(...)]` added; spawned work (if any) uses
  `tauri::async_runtime::spawn`, never `tokio::spawn`. **FAIL:** any warning, a clippy error, an added
  `#[allow(...)]`, a `tokio::spawn`, or a red test.

**Suite-level (M2a):** PASS = R-19..R-24 green. Any touched DDL const (**R-21's branch rule governs
`PG_MEMORY_DDL` from Spec #3449 on: the absent branch forbids every `CREATE EXTENSION`, the present branch
permits exactly the ONE at the const's top**), any `crates/telemetry-domain/`
diff, a seventh shipped `CliCommand` variant, a changed `CliResponse`/serde rule, a moved OTel provider, or
any build warning = **FAIL**. The M1 suite (`R-1..R-18`) is re-run in the same pass and must stay green
unchanged — a red M1 pin is a regression, not a discovery.

---

# M2b — the pull tier (issue #3448): R-25…R-32

The pull tier ADDS one IPC variant, one search statement, one index and one plugin tool, and
**PROVES the existing `memory.enabled` toggle in both directions** — the registered default **stays
`"false"` by operator decision pending a design review**, so no default change lands (R-32). Its
regression risk is that adding a second reader quietly relaxes the store's rules or forks a shared
constant, or that someone "finishes" the held default as a tidy-up. Each row names the
**construction site**, the **owner**, and the **re-point line** where this change alters a
neighbouring precondition (G-514) — an expected change is stated, so a tester does not report it as a
finding and does not wave a real one through.

- [ ] **R-25 — the M1 store's read semantics are unchanged; the recall arm is ADDITIVE.**
  **Construction site:** `infrastructure/storage/memory_store.rs`. `READABLE_SCOPE_SQL`
  (`deleted_at IS NULL AND project_id <> 'unscoped'`, **`:141`**) is still the ONE scope spelling;
  `MEMORY_COLUMNS` (**`:81-82`**) still **omits** `tsv`; `read_records`' ordering, the tombstone gate
  and the `'unscoped'` fast path are byte-identical; `MemoryStore` is still a sibling over the shared
  `EngineHandle` with **no** `PgPoolOptions::new()` in the module; `search` runs inside
  `begin_read_only` like every other read.
  **Owner:** ST-2 (it is the module's only editor).
  **Re-point line (expected diff, not a finding):** the module GAINS `MEMORY_SEARCH_SQL` (**`:175`**),
  `READABLE_TRUST_SQL` (**`:152`**), `READABLE_TRUST_TIERS` (**`:158`**), `MemorySearchRow`
  (**`:276`**) and `MemoryStore::search` (**`:734`**), plus the header/spec-id comment block — the retrieval
  section header `//! ## Retrieval (Spec #3448, ST-2)` is **`:43`**, with `#3448` id comments at
  `:58`, `:144`, `:162`, `:268`, `:364`, `:715`, `:1171` and `#3143` retained on the renderer's own
  reads (`:191`, `:214`, `:230`, `:248`, `:650`, `:685`). **The old `:127` / `:67-71` / `:45-46` /
  `:65-66` / `:276-277` anchors are re-pointed above — do not shift by arithmetic.** Any OTHER change
  here — a relaxed read filter, a changed ordering, a write verb, a private pool — is the defect.
  **Executable leg:** `FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e`, quoting
  `running N tests` / `N passed` with **N ≥ 1**.
  **FAIL:** a changed read filter or ordering, a write verb in the module, a private
  connection/pool, or a red M1 suite.

- [ ] **R-26 — the IPC surface grows by exactly ONE variant, and every pre-existing serialization pin is UNMODIFIED.**
  **Construction site:** `infrastructure/ipc.rs`. The enum has **eight** variants after this slice:
  `EmitEvent`, `OpenApp`, `OpenTerminal`, `OpenMainWindow`, `Ping`, `DoomExportDataset`,
  `MemoryBlock`, and `MemoryRecall` (**`:125`**). The enum-level `#[serde(tag="type",
  rename_all="snake_case")]` still renames VARIANTS only, so `project_id`/`session_id` stay snake_case
  on the wire; `CliResponse`'s omitted-when-`None` rule is unchanged.
  **Owner:** ST-3.
  **Re-point line:** `dispatch_command` (`:229`) gains exactly one arm — `CliCommand::MemoryRecall`
  at **`:249`**, dispatched to `dispatch_memory_recall` (**`:409`**, doc comment `:394`); a non-exhaustive
  match would not compile, so the compiler is the cardinality check and the pins are the contract
  check.
  **Executable leg:** `cargo test --locked --lib ipc` — every pre-existing serialization pin must be
  green **unmodified** (quote the run's `running N tests` / `N passed`, and quote the pin text to
  show it was not re-cut to fit). The pin population, by name, is
  `open_app_command_serializes_with_snake_case_tag` (`:530`),
  `open_terminal_command_serializes_with_snake_case_tag_and_fields` (`:555`),
  `doom_export_dataset_command_serializes_with_snake_case_tag_and_fields` (`:591`),
  `ping_command_serializes_to_the_pinned_wire_shape` (`:630`),
  `open_main_window_command_serializes_to_the_pinned_wire_shape` (`:673`) — plus, ADDED by this
  slice and therefore not a preservation target, `memory_recall_command_serializes_to_the_pinned_wire_shape`
  (`:723`). **The old `:519-529` anchor is dead: the pin module now starts at `:529`.**
  **FAIL:** a ninth variant, a modified existing pin, a camelCase field on the wire, or a changed
  `CliResponse` rule.

- [ ] **R-27 — the DDL: two consts byte-unchanged, the three btree indexes and both `CHECK` domains intact, and the count pin moved 3 → 4 deliberately.**
  **Construction site:** `infrastructure/storage/engine.rs`. `PG_TELEMETRY_DDL` and
  `PG_RTDB_ROWS_DDL` are byte-unchanged; `idx_memory_records_project` / `_scope` / `_content` keep
  their names and definitions; `CHECK (kind IN (…))` and `CHECK (trust IN
  ('authoritative','observation'))` (**`:626`** — was `:622`) are untouched; `register_slice3_pg_schema_inits`
  registers the same number of initializers.
  **Owner:** ST-2.
  **Re-point line:** `PG_MEMORY_DDL` DOES change — one idempotent `CREATE INDEX IF NOT EXISTS
  idx_memory_records_tsv_gin ON memory_records USING GIN (tsv)` (**`:646`**) — and the two exact-set
  pins move with it, both in
  `pg_memory_ddl_pins_the_domains_and_the_declared_now_columns` (**`:1249`** — the exact name loop at
  **`:1280-1290`** plus the GIN-over-`tsv` assertion at `:1294`) and
  `pg_memory_ddl_is_idempotent_by_construction` (**`:1300`** — the count assertion reads **4** at
  **`:1306-1309`**, message *"three btree indexes + #3448's GIN index (was 3 before it landed)"*). A
  count pin left at 3 is a RED suite, not a discovery.
  **Executable leg:** `cargo test --locked --lib engine` plus F-70's live reads.
  **FAIL:** any byte change in the two unrelated DDL consts, a fifth `CREATE INDEX` in
  `PG_MEMORY_DDL`, a fifth memory index, a changed `CHECK` domain, or an unre-cut count pin.

- [ ] **R-28 — the block path is untouched: five states, its OWN 250 ms budget, its renderer, cache and tag rule.**
  **Construction site:** `infrastructure/storage/memory_read.rs`. `MEMORY_READ_TIMEOUT_MS = 250`
  (**`:77`** — was `:72`) remains the BLOCK path's budget and is **not** reused for recall (the
  recall bound is its own `MEMORY_RECALL_TIMEOUT_MS = 1500`, which lives in
  `infrastructure/storage/memory_recall.rs` **`:51`**); the block's five states, its token budget,
  its tag rule, its epoch cache and its renderer are unchanged; the pin
  `the_block_carries_the_label_and_no_imperative_phrasing` (**`:846-855`** — was `:844-854`) keeps a
  byte-identical ASSERTION (ST-4 re-cuts only its message — the rationale is what was falsified,
  never the assertion).
  **Owner:** ST-4.
  **Re-point line (re-cut 2026-12-13 — the operator HELD the default flip):** the non-goal block is
  now **`memory_read.rs:39-48`** (was `:41-44`): it no longer says "no `memory_recall`" — `:43-44`
  names the SIBLING `memory_recall` module — and that rewrite is the ONE permitted doc hunk here,
  alongside the new recall constants and bound. **The default sentence is the `memory_enabled` doc
  comment (`:211-220`) — cite the SYMBOL, not the old `:209-210` line pair** (that pair is now the
  `── C-8: the toggle ──` header at `:209`): *"The setting itself is on only for `"true"`; the
  registered default is `"false"` — off by operator decision pending a design review (Spec #3448
  ST-4), never an unfinished flip"* is TRUE and must stay; re-cutting it to `"true"` is the defect
  this row catches, because it would ship a claim the operator's decision does not support (F-72,
  R-32). A hunk anywhere else in the file is the finding.
  **Executable leg:** the pin via `cargo test --locked --lib`; F-54's live block read.
  **FAIL:** the recall path reusing 250 ms, a changed block token budget or tag rule, an EDITED
  assertion (vs a re-cut message), a changed `memory_enabled` doc default sentence, or the recall
  bound defined by a second literal.

- [ ] **R-29 — the ingest classifier and the telemetry-domain crate are UNTOUCHED, and no `gen_ai.*` key is added.**
  **Construction site:** `apps/tauri/src-tauri/crates/telemetry-domain/**` and
  `infrastructure/telemetry/**`. This slice has **no** classifier change, so #3142's
  permitted-addition rule does **not** apply here: any diff under the crate is a scope defect (in
  contrast with R-9's re-cut, which allowed exactly one helper for HD-2).
  **Owner:** nobody in this slice — and that is the point.
  **Executable leg:** the merged diff shows no hunk in those paths, and
  `cargo test --locked -p telemetry-domain` is green with its counts quoted.
  **FAIL:** any diff under `crates/telemetry-domain/`, a new `gen_ai.*` key anywhere, or a red crate
  suite. The tool call's spans are the host's OWN `session.tool.*` events through the shipped
  handlers, so the registry constraint is satisfied by construction — not by a new attribute.

- [ ] **R-30 — the plugin keeps ONE pipe client, re-uses the shipped ceiling, and leaves the hook and the event loop alone.**
  **Construction site:** `apps/opencode-plugin/src/memory.ts` + `index.ts`. `requestMemoryRecall`
  (**`memory.ts:520`**) rides the SAME module and the SAME `resolveMemoryPipePath` (**`:187`**) /
  `MAX_REPLY_BYTES` (**`:74`**, verified unchanged) — it defines **no second** reply ceiling and opens
  **no second** transport (`net.createConnection` count in `memory.ts` is 1);
  `MEMORY_PIPE_TIMEOUT_MS = 250` (**`:57`**) stays the block path's and the recall path's bound is its
  own `MEMORY_RECALL_TIMEOUT_MS = 1500` (**`:332`**); the context hook factory
  `createMemoryContextHook` (**`index.ts:367-390`** — was `:366-389`) and its splice
  (`applyMemoryBlock`, `:380`) are untouched, and its ONE registration is still
  `context.session.hook("context", …)` (**`:582`**); the detached event loop is untouched; the tool
  registration is ADDITIVE — `registerMemoryRecallTool` (**`:406`**) called exactly once in `setup`
  (**`:601`**), released at `:652` — inside a `try/catch` that can only degrade to "no tool".
  **Owner:** ST-5.
  **Executable leg:** `bun run typecheck` and `bun test` in `apps/opencode-plugin`, quoting each
  suite's counts; plus the `net.createConnection`/`MAX_REPLY_BYTES` census.
  **FAIL:** a second socket client, a second reply-size literal, a redefined 250 ms budget, a moved or
  gated hook, a registration that can fail `setup`, or a new dependency.

- [ ] **R-31 — build hygiene.**
  **Construction site:** the crate's own gates — `cargo check` (0 warnings),
  `cargo clippy --locked -- -D warnings`, `cargo test --locked` from `apps/tauri/src-tauri/`; plus
  `bun run typecheck` and `bun test` in `apps/opencode-plugin`. `anyhow::Result` throughout; no
  `#[allow(...)]` added; no `tokio::spawn` (the recall path spawns no work at all, so there is no
  call site to discipline).
  **Owner:** every capsule, verified per developer receipt.
  **FAIL:** any warning, a clippy error, an added `#[allow(...)]`, a `tokio::spawn`, or a red test.

- [ ] **R-32 — the `memory.enabled` default is UNCHANGED at `"false"` (operator decision, pending a design review) and the absent-value rule stays fail-closed.**
  **Why this row exists:** the flip to `"true"` was **held by the operator** — turning the feature
  on for every session injects text into every prompt on a design that is not settled. This slice
  ships **no production behaviour change** for the toggle; it proves the toggle works in both
  directions. A later "obvious tidy-up" that finishes the flip is the regression this row exists to
  catch.
  **Construction site:** `lib.rs:638` — `store_ref.register_default(MEMORY_ENABLED_KEY, "false")`
  (was `:637`; the decision comment is `:630-637`);
  the `memory_enabled` doc comment (`memory_read.rs:211-220`) — the sentence *"the registered default
  is `"false"` — off by operator decision pending a design review"*;
  `memory_read.rs:221-228` — `memory_enabled` (override `1|true|on` on, `0|false|off` off, anything
  else falls through to `setting_is_on`) and `:231-235` — `setting_is_on` (only `"true"`, `None` →
  `false`).
  **Owner:** ST-4 (the only capsule permitted to touch the toggle's registration and pins).
  **Re-point line (expected diff, not a finding):** ST-4 ADDS toggle pins in `memory_read.rs`'s
  `#[cfg(test)]` for both directions (that file's test module is the one place the toggle may gain
  assertions) and re-cuts the `lib.rs` comment above the registration to record the decision. **The
  registered VALUE, the resolver and the `memory_enabled` doc default sentence must not move.**
  **Executable leg:** quote `lib.rs:638` verbatim; run `cargo test --locked --lib` and quote
  `running N tests` / `N passed` with **N ≥ 1** for the three toggle pins, by name —
  `the_registered_default_is_off_by_operator_decision` (`:916`), which reads `lib.rs` through
  `include_str!` and carries a flipped-registration control;
  `an_absent_persisted_setting_is_fail_closed_off` (`:953`); and
  `the_toggle_answers_off_only_when_it_is_off_and_never_as_absent` (`:982-1067`), which proves both
  directions and the override in both directions. `setting_is_on(None) == false` must be among them.
  **FAIL:** the registered default anything but `"false"`; a `"true"`-valued default registration
  added; a re-cut `memory_enabled` doc default sentence; `setting_is_on(None)` returning `true`; the
  override no longer winning in both directions; or a missing pin reported as anything other than a
  deliverable gap naming ST-4.

**Suite-level (M2b):** PASS = R-25..R-32 green. Any relaxed read filter, a ninth `CliCommand`
variant, a modified existing IPC pin, a byte change in `PG_TELEMETRY_DDL`/`PG_RTDB_ROWS_DDL`, a
changed `CHECK` domain, an unre-cut index count pin, a second pipe client or reply ceiling, a recall
path reusing the block's 250 ms budget, **a landed `memory.enabled` default change or a re-cut
`"false"` default sentence (R-32)**, any `crates/telemetry-domain/` diff, a new `gen_ai.*` key, or
any build warning = **FAIL**.

> **Two notes that keep this block honest.**
> **(1) A green M2b block is not evidence for the feature.** Every row here can pass while the
> retriever returns nothing usable; that is `functional.md` F-47 … F-75's job, and never let a PASS
> here stand in for it.
> **(2) The inherited winners are re-run too:** R-13 (`.opencode/tests/postgres-stores/regression.md`),
> R-14 (`.opencode/tests/application-data/regression.md`) and R-15
> (`.opencode/tests/opencode-plugin/functional.md` F-23..F-45) cover the store seam, the shared pool
> and the emitted key vocabulary this slice must not disturb.


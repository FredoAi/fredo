# application-data — Regression

> "Must not change" baseline for the **application-data storage layer's dynamic-identifier surface**
> (issue #3075). These invariants MUST hold after the change — any FAIL is a regression. Run on every
> testing phase that touches the storage/application-data layer.
>
> **Verification policy: static** — the invariants are pinned by unit tests + the gated in-process PG
> integration binary (`storage_engine_pg.rs`), not by observing a running app. A static-only verdict is
> legitimate for this spec (backend-only hardening, no telemetry/UI).

## Must NOT change (regression invariants)

- [ ] **R-1 (frozen on-disk/DB contracts byte-identical):** `LEGACY_TABLE_PREFIX == "feature"`,
  `LEGACY_TERMINAL_SESSIONS_TABLE == "feature_terminal_sessions"`, `feature_data_tables`,
  `feature_data_tombstones`, `feature_id`, and the `settings` table name are byte-identical. The
  `per_app_table_prefix_generator_is_byte_identical` + `frozen_metadata_literals_are_pinned` tests stay
  green. **Edge / FAIL:** any literal drift, or a lost hyphen→`_` sanitization.

- [ ] **R-2 (webview wire contract unchanged):** the `#[tauri::command]` fn names
  `application_store_{ensure_table,insert,query,update,delete}` and `application_data_*` are NOT
  renamed; the `QueryArgs`/`UpdateArgs`/`DeleteArgs` payload shapes are unchanged. **Edge / FAIL:** a
  renamed command or a payload field change.

- [ ] **R-3 (single quoting point — no double-quoting):** `application_data/commands.rs::validated_order_by`
  (`:328-354`) stays bare (`field ASC|DESC`); the sink (`order_by_sql` → `quote_ident`) is the ONLY
  quoting point. A caller that also quotes would break the sink's physical-column name check.
  **Edge / FAIL:** a second `quote_ident` applied to `order_by` upstream.

- [ ] **R-4 (absent/empty `order_by` unchanged):** `None` / `Some("")` emit no `ORDER BY` clause; no
  caller that passes no ordering changes behavior. **Edge / FAIL:** a new `ORDER BY` for a `None`
  caller, or a rejected `None`.

- [ ] **R-5 (`where_cols` values stay parameterized):** valid `where_cols` values bind as `$n`; no value
  is ever interpolated into the SQL text. **Edge / FAIL:** a value concatenated into the statement.

- [ ] **R-6 (retention prune + terminal `list` ordering intact):** the `latestAt ASC` /
  `_updated_at ASC` prune (`lifecycle.rs:57,59,206-213`) and the terminal `last_active_at DESC`
  (`persistence.rs:138`) still order correctly. **Edge / FAIL:** a prune/list ordering regression.
  - **[appended clause (a) — the arm site is unchanged]** `lib.rs` still calls
    `prune_application_data` **once at startup** (`:890`) and **on a 60-minute interval** (`:892-899`,
    `Duration::from_secs(60 * 60)` with the immediate first tick consumed). Quote the call site, the
    interval literal, and the fact that the interval loop is **still spawned** (`tauri::async_runtime::spawn`
    — never `tokio::spawn`). **FAIL:** the prune wired only at startup, or an interval other than
    60 minutes, or the spawn removed.
  
  - **[appended clause (b) — the LIVE bound still holds, as a POSITIVE reading]** With the app running,
    install `qa3240-caps-prune-2` (fixture **#14** in the caps family — one table declaring
    `retention:{maxRows:2}`), **open it once** so its declared table is materialised
    (`materialize_open_declaration`, `commands_window.rs:162`), then drive **3** host-side writes with
    the shipped `application_data_write` from `main` (the shipped, sanctioned path — the same lever
    `installable-apps/functional.md` F-7.36 uses), then **restart** the instance (the startup prune
    fires, `lib.rs:890`) and read the table.
    - **EXPECT:** exactly **2** rows remain and the **oldest** is the one evicted — quote the surviving
      row keys **and** the evicted key. This is the positive control that makes the bound a reading
      rather than an empty equality (G-469: two empty readings are equal).
    - **Then, and separately:** write the same 3 rows again **without** restarting and read the count —
      it is **3**, above the declared bound, until the next pass. **Record that reading explicitly as the
      between-prune window**, and do **not** score it as a FAIL: it is a disclosed residual of the
      declaration-plus-steady-state argument, and it is the reason no row claims "the store can never
      exceed N".
    - **FAIL:** after a restart the table is still above its declared bound (the pruner is not armed —
      a real defect), or the **newest** row was evicted (oldest-first inverted), or the surviving count
      is neither 2 nor 3 in the two readings (say which). **If `qa3240-caps-prune-2` is absent, this
      clause is UNVERIFIED (blocked by ST-6)** — never hand-author the archive.
  
  - **[appended clause (c) — the unit pin]** The shipped deterministic form
    `prune_declared_tables_at` (`lifecycle.rs:154`) still exists with its injected clock, and the
    committed gated scenario still asserts the real prune: `apps/tauri/src-tauri/tests/storage_engine_pg.rs`
    `order_by_validation_scenario` phase **(6)** — a declared `latestAt` table with `maxRows: 2` over
    three rows evicts **exactly one**, the oldest (`b @ T0`), leaving `a` and `c`
    (`storage_engine_pg.rs:913-957`). Run it with `FREDO_TEST_PG=1 cargo test --locked --test
    storage_engine_pg` (the gated contract: a plain run is an immediate no-op — **R-7**).
    - **EXPECT:** green, quoting the phase's own `eprintln!` summary line (*"… declared-latestAt prune
      evicted the oldest row"*) and the two surviving ids.
    - **FAIL:** the phase removed, its assertion relaxed from `evicted.len() == 1`, or the evicted key
      changed from the oldest. **A suite edited to accommodate a lifecycle change is a plan defect — report
      it, never accept "suite updated"** (the same rule R-8.5's edge states for the installable-apps side).
    - **First-green precondition (G-406):** if this gated scenario has **never** been shown green on a
      recent tip, say so in the verdict rather than scoring a red run as a product signal.
  

- [ ] **R-7 (gated PG suite stays OFFLINE by default):** `apps/tauri/src-tauri/tests/storage_engine_pg.rs`
  is gated behind `FREDO_TEST_PG=1`; a plain `cargo nextest run` executes it as an immediate no-op — no
  embedded server, no network, no `.opencode/tmp` writes. The real suite runs ONLY via
  `FREDO_TEST_PG=1 cargo test --locked --test storage_engine_pg`. **Edge / FAIL:** a gated test starting
  a server (or creating a data dir) without `FREDO_TEST_PG=1`, or a default run regressing to require PG.

- [ ] **R-8 (build gates):** `cargo check` (from `apps/tauri/src-tauri/`) zero warnings AND
  `cargo nextest run` green; no `#[allow(...)]`. **Edge / FAIL:** a warning or a red test.

- [ ] **R-9 (no new dependency):** `apps/tauri/src-tauri/Cargo.toml` dependency set unchanged.
  **Edge / FAIL:** a new crate added.

- [ ] **R-10 (architecture boundaries):** `tauri::async_runtime::spawn` (never `tokio::spawn`); no
  cross-application import; row-pipeline code stays in `infrastructure/rtdb/`. **Edge / FAIL:** a
  `tokio::spawn` or a feature→feature import.

## Linked suites (overlapping surface — run alongside)

- [ ] **R-11:** inherit and run `.opencode/tests/postgres-stores/regression.md` (R-1..R-28) — the store
  engine seam + shared pool; R-13/R-14 pin the gated-suite offline/bounded contract, R-17 pins the
  declared-table identifier-quoting contract this spec extends.
- [ ] **R-12:** inherit and run `.opencode/tests/settings/` regression legs — the `settings` table name
  is a frozen contract (`AppStore`→`SettingsStore` rename must not drift it).
- [ ] **R-13:** inherit and run `.opencode/tests/terminal/` regression legs — the terminal `list`
  ordering (`last_active_at DESC`) is a verified caller.

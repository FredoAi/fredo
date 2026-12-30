mod applications;
pub mod infrastructure;
mod runtime;
mod utils;

// Spec #2975 ST-6 — test seam. The cross-engine integration binary
// (`tests/storage_engine_pg.rs`) drives the SAME bounded `PgRuntime` the app
// uses, so the G-263 start/stop/teardown contract is exercised by the real
// primitive (finite timeouts, hard-kill fallback, RAII teardown) instead of a
// test-local copy. `#[doc(hidden)]`: not part of the app's surface.
#[doc(hidden)]
pub use applications::pg_supervisor::runtime::PgRuntime;

// Spec #2975 ST-6 — test seam. The ST-2 startup schema-init registry is populated
// with `applications::terminal::persistence::ensure_table_on_pg` (a `mod applications`
// item, otherwise unreachable from an integration test). The gated cross-engine
// suite drives the SAME terminal initializer through the registry so the boot
// schema-set contract is pinned. `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::terminal::persistence::ensure_table_on_pg as ensure_terminal_table_on_pg;

// Spec #3146 W-3t — test seam. The gated PostgreSQL suite pins the declared-table
// acceptance rule (`installed_apps::scope::resolve_data_scope`, a `mod
// applications` item otherwise unreachable from an integration test) against the
// REAL application-data stores. `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::installed_apps::scope as installed_app_scope;

// Spec #2950 ST-1 — the built-in PostgreSQL client's frozen producer contract
// (`db_client::{types, seam, state}`): wire types, the persistence/credential
// key contract, the G-275 seams and the managed `DbClientState`. The command
// wrappers are registered below; the contract modules are re-exported so the
// frozen surface is reachable (and integration tests can pin it) while the
// ST-2/ST-3/ST-4 consumer bodies are still pending. `#[doc(hidden)]`: not part
// of the app surface.
#[doc(hidden)]
pub use applications::db_client;

// Spec #3023 — the Doom runtime lifecycle contract (`doom::{state, engine,
// commands, ...}`): the shared types + the native in-process engine adapter. The
// commands and the `doom` window consume this surface, so it is re-exported to
// keep it reachable (and avoid dead-code on the window-close entry points).
// `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::doom;

// Spec #2969 ST-4 — the Doom-agent producer surface
// (`llm_server::doom_agent`: the persona, the pure schema-constrained request
// builder, the model-backed `DoomDecisionSource`, and the bounded request audit).
// ST-5 wires the real consumer in the `setup` closure below (the composition root
// constructs `ModelDoomDecisionSource` with `applications::doom`'s vocabulary); the
// module stays re-exported so the frozen producer surface remains reachable.
// `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::llm_server::doom_agent;

// Spec #3232 ST-1 — the companion scoring harness's shared contract
// (`llm_server::engine::score`: the fixture set, the structural expectation model,
// the result/report/skip records, the baseline, and the AC-4 persistence seam).
// The runner (ST-2), the baseline comparison (ST-3) and the CLI subcommand (ST-5)
// consume this surface; the module is re-exported so the frozen contract remains
// reachable (and free of dead-code) while those consumers land in the same round.
// `mod applications` is private, hence the re-export. `#[doc(hidden)]`: not part
// of the app surface.
#[doc(hidden)]
pub use applications::llm_server::engine::score;

// Spec #3099 ST-4 — test seam. The durable companion-offer suite
// (`tests/companion_offer_static_only.rs`) renders the offer through the SAME
// renderer the live paths use (`render_tools`), so the shipped static skills are
// asserted against the real wire shape, not a test-local copy. `mod
// applications` is private, so the renderer is re-exported here.
// `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::llm_server::skills::render_tools as render_companion_tools;

// Spec #3147 ST-1 — the application command manifest
// (`runtime::command_manifest::COMMAND_MANIFEST`): the ONE list of registered
// app commands, consumed by `build.rs` via `include!` to register Tauri's
// application manifest (`tauri_build::AppManifest::commands(...)`). It is
// re-exported here as the crate's public command-surface contract, which is
// what keeps the constant live in the app crate (its drift guards live beside
// it under `#[cfg(test)]`). `mod runtime` is private, hence the re-export.
pub use runtime::command_manifest::COMMAND_MANIFEST;

// Spec #3147 ST-2 — the installed-application package trust boundary
// (`installed_apps::{manifest, archive, store, commands_install}`): zip ingest,
// manifest validation, the frozen refusal vocabulary, hash pinning and the
// on-disk install root. The command wrappers are registered below; the contract
// modules are re-exported so the frozen surface is reachable by ST-3/ST-4/ST-5
// (scheme handler, window lifecycle, theme push) and by the unit tests that pin
// it. `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::installed_apps;

// Spec #3465 ST-1 — the apps-only TELEPORT DESTINATION predicate
// (`applications::companion_binding::state::is_teleport_destination_label`):
// ONE rule with TWO mirrors (this host predicate and
// `apps/ui/src/shared/window-system/windowIdentity.ts::isTeleportDestinationLabel`).
// `mod applications` is private, so the shared contract is re-exported to keep it
// reachable as the crate's public surface (and live — no dead-code warning) while
// the host decision itself refuses home (`main`) as `HomeDestination`.
// `#[doc(hidden)]`: not part of the app surface.
#[doc(hidden)]
pub use applications::companion_binding::state::is_teleport_destination_label;

use std::sync::{Arc, Mutex};
use std::time::Duration;
use applications::terminal::state::TerminalState;
use infrastructure::comm::bus::EventBus;
use infrastructure::application_data::commands::ApplicationDataState;
use infrastructure::application_data::envelope::ApplicationRowNotification;
use infrastructure::application_data::projection::{install_row_upsert_observer, MemoryUpsertObserver, ProjectionEngine, RowUpsertObserver};
use infrastructure::application_data::registry::DeclarationRegistry;
use infrastructure::application_data::store::ApplicationDataStore;
use infrastructure::application_data::watch::{run_watch_flush_task, NotificationSink, WatchRegistry};
use infrastructure::rtdb::commands::IngestRow;
use infrastructure::rtdb::cache::{
    prune_with_knobs, run_writer_task as run_rtdb_writer_task, RtdbCache,
};
use infrastructure::rtdb::commands::{Rtdb, RtdbState};
use telemetry_domain::classifier::{IngestClassifier, IngestClassifierState};
use infrastructure::rtdb::flush::{run_flush_task, FlushLoop};
use infrastructure::rtdb::health::{
    spawn_publisher as spawn_stream_health_publisher, stream_health_force, StreamHealthMonitor,
    StreamHealthState,
};
use infrastructure::rtdb::project::RowDelivery;
use infrastructure::rtdb::store::{
    RtdbStore, RTDB_DEFAULT_MAX_ROWS, RTDB_DEFAULT_RETENTION_DAYS, RTDB_MAX_ROWS_KEY,
    RTDB_RETENTION_DAYS_KEY,
};
use infrastructure::rtdb::subscriptions::SubscriptionRegistry;
use infrastructure::storage::engine::{EngineHandle, StorageEngineState};
use infrastructure::storage::application_store::{self, DynamicTableStore};
use infrastructure::storage::memory_projection::MemoryProjection;
use infrastructure::storage::span_store::SpanStore;
use infrastructure::storage::{SettingsStore, MEMORY_ENABLED_KEY};
use infrastructure::telemetry::metrics_collector::MetricCollector;
use infrastructure::telemetry::log::{LogBridgeLayer, LogCollector, LOG_COLLECTOR_CELL};
use infrastructure::telemetry::SpanCollector;
use runtime::AppRuntime;
use tauri::Manager;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;
use tracing_subscriber::EnvFilter;

/// A `NotificationSink` that emits application-data batches through the `EventBus`
/// (the ONLY sanctioned emission path) on the `"fredo-stream-event"` channel.
struct EventBusSink {
    app: tauri::AppHandle,
}

impl NotificationSink for EventBusSink {
    fn emit(&self, notifications: &[ApplicationRowNotification]) {
        let bus = self.app.state::<EventBus>();
        bus.emit_application_delivery_batch(notifications);
    }
}

/// The ONE canonical-upsert observer: feeds canonical-table watches, the
/// declared-row projection engine (which then fans declared changes back into
/// the same watch registry), and — since Spec #3142 ST-5 — the durable
/// agent-memory projection's session-end trigger.
struct ApplicationDataUpsertObserver {
    engine: Arc<ProjectionEngine>,
    memory: Arc<MemoryUpsertObserver>,
    watches: Arc<WatchRegistry>,
}

#[async_trait::async_trait]
impl RowUpsertObserver for ApplicationDataUpsertObserver {
    async fn on_row_upsert(&self, row: &IngestRow, changed_fields: &[String]) {
        self.watches.on_canonical_row(row, changed_fields);
        self.engine.on_row_upsert(row, changed_fields).await;
        // LAST, so the engine's in-flight overlay already holds this row when the
        // memory member's spawned group read runs (the overlay is what covers the
        // ~30 ms write-behind lag). The member only SPAWNS work — the awaited
        // ingest path returns long before the projection finishes.
        self.memory.on_row_upsert(row, changed_fields).await;
    }
}

/// One declared-table retention prune cycle; every eviction fans out into the
/// watch registry as a `remove` notification (the function itself returns the
/// evictions and emits nothing).
async fn prune_application_data(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<Arc<ApplicationDataState>>() else {
        return;
    };
    match infrastructure::application_data::lifecycle::prune_declared_tables(
        &state.meta,
        &state.tables,
        &state.app_store,
    ) {
        Ok(evicted) if !evicted.is_empty() => {
            let removed = evicted.len();
            state.watches.handle_declared_changes(&evicted);
            tracing::info!(target: "fredo::application_data", removed, "declared retention prune");
        }
        Ok(_) => {}
        Err(e) => tracing::error!(
            target: "fredo::application_data",
            error = %e,
            "declared retention prune failed"
        ),
    }
}

/// Spec #3192 ST-2 — install the macOS application menu whose Quit item routes
/// through `infrastructure::app_lifecycle::quit`.
///
/// A failure is logged and never fatal: the tray `Quit` item remains the
/// guaranteed quit surface (R-2d), and the process is never left unquittable.
#[cfg(target_os = "macos")]
fn install_app_menu(app: &tauri::AppHandle) {
    if let Err(error) = infrastructure::tray::install_app_menu(app) {
        tracing::error!(
            target: "fredo::app_lifecycle",
            error = %error,
            "could not install the macOS application menu; Cmd+Q will not quit — the \
             tray Quit item does"
        );
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(launch: infrastructure::launch::LaunchMode) {
    // Spec #3192 ST-3 (R-4) — the second-launch hand-off, at the very TOP of the
    // launch path, BEFORE `AppRuntime::new()` and the builder: a launch that
    // finds a resident instance asks it to focus (or rebuild) its `main` window
    // and returns, so it never starts a second PostgreSQL cluster, never binds
    // the OTLP ports, never installs a second tray icon and never opens a
    // second window.
    //
    // Detection is a CONNECT with a time-bounded read on THIS environment's IPC
    // pipe (`single_instance::probe_existing_instance` →
    // `CliCommand::OpenMainWindow`) — never a bind, and capped at 1500 ms, so a
    // cold start can never be blocked by it. `PgDataDirLock` and the
    // bind-or-fail OTLP receivers remain the structural one-owner guarantee for
    // the cold-launch race (both processes probing before either serves the
    // pipe); this probe is the user-experience layer only.
    //
    // Spec #3193 ST-1 (R-1): the probe is MODE-AWARE. The probe's verb IS "show
    // the main window" (`CliCommand::OpenMainWindow` → `ensure_main_window`), so a
    // background/login launch asks the silent `CliCommand::Ping` instead — a
    // resident instance answers it without touching a window, and the second
    // process exits without starting a stack and without popping a window at
    // sign-in. A foreground launch keeps the historical verb byte-for-byte.
    if infrastructure::single_instance::probe_existing_instance(launch) {
        return;
    }

    let _runtime = AppRuntime::new();

    // Spec #2944 ST-2 (R-1.2/R-4.1): resolve this process's local
    // test-environment configuration ONCE from the `FREDO_*` variables. With no
    // `FREDO_*` set every value is the legacy literal (MCP 9223, OTLP
    // 4317/4318, pipe `\\.\pipe\fredo-ipc`, title `Fredo`), so the single-env
    // path is byte-identical.
    let env_config = infrastructure::env::EnvConfig::from_env();
    // The per-env title for the `RunEvent::Ready` re-assert below.
    let window_title = env_config.window_title();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init());

    #[cfg(debug_assertions)]
    let builder = builder.plugin(
        tauri_plugin_mcp_bridge::Builder::new()
            .bind_address("127.0.0.1")
            // Spec #2944 ST-2 (R-4.1/R-4.2): each environment's MCP bridge binds
            // its OWN loopback base port. The driver targets an environment by
            // this port as its explicit `appIdentifier`; there is no shared
            // default-app port. `bind_address` stays loopback-only.
            .base_port(env_config.mcp_base_port)
            .build()
    );

    // Spec #3147 ST-3 — the installed-application origin.
    //
    // Registering the `fredoapp` scheme is what makes an installed application a
    // DOCUMENT at an origin the host does not own: Tauri maps it to
    // `fredoapp://localhost` on macOS/Linux and `http://fredoapp.localhost` on
    // Windows/Android, both of which differ from the host's
    // `tauri://localhost` / `http://tauri.localhost`. The handler (`scheme.rs`)
    // owns routing, verify-at-serve and the child document's CSP; it is
    // registered here unconditionally (not debug-only) because the origin is the
    // product's isolation mechanism.
    //
    // This registration performs NO work: it stores a closure. No window is
    // created, no install directory is read and no document is built until a
    // request arrives — which is what keeps R-5.5's "nothing installed-app-shaped
    // happens at startup" true.
    let builder = builder.register_uri_scheme_protocol(
        applications::installed_apps::scheme::INSTALLED_APP_SCHEME,
        |context, request| {
            applications::installed_apps::scheme::handle_uri_request(
                context.app_handle(),
                request,
            )
        },
    );

    // Spec #3192 ST-2 — ONE menu-event dispatch. The tray registers its own
    // `on_menu_event` (`install_tray`); this app-wide handler is where the macOS
    // application-menu Quit item arrives. Both feed
    // `infrastructure::tray::dispatch_menu_event`, so `Open`/`Quit` have exactly
    // one implementation each and an unknown id is ignored.
    builder
        .on_menu_event(infrastructure::tray::dispatch_menu_event)
        .setup(|app| {
            // The setup closure is `'static`, so it re-reads the same `FREDO_*`
            // variables through the ONE resolver (`EnvConfig`) — resolution logic
            // is never duplicated, and the read is idempotent.
            let env_config = infrastructure::env::EnvConfig::from_env();

            // Spec #2944 ST-2 (R-2.2): per-environment window identity. The
            // legacy path (no `FREDO_ENV_ID`) keeps the title `Fredo`; an
            // isolated env titles the window `Fredo [<envId>]`.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(&env_config.window_title());
            }

            // Spec #3192 ST-1 — the resident shell's ONE policy bit. It starts
            // `false`, so the `RunEvent::ExitRequested` gate below still lets a
            // window close exit exactly as before (inert-safe); the tray (ST-2)
            // flips it once its icon is really built (R-2d).
            app.manage(infrastructure::app_lifecycle::ResidentShellState::default());

            // Spec #3504 ST-4 — the host-internal local-backend manager: the ONE
            // owner of every third-party application's declared backend. It is
            // EMPTY at boot — registering it reads no registry and starts no
            // backend; `installed_app_open` / `installed_app_close` / the
            // management commands / the window `Destroyed` hook / `RunEvent::Exit`
            // are its only callers. No command, grant or capability is added.
            app.manage(applications::installed_apps::local_backend::LocalBackendManager::default());

            // Spec #3192 ST-2 — the ONE tray icon: a native menu of `Open`, a
            // separator and `Quit`. A failure is logged and never fatal: the
            // `tray_installed` bit stays `false`, so closing the window keeps the
            // pre-feature behaviour (exit) instead of stranding a process with no
            // way back (R-2d).
            if let Err(error) = infrastructure::tray::install_tray(app.handle()) {
                tracing::error!(
                    target: "fredo::app_lifecycle",
                    error = %error,
                    "the tray could not be installed; closing the main window will exit \
                     as it did before the resident shell"
                );
            }

            // Spec #3192 ST-2 — macOS resident correctness. Tauri reports both the
            // last-window close and a system quit as `ExitRequested { code: None }`,
            // so the platform's own Quit item must not be what quits Fredo: the
            // application menu is replaced with one whose Quit handler calls
            // `app_lifecycle::quit` (a programmatic `code: Some(0)` exit), which is
            // what lets the exit gate stay uniform on every platform.
            #[cfg(target_os = "macos")]
            install_app_menu(app.handle());

            // Spec #2977 ST-6 (G-275): the ONE app-data-dir resolver. A non-blank
            // `FREDO_DATA_DIR` redirects the app-data dir to an in-repo fixture; the
            // managed-PG install dir + lock stay
            // on the OS dir (`applications::pg_supervisor`), so a fixture run reuses the
            // existing install. Inert when unset (the default path is byte-identical).
            let data_dir = infrastructure::storage::boot_config::resolve_app_data_dir(
                &app.path()
                    .app_data_dir()
                    .expect("Failed to resolve app data dir"),
            );

            // -- Shared storage-engine seam (Spec #2975 ST-2; #2979 CU-2) ------
            // The swap-once `EngineHandle`, built BEFORE the supervisor starts.
            // Since Spec #2979 CU-2 the data plane is PostgreSQL-only: the handle
            // starts PENDING and the supervisor's background pool build installs
            // the PostgreSQL engine once the managed server is ready. Until then
            // a data-plane op fails closed (R-3.2) — it never serves from SQLite.
            // The startup schema set is materialized on the CANDIDATE pool by the
            // registered initializers below, BEFORE the pool is installed.
            let engine_handle = EngineHandle::new_pending();

            // -- Settings store (Spec #3005 ST-2) ------------------------------
            // `SettingsStore` holds the volatile, PG-hydrated synchronous settings
            // cache plus the JSON boot KV. The async data plane (`get`/`set`) sits
            // ON the shared handle; the setup closure below reads config via the
            // synchronous cache (hydrated on pool-ready in the supervisor).
            let app_store = Arc::new(
                SettingsStore::open(engine_handle.clone(), &data_dir)
                    .expect("Failed to open settings store"),
            );
            app.manage(app_store.clone());

            // -- Storage-engine state (Spec #3005 ST-3) -------------------------
            // PostgreSQL is the ONLY data-plane engine; the engine selector is
            // gone. The swap-once handle starts Pending and the supervisor installs
            // the pool on its (lazy) readiness leg.
            let storage_state = StorageEngineState::new(engine_handle.clone());
            // Spec #2975 ST-2 rework: register the startup schema initializers
            // BEFORE the supervisor starts, so the registry is populated before
            // the background task can reach pool-ready (no timing race). They run
            // against the candidate PostgreSQL pool pre-install, so the full
            // startup schema set exists before any application op. The SQLite path
            // below keeps creating the same schema on SQLite.
            storage_state.register_pg_schema_init(Arc::new(|pool: &sqlx::PgPool| {
                ApplicationDataStore::ensure_schema_on_pg(pool)
            }));
            storage_state.register_pg_schema_init(Arc::new(|pool: &sqlx::PgPool| {
                applications::terminal::persistence::ensure_table_on_pg(pool)
            }));
            // Spec #3011 ST-3 / CU-2: materialize the Doom save feature table
            // (`feature_doom_save`) on the CANDIDATE pool BEFORE it is installed
            // (fail-closed — a failed init installs nothing), so a Doom resume
            // read/write resolves the table without an ad-hoc create. Mirrors the
            // Terminal precedent above; `ensure_table_on_pg` delegates to the ONE
            // `DynamicTableStore` DDL builder.
            storage_state.register_pg_schema_init(Arc::new(|pool: &sqlx::PgPool| {
                applications::doom::save::ensure_table_on_pg(pool)
            }));
            // Spec #2976 ST-7: the six slice-3 canonical tables (three `*_rows`
            // for RtdbStore + three telemetry tables) exist on the candidate
            // pool BEFORE it is installed (fail-closed: a failed init installs
            // NOTHING).
            storage_state.register_slice3_pg_schema_inits();
            app.manage(storage_state);

            // -- Embedded-PostgreSQL supervisor (Spec #2974 ST-3) --------------
            // Spec #3005 ST-3: PostgreSQL is the ONLY engine, so the supervisor
            // always starts (no selector, no opt-out). It acquires the exclusive
            // data-dir lock BEFORE the orphan sweep and LAZILY starts the postmaster
            // on a background task: `setup` NEVER awaits the boot (G-273/R-2.3), so
            // the webview shell renders while PostgreSQL starts.
            applications::pg_supervisor::start_supervisor(app.handle());

            // -- DynamicTableStore (generic typed-column store for applications) --------
            // Spec #2975 ST-4: the store holds an `Arc<EngineHandle>` clone of the
            // ONE shared engine; its SQLite statements are byte-identical to the
            // incumbent path, PostgreSQL is the 1:1 translated dialect.
            let application_store = Arc::new(
                DynamicTableStore::open(engine_handle.clone()).expect("Failed to open DynamicTableStore"),
            );
            app.manage(application_store.clone());

            // -- Terminal persisted session records (Spec #2935 ST-2) ----------
            // Materialize the record table on the CANDIDATE PostgreSQL pool via
            // the schema-init registry above (`ensure_table_on_pg`), which runs
            // PRE-install — so no data-plane call is needed here while the pool
            // is still pending (Spec #2979 CU-2; R-3.2 fail-closed).

            // -- Tracing subscriber initialization (Spec #408; reload #3005 ST-2) --
            // Initialize before any tracing::info!/warn!/error! calls.
            // Uses a deferred LogBridgeLayer that reads from LOG_COLLECTOR_CELL,
            // which is set after LogCollector creation below.
            //
            // Spec #3005 ST-2 (R-2.4): the subscriber initializes at INFO and
            // retains a `reload` handle. PostgreSQL is not up yet, so the persisted
            // `tracing.logging_level` cannot be read synchronously; `hydrate`
            // applies it through the retained handle later (a single `.init()`,
            // never a re-init).
            {
                let (filter_layer, reload_handle) =
                    tracing_subscriber::reload::Layer::<EnvFilter, tracing_subscriber::Registry>::new(
                        EnvFilter::new("INFO"),
                    );

                tracing_subscriber::registry()
                    .with(filter_layer)
                    .with(tracing_subscriber::fmt::layer()
                        .with_target(true)
                        .with_level(true)
                        .compact())
                    .with(LogBridgeLayer::new())
                    .init();

                app.state::<Arc<SettingsStore>>()
                    .set_log_level_sink(Box::new(move |level: &str| {
                        if let Ok(filter) = EnvFilter::try_new(level) {
                            let _ = reload_handle.reload(filter);
                        }
                    }));
            }

            // -- Local test-environment wiring (Spec #2944 ST-2) ---------------
            // Log the resolved environment so the endpoints/identity a live run
            // actually bound are observable (R-2.2/R-4.1 evidence). Isolated
            // runs only — the legacy path logs nothing new.
            if env_config.is_isolated() {
                tracing::info!(
                    target: "fredo::env",
                    env_id = env_config.env_id.as_deref().unwrap_or(""),
                    app_identity = %env_config.app_identity(),
                    mcp_port = env_config.mcp_base_port,
                    otlp_grpc = env_config.ingest_grpc_port,
                    otlp_http = env_config.ingest_http_port,
                    pipe = %env_config.cli_pipe,
                    "isolated test environment resolved"
                );
            }

            // The companion artifact dir is a persisted setting; an isolated env
            // injects its own value so each environment's engine log lands in
            // its own dir (R-1.2 / AC-27). Inert on the legacy path (see
            // `companion_env_overrides`). There is no port any more: the engine
            // is in-process, so no listener is isolated.
            applications::llm_server::apply_companion_env_overrides(app.handle(), &env_config);

            // -- In-process companion engine state (Spec #3141 ST-1) -----------
            // The engine lives on ONE owned OS thread (LlamaContext/MtpSession
            // are `!Send`); commands talk to it through the bounded handle.
            app.manage(applications::llm_server::commands::CompanionEngineState::default());

            // -- Companion one-shot source for the package security check (Spec #3491 ST-3)
            // The composition root installs the engine adapter into the shared
            // Tauri-managed holder the advisory package check reads — the ONLY place
            // both `infrastructure::companion` and the companion engine application
            // are visible. Constructing the holder is the entire startup work: no
            // engine start and no archive read; the check runs only on an explicit
            // IPC invocation, never from this closure.
            let companion_one_shot_state =
                infrastructure::companion::CompanionOneShotState::default();
            companion_one_shot_state.set(Arc::new(
                applications::llm_server::engine::stream::EngineCompanionOneShot::new(
                    app.handle().clone(),
                ),
            ));
            app.manage(companion_one_shot_state);

            // -- Companion launch auto-start (Spec #3180 ST-2) -----------------
            // A fresh install must be up and healthy without the user finding
            // the setup step. The start is hydration-gated, model-files-gated,
            // process-once and SPAWNED: `setup` returns immediately, so boot is
            // never blocked by the (up to 120 s) model load.
            applications::llm_server::start_companion_engine_on_launch(app.handle());

            // -- Login-entry migration (Spec #3193 ST-2, R-3) ------------------
            // The retired login entry launched the headless daemon
            // (`"<exe>" ingest`). An entry THIS product owns is rewritten in
            // place to the current `"<exe>" --background` form, preserving the
            // enabled state; a value owned by anything else (a different
            // executable) is left byte-identical. SPAWNED, never awaited: the
            // bounded `reg.exe` call can neither block nor fail startup, and a
            // failure is logged. A no-op off Windows.
            applications::settings::autostart::spawn_startup_migration(app.handle().clone());


            // -- Doom native engine state (Spec #3023 ST-2) --------------------
            // The native in-process Doom engine session (exactly-one) lives in
            // this state and is driven via the `applications::doom` commands
            // registered below. There is NO child process and no loopback port:
            // teardown is take-and-drop, so no orphan is constructible (G-263).
            app.manage(applications::doom::engine::DoomEngineState::default());

            // -- Doom autoplay state (Spec #2969 ST-5) -------------------------
            // The ONE autoplay run's stop flag + last status; the
            // `start_doom_autoplay` / `stop_doom_autoplay` /
            // `get_doom_autoplay_status` commands below own it.
            app.manage(applications::doom::commands::DoomAutoplayState::default());

            // -- Doom fine-tuning dataset state (Spec #3032 ST-3) --------------
            // The opt-in capture gate's writer + the resolved dataset directory
            // (`<app_data_dir>/doom-dataset/`, `FREDO_DOOM_DATASET_DIR` test
            // override) resolved from the ONE app-data-dir resolver above. The
            // writer is built lazily — default OFF builds none and creates no
            // dataset file (R-5). Shared (`Arc`) so the export IPC and the loop
            // (ST-2) use the SAME instance / `export_in_progress` guard (AC3).
            app.manage(Arc::new(
                applications::doom::commands::DoomDatasetState::new(&data_dir),
            ));

            // -- Doom Mode state (Spec #2970 ST-2) -----------------------------
            // The single source of truth for "is Doom Mode active" (G-124); the
            // `enter_doom_mode` / `exit_doom_mode` / `get_doom_mode_status`
            // commands below own it. The mode is NEVER persisted.
            app.manage(applications::doom::mode::DoomModeState::default());

            // -- Companion target binding (Spec #3293 ST-2) --------------------
            // The ONE host-owned record of the application AND window/instance a
            // successful teleport landed in; every webview mirrors it through
            // `companion_binding_get` + the `companion-binding:changed` broadcast.
            // In-memory by design: a restart must not resurrect a dead binding.
            app.manage(applications::companion_binding::state::CompanionBindingState::default());

            // -- Companion performance-mode suppression (Spec #2970 ST-2) ------
            // The ONE provider-agnostic boolean that gates the companion
            // voice/audio pipeline while Doom Mode is active. Shared
            // infrastructure so ST-3 (`infrastructure/voice` + `llm_server`) can
            // read it without importing `applications::doom`.
            app.manage(infrastructure::companion::PerformanceModeState::default());

            // -- Doom decision source (Spec #2969 ST-5, binding decision 1) ----
            // The composition root selects the decision source from
            // `FREDO_DOOM_AGENT_DECISION_SOURCE` (`model` default, `scripted`
            // lever) and installs it into the shared Tauri-managed holder.
            // Neither application imports the other — this is the only place both
            // `applications::doom` and `applications::llm_server` are visible. The
            // scripted lever is inert unless explicitly selected; if its script
            // cannot be loaded no source is installed, so a start reports a typed
            // `NotReady` instead of silently falling back to the model.
            let doom_decision_state =
                infrastructure::companion::doom_decision::DoomDecisionSourceState::default();
            let doom_source = applications::doom::decision::decision_source_from_env();
            if doom_source == applications::doom::decision::DOOM_AGENT_SOURCE_SCRIPTED {
                match applications::doom::decision::ScriptedDecisionSource::from_env() {
                    Ok(scripted) => doom_decision_state.set(Arc::new(scripted)),
                    Err(error) => tracing::error!(
                        target: "fredo::doom",
                        error = %error,
                        "the scripted Doom decision source could not be loaded; \
                         start_doom_autoplay will report NotReady"
                    ),
                }
            } else if doom_source == applications::doom::decision::DOOM_AGENT_SOURCE_LOCAL {
                // The deterministic, model-independent local route source
                // (Spec #3039 ST-7): the `local` selector installs it; the
                // `model` default is unchanged.
                doom_decision_state.set(Arc::new(
                    applications::doom::local_route::LocalRouteSource::new(),
                ));
            } else {
                doom_decision_state.set(Arc::new(
                    applications::llm_server::doom_agent::ModelDoomDecisionSource::new(
                        app.handle().clone(),
                        applications::doom::actions::action_vocabulary_json(),
                    ),
                ));
            }
            app.manage(doom_decision_state);

            // -- Terminal state ------------------------------------------------
            app.manage(Mutex::new(TerminalState::new()));
            // Cold-launch one-shot handshake (Spec #2940 ST-8): the armed
            // `fredo open-terminal` intent a freshly created window drains on
            // its first `list_terminal_sessions`.
            app.manage(applications::terminal::commands::PendingTerminalOpen::default());

            // -- EventBus (RTDB row-batch emitter for "fredo-stream-event") ----
            // The ONLY sanctioned emission path to the webview: RTDB row
            // batches via emit_row_delivery_batch (Spec #2788 P5.1 — the v1
            // raw/legacy emission paths and the persistence writer are gone).
            app.manage(EventBus::new(app.handle().clone()));

            // -- Telemetry: SpanStore + SpanCollector (Spec #396) --------------
            // REQ-1: Create SpanStore on the ONE shared engine handle
            // (Spec #2976 ST-5): the shared PostgreSQL pool once installed. The
            // telemetry + metrics tables are materialized on the CANDIDATE pool by
            // `register_slice3_pg_schema_inits` PRE-install, so no data-plane
            // schema call is made here while the pool is still pending (Spec #2979
            // CU-2; R-3.2 fail-closed).
            let span_store = Arc::new(
                SpanStore::open(engine_handle.clone()).expect("Failed to open SpanStore"),
            );
            app.manage(span_store.clone());

            // REQ-11 / REQ-13 / REQ-7: register the startup defaults. Spec #3005
            // ST-2: `hydrate` seeds each default ONLY when PostgreSQL has no row
            // for the key, so a persisted user value survives a restart (R-2.1).
            {
                let store_ref = app.state::<Arc<SettingsStore>>();
                store_ref.register_default("tracing.enabled", "true");
                store_ref.register_default("tracing.retention_days", "7");
                store_ref.register_default("tracing.metrics_enabled", "true");
                store_ref.register_default("tracing.metrics_aggregation_s", "60");
                store_ref.register_default("tracing.logging_enabled", "true");
                store_ref.register_default("tracing.logging_level", "INFO");
                // Spec #3448 ST-4 (C-8): the agent-memory toggle is registered OFF
                // **by operator decision pending a design review**, not as unfinished
                // work — turning memory on by default injects text into every
                // session's prompt, and that design is not settled. DO NOT "finish"
                // this as a tidy-up: the value is a decision, and
                // `memory_read.rs`'s `the_registered_default_is_off_by_operator_decision`
                // asserts it. The same key is what the renderer reads
                // (`MEMORY_ENABLED_KEY`); `FREDO_MEMORY_ENABLED` is the on/off override.
                store_ref.register_default(MEMORY_ENABLED_KEY, "false");
            }

            // REQ-9: Run retention cleanup on startup (pre-hydration reads default).
            let store_ref = app.state::<Arc<SettingsStore>>();
            let retention_days: i64 = store_ref
                .cached_get("tracing.retention_days")
                .ok()
                .flatten()
                .and_then(|v| v.parse().ok())
                .unwrap_or(7);
            match tauri::async_runtime::block_on(span_store.delete_expired(retention_days)) {
                Ok(deleted) => {
                    if deleted > 0 {
                        tracing::info!(target: "fredo::telemetry", deleted, "retention cleanup");
                    }
                }
                Err(e) => tracing::error!(target: "fredo::telemetry", error = %e, "retention cleanup error"),
            }

            // Create MetricCollector and register as Tauri state.
            let metric_collector = Arc::new(MetricCollector::new(
                span_store.clone(),
                Arc::clone(&*app.state::<Arc<SettingsStore>>()),
            ));
            app.manage(metric_collector.clone());

            // Create SpanCollector and register as Tauri state.
            let collector = Arc::new(SpanCollector::new(span_store.clone(), Arc::clone(&*app.state::<Arc<SettingsStore>>())));
            app.manage(collector.clone());

            // -- LogCollector (Spec #408) -------------------------------------
            // Create LogCollector, register as Tauri state, and set the global
            // OnceLock so the LogBridgeLayer (initialized earlier) starts capturing.
            let log_collector = Arc::new(LogCollector::new(
                span_store.clone(),
                Arc::clone(&*app.state::<Arc<SettingsStore>>()),
            ));
            // Set the global OnceLock for the LogBridgeLayer
            let _ = LOG_COLLECTOR_CELL.set(log_collector.clone());
            app.manage(log_collector.clone());

            // REQ-6: Background flush every 1 second (5-second idle timeout).
            let flush_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(1));
                loop {
                    interval.tick().await;
                    let collector = flush_handle.state::<Arc<SpanCollector>>();
                    let flushed = collector.flush_if_needed().await;
                    if flushed > 0 {
                        tracing::info!(target: "fredo::telemetry", flushed, "spans flushed from timer");
                    }
                }
            });

            // REQ-17: Background metrics flush every 1 second.
            let metrics_flush_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(1));
                loop {
                    interval.tick().await;
                    let mc = metrics_flush_handle.state::<Arc<MetricCollector>>();
                    let flushed = mc.flush_if_needed().await;
                    if flushed > 0 {
                        tracing::info!(target: "fredo::telemetry", flushed, "metrics flushed from timer");
                    }
                }
            });

            // REQ-7: Background log flush every 1 second.
            let log_flush_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(1));
                loop {
                    interval.tick().await;
                    let lc = log_flush_handle.state::<Arc<LogCollector>>();
                    let flushed = lc.flush_if_needed().await;
                    if flushed > 0 {
                        tracing::info!(target: "fredo::telemetry", flushed, "log buffer flushed");
                    }
                }
            });

            // REQ-7: Background orphan sweep every 60 seconds (5-minute timeout).
            let sweep_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(60));
                loop {
                    interval.tick().await;
                    let collector = sweep_handle.state::<Arc<SpanCollector>>();
                    let swept = collector.sweep_orphans().await;
                    if swept > 0 {
                        tracing::info!(target: "fredo::telemetry", swept, "orphan sweep completed");
                    }
                    // REQ-4: Feed orphan count to MetricCollector
                    if swept > 0 {
                        let mc = sweep_handle.state::<Arc<MetricCollector>>();
                        mc.record_orphan_count(swept);
                    }
                }
            });

            // -- RTDB row store (Spec #2788 P1.2; engine-selected #2976 ST-7) ---
            // Typed rows (chat_rows / tool_use_rows / agent_session_rows) behind
            // an LRU row cache with a ~30 ms write-behind flush task, routed
            // through the ONE shared `EngineHandle` (PostgreSQL-only since Spec
            // #2979 CU-2). The three `*_rows` tables are materialized on the
            // CANDIDATE pool by `register_slice3_pg_schema_inits` PRE-install, so
            // no data-plane schema call is made here while the pool is pending.
            // telemetry_spans is never touched.
            let rtdb_store = Arc::new(
                RtdbStore::open(engine_handle.clone()).expect("Failed to open RtdbStore"),
            );
            let (rtdb_cache, rtdb_rx) = RtdbCache::new(Arc::clone(&rtdb_store));
            app.manage(rtdb_cache.clone());

            // -- RTDB live pipeline (Spec #2788 P2.3) --------------------------
            // Registry (P2.2) + flush loop + eviction routing, behind
            // `Arc<Rtdb>` Tauri state. Emission goes through the EventBus's
            // emit_row_delivery_batch (the ONLY sanctioned RTDB emission
            // path) — ONE batch IPC envelope per drained window chunk
            // (F-33 fix, W-1), never one IPC event per row.
            let rtdb_registry = Arc::new(SubscriptionRegistry::new());
            let rtdb_emit_handle = app.handle().clone();
            let rtdb_flush = Arc::new(FlushLoop::new(Arc::new(
                move |deliveries: &[RowDelivery], replay_complete_query_id: Option<&str>| {
                    let bus = rtdb_emit_handle.state::<EventBus>();
                    bus.emit_row_delivery_batch(deliveries, replay_complete_query_id);
                },
            )));
            let rtdb: RtdbState = Arc::new(Rtdb::new(
                Arc::clone(&rtdb_cache),
                rtdb_registry,
                Arc::clone(&rtdb_flush),
            ));
            // RTDB ingest classifier (Spec #2788 P3.1): owns the correlation
            // maps (ported from the deleted v1 adapter + ECE relationship
            // registry) and classifies spans/events into row upserts. The
            // OTLP receivers + IPC dispatcher consume this state.
            // Spec #3201 ST-7g: `IngestClassifier::new(sink)` — the port is
            // `Arc<dyn RowSink>` and `Rtdb` is its one implementation. The typed
            // binding is the unsizing coercion site (no box, no adapter).
            let sink: Arc<dyn telemetry_domain::RowSink> = rtdb.clone();
            let classifier = IngestClassifierState::new(IngestClassifier::new(sink));
            app.manage(rtdb);
            app.manage(classifier);

            // -- Application-owned data layer (Spec #2896 ST-4) --------------------
            // Declared, backend-owned, persistent per-application tables: compose
            // the declaration registry + projection engine here, install the
            // projection observer UNCONDITIONALLY (never gated by a watch/read/
            // open UI — R-4.2), and make the watch registry the declared-row
            // sink. Canonical-table watches are fed by the same observer.
            let application_meta = Arc::new(
                ApplicationDataStore::open(engine_handle.clone())
                    .expect("Failed to open ApplicationDataStore"),
            );
            // The metadata tables are materialized on the CANDIDATE pool by the
            // registered `ApplicationDataStore::ensure_schema_on_pg` PRE-install, so
            // no data-plane schema call is made here while the pool is pending
            // (Spec #2979 CU-2; R-3.2 fail-closed).
            let application_registry = Arc::new(DeclarationRegistry::new(
                application_meta.clone(),
                application_store.clone(),
            ));
            // Re-materialize every persisted declaration (R-4.4: a restart over
            // an existing store preserves the declared rows).
            match application_registry.materialize_persisted() {
                Ok(materialized) if !materialized.is_empty() => tracing::info!(
                    target: "fredo::application_data",
                    tables = materialized.len(),
                    "persisted declared tables re-materialized"
                ),
                Ok(_) => {}
                Err(errors) => tracing::warn!(
                    target: "fredo::application_data",
                    error = %errors.join("; "),
                    "declared table re-materialization reported errors"
                ),
            }
            let application_engine = Arc::new(
                ProjectionEngine::new(
                    engine_handle.clone(),
                    application_meta.clone(),
                    application_store.clone(),
                )
                .expect("Failed to open application-data projection engine"),
            );
            let application_watches = Arc::new(WatchRegistry::new(Arc::new(EventBusSink {
                app: app.handle().clone(),
            })));
            application_engine.set_declared_row_observer(application_watches.clone());
            // -- Durable agent memory (Spec #3142 ST-5) --------------------------
            // The deterministic episode writer over the SAME shared engine handle,
            // managed as state AND composed into the ONE observer below. Opening it
            // touches no pool (the memory tables are materialized PRE-install by the
            // third registered slice-3 initializer), so this is a pure composition.
            let memory_projection = Arc::new(
                MemoryProjection::open(engine_handle.clone())
                    .expect("Failed to open the memory projection"),
            );
            app.manage(memory_projection.clone());
            // ONE observer slot: a composite feeding canonical watches, the
            // projection engine AND the memory member. Installing any single
            // member alone would silently drop the others' work — canonical-table
            // watches (contract (c) `applicationId: null`) would go un-fed, and the
            // session-end memory trigger would never fire.
            let memory_member = Arc::new(MemoryUpsertObserver::new(
                memory_projection.clone(),
                application_engine.clone(),
            ));
            install_row_upsert_observer(Arc::new(ApplicationDataUpsertObserver {
                engine: application_engine.clone(),
                memory: memory_member,
                watches: application_watches.clone(),
            }));
            app.manage(Arc::new(ApplicationDataState {
                data_dir: data_dir.clone(),
                meta: application_meta.clone(),
                tables: application_store.clone(),
                app_store: app_store.clone(),
                registry: application_registry,
                engine: application_engine.clone(),
                watches: application_watches.clone(),
                rtdb_store: rtdb_store.clone(),
            }));
            // Watch flush task: emits due coalescing windows (~5 ms cadence).
            let application_flush = application_watches.clone();
            tauri::async_runtime::spawn(async move {
                run_watch_flush_task(application_flush).await;
            });
            // One-time declared-table projection backfill (A-17): spawned,
            // never awaited on the read path.
            let backfill_meta = application_meta.clone();
            let backfill_engine = application_engine.clone();
            let backfill_store = rtdb_store.clone();
            tauri::async_runtime::spawn(async move {
                infrastructure::application_data::backfill::run_backfill(
                    backfill_meta,
                    backfill_engine,
                    backfill_store,
                )
                .await;
            });

            // Voice session state: holds the ONE active listening session and the
            // bounded model-audio clip awaiting `stt_take_audio_clip`. The
            // microphone is opened ONLY by `stt_start` (Spec #2887 / #2914 —
            // there is no resident engine: the captured clip is the ONE path).
            app.manage(infrastructure::voice::session::VoiceState::new());

            // Legacy STT on-disk cleanup (Spec #2914 SA-12/SA-13, NFR-3). The
            // on-device sherpa engine was deleted with the local speech path, so
            // an upgraded machine's previously downloaded model directory under
            // `<models_dir>/sherpa-onnx-streaming-zipformer-en-2023-06-26` is
            // dead weight. FIRE-AND-FORGET, exactly like the retired
            // `ResidentEngine::warm_at_setup`: nothing on the setup path awaits
            // it, so startup is never blocked or delayed. Un-gated and
            // idempotent (no completion marker) — a restart on an upgraded
            // machine is the live trigger. The cleanup is scoped to that ONE
            // path; a missing path or a failure is silent (logged, never panics).
            let legacy_stt_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let models_dir =
                    infrastructure::companion::models::resolve_models_dir(&legacy_stt_handle);
                applications::setup::legacy_stt::remove_legacy_stt_model_dir(&models_dir);
            });

            // Flush task: polls due coalescing windows (~5 ms cadence).
            let rtdb_flush_task = Arc::clone(&rtdb_flush);
            tauri::async_runtime::spawn(async move {
                run_flush_task(rtdb_flush_task).await;
            });

            // Register RTDB retention defaults (SettingsStore KV keys — the binding
            // config-first mechanism). Spec #3005 ST-2: seeded by `hydrate` only
            // when PostgreSQL has no row, so a persisted override survives.
            {
                let store_ref = app.state::<Arc<SettingsStore>>();
                store_ref.register_default(
                    RTDB_RETENTION_DAYS_KEY,
                    &RTDB_DEFAULT_RETENTION_DAYS.to_string(),
                );
                store_ref.register_default(RTDB_MAX_ROWS_KEY, &RTDB_DEFAULT_MAX_ROWS.to_string());
            }

            // Retention prune on startup (mirrors the SpanStore/contract flow;
            // the writer task re-prunes on a 60-minute interval). P2.3: the
            // evicted keys route `kind: remove` deliveries through Rtdb. The
            // prune awaits the PostgreSQL-only store; the sync setup closure
            // bridges with `block_on` to keep the pre-writer-task ordering.
            tauri::async_runtime::block_on(prune_with_knobs(app.handle()));

            // Declared-table retention prune: once at startup, then on the same
            // 60-minute cadence as the RTDB writer prune (ST-7 supplies the
            // function; evictions fan out as `remove` notifications here).
            tauri::async_runtime::block_on(prune_application_data(app.handle()));
            let application_prune_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(60 * 60));
                interval.tick().await; // consume the immediate first tick
                loop {
                    interval.tick().await;
                    prune_application_data(&application_prune_handle).await;
                }
            });

            // RTDB write-behind task: drains the bounded queue in ~30 ms
            // batches; overflow sheds the storage write, never in-memory state.
            let rtdb_writer_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                run_rtdb_writer_task(rtdb_writer_handle, rtdb_rx).await;
            });

            // RTDB canonical backfill (Spec #2788 P3.2, REQs R-2b/R-4c):
            // re-derives canonical rows for PRE-CUTOVER history from
            // telemetry_spans (strictly READ-ONLY) through the SAME ingest
            // classifier — one shared extract-rule implementation keeps
            // re-derivation byte-comparable with live derivation (NFR-6).
            // Spawned: never blocks startup. Idempotent: content-identical
            // re-merges skip the write (no seq inflation); a one-shot
            // completion marker keeps later startups O(1).
            //
            // This replay ingests INTO THE IN-MEMORY RTDB pipeline
            // (classifier → cache → write-behind queue); it performs NO direct
            // storage write — its storage writes are the writer task's.
            //
            // Spec #2932 ST-6: the provider re-derivation leg runs SEQUENTIALLY
            // after it, gated by its OWN independent marker
            // (`rtdb.backfill.provider.completed`) so an install that latched
            // `rtdb.backfill.completed` before the `provider` column existed
            // still gets one pass. Sequential in this task so the two one-shot
            // replays never overlap; the second leg builds its own classifier
            // instance (the per-classifier turn/correlation state must start
            // fresh — see rtdb::backfill module docs).
            let backfill_handle = app.handle().clone();
            let backfill_engine = engine_handle.clone();
            tauri::async_runtime::spawn(async move {
                infrastructure::rtdb::backfill::run_startup_backfill(
                    &backfill_handle,
                    backfill_engine.clone(),
                )
                .await;
                infrastructure::rtdb::backfill::run_startup_provider_rebackfill(
                    &backfill_handle,
                    backfill_engine,
                )
                .await;
            });

            // -- IPC server (OpenCode plugin event path) -----------------------------
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = infrastructure::ipc::start_ipc_server(handle).await {
                    tracing::error!(target: "fredo::ipc", error = %e, "IPC server error");
                }
            });

            // -- App-open request registry (Spec #2893 ST-4) -------------------
            // `fredo open-app <IDENTITY>` emits `app-open-request` to the main
            // window and waits (bounded 5 s) for the webview's confirmation
            // through this registry. The Rust side never resolves identities —
            // the frontend owns the one resolution rule.
            app.manage(infrastructure::app_open::AppOpenRegistry::new());

            // -- Built-in PostgreSQL client state (Spec #2950 ST-1) ------------
            // The single managed state every `db_*` command takes. ST-1 resolves
            // only the G-275 seams and opens NO pool; ST-2 populates the
            // per-connection pool registry.
            // Spec #2950 ST-7 integration: the production state dir is rooted at
            // the resolved app-data dir (`<app_data_dir>/dbclient`), never the
            // repo-relative test fallback; `FREDO_DBCLIENT_STATE_DIR` still wins.
            let db_client_state = Arc::new(
                applications::db_client::state::DbClientState::from_env(&data_dir),
            );
            // Spec #3029 ST-3: the composition root (which MAY import both
            // applications) wires the live embedded-PostgreSQL endpoint provider
            // onto the db-client state — the endpoint is resolved at connect time
            // with NO cross-application import. When no managed supervisor is
            // present the provider stays absent, so a built-in connect fails with
            // the typed `config` error (EARS-4b).
            if let Some(supervisor) =
                app.try_state::<Arc<applications::pg_supervisor::state::PgSupervisorState>>()
            {
                db_client_state.set_embedded_endpoint_provider(Arc::new(
                    applications::pg_supervisor::endpoint::PgSupervisorEndpointProvider::new(
                        supervisor.inner().clone(),
                    ),
                ));
            }
            app.manage(db_client_state);

            // -- Stream-health liveness producer (Spec #3064 ST-1) -------------
            // A backend-owned timer that ticks independently of agent activity
            // (idle ≠ outage): every STREAM_HEARTBEAT_INTERVAL_MS it emits a
            // `{"streamHealth": ...}` envelope via EventBus::emit_stream_health,
            // and the read-only `stream_health` probe proves IPC liveness. The
            // inert-by-default outage lever (`FREDO_STREAM_HEALTH_FORCE`) is
            // resolved ONCE here (G-376).
            let stream_health_monitor = Arc::new(StreamHealthMonitor::new(stream_health_force()));
            app.manage(StreamHealthState(Arc::clone(&stream_health_monitor)));
            spawn_stream_health_publisher(
                app.handle().clone(),
                Arc::clone(&stream_health_monitor),
            );

            // -- OTLP receiver (Spec #2944 ST-2: env-resolved loopback ports) --
            // Each environment's receivers bind its OWN loopback ports (R-1.2);
            // unset env keeps the legacy 4317/4318. `start_with_ports` is the ONE
            // AppHandle-free receiver entry point (`otlp/mod.rs`), so the receivers
            // stay loopback-only.
            let otlp_ctx = Arc::new(infrastructure::otlp::ReceiverContext {
                classifier: app.state::<IngestClassifierState>().inner().clone(),
                span_store: app.state::<Arc<SpanStore>>().inner().clone(),
            });
            let otlp_grpc_port = env_config.ingest_grpc_port;
            let otlp_http_port = env_config.ingest_http_port;
            // Spec #3194 ST-2: a receiver start failure marks the ingest pipeline
            // not-connected AND carries the typed `IngestStartError` onto the health
            // wire (heartbeat + probe), so a port conflict becomes an observable,
            // typed failure instead of a bare boolean. The error is the typed value —
            // no downcast — so the fail-closed branch cannot silently drop it.
            let otlp_health = Arc::clone(&stream_health_monitor);
            tauri::async_runtime::spawn(async move {
                if let Err(failure) = infrastructure::otlp::start_with_ports(
                    otlp_ctx,
                    otlp_grpc_port,
                    otlp_http_port,
                )
                .await
                {
                    otlp_health.set_ingest_connected(false);
                    otlp_health.set_ingest_failure(Some(failure.clone()));
                    tracing::error!(
                        target: "fredo::otlp",
                        receiver = failure.receiver.as_str(),
                        port = failure.port,
                        code = failure.code.as_str(),
                        error = %failure,
                        "OTLP receiver failed to start"
                    );
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // RTDB (Spec #2788 P2.3)
            infrastructure::rtdb::commands::subscribe_events,
            infrastructure::rtdb::commands::unsubscribe_events,
            // Stream-health IPC-liveness probe (Spec #3064 ST-1): read-only,
            // no args; `Err` under the inert-by-default `down` lever.
            infrastructure::rtdb::health::stream_health,
            // Application-owned data layer (Spec #2896 ST-4): read/watch/unwatch +
            // write/delete/declare over declared and canonical tables.
            infrastructure::application_data::commands::application_data_read,
            infrastructure::application_data::commands::application_data_watch,
            infrastructure::application_data::commands::application_data_unwatch,
            infrastructure::application_data::commands::application_data_write,
            infrastructure::application_data::commands::application_data_delete,
            infrastructure::application_data::commands::application_data_declare,
            // Voice input (opt-in, one model-audio path; control-plane events)
            infrastructure::voice::commands::stt_list_devices,
            infrastructure::voice::commands::stt_start,
            infrastructure::voice::commands::stt_stop,
            infrastructure::voice::commands::stt_cancel,
            infrastructure::voice::commands::stt_status,
            // #2897 ST-2 — take (and clear) the bounded model-audio clip after a
            // stop; the clip crosses IPC only.
            infrastructure::voice::commands::stt_take_audio_clip,
            // Applications
            applications::settings::commands::save_setting,
            applications::settings::commands::get_setting,
            // Control-plane KV access (Spec #2955): the frontend seam for keys
            // the backend reads synchronously (e.g. the per-app window
            // presentation map on the terminal per-emit hot path).
            applications::settings::commands::get_control_setting,
            applications::settings::commands::save_control_setting,
            // Per-user login auto-start backend (Spec #2992 ST-6; reworked by
            // #3193 ST-2): installs / removes the
            // `HKCU\...\Run\FredoIngest` entry that launches the resident app
            // (`"<exe>" --background`), and migrates an owned legacy entry in
            // place. Registry-backed, bounded `reg.exe`; the view carries
            // `available`/`owned` so the settings surface states the truth.
            applications::settings::autostart::ingest_autostart_get,
            applications::settings::autostart::ingest_autostart_set,
            // Spec #3206 ST-4 — Settings → Credits: the ONE outbound link
            // hand-off. `https`-only, refused before any I/O, handed to the OS
            // default browser through the `open` crate; a refusal launches
            // nothing (AC-5 / R-5.1 / R-5.2).
            applications::settings::credits::open_external_link,
            applications::terminal::commands::open_terminal_window,
            applications::terminal::commands::spawn_terminal_session,
            applications::terminal::commands::list_terminal_sessions,
            applications::terminal::commands::get_pty_buffer,
            applications::terminal::commands::write_pty_input,
            applications::terminal::commands::resize_pty,
            applications::terminal::commands::close_terminal_session,
            applications::terminal::commands::close_terminal_window,
            applications::terminal::commands::list_persisted_terminal_sessions,
            applications::terminal::commands::resume_terminal_session,
            applications::terminal::commands::delete_terminal_session_record,
            applications::terminal::commands::rename_terminal_session_record,
            // Platform-wide per-app window presentation (Spec #2955 ST-1): the
            // singleton/focus authority every app's open/close routes through.
            infrastructure::app_window::open_app_window,
            infrastructure::app_window::close_app_window,
            applications::setup::commands::check_cli_installations,
            applications::setup::commands::install_plugin,
            applications::setup::commands::get_plugin_source_path,
            applications::setup::commands::check_fredo_in_path,
            applications::setup::commands::add_fredo_to_path,
            applications::setup::commands::check_otel_configured,
            applications::setup::commands::configure_otel,
            applications::setup::commands::get_setup_plan,
            applications::setup::commands::check_all_setup,
            applications::setup::commands::run_setup_step,
            applications::setup::commands::check_model_files,
            applications::setup::commands::download_model,
            applications::setup::commands::check_companion_readiness,
            // In-process companion engine (Spec #3141): the chat/vision/audio
            // IPC names and argument shapes are unchanged; the turns run on the
            // engine thread. `launch_llama_server` now performs the engine's
            // bounded start and returns the typed engine result.
            applications::llm_server::commands::chat::llm_chat,
            applications::llm_server::commands::chat::llm_chat_with_image,
            applications::llm_server::commands::chat::llm_chat_with_audio,
            applications::llm_server::commands::engine::start_companion_engine,
            applications::llm_server::commands::engine::launch_llama_server,
            applications::llm_server::commands::engine::stop_llama_server,
            applications::llm_server::commands::engine::get_llama_server_status,
            // #2897 ST-6 — backend-owned model-audio capability for the Companion
            // readiness row + the pre-start gate. Reads the loaded projector off
            // the in-process engine (REQ-7).
            applications::llm_server::commands::capability::stt_audio_capability,
            // Skill-aware inference path (Spec #2893, ST-5): offers the ST-3
            // registry, validates a selection, emits `llm-skill-call` then
            // `llm-done`. ADDITIVE — `llm_chat`/`llm_chat_with_image` unchanged.
            applications::llm_server::skills::llm_chat_with_skills,
            // Structured per-reply status (Spec #2918, ST-1): the reply is
            // obtained under a JSON-Schema `response_format` contract
            // (`{reply,status}`); ONLY decoded reply characters cross as
            // `llm-token` and the parsed status rides the ADDITIVE `llm-status`
            // before the shipped `llm-done`. ADDITIVE — `llm_chat` /
            // `llm_chat_with_skills` unchanged.
            applications::llm_server::status::llm_chat_with_status,
            // Spec #3243 ST-8 — the in-repo order-selection lever. INERT unless
            // `FREDO_ORDER_SKILL_LEVER` arms it (an armed-by-default lever would
            // make every AC-6/AC-8 row prove nothing — G-469). It produces a
            // selection for the SAME `llm-skill-call` channel the model uses, so
            // it is evidence for the gate rather than a shortcut around it.
            applications::llm_server::order_lever::order_skill_lever_take,
            applications::screenshot::commands::capture_screen_region,
            // Spec #3244 ST-3 — the reusable target-capture seam: capture a
            // physical-pixel target rectangle FRESH via the shipped monitor
            // capture (`capture_screen_region` itself is unchanged).
            applications::screenshot::target::capture_target_region,
            // Spec #3293 round 2, ITEM 2 — the BOUND window's client-area
            // rectangle by label: the bound screenshot leg's missing lever for a
            // built-in app rendered in its own `app-<id>` window. Read-only.
            applications::screenshot::target::hosting_screen_rect,
            // Embedded-PostgreSQL supervisor (Spec #2974 ST-3): the single
            // read-only observability hook (no state mutation).
            applications::pg_supervisor::state::pg_supervisor_status,
            // Windows distribution quality (Spec #2978 S4): the bounded,
            // read-only postmaster log tail (`<data_dir>/log/postgres.log`).
            applications::pg_supervisor::state::pg_server_log_tail,
            // Spec #3022 ST-4/ST-5: the Settings → Database config surface —
            // read the effective config + apply (restart) / reset the embedded
            // cluster. All three are awaited commands; no new events.
            applications::pg_supervisor::state::pg_config_get,
            applications::pg_supervisor::state::pg_config_apply,
            applications::pg_supervisor::state::pg_database_reset,
            // Built-in PostgreSQL client (Spec #2950 ST-1): all nine `db_*`
            // commands registered once. ADDITIVE — the wrappers are typed; the
            // connect/schema/query bodies land in ST-2/ST-3/ST-4.
            applications::db_client::commands::db_connection_list,
            applications::db_client::commands::db_connection_test,
            applications::db_client::commands::db_connection_save,
            applications::db_client::commands::db_connection_delete,
            applications::db_client::commands::db_connect,
            applications::db_client::commands::db_disconnect,
            applications::db_client::commands::db_schema_list,
            applications::db_client::commands::db_query_execute,
            applications::db_client::commands::db_result_page,
            // Storage engine seam (Spec #2975 ST-2): the live-observable,
            // read-only engine status (dialect + fail-closed reason).
            infrastructure::storage::engine::storage_engine_status,
            // Wireframe file I/O (Spec #3070 ST-6): native Save As / Open /
            // Export PNG. `rfd` (already declared) owns the OS picker from the
            // blocking pool; the C6 env seams make every branch drivable and
            // no plugin/capability/lockfile change is involved.
            applications::wireframe::commands::wireframe_save_as,
            applications::wireframe::commands::wireframe_open_document,
            applications::wireframe::commands::wireframe_export_png,
            // DynamicTableStore (Spec #339)
            application_store::application_store_ensure_table,
            application_store::application_store_insert,
            application_store::application_store_query,
            application_store::application_store_update,
            application_store::application_store_delete,
            // Telemetry (Spec #396)
            applications::telemetry::commands::telemetry_get_stats,
            applications::telemetry::commands::telemetry_purge,
            applications::telemetry::commands::telemetry_toggle,
            // Telemetry Metrics (Spec #407)
            applications::telemetry::commands::telemetry_metrics_toggle,
            // Telemetry Logging (Spec #408)
            applications::telemetry::commands::telemetry_logging_toggle,
            applications::telemetry::commands::telemetry_logging_set_level,
            // App-open transport (Spec #2893 ST-4): the webview's confirmation
            // of an emitted `app-open-request`, and the companion's thin CLI
            // spawn/bound/parse seam.
            infrastructure::app_open::confirm_app_open_request,
            infrastructure::app_open::run_open_app_cli,
            // Doom runtime lifecycle (Spec #2968 CU-2/ST-3; native engine
            // Spec #3023): the idempotent engine launch + stop and the status
            // snapshot. The observation/control surface (`doom_read_state` /
            // `doom_step` / `doom_frame_raw`, all Rust-side) is registered here
            // too. `open_doom_window` (CU-4/ST-6) is the singleton window opener
            // the main-window entry host invokes.
            applications::doom::commands::open_doom_window,
            applications::doom::commands::launch_doom_runtime,
            applications::doom::commands::stop_doom_runtime,
            applications::doom::commands::get_doom_status,
            applications::doom::commands::doom_read_state,
            applications::doom::commands::doom_step,
            applications::doom::commands::doom_frame_raw,
            // Doom autoplay trigger host (Spec #2969 ST-5): the bounded
            // start/stop/status commands over the ST-3 loop. `start` chooses
            // nothing — the decision source was installed at startup above.
            applications::doom::commands::start_doom_autoplay,
            applications::doom::commands::stop_doom_autoplay,
            applications::doom::commands::get_doom_autoplay_status,
            // Doom fine-tuning dataset (Spec #3032 ST-3): the opt-in capture gate
            // (`set_doom_dataset_enabled` / `get_doom_dataset_status`, persisted at
            // the Rust-readable `doom_dataset_enabled` KV the loop reads) and the
            // LOCAL-ONLY export (`export_doom_dataset`, no egress). No new visible
            // settings surface.
            applications::doom::commands::get_doom_dataset_status,
            applications::doom::commands::set_doom_dataset_enabled,
            applications::doom::commands::export_doom_dataset,
            // Doom save/resume (Spec #2972 CU-3/ST-5): the durable resume point
            // read (`get_doom_save`) and the explicit discard
            // (`reset_doom_save`). Save WRITES are owned by the autoplay loop's
            // injected progress writer, never by a command.
            applications::doom::commands::get_doom_save,
            applications::doom::commands::reset_doom_save,
            // Doom Mode lifecycle (Spec #2970 ST-2): the secret-activation mode
            // state machine. `enter` launches the runtime + agent + window and
            // turns on the shared suppression gate; `exit` tears them down and
            // clears suppression; `get_doom_mode_status` is the mount seed. The
            // `doom-mode-changed` global broadcast is emitted via the EventBus.
            applications::doom::commands::enter_doom_mode,
            applications::doom::commands::exit_doom_mode,
            applications::doom::commands::get_doom_mode_status,
            // Spec #3293 ST-2 — the companion's recorded target binding (AC-3).
            // `companion_binding_get` is the mount seed every webview hydrates
            // from; `companion_binding_teleport` records a successful teleport
            // (typed refusal, never a silent no-op) and broadcasts
            // `companion-binding:changed` through the EventBus. There is NO clear
            // command — the binding is host-internal on the loss path: the
            // `companion-binding:lost` broadcast is raised by the bound window's
            // own `CloseRequested`/`Destroyed` subscription, which calls the
            // state's `clear_if` directly. The binding is NEVER persisted.
            applications::companion_binding::commands::companion_binding_get,
            applications::companion_binding::commands::companion_binding_teleport,
            // Spec #3023 ST-2/ST-5/ST-6: the from-source provisioning command
            // surface (Spec #3012) and its module are removed — the native
            // in-process engine needs no build and no download.
            // Spec #3147 ST-2 — the installed-application install pipeline
            // (`applications::installed_apps`): turn a user-picked package into a
            // validated, hashed, INERT install directory, and list what is
            // installed. ST-5 (`push_theme`) appends its own registration after
            // this region. Nothing here runs at startup — `installed_apps_list`
            // is only called by the settings pane (R-5.5).
            applications::installed_apps::commands_install::installed_app_install,
            applications::installed_apps::commands_install::installed_apps_list,
            // Spec #3241 ST-2 — the ONE way to load a build as a DEVELOPMENT
            // build. A separate command (never an argument on
            // `installed_app_install`) so the shipped command's signature and
            // `commands_install.rs`'s exactly-two-command guard both survive
            // untouched. It is the SHIPPED install pipeline with the marker file
            // written into the staging directory, so a development build is
            // published already marked. Granted to the built-in window class only
            // (`permissions/app/default.toml`): `allow-installed-app-install-development`
            // is not in the `installed-<id>` window's ordered named companion-host
            // permission set (`capabilities/installed-app-commands.json`), so it
            // stays ACL-refused there and an installed application cannot load
            // another one. Nothing here runs at startup.
            applications::installed_apps::commands_development::installed_app_install_development,
            // Spec #3147 ST-4 — the installed-application window lifecycle
            // (`commands_window`): `installed_app_open` builds (or focuses) the
            // singleton `installed-<id>` window at the host route — Fredo's own
            // bundle at `index.html?view=installed-app&id=<id>`, framing the
            // third-party app's `fredoapp` document (Spec #3502) — once its
            // install record has been re-verified, behind the #3463
            // warning/acknowledgement gate (`acknowledgement_required` for an
            // unacknowledged app), and `installed_app_close` destroys it. No
            // window exists until the user opens one, so this registration is
            // inert at startup (R-5.1/R-5.5).
            applications::installed_apps::commands_window::installed_app_open,
            applications::installed_apps::commands_window::installed_app_close,
            // Spec #3244 ST-3 — the host window-geometry read for the companion's
            // screen-read seam: a live installed application's physical
            // client-area rectangle (read-only; `null` when the app is not open).
            applications::installed_apps::window::installed_app_screen_rect,
            // Spec #3147 ST-5 — the theme transport's live leg
            // (`applications::installed_apps::theme_push`):
            // `installed_apps_push_theme` validates the host's resolved token
            // values, writes the in-memory mirror the scheme handler inlines at
            // document-serve time (R-1.4), and `Webview::eval`s the theme into
            // every live `installed-*` window so an open app follows a change
            // without reloading (R-1.5). No database, no file, and nothing at
            // startup — the host's theme effect is the only caller.
            applications::installed_apps::theme_push::installed_apps_push_theme,
            // Spec #3146 — the installed tier's dispatch command
            // (`applications::installed_apps::dispatch`): `installed_app_invoke`
            // is one entry of the ordered eight-entry named companion-host
            // permission set the `installed-<id>` window and its framed third-party
            // `fredoapp` document share (`capabilities/installed-app-commands.json`,
            // re-cut by Spec #3502), and every command outside that named set stays
            // ACL-refused. It derives the caller from the IPC webview's own window
            // label — never from the payload — then decides declared capability,
            // consent and data ownership on EVERY call.
            applications::installed_apps::dispatch::installed_app_invoke,
            // Spec #3146 — the per-application consent commands
            // (`applications::installed_apps::commands_consent`): the settings
            // pane's Allow/Revoke controls. Built-in window class only — neither
            // consent grant is in the `installed-<id>` window's ordered named
            // companion-host permission set, so an installed window (and the
            // framed document sharing its named set) cannot consent for itself
            // (the ACL refuses before this code runs). Both return the
            // application's full capability status, which is the authority the
            // surface renders instead of an optimistic guess.
            applications::installed_apps::commands_consent::installed_app_consent_grant,
            applications::installed_apps::commands_consent::installed_app_consent_revoke,
            // Spec #3144 — the installed-application MANAGEMENT commands
            // (`applications::installed_apps::commands_manage`): turn an
            // application off/on (recording the host-owned lifecycle state and
            // closing its window when turning it off) and remove it (closing its
            // window, removing its install directory, dropping its grants and
            // lifecycle record — KEEPING its stored data). Built-in window class
            // only: none of these three grants is in the `installed-<id>` window's
            // ordered named companion-host permission set
            // (`capabilities/installed-app-commands.json`), so an installed window
            // can never manage itself. Nothing here runs at startup.
            applications::installed_apps::commands_manage::installed_app_disable,
            applications::installed_apps::commands_manage::installed_app_enable,
            applications::installed_apps::commands_manage::installed_app_remove,
            // Spec #3491 ST-3 — the advisory package security check
            // (`applications::installed_apps::commands_security`): returns a
            // validated, sanitized advisory report (pass / not_pass /
            // could_not_complete) or `{"kind":"cancelled"}`, installs nothing and
            // blocks nothing. Built-in window class only:
            // `allow-installed-app-security-check` is not in the `installed-<id>`
            // window's ordered named companion-host permission set, so it stays
            // ACL-refused there. Nothing here runs at startup.
            applications::installed_apps::commands_security::installed_app_security_check,
            // Spec #3503 — the addon folder (`applications::installed_apps::commands_addon_folder`):
            // the user points Fredo at a folder whose direct subfolders become
            // third-party apps, and the three webview-facing commands read, set
            // and clear it. Built-in window class only: none of the three is in
            // the `installed-<id>` window's ordered named companion-host permission
            // set, so an installed window cannot read or change the folder.
            // Nothing here runs at startup — the folder is read when a command
            // asks.
            applications::installed_apps::commands_addon_folder::installed_apps_addon_folder_get,
            applications::installed_apps::commands_addon_folder::installed_apps_addon_folder_set,
            applications::installed_apps::commands_addon_folder::installed_apps_addon_folder_clear,
            // Spec #3192 ST-1 — the resident shell (`infrastructure::app_lifecycle`):
            // `open_main_window` focuses the `main` window or rebuilds it when it was
            // destroyed (the SAME `ensure_main_window` the tray Open item and the
            // second-launch probe call), and `quit_app` dispatches the SAME `quit()`
            // the tray Quit item calls. `quit_app` is an IPC seam only — no visible
            // control is wired to it, and nothing here runs at startup (R-5.5).
            infrastructure::app_lifecycle::open_main_window,
            infrastructure::app_lifecycle::quit_app,
            // Spec #3192 ST-2 — the tray's read-back command: the `main` window's
            // presence plus the REAL native menu items (`trayItems`), so the tray
            // content is proven from the shipped menu rather than a constant. The
            // tray and its macOS application-menu Quit item are Rust-side.
            infrastructure::tray::app_lifecycle_status,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Fredo application")
        .run(move |app, event| {
            // Spec #2944 ST-2 (R-2.2): re-assert the per-env window title once
            // the app is ready, so the title lands even if the config window was
            // not yet materialized during `setup`.
            //
            // Spec #3193 ST-1 (R-1) — `Ready` is ALSO the launch-mode show point:
            // the declarative window is hidden by config (`visible: false`, so a
            // background launch never paints a frame), and a FOREGROUND launch
            // shows it here. `setup` is deliberately not the show point — the
            // config window may not be materialised there (see the note above),
            // while `Ready` guarantees it. A background launch shows nothing.
            if let tauri::RunEvent::Ready = event {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_title(&window_title);
                }
                infrastructure::launch::apply_launch_mode(app, launch);

                // Spec #3244 ST-7 (re-cut by #3350 ST-6) — the installed-tier
                // snapshot uplink's frontend correlation listener. The companion
                // turn that targets an installed app needs that app's agent
                // snapshot, and there is NO command for it (the transport is the
                // host's OWN `fredoapp` scheme handler), so the frontend emits a
                // request event (`core:event:allow-emit` is already granted to the
                // built-in windows) and this listener answers with the correlated
                // reply. Spec #3350 ST-6 retired the parallel outline read, so this
                // installs the agent listener only. Registering a listener performs
                // no installed-app work: no window is built and no install
                // directory is read.
                applications::installed_apps::beacon::install_beacon_listener(app);

                // Spec #3345 ST-5 — the host-mediated cross-webview agent gather.
                // The companion reads an application's snapshot wherever it renders:
                // this listener enumerates the EXPECTED hosting set (so an absent or
                // silent webview reads not-obtained, never silently missing), pulls
                // the bundle webviews over the already-granted event channel, reads
                // the installed webviews through ST-4's beacon seam, and replies
                // merged. No new command and no new capability.
                applications::app_agent_gather::install_gather_listener(app);
            }
            // Spec #3192 ST-1 (R-1a/R-2d/R-3) — the resident exit policy. This is
            // the ONE place exit is gated; the DEFAULT close of `main` stays the
            // destroy path (no `CloseRequested` handler is added), and the app
            // keeps ingesting with no window.
            //
            // The decision is pure and unit-pinned in
            // `infrastructure::app_lifecycle::should_prevent_exit`:
            //   * `code: Some(_)` — a programmatic exit (`AppHandle::exit`, i.e.
            //     `quit()` / the tray Quit item) is ALWAYS allowed, so the
            //     bounded `RunEvent::Exit` teardown below still runs (R-3);
            //   * `code: None` — the last-window-closed path — is prevented ONLY
            //     while a tray is installed, so no tray degrades to today's
            //     behaviour instead of orphaning a windowless process (R-2d);
            //   * the rule is the SAME on every platform. macOS reports its own
            //     quit as `code: None` too, so the menu layer owns that surface:
            //     `infrastructure::tray::install_app_menu` replaces the app-menu
            //     Quit item with one that calls `quit()` (`code: Some(0)`), which
            //     this gate always lets through to the teardown below.
            if let tauri::RunEvent::ExitRequested { code, api, .. } = &event {
                let tray_installed = app
                    .try_state::<infrastructure::app_lifecycle::ResidentShellState>()
                    .map(|state| state.tray_installed())
                    .unwrap_or(false);
                if infrastructure::app_lifecycle::should_prevent_exit(*code, tray_installed) {
                    api.prevent_exit();
                }
            }
            // Spec #3141: the app-exit hook. Stop the in-process companion
            // engine thread so no model/context outlives Fredo. There is no
            // child process and no orphan to sweep any more.
            if let tauri::RunEvent::Exit = event {
                applications::llm_server::commands::engine::stop_llama_server_on_exit(app);
                // Spec #2974 ST-3: bounded embedded-PostgreSQL teardown. The
                // graceful stop is wall-clock capped by PG_EXIT_HOOK_BOUND (5 s)
                // with a `taskkill /T /F` hard-kill fallback, then a marker sweep
                // backstop — quit never blocks on a hung server (R-2.1/G-263).
                applications::pg_supervisor::stop_on_exit(app);
                // Spec #3023 ST-2: Doom engine teardown is take-and-drop of the
                // native in-process session — bounded by construction (no child,
                // no thread to join, no orphan possible; G-263). No sweep needed.
                applications::doom::commands::stop_doom_on_exit(app);
                // Spec #3504 ST-4: stop every third-party application's declared
                // local backend — the synchronous, bounded sweep (a tree kill and
                // a bounded wait per child), so no backend process outlives
                // Fredo's exit (R-3.2).
                applications::installed_apps::local_backend::stop_all_on_exit(app);
            }
        });
}

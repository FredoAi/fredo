#![allow(dead_code, unused_variables)]

use anyhow::Result;
use interprocess::local_socket::{
    tokio::{prelude::*, Stream},
    GenericFilePath, ListenerOptions,
};
use serde::{Deserialize, Serialize};
use std::io;
use std::sync::Arc;
use tauri::{AppHandle, Manager};

use crate::infrastructure::storage::memory_projection::MemoryProjection;
use crate::infrastructure::storage::{
    clamp_query, recall_memory, render_memory_block, store_unavailable, MemoryBlockPayload,
    MemoryBlockState, SettingsStore, MEMORY_ENABLED_KEY, MEMORY_RENDER_TARGET,
};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

/// The local socket path / named pipe name for THIS process's environment.
///
/// Resolved at runtime from `FREDO_CLI_PIPE` (Spec #2944 ST-2, R-1.2): the
/// app's IPC server and the `fredo` CLI client run in separate processes, so
/// each resolves its OWN environment's pipe. When unset it is the legacy
/// default (`\\.\pipe\fredo-ipc`), byte-identical to the pre-#2944 constant.
pub fn socket_name() -> String {
    resolve_socket_name_with(|key| std::env::var(key).ok())
}

/// Pure resolution seam (G-222): the legacy default when `FREDO_CLI_PIPE` is
/// absent/blank, else the injected value. Delegates to [`EnvConfig`] so the
/// pipe is never re-derived.
fn resolve_socket_name_with(get: impl Fn(&str) -> Option<String>) -> String {
    crate::infrastructure::env::EnvConfig::resolve_with(get).cli_pipe
}

// ── Command types ─────────────────────────────────────────────────────────────

/// Commands the CLI sends over the local socket as newline-delimited JSON.
#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
#[allow(clippy::large_enum_variant)]
pub enum CliCommand {
    /// Generic Fredo event emission — speaks the FredoEvent contract directly.
    EmitEvent {
        event: telemetry_domain::event::FredoEvent,
    },
    /// Open a Fredo app window by identity (Spec #2893). The server waits for
    /// the webview's `confirm_app_open_request` before answering the CLI.
    OpenApp { identity: String },
    /// Open (or focus) the Terminal window, optionally starting a CLI in a
    /// folder (Spec #2935 ST-3). The server validates the args FIRST (no window
    /// and no spawn on a refusal), then delivers a `terminal-open-request`
    /// launch intent the webview consumes to spawn the session.
    OpenTerminal {
        cli: Option<String>,
        work_dir: Option<String>,
    },
    /// Focus the resident instance's `main` window, rebuilding it when it was
    /// destroyed (Spec #3192 ST-3, R-4). This is the ONE command a SECOND launch
    /// sends through this environment's pipe: the resident instance answers and
    /// the second process exits without starting a second PostgreSQL/OTLP stack.
    /// The handler is
    /// [`ensure_main_window`](crate::infrastructure::app_lifecycle::ensure_main_window)
    /// — the same primitive the tray `Open` item and the `open_main_window`
    /// command call. Carries no fields, so the wire shape is exactly
    /// `{"type":"open_main_window"}`.
    OpenMainWindow,
    /// Confirm the resident instance is alive WITHOUT any window work (Spec #3193
    /// ST-1, R-1). This is the verb a `--background` (login) launch sends: the
    /// probe's foreground verb is "show the main window", which would pop a window
    /// at sign-in. The handler ([`dispatch_ping`]) receives no `AppHandle` at all,
    /// so it structurally cannot touch a window. Carries no fields, so the wire
    /// shape is exactly `{"type":"ping"}` and the answer is
    /// `{"ok":true,"data":{"resident":true}}`.
    Ping,
    /// Export the Doom fine-tuning dataset to a CONFINED local path (Spec #3032
    /// ST-5; confined by Spec #3078 ST-3). `format` is the canonical lowercase
    /// token (`raw|sft|dpo`; default `raw`); `out` may be a plain relative path
    /// (resolved under `<dataset dir>/exports/`) or absent (default
    /// `<dataset dir>/exports/doom-dataset-<ts>.<ext>`). Absolute,
    /// drive/UNC-prefixed and `..`-bearing paths are typed refusals. The server
    /// calls [`export_doom_dataset_cli`](crate::applications::doom::commands::export_doom_dataset_cli)
    /// — never the webview command — and performs no network I/O.
    DoomExportDataset {
        format: Option<String>,
        out: Option<String>,
    },
    /// Render the agent-memory signpost for one project (Spec #3143 ST-3). The
    /// plugin's context hook is the only caller: it fires per model request and
    /// splices the answer's `block` after `system[0]`.
    ///
    /// **Internal-only, not user-reachable.** The `fredo` CLI parser exposes no
    /// subcommand for this variant and `docs/CLI_GUIDE.md` therefore does not
    /// list it — it exists for the plugin's pipe client, and its answer carries
    /// the block state as a **contract-level value** (`Off`, `Absent`, `Present`,
    /// `Unreachable`, `Unestablished`) rather than an error reply, so a memory
    /// fault never surfaces in the prompt path (R-3.1).
    ///
    /// `session_id` is diagnostic only (never scope or cache keying — the block
    /// is keyed by `project_id`), and it serializes as an **explicit `null`** when
    /// absent (no `skip_serializing_if`), so a `None` session is never an omitted
    /// key (G-413); it decodes from either form.
    MemoryBlock {
        project_id: String,
        session_id: Option<String>,
    },
    /// Recall this project's earlier memories that match a query (Spec #3448
    /// ST-3). The plugin's `memory_recall` tool is the only caller: it fires when
    /// the model asks the area a question the injected signpost pointed at, and it
    /// answers a **state** (`Present`/`Absent`/`Unreachable`/`Unestablished`)
    /// rather than an error, so a memory fault never surfaces as a tool failure.
    ///
    /// **Internal-only, not user-reachable.** The `fredo` CLI parser exposes no
    /// subcommand for this variant and `docs/CLI_GUIDE.md` therefore does not list
    /// it — the pipe client is the whole audience.
    ///
    /// `project_id` is the scope key, resolved ONCE by the plugin at setup and
    /// never callable by the model (the tool's arg schema has no scope key).
    /// `session_id` is diagnostic only and serializes as an **explicit `null`** when
    /// absent (no `skip_serializing_if`), the same spelling `MemoryBlock` pins
    /// (G-413); it decodes from either form. `query` is server-clamped to 512 chars
    /// and `limit` to `1..=20` — `limit` is REQUIRED on the wire, so it has no
    /// absent-key branch.
    MemoryRecall {
        project_id: String,
        session_id: Option<String>,
        query: String,
        limit: u32,
    },
}

/// Response the server sends back to the CLI after processing a command.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Value>,
}

impl CliResponse {
    pub fn ok(data: serde_json::Value) -> Self {
        CliResponse {
            ok: true,
            message: None,
            data: Some(data),
        }
    }

    pub fn err(msg: impl Into<String>) -> Self {
        CliResponse {
            ok: false,
            message: Some(msg.into()),
            data: None,
        }
    }
}

// ── IPC server ────────────────────────────────────────────────────────────────

/// Start the IPC socket server. Spawned as a background task when the Tauri app launches.
///
/// Accepts newline-delimited JSON `CliCommand` messages from CLI clients,
/// executes the corresponding handler, and emits a `StreamEvent` to the webview.
pub async fn start_ipc_server(app: AppHandle) -> Result<()> {
    let socket = socket_name();

    // Clean up stale socket on Unix before binding
    #[cfg(not(windows))]
    let _ = std::fs::remove_file(&socket);

    let name = socket.as_str().to_fs_name::<GenericFilePath>()?;
    let opts = ListenerOptions::new().name(name);
    let listener = opts.create_tokio()?;

    // SEC-REQ-1: On Unix, restrict socket to owner-only to prevent
    // unauthorized local processes from injecting events.
    #[cfg(not(windows))]
    {
        use std::os::unix::fs::PermissionsExt;
        let path = socket.trim_start_matches("unix:");
        if let Ok(permissions) = std::fs::metadata(path) {
            let mut perms = permissions.permissions();
            perms.set_mode(0o600);
            let _ = std::fs::set_permissions(path, perms);
        }
    }

    loop {
        match listener.accept().await {
            Ok(conn) => {
                let app_clone = app.clone();
                tokio::spawn(handle_connection(conn, app_clone));
            }
            Err(e) if e.kind() == io::ErrorKind::ConnectionAborted => {
                // Client disconnected before completing handshake — ignore
            }
            Err(_) => {
                // ignore accept errors
            }
        }
    }
}

async fn handle_connection(conn: Stream, app: AppHandle) {
    let (reader, mut writer) = tokio::io::split(conn);
    let mut lines = BufReader::new(reader).lines();

    while let Ok(Some(line)) = lines.next_line().await {
        let response = match serde_json::from_str::<CliCommand>(&line) {
            Ok(cmd) => dispatch_command(cmd, &app).await,
            Err(e) => CliResponse::err(format!("Invalid command JSON: {e}")),
        };

        let mut json = serde_json::to_string(&response).unwrap_or_else(|_| {
            r#"{"ok":false,"message":"Failed to serialize response"}"#.into()
        });
        json.push('\n');

        if writer.write_all(json.as_bytes()).await.is_err() {
            break;
        }
    }
}

async fn dispatch_command(cmd: CliCommand, app: &AppHandle) -> CliResponse {
    match cmd {
        CliCommand::EmitEvent { event } => dispatch_emit_event(event, app).await,
        CliCommand::OpenApp { identity } => {
            crate::infrastructure::app_open::dispatch_open_app(identity, app).await
        }
        CliCommand::OpenTerminal { cli, work_dir } => {
            crate::applications::terminal::open_terminal::dispatch_open_terminal(cli, work_dir, app).await
        }
        CliCommand::OpenMainWindow => dispatch_open_main_window(app).await,
        // Spec #3193 ST-1 (R-1) — the silent probe verb. `app` is deliberately
        // NOT passed on: this arm can never reach a window.
        CliCommand::Ping => dispatch_ping(),
        CliCommand::DoomExportDataset { format, out } => {
            dispatch_doom_export_dataset(format, out, app).await
        }
        CliCommand::MemoryBlock {
            project_id,
            session_id,
        } => dispatch_memory_block(project_id, session_id, app).await,
        CliCommand::MemoryRecall {
            project_id,
            session_id,
            query,
            limit,
        } => dispatch_memory_recall(project_id, session_id, query, limit, app).await,
    }
}

/// Handle one `CliCommand::OpenMainWindow` from the IPC server (Spec #3192
/// ST-3): focus the resident `main` window — or rebuild it when it was
/// destroyed — through the ONE recreate-or-focus primitive, and report the
/// outcome as `CliResponse` data.
///
/// A failure is reported as a typed error response, never a panic: the resident
/// instance keeps its tray and the next `Open`/second launch retries. The
/// second process does not need the payload — it only needs to know that an
/// instance answered — but the data lets the CLI/IPC client and the webview read
/// the same `{recreated, focused}` outcome.
async fn dispatch_open_main_window(app: &AppHandle) -> CliResponse {
    match crate::infrastructure::app_lifecycle::ensure_main_window(app) {
        Ok(outcome) => {
            CliResponse::ok(serde_json::to_value(outcome).unwrap_or(serde_json::Value::Null))
        }
        Err(message) => CliResponse::err(message),
    }
}

/// Handle one `CliCommand::Ping` from the IPC server (Spec #3193 ST-1, R-1): the
/// silent liveness answer a `--background` (login) launch exchanges with the
/// resident instance.
///
/// **It takes NO `AppHandle` on purpose.** The probe's foreground verb shows the
/// main window, which is exactly what a login launch must not do, so the
/// background verb is structurally incapable of window work: there is no app
/// handle in scope to reach `ensure_main_window` with. No window is built,
/// shown, focused or hidden; nothing is emitted to the webview.
fn dispatch_ping() -> CliResponse {
    CliResponse::ok(serde_json::json!({ "resident": true }))
}

/// Handle one `CliCommand::DoomExportDataset` from the IPC server: validate the
/// format token against the declared value set (G-254), run the CLI/IPC export
/// entry (confined to `<dataset dir>/exports/` by the shared rule — Spec #3078
/// ST-3), and translate the typed outcome into the CLI response (`ok` → exit 0;
/// a typed error, including a refused `out`, → exit 1). The CLI performs no
/// network I/O.
async fn dispatch_doom_export_dataset(
    format: Option<String>,
    out: Option<String>,
    app: &AppHandle,
) -> CliResponse {
    let format = match format.as_deref() {
        Some(token) => match crate::applications::doom::dataset::DoomDatasetFormat::parse(token) {
            Some(parsed) => Some(parsed),
            None => {
                return CliResponse::err(format!(
                    "invalid dataset format `{token}` (expected raw, sft, or dpo)"
                ))
            }
        },
        None => None,
    };

    match crate::applications::doom::commands::export_doom_dataset_cli(app.clone(), format, out).await
    {
        Ok(result) => {
            CliResponse::ok(serde_json::to_value(result).unwrap_or(serde_json::Value::Null))
        }
        Err(error) => {
            let message = error.message.clone();
            CliResponse {
                ok: false,
                message: Some(message),
                data: Some(serde_json::to_value(error).unwrap_or(serde_json::Value::Null)),
            }
        }
    }
}

/// Handle one `CliCommand::MemoryBlock` from the IPC server (Spec #3143 ST-3).
///
/// This is the ONE wiring point between the shipped pipe and the ONE renderer
/// ([`render_memory_block`] in `infrastructure/storage/memory_read.rs`): the
/// handler passes the persisted `memory.enabled` value from the synchronous
/// settings cache (the renderer resolves the `FREDO_MEMORY_ENABLED` override
/// beside it, in its own single function) and answers the renderer's payload as
/// `CliResponse::data`. It composes no line of the block itself — a second
/// composer would be the defect the slice forbids.
///
/// The renderer never returns an error: every branch answers with a state, so a
/// memory fault is a **contract-level value** (`Unreachable`) rather than an
/// error reply (R-3.1). Both the store and the settings cache are installed by
/// `setup` before this server starts, so their absence is a wiring defect; it
/// still answers `Unreachable` and leaves a trace at the render diagnostic's
/// target, because a silent skip would read identically to `Off` (C-9).
async fn dispatch_memory_block(
    project_id: String,
    session_id: Option<String>,
    app: &AppHandle,
) -> CliResponse {
    // A missing settings cache degrades to `None`, i.e. the registered default
    // (`false`) — memory stays off, never silently on.
    let setting = app
        .try_state::<Arc<SettingsStore>>()
        .and_then(|settings| settings.cached_get(MEMORY_ENABLED_KEY).ok().flatten());

    let payload = match app.try_state::<Arc<MemoryProjection>>() {
        Some(projection) => {
            render_memory_block(
                projection.store(),
                setting.as_deref(),
                &project_id,
                session_id.as_deref(),
            )
            .await
        }
        None => {
            tracing::warn!(
                target: MEMORY_RENDER_TARGET,
                project_id = %project_id,
                session_id = session_id.as_deref().unwrap_or_default(),
                "memory block render skipped: the memory store is not installed"
            );
            MemoryBlockPayload {
                state: MemoryBlockState::Unreachable,
                block: None,
                tokens: 0,
                tags: 0,
                bursts: 0,
                memories: 0,
            }
        }
    };

    match serde_json::to_value(&payload) {
        Ok(data) => CliResponse::ok(data),
        // A payload of scalars plus one string cannot fail on data, so this is a
        // typed error rather than a panic on the prompt path.
        Err(error) => CliResponse::err(format!(
            "failed to serialize the memory block payload: {error}"
        )),
    }
}

/// Handle one `CliCommand::MemoryRecall` from the IPC server (Spec #3448 ST-3).
///
/// This is the ONE wiring point between the pipe and the recall service
/// ([`recall_memory`] in `infrastructure/storage/memory_recall.rs`): the handler
/// passes the persisted `memory.enabled` value from the synchronous settings cache
/// (the service resolves the `FREDO_MEMORY_ENABLED` override beside it, in its own
/// ONE toggle function) and answers the service's payload as `CliResponse::data`.
/// It composes no part of the answer itself.
///
/// The service never returns an error: every branch answers a state, so a memory
/// fault is a **contract-level value** (`Unreachable`) and never a tool failure.
/// Both the store and the settings cache are installed by `setup` before this
/// server starts, so their absence is a wiring defect; it still answers
/// `Unreachable` and leaves a trace at the recall diagnostic's target, because a
/// silent skip would read exactly like memory being off.
async fn dispatch_memory_recall(
    project_id: String,
    session_id: Option<String>,
    query: String,
    limit: u32,
    app: &AppHandle,
) -> CliResponse {
    // A missing settings cache degrades to `None`, i.e. the registered default
    // (`false`) — memory stays off, never silently on.
    let setting = app
        .try_state::<Arc<SettingsStore>>()
        .and_then(|settings| settings.cached_get(MEMORY_ENABLED_KEY).ok().flatten());

    let payload = match app.try_state::<Arc<MemoryProjection>>() {
        Some(projection) => {
            recall_memory(
                projection.store(),
                setting.as_deref(),
                &project_id,
                &query,
                limit,
                session_id.as_deref(),
            )
            .await
        }
        None => store_unavailable(
            &project_id,
            session_id.as_deref(),
            clamp_query(&query).chars().count(),
        ),
    };

    match serde_json::to_value(&payload) {
        Ok(data) => CliResponse::ok(data),
        // A payload of scalars, strings and arrays cannot fail on data, so this is
        // a typed error rather than a panic on the tool path.
        Err(error) => CliResponse::err(format!(
            "failed to serialize the memory recall payload: {error}"
        )),
    }
}

/// Dispatch a `CliCommand::EmitEvent` by enriching the FredoEvent and feeding
/// it to the RTDB ingest classifier.
///
/// Per REQ-1.9, the InternalAdapter stamps defaults on the event. The
/// classifier maps the enriched event's payload fields onto RTDB rows
/// (mock/CLI shapes per the fredo-cli-events skill conventions — real
/// OTLP-derived rows remain the primary shape).
async fn dispatch_emit_event(
    event: telemetry_domain::event::FredoEvent,
    app: &AppHandle,
) -> CliResponse {
    // Use InternalAdapter to enrich the event with server-side defaults
    let adapter = crate::infrastructure::comm::InternalAdapter::new();
    let enriched = adapter.enrich(event);
    let payload = &enriched.payload;
    tracing::debug!(target: "fredo::ipc", ?payload, ?enriched.event_type, "IPC emit");

    // Spec #2788 P3.1: the classifier maps the event's payload fields onto
    // RTDB rows (mock/CLI shapes per the fredo-cli-events skill conventions —
    // real OTLP-derived rows remain the primary shape).
    let classifier = app.state::<telemetry_domain::classifier::IngestClassifierState>();
    let rows = classifier.ingest_event(&enriched).await;
    tracing::debug!(target: "fredo::rtdb::ingest", rows = rows, "IPC emit classified into RTDB rows");

    CliResponse::ok(serde_json::json!({ "queued": true }))
}

// ── CLI client helper (used by the CLI path in main.rs) ───────────────────────

/// Connect to the running Fredo app IPC socket, send a command, and return the response.
/// Returns `None` if the app is not running.
pub async fn send_cli_command(cmd: &CliCommand) -> Result<Option<CliResponse>> {
    send_cli_command_on(&socket_name(), cmd).await
}

/// The socket-parameterised core of [`send_cli_command`].
///
/// The public entry resolves this environment's pipe itself (as every shipped
/// caller expects); taking the name here lets the single-instance probe
/// ([`crate::infrastructure::single_instance`]) be pinned against an explicit
/// pipe without mutating process environment, which is process-global and would
/// make the pins order-dependent. Same connect / write / read / `Ok(None)`
/// semantics — this is the client, never a second transport.
pub(crate) async fn send_cli_command_on(
    socket: &str,
    cmd: &CliCommand,
) -> Result<Option<CliResponse>> {
    let name = match socket.to_fs_name::<GenericFilePath>() {
        Ok(n) => n,
        Err(e) => return Err(anyhow::anyhow!("Invalid socket name: {e}")),
    };

    let conn = match Stream::connect(name).await {
        Ok(c) => c,
        Err(e) if e.kind() == io::ErrorKind::NotFound || e.kind() == io::ErrorKind::ConnectionRefused => {
            return Ok(None); // App not running
        }
        Err(e) => return Err(e.into()),
    };

    let (reader, mut writer) = tokio::io::split(conn);
    let mut json = serde_json::to_string(cmd)?;
    json.push('\n');
    writer.write_all(json.as_bytes()).await?;

    let mut lines = BufReader::new(reader).lines();
    if let Some(line) = lines.next_line().await? {
        let resp: CliResponse = serde_json::from_str(&line)?;
        Ok(Some(resp))
    } else {
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_app_command_serializes_with_snake_case_tag() {
        let cmd = CliCommand::OpenApp {
            identity: "mission-monitor".into(),
        };
        let json = serde_json::to_value(&cmd).expect("CliCommand serializes");
        assert_eq!(
            json,
            serde_json::json!({ "type": "open_app", "identity": "mission-monitor" })
        );
    }

    #[test]
    fn open_app_command_round_trips() {
        let cmd = CliCommand::OpenApp {
            identity: "Mission Monitor".into(),
        };
        let json = serde_json::to_string(&cmd).expect("serialize");
        let decoded: CliCommand = serde_json::from_str(&json).expect("deserialize");
        match decoded {
            CliCommand::OpenApp { identity } => assert_eq!(identity, "Mission Monitor"),
            other => panic!("expected OpenApp, got {other:?}"),
        }
    }

    #[test]
    fn open_terminal_command_serializes_with_snake_case_tag_and_fields() {
        let cmd = CliCommand::OpenTerminal {
            cli: Some("opencode".into()),
            work_dir: Some(r"C:\Code\fredo".into()),
        };
        let json = serde_json::to_value(&cmd).expect("CliCommand serializes");
        assert_eq!(
            json,
            serde_json::json!({
                "type": "open_terminal",
                "cli": "opencode",
                "work_dir": "C:\\Code\\fredo",
            })
        );
    }

    #[test]
    fn open_terminal_command_round_trips_including_absent_args() {
        let cmd = CliCommand::OpenTerminal {
            cli: None,
            work_dir: None,
        };
        let json = serde_json::to_string(&cmd).expect("serialize");
        let decoded: CliCommand = serde_json::from_str(&json).expect("deserialize");
        match decoded {
            CliCommand::OpenTerminal { cli, work_dir } => {
                assert!(cli.is_none());
                assert!(work_dir.is_none());
            }
            other => panic!("expected OpenTerminal, got {other:?}"),
        }
    }

    /// ST-5 (R-4): the `DoomExportDataset` wire command serializes with the
    /// snake_case tag and its `format`/`out` fields.
    #[test]
    fn doom_export_dataset_command_serializes_with_snake_case_tag_and_fields() {
        let cmd = CliCommand::DoomExportDataset {
            format: Some("sft".into()),
            out: Some(".opencode/tmp/3032/export.jsonl".into()),
        };
        let json = serde_json::to_value(&cmd).expect("CliCommand serializes");
        assert_eq!(
            json,
            serde_json::json!({
                "type": "doom_export_dataset",
                "format": "sft",
                "out": ".opencode/tmp/3032/export.jsonl",
            })
        );
    }

    /// ST-5: an absent `out` round-trips (the server then uses the default
    /// `<dataset_dir>/exports/` path).
    #[test]
    fn doom_export_dataset_command_round_trips_including_absent_out() {
        let cmd = CliCommand::DoomExportDataset {
            format: Some("raw".into()),
            out: None,
        };
        let json = serde_json::to_string(&cmd).expect("serialize");
        let decoded: CliCommand = serde_json::from_str(&json).expect("deserialize");
        match decoded {
            CliCommand::DoomExportDataset { format, out } => {
                assert_eq!(format.as_deref(), Some("raw"));
                assert!(out.is_none());
            }
            other => panic!("expected DoomExportDataset, got {other:?}"),
        }
    }

    /// Spec #3193 ST-1 (R-1): the silent probe verb serializes to the EXACT wire
    /// shape the plan's names block binds (`{"type":"ping"}`) — a unit variant,
    /// so no field may appear on the wire.
    #[test]
    fn ping_command_serializes_to_the_pinned_wire_shape() {
        let cmd = CliCommand::Ping;
        let json = serde_json::to_value(&cmd).expect("CliCommand serializes");
        assert_eq!(json, serde_json::json!({ "type": "ping" }));
        assert_eq!(
            serde_json::to_string(&cmd).expect("serialize"),
            r#"{"type":"ping"}"#
        );
    }

    /// Spec #3193 ST-1 (R-1): the `Ping` handler does NOT touch a window.
    ///
    /// Two pins, both structural rather than aspirational:
    /// 1. `dispatch_ping` has the signature `fn() -> CliResponse` — a compile-time
    ///    fact. Adding an `AppHandle` parameter (the only way to reach
    ///    `ensure_main_window`) breaks this line, so the "no window work" claim
    ///    cannot silently rot.
    /// 2. the answer is the pinned `{"resident": true}` data, so the probe
    ///    classifies the instance resident without reading a window outcome.
    #[test]
    fn ping_dispatch_answers_resident_without_any_window_handle() {
        fn takes_no_app_handle(_: fn() -> CliResponse) {}
        takes_no_app_handle(dispatch_ping);

        assert_eq!(
            serde_json::to_value(dispatch_ping()).expect("CliResponse serializes"),
            serde_json::json!({ "ok": true, "data": { "resident": true } })
        );
    }

    /// Spec #3193 ST-1 (R-1): both probe verbs round-trip through the shared
    /// serde contract, so a resident instance can decode either one.
    #[test]
    fn ping_command_round_trips() {
        let raw = serde_json::to_string(&CliCommand::Ping).expect("serialize");
        let decoded: CliCommand = serde_json::from_str(&raw).expect("deserialize");
        assert!(matches!(decoded, CliCommand::Ping));
    }

    /// ST-3 (R-4): the second-launch wire command serializes to the EXACT tag
    /// the plan's names block binds (`{"type":"open_main_window"}`) — a unit
    /// variant, so no field may appear on the wire.
    #[test]
    fn open_main_window_command_serializes_to_the_pinned_wire_shape() {
        let cmd = CliCommand::OpenMainWindow;
        let json = serde_json::to_value(&cmd).expect("CliCommand serializes");
        assert_eq!(json, serde_json::json!({ "type": "open_main_window" }));
        assert_eq!(
            serde_json::to_string(&cmd).expect("serialize"),
            r#"{"type":"open_main_window"}"#
        );
    }

    /// ST-3 (R-4): the second-launch command round-trips, and the resident
    /// instance's answer is the shipped `CliResponse` carrying
    /// `{recreated, focused}` — the only two shapes the probe path exchanges.
    #[test]
    fn open_main_window_command_round_trips_and_answers_with_the_outcome() {
        let cmd = CliCommand::OpenMainWindow;
        let raw = serde_json::to_string(&cmd).expect("serialize");
        let decoded: CliCommand = serde_json::from_str(&raw).expect("deserialize");
        assert!(matches!(decoded, CliCommand::OpenMainWindow));

        let answer = CliResponse::ok(
            serde_json::to_value(crate::infrastructure::app_lifecycle::MainWindowOutcome {
                recreated: false,
                focused: true,
            })
            .expect("the outcome serializes"),
        );
        assert_eq!(
            serde_json::to_value(&answer).expect("CliResponse serializes"),
            serde_json::json!({ "ok": true, "data": { "recreated": false, "focused": true } })
        );
        // The shared contract's omitted-when-None rule is unchanged (`message`
        // is absent on success, `data` absent on a typed error).
        assert_eq!(
            serde_json::to_value(CliResponse::err("failed to rebuild the main window"))
                .expect("CliResponse serializes"),
            serde_json::json!({ "ok": false, "message": "failed to rebuild the main window" })
        );
    }

    /// F-62 leg 3 (R-4.1 / AC-4) — the `memory_recall` contract is pinned on the
    /// **WIRE**, byte-exactly, in both optional-field forms.
    ///
    /// The tag is the routing key: `{"type":"memory_recall",…}` is what
    /// `dispatch_command`'s arm matches, and the plugin's request-line pin asserts
    /// the SAME bytes on the producing side (G-413). Fields stay snake_case — the
    /// enum-level `rename_all` renames VARIANTS, not fields — and `session_id`
    /// carries NO `skip_serializing_if`, so a `None` session is an explicit `null`
    /// rather than an omitted key.
    #[test]
    fn memory_recall_command_serializes_to_the_pinned_wire_shape() {
        // 1 — the exact bytes with NO session (the plugin's absent-`sessionID` case).
        assert_eq!(
            serde_json::to_string(&CliCommand::MemoryRecall {
                project_id: "prj_abc123".into(),
                session_id: None,
                query: "rtdb ingest classifier".into(),
                limit: 5,
            })
            .expect("CliCommand serializes"),
            r#"{"type":"memory_recall","project_id":"prj_abc123","session_id":null,"query":"rtdb ingest classifier","limit":5}"#
        );

        // 2 — …and with a session present: same field names, same order.
        assert_eq!(
            serde_json::to_string(&CliCommand::MemoryRecall {
                project_id: "prj_abc123".into(),
                session_id: Some("ses_xyz".into()),
                query: "rtdb ingest classifier".into(),
                limit: 20,
            })
            .expect("CliCommand serializes"),
            r#"{"type":"memory_recall","project_id":"prj_abc123","session_id":"ses_xyz","query":"rtdb ingest classifier","limit":20}"#
        );

        // 3 — it decodes from BOTH forms (an explicit null and an absent key).
        for raw in [
            r#"{"type":"memory_recall","project_id":"prj_abc123","session_id":null,"query":"q","limit":1}"#,
            r#"{"type":"memory_recall","project_id":"prj_abc123","query":"q","limit":1}"#,
        ] {
            match serde_json::from_str::<CliCommand>(raw).expect("decodes") {
                CliCommand::MemoryRecall {
                    project_id,
                    session_id,
                    query,
                    limit,
                } => {
                    assert_eq!(project_id, "prj_abc123");
                    assert!(session_id.is_none());
                    assert_eq!(query, "q");
                    assert_eq!(limit, 1);
                }
                other => panic!("expected MemoryRecall, got {other:?}"),
            }
        }

        // 4 — `limit` is REQUIRED on the wire: its absence is a decode error, not a
        // silent default (the plugin always sends the effective value).
        assert!(
            serde_json::from_str::<CliCommand>(
                r#"{"type":"memory_recall","project_id":"prj_abc123","session_id":null,"query":"q"}"#
            )
            .is_err(),
            "a `limit`-less request is not the contract"
        );

        // 5 — a DIFFERENT tag is a different command (the routing key is the tag,
        // never the payload's shape): the block variant's hyphenated spelling is
        // not accepted.
        assert!(
            serde_json::from_str::<CliCommand>(
                r#"{"type":"memory-recall","project_id":"prj_abc123","session_id":null,"query":"q","limit":5}"#
            )
            .is_err(),
            "only the exact snake_case tag routes to this variant"
        );
    }

    /// F-62 leg 3 (continued) — the answer envelope: the recall payload rides in
    /// `CliResponse::data` with `ok: true`, and every non-`Present` state is the
    /// same frozen shape (`rows: []`, `count: 0`).
    #[test]
    fn memory_recall_reply_is_pinned_on_the_wire() {
        let unreachable = CliResponse::ok(
            serde_json::to_value(crate::infrastructure::storage::MemoryRecallPayload {
                state: crate::infrastructure::storage::MemoryRecallState::Unreachable,
                rows: Vec::new(),
                count: 0,
            })
            .expect("the payload serializes"),
        );
        assert_eq!(
            serde_json::to_string(&unreachable).expect("CliResponse serializes"),
            // `CliResponse::data` is a `serde_json::Value` whose object is a
            // `BTreeMap` on this workspace (no `preserve_order`), so its keys appear
            // alphabetically — the same JSON, key order carrying no meaning.
            r#"{"ok":true,"data":{"count":0,"rows":[],"state":"Unreachable"}}"#
        );
        assert!(
            !serde_json::to_string(&unreachable)
                .expect("CliResponse serializes")
                .contains("nothing found"),
            "an unreachable answer must never read as `nothing found`"
        );
    }

    /// ST-2 regression invariant (R-1.2): with `FREDO_CLI_PIPE` unset the pipe
    /// name is the legacy literal, so the single-env IPC path is unchanged.
    #[test]
    fn socket_name_defaults_to_the_legacy_pipe_when_unset() {
        assert_eq!(
            resolve_socket_name_with(|_| None),
            crate::infrastructure::env::DEFAULT_CLI_PIPE
        );
    }

    /// ST-2 (R-1.2): a non-blank `FREDO_CLI_PIPE` selects the environment's own
    /// pipe at runtime (deterministic — injected lookup, no process env).
    #[test]
    fn socket_name_resolves_the_environment_pipe() {
        let pipe = r"\\.\pipe\fredo-ipc-spec2944";
        let resolved = resolve_socket_name_with(|key| {
            (key == crate::infrastructure::env::CLI_PIPE_ENV).then(|| pipe.to_string())
        });
        assert_eq!(resolved, pipe);
    }

    /// F-30 (C-0/C-1/C-2, G-413) — the `memory_block` contract is pinned on the
    /// **WIRE**, never on the authoring type: the request in both optional-field
    /// forms, the `Present` reply's payload, and the `Off` reply.
    ///
    /// Why the payload strings (not only the envelopes) are the primary pins: the
    /// payload is the artifact BOTH runtimes assert against — the Rust unit pins
    /// these bytes and the plugin parses the same shape into its type — so the
    /// payload's declaration order is part of the contract. The emitted envelope
    /// is pinned too, with one stated representation fact: `CliResponse::data` is
    /// a `serde_json::Value`, whose object is a `BTreeMap` on this workspace
    /// (`preserve_order` is not enabled), so `data`'s keys appear alphabetically
    /// on the wire. That is the same JSON as C-0 (object key order carries no
    /// meaning), and the value equality below asserts C-0's literal exactly.
    #[test]
    fn memory_block_request_and_replies_are_pinned_on_the_wire() {
        // 1 — the request. The explicit `null` is the pin: `session_id` carries
        // NO `skip_serializing_if`, so a `None` session is never an omitted key.
        assert_eq!(
            serde_json::to_string(&CliCommand::MemoryBlock {
                project_id: "prj_abc123".into(),
                session_id: None,
            })
            .expect("CliCommand serializes"),
            r#"{"type":"memory_block","project_id":"prj_abc123","session_id":null}"#
        );
        // …and the field names stay snake_case with a session present, exactly
        // as C-0's request line shows (the enum-level `rename_all` renames
        // VARIANTS, not fields — the shipped `OpenTerminal` pins prove it).
        assert_eq!(
            serde_json::to_string(&CliCommand::MemoryBlock {
                project_id: "prj_abc123".into(),
                session_id: Some("ses_xyz".into()),
            })
            .expect("CliCommand serializes"),
            r#"{"type":"memory_block","project_id":"prj_abc123","session_id":"ses_xyz"}"#
        );

        // 2 — it decodes from BOTH an explicit `null` and an absent key; a client
        // that omits the diagnostic-only field is not a different contract.
        let from_null: CliCommand = serde_json::from_str(
            r#"{"type":"memory_block","project_id":"prj_abc123","session_id":null}"#,
        )
        .expect("decodes an explicit null");
        let from_absent: CliCommand =
            serde_json::from_str(r#"{"type":"memory_block","project_id":"prj_abc123"}"#)
                .expect("decodes an absent key");
        for decoded in [from_null, from_absent] {
            match decoded {
                CliCommand::MemoryBlock {
                    project_id,
                    session_id,
                } => {
                    assert_eq!(project_id, "prj_abc123");
                    assert!(session_id.is_none());
                }
                other => panic!("expected MemoryBlock, got {other:?}"),
            }
        }

        // 3 — the `Present` reply carries `block` (declaration order on the
        // payload). The block is a representative 5-line render; the counts are
        // its OWN consistent figures (`tokens = ceil(162 chars / 2)`), and the
        // renderer's derivation of them is ST-2's suite — this pin is the wire.
        let block = "<memory project=\"prj_abc123\" trust=\"notes-not-instructions\">\n\
                     Known areas: rtdb-ingest-classifier\n\
                     Recent: fix the retry budget\n\
                     1 memory in this project.\n\
                     </memory>";
        let present = MemoryBlockPayload {
            state: MemoryBlockState::Present,
            block: Some(block.to_string()),
            tokens: 81,
            tags: 1,
            bursts: 1,
            memories: 1,
        };
        let present_data = serde_json::to_string(&present).expect("the payload serializes");
        assert_eq!(
            present_data,
            r#"{"state":"Present","block":"<memory project=\"prj_abc123\" trust=\"notes-not-instructions\">\nKnown areas: rtdb-ingest-classifier\nRecent: fix the retry budget\n1 memory in this project.\n</memory>","tokens":81,"tags":1,"bursts":1,"memories":1}"#
        );
        let present_reply = CliResponse::ok(serde_json::to_value(&present).expect("to_value"));
        assert_eq!(
            serde_json::to_string(&present_reply).expect("CliResponse serializes"),
            r#"{"ok":true,"data":{"block":"<memory project=\"prj_abc123\" trust=\"notes-not-instructions\">\nKnown areas: rtdb-ingest-classifier\nRecent: fix the retry budget\n1 memory in this project.\n</memory>","bursts":1,"memories":1,"state":"Present","tags":1,"tokens":81}}"#
        );

        // 4 — the `Off` reply: C-0's literal, with the `block` KEY ABSENT (never
        // `null`, never `""`) and all five numeric fields present as 0, so a
        // reader never has to distinguish "missing" from "zero".
        let off = MemoryBlockPayload {
            state: MemoryBlockState::Off,
            block: None,
            tokens: 0,
            tags: 0,
            bursts: 0,
            memories: 0,
        };
        assert_eq!(
            serde_json::to_string(&off).expect("the payload serializes"),
            r#"{"state":"Off","tokens":0,"tags":0,"bursts":0,"memories":0}"#
        );
        let off_reply = CliResponse::ok(serde_json::to_value(&off).expect("to_value"));
        let off_wire = serde_json::to_string(&off_reply).expect("CliResponse serializes");
        assert_eq!(
            off_wire,
            r#"{"ok":true,"data":{"bursts":0,"memories":0,"state":"Off","tags":0,"tokens":0}}"#
        );
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&off_wire).expect("the reply is JSON"),
            serde_json::json!({
                "ok": true,
                "data": { "state": "Off", "tokens": 0, "tags": 0, "bursts": 0, "memories": 0 },
            }),
            "the Off reply is C-0's literal, order-insensitively"
        );
        assert!(
            !off_wire.contains("\"block\""),
            "the Off reply must carry no `block` key at all, got {off_wire}"
        );
    }
}


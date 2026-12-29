#![allow(dead_code)]

pub mod commands;

use anyhow::Result;
use clap::{Parser, Subcommand};
use std::io::IsTerminal;

use crate::infrastructure::ipc::{send_cli_command, CliCommand, CliIpcTimeout, CliResponse};
use commands::companion_probe::CompanionArgs;
use commands::doom_export::{DoomArgs, DoomCommand};
use commands::emit::EmitArgs;
use commands::open_app::OpenAppArgs;
use commands::open_terminal::OpenTerminalArgs;
use commands::setup::SetupArgs;

/// fredo — infrastructure AI CLI
///
/// Forwards OpenCode plugin events into the running Fredo desktop app
/// for real-time observability in the mission-control panel.
#[derive(Debug, Parser)]
#[command(name = "fredo", version, about, long_about = None)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Commands,
}

#[derive(Debug, Subcommand)]
pub enum Commands {
    /// Emit a FredoEvent into the running application
    Emit(EmitArgs),
    /// Check or perform Fredo setup operations (PATH, OpenCode version gate, global plugin, model)
    Setup(SetupArgs),
    /// Open a Fredo app window by stable id or display name
    OpenApp(OpenAppArgs),
    /// Open the Terminal window, optionally starting a CLI in a folder
    OpenTerminal(OpenTerminalArgs),
    /// Doom Mode maintenance commands (local only; no egress)
    Doom(DoomArgs),
    /// Companion engine diagnostics and the scoring harness (runs locally; no app instance required)
    Companion(CompanionArgs),
}

/// Run the CLI. Connects to the running Fredo app over the local socket,
/// sends the command, and reports the outcome.
/// Falls back to printing JSON to stdout if the app is not running.
pub fn run(cli: Cli) -> Result<()> {
    let rt = tokio::runtime::Runtime::new()?;
    rt.block_on(async { run_async(cli).await })
}

async fn run_async(cli: Cli) -> Result<()> {
    // Setup runs locally without requiring the app to be running. It is handled
    // BEFORE the IPC dispatch: Setup is a bounded one-shot.
    match cli.command {
        Commands::Setup(ref args) => return commands::setup::run_setup(args).await,
        // `companion probe` is the ONE shipped diagnostic for a RELEASE binary:
        // the release build has no MCP bridge, so it starts its own in-process
        // engine, runs one bounded turn, and prints JSON. `companion score` is its
        // scoring sibling (the fixture harness). Both are handled BEFORE the IPC
        // dispatch — neither needs a running app.
        Commands::Companion(ref args) => {
            return commands::companion_probe::run_companion(args).await;
        }
        other => {
            let ipc_cmd = build_ipc_command(other);
            let response = match send_cli_command(&ipc_cmd).await {
                Ok(response) => response,
                Err(error) => match cli_ipc_timeout_outcome(&error) {
                    Some((code, line)) => {
                        eprintln!("{line}");
                        std::process::exit(code);
                    }
                    None => return Err(error),
                },
            };

            match exit_code_for_response(response.as_ref()) {
                0 => {
                    if let Some(resp) = response {
                        match resp.data {
                            Some(data) => println!("{}", serde_json::to_string_pretty(&data)?),
                            None => println!("ok"),
                        }
                    }
                }
                1 => {
                    // Machine-readable failure data (e.g. the app-open outcome) goes to
                    // stdout; the human-readable message stays on the log line.
                    if let Some(data) = response.as_ref().and_then(|resp| resp.data.clone()) {
                        println!("{}", serde_json::to_string_pretty(&data)?);
                    }
                    let message = response
                        .as_ref()
                        .and_then(|resp| resp.message.clone())
                        .unwrap_or_else(|| "unknown error".to_string());
                    tracing::error!(target: "fredo::cli", message = %message, "CLI error response");
                    std::process::exit(1);
                }
                _ => {
                    if std::io::stderr().is_terminal() {
                        tracing::error!(target: "fredo::cli", "IPC socket not found");
                        tracing::info!(target: "fredo::cli", "Tip: run `fredo` to launch the desktop app.");
                    }
                    std::process::exit(2);
                }
            }
        }
    }

    Ok(())
}

/// The CLI's outcome for a failed IPC call (Spec #3551, R-1): `Some((exit_code,
/// stderr_line))` iff the error chain carries [`CliIpcTimeout`]; `None` for every
/// other error (propagated to `main.rs` unchanged, exit 1).
///
/// The shipped rendering for the typed timeout is exit code `1` and the one line
/// `fredo: IPC call timed out after 30000 ms: the app's IPC listener accepted the
/// command but did not answer (the app may be hung)` (the line delegates to the
/// typed error's Display, so the ms figure is derived from its `bound`).
pub fn cli_ipc_timeout_outcome(error: &anyhow::Error) -> Option<(i32, String)> {
    let timeout = error
        .chain()
        .find_map(|cause| cause.downcast_ref::<CliIpcTimeout>())?;
    Some((1, format!("fredo: {timeout}")))
}

/// The CLI process exit code for an IPC round trip:
/// `0` — the command succeeded; `1` — the app handled it but reported failure;
/// `2` — the app is not running (the unchanged fallback).
pub fn exit_code_for_response(response: Option<&CliResponse>) -> i32 {
    match response {
        Some(resp) if resp.ok => 0,
        Some(_) => 1,
        None => 2,
    }
}

/// The process exit code for a clap parse failure: `0` for `--help` /
/// `--version` (a successful, informative request), `1` for a malformed
/// invocation (`invalid-argument`) — NEVER clap's default `2`, which this CLI
/// reserves for app-not-running (R-3.3 / R-4.4).
pub fn exit_code_for_parse_error(kind: clap::error::ErrorKind) -> i32 {
    match kind {
        clap::error::ErrorKind::DisplayHelp
        | clap::error::ErrorKind::DisplayVersion
        | clap::error::ErrorKind::DisplayHelpOnMissingArgumentOrSubcommand => 0,
        _ => 1,
    }
}

fn build_ipc_command(cmd: Commands) -> CliCommand {
    match cmd {
        Commands::Emit(args) => {
            let event = commands::emit::build_fredo_event_from_args(args)
                .expect("Failed to build FredoEvent from args");
            tracing::debug!(target: "fredo::cli", payload = ?event.payload, "CLI payload");
            let json = serde_json::to_string(&event).unwrap_or_default();
            let json_truncated = &json[..std::cmp::min(200, json.len())];
            tracing::debug!(target: "fredo::cli", json = %json_truncated, "CLI event JSON");
            CliCommand::EmitEvent { event }
        }
        Commands::OpenApp(args) => CliCommand::OpenApp {
            identity: args.identity,
        },
        Commands::OpenTerminal(args) => CliCommand::OpenTerminal {
            cli: args.cli,
            work_dir: args.dir,
        },
        Commands::Doom(args) => match args.command {
            DoomCommand::ExportDataset(export) => CliCommand::DoomExportDataset {
                format: Some(export.format.as_str().to_string()),
                out: export.out,
            },
        },
        Commands::Setup(_) => {
            // Setup commands are handled locally in run_async, not via IPC.
            unreachable!("Setup command should be handled before IPC dispatch")
        }
        Commands::Companion(_) => {
            // The companion probe is handled locally in run_async, not via IPC.
            unreachable!("Companion command should be handled before IPC dispatch")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::cli::commands::emit::EmitArgs;

    #[test]
    fn build_ipc_command_emit_event_maps_all_fields() {
        let args = EmitArgs {
            event_type: crate::infrastructure::cli::commands::emit::CliEventType::ToolUse,
            state: crate::infrastructure::cli::commands::emit::CliEventState::Init,
            tool_name: Some("test-tool".into()),
            session_id: "test-session".into(),
            correlation_id: Some("test-corr".into()),
            provider: crate::infrastructure::cli::commands::emit::CliEventProvider::Internal,
            payload: Some(r#"{"key":"value"}"#.into()),
            file: None,
        };
        let cmd = Commands::Emit(args);
        let ipc_cmd = build_ipc_command(cmd);

        let event = match ipc_cmd {
            CliCommand::EmitEvent { event } => event,
            other => panic!("expected CliCommand::EmitEvent, got {other:?}"),
        };
        assert_eq!(
            event.event_type,
            telemetry_domain::event::EventType::ToolUse
        );
        assert_eq!(event.state, telemetry_domain::event::EventState::Init);
        assert_eq!(
            event.provider,
            telemetry_domain::event::EventProvider::Internal
        );
        assert_eq!(event.session_id, "test-session");
        assert_eq!(event.tool_name, Some("test-tool".into()));
        assert_eq!(event.correlation_id, Some("test-corr".into()));
    }

    #[test]
    #[should_panic(expected = "Setup command should be handled before IPC dispatch")]
    fn build_ipc_command_setup_panics() {
        let args = commands::setup::SetupArgs {
            check: false,
            add_to_path: false,
            install_plugin: false,
            download_model: false,
        };
        let cmd = Commands::Setup(args);
        build_ipc_command(cmd);
    }

    #[test]
    fn build_ipc_command_open_app_maps_identity() {
        let cmd = Commands::OpenApp(commands::open_app::OpenAppArgs {
            identity: "Mission Monitor".into(),
        });
        match build_ipc_command(cmd) {
            CliCommand::OpenApp { identity } => assert_eq!(identity, "Mission Monitor"),
            other => panic!("expected CliCommand::OpenApp, got {other:?}"),
        }
    }

    #[test]
    fn cli_help_lists_open_app_emit_and_setup() {
        use clap::CommandFactory;

        let mut root = Cli::command();
        let help = root.render_long_help().to_string();
        assert!(help.contains("open-app"), "`fredo --help` must list open-app:\n{help}");
        assert!(help.contains("open-terminal"), "`fredo --help` must list open-terminal:\n{help}");
        assert!(help.contains("emit"), "`fredo --help` must keep listing emit:\n{help}");
        assert!(help.contains("setup"), "`fredo --help` must keep listing setup:\n{help}");

        let sub = root
            .find_subcommand_mut("open-app")
            .expect("open-app is a registered subcommand");
        let sub_help = sub.render_long_help().to_string();
        assert!(
            sub_help.contains("IDENTITY"),
            "`fredo open-app --help` must name the identity argument:\n{sub_help}"
        );

        let terminal = root
            .find_subcommand_mut("open-terminal")
            .expect("open-terminal is a registered subcommand");
        let terminal_help = terminal.render_long_help().to_string();
        assert!(
            terminal_help.contains("--cli"),
            "`fredo open-terminal --help` must name --cli:\n{terminal_help}"
        );
        assert!(
            terminal_help.contains("--dir"),
            "`fredo open-terminal --help` must name --dir:\n{terminal_help}"
        );
        // ST-2a / F-81: the advertised value set includes the plain-shell type.
        assert!(
            terminal_help.contains("shell|opencode|copilot"),
            "`fredo open-terminal --help` must advertise the `shell` value:\n{terminal_help}"
        );
    }

    #[test]
    fn build_ipc_command_open_terminal_maps_cli_and_dir() {
        let cmd = Commands::OpenTerminal(commands::open_terminal::OpenTerminalArgs {
            cli: Some("copilot".into()),
            dir: Some(r"C:\Code\fredo".into()),
        });
        match build_ipc_command(cmd) {
            CliCommand::OpenTerminal { cli, work_dir } => {
                assert_eq!(cli.as_deref(), Some("copilot"));
                assert_eq!(work_dir.as_deref(), Some(r"C:\Code\fredo"));
            }
            other => panic!("expected CliCommand::OpenTerminal, got {other:?}"),
        }
    }

    #[test]
    fn open_terminal_subcommand_parses_free_form_values() {
        // Free-form `Option<String>`s: an unknown CLI and a bogus dir parse
        // cleanly so the RUNNING APP (not clap) decides the outcome (R-3.4).
        let cli = Cli::try_parse_from([
            "fredo",
            "open-terminal",
            "--cli",
            "bogus",
            "--dir",
            r"C:\no-such-dir",
        ])
        .expect("free-form values parse as one invocation");
        match cli.command {
            Commands::OpenTerminal(args) => {
                assert_eq!(args.cli.as_deref(), Some("bogus"));
                assert_eq!(args.dir.as_deref(), Some(r"C:\no-such-dir"));
            }
            other => panic!("expected OpenTerminal, got {other:?}"),
        }
    }

    #[test]
    fn open_terminal_subcommand_accepts_no_args() {
        let cli = Cli::try_parse_from(["fredo", "open-terminal"]).expect("no-arg form parses");
        match cli.command {
            Commands::OpenTerminal(args) => {
                assert!(args.cli.is_none());
                assert!(args.dir.is_none());
            }
            other => panic!("expected OpenTerminal, got {other:?}"),
        }
    }

    #[test]
    fn exit_code_for_parse_error_never_returns_clap_default_two() {
        use clap::error::ErrorKind;
        // Help / version are successful, informative requests.
        assert_eq!(exit_code_for_parse_error(ErrorKind::DisplayHelp), 0);
        assert_eq!(exit_code_for_parse_error(ErrorKind::DisplayVersion), 0);
        // A malformed invocation is `invalid-argument` — exit 1, never 2.
        assert_eq!(exit_code_for_parse_error(ErrorKind::UnknownArgument), 1);
        assert_eq!(exit_code_for_parse_error(ErrorKind::InvalidValue), 1);
        assert_eq!(exit_code_for_parse_error(ErrorKind::MissingSubcommand), 1);
        assert_eq!(exit_code_for_parse_error(ErrorKind::ArgumentConflict), 1);
    }

    /// ST-1 (#3194): the retired `ingest` subcommand is ABSENT — `fredo --help`
    /// lists no `ingest`, and no surviving subcommand renders the retired
    /// `--run-ms`/`--shutdown-file` daemon seams. The absence is asserted
    /// structurally, not by a hidden-subcommand judgement (R-4a/R-5b).
    #[test]
    fn cli_help_does_not_expose_the_retired_ingest_subcommand() {
        use clap::CommandFactory;

        let mut root = Cli::command();
        let help = root.render_long_help().to_string();
        assert!(
            !help.contains("ingest"),
            "`fredo --help` must NOT list the retired `ingest` subcommand:\n{help}"
        );

        // The retired seams must not reappear on ANY surviving subcommand.
        for sub in root.get_subcommands_mut() {
            let name = sub.get_name().to_string();
            let sub_help = sub.render_long_help().to_string();
            for seam in ["--run-ms", "--shutdown-file"] {
                assert!(
                    !sub_help.contains(seam),
                    "`fredo {name} --help` must NOT render the retired {seam}:\n{sub_help}"
                );
            }
        }
    }

    #[test]
    fn a_malformed_open_terminal_invocation_is_a_parse_error_exit_one() {
        // `--cli` with no value is clap's own parse error (the app never sees
        // it): main.rs turns that into `invalid-argument` / exit 1.
        let err = Cli::try_parse_from(["fredo", "open-terminal", "--cli"])
            .expect_err("a missing value is a parse error");
        assert_eq!(exit_code_for_parse_error(err.kind()), 1);

        let unknown = Cli::try_parse_from(["fredo", "open-terminal", "--bogus-flag"])
            .expect_err("an unknown flag is a parse error");
        assert_eq!(exit_code_for_parse_error(unknown.kind()), 1);
    }

    #[test]
    fn open_app_subcommand_parses_quoted_display_name() {
        let cli = Cli::try_parse_from(["fredo", "open-app", "Mission Monitor"])
            .expect("a quoted display name parses as ONE positional");
        match cli.command {
            Commands::OpenApp(args) => assert_eq!(args.identity, "Mission Monitor"),
            other => panic!("expected OpenApp, got {other:?}"),
        }
    }

    #[test]
    fn exit_code_for_response_maps_all_three_outcomes() {
        let ok = CliResponse::ok(serde_json::json!({ "outcome": "opened" }));
        assert_eq!(exit_code_for_response(Some(&ok)), 0);

        let failed = CliResponse {
            ok: false,
            message: Some("unknown app".into()),
            data: Some(serde_json::json!({ "outcome": "unknown" })),
        };
        assert_eq!(exit_code_for_response(Some(&failed)), 1);

        assert_eq!(exit_code_for_response(None), 2);
    }

    /// ST-5 (R-4): `fredo doom export-dataset --format <fmt> --out <path>` builds
    /// the `export_doom_dataset` IPC payload — the format token and the out path
    /// map through unchanged, for every value in the declared value set.
    #[test]
    fn build_ipc_command_doom_export_dataset_maps_format_and_out() {
        for token in ["raw", "sft", "dpo"] {
            let cli = Cli::try_parse_from([
                "fredo",
                "doom",
                "export-dataset",
                "--format",
                token,
                "--out",
                "copy.jsonl",
            ])
            .unwrap_or_else(|e| panic!("--format {token} must parse: {e}"));
            match build_ipc_command(cli.command) {
                CliCommand::DoomExportDataset { format, out } => {
                    assert_eq!(format.as_deref(), Some(token), "--format {token} payload");
                    assert_eq!(out.as_deref(), Some("copy.jsonl"), "--out payload");
                }
                other => panic!("expected DoomExportDataset, got {other:?}"),
            }
        }
    }

    /// ST-5 (R-4): `--format` defaults to `raw` and `--out` is optional (the
    /// server then writes to `<dataset_dir>/exports/`).
    #[test]
    fn doom_export_dataset_defaults_to_raw_with_no_out() {
        let cli =
            Cli::try_parse_from(["fredo", "doom", "export-dataset"]).expect("default form parses");
        match build_ipc_command(cli.command) {
            CliCommand::DoomExportDataset { format, out } => {
                assert_eq!(format.as_deref(), Some("raw"));
                assert!(out.is_none());
            }
            other => panic!("expected DoomExportDataset, got {other:?}"),
        }
    }

    /// ST-5 (G-254): an unknown `--format` is rejected by clap (exit 1), never
    /// forwarded to the app and never mistaken for app-not-running (exit 2).
    #[test]
    fn doom_export_dataset_rejects_an_invalid_format() {
        let err = Cli::try_parse_from(["fredo", "doom", "export-dataset", "--format", "bogus"])
            .expect_err("an invalid --format is a parse error");
        assert_eq!(exit_code_for_parse_error(err.kind()), 1);
    }

    /// ST-5 (G-254): the declared help names `doom` / `export-dataset`, both
    /// flags, the `raw` default, and the FULL format value set — the shipped help
    /// is part of the shipped surface.
    #[test]
    fn cli_help_lists_doom_export_dataset_and_its_value_set() {
        use clap::CommandFactory;

        let mut root = Cli::command();
        let help = root.render_long_help().to_string();
        assert!(help.contains("doom"), "`fredo --help` must list doom:\n{help}");

        let doom = root
            .find_subcommand_mut("doom")
            .expect("doom is a registered subcommand");
        let doom_help = doom.render_long_help().to_string();
        assert!(
            doom_help.contains("export-dataset"),
            "`fredo doom --help` must list export-dataset:\n{doom_help}"
        );

        let export = doom
            .find_subcommand_mut("export-dataset")
            .expect("export-dataset is a registered subcommand");
        let export_help = export.render_long_help().to_string();
        assert!(
            export_help.contains("--format"),
            "`fredo doom export-dataset --help` must name --format:\n{export_help}"
        );
        assert!(
            export_help.contains("--out"),
            "`fredo doom export-dataset --help` must name --out:\n{export_help}"
        );
        for value in ["raw", "sft", "dpo"] {
            assert!(
                export_help.contains(value),
                "`fredo doom export-dataset --help` must advertise {value}:\n{export_help}"
            );
        }
        assert!(
            export_help.contains("[default: raw]"),
            "`fredo doom export-dataset --help` must name the raw default:\n{export_help}"
        );
    }

    /// Q-2 (Spec #3551, R-1): the typed IPC timeout maps to exit code 1 and the
    /// ONE pinned stderr line — even when the timeout is nested under context
    /// (the chain walk, not a top-level downcast).
    #[test]
    fn cli_ipc_timeout_outcome_is_one_and_the_pinned_stderr_line() {
        use crate::infrastructure::ipc;

        let error = anyhow::Error::new(ipc::CliIpcTimeout {
            bound: ipc::CLI_IPC_TIMEOUT,
        })
        .context("sending the command over the IPC pipe failed");
        assert_eq!(
            cli_ipc_timeout_outcome(&error),
            Some((
                1,
                "fredo: IPC call timed out after 30000 ms: the app's IPC listener accepted the command but did not answer (the app may be hung)".to_string(),
            ))
        );

        // The ms figure is derived from the typed error's own bound.
        assert_eq!(
            ipc::CliIpcTimeout {
                bound: std::time::Duration::from_secs(5),
            }
            .to_string(),
            "IPC call timed out after 5000 ms: the app's IPC listener accepted the command but did not answer (the app may be hung)"
        );
    }

    /// Q-2's negative pin: an ordinary error is never mislabelled as a timeout
    /// (`run_async` propagates it to `main.rs` unchanged).
    #[test]
    fn cli_ipc_timeout_outcome_is_none_for_other_errors() {
        assert_eq!(cli_ipc_timeout_outcome(&anyhow::anyhow!("boom")), None);

        let wrapped =
            anyhow::anyhow!("boom").context("sending the command over the IPC pipe failed");
        assert_eq!(cli_ipc_timeout_outcome(&wrapped), None);
    }
}
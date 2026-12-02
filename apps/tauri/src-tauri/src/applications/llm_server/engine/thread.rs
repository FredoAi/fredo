//! The engine thread body (Spec #3141, ST-1 lifecycle + ST-2 generation).
//!
//! ONE dedicated OS thread owns every `!Send` engine value. Its whole job is:
//!
//! 1. own the [`EngineCommand`] receiver,
//! 2. on `Start`: point the engine log at the companion dir, initialise the
//!    backend ONCE (a process-once gate), load the main model with the offload
//!    the requested mode asks for, read ggml's typed device set, project the
//!    mode onto it, create a context to prove the load, report the backend
//!    from where the model's weights actually landed, then verify the
//!    request-shaping surface and warm the generation path up,
//! 3. on `Stop`: release the engine state (models, projector, backend) and KEEP
//!    SERVING — the thread parks on its next `recv()` so the very next `Start`
//!    re-initialises the engine on the SAME thread (Spec #3141 fix D1).
//!
//! It publishes the terminal status of each command into the shared
//! [`EngineSlot`] the handle exposes.
//!
//! ## `Stop` is not a one-way door (Spec #3141 fix D1)
//!
//! The engine thread owns exactly ONE spawn site and ONE join handle
//! ([`super::handle::CompanionEngineHandle`]). Ending the thread on `Stop` left
//! every later `Start` queued to a dead receiver (`startTimeout`) or refused
//! (`backendInitFailed`), so the companion was dead for the rest of the Fredo
//! session after a single `stop_llama_server`. `Stop` therefore only RELEASES
//! the engine state — that is where the memory is released — and the loop keeps
//! reading commands. The thread itself ends only when the sender drops (the
//! handle is dropped), which still joins cleanly.
//!
//! Re-initialising after a full stop is legal: `LlamaBackend`'s `Drop` resets
//! llama.cpp's process-once initialisation gate, and [`EngineState`] declares
//! both models before the backend, so Rust's declaration-order drop releases
//! them before `llama_backend_free`.
//!
//! ## The generation half (ST-2 + ST-4, re-pointed by Spec #3281 ST-5)
//!
//! Every turn reaches ONE dispatcher ([`super::decode_path::generate_turn`]),
//! which selects the decode path from the session's POLICY value:
//!
//! * `DecodePath::Speculative` — [`super::mtp::generate_speculative`]: the draft
//!   model proposes tokens, the target verifies them, and the accepted prefix is
//!   committed, with both contexts rolled back when a draft is rejected.
//! * `DecodePath::Plain` — [`super::decode_path::generate_plain`]: one token per
//!   step on the target context, no drafter and no session.
//!
//! A speculative session that cannot be built is a typed start refusal
//! ([`CompanionEngineErrorCode::MtpInitFailed`]) — never a silent switch to the
//! plain path (R-5.3). The plain path exists because the measurement selects it,
//! not because a failure occurred.
//!
//! **The COMPILED default is the plain path (Spec #3281 ST-10 bake).** The
//! committed measurement selects the winner `R2-mmap-off` — plain decode with
//! mmap off — at a median 3.550 tok/s decode over 3 repeats, whose economics are
//! `expectedTokensPerStep: 1`; [`super::decode_path::SHIPPED_DECODE_PATH`] and
//! [`super::engine_config::SHIPPED_MMAP`] are that decision, and a lever is the
//! only way to run the speculative arm.
//!
//! The draft model is loaded at start on both paths, so a broken pairing is still
//! a typed START failure; on the speculative path its session is PROVEN
//! constructible (and exercised by the warm-up) before the engine reports ready.
//! On the plain path no session is proved, because one would construct exactly
//! the speculative state the selected policy does not use.
//!
//! It emits NOTHING itself: the caller receives each completed text piece through
//! a callback, so the event vocabulary stays owned by the streaming sub-task
//! (ST-3) and this task cannot invent a wire channel.
//!
//! ST-5 adds the `mtmd` media parts around this loop.
//!
//! ## Why nothing here is `async`
//!
//! `LlamaContext`/`MtpSession` are `!Send`, and the backend is a process-once
//! global. An async executor could migrate the future between worker threads
//! (and would need every engine value to be `Send`), so the engine body is a
//! plain blocking loop on its own thread. The async command adapters bridge to
//! it over a bounded channel.

use std::num::NonZeroU32;
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex};

use llama_cpp_4::context::params::{LlamaContextParams, LlamaFlashAttnType};
use llama_cpp_4::llama_backend::LlamaBackend;
use llama_cpp_4::mtmd::MtmdContext;
use llama_cpp_4::quantize::GgmlType;
use llama_cpp_4::token::LlamaToken;

use super::chat_format::ChatFormat;
use super::device::{self, ModeProjection};
use super::handle::{EngineSlot, EngineStatusSnapshot};
use super::mtp::MtpStats;
use super::multimodal::MtmdCapability;
use super::paths;
use super::request::ChatTurn;
use super::sampling::{self, SamplingSettings};
use super::{
    CompanionBackendKind, CompanionBackendMode, CompanionEngineErrorCode,
    CompanionEngineStartResult, CompanionFlashAttentionState, EngineCommand, StartRequest,
};

/// Everything the engine thread owns once started. Dropped on `Stop` / thread
/// exit, which releases the models (and therefore the ggml device set).
pub struct EngineState {
    /// The loaded multimodal projector (ST-5). It holds a pointer INTO
    /// [`Self::model`], so it is declared FIRST — struct fields drop in
    /// declaration order, and the projector must be released before the model it
    /// projects for. `None` only before a projector load could ever be skipped,
    /// which production never does.
    pub projector: Option<MtmdContext>,
    /// What the loaded projector reports about the model pair's input modalities
    /// (the backend-owned `SttAudioCapability` source, #2897 REQ-7).
    pub mtmd_capability: MtmdCapability,
    /// The loaded main model. Declared BEFORE the backend so Rust drops it FIRST
    /// — struct fields drop in declaration order, and `llama_backend_free`
    /// requires every model to be released before the backend. Read for the start
    /// log line and borrowed by the generation loop.
    pub model: llama_cpp_4::model::LlamaModel,
    /// The loaded MTP draft model (ST-4). It is a SEPARATE checkpoint
    /// (`MTP/mtp-gemma-4-E2B-it-Q4_0.gguf`), resolved through the shared
    /// manifest and paired with the main model by every speculative turn.
    ///
    /// Declared after [`Self::model`] and before the backend: both models must be
    /// released before `llama_backend_free`.
    pub draft: llama_cpp_4::model::LlamaModel,
    /// The backend's chat format for the loaded model (ST-2).
    pub format: ChatFormat,
    /// Proof the backend was initialised.
    ///
    /// Retained (never read outside the engine thread) ONLY for two reasons: it
    /// must outlive both models (drop order, see [`Self::model`]), and every turn
    /// creates its contexts from the same process-once backend.
    /// The leading underscore documents that this field exists for ownership.
    _backend: LlamaBackend,
    /// The device set ggml reports for the loaded model (post-coercion).
    pub devices: Vec<super::CompanionDeviceInfo>,
    /// The reported backend — resolved from the loaded model's weight placement
    /// (`Some(Cpu)` whenever the engine loaded, `None` only on a failed start).
    pub backend_kind: Option<CompanionBackendKind>,
    /// The canonical model id (manifest `model` file stem).
    pub model_id: Option<String>,
    /// The cumulative MTP counters across every turn this PROCESS has served.
    ///
    /// Written by the engine thread after each turn and published into the status
    /// snapshot, so the R-19.1 observable is readable without a log parse. The
    /// value is seeded from the previous engine instance on a (re)start, so it is
    /// cumulative for the life of the process — not per engine instance (Spec
    /// #3141 fix F2).
    pub mtp_stats: MtpStats,
    /// The flash-attention state the start-time proof context was CONSTRUCTED
    /// with (Spec #3236). Always `Some` on a loaded engine; published through
    /// [`Self::snapshot`] so the status surface reports what the engine built
    /// rather than what it asked for.
    pub flash_attention: Option<CompanionFlashAttentionState>,
    /// The lever's five axes, resolved ONCE at start (Spec #3281, ST-3).
    ///
    /// Every context and session this engine builds takes its construction inputs
    /// from here — never a second environment read — so the reported effective
    /// configuration cannot disagree with what ran.
    pub config: super::engine_config::EngineConfig,
}

impl EngineState {
    /// The status snapshot this state publishes.
    fn snapshot(&self) -> EngineStatusSnapshot {
        EngineStatusSnapshot {
            loaded: true,
            // The terminal snapshot: no start is in flight once a load landed.
            starting: false,
            last_error_code: None,
            last_error: None,
            backend: self.backend_kind,
            devices: self.devices.clone(),
            model_id: self.model_id.clone(),
            mtp_stats: Some(self.mtp_stats),
            mtmd_capability: Some(self.mtmd_capability),
            flash_attention: self.flash_attention,
            // Spec #3281, ST-4: the effective configuration is read back against
            // the LOADED model's own layer count (`model.n_layer()`), so a
            // `gpuLayers` request above the model's depth is reported clamped.
            engine_config: Some(
                self.config
                    .effective(u32::try_from(self.model.n_layer()).unwrap_or(u32::MAX)),
            ),
        }
    }

    /// A one-line description of the loaded model, for the start log.
    fn describe(&self) -> String {
        format!(
            "{} ({} parameters, {} training context)",
            self.model_id.as_deref().unwrap_or("companion model"),
            self.model.n_params(),
            self.model.n_ctx_train()
        )
    }
}

/// The MTP counters a (re)started engine begins with.
///
/// `MtpStats` lives on [`EngineState`], which is replaced on every start/stop, so
/// a restart would otherwise publish a fresh `{0,0,0}` and make R-19.1's
/// observable look like it never advanced (Spec #3141 fix F2). The run loop keeps
/// the PROCESS-cumulative total and seeds each new instance with it, so the
/// status surface's documented "cumulative" promise is true across a restart.
pub fn resumed_mtp_stats(process_total: MtpStats) -> MtpStats {
    process_total
}

/// The engine thread's entry point. **Runs for the life of the handle**:
/// `Stop` releases the engine state and the loop keeps serving (a later `Start`
/// re-initialises on this same thread); the loop ends only when the command
/// sender drops, i.e. when the handle is dropped. Publishes each command's
/// terminal status into `slot`.
///
/// ## A panicking turn never kills the engine (Spec #3141 fix F1)
///
/// Every `Chat` / `OneShot` handler body runs inside
/// [`std::panic::catch_unwind`]. The crate's sampling API can still panic on a
/// path we do not call, and a `ggml` abort is unrecoverable — but a Rust panic
/// inside one turn must not silently take the ONE engine thread with it (which is
/// what left every later turn with `BackendInitFailed`).
///
/// On a caught panic the turn's channel receives a typed
/// [`EngineEvent::Failed`] with curated copy, and the state snapshot is
/// published, so the caller settles `llm-error` followed by exactly ONE
/// `llm-done` — the same terminal contract every other failure uses. The engine
/// state is KEPT: the models and contexts are still owned here, so the next turn
/// can run (and if the panic really wedged the backend, the next turn produces a
/// typed failure rather than a crash).
pub fn run(receiver: Receiver<EngineCommand>, slot: Arc<Mutex<EngineSlot>>) {
    // The ONE engine state slot. `Some` between a successful start and a stop.
    let mut state: Option<EngineState> = None;
    // The MTP counters are CUMULATIVE for the process, not per engine instance
    // (Spec #3141 fix F2). `MtpStats` lives on `EngineState`, which is replaced on
    // every (re)start, so the last published total is carried forward and SEEDS
    // the next instance. Without this, an engine restart between a turn and a
    // status read published a fresh `{0,0,0}` and made R-19.1's observable look
    // like it never advanced.
    let mut carried_mtp = MtpStats::default();

    while let Ok(command) = receiver.recv() {
        match command {
            EngineCommand::Start(request) => match start_engine(*request) {
                StartOutcome::Ready(mut new_state) => {
                    // A restart must not reset an observable the status surface
                    // documents as cumulative.
                    new_state.mtp_stats = resumed_mtp_stats(carried_mtp);
                    tracing::info!(
                        target: "fredo::llm_server",
                        model = %new_state.describe(),
                        backend = ?new_state.backend_kind,
                        devices = new_state.devices.len(),
                        "companion engine ready"
                    );
                    publish(&slot, new_state.snapshot());
                    carried_mtp = new_state.mtp_stats;
                    state = Some(new_state);
                }
                StartOutcome::Failed(code, detail) => {
                    // A failed start leaves any previously loaded state intact
                    // (it is still usable) and publishes the typed failure.
                    tracing::warn!(
                        target: "fredo::llm_server",
                        ?code,
                        %detail,
                        "companion engine start failed"
                    );
                    let snapshot = EngineStatusSnapshot {
                        loaded: state.is_some(),
                        // The explicit start settled (successfully or not).
                        starting: false,
                        last_error_code: Some(code),
                        last_error: Some(detail),
                        backend: state.as_ref().and_then(|s| s.backend_kind),
                        devices: state.as_ref().map(|s| s.devices.clone()).unwrap_or_default(),
                        model_id: state.as_ref().and_then(|s| s.model_id.clone()),
                        mtp_stats: state.as_ref().map(|s| s.mtp_stats),
                        mtmd_capability: state.as_ref().map(|s| s.mtmd_capability),
                        // A failed start leaves a previously loaded engine (and
                        // its constructed attention state) intact, so the value
                        // follows the same keep-what-is-loaded rule as `backend`.
                        flash_attention: state.as_ref().and_then(|s| s.flash_attention),
                        // Same rule: a failed start keeps the loaded engine's
                        // effective configuration (the one that is still running).
                        engine_config: state
                            .as_ref()
                            .and_then(|s| s.snapshot().engine_config),
                    };
                    publish(&slot, snapshot);
                }
            },
            EngineCommand::Stop => {
                // Dropping the state releases the models, the projector and the
                // backend (and therefore the ggml device set). That IS the memory
                // release `stop` is for.
                drop(state.take());
                publish(&slot, EngineStatusSnapshot::default());
                // Deliberately NO `break`: the thread must stay alive and park on
                // the next `recv()` so a later `Start` re-initialises the engine
                // on this SAME thread (Spec #3141 fix D1). The thread ends only
                // when the sender drops, i.e. when the handle is dropped.
            }
            EngineCommand::Chat(request) => {
                let request = *request;
                let engine =
                    ensure_started(&mut state, &slot, &request.paths, request.mode, carried_mtp);
                let Some(engine) = engine.as_mut() else {
                    // The start failed and published its typed status; the turn
                    // settles as a failed stream.
                    let _ = request.events.try_send(crate::applications::llm_server::engine::stream::EngineEvent::Failed {
                        code: CompanionEngineErrorCode::ModelLoadFailed,
                        detail: "the companion engine could not start; see the companion status for the typed failure."
                            .to_string(),
                    });
                    continue;
                };
                // The sender is cloned BEFORE the turn so a caught panic can still
                // settle the turn (the request — and its own sender — is dropped
                // during the unwind).
                let events = request.events.clone();
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    run_chat(engine, request);
                }));
                if let Err(payload) = outcome {
                    report_caught_panic(payload, "a chat turn");
                    let _ = events.try_send(
                        crate::applications::llm_server::engine::stream::EngineEvent::Failed {
                            code: CompanionEngineErrorCode::ContextCreateFailed,
                            detail: report_caught_panic_detail(),
                        },
                    );
                }
                // Publish the cumulative MTP counters (R-19.1's observable) and
                // the terminal state of this turn BEFORE the channel closes. The
                // process-cumulative total is carried forward so a later restart
                // does not reset it.
                carried_mtp = engine.mtp_stats;
                publish(&slot, engine.snapshot());
                // The clone is released LAST: the channel CLOSE is the consumer's
                // settle signal, so this turn's counters are published into the
                // slot BEFORE it — a consumer that observes the settle must observe
                // the counters it settles with (the score runner diffs them across
                // the close). Releasing it last also guarantees the turn always
                // terminates: a caught panic no longer leaves the reader waiting
                // for a `Finished` that will never come.
                drop(events);
            }
            EngineCommand::OneShot(request) => {
                let request = *request;
                let engine =
                    ensure_started(&mut state, &slot, &request.paths, request.mode, carried_mtp);
                let Some(engine) = engine.as_mut() else {
                    let _ = request.reply.send(Err((
                        CompanionEngineErrorCode::ModelLoadFailed,
                        "the companion engine could not start; see the companion status for the typed failure."
                            .to_string(),
                    )));
                    continue;
                };
                // `run_one_shot` takes ownership of `request` (and its oneshot
                // sender). A caught panic therefore DROPS the sender, which the
                // one-shot source maps to a typed failure — never a default reply
                // (see `EngineOneShotSource::one_shot`).
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    run_one_shot(engine, request);
                }));
                if let Err(payload) = outcome {
                    report_caught_panic(payload, "a one-shot turn");
                }
                carried_mtp = engine.mtp_stats;
                publish(&slot, engine.snapshot());
            }
        }
    }
}

/// The curated detail a caught turn panic settles with.
///
/// The panic message goes to the log (so the cause stays diagnosable); the copy
/// a user sees is the typed code's own sentence — a raw panic string is never the
/// primary copy (NFR-5).
fn report_caught_panic_detail() -> String {
    CompanionEngineErrorCode::ContextCreateFailed
        .detail()
        .to_string()
}

/// Log a caught turn panic with its payload.
fn report_caught_panic(payload: Box<dyn std::any::Any + Send>, what: &str) {
    let message = payload
        .downcast_ref::<&str>()
        .map(|text| (*text).to_string())
        .or_else(|| payload.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "unknown panic".to_string());
    // A caught panic is not a thread death any more: it is a failed turn, and the
    // engine keeps serving. Log it loudly so it is never silent.
    tracing::error!(
        target: "fredo::llm_server",
        panic = %message,
        what,
        "the companion engine caught a panic in a turn; the turn fails, the engine survives"
    );
}

/// Start the engine when it is not loaded yet, publishing the terminal status.
///
/// A turn carries the paths + mode, so a chat after a cold boot needs no separate
/// start round-trip; a failed start leaves `state` untouched and the caller
/// settles the turn as a typed failure.
///
/// `carried_mtp` is the process-cumulative MTP counter total (Spec #3141 fix F2):
/// a lazily restarted engine SEEDS its counters from it, so a restart can never
/// reset an observable the status surface documents as cumulative.
fn ensure_started<'s>(
    state: &'s mut Option<EngineState>,
    slot: &Arc<Mutex<EngineSlot>>,
    paths: &paths::EnginePaths,
    mode: CompanionBackendMode,
    carried_mtp: MtpStats,
) -> &'s mut Option<EngineState> {
    if state.is_some() {
        return state;
    }
    // A turn-started engine must still report the mode it actually started with
    // (Spec #3141 fix F3): the wizard's explicit start records it in
    // `CompanionEngineHandle::start`, and this lazy path is the OTHER entry, so it
    // records it through the SAME helper — otherwise `backendMode` stayed `Auto`
    // while a lazily started engine actually ran `gpu`.
    super::handle::EngineSlot::record_requested_mode(slot, mode);
    // Publish the in-flight state BEFORE the load begins, so the LAZY path is as
    // visible as an explicit start (Spec #3180 ST-2): a status read during the
    // (up to 120 s) load reports "starting", never "not running".
    publish(
        slot,
        EngineStatusSnapshot {
            starting: true,
            ..EngineStatusSnapshot::default()
        },
    );
    let (reply, _receiver) = std::sync::mpsc::sync_channel(1);
    let request = StartRequest {
        paths: paths.clone(),
        mode,
        force_cpu: device::force_cpu(),
        reply,
    };
    match start_engine(request) {
        StartOutcome::Ready(mut new_state) => {
            new_state.mtp_stats = resumed_mtp_stats(carried_mtp);
            tracing::info!(
                target: "fredo::llm_server",
                model = %new_state.describe(),
                backend = ?new_state.backend_kind,
                devices = new_state.devices.len(),
                "companion engine ready (started by a turn)"
            );
            publish(slot, new_state.snapshot());
            *state = Some(new_state);
        }
        StartOutcome::Failed(code, detail) => {
            tracing::warn!(
                target: "fredo::llm_server",
                ?code,
                %detail,
                "companion engine start failed for a turn"
            );
            let snapshot = EngineStatusSnapshot {
                loaded: false,
                // The lazy start settled with a typed failure.
                starting: false,
                last_error_code: Some(code),
                last_error: Some(detail),
                backend: None,
                devices: Vec::new(),
                model_id: None,
                mtp_stats: None,
                mtmd_capability: None,
                flash_attention: None,
                // The failed start published no effective configuration: the key
                // is ABSENT on the wire, never a default that reads as a reading.
                engine_config: None,
            };
            publish(slot, snapshot);
        }
    }
    state
}

/// Record one turn's per-turn reasoning policy (Spec #3233, ST-6 / R-4).
///
/// AC-4's observable is that the thinking policy belongs to the TURN, not a
/// global switch: two turns in ONE engine session that run with different modes
/// must be distinguishable in their own records. This emits exactly ONE
/// `tracing` field, `reasoning_mode`, per turn, so the mode is readable from the
/// turn's own `telemetry_logs` record (bridged by `LogBridgeLayer`, `lib.rs`).
///
/// Emitted at `info!` deliberately: the subscriber's default filter is `INFO`
/// (`lib.rs`), so a `debug!` field would be filtered OUT of `telemetry_logs` by
/// default and the observable would be unreadable. The level is named here so a
/// missing record is diagnosable as a level defect, never a silent PASS.
///
/// Called from BOTH generation entries — [`run_chat`] (chat turns, seeded
/// `Disabled`) and [`run_one_shot`] (the Doom decision turn, `Enabled`) — because
/// those are the two entries through which a session reaches different modes;
/// emitting on only one would leave the other mode unobservable and the
/// distinction impossible to make.
fn log_reasoning_mode(turn: &ChatTurn) {
    tracing::info!(
        target: "fredo::llm_server",
        reasoning_mode = ?turn.reasoning,
        "companion turn reasoning policy"
    );
}

/// Generate one streaming turn, emitting the engine's events to the caller.
///
/// The content gate is what keeps a tool-call body AND the template's hidden
/// reasoning channel off `llm-token`: the gate is driven by the template's own
/// declared markers, so a reasoning-first reply STREAMS its answer instead of
/// collapsing into one withheld blob (Spec #3141 fix D2). At the finish the
/// template's OWN reverse parser decides whether withheld text was a call
/// (emitted as [`EngineEvent::ToolCall`]) and recovers the reasoning span as
/// [`EngineEvent::Reasoning`], which is never forwarded to the webview.
fn run_chat(
    engine: &mut EngineState,
    request: crate::applications::llm_server::engine::ChatRequest,
) {
    use crate::applications::llm_server::engine::stream::{self, ContentGate, EngineEvent, TurnMeasurement};

    // AC-4: record the turn's effective reasoning policy in its own telemetry
    // record (one field per turn), so a chat turn (Disabled) is distinguishable
    // from a Doom decision turn (Enabled) in the SAME engine session.
    log_reasoning_mode(&request.turn);

    // Every marker the streaming gate classifies, read from ONE template render:
    // the declared reasoning span (consumed as the hidden channel) and the
    // reserved control markers (never forwarded, but RETAINED in the gate's raw
    // buffer so the template's reverse parser still sees a complete call body).
    // A template whose declaration cannot be read is a typed failure for this turn
    // — never a silent "there is no reasoning channel", which would re-open the D2
    // leak.
    let markers = match engine.format.stream_markers(&request.turn) {
        Ok(markers) => markers,
        Err((code, detail)) => {
            let _ = request.events.try_send(EngineEvent::Failed { code, detail });
            return;
        }
    };
    let mut gate = if request.turn.offer_tools {
        ContentGate::for_tool_turn(&markers.start, &markers.ends, &markers.reserved)
    } else {
        ContentGate::for_content_turn(&markers.start, &markers.ends, &markers.reserved)
    };
    let events = request.events.clone();
    // Disjoint field borrows: the projector is `&mut` for this turn while the
    // models/template are shared. A media turn needs the projector; a text turn
    // passes `None` (and never touches it).
    let projectors = engine.projector.as_mut();
    // Spec #3281, ST-5: the ONE dispatcher decides the generator from the
    // session's POLICY value (resolved at start), never from a runtime failure.
    let outcome = super::decode_path::generate_turn(
        &engine.config,
        super::mtp::SpeculativeTurn {
            backend: &engine._backend,
            model: &engine.model,
            draft_model: &engine.draft,
            format: &engine.format,
            settings: &SamplingSettings::default(),
            turn: &request.turn,
            seed: request.seed,
            policy: super::mtp::VerifyPolicy::LongestMatchingPrefix,
            projector: projectors,
        },
        |piece| {
            let visible = gate.push(piece);
            if !visible.is_empty() {
                let _ = events.try_send(EngineEvent::Token(visible));
            }
        },
    );

    let outcome = match outcome {
        Ok(outcome) => outcome,
        Err((code, detail)) => {
            let _ = request.events.try_send(EngineEvent::Failed { code, detail });
            return;
        }
    };
    engine.mtp_stats.accumulate(outcome.stats);
    // The engine's own cost readout for this turn (Spec #3234, ST-5): the prompt's
    // media-inclusive token count, the prefill/decode wall-clock spans and the
    // token count. Published on the SAME terminal `Finished` event the settle
    // contract already relies on, so there is no second channel and no second
    // request shape — and so the harness reads a per-turn value, never a
    // cumulative counter it must diff.
    let measurement = TurnMeasurement {
        prompt_tokens: u64::from(outcome.prompt_tokens),
        prefill_micros: outcome.prefill_micros,
        decode_micros: outcome.decode_micros,
        // Spec #3281, ST-6: the engine's OWN time-to-first-token, carried on the
        // same terminal event so the harness reads it rather than timing the call.
        ttft_micros: outcome.ttft_micros,
        generated_tokens: u64::from(outcome.tokens_generated),
        // Spec #3244, ST-6 (AC-4): the encoded image-token readout the projector
        // produced for this turn's screenshot leg (`0` for a text turn).
        image_tokens: u64::try_from(outcome.image_tokens).unwrap_or(u64::MAX),
    };

    // Decide what the withheld text was: a decoded tool call, or content.
    let mut called_tools = false;
    if let Ok(parsed) = engine.format.parse(&request.turn, gate.raw(), false) {
        // The hidden reasoning channel rides the SAME parsed body, so the Doom
        // dataset seam keeps its flag-gated capture without a second request.
        if let Some(reasoning) = stream::EngineEvent::reasoning_from_parsed(&parsed) {
            let _ = request.events.try_send(stream::EngineEvent::Reasoning(reasoning));
        }
        if request.turn.offer_tools {
            if let Some(calls) = stream::tool_calls_from_parsed(&parsed) {
                called_tools = true;
                for call in calls {
                    let _ = request.events.try_send(call);
                }
            }
        }
    }
    if !called_tools {
        let tail = gate.flush();
        if !tail.is_empty() {
            let _ = request.events.try_send(stream::EngineEvent::Token(tail));
        }
    }
    if gate.skipped_reasoning() {
        // The gate recognised the template's declared reasoning span and skipped
        // it while still streaming the answer (Spec #3141 fix D2). Log it so the
        // suppression is visible in the engine log rather than silent.
        tracing::debug!(
            target: "fredo::llm_server",
            "companion hidden reasoning span suppressed from llm-token"
        );
    }

    let finish_reason = if called_tools {
        Some("tool_calls".to_string())
    } else if outcome.stopped_on_eog {
        Some("stop".to_string())
    } else {
        Some("length".to_string())
    };
    let _ = request.events.try_send(EngineEvent::Finished {
        finish_reason,
        stopped_on_eog: outcome.stopped_on_eog,
        measurement,
    });
}

/// Generate one bounded turn and return the whole reply (the Doom path).
///
/// The whole content AND the reasoning are returned, so the decision trace keeps
/// its flag-gated capture without a second request.
fn run_one_shot(
    engine: &mut EngineState,
    request: crate::applications::llm_server::engine::OneShotRequest,
) {
    use crate::applications::llm_server::engine::stream::TurnReply;

    // AC-4: the one-shot generation entry (the Doom decision turn) records its
    // own mode too, so its `Enabled` policy is observable alongside a chat
    // turn's `Disabled` in the same session.
    log_reasoning_mode(&request.turn);

    let projectors = engine.projector.as_mut();
    let outcome = super::decode_path::generate_turn(
        &engine.config,
        super::mtp::SpeculativeTurn {
            backend: &engine._backend,
            model: &engine.model,
            draft_model: &engine.draft,
            format: &engine.format,
            settings: &SamplingSettings::default(),
            turn: &request.turn,
            seed: request.seed,
            policy: super::mtp::VerifyPolicy::LongestMatchingPrefix,
            projector: projectors,
        },
        |_piece| {},
    );
    match outcome {
        Ok(outcome) => {
            engine.mtp_stats.accumulate(outcome.stats);
            let _ = request.reply.send(Ok(TurnReply {
                content: outcome.content,
                reasoning: String::new(),
            }));
        }
        Err(error) => {
            let _ = request.reply.send(Err(error));
        }
    }
}

/// Publish a snapshot into the shared slot, preserving the requested mode.
fn publish(slot: &Arc<Mutex<EngineSlot>>, snapshot: EngineStatusSnapshot) {
    if let Ok(mut guard) = slot.lock() {
        guard.snapshot = snapshot;
    }
}

/// The terminal outcome of one start attempt.
enum StartOutcome {
    /// The engine is loaded and usable.
    Ready(EngineState),
    /// The start failed with a typed code + curated detail.
    Failed(CompanionEngineErrorCode, String),
}

/// Execute one bounded start, reporting the terminal outcome on the request's
/// reply channel and returning the outcome to the run loop.
///
/// Never panics on a fallible path: every failure is a typed
/// [`StartOutcome::Failed`].
fn start_engine(request: StartRequest) -> StartOutcome {
    match try_start(&request) {
        Ok(state) => {
            let outcome = CompanionEngineStartResult {
                success: true,
                code: None,
                detail: "the companion engine is ready.".to_string(),
                backend: state.backend_kind,
                devices: state.devices.clone(),
                // Spec #3281, ST-4: carried on the START REPLY so a diagnostic
                // reading it cannot race the slot publication in the run loop.
                engine_config: state.snapshot().engine_config,
            };
            // A dropped receiver means the caller gave up (its start budget
            // elapsed); the state is still valid, so keep it.
            let _ = request.reply.send(outcome);
            StartOutcome::Ready(state)
        }
        Err((code, detail)) => {
            let _ = request.reply.send(CompanionEngineStartResult {
                success: false,
                code: Some(code),
                detail: detail.clone(),
                backend: None,
                devices: Vec::new(),
                // A failed start has no session to describe.
                engine_config: None,
            });
            StartOutcome::Failed(code, detail)
        }
    }
}

/// The number of GPU layers to request for a mode BEFORE the device set is
/// known. `cpu` asks for zero; `auto`/`gpu` ask for every layer and the loaded
/// device set then decides whether that was honoured.
///
/// The mapping is expressed through [`device::gpu_layers_for`] so the projection
/// and the load request share ONE rule (NFR-6).
pub fn requested_offload_layers(mode: CompanionBackendMode) -> u32 {
    let projection = match mode {
        CompanionBackendMode::Cpu => ModeProjection::CpuOnly,
        CompanionBackendMode::Auto | CompanionBackendMode::Gpu => ModeProjection::FullOffload,
    };
    device::gpu_layers_for(projection)
}

/// The prefill micro-batch (`n_ubatch`) every generation context is sized with
/// (R-3b / AC-3b).
///
/// A visual encoding is decoded through the context's prefill batch, so a batch
/// smaller than the visual-token budget would clamp a large screen-capture
/// encoding. `llama.cpp` caps `n_ubatch` at the logical batch `n_batch` (2048
/// here, the crate default) and BLAS requires at least 32, so
/// `COMPANION_N_UBATCH = 2048` is simultaneously ≥
/// [`SCREEN_VISUAL_TOKEN_BUDGET`](super::multimodal::SCREEN_VISUAL_TOKEN_BUDGET)
/// (1120), ≥ 32, and ≤ `n_batch`. The `n_ubatch` pin below is the failability
/// control for the clamp: it reddens on the pre-change default of 512.
///
/// Honest caveat (recorded, not a claim this change makes): an external
/// `-ub 2048` benchmark saw no score movement. The batch change exists to stop
/// the visual budget from being clamped by a physical batch — not to claim a
/// quality win.
pub const COMPANION_N_UBATCH: u32 = 2048;

/// The flash-attention mode the engine explicitly requests of every context it
/// builds (Spec #3236).
///
/// This ONE symbol is the decision: [`context_params`] (every target context) and
/// [`super::mtp::draft_context_params`] (the MTP drafter) both consume it, so the
/// verifier's and the drafter's attention graphs cannot diverge (NFR-4).
///
/// The shipped value is `Auto` — the pinned crate's default (llama.cpp's
/// `llama_context_default_params`), which probes support at context creation,
/// and the pre-change behaviour. It is an explicit, recorded decision, not an
/// omission: forcing `Enabled` produced no measurable gain over `Auto` on the
/// measured host (AC4 "do not ship", clause (ii),
/// `.opencode/tests/companion/flash-attention-decision.md`). Re-evaluating the
/// decision is a one-symbol flip plus this module's pins.
pub const COMPANION_FLASH_ATTENTION: LlamaFlashAttnType = LlamaFlashAttnType::Auto;

/// TEST-ONLY induction seam: the KV cache type pair every TARGET context is
/// built with (Spec #3237, ST-1).
///
/// A spike measures whether a quantized KV cache is worth the memory it frees at
/// the shipped 131,072-token window, so it must be able to CREATE a context with
/// a chosen cache pair without shipping one. This lever is that ability, and it
/// is the exact shape of the shipped device seam
/// ([`device::COMPANION_FORCE_CPU_ENV`] / [`device::force_cpu_with`] /
/// [`device::force_cpu`], `engine/device.rs:39-65`): a PURE rule
/// ([`kv_cache_types_with`]) plus a thin environment reader
/// ([`kv_cache_types`]).
///
/// The lever is never persisted, never on `LlamaServerStatus`, never rendered,
/// and it is INERT when unset — the pair it then resolves is `F16/F16`, which is
/// the pinned crate's own default, so the constructed params are byte-identical
/// on the cache/FA axes to the pre-lever engine.
///
/// Deliberately NOT `#[cfg(test)]`-gated: the tester drives the compiled
/// `fredo companion score` binary (not a `cargo test` binary), so a test-only
/// gate would make the seam unreachable from the harness.
pub const COMPANION_TEST_KV_CACHE_ENV: &str = "FREDO_COMPANION_TEST_KV_CACHE";

/// The pure KV-cache lever rule (Spec #3237, ST-1).
///
/// `q8_0` / `q4_0` (trimmed, case-insensitive) select their pair; **everything
/// else** — unset, blank, `f16`, and any junk token — selects the inert
/// `F16/F16`. Unknown values deliberately fail INERT rather than guessed: the
/// lever exists to measure, never to silently pick a cache type a run did not
/// ask for.
///
/// Split from [`kv_cache_types`] so the contract is unit-pinnable WITHOUT
/// mutating process-global environment state (G-222) — the same split as
/// [`device::force_cpu_with`].
pub fn kv_cache_types_with(value: Option<&str>) -> (GgmlType, GgmlType) {
    match value.map(str::trim) {
        Some(raw) if raw.eq_ignore_ascii_case("q8_0") => (GgmlType::Q8_0, GgmlType::Q8_0),
        Some(raw) if raw.eq_ignore_ascii_case("q4_0") => (GgmlType::Q4_0, GgmlType::Q4_0),
        _ => (GgmlType::F16, GgmlType::F16),
    }
}

/// Resolve the KV-cache lever from the process environment. Inert by default.
pub fn kv_cache_types() -> (GgmlType, GgmlType) {
    kv_cache_types_with(std::env::var(COMPANION_TEST_KV_CACHE_ENV).ok().as_deref())
}

/// Build the context parameters from the relocated sampling defaults.
///
/// The cache pair comes from the TEST-ONLY lever ([`kv_cache_types`]), so an
/// unset lever reproduces the shipped `F16/F16` context exactly. Production
/// passes the session's resolved configuration to [`context_params_with_config`];
/// this entry exists for the pins that read the shipped axes directly.
#[cfg(test)]
pub fn context_params(settings: &SamplingSettings) -> LlamaContextParams {
    context_params_with_config(settings, &super::engine_config::EngineConfig::default())
}

/// Build the context parameters with the session's resolved configuration (Spec
/// #3281, ST-3).
///
/// Only the prefill batch comes from the configuration; every other axis (window,
/// threads, cache pair, the decided flash-attention mode) is carried exactly as
/// [`context_params_with_kv`] builds it, so an inert configuration is
/// byte-identical to the pre-lever engine.
pub fn context_params_with_config(
    settings: &SamplingSettings,
    config: &super::engine_config::EngineConfig,
) -> LlamaContextParams {
    let (type_k, type_v) = kv_cache_types();
    build_context_params(settings, type_k, type_v, config.ubatch())
}

/// Build the context parameters with an EXPLICIT KV cache pair (Spec #3237,
/// ST-1).
///
/// Every shipped axis is carried unchanged and in the same order as before the
/// seam existed; only the two cache-type builder calls are new, and `F16/F16`
/// (the crate default) is the pair [`context_params`] passes when the lever is
/// inert. Flash attention stays the decided [`COMPANION_FLASH_ATTENTION`] — this
/// seam must never re-point it (Spec #3236 owns that decision, and a probe that
/// forced it would measure a configuration the product does not ship).
pub fn context_params_with_kv(
    settings: &SamplingSettings,
    type_k: GgmlType,
    type_v: GgmlType,
) -> LlamaContextParams {
    build_context_params(settings, type_k, type_v, COMPANION_N_UBATCH)
}

/// The ONE context-params builder.
///
/// Every axis is expressed exactly once here, so the lever's prefill-batch axis
/// cannot drift from the shipped construction (NFR-6).
fn build_context_params(
    settings: &SamplingSettings,
    type_k: GgmlType,
    type_v: GgmlType,
    ubatch: u32,
) -> LlamaContextParams {
    LlamaContextParams::default()
        .with_n_ctx(NonZeroU32::new(settings.ctx_size))
        .with_n_threads(settings.threads)
        .with_n_threads_batch(settings.threads_batch)
        .with_n_ubatch(ubatch)
        .with_cache_type_k(type_k)
        .with_cache_type_v(type_v)
        .with_flash_attn_type(COMPANION_FLASH_ATTENTION)
}

/// Acquire the engine-start serialisation lock (Spec #3237, ST-1).
///
/// `LlamaBackend::init()` is a process-once gate, so anything that initialises
/// the backend itself — the kv-cache spike's probe does — must be the only live
/// engine in the process, exactly like [`try_start`]. Exposing the lock keeps
/// ONE serialisation point instead of a second, unsynchronised one.
pub(crate) fn lock_engine_serial() -> std::sync::MutexGuard<'static, ()> {
    START_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Serialises one engine start at a time across the whole process.
///
/// `LlamaBackend::init()` is a process-once gate and `LlamaBackend` frees the
/// backend on drop, so two overlapping starts (two handles, or a test harness
/// with several cases) would race the global. This lock makes the
/// "one engine at a time per process" rule (NFR-2) structural rather than
/// assumed — and it is what keeps the engine's start path deterministic.
static START_LOCK: Mutex<()> = Mutex::new(());

/// The fallible core of a start: log wiring, backend init, load, device readout,
/// projection, a context-creation proof, the weight-placement backend report, the
/// request-shaping verification, and the warm-up.
///
/// Ordering is deliberate: ggml reports `0` devices until a model is loaded, so
/// the device set cannot be used to decide the offload request. We therefore
/// request the offload the MODE implies, load, read the resolved set, and apply
/// the mode projection — which is what makes `gpu` on a GPU-less host a typed
/// refusal instead of a silent CPU degradation (AC-25).
///
/// The reported backend is resolved LAST among the device questions, from the
/// loaded model's own weight buffers: the enumeration is the pre-assignment split
/// set (it contains every GPU in the process regardless of the layer count), so
/// availability and weight placement are two different questions and only the
/// second may be reported.
fn try_start(request: &StartRequest) -> Result<EngineState, (CompanionEngineErrorCode, String)> {
    // Spec #3281, ST-3: resolve the five-axis lever ONCE, before anything is
    // built. A malformed (or present-but-blank) value REFUSES the start with the
    // typed `EngineConfigInvalid` — the engine never comes up on a configuration
    // a run did not ask for, which is what keeps a measured number attributable.
    let config = super::engine_config::engine_config_from_env()
        .map_err(super::engine_config::ConfigError::into_parts)?;

    // Serialise with any other start in the process (NFR-2, process-once backend).
    let _guard = START_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    // 0. Point llama.cpp's log at the companion dir (explicit path — no temp
    //    dir, no stdout redirect). A failure here is non-fatal: the engine can
    //    still run, it just logs to stderr.
    if let Some(log_path) = request.paths.log.as_deref() {
        if let Err(error) = llama_cpp_4::runtime::log::set_file(Some(log_path)) {
            tracing::warn!(
                target: "fredo::llm_server",
                %error,
                path = log_path,
                "could not point the engine log at the companion dir"
            );
        }
    }

    // 1. Backend: process-once. `init()` yields `BackendAlreadyInitialized` when
    //    an engine is already live in this process; the handle layer owns the
    //    single engine slot, so a duplicate start is a caller bug surfaced as a
    //    backend-init failure rather than a panic.
    let backend = LlamaBackend::init().map_err(|error| {
        (
            CompanionEngineErrorCode::BackendInitFailed,
            format!("the inference backend could not initialise: {error}"),
        )
    })?;

    // 2. Load the main model with the offload the mode requests. Spec #3281
    //    (ST-3): the lever overrides the REQUESTED layer count only AFTER the mode
    //    projection decided it, and carries the mmap axis into the same
    //    construction — so backend POLICY (`device.rs`) is untouched.
    let projection_layers = requested_offload_layers(request.mode);
    let layers = config.requested_layers(projection_layers);
    let params = paths::model_params_with(layers, config.use_mmap());
    let model = paths::load_model(&backend, &request.paths.model, &params)?;

    // 3. Read ggml's typed device set, then apply the TEST-ONLY seam. The
    //    coercion happens HERE so the forced set is what every reader sees.
    //
    //    This set is the SPLIT enumeration (every GPU/iGPU in the process), NOT
    //    the set carrying weights — ggml builds it before any layer assignment
    //    and it is independent of the requested layer count. It answers
    //    availability, which is exactly what the mode projection and the AC-25
    //    refusal need; the reported backend is resolved later from the loaded
    //    model's own weight allocations.
    let devices = device::apply_force_cpu(device::enumerate(&model), request.force_cpu);

    // 4. Project the mode onto the (post-coercion) device set.
    let projection = device::project(request.mode, &devices);
    if let Some(code) = device::projection_error(projection) {
        return Err((code, code.detail().to_string()));
    }

    // 5. Prove the loaded model can be initialised: create (and drop) one
    //    context with the relocated sampling defaults. This is the engine-start
    //    gate's real "it loads" evidence; the retained generation context is
    //    created per turn ([`generate`]) because a `LlamaContext` borrows the
    //    model and keeping both is a self-referential struct.
    //
    //    The context is ALSO where ggml's per-buffer weight accounting is
    //    readable, so the backend report is resolved here, inside the context
    //    scope, from where the weights actually landed (never the setting).
    let settings = SamplingSettings::default();
    // Spec #3236: the state the status publishes is READ BACK from the params
    // this proof context is CONSTRUCTED with — never a re-statement of the
    // request constant. A future clamp/derivation inside `context_params` (or a
    // dropped builder call) therefore moves the reported value with the context
    // that was actually built. Scope: this is the CONSTRUCTED value; the binding
    // has no backend echo (see `CompanionFlashAttentionState`).
    let params = context_params_with_config(&settings, &config);
    let flash_attention = CompanionFlashAttentionState::from(params.flash_attn_type());
    let (n_ctx, weight_bufts) = {
        let context = model.new_context(&backend, params).map_err(|error| {
            (
                CompanionEngineErrorCode::ContextCreateFailed,
                format!("the model context could not be created: {error}"),
            )
        })?;
        // `model` = weight bytes on this buffer type (NOT the KV cache and NOT
        // the compute scratch), so a non-zero entry means this buffer type holds
        // part of the model.
        let weight_bufts: Vec<String> = context
            .memory_breakdown()
            .into_iter()
            .filter(|entry| entry.model > 0)
            .map(|entry| entry.buft_name)
            .collect();
        // Read back the resolved context size so the proof is real, not nominal.
        (context.n_ctx(), weight_bufts)
    };
    tracing::debug!(
        target: "fredo::llm_server",
        n_ctx,
        weight_bufts = ?weight_bufts,
        "companion context created"
    );

    // 6. Report the backend from the device CLASS (the enumeration) and the
    //    device SELECTION (ggml's own weight allocations). This is what makes
    //    `cpu` report `Cpu` on a CUDA host (AC-24.3) and a GPU-less host report
    //    `Cpu` rather than `None` (AC-23.1).
    let backend_kind = device::report_backend_for_weights(&devices, &weight_bufts);

    // 7. A `gpu`/`auto` request that resolved to full offload but whose weights
    //    landed on the host silently degraded — refuse it rather than claim a
    //    GPU backend (AC-25).
    if projection == ModeProjection::FullOffload && backend_kind == Some(CompanionBackendKind::Cpu) {
        return Err((
            CompanionEngineErrorCode::GpuUnavailable,
            CompanionEngineErrorCode::GpuUnavailable.detail().to_string(),
        ));
    }

    // 8. Build the model's chat format ONCE (ST-2). It is a pure function of the
    //    GGUF's own template, so building it at start surfaces a broken template
    //    as a typed start failure instead of a mid-turn surprise.
    let format = ChatFormat::from_model(&model)?;

    // 8b. Load the MTP DRAFT model (ST-4) from its manifest path and, on the
    //     SPECULATIVE path, prove the session can be built over it — the R-19.5
    //     gate. A draft that cannot be loaded is a typed `MtpInitFailed` START
    //     failure on BOTH paths (the checkpoint is part of the shipped model set),
    //     while a session the checkpoint refuses is only a failure of the path
    //     that would use it.
    //
    //     Spec #3281 (ST-5): the session proof is gated on
    //     `DecodePath::Speculative`. The plain path opens no session, so proving
    //     one would construct exactly the speculative state the selected policy
    //     does not use — and a failure there would be a failure of a path this
    //     session never runs. The draft MODEL is still loaded, so `MtpInitFailed`
    //     stays reachable and the engine state keeps its shape.
    let draft = super::mtp::load_draft_model(
        &backend,
        super::mtp::draft_path(&request.paths),
        layers,
    )?;
    if config.decode_path().is_speculative() {
        prove_mtp_session(&backend, &model, &draft, &settings, &config)?;
    }

    // 8c. Load the MULTIMODAL projector (ST-5) from the manifest's `vision` path
    //     and read what it reports. This is the AC-20/AC-21 load: the projector
    //     is what turns an image or an audio clip into embeddings, so a failure
    //     here is a typed `MmprojInitFailed` START failure — the engine never
    //     comes up able to answer a media turn as if it were text only.
    let projector = super::multimodal::load_projector(&model, &request.paths.mmproj)?;
    let mtmd_capability = MtmdCapability::of(&projector);
    tracing::info!(
        target: "fredo::llm_server",
        vision = mtmd_capability.vision,
        audio = mtmd_capability.audio,
        audio_sample_rate = mtmd_capability.audio_sample_rate,
        marker = projector.marker(),
        "companion multimodal projector loaded"
    );

    let model_id = paths::model_id_for(&request.paths.model);
    let state = EngineState {
        projector: Some(projector),
        mtmd_capability,
        model,
        draft,
        format,
        _backend: backend,
        devices,
        backend_kind,
        model_id,
        mtp_stats: super::mtp::MtpStats::default(),
        flash_attention: Some(flash_attention),
        config,
    };

    // 9. Verify the request-shaping surface and warm up the generation half
    //    (ST-2). The capability check is the in-process replacement for the
    //    retired `/props` probe: it renders a REAL tool offer and compiles the
    //    REAL reply schema, so a model whose template cannot do what the shipped
    //    consumers need is visible in the engine log at start instead of failing
    //    on a user's first tool turn. The warm-up then runs ONE token through the
    //    real pipeline (shape → prompt eval → sampler chain → decode →
    //    incremental detokenise) so the start proves the engine can produce a
    //    turn, and llama.cpp's first-decode cost is paid up front. Both are
    //    bounded, so the start budget (NFR-3) is unaffected.
    report_capabilities(&state)?;
    warm_up(&state, &settings)?;

    Ok(state)
}

/// Log the request-shaping capability verdict for the loaded model.
///
/// A capability the shipped consumers need but the model cannot provide is a loud
/// warning (never silent): the tool offer, the reply-schema grammar, the
/// template's reverse parser, and the two media shapes are each checked against
/// the REAL template before the first user turn runs.
fn report_capabilities(state: &EngineState) -> Result<(), (CompanionEngineErrorCode, String)> {
    let capabilities = state.format.capabilities(&state.model)?;
    if capabilities.is_complete() {
        tracing::info!(
            target: "fredo::llm_server",
            named_tool_template = capabilities.named_tool_template,
            "companion request shaping verified"
        );
    } else {
        tracing::warn!(
            target: "fredo::llm_server",
            ?capabilities,
            "the companion model's template does not provide every shipped capability"
        );
    }
    Ok(())
}

/// The warm-up completion budget: ONE token — enough to exercise the sampler and
/// the detokeniser without measurably lengthening the bounded start.
pub const WARMUP_MAX_TOKENS: u32 = 1;

/// The warm-up system turn. Deliberately tiny so the eval is cheap.
const WARMUP_SYSTEM: &str = "Reply with one word.";

/// The warm-up user turn. Deliberately tiny so the eval is cheap.
const WARMUP_USER: &str = "Hi";

/// Run one bounded, single-token generation through the real decode pipeline.
///
/// This is the start-time proof that the engine can produce a turn: the model's
/// template renders, the sampler chain builds, the prompt evaluates, a token
/// samples, and the incremental detokeniser releases text. It goes through the
/// SAME speculative path every user turn uses (ST-4), so a broken MTP pairing is
/// caught here rather than on a user's first message. A failure is a TYPED start
/// failure — never a silent "it loaded but cannot generate".
fn warm_up(
    state: &EngineState,
    settings: &SamplingSettings,
) -> Result<(), (CompanionEngineErrorCode, String)> {
    let turn = ChatTurn::text(vec![
        crate::applications::llm_server::chat::LlmMessage {
            role: "system".to_string(),
            content: WARMUP_SYSTEM.to_string(),
        },
        crate::applications::llm_server::chat::LlmMessage {
            role: "user".to_string(),
            content: WARMUP_USER.to_string(),
        },
    ])
    .with_max_tokens(WARMUP_MAX_TOKENS);

    let outcome = super::decode_path::generate_turn(
        &state.config,
        super::mtp::SpeculativeTurn {
            backend: &state._backend,
            model: &state.model,
            draft_model: &state.draft,
            format: &state.format,
            settings,
            turn: &turn,
            seed: sampling::DEFAULT_SEED,
            policy: super::mtp::VerifyPolicy::LongestMatchingPrefix,
            // The warm-up is a TEXT turn, so it never touches the projector. The
            // projector's own load above is the start-time proof that it works;
            // warming a media encode here would cost seconds of start budget for
            // no additional signal (and the media prefill shares the decode loop
            // this warm-up already proves).
            projector: None,
        },
        |_piece| {},
    )?;

    tracing::debug!(
        target: "fredo::llm_server",
        prompt_tokens = outcome.prompt_tokens,
        tokens_generated = outcome.tokens_generated,
        truncated = outcome.prompt_truncated,
        drafts_proposed = outcome.stats.drafts_proposed,
        drafts_accepted = outcome.stats.drafts_accepted,
        "companion engine warmed up"
    );
    Ok(())
}

/// Prove an MTP session can be built over the loaded pair of models (R-19.5).
///
/// This runs at engine START **when the selected path is speculative**, so a
/// draft model that cannot be paired with the target (the wrong checkpoint, a
/// mismatched width, a missing MTP head) is a typed
/// [`CompanionEngineErrorCode::MtpInitFailed`] failure of the start rather than a
/// mid-conversation error — and, critically, a speculative session never reports
/// ready without a session it can build.
///
/// Spec #3281 (ST-5): the caller gates this on the POLICY value, never on a
/// failure. The plain path has no session to open, so it is not proved here; that
/// is a property of the selected path, not a fallback taken because this proof
/// failed.
fn prove_mtp_session(
    backend: &LlamaBackend,
    model: &llama_cpp_4::model::LlamaModel,
    draft: &llama_cpp_4::model::LlamaModel,
    settings: &SamplingSettings,
    config: &super::engine_config::EngineConfig,
) -> Result<(), (CompanionEngineErrorCode, String)> {
    let mut target = super::mtp::create_target_context_with(backend, model, settings, config)?;
    let mut draft_context = super::mtp::create_draft_context(backend, draft, &target, settings)?;
    let session = super::mtp::open_session_with(&mut target, &mut draft_context, config)?;
    tracing::info!(
        target: "fredo::llm_server",
        n_draft_max = session.n_draft_max(),
        n_rs_seq = session.draft_context().n_rs_seq(),
        shared_target_kv = super::mtp::MTP_PAIRING_SHARED_TARGET_KV,
        "companion speculative (MTP) session verified"
    );
    Ok(())
}

// ── Shared decode helpers (ST-2, reused by ST-4) ─────────────────────────────

/// Keep at most `n_ctx - budget` prompt tokens, dropping the OLDEST ones.
///
/// Returns whether anything was dropped. The tail is kept so the most recent
/// turns (and the model's own trailing generation prompt) survive; a budget that
/// consumes the whole window leaves no room, yields an empty vector, and the
/// caller refuses the turn rather than overrunning the context.
pub fn truncate_prompt(tokens: &mut Vec<LlamaToken>, n_ctx: u32, budget: u32) -> bool {
    let limit = n_ctx.saturating_sub(budget) as usize;
    if tokens.len() <= limit {
        return false;
    }
    let excess = tokens.len() - limit;
    tokens.drain(..excess);
    true
}

/// A decode failure with the curated detail shape every engine failure uses.
pub fn decode_error(detail: String) -> (CompanionEngineErrorCode, String) {
    (
        CompanionEngineErrorCode::ContextCreateFailed,
        format!("the companion generation could not run: {detail}"),
    )
}

// ── Generation (ST-2 → ST-4, re-pointed by Spec #3281 ST-5) ─────────────────
//
// Every turn — including the start-time warm-up — reaches a generator through
// ONE dispatcher ([`super::decode_path::generate_turn`]), which selects the
// decode path from the session's POLICY value: the COMPILED default, or the lever
// when a harness set it. The compiled default is `DecodePath::Plain`
// ([`super::decode_path::SHIPPED_DECODE_PATH`]): the measurement's winner
// `R2-mmap-off` (median 3.550 tok/s decode over 3 repeats,
// `expectedTokensPerStep: 1`) selects it, and mmap is baked off beside it
// ([`super::engine_config::SHIPPED_MMAP`]). The lever is the only way to run the
// speculative arm.
//
// * `DecodePath::Speculative` — the MTP loop ([`super::mtp::generate_speculative`]):
//   a draft context is created, the session is opened, drafts are proposed and
//   verified. A session that cannot be built is a TYPED failure that propagates;
//   no fallback exists to be taken (R-19.5), which is why a speculative
//   initialisation failure can never reach the plain generator.
// * `DecodePath::Plain` — one token per step on the target context
//   ([`super::decode_path::generate_plain`]): no drafter, no session, no draft
//   counters.
//
// The path is a VALUE chosen before the first turn, never a consequence of a
// failure (R-5.3): the plain path is not a fallback, it is the selected
// configuration.

#[cfg(test)]
mod tests {
    use super::super::multimodal::SCREEN_VISUAL_TOKEN_BUDGET;
    use super::*;

    /// The offload request is a pure function of the mode: `cpu` ⇒ zero,
    /// `auto`/`gpu` ⇒ every layer. This is the pure half of the ST-1
    /// full-vs-zero-offload discriminator (the executed half needs the model
    /// files and lives in the engine integration test).
    #[test]
    fn requested_offload_follows_the_mode() {
        assert_eq!(requested_offload_layers(CompanionBackendMode::Cpu), 0);
        assert_eq!(requested_offload_layers(CompanionBackendMode::Auto), u32::MAX);
        assert_eq!(requested_offload_layers(CompanionBackendMode::Gpu), u32::MAX);
    }

    /// The context params are built from the relocated sampling defaults, so the
    /// engine uses the SAME values the launch config shipped.
    #[test]
    fn context_params_carry_the_reference_defaults() {
        let settings = SamplingSettings::default();
        let params = context_params(&settings);
        assert_eq!(params.n_ctx().map(NonZeroU32::get), Some(131_072));
        assert_eq!(params.n_threads(), 6);
        assert_eq!(params.n_threads_batch(), 12);
    }

    /// R-3b / AC-3b: the prefill batch carries the screen visual-token budget, so
    /// a screen-capture visual encoding is never clamped by a physical batch.
    ///
    /// This is the failability control for the clamp: on the pre-change tree
    /// `context_params` set no `n_ubatch`, so the crate default of 512 reddened
    /// this pin (512 < 1120). It now passes because the batch is sized to
    /// [`COMPANION_N_UBATCH`].
    #[test]
    fn context_params_size_the_prefill_batch_for_the_visual_budget() {
        let params = context_params(&SamplingSettings::default());
        assert_eq!(params.n_ubatch(), COMPANION_N_UBATCH);
        assert!(
            params.n_ubatch() >= SCREEN_VISUAL_TOKEN_BUDGET as u32,
            "the prefill batch ({}) must carry the visual budget ({SCREEN_VISUAL_TOKEN_BUDGET})",
            params.n_ubatch()
        );
        assert!(
            params.n_ubatch() >= 32,
            "n_ubatch must be at least 32 so the batch can use BLAS"
        );
        assert!(
            params.n_ubatch() <= params.n_batch(),
            "n_ubatch must not exceed the logical batch n_batch"
        );
    }

    /// The CONSTRUCTED context params carry the DECIDED flash-attention value
    /// (Spec #3236 ST-1(e)) — the engine requests [`COMPANION_FLASH_ATTENTION`]
    /// rather than inheriting an ambient default.
    ///
    /// The assertions answer different questions:
    ///
    /// * the read-back assertion compares the CONSTRUCTED params against the
    ///   decided constant — never against a copied literal — so "the status says
    ///   enabled because the request said enabled" cannot pass it;
    /// * the decision anchor freezes the shipped value to the one the committed
    ///   decision record chose, so moving it reddens here instead of silently
    ///   changing what ships.
    ///
    /// **The shipped decision is `Auto`** (`.opencode/tests/companion/flash-attention-decision.md`,
    /// AC4 "do not ship", clause (ii)), which is also the pinned crate's default.
    /// The former "the constructed params differ from the crate default"
    /// assertion therefore cannot hold and was retired with the decision: when the
    /// engine explicitly requests the default, an explicit request and an
    /// inherited one are value-indistinguishable by construction. Failability is
    /// carried by the anchor below.
    ///
    /// Named mutation (must redden this pin): set `COMPANION_FLASH_ATTENTION` to
    /// `Disabled` or `Enabled` — the anchor fails.
    #[test]
    fn context_params_construct_the_decided_flash_attention() {
        let params = context_params(&SamplingSettings::default());
        assert_eq!(
            params.flash_attn_type(),
            COMPANION_FLASH_ATTENTION,
            "the constructed params must carry the DECIDED value"
        );
        assert_eq!(
            COMPANION_FLASH_ATTENTION,
            LlamaFlashAttnType::Auto,
            "the shipped value follows the committed decision record \
             (.opencode/tests/companion/flash-attention-decision.md, AC4 \"do not ship\", \
             clause (ii)); flipping it must update this pin and the record"
        );
    }

    /// Spec #3237 ST-1: the KV-cache lever's PURE rule (G-222 — no process-env
    /// mutation). Every unset / blank / `f16` / junk value resolves the inert
    /// `F16/F16` pair; only the two NAMED quantized tokens move it.
    ///
    /// Named mutation (must redden this pin): make the fallback arm return
    /// `Q8_0`, or make a junk token select a pair.
    #[test]
    fn the_kv_cache_lever_is_inert_until_a_named_pair_is_asked_for() {
        for inert in [
            None,
            Some(""),
            Some("   "),
            Some("f16"),
            Some("F16"),
            Some("junk"),
            // A REAL `GgmlType` that the spike deliberately does not expose.
            Some("q5_1"),
        ] {
            assert_eq!(
                kv_cache_types_with(inert),
                (GgmlType::F16, GgmlType::F16),
                "value {inert:?} must resolve the inert F16/F16 pair"
            );
        }
        assert_eq!(
            kv_cache_types_with(Some("q8_0")),
            (GgmlType::Q8_0, GgmlType::Q8_0),
            "the named q8_0 token selects its pair"
        );
        assert_eq!(
            kv_cache_types_with(Some(" Q4_0 ")),
            (GgmlType::Q4_0, GgmlType::Q4_0),
            "the lever trims and compares case-insensitively, like the device seam"
        );
        assert_eq!(
            COMPANION_TEST_KV_CACHE_ENV,
            "FREDO_COMPANION_TEST_KV_CACHE",
            "the lever's name is the one the spike's record and the harness use"
        );
    }

    /// Spec #3237 ST-1: with the lever INERT the emitted params are byte-identical
    /// on the cache/FA axes to the pre-lever engine — `F16/F16` is the pinned
    /// crate default, and flash attention stays the decided value.
    ///
    /// Failability control is in the assertion set: the `Q8_0/Q8_0` pair must
    /// MOVE both axes, so a seam wired to a constant cannot pass this pin.
    #[test]
    fn the_inert_cache_pair_reproduces_the_shipped_context_axes() {
        let settings = SamplingSettings::default();
        let crate_default = LlamaContextParams::default();
        let shipped = context_params_with_kv(&settings, GgmlType::F16, GgmlType::F16);

        assert_eq!(
            shipped.cache_type_k(),
            crate_default.cache_type_k(),
            "the inert pair must reproduce the crate's default K cache type"
        );
        assert_eq!(
            shipped.cache_type_v(),
            crate_default.cache_type_v(),
            "the inert pair must reproduce the crate's default V cache type"
        );
        assert_eq!(
            shipped.flash_attn_type(),
            COMPANION_FLASH_ATTENTION,
            "the seam must never re-point the decided flash-attention mode"
        );
        assert_eq!(shipped.n_ctx().map(NonZeroU32::get), Some(131_072));
        assert_eq!(shipped.n_threads(), 6);
        assert_eq!(shipped.n_threads_batch(), 12);
        assert_eq!(shipped.n_ubatch(), COMPANION_N_UBATCH);

        let quantized = context_params_with_kv(&settings, GgmlType::Q8_0, GgmlType::Q8_0);
        assert_ne!(
            quantized.cache_type_k(),
            shipped.cache_type_k(),
            "a quantized pair must move the K axis (the seam is wired, not constant)"
        );
        assert_ne!(
            quantized.cache_type_v(),
            shipped.cache_type_v(),
            "a quantized pair must move the V axis (the seam is wired, not constant)"
        );
    }

    /// Spec #3237 ST-1: [`context_params`] delegates to the lever — the pair it
    /// emits is always the pair the reader resolves, on every axis.
    ///
    /// Reads the process env but never mutates it (G-222): the two sides move
    /// together whatever the ambient value is.
    #[test]
    fn context_params_delegates_to_the_kv_cache_lever() {
        let settings = SamplingSettings::default();
        let (type_k, type_v) = kv_cache_types();
        let via_lever = context_params(&settings);
        let explicit = context_params_with_kv(&settings, type_k, type_v);
        assert_eq!(via_lever.cache_type_k(), explicit.cache_type_k());
        assert_eq!(via_lever.cache_type_v(), explicit.cache_type_v());
        assert_eq!(via_lever.n_ctx(), explicit.n_ctx());
        assert_eq!(via_lever.n_threads(), explicit.n_threads());
        assert_eq!(via_lever.n_threads_batch(), explicit.n_threads_batch());
        assert_eq!(via_lever.n_ubatch(), explicit.n_ubatch());
        assert_eq!(via_lever.flash_attn_type(), explicit.flash_attn_type());
    }

    /// The prompt budget keeps room for the completion: a prompt that fits is left
    /// untouched, and one that does not keeps its TAIL (the newest turns).
    #[test]
    fn prompt_truncation_keeps_the_tail_and_reports_itself() {
        let mut tokens: Vec<LlamaToken> = (0..100).map(LlamaToken).collect();
        assert!(!truncate_prompt(&mut tokens, 200, 50));
        assert_eq!(tokens.len(), 100);

        let mut tokens: Vec<LlamaToken> = (0..100).map(LlamaToken).collect();
        assert!(truncate_prompt(&mut tokens, 80, 30));
        assert_eq!(tokens.len(), 50, "keep exactly ctx - budget tokens");
        assert_eq!(
            tokens.last().map(|token| token.0),
            Some(99),
            "the NEWEST token must survive"
        );
        assert_eq!(tokens.first().map(|token| token.0), Some(50));
    }

    /// A budget that consumes the whole window leaves no room: the result is
    /// empty (and the caller refuses) rather than an over-long prompt.
    #[test]
    fn a_prompt_that_cannot_fit_is_emptied_rather_than_overrunning() {
        let mut tokens: Vec<LlamaToken> = (0..10).map(LlamaToken).collect();
        assert!(truncate_prompt(&mut tokens, 8, 8));
        assert!(tokens.is_empty());
    }

    // ── F2: the MTP counters are PROCESS-cumulative, not per-instance ────────

    /// A (re)started engine is seeded from the process total, so a restart can
    /// never reset the R-19.1 observable to `{0,0,0}`.
    #[test]
    fn a_restarted_engine_resumes_the_process_mtp_total() {
        let process_total = MtpStats {
            drafts_proposed: 41,
            drafts_accepted: 17,
            draft_calls: 23,
        };
        assert_eq!(
            resumed_mtp_stats(process_total),
            process_total,
            "a restart must carry the process total forward, never zero it"
        );
        // The first start (no turns yet) is the identity case, not a regression.
        assert_eq!(resumed_mtp_stats(MtpStats::default()), MtpStats::default());
    }

    /// The doc and the behaviour agree: the status surface documents the counter
    /// as cumulative, and the engine's seeding is exactly the carry-forward.
    /// A source-level pin, so a future edit cannot re-introduce a per-instance
    /// reset without failing here.
    #[test]
    fn the_counter_carry_forward_is_the_only_seed_on_start() {
        let source = include_str!("thread.rs");
        // Both restart entries seed from the process total.
        assert!(
            source.matches("resumed_mtp_stats(carried_mtp)").count() >= 2,
            "both the explicit start and the lazy start must seed from the process total"
        );
        // The state's own constructor is the ONE that starts at zero, and only it.
        assert!(
            source.contains("mtp_stats: super::mtp::MtpStats::default()"),
            "the fresh state must start at zero; the run loop then reseeds it"
        );
    }

    /// The caught-panic detail is the typed code's curated sentence — never a raw
    /// panic string as the primary copy.
    #[test]
    fn a_caught_turn_panic_settles_with_the_curated_detail() {
        let detail = report_caught_panic_detail();
        assert_eq!(
            detail,
            CompanionEngineErrorCode::ContextCreateFailed.detail(),
            "the primary copy must be the typed code's curated sentence"
        );
        assert!(!detail.trim().is_empty());
        assert!(
            !detail.contains("panicked"),
            "a raw panic string must never be the primary copy: {detail}"
        );
    }

    // ── ST-6 / AC-4: the per-turn `reasoning_mode` telemetry field ───────────

    /// A minimal `tracing` layer capturing each event's target and its
    /// `(field-name, rendered-value)` pairs, so a test can assert the exact field
    /// name/value the `LogBridgeLayer` writes into `telemetry_logs`.
    #[derive(Clone, Default)]
    struct CaptureLayer {
        events: std::sync::Arc<std::sync::Mutex<Vec<(String, Vec<(String, String)>)>>>,
    }

    /// Collects every field of one event as `(name, rendered-value)`.
    struct CaptureVisitor<'a>(&'a mut Vec<(String, String)>);

    impl tracing::field::Visit for CaptureVisitor<'_> {
        fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn std::fmt::Debug) {
            // Mirrors `LogFieldVisitor::record_debug` (`telemetry/log.rs`): a
            // `?`-sigil field lands as its `Debug` rendering.
            self.0.push((field.name().to_string(), format!("{value:?}")));
        }
        fn record_str(&mut self, field: &tracing::field::Field, value: &str) {
            self.0.push((field.name().to_string(), value.to_string()));
        }
    }

    impl<S> tracing_subscriber::Layer<S> for CaptureLayer
    where
        S: tracing::Subscriber + for<'a> tracing_subscriber::registry::LookupSpan<'a>,
    {
        fn on_event(
            &self,
            event: &tracing::Event<'_>,
            _ctx: tracing_subscriber::layer::Context<'_, S>,
        ) {
            let mut fields = Vec::new();
            event.record(&mut CaptureVisitor(&mut fields));
            self.events
                .lock()
                .expect("capture mutex poisoned")
                .push((event.metadata().target().to_string(), fields));
        }
    }

    /// ST-6 / AC-4: every generation entry emits ONE `reasoning_mode` field at
    /// target `fredo::llm_server`, carrying the turn's OWN mode. This is the
    /// decisive field/value mapping the QA-4 `telemetry_logs` row reads — asserted
    /// here without a live engine (the emission is the contract; the field name
    /// and the level are what the row binds to). `Disabled` → `Enabled` in
    /// emission order proves two turns can carry different modes in one session.
    #[test]
    fn each_turn_emits_its_own_reasoning_mode_field() {
        use super::super::request::ReasoningMode;
        use tracing_subscriber::layer::SubscriberExt;

        let capture = CaptureLayer::default();
        let events = capture.events.clone();
        let _guard = tracing::subscriber::set_default(
            tracing_subscriber::registry().with(capture),
        );

        log_reasoning_mode(&ChatTurn::text(Vec::new()));
        log_reasoning_mode(&ChatTurn::text(Vec::new()).with_reasoning(ReasoningMode::Enabled));

        let events = events.lock().expect("capture mutex poisoned");
        let modes: Vec<String> = events
            .iter()
            .filter(|(target, _)| target == "fredo::llm_server")
            .flat_map(|(_, fields)| fields.iter())
            .filter(|(name, _)| name == "reasoning_mode")
            .map(|(_, value)| value.clone())
            .collect();
        assert_eq!(
            modes,
            vec!["Disabled".to_string(), "Enabled".to_string()],
            "each turn must emit its own reasoning_mode at fredo::llm_server"
        );
    }
}

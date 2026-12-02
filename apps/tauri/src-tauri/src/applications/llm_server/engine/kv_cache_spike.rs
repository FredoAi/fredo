//! The quantized-KV-cache prerequisite probe (Spec #3237, ST-1).
//!
//! ## Why this exists
//!
//! Spec #3237 asks whether a quantized KV cache is worth the memory it frees at
//! the shipped 131,072-token window. Answering it needs two things the product
//! deliberately does not ship: a way to BUILD a context with a chosen cache pair
//! (the TEST-ONLY lever, [`super::thread::COMPANION_TEST_KV_CACHE_ENV`]) and a
//! measurement of the cache those contexts actually allocate.
//!
//! This module is the second half — an EXECUTED probe, not a source read. For
//! each candidate pair in [`CANDIDATE_PAIRS`] it creates one context at the
//! SHIPPED window with the SHIPPED sampling defaults, and records:
//!
//! * the TYPED outcome — `created` (`Ok`) or `null-return`
//!   ([`llama_cpp_4::LlamaContextLoadError::NullReturn`], whose only carrier is
//!   the reason text llama.cpp wrote to stderr), and
//! * `memory_breakdown()` summed **per buffer type** (`buft_name`, `model`,
//!   `context`, `compute`) plus the totals.
//!
//! `context` is the KV/recurrent cache half of ggml's own accounting — the ONE
//! instrument this spec's AC1 names. It is **not** process working set and it is
//! **not** driver VRAM reservation; the cache is sized at CREATION, so the read
//! is taken immediately after `new_context` returns.
//!
//! ## The probe-first gate
//!
//! The `f16` control is the largest allocation at this window. If it cannot be
//! created on the measured host, the spike records **BLOCKED** with the exact
//! numbers rather than re-cutting the candidate set. The probe therefore attempts
//! EVERY candidate (in the plan's order `f16 → q8_0 → q4_0`) and reports which —
//! if any — did create; the blocked/eligible verdict is the record's, not this
//! code's.
//!
//! ## Reachability (no `#[allow(dead_code)]`)
//!
//! Everything here is `pub` in a `pub mod`: the `#[test]` at the bottom drives a
//! real run and the record's writer (ST-3) can call [`probe`] directly. The
//! cache LEVER itself is exercised from the shipped path the tester drives:
//! `fredo companion score` under `FREDO_COMPANION_TEST_KV_CACHE=<pair>` creates
//! its start-proof context at 131,072 through
//! [`super::thread::context_params`], so a refused pair surfaces as a typed
//! `ContextCreateFailed` start failure naming llama.cpp's own reason.
//!
//! ## What this probe does NOT do
//!
//! * It never touches flash attention: the shipped [`super::thread::COMPANION_FLASH_ATTENTION`]
//!   (`Auto`) is carried unchanged, because forcing it would skip llama.cpp's own
//!   support probe and measure a configuration the product does not ship.
//! * It never warms, samples or generates: creating a context is the whole
//!   prerequisite, and the memory numbers are read at that point.
//! * It never persists or renders anything: the report is data the caller writes.

use std::path::{Path, PathBuf};

use llama_cpp_4::llama_backend::LlamaBackend;
use llama_cpp_4::quantize::GgmlType;
use llama_cpp_4::{LlamaContextLoadError, MemoryBreakdownEntry};
use serde::Serialize;

use super::device;
use super::paths::{self, EnginePaths};
use super::sampling::SamplingSettings;
use super::{thread, CompanionBackendMode, CompanionDeviceInfo, CompanionEngineErrorCode,
            CompanionFlashAttentionState};

/// The candidate cache pairs, in the ORDER the plan fixes: the `f16` CONTROL
/// first, then the two quantized candidates (`ST-1` Work item 5).
pub const CANDIDATE_PAIRS: [(&str, GgmlType, GgmlType); 3] = [
    ("f16", GgmlType::F16, GgmlType::F16),
    ("q8_0", GgmlType::Q8_0, GgmlType::Q8_0),
    ("q4_0", GgmlType::Q4_0, GgmlType::Q4_0),
];

/// The window every candidate is created at, in tokens.
///
/// This is the SHIPPED window (`SamplingSettings::default().ctx_size`) — the
/// probe asserts they agree rather than restating the engine's value as its own.
pub const SPIKE_N_CTX: u32 = 131_072;

/// Bytes attributed to one ggml buffer type, with the summed total (the crate's
/// own [`MemoryBreakdownEntry::total`]).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BufferMemory {
    /// ggml's buffer-type name (e.g. `Vulkan0`, `Host`).
    pub buft_name: String,
    /// Model-weight bytes on this buffer type.
    pub model: usize,
    /// KV / recurrent cache bytes on this buffer type — the AC1 instrument.
    pub context: usize,
    /// Temporary compute-buffer bytes on this buffer type.
    pub compute: usize,
    /// `model + context + compute` for this buffer type.
    pub total: usize,
}

/// The report's per-candidate byte totals, summed over every buffer type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BufferTotals {
    /// Model-weight bytes summed over buffer types.
    pub model: usize,
    /// KV / recurrent cache bytes summed over buffer types.
    pub context: usize,
    /// Compute-buffer bytes summed over buffer types.
    pub compute: usize,
    /// `model + context + compute` summed over buffer types.
    pub total: usize,
}

/// The model geometry the record needs to read the cache numbers against.
///
/// `n_embd_head_k` / `n_embd_head_v` have NO getter in the pinned crate
/// (`llama-cpp-4` 0.11.0 exposes `n_embd`, `n_head`, `n_head_kv`, `n_swa` on
/// `LlamaModel`), so the head dimension is recorded as the DERIVED
/// `n_embd / n_head` and labelled as derived — never presented as a backend
/// read-back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelGeometry {
    /// The model's id (the manifest file stem).
    pub id: Option<String>,
    /// The model's trained context length.
    pub n_ctx_train: u32,
    /// Layer count.
    pub n_layer: i32,
    /// Sliding-window size; `0` when the model does not use SWA.
    pub n_swa: i32,
    /// Attention head count.
    pub n_head: i32,
    /// Key/value head count.
    pub n_head_kv: i32,
    /// Input embedding width.
    pub n_embd: i32,
    /// `n_embd / n_head` — DERIVED (the crate has no `n_embd_head_*` getter).
    pub n_embd_head_derived: Option<i32>,
}

/// One candidate's probe outcome.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CandidateProbe {
    /// The candidate's name (`f16` / `q8_0` / `q4_0`).
    pub cache: &'static str,
    /// The requested K cache type, by name.
    pub type_k: String,
    /// The requested V cache type, by name.
    pub type_v: String,
    /// The typed outcome: `created` or `null-return`.
    pub outcome: &'static str,
    /// The context size llama.cpp RESOLVED, when a context was created.
    pub n_ctx: Option<u32>,
    /// The typed error's Display text, when the context was refused.
    pub error: Option<String>,
    /// Per-buffer-type memory, sorted by `buft_name` (deterministic report).
    pub buffers: Vec<BufferMemory>,
    /// The per-candidate totals, summed over every buffer type.
    pub totals: BufferTotals,
    /// The KV cache bytes (`totals.context`) — the number AC1 compares.
    pub kv_total_bytes: usize,
}

impl CandidateProbe {
    /// A refused candidate carrying the typed error's own Display text.
    fn refused(cache: &'static str, type_k: GgmlType, type_v: GgmlType, error: &LlamaContextLoadError) -> Self {
        Self {
            cache,
            type_k: format!("{type_k:?}"),
            type_v: format!("{type_v:?}"),
            outcome: "null-return",
            n_ctx: None,
            error: Some(error.to_string()),
            buffers: Vec::new(),
            totals: BufferTotals::default(),
            kv_total_bytes: 0,
        }
    }

    /// A created candidate carrying ggml's own per-buffer accounting.
    fn created(
        cache: &'static str,
        type_k: GgmlType,
        type_v: GgmlType,
        n_ctx: u32,
        mut buffers: Vec<BufferMemory>,
    ) -> Self {
        buffers.sort_by(|left, right| left.buft_name.cmp(&right.buft_name));
        let totals = Buffered::totals(&buffers);
        Self {
            cache,
            type_k: format!("{type_k:?}"),
            type_v: format!("{type_v:?}"),
            outcome: "created",
            n_ctx: Some(n_ctx),
            error: None,
            buffers,
            totals,
            kv_total_bytes: totals.context,
        }
    }

    /// Whether the control (`f16`) created — the probe-first gate's predicate.
    #[must_use]
    pub fn is_control_created(&self) -> bool {
        self.cache == "f16" && self.outcome == "created"
    }
}

/// The whole probe report — the JSON the record quotes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeReport {
    /// The spike this report belongs to (a stable marker for the record).
    pub spike: &'static str,
    /// The window every candidate was created at.
    pub n_ctx_requested: u32,
    /// The flash-attention state the created contexts were CONSTRUCTED with
    /// (the shipped `Auto`; never re-pointed by this probe).
    pub flash_attention: CompanionFlashAttentionState,
    /// The loaded model's geometry.
    pub model: ModelGeometry,
    /// ggml's device set with its free/total bytes, read BEFORE any context was
    /// created (the host's own memory report).
    pub devices: Vec<CompanionDeviceInfo>,
    /// One entry per candidate, in [`CANDIDATE_PAIRS`] order.
    pub candidates: Vec<CandidateProbe>,
}

impl ProbeReport {
    /// The `f16` control, if the probe recorded it (it always does).
    #[must_use]
    pub fn control(&self) -> Option<&CandidateProbe> {
        self.candidates.iter().find(|candidate| candidate.cache == "f16")
    }

    /// Whether the `f16` control was CREATED at the shipped window.
    ///
    /// `false` is the probe-first gate's BLOCKED branch: the host could not
    /// allocate the control, so no memory comparison is meaningful.
    #[must_use]
    pub fn control_created(&self) -> bool {
        self.control().is_some_and(CandidateProbe::is_control_created)
    }
}

/// Helpers that flatten ggml's breakdown into the report's shapes.
struct Buffered;

impl Buffered {
    /// Sum the per-buffer rows into the report's totals.
    fn totals(buffers: &[BufferMemory]) -> BufferTotals {
        let mut totals = BufferTotals::default();
        for buffer in buffers {
            totals.model += buffer.model;
            totals.context += buffer.context;
            totals.compute += buffer.compute;
            totals.total += buffer.total;
        }
        totals
    }
}

/// Map one crate breakdown entry onto the report's row.
fn buffer_memory(entry: &MemoryBreakdownEntry) -> BufferMemory {
    BufferMemory {
        buft_name: entry.buft_name.clone(),
        model: entry.model,
        context: entry.context,
        compute: entry.compute,
        total: entry.total(),
    }
}

/// Resolve the models dir the probe loads from: `FREDO_COMPANION_MODELS_DIR`
/// when non-blank, else the product default `<home>/fredo-models`.
///
/// The SAME rule the score CLI (`resolve_models_dir`) and the engine integration
/// gate resolve; it is restated here only because both of those are private to
/// their module.
#[must_use]
pub fn models_dir_from_env() -> PathBuf {
    if let Ok(dir) = std::env::var(super::score::MODELS_DIR_LEVER) {
        let trimmed = dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    home.join("fredo-models")
}

/// Run the probe against `models_dir`, resolving the pinned model trio through
/// the SHARED manifest rule (a missing file is a typed refusal, not a panic).
pub fn probe(models_dir: &Path) -> Result<ProbeReport, (CompanionEngineErrorCode, String)> {
    let manifest = crate::infrastructure::companion::models::default_manifest();
    let engine_paths = paths::resolve_for_app(models_dir, &manifest)?;
    probe_paths(&engine_paths)
}

/// Run the probe against the models dir the product names
/// ([`models_dir_from_env`]).
///
/// This is the CLI's entry point (`fredo companion score --kv-cache-spike`), so
/// the tester drives the probe through the compiled binary rather than a
/// `cargo test` build.
pub fn probe_default() -> Result<ProbeReport, (CompanionEngineErrorCode, String)> {
    probe(&models_dir_from_env())
}

/// Run the probe against already-resolved engine paths.
///
/// The model is loaded EXACTLY as [`super::thread`]'s start path loads it
/// (`model_params` with the mode's offload projection, then `load_model`), and
/// the engine-start lock is held for the whole probe so it can never race a live
/// engine's process-once backend.
pub fn probe_paths(paths: &EnginePaths) -> Result<ProbeReport, (CompanionEngineErrorCode, String)> {
    let _serial = thread::lock_engine_serial();

    let backend = LlamaBackend::init().map_err(|error| {
        (
            CompanionEngineErrorCode::BackendInitFailed,
            format!("the kv-cache probe's inference backend could not initialise: {error}"),
        )
    })?;
    let layers = thread::requested_offload_layers(CompanionBackendMode::Auto);
    let params = paths::model_params(layers);
    let model = paths::load_model(&backend, &paths.model, &params)?;

    // Read the host's own memory report BEFORE any context exists, so the device
    // free/total figures are not depressed by (or confused with) this probe's own
    // allocations.
    let devices = device::enumerate(&model);

    let settings = SamplingSettings::default();
    // The SHIPPED window is the probe's window: measuring at an undeclared size
    // would make the record's numbers incomparable, so a mismatch is a typed
    // refusal rather than a silently different measurement.
    if settings.ctx_size != SPIKE_N_CTX {
        return Err((
            CompanionEngineErrorCode::ContextCreateFailed,
            format!(
                "the kv-cache probe measures at the plan's {SPIKE_N_CTX}-token window, but the \
                 shipped sampling default is {} — refusing to measure at an undeclared window \
                 (Spec #3237)",
                settings.ctx_size
            ),
        ));
    }
    let n_ctx_requested = SPIKE_N_CTX;
    let flash_attention = CompanionFlashAttentionState::from(
        thread::context_params_with_kv(&settings, GgmlType::F16, GgmlType::F16)
            .flash_attn_type(),
    );

    let geometry = ModelGeometry {
        id: paths::model_id_for(&paths.model),
        n_ctx_train: model.n_ctx_train(),
        n_layer: model.n_layer(),
        n_swa: model.n_swa(),
        n_head: model.n_head(),
        n_head_kv: model.n_head_kv(),
        n_embd: model.n_embd(),
        n_embd_head_derived: (model.n_head() > 0).then(|| model.n_embd() / model.n_head()),
    };

    let mut candidates = Vec::with_capacity(CANDIDATE_PAIRS.len());
    for (cache, type_k, type_v) in CANDIDATE_PAIRS {
        let context_params = thread::context_params_with_kv(&settings, type_k, type_v);
        let candidate = match model.new_context(&backend, context_params) {
            Ok(context) => {
                // The cache is sized at CREATION, so this is the read point.
                let buffers: Vec<BufferMemory> =
                    context.memory_breakdown().iter().map(buffer_memory).collect();
                CandidateProbe::created(cache, type_k, type_v, context.n_ctx(), buffers)
            }
            // The pinned crate has exactly ONE load-error variant; matching on it
            // (no wildcard) keeps the record TYPED instead of a stringly outcome.
            Err(error) => CandidateProbe::refused(cache, type_k, type_v, &error),
        };
        candidates.push(candidate);
    }

    Ok(ProbeReport {
        spike: "3237-quantized-kv-cache",
        n_ctx_requested,
        flash_attention,
        model: geometry,
        devices,
        candidates,
    })
}

/// Serialize a report as pretty JSON (the shape the record quotes).
pub fn report_json(report: &ProbeReport) -> serde_json::Result<String> {
    serde_json::to_string_pretty(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The probe's window IS the shipped window: a pin so a future change to the
    /// engine's context size cannot silently move the spike's measurement.
    #[test]
    fn the_probe_measures_at_the_shipped_window() {
        assert_eq!(SamplingSettings::default().ctx_size, SPIKE_N_CTX);
        assert_eq!(SPIKE_N_CTX, 131_072);
    }

    /// The candidate ORDER is the plan's: the `f16` control first, then `q8_0`,
    /// then `q4_0`. A reordered set would make the blocked branch ambiguous.
    #[test]
    fn the_candidate_pairs_are_the_plans_order() {
        let names: Vec<&str> = CANDIDATE_PAIRS.iter().map(|(name, _, _)| *name).collect();
        assert_eq!(names, vec!["f16", "q8_0", "q4_0"]);
        assert_eq!(CANDIDATE_PAIRS[0].1, GgmlType::F16);
        assert_eq!(CANDIDATE_PAIRS[1].1, GgmlType::Q8_0);
        assert_eq!(CANDIDATE_PAIRS[2].1, GgmlType::Q4_0);
    }

    /// The per-buffer flattening sums each axis exactly once: the totals equal the
    /// sum of the rows and `total` is `model + context + compute` per row.
    ///
    /// This is the instrument's arithmetic, pinned without a model: a report whose
    /// totals drift from its rows would let AC1 quote a number the rows do not
    /// support.
    #[test]
    fn the_buffer_arithmetic_is_the_crates_own() {
        let entry = MemoryBreakdownEntry {
            buft_name: "Vulkan0".to_string(),
            model: 10,
            context: 7,
            compute: 3,
        };
        let row = buffer_memory(&entry);
        assert_eq!(row.total, 20);
        assert_eq!(row.total, row.model + row.context + row.compute);
        assert_eq!(Buffered::totals(std::slice::from_ref(&row)).context, 7);

        let second = BufferMemory {
            buft_name: "Host".to_string(),
            model: 1,
            context: 2,
            compute: 3,
            total: 6,
        };
        let totals = Buffered::totals(&[row, second]);
        assert_eq!(totals.model, 11);
        assert_eq!(totals.context, 9);
        assert_eq!(totals.compute, 6);
        assert_eq!(totals.total, 26);
    }

    /// THE LIVE PROBE (the prerequisite gate).
    ///
    /// It loads the pinned model exactly as the engine's start does and creates
    /// one context per candidate at 131,072, printing the JSON report on stdout
    /// (`cargo test … -- --nocapture`). The COMPILED CLI drives the same path via
    /// `fredo companion score --kv-cache-spike --report <path>`, which is the
    /// tester's real drive (and where the record's artifact is written).
    ///
    /// Skipped BY NAME when the pinned GGUF trio is absent (G-172) — a model-less
    /// host asserts nothing rather than turning red for an environment reason.
    ///
    /// The assertions are SHAPE assertions, so the BLOCKED branch (the `f16`
    /// control refused on this host) is a legitimate green here: the record, not
    /// this test, decides blocked vs eligible. A control that was never attempted
    /// at all still reddens (the candidate set must be complete and in order).
    #[test]
    fn the_live_probe_records_every_candidate_at_the_shipped_window() {
        let report = match probe_default() {
            Ok(report) => report,
            // ONLY the missing-model family is the named skip (G-172). Every other
            // failure — e.g. the process-once backend already held by another test —
            // is a REAL failure and must redden rather than silently skip.
            Err((code, detail))
                if matches!(
                    code,
                    CompanionEngineErrorCode::ModelMissing
                        | CompanionEngineErrorCode::MtpInitFailed
                        | CompanionEngineErrorCode::MmprojInitFailed
                ) =>
            {
                eprintln!(
                    "KV-CACHE SPIKE SKIPPED (named blocker: {code:?}) — {detail}. \
                     Provide the pinned GGUF trio under the models dir named by {} \
                     to run this probe. Nothing was asserted on this path.",
                    super::super::score::MODELS_DIR_LEVER,
                );
                return;
            }
            Err((code, detail)) => {
                panic!("the kv-cache probe could not run: {code:?}: {detail}")
            }
        };
        let json = report_json(&report).expect("the probe report must serialize");
        eprintln!("{json}");

        // SHAPE (non-vacuous in BOTH branches): every candidate was attempted, in
        // the plan's order, with a typed outcome and consistent arithmetic.
        assert_eq!(report.n_ctx_requested, SPIKE_N_CTX);
        assert_eq!(
            report.candidates.len(),
            CANDIDATE_PAIRS.len(),
            "every candidate must be attempted, including after a refused control"
        );
        for (candidate, (name, _, _)) in report.candidates.iter().zip(CANDIDATE_PAIRS) {
            assert_eq!(candidate.cache, name, "the candidate order is the plan's");
            assert!(
                candidate.outcome == "created" || candidate.outcome == "null-return",
                "{}: the outcome must be typed, got {:?}",
                candidate.cache,
                candidate.outcome
            );
            if candidate.outcome == "created" {
                assert_eq!(
                    candidate.n_ctx,
                    Some(SPIKE_N_CTX),
                    "{}: the created context must really be the shipped window",
                    candidate.cache
                );
                assert!(
                    !candidate.buffers.is_empty(),
                    "{}: a created context must report its buffer breakdown",
                    candidate.cache
                );
                assert_eq!(
                    candidate.kv_total_bytes, candidate.totals.context,
                    "{}: the quoted KV total must be the summed context axis",
                    candidate.cache
                );
            } else {
                assert!(
                    candidate.error.as_deref().is_some_and(|error| !error.is_empty()),
                    "{}: a refusal must carry the typed error text",
                    candidate.cache
                );
            }
        }
        if report.control_created() {
            let control = report.control().expect("the control is present");
            eprintln!(
                "KV-CACHE SPIKE: control f16 created at {} — kv_total_bytes={}",
                control.n_ctx.unwrap_or_default(),
                control.kv_total_bytes
            );
        } else {
            eprintln!(
                "KV-CACHE SPIKE: the f16 control was REFUSED on this host — the record's \
                 BLOCKED branch; see the typed error above"
            );
        }
    }
}

// ── ST-4: the KV-rollback regression, observed under each candidate cache ─────

/// The rollback observation the cache lever must not break (Spec #3237, ST-4).
///
/// ## What this observes, per candidate (`f16`, `q8_0`, `q4_0`)
///
/// 1. The PARTIAL-VERIFICATION branch was **EXERCISED**: the turn proposed drafts,
///    at least one was REJECTED, and at least one SURVIVED
///    (`0 < drafts_accepted < drafts_proposed`). That is the only shape that runs
///    the rejected-suffix rollback (`engine/mtp.rs:810-823`) and, on every step,
///    the pre-verify draft rollback (`:786-788`). A turn that proposed nothing, or
///    that accepted everything, does NOT exercise it — this gate then prints a
///    named `NOT EXERCISED` line instead of passing vacuously.
/// 2. The same-seed REPEAT is byte-identical: the MTP counters, the generated-token
///    count and the released reply text all match between two independent turns
///    (each turn creates its own contexts), so the clear-and-re-decode loop leaks
///    no state between turns.
/// 3. The fixture's own structural expectation still PASSES on both turns.
/// 4. The REFUSED-PARTIAL-REMOVAL branch (`engine/mtp.rs:814-819`) never fires: a
///    typed failure whose detail carries "refused a partial sequence removal" is a
///    hard failure here.
///
/// ## Disclosure: the typed CODE on that branch is not the plan's literal
///
/// The QA row for this observation (Q-25) names `ContextCreateFailed` as the code
/// the removed-partial-removal refusal would surface. In the shipped code that
/// branch builds its failure with `mtp_failure` (`engine/mtp.rs:190-198`), which
/// always maps to [`CompanionEngineErrorCode::MtpInitFailed`] — `ContextCreateFailed`
/// is NOT what arrives. The detail text is therefore the discriminator, and this
/// gate asserts on it. Recorded as a disclosure, not as a licence to weaken the
/// row: a refusal on that branch fails this test whatever code accompanies it.
///
/// ## The disclosed limit (and the value-level detector that covers it)
///
/// A corruption that is DETERMINISTIC and STRUCTURE-PRESERVING escapes (2) and
/// (3): two identical wrong answers are identical, and a schema-shaped reply can
/// carry a wrong value. This gate therefore bounds the ORDERING / rollback /
/// determinism path — never "the cache content is correct". The value-level
/// detector is the suite's `long-prompt-recall` fixture (retrieval of a needle
/// past the sliding window, scored by an exact `app` argument VALUE); it is where
/// a value corruption would surface.
///
/// ## Process-global state
///
/// The cache type is selected by `FREDO_COMPANION_TEST_KV_CACHE`, a process-global
/// env lever. This test holds [`ENV_LOCK`] and the engine serial lock for its whole
/// duration, and a [`LeverGuard`] restores the lever on EVERY exit path, including
/// a panic. The knob is the only process-global it touches.
#[cfg(test)]
mod rollback {
    use std::sync::Mutex;

    use llama_cpp_4::llama_backend::LlamaBackend;
    use llama_cpp_4::LlamaModel;

    use crate::applications::llm_server::engine::chat_format::ChatFormat;
    use crate::applications::llm_server::engine::mtp::{
        generate_speculative, load_draft_model, SpeculativeOutcome, SpeculativeTurn, VerifyPolicy,
    };
    use crate::applications::llm_server::engine::paths;
    use crate::applications::llm_server::engine::request::ChatTurn;
    use crate::applications::llm_server::engine::sampling::{SamplingSettings, DEFAULT_SEED};
    use crate::applications::llm_server::engine::score::expect::{evaluate, ObservedTurn};
    use crate::applications::llm_server::engine::score::fixtures;
    use crate::applications::llm_server::engine::thread;
    use crate::applications::llm_server::engine::{CompanionBackendMode, CompanionEngineErrorCode};
    use crate::infrastructure::companion::models::default_manifest;

    use super::{models_dir_from_env, CANDIDATE_PAIRS};

    /// Serialises the tests here that mutate the process-global cache lever, so no
    /// two can observe each other's value — the same shape the shipped
    /// `FREDO_COMPANION_FORCE_CPU` seam tests use (`engine/integration.rs:45`).
    static ENV_LOCK: Mutex<()> = Mutex::new(());

    /// The reply budget for the observed turns. Only the BUDGET is reduced so three
    /// candidates x two turns fit a test budget; the prompt (the fixture's own
    /// turn), the depth, the pairing, the sampler and the cache lever are the
    /// shipped ones.
    const TURN_BUDGET: u32 = 96;

    /// The context window these turns run at.
    ///
    /// Deliberately NOT the 131,072 shipped window: this gate observes the
    /// ROLLBACK path, and the cache TYPE is what must vary. The shipped window is
    /// measured by [`super::SPIKE_N_CTX`]'s probe and by the score runs, so
    /// allocating 2.4 GiB of `f16` cache three times here would buy nothing and
    /// could not run alongside them.
    const TEST_CTX: u32 = 4_096;

    /// Restores the cache lever on every exit path, including a panic.
    struct LeverGuard;

    impl LeverGuard {
        fn set(cache: &str) -> Self {
            std::env::set_var(thread::COMPANION_TEST_KV_CACHE_ENV, cache);
            Self
        }
    }

    impl Drop for LeverGuard {
        fn drop(&mut self) {
            std::env::remove_var(thread::COMPANION_TEST_KV_CACHE_ENV);
        }
    }

    /// The pinned trio, or `None` with the NAMED skip printed (G-172).
    struct LiveModels {
        backend: LlamaBackend,
        model: LlamaModel,
        draft: LlamaModel,
    }

    fn load_models_or_skip() -> Option<LiveModels> {
        let manifest = default_manifest();
        let models_dir = models_dir_from_env();
        let engine_paths = match paths::resolve_for_app(&models_dir, &manifest) {
            Ok(paths) => paths,
            Err((code, detail)) => {
                eprintln!(
                    "ST-4 KV-ROLLBACK GATE SKIPPED (named blocker: {code:?}) — {detail}. \
                     Provide the pinned GGUF trio under {} to run this gate. \
                     Nothing was asserted on this path.",
                    models_dir.display()
                );
                return None;
            }
        };
        let backend = match LlamaBackend::init() {
            Ok(backend) => backend,
            Err(error) => {
                eprintln!("ST-4 KV-ROLLBACK GATE SKIPPED (named blocker: backend) — {error}");
                return None;
            }
        };
        // The SHIPPED offload, not a test-only projection: the observation must run
        // on the configuration the product runs — and on the device whose flash
        // attention decides whether a quantized V cache is accepted at all.
        let layers = thread::requested_offload_layers(CompanionBackendMode::Auto);
        let model = match paths::load_model(&backend, &engine_paths.model, &paths::model_params(layers)) {
            Ok(model) => model,
            Err((code, detail)) => {
                eprintln!("ST-4 KV-ROLLBACK GATE SKIPPED (named blocker: {code:?}) — {detail}");
                return None;
            }
        };
        let draft = match load_draft_model(&backend, &engine_paths.mtp, layers) {
            Ok(draft) => draft,
            Err((code, detail)) => {
                eprintln!("ST-4 KV-ROLLBACK GATE SKIPPED (named blocker: {code:?}) — {detail}");
                return None;
            }
        };
        Some(LiveModels { backend, model, draft })
    }

    fn rollback_settings() -> SamplingSettings {
        SamplingSettings {
            ctx_size: TEST_CTX,
            ..SamplingSettings::default()
        }
    }

    /// Whether a typed failure is the DEVICE declining the quantized cache — the
    /// plan's BLOCKED branch, which is a legitimate named skip here (the record,
    /// not this test, decides blocked vs eligible).
    ///
    /// Both upstream reason texts are matched verbatim (`llama-context.cpp:4136-4137`
    /// and `:568-571`), so a reworded reason shows up as an UNEXPECTED failure
    /// rather than being absorbed silently.
    fn is_device_declining_flash_attention(detail: &str) -> bool {
        detail.contains("quantized V cache was requested, but this requires Flash Attention")
            || detail.contains("quantized V cache requires flash_attn to be enabled")
    }

    /// Whether a typed failure is the rejected-suffix rollback refusing its target
    /// clear — the exact defect this gate exists to catch.
    fn is_refused_partial_removal(detail: &str) -> bool {
        detail.contains("refused a partial sequence removal")
    }

    /// Run one fixture turn at `seed` under the CURRENT lever value.
    fn run_turn(
        models: &LiveModels,
        format: &ChatFormat,
        settings: &SamplingSettings,
        turn: &ChatTurn,
        seed: u32,
    ) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)> {
        generate_speculative(
            SpeculativeTurn {
                backend: &models.backend,
                model: &models.model,
                draft_model: &models.draft,
                format,
                settings,
                turn,
                seed,
                policy: VerifyPolicy::LongestMatchingPrefix,
                projector: None,
            },
            |_piece| {},
        )
    }

    #[test]
    fn the_rejected_draft_rollback_holds_under_every_candidate_cache() {
        // Serialise against every other engine initialisation in this process (the
        // backend is a process-once gate), then against this module's lever.
        let _serial = thread::lock_engine_serial();
        let _env = ENV_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(models) = load_models_or_skip() else {
            return;
        };
        let format = match ChatFormat::from_model(&models.model) {
            Ok(format) => format,
            Err((code, detail)) => {
                eprintln!("ST-4 KV-ROLLBACK GATE SKIPPED (named blocker: {code:?}) — {detail}");
                return;
            }
        };
        let settings = rollback_settings();

        let set = fixtures::fixtures();
        let fixture = set
            .iter()
            .find(|fixture| fixture.id == fixtures::TEXT_CHAT)
            .expect("the committed text-chat fixture is part of the set");
        // The fixture's PROMPT is driven unchanged; only the reply budget is bounded.
        let turn = fixture.turn.clone().with_max_tokens(TURN_BUDGET);

        let mut exercised: Vec<&str> = Vec::new();
        let mut skipped: Vec<&str> = Vec::new();

        for (cache, _, _) in CANDIDATE_PAIRS {
            let _lever = LeverGuard::set(cache);

            let first = match run_turn(&models, &format, &settings, &turn, DEFAULT_SEED) {
                Ok(outcome) => outcome,
                Err((code, detail)) => {
                    if is_refused_partial_removal(&detail) {
                        panic!(
                            "{cache}: the rejected-suffix rollback REFUSED its target clear — \
                             this is the defect this gate exists to catch: {code:?} {detail}"
                        );
                    }
                    if is_device_declining_flash_attention(&detail) {
                        eprintln!(
                            "ST-4 KV-ROLLBACK {cache}: NAMED SKIP — the device declined flash \
                             attention for this cache pair, so the rollback branch could not be \
                             observed on this host ({code:?}): {detail}"
                        );
                        skipped.push(cache);
                        continue;
                    }
                    panic!("{cache}: the speculative turn failed unexpectedly: {code:?} {detail}");
                }
            };
            let second = match run_turn(&models, &format, &settings, &turn, DEFAULT_SEED) {
                Ok(outcome) => outcome,
                Err((code, detail)) => panic!(
                    "{cache}: the same-seed REPEAT of the turn failed unexpectedly: \
                     {code:?} {detail}"
                ),
            };

            eprintln!(
                "ST-4 KV-ROLLBACK {cache}: turn1 proposed={} accepted={} calls={} tokens={} | \
                 turn2 proposed={} accepted={} calls={} tokens={}",
                first.stats.drafts_proposed,
                first.stats.drafts_accepted,
                first.stats.draft_calls,
                first.tokens_generated,
                second.stats.drafts_proposed,
                second.stats.drafts_accepted,
                second.stats.draft_calls,
                second.tokens_generated
            );

            // The same-seed repeat is byte-identical on the counters AND the text,
            // whether or not this candidate happened to exercise partial acceptance.
            assert_eq!(
                (
                    first.stats.drafts_proposed,
                    first.stats.drafts_accepted,
                    first.stats.draft_calls,
                    first.tokens_generated,
                    &first.content,
                ),
                (
                    second.stats.drafts_proposed,
                    second.stats.drafts_accepted,
                    second.stats.draft_calls,
                    second.tokens_generated,
                    &second.content,
                ),
                "{cache}: a same-seed repeat must reproduce the counters and the reply \
                 byte-for-byte"
            );

            let partially_verified = first.stats.drafts_proposed > 0
                && first.stats.drafts_accepted > 0
                && first.stats.drafts_accepted < first.stats.drafts_proposed;

            if partially_verified {
                // The branch really ran: a rejected draft AND a surviving one.
                exercised.push(cache);
                // The fixture's own structural expectation still passes, twice.
                for (label, outcome) in [("first", &first), ("second", &second)] {
                    let observed = ObservedTurn {
                        calls: Vec::new(),
                        content: outcome.content.clone(),
                        failure: None,
                    };
                    let verdict = evaluate(&fixture.expect, &observed);
                    assert!(
                        verdict.passed,
                        "{cache}: the {label} turn must still satisfy the fixture's structural \
                         expectation after a partial-verification step: {} (content: {})",
                        verdict.detail, outcome.content
                    );
                }
            } else {
                eprintln!(
                    "ST-4 KV-ROLLBACK {cache}: NOT EXERCISED — proposed={} accepted={} (a turn \
                     that proposed nothing, accepted everything, or rejected everything does \
                     not run the rejected-suffix branch)",
                    first.stats.drafts_proposed, first.stats.drafts_accepted
                );
            }
        }

        eprintln!(
            "ST-4 KV-ROLLBACK summary: exercised={exercised:?} named_skip={skipped:?} \
             candidates={}",
            CANDIDATE_PAIRS.len()
        );
        assert!(
            !exercised.is_empty() || skipped.len() == CANDIDATE_PAIRS.len(),
            "the rejected-draft rollback was NOT exercised for any candidate and no candidate \
             was a device-declined skip — this gate would be vacuous, which is never a PASS"
        );
    }
}

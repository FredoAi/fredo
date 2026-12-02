//! The decode path: ONE dispatcher, two generators, selected by POLICY
//! (Spec #3281, ST-5).
//!
//! AC-5 is *"the shipped configuration is the measured winner, and the loop
//! reflects it"*. The engine's loop was speculative-only, so there was nothing
//! for the measurement to select. This module adds the second generator and the
//! ONE place the choice is made.
//!
//! ## The path is a POLICY value, never a consequence
//!
//! [`generate_turn`] reads [`super::engine_config::EngineConfig::decode_path`] —
//! a value resolved once at start from the compiled default and, when a harness
//! sets it, from `FREDO_COMPANION_TEST_DECODE_PATH`. There is deliberately **no
//! failure-driven branch anywhere**: a speculative initialisation that fails
//! propagates its typed [`CompanionEngineErrorCode::MtpInitFailed`] out of the
//! turn, exactly as it did before, and the plain generator is never entered as a
//! consequence. `R-5.3` is that sentence, and
//! [`the_plain_generator_is_never_entered_after_a_speculative_init_failure`]
//! pins it.
//!
//! ## The two generators share ONE prologue
//!
//! Prompt shaping, grammar selection, tokenising, the media plan and the
//! truncation rule are [`super::mtp::prepare_turn`] — ONE implementation both
//! generators call (NFR-6), so the paths cannot disagree about what a turn's
//! prompt is. What differs is only the decode: the speculative path pairs a
//! drafter with the target and verifies proposed tokens; the plain path decodes
//! ONE token per step on the target context.
//!
//! ## Adaptive depth is deliberately absent
//!
//! AC-5 admits "non-speculative OR adaptive-depth". Adaptive depth would vary the
//! fixture score run-to-run and is not needed to select a winner, so it is a
//! non-goal, not an omission.

use std::time::Instant;

use llama_cpp_4::context::LlamaContext;
use llama_cpp_4::llama_batch::LlamaBatch;
use llama_cpp_4::mtmd::{MtmdContext, MtmdInputChunkType};
use llama_cpp_4::sampling::LlamaSampler;
use llama_cpp_4::token::LlamaToken;

use serde::{Deserialize, Serialize};

use super::detokenize::TokenStreamDecoder;
use super::engine_config::EngineConfig;
use super::mtp::{self, MtpStats, PreparedMaterial, SpeculativeOutcome, SpeculativeTurn};
use super::multimodal::{PlanEval, MEDIA_SEQ_ID};
use super::thread::decode_error;
use super::CompanionEngineErrorCode;

/// The generator the engine runs for every turn.
///
/// Wire form is lowercase (`"speculative"` / `"plain"`), matching the lever token
/// and the `engineConfig.decodePath` field it is reported in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DecodePath {
    /// The MTP loop: a drafter proposes, the target verifies, the accepted prefix
    /// is committed.
    Speculative,
    /// One token per step on the target context — no drafter, no session.
    Plain,
}

impl DecodePath {
    /// The wire/lever token.
    pub fn wire(self) -> &'static str {
        match self {
            Self::Speculative => "speculative",
            Self::Plain => "plain",
        }
    }

    /// Whether this path constructs a draft context and opens a session.
    pub fn is_speculative(self) -> bool {
        matches!(self, Self::Speculative)
    }
}

/// The COMPILED default decode path — what a normal user run uses.
///
/// ## The ST-10 bake: the measured winner IS this path
///
/// The committed record (`.opencode/tests/companion/engine-baseline.json`)
/// selects the winner **`R2-mmap-off`** — the plain decode path with mmap off —
/// at a median **3.550 tok/s** decode (3.537 / 3.601 min/max over 3 repeats),
/// against `R0-shipped`'s 3.349 tok/s. The record's
/// `decision.shippedDefault.decodePath` is `plain`, so the compiled default is
/// [`DecodePath::Plain`]: the artefact and the product cannot silently disagree.
///
/// The selected path's economics are `expectedTokensPerStep: 1` — one token per
/// decode step by construction, so no acceptance rate exists (the record's
/// `decision.economics` states exactly that). The PRE-BAKE default was
/// `DecodePath::Speculative`; the bake is the record's decision, never a
/// re-measurement.
///
/// It is read by [`super::engine_config::EngineConfig::decode_path`] and reported
/// on the status surface, so a lever-less start can never claim a path the code
/// does not ship.
pub const SHIPPED_DECODE_PATH: DecodePath = DecodePath::Plain;

/// The COMPILED default draft depth (the speculative path's session depth).
///
/// **Unchanged by the ST-10 bake, deliberately.** The winner is the PLAIN path,
/// where the effective draft depth is `null` (no session exists), so the record
/// has no depth value to bake. This constant is only what a POLICY-selected
/// speculative session — the lever, or a future default — opens with; it stays
/// `MTP_N_DRAFT_MAX` (2). Reading it as a missed bake is the wrong reading: the
/// two `R2` axes that moved are here (`SHIPPED_DECODE_PATH`) and in
/// [`super::engine_config::SHIPPED_MMAP`].
pub const SHIPPED_DRAFT_DEPTH: u32 = mtp::MTP_N_DRAFT_MAX as u32;

/// TEST-ONLY entry counter for the plain generator.
///
/// A live run can only OBSERVE that a plain turn produced no drafts; it cannot
/// prove the generator was never ENTERED after a failed speculative init. This
/// counter can, and [`plain_generator_entries`] reads it. It is `#[cfg(test)]`
/// because no production consumer exists — the live channel is the drafts
/// counter on the status surface.
#[cfg(test)]
static PLAIN_GENERATOR_ENTRIES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// How many times the plain generator has been entered in this test binary.
#[cfg(test)]
pub fn plain_generator_entries() -> u64 {
    PLAIN_GENERATOR_ENTRIES.load(std::sync::atomic::Ordering::SeqCst)
}

/// Generate one turn along `config`'s selected path.
///
/// The ONE production entry: the three call sites (a chat turn, a one-shot turn,
/// the start-time warm-up) all reach a generator through here, so "which path
/// runs" has exactly one answer per session — and it is [`dispatch`]'s answer.
pub fn generate_turn<'model>(
    config: &EngineConfig,
    turn: SpeculativeTurn<'_, 'model>,
    mut on_text: impl FnMut(&str),
) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)> {
    let payload = (turn, &mut on_text);
    dispatch(
        config.decode_path(),
        payload,
        |(turn, on_text)| mtp::generate_speculative_with(config, turn, on_text),
        |(turn, on_text)| generate_plain(config, turn, on_text),
    )
}

/// The ONE dispatcher: `path` decides which generator runs, and nothing else
/// does.
///
/// The payload is generic so the POLICY property can be pinned without model
/// files: a speculative failure propagates and the plain generator is never
/// entered, and a policy-selected plain path enters from the first call.
/// Production passes the real turn ([`generate_turn`]); no second decision site
/// exists, so the pin proves the shipped rule rather than a copy of it.
pub fn dispatch<T, G, P>(
    path: DecodePath,
    payload: T,
    speculative: G,
    plain: P,
) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)>
where
    G: FnOnce(T) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)>,
    P: FnOnce(T) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)>,
{
    match path {
        DecodePath::Speculative => speculative(payload),
        DecodePath::Plain => plain(payload),
    }
}

/// The plain generator, as the dispatcher's plain arm.
///
/// Kept as a function (rather than a closure in [`generate_turn`]) so it is a
/// real, named, committed generator.
pub fn generate_plain<'model>(
    config: &EngineConfig,
    turn: SpeculativeTurn<'_, 'model>,
    mut on_text: impl FnMut(&str),
) -> Result<SpeculativeOutcome, (CompanionEngineErrorCode, String)> {
    #[cfg(test)]
    PLAIN_GENERATOR_ENTRIES.fetch_add(1, std::sync::atomic::Ordering::SeqCst);

    let SpeculativeTurn {
        backend,
        model,
        // The plain path has no consumer for the drafter or the verify policy —
        // named here so their absence is explicit, never an oversight.
        draft_model: _draft_model,
        format,
        settings,
        turn,
        seed,
        policy: _policy,
        projector,
    } = turn;
    let mut projector = projector;

    // THE shared prologue (shaping, grammar, tokenising, media plan, truncation).
    let prepared = mtp::prepare_turn(format, model, settings, turn, projector.as_deref_mut())?;
    let budget = prepared.budget;

    // The TARGET context only: no draft context, no session, no draft counters.
    let params = super::thread::context_params_with_config(settings, config);
    let mut target: LlamaContext<'model> = model.new_context(backend, params).map_err(|error| {
        (
            CompanionEngineErrorCode::ContextCreateFailed,
            format!("the companion context could not be created: {error}. Restart Fredo and try again."),
        )
    })?;
    target.clear_kv_cache();

    // The prefill, and the clock both TTFT and `prefill_micros` are measured from.
    let prefill_started = Instant::now();
    let mut image_tokens_observed = 0usize;
    let (prompt_positions, prompt_token_count) = match &prepared.material {
        PreparedMaterial::Media(plan) => {
            let Some(projector) = projector.as_mut() else {
                return Err((
                    CompanionEngineErrorCode::MmprojInitFailed,
                    "the multimodal projector disappeared between planning and prefill".to_string(),
                ));
            };
            let evaluated = prefill_plan_plain(&mut target, projector, plan)?;
            image_tokens_observed = plan.image_tokens;
            tracing::debug!(
                target: "fredo::llm_server",
                image_tokens = plan.image_tokens,
                prompt_tokens = plan.n_tokens(),
                prompt_positions = evaluated.n_pos,
                "companion multimodal prompt evaluated (plain path)"
            );
            (
                evaluated.n_pos,
                u32::try_from(plan.n_tokens()).unwrap_or(u32::MAX),
            )
        }
        PreparedMaterial::Text(tokens) => {
            prefill_text(&mut target, tokens)?;
            (
                tokens.len() as i32,
                u32::try_from(tokens.len()).unwrap_or(u32::MAX),
            )
        }
    };
    let prefill_micros = mtp::elapsed_micros(prefill_started);

    let sampler: LlamaSampler =
        super::sampling::build_sampler(model, settings, prepared.grammar_spec(), seed)?;
    let mut decoder = TokenStreamDecoder::new(model);
    let mut content = String::new();
    let mut tokens_generated: u32 = 0;
    let mut stopped_on_eog = false;

    // The first token comes from the prefill's last output row.
    let decode_started = Instant::now();
    let mut last_token = sampler
        .try_sample(&target, -1)
        .map_err(|error| sampling_failure("sample the companion reply", error))?;
    // TTFT: the SAME `Instant` `prefill_micros` is measured from, taken at the
    // first sample — the engine's own clock, never wall-clock in the caller.
    let ttft_micros = mtp::elapsed_micros(prefill_started);
    let mut n_past = prompt_positions;

    if model.is_eog_token(last_token) {
        stopped_on_eog = true;
    } else {
        release_token(&mut decoder, last_token, &mut content, &mut on_text)?;
        tokens_generated += 1;
    }

    // ONE token per step: prefill one position, sample the next.
    while !stopped_on_eog && tokens_generated < budget {
        let mut batch = LlamaBatch::new(1, 1);
        batch
            .add(last_token, n_past, &[0], true)
            .map_err(|error| decode_error(error.to_string()))?;
        target
            .decode(&mut batch)
            .map_err(|error| decode_error(format!("the companion decode step failed: {error}")))?;
        n_past += 1;

        let next_token = sampler
            .try_sample(&target, -1)
            .map_err(|error| sampling_failure("sample the companion reply", error))?;
        if model.is_eog_token(next_token) {
            stopped_on_eog = true;
            break;
        }
        release_token(&mut decoder, next_token, &mut content, &mut on_text)?;
        tokens_generated += 1;
        last_token = next_token;
    }

    let decode_micros = mtp::elapsed_micros(decode_started);

    let tail = decoder.finish().map_err(|error| {
        (
            CompanionEngineErrorCode::ContextCreateFailed,
            format!("the companion reply could not be decoded: {error}"),
        )
    })?;
    if !tail.is_empty() {
        content.push_str(&tail);
        on_text(&tail);
    }

    tracing::debug!(
        target: "fredo::llm_server",
        tokens_generated,
        drafts_proposed = 0u64,
        "companion plain turn finished"
    );

    Ok(SpeculativeOutcome {
        content,
        tokens_generated,
        prompt_tokens: prompt_token_count,
        prefill_micros,
        decode_micros,
        ttft_micros,
        stopped_on_eog,
        prompt_truncated: prepared.prompt_truncated,
        image_tokens: image_tokens_observed,
        // The plain path proposes and accepts nothing, by construction: the
        // persistence layer reads these as the non-speculative control.
        stats: MtpStats::default(),
    })
}

/// The plain path's text prefill: batch-sized chunks with explicit positions,
/// logits on the prompt's final row.
fn prefill_text(
    target: &mut LlamaContext<'_>,
    prompt_tokens: &[LlamaToken],
) -> Result<(), (CompanionEngineErrorCode, String)> {
    let n_batch = (target.n_batch().max(1) as usize).max(1);
    let total = prompt_tokens.len();
    let mut position: i32 = 0;
    let mut consumed = 0usize;
    while consumed < total {
        let end = (consumed + n_batch).min(total);
        let chunk = &prompt_tokens[consumed..end];
        let mut batch = LlamaBatch::new(chunk.len(), 1);
        for (offset, token) in chunk.iter().enumerate() {
            let is_last_of_prompt = consumed + offset + 1 == total;
            batch
                .add(*token, position, &[0], is_last_of_prompt)
                .map_err(|error| decode_error(error.to_string()))?;
            position += 1;
        }
        target
            .decode(&mut batch)
            .map_err(|error| decode_error(format!("the companion prompt could not be evaluated: {error}")))?;
        consumed = end;
    }
    Ok(())
}

/// The plain path's multimodal prefill.
///
/// The chunk WALK mirrors [`super::multimodal::prefill_plan`] deliberately: a
/// media chunk cannot travel through a `LlamaBatch`, so the projector evaluates
/// it on the context itself, and only the TEXT runs are ours. The ONE difference
/// is the decoder — this path decodes onto the target context directly, because
/// there is no speculative session to carry the process hook.
fn prefill_plan_plain(
    target: &mut LlamaContext<'_>,
    projector: &mut MtmdContext,
    plan: &super::multimodal::MediaPlan,
) -> Result<PlanEval, (CompanionEngineErrorCode, String)> {
    let n_batch = (target.n_batch().max(1) as usize).max(1);
    let total = plan.chunks.len();
    let mut n_pos: i32 = 0;

    for index in 0..total {
        let Some(chunk) = plan.chunks.get(index) else {
            return Err((
                CompanionEngineErrorCode::MmprojInitFailed,
                format!("the multimodal chunk {index} of {total} could not be read."),
            ));
        };
        let is_last_chunk = index + 1 == total;
        match chunk.chunk_type() {
            MtmdInputChunkType::Text => {
                let Some(tokens) = chunk.text_tokens() else {
                    continue;
                };
                n_pos = decode_text_run_plain(target, tokens, n_pos, n_batch, is_last_chunk)?;
            }
            MtmdInputChunkType::Image | MtmdInputChunkType::Audio => {
                let mut next = n_pos;
                projector
                    .eval_chunk_single(
                        target,
                        &chunk,
                        n_pos,
                        MEDIA_SEQ_ID,
                        n_batch as i32,
                        is_last_chunk,
                        &mut next,
                    )
                    .map_err(|error| {
                        super::multimodal::mmproj_failure(
                            "evaluate the multimodal attachment",
                            error,
                        )
                    })?;
                n_pos = next;
            }
        }
    }

    Ok(PlanEval { n_pos })
}

/// Decode a run of plain text tokens on the target context, at explicit positions.
fn decode_text_run_plain(
    target: &mut LlamaContext<'_>,
    tokens: &[i32],
    start_pos: i32,
    n_batch: usize,
    logits_last: bool,
) -> Result<i32, (CompanionEngineErrorCode, String)> {
    let mut position = start_pos;
    let mut consumed = 0usize;
    let total = tokens.len();
    while consumed < total {
        let end = (consumed + n_batch).min(total);
        let chunk = &tokens[consumed..end];
        let mut batch = LlamaBatch::new(chunk.len(), 1);
        for (offset, token) in chunk.iter().enumerate() {
            let is_last = logits_last && consumed + offset + 1 == total;
            batch
                .add(LlamaToken(*token), position, &[MEDIA_SEQ_ID], is_last)
                .map_err(|error| decode_error(error.to_string()))?;
            position += 1;
        }
        target
            .decode(&mut batch)
            .map_err(|error| decode_error(format!("the multimodal text could not be evaluated: {error}")))?;
        consumed = end;
    }
    Ok(position)
}

/// A curated detail for a sampling failure (the same shape the speculative loop
/// uses: the turn fails, the engine survives).
fn sampling_failure(
    what: &str,
    error: impl std::fmt::Display,
) -> (CompanionEngineErrorCode, String) {
    (
        CompanionEngineErrorCode::ContextCreateFailed,
        format!("the companion could not {what}: {error}. Start the engine again and retry."),
    )
}

/// Release one token through the incremental decoder.
fn release_token(
    decoder: &mut TokenStreamDecoder<'_>,
    token: LlamaToken,
    content: &mut String,
    on_text: &mut dyn FnMut(&str),
) -> Result<(), (CompanionEngineErrorCode, String)> {
    let piece = decoder.push(token).map_err(|error| {
        (
            CompanionEngineErrorCode::ContextCreateFailed,
            format!("the companion reply could not be decoded: {error}"),
        )
    })?;
    if !piece.is_empty() {
        content.push_str(&piece);
        on_text(&piece);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal outcome for the dispatcher pins (never a measured value).
    fn outcome() -> SpeculativeOutcome {
        SpeculativeOutcome {
            content: String::new(),
            tokens_generated: 0,
            prompt_tokens: 0,
            prefill_micros: 0,
            decode_micros: 0,
            ttft_micros: 0,
            stopped_on_eog: true,
            prompt_truncated: false,
            image_tokens: 0,
            stats: MtpStats::default(),
        }
    }

    /// R-5.3 + QA-19's count channel: on a speculative initialisation failure the
    /// plain generator is entered **0** times and the typed `MtpInitFailed`
    /// propagates; the CONTROL is a policy-selected plain path, which is entered
    /// from the FIRST call with ZERO speculative invocations.
    ///
    /// This is the model-free half of the two-channel proof (the live half is the
    /// `check-engine-levers.ps1 -PlainPath -speculative-init-fail` leg). It
    /// reddens if anyone ever adds a failure-driven fallback: the mutation is
    /// "make the speculative arm call `plain` on `Err`", and the assertion below
    /// is exactly what that mutation violates.
    #[test]
    fn the_plain_generator_is_never_entered_after_a_speculative_init_failure() {
        let mut speculative_calls = 0u32;
        let mut plain_calls = 0u32;
        // The REAL generator's entry counter, sampled around the speculative
        // failure: it must not move either. (The closures below stand in for the
        // generators because a generator needs model files; the counter is the
        // tripwire that the production entry itself was not reached.)
        let entries_before = plain_generator_entries();

        let failed = dispatch(
            DecodePath::Speculative,
            (),
            |_payload| {
                speculative_calls += 1;
                Err((
                    CompanionEngineErrorCode::MtpInitFailed,
                    "induced: the draft session could not be opened".to_string(),
                ))
            },
            |_payload| {
                plain_calls += 1;
                Ok(outcome())
            },
        );
        assert_eq!(
            failed.expect_err("the speculative failure must propagate").0,
            CompanionEngineErrorCode::MtpInitFailed,
            "the failure keeps its typed code — never a fallback"
        );
        assert_eq!(speculative_calls, 1, "the selected path ran once");
        assert_eq!(
            plain_calls, 0,
            "a speculative initialisation failure must NEVER reach the plain generator"
        );
        assert_eq!(
            plain_generator_entries(),
            entries_before,
            "the REAL plain generator must not have been entered either"
        );

        // The CONTROL: policy-selected plain is a different world, and it enters
        // the plain generator from the first call with no speculative attempt.
        speculative_calls = 0;
        plain_calls = 0;
        let plain = dispatch(
            DecodePath::Plain,
            (),
            |_payload| {
                speculative_calls += 1;
                Err((
                    CompanionEngineErrorCode::MtpInitFailed,
                    "must not run".to_string(),
                ))
            },
            |_payload| {
                plain_calls += 1;
                Ok(outcome())
            },
        );
        assert!(plain.is_ok(), "the policy-selected plain path must run");
        assert_eq!(plain_calls, 1, "the plain generator is entered exactly once");
        assert_eq!(
            speculative_calls, 0,
            "a plain session must never construct a speculative path first"
        );
    }

    /// The shipped default is the compiled constant the record's `decision.winner`
    /// is compared against, and the depth agrees with the module's own default.
    #[test]
    fn the_shipped_path_and_depth_are_the_compiled_defaults() {
        // Spec #3281 ST-10 bake: this was `DecodePath::Speculative` BEFORE the
        // bake; the record's winner `R2-mmap-off` selects the plain path, so the
        // literal pin moves with the record (a later re-bake must move it again).
        assert_eq!(SHIPPED_DECODE_PATH, DecodePath::Plain);
        assert_eq!(SHIPPED_DRAFT_DEPTH, mtp::MTP_N_DRAFT_MAX as u32);
        assert_eq!(SHIPPED_DRAFT_DEPTH, 2);
        // The lever's absent-value resolution reads THESE constants, so a bake
        // cannot move the shipped path without moving the reported value.
        let inert = EngineConfig::default();
        assert_eq!(inert.decode_path(), SHIPPED_DECODE_PATH);
        assert_eq!(inert.draft_depth(), SHIPPED_DRAFT_DEPTH);
    }

    /// The wire tokens are the lever's and the status field's (`speculative` /
    /// `plain`), so a serde rename cannot drift the three surfaces apart.
    #[test]
    fn the_decode_path_serializes_its_wire_token() {
        for (path, wire) in [
            (DecodePath::Speculative, "\"speculative\""),
            (DecodePath::Plain, "\"plain\""),
        ] {
            assert_eq!(serde_json::to_string(&path).expect("serialize"), wire);
            assert_eq!(format!("\"{}\"", path.wire()), wire);
        }
        assert!(DecodePath::Speculative.is_speculative());
        assert!(!DecodePath::Plain.is_speculative());
    }
}

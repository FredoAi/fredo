//! Static/pure pins and the LIVE gates for MTP speculative decoding
//! (Spec #3141, ST-4; AC-19 / R-19.1–R-19.5).
//!
//! The pure pins need no model files and may never skip. The LIVE gates need the
//! pinned GGUF trio, which is not a repo fixture (G-172): when it is absent the
//! gate SKIPS BY NAME — it prints the exact missing-file list plus the lever that
//! points the test at a manifest-shaped dir (`FREDO_COMPANION_MODELS_DIR`) and
//! asserts nothing. That is the plan's "skipped only with an explicit named
//! blocker, never silently"; a hard panic here would instead turn every CI runner
//! (which has no models) red for an environment reason, not a defect.

use std::num::NonZeroU32;

use llama_cpp_4::context::params::{LlamaContextParams, LlamaContextType};
use llama_cpp_4::llama_backend::LlamaBackend;
use llama_cpp_4::model::params::LlamaModelParams;
use llama_cpp_4::model::LlamaModel;

use super::mtp::*;
use crate::applications::llm_server::chat::LlmMessage;
use crate::applications::llm_server::engine::chat_format::ChatFormat;
use crate::applications::llm_server::engine::paths;
use crate::applications::llm_server::engine::request::ChatTurn;
use crate::applications::llm_server::engine::sampling::SamplingSettings;
use crate::applications::llm_server::engine::CompanionEngineErrorCode;
use crate::infrastructure::companion::models::{default_manifest, file_path};

fn models_dir() -> std::path::PathBuf {
    match std::env::var("FREDO_COMPANION_MODELS_DIR") {
        Ok(dir) if !dir.trim().is_empty() => std::path::PathBuf::from(dir.trim()),
        _ => std::path::PathBuf::from(
            std::env::var("USERPROFILE")
                .or_else(|_| std::env::var("HOME"))
                .unwrap_or_else(|_| ".".to_string()),
        )
        .join("fredo-models"),
    }
}

/// Load the pinned trio, or return `None` with the NAMED skip printed.
fn load_models_or_skip() -> Option<(LlamaBackend, LlamaModel, LlamaModel)> {
    let manifest = default_manifest();
    let engine_paths = match paths::resolve_for_app(&models_dir(), &manifest) {
        Ok(paths) => paths,
        Err((code, detail)) => {
            eprintln!(
                "ST-4 MTP GATE SKIPPED (named blocker: {code:?}) — {detail}. \
                 Provide the pinned GGUF files under {} (set FREDO_COMPANION_MODELS_DIR) \
                 to run this gate. Nothing was asserted on this path.",
                models_dir().display()
            );
            return None;
        }
    };
    let backend = match LlamaBackend::init() {
        Ok(backend) => backend,
        Err(error) => {
            eprintln!("ST-4 MTP GATE SKIPPED (named blocker: backend) — {error}");
            return None;
        }
    };
    let model = match paths::load_model(&backend, &engine_paths.model, &paths::model_params(0)) {
        Ok(model) => model,
        Err((code, detail)) => {
            eprintln!("ST-4 MTP GATE SKIPPED (named blocker: {code:?}) — {detail}");
            return None;
        }
    };
    let draft = match load_draft_model(&backend, &engine_paths.mtp, 0) {
        Ok(draft) => draft,
        Err((code, detail)) => {
            eprintln!("ST-4 MTP GATE SKIPPED (named blocker: {code:?}) — {detail}");
            return None;
        }
    };
    Some((backend, model, draft))
}

fn text_turn(system: &str, user: &str, max_tokens: u32) -> ChatTurn {
    ChatTurn::text(vec![
        LlmMessage {
            role: "system".to_string(),
            content: system.to_string(),
        },
        LlmMessage {
            role: "user".to_string(),
            content: user.to_string(),
        },
    ])
    .with_max_tokens(max_tokens)
}

/// The live gates' sampling settings.
///
/// The reference defaults are pinned by `the_draft_context_shares_the_engines_
/// reference_window` and by [`SamplingSettings::default`]'s own test; here the
/// CONTEXT WINDOW is reduced so a live generation allocates ~1 GB of KV instead
/// of ~5 GB and the suite stays tractable. Nothing about the speculation
/// contract (draft count, sequence count, sampling chain, thread counts) is
/// changed — only the window, which bounds how long a prompt may be.
fn test_settings() -> SamplingSettings {
    SamplingSettings {
        ctx_size: 4096,
        ..SamplingSettings::default()
    }
}

// ── Static / pure pins ───────────────────────────────────────────────────────

/// R-19.2 pinned STATICALLY: the draft context is `Mtp`, carries
/// `n_rs_seq >= n_draft_max`, and the draft model is loaded with MTP weights.
#[test]
fn the_draft_context_is_mtp_with_rollback_room_and_mtp_weights_requested() {
    let settings = SamplingSettings::default();
    let params = draft_context_params(&settings);

    assert_eq!(
        params.ctx_type(),
        LlamaContextType::Mtp,
        "the draft context MUST be the MTP context type"
    );
    assert!(
        params.n_rs_seq() >= MTP_N_DRAFT_MAX as u32,
        "n_rs_seq ({}) must be >= n_draft_max ({MTP_N_DRAFT_MAX})",
        params.n_rs_seq()
    );
    assert_eq!(params.n_rs_seq(), MTP_N_RS_SEQ);
    assert_eq!(params.n_ctx(), NonZeroU32::new(settings.ctx_size));

    // The draft model's load parameters request the MTP weights. This is a
    // static read of the ONE parameter shape the loader uses.
    let loaded = LlamaModelParams::default()
        .with_n_gpu_layers(0)
        .with_load_mtp(true);
    assert!(loaded.load_mtp(), "the draft model must request MTP weights");
}

/// The session configuration is pinned: `n_draft_max` STAYS 2 (the non-goal)
/// and the upstream-aligned `n_min` / `p_min` defaults are explicit.
#[test]
fn the_session_configuration_pins_two_drafts_and_no_silent_tuning() {
    let config = session_config();
    assert_eq!(config.n_seq, 1);
    assert_eq!(config.n_draft_max, 2, "n_draft_max must never be tuned");
    assert_eq!(config.n_draft_max, MTP_N_DRAFT_MAX);
    assert_eq!(config.n_min, 0);
    assert_eq!(config.p_min, 0.0);
}

/// The determination is recorded in the constant; the LIVE proof is the pairing
/// test below.
#[test]
fn the_determined_pairing_is_shared_target_kv() {
    assert!(
        MTP_PAIRING_SHARED_TARGET_KV,
        "the live determination is that the pinned \
         MTP/mtp-gemma-4-E2B-it-Q4_0.gguf requires with_ctx_other(&target)"
    );
}

/// R-19.3 pinned STATICALLY: the draft weights resolve from the manifest's `mtp`
/// spec — never a literal path and never a settings override.
#[test]
fn the_draft_path_resolves_from_the_manifest_mtp_spec() {
    let manifest = default_manifest();
    let models_dir = std::path::Path::new("C:/fredo-models");
    let resolved = paths::EnginePaths::resolve(models_dir, &manifest);

    let mtp_spec = manifest
        .files
        .iter()
        .find(|spec| spec.id == "mtp")
        .expect("the manifest must declare an mtp spec");
    assert_eq!(
        resolved.mtp,
        file_path(models_dir, &manifest, mtp_spec),
        "the draft path must be the manifest join, not a literal"
    );
    assert!(resolved.mtp.ends_with("MTP/mtp-gemma-4-E2B-it-Q4_0.gguf"));
    // The pinned byte size, so a substituted file is caught here too.
    assert_eq!(mtp_spec.expected_bytes, 59_235_648);
}

/// The counters accumulate exactly, and each gate half is independent.
#[test]
fn stats_accumulate_and_report_each_gate_half() {
    let mut stats = MtpStats::default();
    assert!(!stats.proposed_anything());
    assert!(!stats.accepted_anything());

    stats.record(2, 1);
    stats.record(2, 0);
    assert_eq!(stats.draft_calls, 2);
    assert_eq!(stats.drafts_proposed, 4);
    assert_eq!(stats.drafts_accepted, 1);
    assert!(stats.proposed_anything());
    assert!(stats.accepted_anything());

    let mut total = MtpStats::default();
    total.accumulate(stats);
    total.accumulate(MtpStats {
        drafts_proposed: 0,
        drafts_accepted: 0,
        draft_calls: 1,
    });
    assert_eq!(total.drafts_proposed, 4);
    assert_eq!(total.drafts_accepted, 1);
    assert_eq!(total.draft_calls, 3);
}

/// The counters cross the status surface as camelCase keys (NFR-9 shape).
#[test]
fn stats_serialize_with_the_published_camel_case_names() {
    let stats = MtpStats {
        drafts_proposed: 6,
        drafts_accepted: 3,
        draft_calls: 4,
    };
    let value = serde_json::to_value(stats).expect("serialize stats");
    assert_eq!(value["draftsProposed"], 6);
    assert_eq!(value["draftsAccepted"], 3);
    assert_eq!(value["draftCalls"], 4);
}

/// The MTP failure helper always produces the subsystem's typed code and a
/// curated primary copy — never a bare library string as the whole message.
#[test]
fn a_failure_is_typed_and_carries_a_curated_primary_copy() {
    let (code, detail) = mtp_failure_for_test("open a speculative session", "native null pointer");
    assert_eq!(code, CompanionEngineErrorCode::MtpInitFailed);
    assert_eq!(
        code.detail(),
        CompanionEngineErrorCode::MtpInitFailed.detail()
    );
    assert!(
        detail.starts_with("the speculative draft model could not open a speculative session:"),
        "detail: {detail}"
    );
    assert!(
        detail.contains("Re-download the model files"),
        "detail: {detail}"
    );
    // The curated copy leads; the library text is only the tail.
    assert!(
        !detail.starts_with("native"),
        "the primary copy must be curated, not the library string: {detail}"
    );
}

/// The draft context parameters are a pure function of the engine's reference
/// settings — the same window and thread counts as the target, and the same
/// flash-attention mode (Spec #3236 ST-2).
#[test]
fn the_draft_context_shares_the_engines_reference_window() {
    let settings = SamplingSettings::default();
    let draft = draft_context_params(&settings);
    let target = crate::applications::llm_server::engine::thread::context_params(&settings);
    assert_eq!(draft.n_ctx(), target.n_ctx());
    assert_eq!(draft.n_threads(), target.n_threads());
    assert_eq!(draft.n_threads_batch(), target.n_threads_batch());
    // Flash attention is NOT an MTP-required divergence: the verifier's and the
    // drafter's attention graph must be the same mode. Removing the draft's
    // `with_flash_attn_type` call leaves the crate default `Auto` here and
    // reddens this assertion.
    assert_eq!(
        draft.flash_attn_type(),
        target.flash_attn_type(),
        "the draft context must request the SAME attention mode as the target"
    );
    // ...and differs only where MTP requires it.
    assert_eq!(draft.ctx_type(), LlamaContextType::Mtp);
    assert!(draft.n_rs_seq() > target.n_rs_seq());
    assert_eq!(LlamaContextParams::default().n_rs_seq(), target.n_rs_seq());
}

// ── LIVE: the pairing determination (THE first step) ─────────────────────────

/// WHICH pairing the pinned GGUF requires — determined live, pinned here.
///
/// The pinned drafter is `gemma4-assistant`, whose context constructor refuses
/// to run without `ctx_other`. So on the real files:
///
/// * the PLAIN separate-weights draft context (no pairing) FAILS;
/// * the PAIRED draft context succeeds, and reports `ctx_other`;
/// * two independent drafts paired to the SAME target report the SAME non-null
///   `ctx_other` pointer — which is exactly how upstream derives
///   `is_mem_shared`, so the pairing really points at the target;
/// * a session builds over the pair (the R-19.5 happy path).
#[test]
fn the_pinned_draft_gguf_requires_the_shared_target_kv_pairing() {
    let Some((backend, model, draft_model)) = load_models_or_skip() else {
        return;
    };
    let settings = SamplingSettings::default();

    let mut target = create_target_context(&backend, &model, &settings)
        .expect("the target context must be creatable");

    // 1. The plain separate-weights path: no `ctx_other`.
    let plain = draft_model.new_context(&backend, draft_context_params(&settings));
    let plain_error = plain.err().map(|error| error.to_string());
    assert!(
        plain_error.is_some(),
        "the pinned gemma4-assistant draft GGUF MUST refuse an unpaired context — \
         if this ever succeeds the determination has changed"
    );
    eprintln!(
        "ST-4 PAIRING DETERMINATION: unpaired (separate-weights) draft context REJECTED: {:?}",
        plain_error
    );

    // 2. The paired path succeeds, twice, against the same target.
    let first = create_draft_context(&backend, &draft_model, &target, &settings)
        .expect("the paired draft context must be creatable");
    let second = create_draft_context(&backend, &draft_model, &target, &settings)
        .expect("the paired draft context must be creatable");

    let first_other = first
        .ctx_other()
        .expect("a paired context reports a non-null ctx_other");
    let second_other = second
        .ctx_other()
        .expect("a paired context reports a non-null ctx_other");
    assert_eq!(
        first_other, second_other,
        "two drafts paired to the SAME target must carry the same ctx_other pointer"
    );
    assert!(
        target.ctx_other().is_none(),
        "the target is the SOURCE of the pairing, so it must report no pairing itself — \
         otherwise the pointer above could be the target's own, not ours"
    );
    eprintln!(
        "ST-4 PAIRING DETERMINATION: paired draft context ACCEPTED, ctx_other={:?}",
        first_other
    );

    // 3. A session over the pair — the R-19.5 happy path.
    let mut first = first;
    let session = open_session(&mut target, &mut first)
        .expect("the paired contexts must yield a session");
    assert_eq!(session.n_draft_max(), 2);

    // R-19.2 at RUNTIME: we CONFIGURE `n_rs_seq = 4` (pinned statically above),
    // but llama.cpp may clamp it. `llama-context.cpp` does exactly this:
    //   if (n_rs_seq > 0 && !llm_arch_supports_rs_rollback(model.arch)) n_rs_seq = 0;
    // Recurrent snapshots exist for RIGHT-TO-ROLLBACK of recurrent state; a pure
    // attention arch rolls back natively through `seq_rm`, so the snapshot count
    // is 0 by design. Both the gemma4 target and the gemma4-assistant drafter are
    // non-recurrent, so 0 is the expected effective value here — and the
    // FORCED-REJECTION test below proves partial rollback still WORKS on this
    // arch, which is the property R-19.4 actually needs.
    let configured = draft_context_params(&settings).n_rs_seq();
    let effective = session.draft_context().n_rs_seq();
    let recurrent = draft_model.is_recurrent() || draft_model.is_hybrid();
    assert_eq!(configured, MTP_N_RS_SEQ, "we must REQUEST 4 snapshots");
    assert!(
        effective == configured || effective == 0,
        "llama.cpp either honours n_rs_seq ({configured}) or clamps it to 0 for a \
         non-recurrent arch; got {effective}"
    );
    assert_eq!(
        effective == 0,
        !recurrent,
        "the clamp must follow the arch rule: effective={effective}, \
         recurrent_or_hybrid={recurrent}"
    );
    eprintln!(
        "ST-4 n_rs_seq: configured={configured} effective={effective} \
         recurrent_or_hybrid={recurrent} (llama.cpp clamps for attention archs)"
    );

    assert!(
        session.need_embd_pre_norm(),
        "the MTP implementation reports pre-norm embeddings"
    );
}

// ── LIVE: R-19.1 counters ────────────────────────────────────────────────────

/// R-19.1 REQUIRED ARTIFACT: a real generation reports non-zero drafts PROPOSED
/// AND non-zero drafts ACCEPTED, with counters read from Fredo's own loop.
///
/// A short reply that proposes nothing is explicitly NOT a pass, so the
/// assertion is on the counters, and a zero-proposal run repeats with a longer
/// prompt instead of concluding "no drafts this turn".
#[test]
fn a_live_turn_proposes_and_accepts_draft_tokens() {
    let Some((backend, model, draft_model)) = load_models_or_skip() else {
        return;
    };
    let format = ChatFormat::from_model(&model).expect("the pinned model publishes a template");
    let settings = test_settings();

    let attempts: [(&str, u32); 3] = [
        (
            "Write three full sentences about the ocean, then two more about the sky.",
            128,
        ),
        (
            "Explain what a mountain is in four sentences. Then describe a river in three more \
             sentences, and finish with two sentences about a forest.",
            192,
        ),
        (
            "Write a long paragraph of at least eight sentences describing a journey across a \
             continent: the weather, the roads, the towns, the people you meet, the food, and \
             how the journey ends.",
            320,
        ),
    ];

    let mut observed = None;
    let mut last_stats = MtpStats::default();
    let mut last_tokens = 0u32;
    for (attempt, (user, budget)) in attempts.iter().enumerate() {
        let turn = text_turn("You are a helpful assistant.", user, *budget);
        let outcome = generate_speculative(
            SpeculativeTurn {
                backend: &backend,
                model: &model,
                draft_model: &draft_model,
                format: &format,
                settings: &settings,
                turn: &turn,
                seed: crate::applications::llm_server::engine::sampling::DEFAULT_SEED,
                policy: VerifyPolicy::LongestMatchingPrefix,
                projector: None,
            },
            |_piece| {},
        )
        .expect("the speculative turn must run");

        eprintln!(
            "ST-4 LIVE MTP attempt {}: proposed={} accepted={} draft_calls={} tokens={} eog={}",
            attempt + 1,
            outcome.stats.drafts_proposed,
            outcome.stats.drafts_accepted,
            outcome.stats.draft_calls,
            outcome.tokens_generated,
            outcome.stopped_on_eog
        );

        assert!(
            !outcome.content.trim().is_empty(),
            "the turn must produce text (attempt {})",
            attempt + 1
        );
        last_stats = outcome.stats;
        last_tokens = outcome.tokens_generated;

        if outcome.stats.proposed_anything() && outcome.stats.accepted_anything() {
            observed = Some(outcome.stats);
            break;
        }
    }

    let stats = observed.unwrap_or_else(|| {
        panic!(
            "a live turn MUST propose AND accept at least one draft token — a zero-proposal run \
             is a failure, never 'no drafts this turn'. Last observed counters: {last_stats:?} \
             after {last_tokens} generated tokens"
        )
    });
    assert!(stats.drafts_proposed > 0, "proposed: {stats:?}");
    assert!(stats.drafts_accepted > 0, "accepted: {stats:?}");
    assert!(stats.draft_calls > 0, "draft calls: {stats:?}");
    assert!(
        stats.drafts_accepted <= stats.drafts_proposed,
        "an acceptance can never exceed a proposal: {stats:?}"
    );
}

// ── LIVE: R-19.4 forced rejection + rollback ────────────────────────────────

/// R-19.4 REQUIRED ARTIFACT: every draft at every position rejected ⇒ both
/// contexts roll back to the last accepted position and generation continues to
/// a normal completion.
///
/// The induction is [`VerifyPolicy::RejectAllDrafts`], so `drafts_accepted` must
/// be exactly zero. The load-bearing assertion is that the turn runs MORE THAN
/// ONE draft step: after a verify decode the target KV holds every draft
/// position, and llama.cpp refuses a batch whose first position is not
/// `kv_max + 1`. Without the rollback the SECOND step fails with a typed error,
/// so "generation continued past step 1" IS the rollback proof.
#[test]
fn a_fully_rejected_step_rolls_both_contexts_back_and_generation_continues() {
    let Some((backend, model, draft_model)) = load_models_or_skip() else {
        return;
    };
    let format = ChatFormat::from_model(&model).expect("the pinned model publishes a template");
    let settings = test_settings();
    let budget = 48u32;
    let turn = text_turn(
        "You are a helpful assistant.",
        "Count from one to twenty in words, one word per line.",
        budget,
    );

    let outcome = generate_speculative(
        SpeculativeTurn {
            backend: &backend,
            model: &model,
            draft_model: &draft_model,
            format: &format,
            settings: &settings,
            turn: &turn,
            seed: crate::applications::llm_server::engine::sampling::DEFAULT_SEED,
            policy: VerifyPolicy::RejectAllDrafts,
            projector: None,
        },
        |_piece| {},
    )
    .expect("a fully rejected draft step must not abort the turn");

    eprintln!(
        "ST-4 FORCED REJECTION: proposed={} accepted={} draft_calls={} tokens={} eog={}",
        outcome.stats.drafts_proposed,
        outcome.stats.drafts_accepted,
        outcome.stats.draft_calls,
        outcome.tokens_generated,
        outcome.stopped_on_eog
    );

    assert!(
        outcome.stats.drafts_proposed > 0,
        "the forced-rejection leg must still PROPOSE drafts: {:?}",
        outcome.stats
    );
    assert_eq!(
        outcome.stats.drafts_accepted, 0,
        "no draft may survive the forced rejection"
    );
    assert!(
        outcome.stats.draft_calls > 1,
        "generation must continue past the first step — a single step means the rollback was \
         never exercised: {:?}",
        outcome.stats
    );
    assert!(
        outcome.tokens_generated > 1,
        "the turn must keep producing tokens after a fully rejected step"
    );
    assert!(
        !outcome.content.trim().is_empty(),
        "the reply must not be empty"
    );
    assert!(
        outcome.stopped_on_eog || outcome.tokens_generated == budget,
        "the turn must complete normally (end-of-generation or the budget): tokens={}, eog={}",
        outcome.tokens_generated,
        outcome.stopped_on_eog
    );
}

// ── LIVE: the trigger-translation panic (F1's root cause, reproduced) ────────

/// THE F1 reproduction, turned into a permanent regression pin.
///
/// Builds the REAL Gemma4 lazy tool grammar twice — once with the RAW
/// `GrammarTrigger::value` as the pattern (what the engine did before the fix)
/// and once with the crate's translated pattern — and feeds the model's OWN
/// tokens for the two control markers Gemma4 emits (`<|channel>` and `<|turn|>`)
/// through each.
///
/// * the RAW pattern is a regex meaning `<` **or** `tool_call>`, so it arms on
///   `<|channel>` and the grammar stack empties: `try_accept` returns an error
///   (the old `accept` panicked, which killed the engine thread);
/// * the TRANSLATED pattern can only match the literal `<|tool_call>`, so the
///   grammar stays dormant and every marker is accepted.
///
/// This is what proves the fix is the TRANSLATION and not a lucky sampling path.
#[test]
fn the_raw_trigger_empties_the_grammar_stack_and_the_translated_one_does_not() {
    use llama_cpp_4::model::AddBos;
    use llama_cpp_4::sampling::LlamaSampler;

    let Some((_backend, model, _draft)) = load_models_or_skip() else {
        return;
    };
    let format = ChatFormat::from_model(&model).expect("the pinned model publishes a template");

    // The REAL template's tool grammar and its typed trigger (the pinned Gemma4
    // template declares exactly one: `word` = `<|tool_call>`).
    let offered = text_turn("You are Fredo.", "open Mission Monitor", 8).with_tools(
        vec![serde_json::json!({
            "type": "function",
            "function": {
                "name": "open_app",
                "description": "Open an application.",
                "parameters": {
                    "type": "object",
                    "properties": { "app": { "type": "string" } },
                    "required": ["app"],
                },
            }
        })],
        "auto",
    );
    let applied = format
        .apply(&offered, &SamplingSettings::default())
        .expect("the tool offer renders");
    let grammar = applied
        .active_grammar()
        .expect("a tool offer yields the template's grammar")
        .to_string();
    let triggers = applied.grammar_triggers();
    assert_eq!(triggers.len(), 1, "the pinned template declares one trigger");
    assert_eq!(triggers[0].kind, "word");
    assert_eq!(
        triggers[0].value, "<|tool_call>",
        "the pinned trigger is the LITERAL marker"
    );

    // The two control markers Gemma4 emits immediately (the panic's tokens).
    let markers: [&str; 2] = ["<|channel>", "<|turn|>"];
    let mut marker_tokens: Vec<llama_cpp_4::token::LlamaToken> = Vec::new();
    for marker in markers {
        let tokens = model
            .str_to_token(marker, AddBos::Never)
            .unwrap_or_else(|error| panic!("{marker} must tokenise: {error}"));
        assert!(!tokens.is_empty(), "{marker} must produce tokens");
        marker_tokens.extend(tokens);
    }

    // ── (a) The RAW pattern: the pre-fix behaviour. It ARMS on `<|channel>`
    //        and the grammar can no longer accept the marker's next token.
    let raw_pattern = triggers[0].value.clone();
    let mut raw = LlamaSampler::grammar_lazy_patterns(
        &model,
        &grammar,
        "root",
        &[raw_pattern.as_str()],
        &[],
    );
    let mut raw_failure = None;
    for token in &marker_tokens {
        if let Err(error) = raw.try_accept(*token) {
            raw_failure = Some(error.to_string());
            break;
        }
    }
    let raw_failure = raw_failure.expect(
        "the RAW `<|tool_call>` pattern is a regex that arms on `<|channel>` and empties the \
         grammar stack — if this now succeeds the reproduction is invalid",
    );
    assert!(
        raw_failure.contains("grammar") || raw_failure.contains("Unexpected empty"),
        "the raw-pattern failure must be the grammar rejection: {raw_failure}"
    );
    eprintln!("ST-4 F1 REPRO (raw pattern): {raw_failure}");

    // ── (b) The TRANSLATED pattern (the fix): dormant, so every marker is
    //        accepted and the engine survives.
    let (patterns, trigger_tokens) =
        crate::applications::llm_server::engine::sampling::translate_triggers(triggers);
    let pattern_refs: Vec<&str> = patterns.iter().map(String::as_str).collect();
    let mut translated = LlamaSampler::grammar_lazy_patterns(
        &model,
        &grammar,
        "root",
        &pattern_refs,
        &trigger_tokens,
    );
    for token in &marker_tokens {
        translated.try_accept(*token).unwrap_or_else(|error| {
            panic!("the TRANSLATED trigger must stay dormant on a control marker: {error}")
        });
    }
    eprintln!(
        "ST-4 F1 FIXED (translated pattern {:?}): {} control-marker tokens accepted, no failure",
        patterns,
        marker_tokens.len()
    );
}

// ── LIVE: R-19.5 typed failure ──────────────────────────────────────────────

/// R-19.5 REQUIRED ARTIFACT: a session-construction failure surfaces the TYPED
/// code, never a silent non-speculative continue and never a bare library string
/// as the primary copy.
///
/// The induction is a real one, not a mock: the pinned TARGET model's
/// architecture is `gemma4` (no `nextn_predict_layers`), so asking llama.cpp for
/// an `Mtp` context over it is refused at construction
/// (`llama-context.cpp`, "context type MTP requested but model doesn't contain
/// MTP layers"). That is exactly the shape of a session that cannot be built.
#[test]
fn a_session_that_cannot_be_built_fails_with_the_typed_mtp_code() {
    let Some((backend, model, _draft_model)) = load_models_or_skip() else {
        return;
    };
    let settings = SamplingSettings::default();

    // A TARGET context from the main model (proving the model is loaded and
    // healthy), then an Mtp context over that same model: the pinned target has
    // no MTP heads, so the second is refused.
    let target = create_target_context(&backend, &model, &settings)
        .expect("the target context must be creatable");
    assert!(
        target.n_ctx() > 0,
        "the target context must be a real allocation"
    );
    let refusal = model.new_context(&backend, draft_context_params(&settings));
    assert!(
        refusal.is_err(),
        "the pinned target model has no MTP heads, so an Mtp context over it must be refused"
    );

    // The defect can never be a silent continue: the refusal has no successful
    // branch in the speculative generator — it propagates as the typed
    // MtpInitFailed from `create_draft_context` / `open_session`.
    let error = refusal.err().map(|error| error.to_string());
    eprintln!(
        "ST-4 TYPED FAILURE: Mtp context over the non-MTP target refused: {:?}",
        error
    );

    // The typed mapping itself: a draft-context construction failure maps to
    // `MtpInitFailed` with a curated primary copy.
    let (code, detail) = mtp_failure_for_test(
        "create its draft context",
        error.as_deref().unwrap_or("unknown"),
    );
    assert_eq!(
        code,
        CompanionEngineErrorCode::MtpInitFailed,
        "the failure MUST be the subsystem's typed code"
    );
    assert_eq!(
        code.detail(),
        CompanionEngineErrorCode::MtpInitFailed.detail(),
        "the curated detail is the code's own, never a raw library string"
    );
    assert!(
        detail.starts_with("the speculative draft model could not create its draft context:"),
        "detail: {detail}"
    );
}

/// R-19.5, RESTATED over the REQUIRED property (Spec #3281, ST-5) — and run
/// WITHOUT model files, so the inverted pin always EXECUTES.
///
/// The pin this replaces BANNED the token `non_speculative` from `mtp.rs`, which
/// was the right shape while no plain path existed. The design now REQUIRES that
/// path (AC-5 selects it when the evidence does), so an absence pin there would be
/// green on the defect and red on the fix (G-526). It is INVERTED — never
/// deleted — over the two properties that must hold instead:
///
///   1. the plain generator EXISTS behind the ONE policy resolver, selected by a
///      VALUE (`DecodePath`) and never by a failure; and
///   2. the SPECULATIVE path still cannot be reached without a draft context:
///      `create_draft_context` → `open_session`, in that order, each
///      `?`-propagating, with no `.ok()` between them — and the speculative
///      generator never CALLS the plain generator, so no failure site can route
///      into it.
///
/// The scan universe for (2) is the generator's OWN BODY, brace-matched by
/// [`function_body`] — not "the signature to end of file", where a doc comment
/// naming the plain generator would redden the pin on prose instead of a call.
///
/// The non-vacuity guard runs FIRST: both sources must be present and
/// non-trivial, so a zero-population scan cannot satisfy the inverted form; the
/// extracted body is then checked non-trivial too, and the absence assertion
/// carries a reddening control.
#[test]
fn the_decode_path_is_policy_selected_and_the_speculative_construction_still_propagates() {
    let source = include_str!("mtp.rs");
    let decode_source = include_str!("decode_path.rs");
    assert!(
        source.len() > 1_000 && decode_source.len() > 1_000,
        "the scan universe must be the real sources, not empty ones \
         (mtp.rs {} bytes, decode_path.rs {} bytes)",
        source.len(),
        decode_source.len()
    );

    // (1) The plain path exists, is a named generator, and is reached through the
    //     ONE dispatcher from the policy value.
    assert!(
        decode_source.contains("pub enum DecodePath"),
        "the plain decode path must exist as a selectable policy value"
    );
    assert!(
        decode_source.contains("pub fn generate_plain"),
        "the plain generator must exist"
    );
    assert!(
        decode_source.contains("pub fn generate_turn")
            && decode_source.contains("config.decode_path()"),
        "the dispatcher must select the path from the resolved configuration"
    );
    // (2) The speculative path keeps its construction order and its `?`s.
    //
    // The scan universe is the generator's OWN BODY (`function_body` is
    // brace-matched), never "from the signature to end of file": the file carries
    // doc comments that NAME the plain generator, and a scan to EOF reddened on
    // prose instead of on a call (G-468 — name the call, assert the property).
    let generator = function_body(source, "pub fn generate_speculative_with");
    // NON-VACUITY: the extracted slice must be a real body and carry BOTH
    // construction sites, so an extraction that grabbed the wrong range cannot
    // pass by scanning nothing.
    assert!(
        generator.len() > 500,
        "the extracted generator body must be the real body, not a stray slice \
         ({} bytes)",
        generator.len()
    );
    let create = generator
        .find("create_draft_context(backend, draft_model, &target, settings)?")
        .expect("the generator body must create the draft context with `?`");
    let session = generator
        .find("open_session_with(&mut target, &mut draft, config)?")
        .expect("the generator body must open the session with `?`");
    assert!(
        create < session,
        "the draft context must be created before the session"
    );
    assert!(
        !generator[create..session].contains(".ok()"),
        "a construction failure must never be swallowed with `.ok()`"
    );
    // The plain generator is never a fallback: the speculative generator never
    // CALLS it, in any branch, so no failure site can route into it.
    assert!(
        !calls_the_plain_generator(generator),
        "the speculative generator must not CALL the plain generator — a failure \
         must never route into it"
    );
    // REDDENING CONTROL (G-520): the same predicate FIRES on a body that calls it,
    // so the absence above is a reading rather than an unreadable zero.
    assert!(
        calls_the_plain_generator(
            "fn injected() { let _ = super::decode_path::generate_plain(); }"
        ),
        "the plain-call predicate must be able to redden"
    );
}

/// AC-5's MODEL-FREE half (Spec #3281 round 3, ST-301 / 1b).
///
/// `sumMtpDraftsProposed == 0` on the plain leg is NECESSARY BUT NOT SUFFICIENT:
/// the plain generator hard-codes its outcome stats to `MtpStats::default()`, so a
/// plain path that still opened and drove a draft session would report 0 as well.
/// This pin proves the stronger property without any model files: the plain
/// generator's own body cannot reach a drafter — none of the four call forms that
/// construct or drive one appears inside `generate_plain`.
///
/// The scan universe is the brace-matched BODY ([`function_body`]), never
/// "signature to end of file": the file's own doc prose names the drafter, and a
/// scan to EOF would redden on prose instead of on a call (G-468).
#[test]
fn the_plain_generator_never_constructs_a_draft_session() {
    let source = include_str!("decode_path.rs");
    let body = function_body(source, "pub fn generate_plain");
    // NON-VACUITY FIRST: the extracted slice must be the REAL generator body and
    // must carry the two sites that prove it, so an extraction that grabbed the
    // wrong range cannot pass by scanning nothing.
    assert!(
        body.len() > 1_000,
        "the extracted plain-generator body must be the real body, not a stray \
         slice ({} bytes)",
        body.len()
    );
    assert!(
        body.contains("model.new_context("),
        "the plain generator's target-context construction must be inside the \
         extracted body"
    );
    assert!(
        body.contains("MtpStats::default()"),
        "the plain generator's zeroed outcome stats must be inside the extracted body"
    );
    // THE PROPERTY: the plain body never reaches a drafter.
    if let Some(form) = constructs_a_draft_session(body) {
        panic!(
            "the plain generator must never reach a drafter, but its body calls \
             `{form}` — the plain path is only non-speculative if it cannot \
             construct or drive a draft session"
        );
    }
    // REDDENING CONTROL (G-520): the same predicate FIRES on an injected call, so
    // the absence above is a reading rather than an unreadable zero.
    assert_eq!(
        constructs_a_draft_session(
            "fn injected() { let s = create_draft_context(b, m, &t, settings)?; }"
        ),
        Some("create_draft_context("),
        "the drafter predicate must be able to redden on a real draft call"
    );
}

/// The four call forms in this engine that construct or drive a drafter. A plain
/// generator that contains any of them is speculative in substance even if its
/// stats read zero.
fn constructs_a_draft_session(body: &str) -> Option<&'static str> {
    const DRAFT_CALL_FORMS: [&str; 4] = [
        "create_draft_context(",
        "open_session_with(",
        "draft_context_mut(",
        ".draft(",
    ];
    DRAFT_CALL_FORMS.iter().copied().find(|form| body.contains(*form))
}

/// The MTP-counter ORDERING pin (Spec #3281 round 3, ST-301 / 1c).
///
/// The channel CLOSE is the consumer's settle signal: the score runner drains the
/// event channel and only THEN reads the published counters. So the chat arm must
/// publish this turn's counters BEFORE it releases the clone — otherwise the
/// consumer's post-close read races a slot write that has not happened yet and
/// every per-fixture delta reads 0 (the round-2 defect this pin exists for).
///
/// The scan universe is the ARM ([`function_body`] over the arm's own braces),
/// never the file: the `OneShot` arm publishes too, so a file-wide `find` would
/// silently pass on the wrong one (G-468).
#[test]
fn the_chat_arm_publishes_its_counters_before_the_turn_settles() {
    let source = include_str!("thread.rs");
    // NON-VACUITY: the source must be the real engine thread, and the extracted
    // slice must be the whole chat arm rather than a stray sub-block.
    assert!(
        source.len() > 10_000,
        "the scan universe must be the real engine thread source ({} bytes)",
        source.len()
    );
    let arm = function_body(source, "EngineCommand::Chat(request) => {");
    assert!(
        arm.len() > 500,
        "the extracted chat arm must be the real arm, not a stray slice ({} bytes)",
        arm.len()
    );
    assert!(
        arm.contains("publish(&slot, engine.snapshot());"),
        "the chat arm must publish this turn's snapshot"
    );
    assert!(
        arm.contains("drop(events);"),
        "the chat arm must release its clone so the consumer's channel closes"
    );
    assert!(
        publishes_before_closing(arm),
        "the chat arm must publish this turn's counters BEFORE it closes the \
         channel — the close IS the consumer's settle signal"
    );
    // REDDENING CONTROL (G-520): the same predicate returns FALSE when the two
    // statements are swapped, so the ordering above is a computed reading.
    assert!(
        !publishes_before_closing(
            "carried_mtp = engine.mtp_stats;\n drop(events);\n publish(&slot, engine.snapshot());"
        ),
        "the publish-before-close predicate must be able to redden on the \
         pre-fix ordering"
    );
}

/// Whether `publish(&slot, engine.snapshot());` precedes `drop(events);` in the
/// given arm body. A missing statement is not a pass.
fn publishes_before_closing(arm: &str) -> bool {
    match (
        arm.find("publish(&slot, engine.snapshot());"),
        arm.find("drop(events);"),
    ) {
        (Some(publish), Some(close)) => publish < close,
        _ => false,
    }
}

/// Extract the BRACE-MATCHED body of the function whose signature starts with
/// `signature`, so a source pin scans the function itself and nothing after it.
///
/// Braces inside string literals and line comments are not structure; the
/// scanner skips them (a comment naming a symbol must never decide a pin — the
/// defect this helper removes).
fn function_body<'source>(source: &'source str, signature: &str) -> &'source str {
    let start = source
        .find(signature)
        .unwrap_or_else(|| panic!("the function `{signature}` must exist"));
    let open = source[start..]
        .find('{')
        .map(|offset| start + offset)
        .unwrap_or_else(|| panic!("the function `{signature}` must have a body"));
    let bytes = source.as_bytes();
    let mut depth = 0usize;
    let mut index = open;
    let mut in_string = false;
    let mut escaped = false;
    while index < bytes.len() {
        let byte = bytes[index];
        if in_string {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                in_string = false;
            }
        } else if byte == b'/' && index + 1 < bytes.len() && bytes[index + 1] == b'/' {
            while index < bytes.len() && bytes[index] != b'\n' {
                index += 1;
            }
            continue;
        } else if byte == b'"' {
            in_string = true;
        } else if byte == b'{' {
            depth += 1;
        } else if byte == b'}' {
            depth = depth
                .checked_sub(1)
                .unwrap_or_else(|| panic!("the function `{signature}` has an unbalanced body"));
            if depth == 0 {
                return &source[open..=index];
            }
        }
        index += 1;
    }
    panic!("the function `{signature}` has an unbalanced body");
}

/// The property the speculative path must hold: it never CALLS the plain
/// generator (a textual mention in a doc comment is not a call).
fn calls_the_plain_generator(body: &str) -> bool {
    body.contains("generate_plain(")
}

/// A model that is present but is not the pinned drafter surfaces the typed code
/// — the missing-file classification path (R-19.5's neighbour: an absent draft
/// file never degrades to a text-only turn).
#[test]
fn a_missing_draft_file_is_the_typed_mtp_code() {
    let dir = tempfile::tempdir().expect("tempdir");
    let manifest = default_manifest();
    let error = paths::resolve_for_app(dir.path(), &manifest)
        .expect_err("an empty models dir must refuse every manifest file");
    // The main model is first in the manifest, so the classification is the
    // main-model code; the draft's own classification is pinned by name below.
    assert_eq!(error.0, CompanionEngineErrorCode::ModelMissing);
    assert_eq!(
        CompanionEngineErrorCode::for_missing_file("mtp"),
        CompanionEngineErrorCode::MtpInitFailed,
        "a missing draft file is the MTP subsystem's typed code"
    );
}


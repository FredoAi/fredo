//! Sampling chain and context defaults for the in-process engine (Spec #3141,
//! ST-1 values + ST-2 chain).
//!
//! The VALUES are the reference generation parameters the retired launch config
//! shipped (`config.rs:101-134`), preserved **byte for byte** so the migration
//! cannot silently change generation behaviour. The retired config passed them to
//! `llama-server` as argv (`--temp 1.0 --top-p 0.95 --top-k 64 --ctx-size 131072
//! --threads 6 --threads-batch 12 --parallel 1`); in-process the engine builds
//! the sampler chain from the same values with the crate's `LlamaSampler`.
//!
//! ## The chain (ST-2)
//!
//! The retired server's default chain order is temperature → top-k → top-p →
//! distribution, which is exactly what [`build_sampler`] constructs. `--top-k 64`
//! and `--top-p 0.95` are the two truncators the reference config pins, and
//! `--temp 1.0` is neutral (no rescaling). The distribution sampler carries an
//! explicit seed so a turn is reproducible in tests; production passes a fresh
//! seed per turn.
//!
//! A grammar, when present, is PREPENDED to the chain so it masks the candidate
//! logits before truncation — the ordering the server used.
//!
//! ## Lazy-grammar triggers are TRANSLATED, never passed raw (Spec #3141 fix F1)
//!
//! [`translate_triggers`] is the ONE mapping from the template's
//! [`GrammarTrigger`] list to the `(patterns, tokens)` pair the sampler's lazy
//! constructor takes. It mirrors the crate's own
//! `ChatParams::sampler_triggers` (`llama-cpp-4/src/chat.rs`), which in turn
//! mirrors llama.cpp's `common/sampling.cpp`:
//!
//! * `word` ⇒ the literal **regex-escaped** (a raw `<|tool_call>` is a regex
//!   meaning `<` **or** `tool_call>` — it would fire the grammar on any `<`);
//! * `pattern` ⇒ passed through unchanged (it IS a regex);
//! * `pattern_full` ⇒ anchored with `^` / `$`;
//! * `token` ⇒ becomes a trigger TOKEN, not a pattern.
//!
//! Handing the raw `value` to `grammar_lazy_patterns` was the engine-thread panic
//! (`Unexpected empty grammar stack after accepting piece: <turn|>`): the lazy
//! tool grammar engaged on Gemma4's `<|channel>` marker and emptied its stack.

use llama_cpp_4::chat::GrammarTrigger;
use llama_cpp_4::model::LlamaModel;
use llama_cpp_4::sampling::LlamaSampler;
use llama_cpp_4::token::LlamaToken;

use super::CompanionEngineErrorCode;

/// Reference sampling + context defaults (the retired `--temp 1.0 --top-p 0.95
/// --top-k 64 --ctx-size 131072 --threads 6 --threads-batch 12 --parallel 1` set).
///
/// The KV cache TYPE is deliberately NOT one of these defaults (Spec #3237): the
/// shipped cache is the binding's own `F16/F16`, and the only way to vary it is
/// the TEST-ONLY lever in [`super::thread::COMPANION_TEST_KV_CACHE_ENV`], so a cache
/// choice can never be persisted as a setting or rendered as one.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SamplingSettings {
    /// Sampling temperature (`--temp`).
    pub temp: f32,
    /// Nucleus sampling probability (`--top-p`).
    pub top_p: f32,
    /// Top-k sampling cutoff (`--top-k`).
    pub top_k: u32,
    /// Context size in tokens (`--ctx-size`).
    ///
    /// This is the window at which a cache change must be measured: every
    /// quantized-KV-cache candidate is created at exactly this size (Spec #3237).
    pub ctx_size: u32,
    /// Generation threads (`--threads`).
    pub threads: i32,
    /// Batch threads (`--threads-batch`).
    pub threads_batch: i32,
    /// The per-turn completion budget (`max_tokens: 1024` on every retired body).
    pub max_tokens: u32,
}

impl Default for SamplingSettings {
    /// The reference set — identical to the retired launch-config defaults.
    fn default() -> Self {
        Self {
            temp: 1.0,
            top_p: 0.95,
            top_k: 64,
            ctx_size: 131_072,
            threads: 6,
            threads_batch: 12,
            max_tokens: 1024,
        }
    }
}

/// The chain truncators the reference config pins, in the order the retired
/// server applied them (temperature, then top-k, then top-p, then distribution).
///
/// Declared as data so the pure pin below can assert the ORDER without loading a
/// model — a reordering silently changes which candidates survive and must never
/// happen unnoticed. `truncators` is DRIVEN BY this array, so the constructed
/// chain cannot drift from it: the tokens here are the ONLY place the order is
/// spelled out, and `the_built_truncator_chain_is_the_declared_order` pins the
/// built members' names as a second, independently-worded literal.
pub const SAMPLER_CHAIN_ORDER: [&str; 4] = ["temp", "top_k", "top_p", "dist"];

/// The reference sampling temperature (`--temp`), transcribed INDEPENDENTLY of
/// [`SamplingSettings::default`] so a one-sided edit reddens the pin below.
///
/// This is the set a scored run asserts before it starts an engine: the spike
/// behind `the_built_truncator_chain_is_the_declared_order` may only ever move
/// the ORDER, so the values are re-stated here and compared at run time rather
/// than read back from the type that a drift would have edited.
pub const REFERENCE_TEMP: f32 = 1.0;
/// The reference nucleus probability (`--top-p`).
pub const REFERENCE_TOP_P: f32 = 0.95;
/// The reference top-k cutoff (`--top-k`).
pub const REFERENCE_TOP_K: u32 = 64;
/// The reference context size (`--ctx-size`).
pub const REFERENCE_CTX: u32 = 131_072;

/// The distribution seed the pure unit pins use.
///
/// Production passes a fresh seed per turn; a fixed seed exists so a test turn is
/// reproducible.
pub const DEFAULT_SEED: u32 = 0;

/// The grammar a turn is decoded under, with the laziness the template declared.
#[derive(Debug, Clone)]
pub enum GrammarSpec<'a> {
    /// An always-active grammar (a `response_format` schema, or a non-lazy tool
    /// grammar).
    Strict(&'a str),
    /// A lazy grammar: dormant until one of `triggers` matches, then enforced.
    ///
    /// The triggers are the crate's TYPED [`GrammarTrigger`] values, not strings:
    /// only this module may translate them into sampler patterns (see
    /// [`translate_triggers`]), so no caller can hand the sampler a raw literal
    /// by mistake.
    Lazy {
        /// The GBNF grammar text.
        grammar: &'a str,
        /// The template's own typed triggers.
        triggers: &'a [GrammarTrigger],
    },
}

/// Escape the characters the sampler's regex engine treats as special, exactly
/// as the crate's `ChatParams::sampler_triggers` and llama.cpp's `regex_escape`
/// do.
///
/// A `word` trigger is a LITERAL: the pinned Gemma4 trigger is `<|tool_call>`,
/// and passing it to the sampler unescaped makes it a regex meaning
/// `<` OR `tool_call>`.
fn regex_escape(value: &str) -> String {
    const SPECIAL: &[char] = &[
        '.', '^', '$', '|', '(', ')', '*', '+', '?', '[', ']', '{', '}', '\\',
    ];
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        if SPECIAL.contains(&c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Anchor a `pattern_full` trigger with `^` / `$` unless it already is.
///
/// An empty pattern becomes `^$` (matching only the empty string) rather than
/// `^^$$`, mirroring the crate and llama.cpp.
fn anchor_pattern(pattern: &str) -> String {
    if pattern.is_empty() {
        return "^$".to_owned();
    }
    let mut out = String::with_capacity(pattern.len() + 2);
    if !pattern.starts_with('^') {
        out.push('^');
    }
    out.push_str(pattern);
    if !pattern.ends_with('$') {
        out.push('$');
    }
    out
}

/// Translate the template's typed triggers into the `(patterns, tokens)` pair
/// [`LlamaSampler::grammar_lazy_patterns`] takes.
///
/// This is the ONE translation the engine uses — [`build_sampler`] and the
/// speculative loop both consume it (NFR-6), so the two paths cannot disagree
/// about what a trigger means. The rules are those of the crate's
/// `ChatParams::sampler_triggers` and llama.cpp's `common/sampling.cpp`:
///
/// * `word` ⇒ [`regex_escape`]d literal;
/// * `pattern` ⇒ unchanged (already a regex);
/// * `pattern_full` ⇒ [`anchor_pattern`];
/// * `token` ⇒ a trigger token (`trigger.token`), never a pattern;
/// * an unknown kind ⇒ dropped (the grammar then simply stays dormant for it),
///   exactly as the crate documents — guessing would be worse than not arming.
pub fn translate_triggers(triggers: &[GrammarTrigger]) -> (Vec<String>, Vec<LlamaToken>) {
    let mut patterns = Vec::new();
    let mut tokens = Vec::new();
    for trigger in triggers {
        match trigger.kind.as_str() {
            "word" => patterns.push(regex_escape(&trigger.value)),
            "pattern" => patterns.push(trigger.value.clone()),
            "pattern_full" => patterns.push(anchor_pattern(&trigger.value)),
            "token" if trigger.token >= 0 => tokens.push(LlamaToken(trigger.token)),
            _ => {}
        }
    }
    (patterns, tokens)
}

/// Build the sampler chain from the reference settings.
///
/// `grammar` masks the candidate logits before truncation when present; it is the
/// tool-call grammar or the `response_format` grammar from
/// [`super::chat_format::AppliedChatFormat::active_grammar`].
///
/// A LAZY grammar is built with its trigger patterns so reasoning/prose flows
/// unconstrained until the pattern fires (the crate's documented behaviour, and
/// the pinned Gemma4 template declares `lazy = true`).
///
/// The chain order is [`SAMPLER_CHAIN_ORDER`]: an optional grammar first, then
/// temp → top-k → top-p → dist. Every truncator is emitted even when its value is
/// the neutral default, so the shipped chain shape never depends on the values.
///
/// # Errors
///
/// A grammar the sampler cannot build (an interior NUL, or GBNF llama.cpp
/// rejects) is a typed [`CompanionEngineErrorCode::ContextCreateFailed`] with
/// curated copy — never a thread-killing panic. The grammar arrives from a
/// request (a `response_format` schema or the model's own template), so a
/// rejection is bad INPUT, not a broken invariant.
pub fn build_sampler(
    model: &LlamaModel,
    settings: &SamplingSettings,
    grammar: Option<GrammarSpec<'_>>,
    seed: u32,
) -> Result<LlamaSampler, (CompanionEngineErrorCode, String)> {
    tracing::debug!(
        target: "fredo::llm_server",
        chain = ?SAMPLER_CHAIN_ORDER,
        temp = settings.temp,
        top_k = settings.top_k,
        top_p = settings.top_p,
        grammar = grammar.is_some(),
        "companion sampler chain"
    );

    let grammar_sampler = match grammar {
        // The `LlamaSampler` constructor takes the model so the grammar can be
        // tokenised against the loaded vocabulary. The `try_` variants are used
        // throughout: a rejected grammar is recoverable input, never a panic.
        Some(GrammarSpec::Strict(grammar)) => Some(
            LlamaSampler::try_grammar(model, grammar, "root")
                .map_err(|error| sampler_failure("build the reply grammar", error))?,
        ),
        Some(GrammarSpec::Lazy { grammar, triggers }) => {
            // The translation is the ONE rule ([`translate_triggers`]): a `word`
            // trigger is a literal and is regex-escaped, so the pinned
            // `<|tool_call>` cannot fire the grammar on an arbitrary `<`.
            let (patterns, trigger_tokens) = translate_triggers(triggers);
            let pattern_refs: Vec<&str> = patterns.iter().map(String::as_str).collect();
            Some(
                LlamaSampler::try_grammar_lazy_patterns(
                    model,
                    grammar,
                    "root",
                    &pattern_refs,
                    &trigger_tokens,
                )
                .map_err(|error| sampler_failure("build the tool-call grammar", error))?,
            )
        }
        None => None,
    };

    let truncators = truncators(settings, seed)
        .map_err(|step| sampler_failure("build the sampler chain", step))?;

    Ok(assemble(grammar_sampler, truncators))
}

/// ONE truncator member for a single [`SAMPLER_CHAIN_ORDER`] token.
///
/// Model-free: every member this builds takes its parameters only, so a unit pin
/// can construct and read the chain without loading a model. `None` means the
/// token is not one this builder knows — the caller REPORTS that (a chain built
/// one member short would silently change which candidates survive).
fn truncator_for(step: &str, settings: &SamplingSettings, seed: u32) -> Option<LlamaSampler> {
    match step {
        "temp" => Some(LlamaSampler::temp(settings.temp)),
        "top_k" => Some(LlamaSampler::top_k(
            i32::try_from(settings.top_k).unwrap_or(i32::MAX),
        )),
        "top_p" => Some(LlamaSampler::top_p(settings.top_p, 1)),
        "dist" => Some(LlamaSampler::dist(seed)),
        _ => None,
    }
}

/// Build the truncator members in [`SAMPLER_CHAIN_ORDER`] order.
///
/// The order is realised HERE and nowhere else: one member per token of the
/// constant, in the constant's order, so an edit to the constant alone cannot
/// leave a construction that disagrees with it. An unknown token is an error
/// naming the token — never a shorter chain.
fn truncators(
    settings: &SamplingSettings,
    seed: u32,
) -> Result<Vec<LlamaSampler>, String> {
    SAMPLER_CHAIN_ORDER
        .iter()
        .map(|step| {
            truncator_for(step, settings, seed)
                .ok_or_else(|| format!("unknown sampler chain step `{step}`"))
        })
        .collect()
}

/// Assemble the final chain: the grammar (when present) PREPENDED to the
/// truncators, so it masks the candidate logits before truncation.
///
/// Split out from [`build_sampler`] so a unit pin can hold an ASSEMBLED chain
/// with no grammar (`None`) and still read its shape; the grammar arm is the
/// server's ordering and is never appended.
fn assemble(grammar: Option<LlamaSampler>, truncators: Vec<LlamaSampler>) -> LlamaSampler {
    match grammar {
        // The grammar is PREPENDED so it masks candidates before truncation.
        Some(grammar) => LlamaSampler::chain_simple(
            std::iter::once(grammar)
                .chain(truncators)
                .collect::<Vec<_>>(),
        ),
        None => LlamaSampler::chain_simple(truncators),
    }
}

/// Why `settings` is not the reference set, or `None` when it is.
///
/// The returned detail STARTS with the offending field's name and carries both
/// values, so a caller can print it verbatim and the reader sees which of the
/// four pinned values moved. `None` is the only value that means "the reference
/// set" — a mutating control (`top_k: 64 → 32`) must return `Some`.
pub fn reference_values_mismatch(settings: &SamplingSettings) -> Option<String> {
    if settings.temp != REFERENCE_TEMP {
        return Some(format!(
            "temp: observed {}, reference {REFERENCE_TEMP}",
            settings.temp
        ));
    }
    if settings.top_p != REFERENCE_TOP_P {
        return Some(format!(
            "top_p: observed {}, reference {REFERENCE_TOP_P}",
            settings.top_p
        ));
    }
    if settings.top_k != REFERENCE_TOP_K {
        return Some(format!(
            "top_k: observed {}, reference {REFERENCE_TOP_K}",
            settings.top_k
        ));
    }
    if settings.ctx_size != REFERENCE_CTX {
        return Some(format!(
            "ctx: observed {}, reference {REFERENCE_CTX}",
            settings.ctx_size
        ));
    }
    None
}

/// A curated detail for a sampler-construction failure.
///
/// The typed code is [`CompanionEngineErrorCode::ContextCreateFailed`] — the
/// engine's "a context/sampler could not be built" code — while `what` says
/// which step failed, so the primary copy is curated and the library string is
/// only the tail (NFR-5).
fn sampler_failure(
    what: &str,
    error: impl std::fmt::Display,
) -> (CompanionEngineErrorCode, String) {
    (
        CompanionEngineErrorCode::ContextCreateFailed,
        format!(
            "the companion could not {what}: {error}. Restart Fredo and try again."
        ),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The reference set must not drift from the retired launch config — this is
    /// the `to_args` parity anchor in value form.
    #[test]
    fn defaults_match_the_retired_launch_config() {
        let settings = SamplingSettings::default();
        assert_eq!(settings.temp, 1.0);
        assert_eq!(settings.top_p, 0.95);
        assert_eq!(settings.top_k, 64);
        assert_eq!(settings.ctx_size, 131_072);
        assert_eq!(settings.threads, 6);
        assert_eq!(settings.threads_batch, 12);
        // `--parallel 1` is expressed as the single-generation engine (NFR-2),
        // and `max_tokens: 1024` was on every retired request body.
        assert_eq!(settings.max_tokens, 1024);
    }

    /// The chain order is the retired server's: temp → top-k → top-p → dist.
    #[test]
    fn the_sampler_chain_order_matches_the_retired_server() {
        assert_eq!(SAMPLER_CHAIN_ORDER, ["temp", "top_k", "top_p", "dist"]);
    }

    // ── AC4 (Spec #3238): the BUILT chain is what is pinned ───────────────────

    /// The declared chain in llama.cpp's NAME spelling — deliberately NOT the
    /// constant's token spelling.
    ///
    /// `sampling.rs`'s tokens are `temp`/`top_k`/`top_p`/`dist`; the samplers
    /// llama.cpp actually builds are named `?temp` (`temp(1.0)` is its IDENTITY
    /// sampler, carrying the `?` prefix — `llama-sampler.cpp`), `top-k`, `top-p`
    /// and `dist`. Asserting the token spelling here would be a permanently-red
    /// pin, and asserting the constant would restate the very value it must
    /// guard.
    const DECLARED_TRUNCATOR_NAMES: [&str; 4] = ["?temp", "top-k", "top-p", "dist"];

    /// The names of `members`, in chain order, as llama.cpp reports them.
    fn member_names(members: &[LlamaSampler]) -> Vec<String> {
        members.iter().map(LlamaSampler::name).collect()
    }

    /// The ONE order assertion, shared by the pin and its mutation control: the
    /// members must BE the declared chain, in the declared order.
    fn assert_declared_order(members: &[LlamaSampler]) -> Result<(), String> {
        let names = member_names(members);
        let declared: Vec<String> = DECLARED_TRUNCATOR_NAMES
            .iter()
            .map(|name| (*name).to_string())
            .collect();
        if names == declared {
            Ok(())
        } else {
            Err(format!(
                "the built truncator chain is {names:?}, but the declared order is {declared:?}"
            ))
        }
    }

    /// AC4's pin: what ships is the BUILT chain, not the constant.
    ///
    /// Before this pin the only assertion compared the const ARRAY, so swapping
    /// the two construction lines changed generation behaviour with every test
    /// green. The construction is now DRIVEN BY the constant (so it cannot drift
    /// from it), and this pin reads the sampler objects the builder actually
    /// hands to the chain, so a construction swap reddens it.
    #[test]
    fn the_built_truncator_chain_is_the_declared_order() {
        let settings = SamplingSettings::default();

        // (i) the MEMBERS, in order — read from the samplers themselves.
        let members = truncators(&settings, DEFAULT_SEED).expect("every declared step builds");
        assert_eq!(
            members.len(),
            SAMPLER_CHAIN_ORDER.len(),
            "one member per declared step, never a silently shorter chain"
        );
        assert_declared_order(&members).unwrap_or_else(|detail| panic!("{detail}"));

        // (ii) an ASSEMBLED chain (grammar absent) holds exactly those members.
        let assembled = assemble(
            None,
            truncators(&settings, DEFAULT_SEED).expect("every declared step builds"),
        );
        assert_eq!(
            assembled.chain_n(),
            i32::try_from(SAMPLER_CHAIN_ORDER.len()).expect("four fits in i32"),
            "the assembled chain must hold one member per declared step"
        );

        // (iii) MUTATION CONTROL: the same assertion must REJECT the arm-B swap.
        let mut reordered = truncators(&settings, DEFAULT_SEED).expect("every declared step builds");
        reordered.swap(1, 2); // top_k and top_p exchange places
        assert!(
            assert_declared_order(&reordered).is_err(),
            "the assertion must redden on a reordered chain — a pin that accepts the \
             swapped order reads nothing"
        );
    }

    /// The reference consts are an INDEPENDENT transcription of the reference
    /// set: a one-sided edit to either side reddens this.
    #[test]
    fn the_reference_constants_equal_the_default_settings() {
        let settings = SamplingSettings::default();
        assert_eq!(settings.temp, REFERENCE_TEMP);
        assert_eq!(settings.top_p, REFERENCE_TOP_P);
        assert_eq!(settings.top_k, REFERENCE_TOP_K);
        assert_eq!(settings.ctx_size, REFERENCE_CTX);
        assert!(
            reference_values_mismatch(&settings).is_none(),
            "the reference set must report no mismatch, else the run refuses on a clean tree"
        );
    }

    /// The drift detector's non-vacuity control: every pinned value, when moved,
    /// is REPORTED by name with both values — a detector that always said `None`
    /// would let a value change ride along with an order experiment.
    #[test]
    fn reference_values_mismatch_names_the_drifted_field() {
        let reference = SamplingSettings::default();
        let cases = [
            (
                SamplingSettings {
                    temp: 0.5,
                    ..reference
                },
                "temp",
            ),
            (
                SamplingSettings {
                    top_p: 0.90,
                    ..reference
                },
                "top_p",
            ),
            (
                SamplingSettings {
                    top_k: 32,
                    ..reference
                },
                "top_k",
            ),
            (
                SamplingSettings {
                    ctx_size: 4096,
                    ..reference
                },
                "ctx",
            ),
        ];
        for (mutated, field) in cases {
            let mismatch = reference_values_mismatch(&mutated)
                .unwrap_or_else(|| panic!("a mutated `{field}` must be reported"));
            assert!(
                mismatch.starts_with(field),
                "the mismatch must NAME the field `{field}`: {mismatch}"
            );
            assert!(
                mismatch.contains("observed"),
                "the mismatch must carry both values: {mismatch}"
            );
        }
    }

    /// `top_k` is widened into the crate's `i32` without a lossy narrowing for
    /// any realistic setting, and an out-of-range value saturates.
    #[test]
    fn a_large_top_k_saturates_instead_of_wrapping() {
        let settings = SamplingSettings {
            top_k: u32::MAX,
            ..SamplingSettings::default()
        };
        assert_eq!(
            i32::try_from(settings.top_k).unwrap_or(i32::MAX),
            i32::MAX,
            "an out-of-range top_k must saturate, never wrap negative"
        );
        assert_eq!(i32::try_from(64u32).unwrap_or(i32::MAX), 64);
    }

    // ── F1: the lazy-grammar trigger translation (the panic's root cause) ────

    fn word(value: &str) -> GrammarTrigger {
        GrammarTrigger {
            kind: "word".to_string(),
            value: value.to_string(),
            token: -1,
        }
    }

    fn pattern(kind: &str, value: &str) -> GrammarTrigger {
        GrammarTrigger {
            kind: kind.to_string(),
            value: value.to_string(),
            token: -1,
        }
    }

    fn token_trigger(id: i32) -> GrammarTrigger {
        GrammarTrigger {
            kind: "token".to_string(),
            value: String::new(),
            token: id,
        }
    }

    /// THE regression pin for the engine-thread panic: the pinned Gemma4 trigger
    /// is the LITERAL `<|tool_call>`, and a raw literal is a regex that matches
    /// `<` OR `tool_call>` — it fires the lazy grammar on the model's first
    /// `<|channel>` marker and empties the grammar stack.
    ///
    /// The translation must ESCAPE it so the pattern can only match the literal
    /// sequence. Both halves are asserted: the emitted pattern is escaped, and
    /// the raw literal is provably NOT what was emitted.
    #[test]
    fn a_word_trigger_is_regex_escaped_and_never_passed_raw() {
        let raw = "<|tool_call>";
        let (patterns, tokens) = translate_triggers(&[word(raw)]);

        assert_eq!(patterns.len(), 1, "one word trigger ⇒ one pattern");
        assert!(tokens.is_empty(), "a word trigger is a pattern, not a token");
        assert_eq!(
            patterns[0], "<\\|tool_call>",
            "the literal must be regex-escaped exactly as the crate's sampler_triggers does"
        );
        assert_ne!(
            patterns[0], raw,
            "the RAW literal must never reach the sampler — it is a regex meaning \
             `<` OR `tool_call>`"
        );
        // Every regex metacharacter in the value is escaped.
        assert!(!patterns[0].contains("|tool_call>") || patterns[0].contains("\\|"));
    }

    /// The escape set is the crate's: every regex metacharacter is prefixed with
    /// a backslash, and nothing else is touched.
    #[test]
    fn regex_escape_covers_every_metacharacter_and_leaves_the_rest() {
        assert_eq!(regex_escape("a.b"), "a\\.b");
        assert_eq!(regex_escape("(x)+[y]*{z}?"), "\\(x\\)\\+\\[y\\]\\*\\{z\\}\\?");
        assert_eq!(regex_escape("a|b"), "a\\|b");
        assert_eq!(regex_escape("^$"), "\\^\\$");
        assert_eq!(regex_escape("back\\slash"), "back\\\\slash");
        // Plain text and the Gemma4 markers' non-special characters are untouched.
        assert_eq!(regex_escape("tool_call"), "tool_call");
        assert_eq!(regex_escape("<>"), "<>");
    }

    /// `pattern` is already a regex and passes through UNCHANGED; `pattern_full`
    /// is anchored (and never double-anchored).
    #[test]
    fn pattern_kinds_translate_exactly_as_the_crate_does() {
        let (patterns, tokens) =
            translate_triggers(&[pattern("pattern", ">>>?(?!all)")]);
        assert_eq!(patterns, vec![">>>?(?!all)".to_string()]);
        assert!(tokens.is_empty());

        let (anchored, _) = translate_triggers(&[pattern("pattern_full", "to=functions")]);
        assert_eq!(anchored, vec!["^to=functions$".to_string()]);

        let (already, _) = translate_triggers(&[pattern("pattern_full", "^done$")]);
        assert_eq!(already, vec!["^done$".to_string()], "no double anchoring");

        let (empty, _) = translate_triggers(&[pattern("pattern_full", "")]);
        assert_eq!(empty, vec!["^$".to_string()], "an empty full pattern matches only \"\"");
    }

    /// A `token` trigger becomes a trigger TOKEN, never a pattern — and an
    /// unknown kind is dropped rather than guessed at.
    #[test]
    fn token_triggers_become_tokens_and_unknown_kinds_are_dropped() {
        let (patterns, tokens) = translate_triggers(&[token_trigger(4242)]);
        assert!(patterns.is_empty(), "a token trigger contributes no pattern");
        assert_eq!(tokens, vec![LlamaToken(4242)]);

        let (dropped, no_tokens) = translate_triggers(&[pattern("future_kind", "x")]);
        assert!(dropped.is_empty(), "an unknown kind must not become a regex");
        assert!(no_tokens.is_empty());

        // A `token` trigger with the crate's "-1 = not a token" sentinel is
        // dropped rather than arming on token -1.
        let (sentinel_patterns, sentinel_tokens) = translate_triggers(&[token_trigger(-1)]);
        assert!(sentinel_patterns.is_empty());
        assert!(sentinel_tokens.is_empty());
    }
}

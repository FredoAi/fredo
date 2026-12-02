//! The committed reference launch, machine-checked (Spec #3281, ST-2).
//!
//! AC-1's last clause is *"a test asserts the harness's generated argv matches
//! the committed `.bat` config, so the file cannot rot into prose"*. This module
//! is that test's engine: it parses BOTH committed artifacts —
//! `.opencode/tests/companion/reference-launch.bat` (the human-legible record,
//! transcribed from the maintainer's screenshot) and
//! `.opencode/tests/companion/reference-launch.json` (the machine twin the
//! reference runner consumes) — and answers ONE question: **where is the first
//! difference, in order?**
//!
//! ## Why order-sensitive, and why the model paths are placeholders
//!
//! The two artifacts are not byte-equal by construction: the `.bat` records the
//! E4B paths the reference runtime actually used, while the machine twin carries
//! `{model}` / `{mmproj}` / `{mtp}` placeholders so the SAME argv serves every
//! measured arm (the arms run the pinned E2B bytes — see the design note in the
//! issue's *Normalization* section). So the comparator treats exactly those three
//! tokens as positional wildcards and NOTHING else: a flag, a flag's value, a
//! flag's position and the token count are all compared exactly, and the first
//! difference is named with its index and both values.
//!
//! The placeholder rule cannot hide a mangled record, because the test that uses
//! it ALSO pins the three transcribed E4B paths and the fact that there are
//! exactly three placeholders — so a corrupted path or an extra wildcard reddens
//! [`reference_argv_matches_the_committed_bat`] independently of the comparator.
//!
//! ## What this module deliberately does NOT do
//!
//! It does not "normalise" the flags that legitimately differ from today's
//! in-process engine (`--load-mode none`, `--fit off`, `--reasoning on`, the
//! `--alias`, the executable and `binDir`): those are properties of the reference
//! RUNTIME, recorded exactly as transcribed. The tuning parity test compares only
//! the axes the in-process engine actually has
//! ([`reference_tuning_matches_engine_defaults`]).

use std::path::{Path, PathBuf};

use serde::Deserialize;

/// The committed reference `.bat` (a record of the reference launch).
pub const REFERENCE_BAT_FILE: &str = "reference-launch.bat";

/// The committed machine twin (the argv, the model placeholders, and the
/// reference prompt/nPredict/seed the arms read BEFORE any record exists).
pub const REFERENCE_JSON_FILE: &str = "reference-launch.json";

/// The directory both artifacts live in, relative to the repository root.
pub const REFERENCE_DIR: &str = ".opencode/tests/companion";

/// The three model-path placeholders the machine twin carries, in argv order.
///
/// A token equal to one of these is a positional wildcard in
/// [`argv_mismatch`]; every other token is compared exactly.
pub const MODEL_PLACEHOLDERS: [&str; 3] = ["{model}", "{mmproj}", "{mtp}"];

/// The repository root, resolved from the crate's own manifest directory.
///
/// `CARGO_MANIFEST_DIR` is `<root>/apps/tauri/src-tauri`, so its third ancestor
/// is the root the committed artifacts live under. Reading committed files by a
/// path derived from the build's own manifest directory (never the process CWD)
/// is what makes the pin deterministic under any test runner.
pub fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")))
}

/// The directory the committed reference artifacts live in.
pub fn artifacts_dir() -> PathBuf {
    repo_root().join(REFERENCE_DIR)
}

/// The machine twin, deserialised. Only the fields the engine compares are
/// modelled; the provenance block is the record's, not the runner's.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceLaunch {
    /// The reference runtime's executable (`llama-server.exe`).
    pub executable: String,
    /// The directory the executable is launched from (the b10689 CUDA tree).
    pub bin_dir: String,
    /// The ordered argv (flags, values, and the three model placeholders).
    pub args: Vec<String>,
    /// The fixed reference prompt — ONE committed string for every reference-arm
    /// repeat. Committed HERE, before any run exists, so the record can only ever
    /// echo a prompt a run actually used.
    pub reference_prompt_text: String,
    /// The reference-arm generation budget (`n_predict`).
    pub n_predict: u32,
    /// The reference-arm determinism seed.
    pub seed: u32,
}

impl ReferenceLaunch {
    /// Parse the machine twin.
    pub fn from_json(source: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(source)
    }
}

/// Whether `token` is one of the three model-path placeholders.
pub fn is_model_placeholder(token: &str) -> bool {
    MODEL_PLACEHOLDERS.contains(&token)
}

/// Tokenise a Windows `.bat` command into its ordered tokens.
///
/// The rules are exactly what the committed record needs, no more:
///
/// * a line whose first token is `REM` (case-insensitive) is a comment, as is a
///   `::` or `@`-prefixed line — skipped;
/// * blank lines are skipped;
/// * a line ending in `^` CONTINUES the command (the caret is dropped and the
///   next line's tokens follow);
/// * a double-quoted run is ONE token (a path with spaces stays one token).
///
/// Bare switches are preserved as their own token (`--kv-unified` is a token with
/// no following value), which is what makes the `--spec-draft-n-max` / `--alias`
/// style counter-example detectable.
pub fn tokenize_bat(source: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut command = String::new();

    for raw in source.lines() {
        let line = raw.trim_end();
        let trimmed = line.trim_start();
        if trimmed.is_empty() || is_comment(trimmed) {
            continue;
        }
        let continued = trimmed.ends_with('^');
        let body = if continued {
            trimmed[..trimmed.len() - 1].trim_end()
        } else {
            trimmed
        };
        if !command.is_empty() {
            command.push(' ');
        }
        command.push_str(body);
        if !continued {
            tokens.extend(split_tokens(&command));
            command.clear();
        }
    }
    if !command.trim().is_empty() {
        tokens.extend(split_tokens(&command));
    }
    tokens
}

/// Whether a trimmed line is a `.bat` comment this record may carry.
fn is_comment(trimmed: &str) -> bool {
    let upper = trimmed.to_ascii_uppercase();
    upper == "REM"
        || upper.starts_with("REM ")
        || upper.starts_with("REM\t")
        || trimmed.starts_with("::")
        || trimmed.starts_with('@')
}

/// Split one joined command into whitespace-separated tokens, honouring
/// double-quoted runs.
fn split_tokens(command: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    for character in command.chars() {
        match character {
            '"' => in_quotes = !in_quotes,
            value if value.is_whitespace() && !in_quotes => {
                if !current.is_empty() {
                    tokens.push(std::mem::take(&mut current));
                }
            }
            value => current.push(value),
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

/// The first difference between the committed `.bat` command's ARGUMENT tokens
/// and the machine twin's, or `None` when they agree (order-sensitively).
///
/// `bat_args` is [`tokenize_bat`]'s output AFTER its first token (the executable,
/// whose parity the caller asserts separately against `executable` / `binDir`),
/// and `json_args` is [`ReferenceLaunch::args`]. A difference is reported as a
/// sentence naming the position, both tokens, and — for a length difference — the
/// missing/extra token. Three positional wildcards (the model placeholders) are
/// the ONLY tokens that do not have to be byte-equal.
///
/// This function is pure: every reddening control feeds it a mutated in-memory
/// copy, so the proof that it can fail never depends on editing a committed file.
pub fn argv_mismatch(bat_args: &[String], json_args: &[String]) -> Option<String> {
    let shared = bat_args.len().min(json_args.len());
    for index in 0..shared {
        let bat = &bat_args[index];
        let json = &json_args[index];
        if is_model_placeholder(json) || is_model_placeholder(bat) {
            continue;
        }
        if bat != json {
            return Some(format!(
                "the committed .bat and the machine twin differ at token {index}: \
                 the .bat has `{bat}`, the twin has `{json}`"
            ));
        }
    }
    if bat_args.len() != json_args.len() {
        return if bat_args.len() > json_args.len() {
            Some(format!(
                "the committed .bat carries {} token(s) the machine twin does not, starting at \
                 token {shared}: `{}`",
                bat_args.len() - json_args.len(),
                bat_args[shared]
            ))
        } else {
            Some(format!(
                "the machine twin carries {} token(s) the committed .bat does not, starting at \
                 token {shared}: `{}`",
                json_args.len() - bat_args.len(),
                json_args[shared]
            ))
        };
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::applications::llm_server::engine::mtp::MTP_N_DRAFT_MAX;
    use crate::applications::llm_server::engine::sampling::SamplingSettings;

    /// Read a committed artifact through the crate-relative root, failing loudly
    /// when it is absent (a missing artifact is a RED, never a vacuous pass).
    fn read_artifact(name: &str) -> String {
        let path = artifacts_dir().join(name);
        std::fs::read_to_string(&path)
            .unwrap_or_else(|error| panic!("the committed artifact {} must be readable: {error}", path.display()))
    }

    /// The machine twin as parsed from the committed JSON.
    fn committed_launch() -> ReferenceLaunch {
        ReferenceLaunch::from_json(&read_artifact(REFERENCE_JSON_FILE))
            .expect("the committed machine twin must parse")
    }

    /// The value following `flag` in `tokens`, or `None` when the flag is absent
    /// or is a bare switch.
    fn value_of<'a>(tokens: &'a [String], flag: &str) -> Option<&'a str> {
        let index = tokens.iter().position(|token| token == flag)?;
        tokens.get(index + 1).map(String::as_str)
    }

    /// R-1.1: the committed `.bat` and the committed machine twin are equal,
    /// ORDER-SENSITIVELY, over their whole argv.
    ///
    /// The three model-path placeholders are positional wildcards; the test pins
    /// them independently so the wildcard cannot hide a corrupted record: the
    /// `.bat`'s three path tokens must be the transcribed E4B paths, and there
    /// must be exactly three placeholders in the twin.
    #[test]
    fn reference_argv_matches_the_committed_bat() {
        let bat_tokens = tokenize_bat(&read_artifact(REFERENCE_BAT_FILE));
        let bat_args = &bat_tokens[1..];
        let launch = committed_launch();
        let json_args = &launch.args;

        assert!(
            bat_tokens.len() > 1,
            "the .bat must tokenise to an executable plus flags, got {bat_tokens:?}"
        );
        assert!(
            bat_tokens[0].ends_with(&launch.executable),
            "the .bat's executable token `{}` must end with the twin's `{}`",
            bat_tokens[0],
            launch.executable
        );
        assert!(
            bat_tokens[0].starts_with(&launch.bin_dir),
            "the .bat's executable token `{}` must be inside the twin's binDir `{}`",
            bat_tokens[0],
            launch.bin_dir
        );

        // The wildcard positions are the three transcribed E4B paths, exactly.
        let transcribed_paths = [
            "gguf\\Gemma-4-E4B\\gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf",
            "gguf\\Gemma-4-E4B\\mmproj-BF16.gguf",
            "gguf\\Gemma-4-E4B\\mtp-gemma-4-E4B-it-Q4_0.gguf",
        ];
        for path in transcribed_paths {
            assert!(
                bat_tokens.iter().any(|token| token == path),
                "the .bat must carry the transcribed path `{path}`: {bat_tokens:?}"
            );
        }
        let placeholder_count = json_args
            .iter()
            .filter(|token| is_model_placeholder(token))
            .count();
        assert_eq!(
            placeholder_count,
            MODEL_PLACEHOLDERS.len(),
            "the twin must carry exactly the three declared placeholders: {json_args:?}"
        );

        assert_eq!(
            argv_mismatch(bat_args, json_args),
            None,
            "the committed .bat and the machine twin must agree, order-sensitively"
        );
    }

    /// R-1.1 (the tuning half): every shared tuning axis the `.bat` pins equals
    /// the engine's OWN default, so "flag parity" is machine-checked rather than
    /// claimed in prose.
    ///
    /// Only axes the in-process engine actually has are compared — the
    /// llama-server-only flags (`--fit`, `--load-mode`, `--reasoning`,
    /// `--log-verbosity`, `--alias`, the binary) are properties of the reference
    /// RUNTIME and are recorded, never "normalised" away.
    #[test]
    fn reference_tuning_matches_engine_defaults() {
        let bat_tokens = tokenize_bat(&read_artifact(REFERENCE_BAT_FILE));
        let settings = SamplingSettings::default();

        let bat_draft_depth = value_of(&bat_tokens, "--spec-draft-n-max")
            .expect("the record must carry --spec-draft-n-max");
        assert_eq!(
            bat_draft_depth,
            MTP_N_DRAFT_MAX.to_string(),
            "the reference draft depth must equal the engine's own MTP_N_DRAFT_MAX"
        );
        assert_eq!(
            bat_draft_depth,
            super::super::decode_path::SHIPPED_DRAFT_DEPTH.to_string(),
            "the reference draft depth must equal the COMPILED shipped depth"
        );
        assert_eq!(
            value_of(&bat_tokens, "--threads"),
            Some(settings.threads.to_string().as_str()),
            "the reference generation thread count must equal the engine default"
        );
        assert_eq!(
            value_of(&bat_tokens, "--threads-batch"),
            Some(settings.threads_batch.to_string().as_str()),
            "the reference batch thread count must equal the engine default"
        );
        assert_eq!(
            value_of(&bat_tokens, "--ctx-size"),
            Some(settings.ctx_size.to_string().as_str()),
            "the reference window must equal the engine default"
        );
        assert_eq!(
            value_of(&bat_tokens, "--temp"),
            Some("1.0"),
            "the reference temperature must be the pinned 1.0"
        );
        assert_eq!(settings.temp, 1.0, "the engine default temperature moved");
        assert_eq!(
            value_of(&bat_tokens, "--top-p"),
            Some("0.95"),
            "the reference top-p must be the pinned 0.95"
        );
        assert_eq!(settings.top_p, 0.95, "the engine default top-p moved");
        assert_eq!(
            value_of(&bat_tokens, "--top-k"),
            Some("64"),
            "the reference top-k must be the pinned 64"
        );
        assert_eq!(settings.top_k, 64, "the engine default top-k moved");
        // The reference pins ONE sequence, and `--kv-unified` is the BARE switch
        // the round-3 correction recorded (no value token follows it).
        assert_eq!(value_of(&bat_tokens, "--parallel"), Some("1"));
        let unified = bat_tokens
            .iter()
            .position(|token| token == "--kv-unified")
            .expect("the .bat must carry --kv-unified");
        assert!(
            bat_tokens
                .get(unified + 1)
                .is_some_and(|next| next.starts_with("--")),
            "`--kv-unified` must be the BARE switch (no value token), got {:?}",
            bat_tokens.get(unified + 1)
        );
    }

    /// The comparator's REDDENING control: a value-changed flag is NAMED.
    ///
    /// The mutation is an in-memory copy of the parsed tokens — the committed
    /// files are never edited — so this is a genuine non-vacuity proof that
    /// [`reference_argv_mismatch"] would catch a drifted record.
    #[test]
    fn a_drifted_flag_is_named() {
        let bat_tokens = tokenize_bat(&read_artifact(REFERENCE_BAT_FILE));
        let json_args = committed_launch().args;

        let mut drifted = bat_tokens[1..].to_vec();
        let index = drifted
            .iter()
            .position(|token| token == "--spec-draft-n-max")
            .expect("the flag must be in the record");
        drifted[index + 1] = "3".to_string();

        let mismatch = argv_mismatch(&drifted, &json_args)
            .expect("a changed flag VALUE must be reported");
        assert!(
            mismatch.contains(&format!("token {}", index + 1)),
            "the difference must name the position: {mismatch}"
        );
        assert!(
            mismatch.contains("`3`") && mismatch.contains("`2`"),
            "the difference must name both values: {mismatch}"
        );
    }

    /// The comparator's ORDER-SENSITIVITY control: a reordered flag is NAMED.
    ///
    /// Two adjacent flag/value pairs are swapped. The token COUNT is unchanged
    /// and every token still appears exactly once, so only an order-sensitive
    /// comparison can report this — it is the control that makes
    /// [`reference_argv_matches_the_committed_bat`] mean "order-sensitive" rather
    /// than "same multiset".
    #[test]
    fn a_reordered_flag_is_named() {
        let bat_tokens = tokenize_bat(&read_artifact(REFERENCE_BAT_FILE));
        let json_args = committed_launch().args;
        let bat_args = &bat_tokens[1..];

        let threads = bat_args
            .iter()
            .position(|token| token == "--threads")
            .expect("--threads must be in the record");
        let threads_batch = bat_args
            .iter()
            .position(|token| token == "--threads-batch")
            .expect("--threads-batch must be in the record");
        assert_eq!(
            threads_batch,
            threads + 2,
            "the two pairs must be adjacent for this control: {bat_args:?}"
        );

        let mut reordered = bat_args.to_vec();
        let first: Vec<String> = reordered.drain(threads..threads + 4).collect();
        let swapped = [&first[2], &first[3], &first[0], &first[1]]
            .into_iter()
            .cloned()
            .collect::<Vec<String>>();
        for (offset, token) in swapped.into_iter().enumerate() {
            reordered.insert(threads + offset, token);
        }

        assert_eq!(
            reordered.len(),
            json_args.len(),
            "the control must not change the token count"
        );
        let mismatch =
            argv_mismatch(&reordered, &json_args).expect("a reordered flag must be reported");
        assert!(
            mismatch.contains(&format!("token {threads}")),
            "the difference must name the FIRST differing position: {mismatch}"
        );
        assert!(
            mismatch.contains("--threads-batch"),
            "the difference must name the token that moved into the position: {mismatch}"
        );
    }

    /// The twin carries the three reference-runner inputs BEFORE any record
    /// exists, so the record can only ever ECHO a committed prompt (ST-8 reads
    /// these; the reducer echoes them into `provenance.basis`).
    #[test]
    fn the_machine_twin_carries_the_reference_prompt_and_determinism_inputs() {
        let launch = committed_launch();
        assert!(
            !launch.reference_prompt_text.trim().is_empty(),
            "the committed reference prompt must be non-empty"
        );
        assert!(launch.n_predict > 0, "the reference budget must be positive");
        assert_eq!(
            launch.seed, 101,
            "the reference seed is a committed determinism input"
        );
    }

    /// The tokenizer's own rules, pinned directly: `REM`/blank skipped, `^`
    /// continuations joined, a bare switch preserved as one token, and a quoted
    /// run kept whole.
    #[test]
    fn the_bat_tokenizer_joins_continuations_and_skips_comments() {
        let source = "REM a comment\r\n\r\n  REM indented comment\r\n\
                      .\\bin\\llama-server.exe ^\r\n--threads 6 ^\r\n--kv-unified ^\r\n\
                      \"C:\\a b\\x.gguf\"\r\n";
        assert_eq!(
            tokenize_bat(source),
            vec![
                ".\\bin\\llama-server.exe".to_string(),
                "--threads".to_string(),
                "6".to_string(),
                "--kv-unified".to_string(),
                "C:\\a b\\x.gguf".to_string(),
            ]
        );
    }
}

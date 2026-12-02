//! The no-rebuild engine configuration lever: five axes, one pure rule each
//! (Spec #3281, ST-3).
//!
//! AC-2 is *"an arm is measurable without a rebuild"*. Every tuning knob is a
//! Rust constant today (`MTP_N_DRAFT_MAX`, `COMPANION_N_UBATCH`, the mmap
//! default, the mode's layer projection), so a ladder of arms would cost a
//! compile per rung. This module restores the lever with the repository's OWN
//! two precedents — [`super::thread::kv_cache_types_with`] and
//! [`super::device::force_cpu_with`]: a PURE `*_with(Option<&str>)` rule per axis,
//! plus ONE environment read at engine start.
//!
//! ## The five axes (exact names, exact domains)
//!
//! | Variable | Domain | Absent ⇒ |
//! |---|---|---|
//! | `FREDO_COMPANION_TEST_DECODE_PATH` | `speculative` \| `plain` | `SHIPPED_DECODE_PATH` |
//! | `FREDO_COMPANION_TEST_DRAFT_DEPTH` | `1..=4` (`MTP_N_RS_SEQ`) | `SHIPPED_DRAFT_DEPTH` |
//! | `FREDO_COMPANION_TEST_MMAP` | `on` \| `off` | [`SHIPPED_MMAP`] (`off` since ST-10; the crate default remains `on`) |
//! | `FREDO_COMPANION_TEST_UBATCH` | `32..=2048` | `COMPANION_N_UBATCH` |
//! | `FREDO_COMPANION_TEST_GPU_LAYERS` | `all` \| `1..=65535` | the mode projection |
//!
//! ## What "absent" now means (Spec #3281 ST-10 bake)
//!
//! The plan's R-2.4 requirement and its lever table (§A) were written pre-bake,
//! so their "absent ⇒ today's constants (`mmap` ON)" reading is SUPERSEDED by the
//! record's decision. With no variable set the engine resolves the **NEW compiled
//! defaults** — `decodePath: plain`, `mmap: off`, `ubatch: 2048`, gpu layers
//! `all`, `draftDepth: 2` on a lever-selected speculative session — and the
//! PRE-bake defaults were `speculative` + `mmap on`. Both halves are stated here
//! because the plan comment is an immutable artefact: the current meaning lives
//! with the default it describes, not in a re-worded plan.
//!
//! The bake does NOT change the lever's mechanism: a set variable still applies,
//! a malformed value still refuses, and the harness now exercises the NON-default
//! direction (`speculative`, `on`) so a case cannot assert the default against
//! itself.
//!
//! ## Blank is NOT absent — the one rule that makes the instrument honest
//!
//! A variable that is PRESENT but EMPTY (`VAR=`, or whitespace-only) is
//! **malformed** and REFUSES the start with the typed
//! [`CompanionEngineErrorCode::EngineConfigInvalid`]; it is never read as unset.
//! An inert blank would silently measure the DEFAULT and attribute the number to
//! a configuration the run never used — the exact failure the refusal exists to
//! prevent. A harness that means "unset" removes the variable.
//!
//! ## Why malformed REFUSES here when the KV-cache lever fails inert
//!
//! Inertness is right for a test-only probe (the KV spike); it is wrong for a
//! measurement instrument. Unknown values on THIS lever are refused, so a swept
//! number can always be attributed to the configuration the engine actually
//! resolved.
//!
//! ## Resolved ONCE, into [`EngineConfig`] on the engine state
//!
//! The environment is read exactly once, at start
//! ([`engine_config_from_env`]); every model, context and session built
//! afterwards takes its inputs from the resolved value. A second read would see a
//! later shell state and let [`EffectiveConfig`] disagree with what ran.

use serde::{Deserialize, Serialize};

use super::decode_path::{DecodePath, SHIPPED_DECODE_PATH, SHIPPED_DRAFT_DEPTH};
use super::mtp::MTP_N_RS_SEQ;
use super::thread::COMPANION_N_UBATCH;
use super::CompanionEngineErrorCode;

// ── The exact variable names ─────────────────────────────────────────────────

/// The decode-path lever (R-5.1's axis).
pub const DECODE_PATH_ENV: &str = "FREDO_COMPANION_TEST_DECODE_PATH";
/// The draft-depth lever (R-2.1's axis).
pub const DRAFT_DEPTH_ENV: &str = "FREDO_COMPANION_TEST_DRAFT_DEPTH";
/// The mmap lever (R-2.1's axis).
pub const MMAP_ENV: &str = "FREDO_COMPANION_TEST_MMAP";
/// The prefill-batch lever (R-2.1's axis).
pub const UBATCH_ENV: &str = "FREDO_COMPANION_TEST_UBATCH";
/// The GPU-layer lever (R-2.1's axis).
pub const GPU_LAYERS_ENV: &str = "FREDO_COMPANION_TEST_GPU_LAYERS";

/// Every lever variable, in the order [`EngineConfig::lever_source`] reports.
pub const LEVER_VARIABLES: [&str; 5] = [
    DECODE_PATH_ENV,
    DRAFT_DEPTH_ENV,
    MMAP_ENV,
    UBATCH_ENV,
    GPU_LAYERS_ENV,
];

/// The draft-depth domain's lower bound.
pub const DRAFT_DEPTH_MIN: u32 = 1;
/// The draft-depth domain's upper bound — the crate's own `n_rs_seq` rule.
pub const DRAFT_DEPTH_MAX: u32 = MTP_N_RS_SEQ;
/// The prefill-batch domain's lower bound (the BLAS floor).
pub const UBATCH_MIN: u32 = 32;
/// The prefill-batch domain's upper bound — the logical batch `n_batch`.
pub const UBATCH_MAX: u32 = COMPANION_N_UBATCH;
/// The GPU-layer domain's lower bound (`0` is NOT a CPU run — it is out of domain).
pub const GPU_LAYERS_MIN: u32 = 1;
/// The GPU-layer domain's upper bound (a `u16`-addressable layer request).
pub const GPU_LAYERS_MAX: u32 = 65_535;

/// The decode-path domain, spelled for the refusal detail.
const DECODE_PATH_DOMAIN: &str = "the domain `speculative` | `plain`";
/// The draft-depth domain, spelled for the refusal detail.
const DRAFT_DEPTH_DOMAIN: &str = "the domain 1..=4";
/// The mmap domain, spelled for the refusal detail.
const MMAP_DOMAIN: &str = "the domain `on` | `off`";
/// The prefill-batch domain, spelled for the refusal detail.
const UBATCH_DOMAIN: &str = "the domain 32..=2048";
/// The GPU-layer domain, spelled for the refusal detail.
const GPU_LAYERS_DOMAIN: &str = "the domain `all` | 1..=65535";

// ── The typed lever values ───────────────────────────────────────────────────

/// The model-load mapping mode the lever selects.
///
/// Wire form is lowercase (`"on"` / `"off"`), matching the lever's own token.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MmapSetting {
    /// Memory-map the weights (the crate default; NOT the baked shipped default —
    /// see [`SHIPPED_MMAP`]).
    On,
    /// Load the weights without mapping (`--load-mode none`).
    Off,
}

impl MmapSetting {
    /// Whether the model load should map the weights.
    pub fn is_on(self) -> bool {
        matches!(self, Self::On)
    }

    /// The lever token this setting was parsed from.
    pub fn wire(self) -> &'static str {
        match self {
            Self::On => "on",
            Self::Off => "off",
        }
    }
}

/// The COMPILED default model-load mapping mode — what a normal user run uses.
///
/// ## The ST-10 bake: the winner's second axis
///
/// The committed record's winner `R2-mmap-off` is **plain + mmap off** (median
/// 3.550 tok/s decode over 3 repeats); BEFORE the bake this module had no shipped
/// mmap constant at all and [`EngineConfig::mmap`] fell back to
/// [`MmapSetting::On`], so the winner's second axis had nothing to bake. It is
/// `Off` now: the production load reads it through
/// [`EngineConfig::use_mmap`] (`thread::build_engine` → `paths::model_params_with`)
/// and the convenience entry [`super::paths::model_params`] delegates to the SAME
/// lever-aware form, so the kv-cache probe and the test contexts cannot keep
/// mapping weights while the engine does not.
///
/// The crate's own default is still `on` — [`MmapSetting::On`] is the crate
/// default ([`llama_cpp_4::model::params::LlamaLoadMode::Auto`]) and the lever's
/// absent value is `off`; those are different facts.
pub const SHIPPED_MMAP: MmapSetting = MmapSetting::Off;

/// The GPU-layer request the lever selects.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GpuLayersSetting {
    /// "every layer the mode's projection asks for" — the inert request.
    All,
    /// An explicit layer count (the reduced-layer rung).
    Layers(u32),
}

// ── The typed refusal ────────────────────────────────────────────────────────

/// A malformed (or present-but-blank) lever value.
///
/// Carries the three facts the refusal detail must name — the VARIABLE, the
/// offending VALUE and the accepted DOMAIN — so the message is built in exactly
/// one place ([`Self::detail`]) and every axis refuses in the same words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigError {
    variable: &'static str,
    value: String,
    domain: &'static str,
}

impl ConfigError {
    /// A refusal for `variable` carrying `value`, whose accepted set is `domain`.
    pub fn new(variable: &'static str, value: &str, domain: &'static str) -> Self {
        Self {
            variable,
            value: value.to_string(),
            domain,
        }
    }

    /// The variable that refused.
    pub fn variable(&self) -> &'static str {
        self.variable
    }

    /// The value that refused (verbatim — a blank renders as `""`).
    pub fn value(&self) -> &str {
        &self.value
    }

    /// The accepted domain the refusal names.
    pub fn domain(&self) -> &'static str {
        self.domain
    }

    /// The curated detail — ONE sentence shape for every axis.
    pub fn detail(&self) -> String {
        format!(
            "the engine configuration lever {} could not be used: {:?} is not in {}. \
             Unset it, or pass a value in the domain.",
            self.variable(),
            self.value(),
            self.domain()
        )
    }

    /// The typed code + curated detail the engine start refuses with.
    pub fn into_parts(self) -> (CompanionEngineErrorCode, String) {
        let detail = self.detail();
        (CompanionEngineErrorCode::EngineConfigInvalid, detail)
    }
}

// ── The resolved configuration ───────────────────────────────────────────────

/// The lever's five axes as resolved ONCE at engine start.
///
/// Every field is `None` when its variable was ABSENT, and [`Self::default`] (all
/// `None`) is the inert configuration: it reproduces today's shipped parameters
/// byte-for-byte.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct EngineConfig {
    decode_path: Option<DecodePath>,
    draft_depth: Option<u32>,
    mmap: Option<MmapSetting>,
    ubatch: Option<u32>,
    gpu_layers: Option<GpuLayersSetting>,
}

impl EngineConfig {
    /// The decode path this session will run (the lever, else the compiled default).
    pub fn decode_path(&self) -> DecodePath {
        self.decode_path.unwrap_or(SHIPPED_DECODE_PATH)
    }

    /// The draft depth the speculative path will open its session with.
    pub fn draft_depth(&self) -> u32 {
        self.draft_depth.unwrap_or(SHIPPED_DRAFT_DEPTH)
    }

    /// The model-load mapping mode (the lever, else the baked [`SHIPPED_MMAP`]).
    pub fn mmap(&self) -> MmapSetting {
        self.mmap.unwrap_or(SHIPPED_MMAP)
    }

    /// Whether the main model load should map its weights.
    pub fn use_mmap(&self) -> bool {
        self.mmap().is_on()
    }

    /// The prefill batch every generation context is sized with.
    pub fn ubatch(&self) -> u32 {
        self.ubatch.unwrap_or(COMPANION_N_UBATCH)
    }

    /// The GPU-layer lever, when one was set.
    pub fn gpu_layers(&self) -> Option<GpuLayersSetting> {
        self.gpu_layers
    }

    /// The layer count the load actually REQUESTS, given the mode's own
    /// projection.
    ///
    /// The lever overrides the request only AFTER the projection has decided it:
    /// `all` reproduces the projection's own request (inert — the mode's
    /// full-offload request stands), and an explicit count replaces it. The mode
    /// projection is therefore never re-pointed onto a device class it excluded
    /// (`device.rs` is untouched, and the full-offload-lands-on-host refusal still
    /// fires because it reads the projection, not this number).
    pub fn requested_layers(&self, projection_layers: u32) -> u32 {
        match self.gpu_layers() {
            None | Some(GpuLayersSetting::All) => projection_layers,
            Some(GpuLayersSetting::Layers(count)) => count,
        }
    }

    /// The lever variables that were PRESENT at resolution time, in a fixed order.
    ///
    /// A run that was levered is therefore visibly levered on the status surface,
    /// and the no-lever confirmation run can assert this is empty. The order is
    /// [`LEVER_VARIABLES`]'s, so the report and the declared set cannot drift.
    pub fn lever_source(&self) -> Vec<String> {
        LEVER_VARIABLES
            .iter()
            .filter(|variable| self.axis_is_set(variable))
            .map(|variable| (*variable).to_string())
            .collect()
    }

    /// Whether the axis named by `variable` was set.
    fn axis_is_set(&self, variable: &str) -> bool {
        match variable {
            DECODE_PATH_ENV => self.decode_path.is_some(),
            DRAFT_DEPTH_ENV => self.draft_depth.is_some(),
            MMAP_ENV => self.mmap.is_some(),
            UBATCH_ENV => self.ubatch.is_some(),
            GPU_LAYERS_ENV => self.gpu_layers.is_some(),
            _ => false,
        }
    }

    /// Test/constructor seam: a decode path without mutating process env (G-222).
    #[cfg(test)]
    pub fn with_decode_path(mut self, path: DecodePath) -> Self {
        self.decode_path = Some(path);
        self
    }

    /// Test/constructor seam: a draft depth without mutating process env.
    #[cfg(test)]
    pub fn with_draft_depth(mut self, depth: u32) -> Self {
        self.draft_depth = Some(depth);
        self
    }

    /// Test/constructor seam: an mmap mode without mutating process env.
    #[cfg(test)]
    pub fn with_mmap(mut self, mmap: MmapSetting) -> Self {
        self.mmap = Some(mmap);
        self
    }

    /// Test/constructor seam: a prefill batch without mutating process env.
    #[cfg(test)]
    pub fn with_ubatch(mut self, ubatch: u32) -> Self {
        self.ubatch = Some(ubatch);
        self
    }

    /// Test/constructor seam: a GPU-layer request without mutating process env.
    #[cfg(test)]
    pub fn with_gpu_layers(mut self, layers: GpuLayersSetting) -> Self {
        self.gpu_layers = Some(layers);
        self
    }

    /// The effective configuration this session reports, read back against the
    /// loaded model's own layer count.
    ///
    /// Read-back discipline (this is AC-2's second half):
    ///
    /// * `decodePath` — the path stored here, i.e. the value the turn dispatcher
    ///   reads; always `applied`.
    /// * `draftDepth` — the depth `mtp::session_config` will open the session
    ///   with; `null` on the plain path, where no draft session exists. A depth
    ///   lever set WHILE plain is reported `notApplied` with `not used by the
    ///   plain path`.
    /// * `ubatch` — the value passed to the constructed context params. The
    ///   declared domain's top (`2048`) IS `n_batch`, so every in-domain value is
    ///   applied verbatim and an out-of-domain value was refused before start;
    ///   `notApplied` is not a reachable state on this axis.
    /// * `mmap` — the value the CONSTRUCTED `LlamaModelParams` carry. **Constructed,
    ///   not a backend echo** (the same disclosure shape as `flashAttention`,
    ///   `commands/mod.rs`): the binding exposes no post-load mmap getter, so a
    ///   loader that declined the mode is invisible here.
    /// * `gpuLayers` — `all` ⇒ the loaded model's own `n_layer()`; an integer ⇒
    ///   `min(requested, n_layer)`. A request above the model's layer count is
    ///   `applied: false` with a reason naming both numbers; `requested` is
    ///   retained for the reader and never presented as what ran.
    pub fn effective(&self, model_layers: u32) -> EffectiveConfig {
        let decode_path = self.decode_path();
        // `all` (and no lever) means "every layer this model has"; an explicit
        // count is reported verbatim, so a clamped request stays readable as what
        // was ASKED for (audit requirement R-2.2).
        let requested_layers = match self.gpu_layers {
            Some(GpuLayersSetting::Layers(count)) => count,
            Some(GpuLayersSetting::All) | None => model_layers,
        };
        let requested = RequestedConfig {
            decode_path,
            draft_depth: self.draft_depth(),
            mmap: self.mmap(),
            ubatch: self.ubatch(),
            gpu_layers: requested_layers,
        };

        let mut not_applied = Vec::new();
        // Captured before `requested` is moved into the report, so the effective
        // slot reads the SAME values without a clone.
        let requested_mmap = requested.mmap;
        let requested_ubatch = requested.ubatch;

        // draftDepth: the plain path has no draft session at all.
        let (effective_depth, depth_applied) = match decode_path {
            DecodePath::Plain => {
                if self.draft_depth.is_some() {
                    not_applied.push(NotAppliedAxis {
                        axis: "draftDepth".to_string(),
                        reason: "not used by the plain path".to_string(),
                    });
                    (None, false)
                } else {
                    // Nothing was requested that the path could ignore: the policy
                    // value is the whole story.
                    (None, true)
                }
            }
            DecodePath::Speculative => (Some(requested.draft_depth), true),
        };

        // gpuLayers: an integer request above the loaded model's layer count is
        // clamped and reported, never presented as what ran.
        let (effective_layers, layers_applied) =
            match (self.gpu_layers, requested_layers, model_layers) {
                (Some(GpuLayersSetting::Layers(count)), _, layers)
                    if layers > 0 && count > layers =>
                {
                    not_applied.push(NotAppliedAxis {
                        axis: "gpuLayers".to_string(),
                        reason: format!(
                            "requested {count} exceeds the model's {layers} layers; clamped to {layers}"
                        ),
                    });
                    (layers, false)
                }
                _ => (requested_layers, true),
            };

        EffectiveConfig {
            decode_path,
            requested,
            effective: EffectiveValues {
                decode_path,
                draft_depth: effective_depth,
                mmap: requested_mmap,
                ubatch: requested_ubatch,
                gpu_layers: effective_layers,
                model_layers,
            },
            applied: AppliedAxes {
                // The path is a policy value the dispatcher reads: always in effect.
                decode_path: true,
                draft_depth: depth_applied,
                // Constructed, not a backend echo (see this method's docs).
                mmap: true,
                // In-domain values pass through unchanged; out-of-domain refused.
                ubatch: true,
                gpu_layers: layers_applied,
            },
            not_applied,
            lever_source: self.lever_source(),
        }
    }
}

// ── The pure per-axis rules ──────────────────────────────────────────────────

/// Parse the decode-path lever.
///
/// `None` ⇒ inert (the compiled default); a present-but-blank or unknown value ⇒
/// [`ConfigError`].
pub fn decode_path_with(value: Option<&str>) -> Result<Option<DecodePath>, ConfigError> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let token = raw.trim();
    if token.is_empty() {
        return Err(ConfigError::new(DECODE_PATH_ENV, raw, DECODE_PATH_DOMAIN));
    }
    if token.eq_ignore_ascii_case("speculative") {
        return Ok(Some(DecodePath::Speculative));
    }
    if token.eq_ignore_ascii_case("plain") {
        return Ok(Some(DecodePath::Plain));
    }
    Err(ConfigError::new(DECODE_PATH_ENV, raw, DECODE_PATH_DOMAIN))
}

/// Parse the draft-depth lever (`1..=MTP_N_RS_SEQ`).
pub fn draft_depth_with(value: Option<&str>) -> Result<Option<u32>, ConfigError> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let token = raw.trim();
    let Some(depth) = token.parse::<u32>().ok() else {
        return Err(ConfigError::new(DRAFT_DEPTH_ENV, raw, DRAFT_DEPTH_DOMAIN));
    };
    if !(DRAFT_DEPTH_MIN..=DRAFT_DEPTH_MAX).contains(&depth) {
        return Err(ConfigError::new(DRAFT_DEPTH_ENV, raw, DRAFT_DEPTH_DOMAIN));
    }
    Ok(Some(depth))
}

/// Parse the mmap lever (`on` / `off`, trimmed, case-insensitive).
pub fn mmap_with(value: Option<&str>) -> Result<Option<MmapSetting>, ConfigError> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let token = raw.trim();
    if token.eq_ignore_ascii_case("on") {
        return Ok(Some(MmapSetting::On));
    }
    if token.eq_ignore_ascii_case("off") {
        return Ok(Some(MmapSetting::Off));
    }
    Err(ConfigError::new(MMAP_ENV, raw, MMAP_DOMAIN))
}

/// Parse the prefill-batch lever (`32..=2048`).
pub fn ubatch_with(value: Option<&str>) -> Result<Option<u32>, ConfigError> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let token = raw.trim();
    let Some(ubatch) = token.parse::<u32>().ok() else {
        return Err(ConfigError::new(UBATCH_ENV, raw, UBATCH_DOMAIN));
    };
    if !(UBATCH_MIN..=UBATCH_MAX).contains(&ubatch) {
        return Err(ConfigError::new(UBATCH_ENV, raw, UBATCH_DOMAIN));
    }
    Ok(Some(ubatch))
}

/// Parse the GPU-layer lever (`all`, or `1..=65535`).
pub fn gpu_layers_with(value: Option<&str>) -> Result<Option<GpuLayersSetting>, ConfigError> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let token = raw.trim();
    if token.eq_ignore_ascii_case("all") {
        return Ok(Some(GpuLayersSetting::All));
    }
    let Some(layers) = token.parse::<u32>().ok() else {
        return Err(ConfigError::new(GPU_LAYERS_ENV, raw, GPU_LAYERS_DOMAIN));
    };
    if !(GPU_LAYERS_MIN..=GPU_LAYERS_MAX).contains(&layers) {
        return Err(ConfigError::new(GPU_LAYERS_ENV, raw, GPU_LAYERS_DOMAIN));
    }
    Ok(Some(GpuLayersSetting::Layers(layers)))
}

/// Resolve every axis through `lookup` (the ONE seam a test can drive without
/// touching process-global environment state, G-222).
///
/// The axes are resolved in a fixed order and the FIRST refusal wins, so a
/// harness that sets two malformed values gets a deterministic message.
pub fn engine_config_with(
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<EngineConfig, ConfigError> {
    let decode_path = decode_path_with(lookup(DECODE_PATH_ENV).as_deref())?;
    let draft_depth = draft_depth_with(lookup(DRAFT_DEPTH_ENV).as_deref())?;
    let mmap = mmap_with(lookup(MMAP_ENV).as_deref())?;
    let ubatch = ubatch_with(lookup(UBATCH_ENV).as_deref())?;
    let gpu_layers = gpu_layers_with(lookup(GPU_LAYERS_ENV).as_deref())?;
    Ok(EngineConfig {
        decode_path,
        draft_depth,
        mmap,
        ubatch,
        gpu_layers,
    })
}

/// Resolve the lever from the process environment — the ONE read, at engine start.
pub fn engine_config_from_env() -> Result<EngineConfig, ConfigError> {
    engine_config_with(|variable| std::env::var(variable).ok())
}

// ── The reported effective configuration (AC-2's second half) ────────────────

/// What the session will run, per axis, plus what could not be honoured.
///
/// Serialised camelCase and carried (absent-when-unset) on the status surface and
/// both CLI diagnostics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveConfig {
    /// The path the engine WILL run this session.
    pub decode_path: DecodePath,
    /// What was asked for (the lever, else the compiled default).
    pub requested: RequestedConfig,
    /// What the engine will actually use, read back from the constructed values
    /// and the loaded model.
    pub effective: EffectiveValues,
    /// Per-axis: was the request honoured?
    pub applied: AppliedAxes,
    /// Every axis the engine could not honour, with a machine-readable reason.
    pub not_applied: Vec<NotAppliedAxis>,
    /// Which lever variables were present (empty for a no-lever run).
    pub lever_source: Vec<String>,
}

/// The requested value of every axis.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestedConfig {
    /// The requested decode path.
    pub decode_path: DecodePath,
    /// The requested draft depth (the compiled default when no lever was set).
    pub draft_depth: u32,
    /// The requested model-load mapping mode.
    pub mmap: MmapSetting,
    /// The requested prefill batch.
    pub ubatch: u32,
    /// The requested GPU-layer count.
    ///
    /// Always an integer, because that is the form the load sees: an explicit
    /// lever count is reported verbatim (so a clamped request is still readable as
    /// what was ASKED for), and `all` — like no lever at all — reports the loaded
    /// model's own layer count, which is what "every layer" means once the model
    /// is known.
    pub gpu_layers: u32,
}

/// The effective value of every axis.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveValues {
    /// The decode path that will run.
    pub decode_path: DecodePath,
    /// The draft depth the speculative path will open with; `null` on plain.
    pub draft_depth: Option<u32>,
    /// The mapping mode the constructed model params carry.
    pub mmap: MmapSetting,
    /// The prefill batch the constructed context params carry.
    pub ubatch: u32,
    /// The layer count that will be requested of the load.
    pub gpu_layers: u32,
    /// The loaded model's own layer count (`model.n_layer()`), the read-back the
    /// `gpuLayers` axis is resolved against.
    pub model_layers: u32,
}

/// Per-axis: was the request honoured?
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedAxes {
    /// Always `true` — the path is a policy value the dispatcher reads.
    pub decode_path: bool,
    /// `false` when a requested depth has no consumer (the plain path).
    pub draft_depth: bool,
    /// `true`: the reported value is the CONSTRUCTED one (no backend echo exists).
    pub mmap: bool,
    /// `true` for every in-domain value (the domain IS the reachable set).
    pub ubatch: bool,
    /// `false` when an integer request exceeded the model's layer count.
    pub gpu_layers: bool,
}

/// One axis the engine could not honour, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotAppliedAxis {
    /// The axis name (`gpuLayers`, `draftDepth`).
    pub axis: String,
    /// A machine-readable reason naming the bound that was hit.
    pub reason: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An environment lookup over an explicit map — no process-global mutation.
    fn lookup(pairs: &'static [(&'static str, &'static str)]) -> impl Fn(&str) -> Option<String> {
        move |variable: &str| {
            pairs
                .iter()
                .find(|(name, _)| *name == variable)
                .map(|(_, value)| (*value).to_string())
        }
    }

    // ── R-2.4: unset is the NEW compiled defaults (the ST-10 bake) ───────────

    /// R-2.4: with NO variable present the resolved configuration is the shipped
    /// one on every axis, and the constructed parameters are byte-identical to
    /// the pre-lever builders.
    ///
    /// **Re-conditioned by the ST-10 bake.** The PRE-bake "today's constants" were
    /// `speculative` + `mmap on`; the shipped defaults are now the record's winner
    /// (`decodePath: plain`, `mmap: off`), so this test follows the SYMBOLS rather
    /// than any copied literal — a later bake moves it again for free.
    ///
    /// The comparison is against the PRE-LEVER functions
    /// ([`super::super::thread::context_params`],
    /// [`super::super::paths::model_params`]) — not against copied literals — so
    /// a default moved on either side reddens here.
    #[test]
    fn engine_config_is_inert_when_no_lever_is_set() {
        let config = engine_config_with(lookup(&[])).expect("an absent lever is inert");
        assert_eq!(config, EngineConfig::default());
        assert_eq!(config.decode_path(), SHIPPED_DECODE_PATH);
        assert_eq!(config.draft_depth(), SHIPPED_DRAFT_DEPTH);
        assert_eq!(config.mmap(), SHIPPED_MMAP);
        assert_eq!(config.ubatch(), COMPANION_N_UBATCH);
        assert!(config.gpu_layers().is_none());
        assert!(
            config.lever_source().is_empty(),
            "an unset lever reports NO source variables: {:?}",
            config.lever_source()
        );

        // The constructed context params are byte-identical on every axis.
        let settings = super::super::sampling::SamplingSettings::default();
        let shipped = super::super::thread::context_params(&settings);
        let via_config = super::super::thread::context_params_with_config(&settings, &config);
        assert_eq!(via_config.n_ctx(), shipped.n_ctx());
        assert_eq!(via_config.n_threads(), shipped.n_threads());
        assert_eq!(via_config.n_threads_batch(), shipped.n_threads_batch());
        assert_eq!(via_config.n_ubatch(), shipped.n_ubatch());
        assert_eq!(via_config.cache_type_k(), shipped.cache_type_k());
        assert_eq!(via_config.cache_type_v(), shipped.cache_type_v());
        assert_eq!(via_config.flash_attn_type(), shipped.flash_attn_type());

        // And the model params: the projection's request, with the shipped mmap.
        // The MAP axis is compared too — the convenience entry
        // (`paths::model_params`) delegates to the baked lever, so a reverted
        // hardcoded `true` here reddens instead of silently mapping weights.
        let shipped_layers = super::super::paths::model_params(u32::MAX);
        let via_config_layers = super::super::paths::model_params_with(u32::MAX, config.use_mmap());
        assert_eq!(via_config_layers.n_gpu_layers(), shipped_layers.n_gpu_layers());
        assert_eq!(via_config_layers.load_mtp(), shipped_layers.load_mtp());
        assert_eq!(
            shipped_layers.use_mmap(),
            SHIPPED_MMAP.is_on(),
            "the convenience model-params entry must carry the baked shipped mmap mode"
        );
        assert_eq!(via_config_layers.use_mmap(), shipped_layers.use_mmap());
    }

    /// Spec #3281 ST-10: the shipped mapping mode is the record's winner
    /// (`R2-mmap-off`, median 3.550 tok/s decode). It was `MmapSetting::On`
    /// BEFORE the bake; pinning the VALUE (not only the symbol) is what makes
    /// the bake failable, exactly as the decode-path pin does.
    #[test]
    fn the_shipped_mmap_default_is_the_baked_winner() {
        assert_eq!(SHIPPED_MMAP, MmapSetting::Off);
        assert!(!SHIPPED_MMAP.is_on());
        // The inert resolution reads the constant, so a bake moved on one side
        // cannot leave the reported default on the other.
        assert_eq!(EngineConfig::default().mmap(), SHIPPED_MMAP);
        assert!(!EngineConfig::default().use_mmap());
    }

    // ── R-2.3: malformed AND present-but-blank REFUSE ────────────────────────

    /// R-2.3's blank sub-clause: a PRESENT but EMPTY / whitespace-only value is
    /// MALFORMED for EVERY one of the five variables — never read as unset.
    ///
    /// The non-vacuity control is in the same test: the SAME variable ABSENT is
    /// accepted as inert, so a rule that refused on absence too could not pass.
    #[test]
    fn a_blank_lever_value_is_refused_not_read_as_unset() {
        let blanks = ["", "   ", "\t", " \r\n "];
        let cases: [(&'static str, fn(Option<&str>) -> Result<Option<u32>, ConfigError>); 2] =
            [(DRAFT_DEPTH_ENV, draft_depth_with), (UBATCH_ENV, ubatch_with)];
        for (variable, rule) in cases {
            for blank in blanks {
                let error = rule(Some(blank)).expect_err("a blank value must refuse");
                assert_eq!(error.variable(), variable);
                assert!(error.detail().contains(variable), "detail: {}", error.detail());
                assert!(
                    error.detail().contains(error.domain()),
                    "the detail must name the domain: {}",
                    error.detail()
                );
            }
            // The control: ABSENT is inert, not a refusal.
            assert_eq!(rule(None).expect("absent is inert"), None);
        }

        for blank in blanks {
            let path = decode_path_with(Some(blank)).expect_err("a blank path must refuse");
            assert_eq!(path.variable(), DECODE_PATH_ENV);
            let mmap = mmap_with(Some(blank)).expect_err("a blank mmap must refuse");
            assert_eq!(mmap.variable(), MMAP_ENV);
            let layers = gpu_layers_with(Some(blank)).expect_err("a blank layer request must refuse");
            assert_eq!(layers.variable(), GPU_LAYERS_ENV);
        }
        assert_eq!(decode_path_with(None).expect("absent path"), None);
        assert_eq!(mmap_with(None).expect("absent mmap"), None);
        assert_eq!(gpu_layers_with(None).expect("absent layers"), None);
    }

    /// R-2.3: every out-of-domain value the harness drives is REFUSED with the
    /// typed code, and the detail names the variable and the accepted domain.
    #[test]
    fn a_malformed_lever_value_is_refused_with_the_typed_code() {
        let refusals: [(&'static str, ConfigError); 8] = [
            ("speculative2", decode_path_with(Some("speculative2")).expect_err("path")),
            ("0", draft_depth_with(Some("0")).expect_err("depth 0")),
            ("5", draft_depth_with(Some("5")).expect_err("depth 5")),
            ("maybe", mmap_with(Some("maybe")).expect_err("mmap")),
            ("abc", ubatch_with(Some("abc")).expect_err("ubatch")),
            ("16", ubatch_with(Some("16")).expect_err("ubatch under the floor")),
            ("0", gpu_layers_with(Some("0")).expect_err("zero layers")),
            ("-1", gpu_layers_with(Some("-1")).expect_err("negative layers")),
        ];
        for (value, error) in refusals {
            assert_eq!(error.value(), value);
            let (code, detail) = error.clone().into_parts();
            assert_eq!(
                code,
                CompanionEngineErrorCode::EngineConfigInvalid,
                "a malformed lever must be the config refusal, not a start failure: {value}"
            );
            assert!(
                detail.contains(error.variable()) && detail.contains(error.domain()),
                "the detail must name the variable and the domain: {detail}"
            );
        }
    }

    /// The happy paths: each axis parses the exact tokens the harness sets.
    #[test]
    fn every_lever_parses_its_declared_domain() {
        assert_eq!(
            decode_path_with(Some("plain")).expect("plain"),
            Some(DecodePath::Plain)
        );
        assert_eq!(
            decode_path_with(Some(" SPECULATIVE ")).expect("speculative"),
            Some(DecodePath::Speculative)
        );
        assert_eq!(draft_depth_with(Some("3")).expect("depth"), Some(3));
        assert_eq!(draft_depth_with(Some("4")).expect("max depth"), Some(4));
        assert_eq!(
            mmap_with(Some("off")).expect("mmap off"),
            Some(MmapSetting::Off)
        );
        assert_eq!(
            mmap_with(Some(" ON ")).expect("mmap on"),
            Some(MmapSetting::On)
        );
        assert_eq!(ubatch_with(Some("1024")).expect("ubatch"), Some(1024));
        assert_eq!(ubatch_with(Some("32")).expect("floor"), Some(32));
        assert_eq!(ubatch_with(Some("2048")).expect("cap"), Some(2048));
        assert_eq!(
            gpu_layers_with(Some("all")).expect("all"),
            Some(GpuLayersSetting::All)
        );
        assert_eq!(
            gpu_layers_with(Some("65535")).expect("max"),
            Some(GpuLayersSetting::Layers(65_535))
        );
        assert_eq!(
            gpu_layers_with(Some("8")).expect("count"),
            Some(GpuLayersSetting::Layers(8))
        );
    }

    /// The lever reports exactly the variables that were present — no neighbours.
    #[test]
    fn the_lever_source_names_only_the_variables_that_were_set() {
        let config = engine_config_with(lookup(&[(UBATCH_ENV, "1024")])).expect("one lever");
        assert_eq!(config.lever_source(), vec![UBATCH_ENV.to_string()]);
        assert_eq!(config.ubatch(), 1024);
        assert_eq!(config.decode_path(), SHIPPED_DECODE_PATH);
        assert_eq!(config.draft_depth(), SHIPPED_DRAFT_DEPTH);
        assert_eq!(config.mmap(), SHIPPED_MMAP);

        let all = engine_config_with(lookup(&[
            (DECODE_PATH_ENV, "plain"),
            (DRAFT_DEPTH_ENV, "3"),
            (MMAP_ENV, "off"),
            (UBATCH_ENV, "512"),
            (GPU_LAYERS_ENV, "all"),
        ]))
        .expect("every lever");
        assert_eq!(
            all.lever_source(),
            LEVER_VARIABLES.iter().map(|name| (*name).to_string()).collect::<Vec<_>>()
        );
    }

    /// R-2.2: an integer layer request above the model's own layer count is
    /// clamped, reported `notApplied` with a reason naming both numbers, and the
    /// REQUEST is retained (never presented as what ran).
    #[test]
    fn effective_config_reports_a_clamped_layer_request() {
        let config = EngineConfig::default().with_gpu_layers(GpuLayersSetting::Layers(65_535));
        let effective = config.effective(42);

        assert_eq!(effective.requested.gpu_layers, 65_535);
        assert_eq!(effective.effective.gpu_layers, 42);
        assert_eq!(effective.effective.model_layers, 42);
        assert!(!effective.applied.gpu_layers);
        let entry = effective
            .not_applied
            .iter()
            .find(|entry| entry.axis == "gpuLayers")
            .expect("the clamp must be reported");
        assert!(
            entry.reason.contains("65535") && entry.reason.contains("42"),
            "the reason must name both numbers: {}",
            entry.reason
        );
        // The control: `all` on the same model IS applied, so a status that
        // always reports `false` cannot pass.
        let all = EngineConfig::default()
            .with_gpu_layers(GpuLayersSetting::All)
            .effective(42);
        assert!(all.applied.gpu_layers);
        assert_eq!(all.effective.gpu_layers, 42);
        // `all` reports the model's own layer count as the REQUEST (the form the
        // harness accepts), never a null.
        assert_eq!(all.requested.gpu_layers, 42);
        assert!(all.not_applied.is_empty());
    }

    /// R-2.2's second reachable axis: a draft-depth lever set WHILE the plain
    /// path is selected is reported `notApplied` with the documented reason, and
    /// the effective depth is `null`.
    #[test]
    fn effective_config_reports_a_requested_depth_as_not_applied_on_the_plain_path() {
        let config = EngineConfig::default()
            .with_decode_path(DecodePath::Plain)
            .with_draft_depth(3);
        let effective = config.effective(42);
        assert_eq!(effective.decode_path, DecodePath::Plain);
        assert_eq!(effective.requested.draft_depth, 3);
        assert_eq!(effective.effective.draft_depth, None);
        assert!(!effective.applied.draft_depth);
        let entry = effective
            .not_applied
            .iter()
            .find(|entry| entry.axis == "draftDepth")
            .expect("the unused depth must be reported");
        assert_eq!(entry.reason, "not used by the plain path");
        assert_eq!(effective.lever_source, vec![
            DECODE_PATH_ENV.to_string(),
            DRAFT_DEPTH_ENV.to_string(),
        ]);
    }

    /// The inert reading: with no lever set the reported configuration is the
    /// compiled default on every axis, all applied, and the depth follows the
    /// SHIPPED path's shape (`Some` only when that path is speculative).
    ///
    /// Re-conditioned by the ST-10 bake: the shipped path is now plain, where the
    /// effective depth is legitimately `null` (no session exists) while the
    /// REQUEST stays the compiled [`SHIPPED_DRAFT_DEPTH`]. Deriving both sides
    /// from the symbol keeps this correct for either shipped path.
    #[test]
    fn the_effective_config_of_an_inert_session_is_the_shipped_one() {
        let effective = EngineConfig::default().effective(42);
        assert_eq!(effective.decode_path, SHIPPED_DECODE_PATH);
        assert_eq!(effective.requested.draft_depth, SHIPPED_DRAFT_DEPTH);
        assert_eq!(
            effective.effective.draft_depth,
            SHIPPED_DECODE_PATH.is_speculative().then_some(SHIPPED_DRAFT_DEPTH),
            "the effective depth exists only on a speculative shipped path"
        );
        assert_eq!(effective.effective.mmap, SHIPPED_MMAP);
        assert_eq!(effective.effective.ubatch, COMPANION_N_UBATCH);
        assert_eq!(effective.effective.gpu_layers, 42);
        assert_eq!(effective.effective.model_layers, 42);
        assert!(effective.applied.decode_path);
        assert!(effective.applied.draft_depth);
        assert!(effective.applied.mmap);
        assert!(effective.applied.ubatch);
        assert!(effective.applied.gpu_layers);
        assert!(effective.not_applied.is_empty());
        assert!(effective.lever_source.is_empty());
    }

    /// G-413: the effective configuration crosses the status/CLI boundary, so the
    /// SERIALIZED payload's key set is pinned (camelCase, nested read-back).
    #[test]
    fn the_effective_config_serializes_the_contract_field_set() {
        let config = EngineConfig::default()
            .with_gpu_layers(GpuLayersSetting::Layers(65_535))
            .with_ubatch(1024)
            .with_mmap(MmapSetting::Off);
        let value = serde_json::to_value(config.effective(42)).expect("serialize");

        let mut keys: Vec<&str> = value
            .as_object()
            .expect("object")
            .keys()
            .map(String::as_str)
            .collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            vec![
                "applied",
                "decodePath",
                "effective",
                "leverSource",
                "notApplied",
                "requested",
            ]
        );

        let mut effective_keys: Vec<&str> = value["effective"]
            .as_object()
            .expect("effective object")
            .keys()
            .map(String::as_str)
            .collect();
        effective_keys.sort_unstable();
        assert_eq!(
            effective_keys,
            vec![
                "decodePath",
                "draftDepth",
                "gpuLayers",
                "mmap",
                "modelLayers",
                "ubatch",
            ]
        );

        assert_eq!(value["effective"]["gpuLayers"], serde_json::json!(42));
        assert_eq!(value["effective"]["modelLayers"], serde_json::json!(42));
        assert_eq!(value["requested"]["gpuLayers"], serde_json::json!(65_535));
        assert_eq!(value["effective"]["mmap"], serde_json::json!("off"));
        assert_eq!(value["applied"]["gpuLayers"], serde_json::json!(false));
        assert_eq!(value["notApplied"][0]["axis"], serde_json::json!("gpuLayers"));
        assert_eq!(value["effective"]["ubatch"], serde_json::json!(1024));
    }

    /// The lever's own names are part of the shipped surface: the harness sets
    /// these EXACT strings (G-254), so a rename must redden here.
    #[test]
    fn the_lever_variable_names_are_the_documented_ones() {
        assert_eq!(DECODE_PATH_ENV, "FREDO_COMPANION_TEST_DECODE_PATH");
        assert_eq!(DRAFT_DEPTH_ENV, "FREDO_COMPANION_TEST_DRAFT_DEPTH");
        assert_eq!(MMAP_ENV, "FREDO_COMPANION_TEST_MMAP");
        assert_eq!(UBATCH_ENV, "FREDO_COMPANION_TEST_UBATCH");
        assert_eq!(GPU_LAYERS_ENV, "FREDO_COMPANION_TEST_GPU_LAYERS");
        // The depth domain's top is the crate's own `n_rs_seq` rule, and the
        // SHIPPED depth must stay inside it — so a future default can never be
        // out of the lever's declared domain.
        assert_eq!(DRAFT_DEPTH_MAX, MTP_N_RS_SEQ);
        assert!(
            (DRAFT_DEPTH_MIN..=DRAFT_DEPTH_MAX).contains(&SHIPPED_DRAFT_DEPTH),
            "the shipped draft depth ({SHIPPED_DRAFT_DEPTH}) must be inside the lever domain"
        );
        assert!(
            (DRAFT_DEPTH_MIN..=DRAFT_DEPTH_MAX).contains(&(super::super::mtp::MTP_N_DRAFT_MAX as u32)),
            "the engine's own draft constant must be inside the lever domain"
        );
    }
}

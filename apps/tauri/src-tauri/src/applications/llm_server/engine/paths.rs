//! Model-path and log-path resolution for the in-process engine (Spec #3141,
//! ST-1; AC-18 / AC-27).
//!
//! ## The ONE path rule
//!
//! Every model file resolves through the shared #2856 manifest —
//! [`models::file_path`] (`<models_dir>/<manifest.subdir>/<spec.path>`) — never
//! a hardcoded path and never a persisted per-file settings override
//! (`AC-18`). The old `llama_server_model_path` / `_mmproj_path` /
//! `_mtp_path` keys are deliberately NOT read: a stale persisted value is inert,
//! and the manifest is the single source of truth.
//!
//! The manifest and the models directory themselves remain owned by
//! [`crate::infrastructure::companion::models`] (`resolve_manifest`,
//! `resolve_models_dir`) — this module only JOINS them, so the layout rule
//! lives in exactly one place.
//!
//! ## The companion directory
//!
//! The per-environment companion artifact directory (AC-27) lives here too: the
//! resolver was moved out of the retired `process.rs` (Spec #3141 ST-6) and is
//! byte-identical, including the blank/whitespace override rule.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use llama_cpp_4::model::params::{LlamaLoadMode, LlamaModelParams};
use llama_cpp_4::model::LlamaModel;
use tauri::{AppHandle, Manager};

use crate::infrastructure::companion::models::{
    file_path, missing_files, resolve_manifest, resolve_models_dir, ModelManifest,
};
use crate::infrastructure::storage::SettingsStore;

use super::super::status_keys::LLAMA_SERVER_COMPANION_DIR_KEY;
use super::CompanionEngineErrorCode;

/// The engine log filename inside the companion directory.
pub const ENGINE_LOG_FILENAME: &str = "companion-engine.log";

/// The companion artifact subdirectory under the app data dir when no override
/// is configured (`{app_data_dir}/companion`).
pub const COMPANION_DIR: &str = "companion";

/// The DEFAULT companion artifact directory under the app data dir.
pub fn default_companion_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(COMPANION_DIR)
}

/// Pure companion-dir resolution: a non-blank, trimmed override wins; anything
/// else (absent, empty, whitespace-only) yields `default`.
pub fn resolve_companion_dir_from(configured: Option<&str>, default: PathBuf) -> PathBuf {
    match configured {
        Some(value) if !value.trim().is_empty() => PathBuf::from(value.trim()),
        _ => default,
    }
}

/// Resolve the companion artifact directory from the persisted setting
/// ([`LLAMA_SERVER_COMPANION_DIR_KEY`]), falling back to the product default
/// `{app_data_dir}/companion` when the setting is blank/absent.
///
/// The per-environment override keeps working unchanged (AC-27). A resolution
/// failure is reported as a string so the caller can degrade (the log path is
/// never load-bearing).
pub fn resolve_companion_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let default = default_companion_dir(
        &app.path()
            .app_data_dir()
            .map_err(|e| format!("could not resolve the app data dir: {e}"))?,
    );
    let store = app.state::<Arc<SettingsStore>>();
    let configured = store
        .cached_get(LLAMA_SERVER_COMPANION_DIR_KEY)
        .ok()
        .flatten()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    Ok(resolve_companion_dir_from(configured.as_deref(), default))
}

/// The three absolute model paths the engine loads, plus the engine log file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnginePaths {
    /// The main quantized model (`manifest` id `model`).
    pub model: PathBuf,
    /// The multimodal projector (`manifest` id `vision`) — loaded in ST-5.
    pub mmproj: PathBuf,
    /// The MTP draft model (`manifest` id `mtp`) — loaded in ST-4.
    pub mtp: PathBuf,
    /// The engine log file (points llama.cpp's logger at the companion dir).
    pub log: Option<String>,
}

impl EnginePaths {
    /// Resolve the three model paths for `models_dir` + `manifest` through the
    /// SHARED manifest rule (never a literal, never a settings override).
    pub fn resolve(models_dir: &Path, manifest: &ModelManifest) -> Self {
        let path_for = |id: &str| {
            manifest
                .files
                .iter()
                .find(|spec| spec.id == id)
                .map(|spec| file_path(models_dir, manifest, spec))
                .unwrap_or_default()
        };
        Self {
            model: path_for("model"),
            mmproj: path_for("vision"),
            mtp: path_for("mtp"),
            log: None,
        }
    }

    /// Attach the engine log file path (rendered as a string, since that is what
    /// `runtime::log::set_file` takes).
    pub fn with_log(mut self, companion_dir: &Path) -> Self {
        self.log = Some(engine_log_path(companion_dir).to_string_lossy().into_owned());
        self
    }
}

/// Resolve [`EnginePaths`] for the app's current models dir + manifest and
/// refuse with the DEPARTMENT-SPECIFIC typed code when a required file is
/// absent or the wrong size (a missing projector is `MmprojInitFailed`, a
/// missing draft `MtpInitFailed`, anything else `ModelMissing`).
///
/// The models dir and manifest are resolved through the SHARED helpers, so the
/// engine honours the same override seam the setup surface uses.
pub fn resolve_for_app(
    models_dir: &Path,
    manifest: &ModelManifest,
) -> Result<EnginePaths, (CompanionEngineErrorCode, String)> {
    let missing = missing_files(models_dir, manifest);
    if !missing.is_empty() {
        let first_id = missing
            .first()
            .map(|status| status.id.as_str())
            .unwrap_or("model");
        let names: Vec<&str> = missing.iter().map(|status| status.relative_path.as_str()).collect();
        let detail = format!(
            "missing model file(s): {} — open Companion setup to download them.",
            names.join(", ")
        );
        return Err((CompanionEngineErrorCode::for_missing_file(first_id), detail));
    }
    Ok(EnginePaths::resolve(models_dir, manifest))
}

/// Resolve the models dir + manifest for an app handle, attach the engine log
/// path under the configured companion dir, then delegate to
/// [`resolve_for_app`].
///
/// The companion dir comes from [`resolve_companion_dir`], so the
/// per-environment `llama_server_companion_dir` override keeps working
/// unchanged (AC-27).
pub fn resolve_for_handle(
    app: &tauri::AppHandle,
) -> Result<EnginePaths, (CompanionEngineErrorCode, String)> {
    let paths = resolve_for_app(&resolve_models_dir(app), &resolve_manifest(app))?;
    match resolve_companion_dir(app) {
        Ok(dir) => {
            // Best-effort: create the dir so llama.cpp can open the log file.
            let _ = std::fs::create_dir_all(&dir);
            Ok(paths.with_log(&dir))
        }
        // A companion-dir resolution failure degrades to stderr logging, never a
        // start refusal — the log path is not load-bearing.
        Err(_) => Ok(paths),
    }
}

/// The engine log file path inside the companion dir (an explicit path, so the
/// log lives with the other companion artifacts rather than in a temp dir).
pub fn engine_log_path(companion_dir: &Path) -> PathBuf {
    companion_dir.join(ENGINE_LOG_FILENAME)
}

/// The main model's id (the manifest `model` spec's file stem), for the status
/// surface's `modelId`.
///
/// A pure function of the resolved path (never a log parse).
pub fn model_id_for(path: &Path) -> Option<String> {
    path.file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .filter(|stem| !stem.is_empty())
}

/// Build the model parameters for `mode`'s projection, enabling MTP weight
/// loading (the pinned GGUF ships MTP layers; ST-4 drives the session).
///
/// `gpu_layers` is the caller's projection (`0` for CPU-only, `u32::MAX` for
/// full offload), so the offload request is decided by [`super::device::project`]
/// — never re-derived here. This is the INERT entry the production load does NOT
/// use (it passes the session's resolved configuration to [`model_params_with`]),
/// and it carries the BAKED shipped mapping mode
/// ([`super::engine_config::SHIPPED_MMAP`]) — so the convenience path (the
/// kv-cache probe and test contexts) cannot keep mapping weights while the engine
/// does not.
pub fn model_params(gpu_layers: u32) -> LlamaModelParams {
    model_params_with(gpu_layers, super::engine_config::SHIPPED_MMAP.is_on())
}

/// Build the model parameters with the resolved mapping mode (Spec #3281, ST-3).
///
/// The pinned `llama-cpp-4` binding has no `with_use_mmap` builder: its mmap
/// choice is the model's LOAD MODE (`LlamaLoadMode`, read back through
/// [`LlamaModelParams::use_mmap`]). `on` is therefore the crate default
/// ([`LlamaLoadMode::Auto`]) and is NOT re-stated — an unset lever must leave the
/// params byte-identical — while `off` selects [`LlamaLoadMode::None`], which is
/// exactly the reference launch's `--load-mode none`.
pub fn model_params_with(gpu_layers: u32, use_mmap: bool) -> LlamaModelParams {
    let params = LlamaModelParams::default()
        .with_n_gpu_layers(gpu_layers)
        .with_load_mtp(true);
    if use_mmap {
        params
    } else {
        params.with_load_mode(LlamaLoadMode::None)
    }
}

/// Load the main model from the resolved path with `params`.
pub fn load_model(
    backend: &llama_cpp_4::llama_backend::LlamaBackend,
    model_path: &Path,
    params: &LlamaModelParams,
) -> Result<LlamaModel, (CompanionEngineErrorCode, String)> {
    LlamaModel::load_from_file(backend, model_path, params).map_err(|error| {
        (
            CompanionEngineErrorCode::ModelLoadFailed,
            format!(
                "the model file {} could not be loaded: {error}",
                model_path.display()
            ),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::companion::models::default_manifest;

    #[test]
    fn engine_paths_resolve_through_the_shared_manifest_rule() {
        let manifest = default_manifest();
        let models_dir = Path::new("C:/fredo-models");
        let paths = EnginePaths::resolve(models_dir, &manifest);

        // The main model is exactly the shared `file_path` join.
        let model_spec = manifest.files.iter().find(|spec| spec.id == "model").expect("model spec");
        assert_eq!(paths.model, file_path(models_dir, &manifest, model_spec));

        // And the mmproj / mtp ids map to their own manifest entries.
        let vision_spec = manifest.files.iter().find(|spec| spec.id == "vision").expect("vision");
        let mtp_spec = manifest.files.iter().find(|spec| spec.id == "mtp").expect("mtp");
        assert_eq!(paths.mmproj, file_path(models_dir, &manifest, vision_spec));
        assert_eq!(paths.mtp, file_path(models_dir, &manifest, mtp_spec));

        // The MTP file keeps its nested `MTP/` segment (never a flattened path).
        assert!(paths.mtp.ends_with("MTP/mtp-gemma-4-E2B-it-Q4_0.gguf"));

        // No log file is attached unless the caller supplies a companion dir.
        assert!(paths.log.is_none());
    }

    #[test]
    fn main_model_is_the_default_manifest_model_file() {
        let manifest = default_manifest();
        let path = EnginePaths::resolve(Path::new("C:/fredo-models"), &manifest).model;
        assert!(path.ends_with("gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf"));
    }

    /// The log path is compared as a `Path`, not as a string: `Path::join` on
    /// Windows legitimately renders a base with forward slashes as
    /// `C:/data/companion\companion-engine.log` (mixed separators, still one
    /// valid absolute path). The product has no string consumer — the only
    /// reader is `set_file` → `fopen`, which accepts mixed separators — so the
    /// pin is Path equality against the product's own function.
    #[test]
    fn with_log_attaches_the_engine_log_in_the_companion_dir() {
        let manifest = default_manifest();
        let paths = EnginePaths::resolve(Path::new("C:/fredo-models"), &manifest)
            .with_log(Path::new("C:/data/companion"));
        let log = paths.log.as_deref().expect("a companion dir must attach a log path");
        assert_eq!(Path::new(log), engine_log_path(Path::new("C:/data/companion")));
    }

    #[test]
    fn model_id_is_the_file_stem_of_the_resolved_path() {
        let path = Path::new("C:/fredo-models/gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf");
        assert_eq!(
            model_id_for(path).as_deref(),
            Some("gemma-4-E2B-it-qat-UD-Q4_K_XL")
        );
        assert_eq!(model_id_for(Path::new("")), None);
    }

    #[test]
    fn engine_log_lives_in_the_companion_dir() {
        let path = engine_log_path(Path::new("C:/data/companion"));
        assert_eq!(path, Path::new("C:/data/companion/companion-engine.log"));
    }

    #[test]
    fn resolve_for_app_names_every_absent_file() {
        let dir = tempfile::tempdir().expect("tempdir");
        let manifest = default_manifest();
        let (_code, detail) = resolve_for_app(dir.path(), &manifest).expect_err("refusal");
        assert!(detail.starts_with("missing model file(s): "), "detail: {detail}");
        assert!(detail.contains("gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf"));
        assert!(detail.contains("gemma-4-e2b-it-qat/mmproj-BF16.gguf"));
        assert!(detail.contains("gemma-4-e2b-it-qat/MTP/mtp-gemma-4-E2B-it-Q4_0.gguf"));
    }

    #[test]
    fn resolve_for_app_refuses_when_a_required_file_is_absent() {
        let dir = tempfile::tempdir().expect("tempdir");
        let manifest = default_manifest();
        let error = resolve_for_app(dir.path(), &manifest).expect_err("a missing model must refuse");
        // The main model is first in the manifest, so the classification is the
        // main-model code (a missing projector/draft would map to its subsystem).
        assert_eq!(error.0, CompanionEngineErrorCode::ModelMissing);
        assert!(error.1.contains("missing model file(s)"));
    }

    #[test]
    fn model_params_request_the_given_offload_and_load_mtp_weights() {
        let cpu = model_params(0);
        assert_eq!(cpu.n_gpu_layers(), 0);
        assert!(cpu.load_mtp());

        let full = model_params(u32::MAX);
        // The crate clamps to i32::MAX = every layer.
        assert_eq!(full.n_gpu_layers(), i32::MAX);
        assert!(full.load_mtp());
    }

    /// Spec #3281 ST-3: the mmap axis is the model's LOAD MODE, and the
    /// CONSTRUCTED params read it back — so `requested` and `effective` are
    /// compared against the binding's own getter, not against a copied literal.
    ///
    /// The `on` leg is the inert control: it must reproduce the crate default
    /// (mmap possible) without the builder being called.
    #[test]
    fn model_params_carry_the_resolved_mmap_axis() {
        let on = model_params_with(u32::MAX, true);
        assert!(
            on.use_mmap(),
            "the shipped mapping mode must report mmap possible"
        );
        assert_eq!(on.load_mode(), LlamaModelParams::default().load_mode());
        assert_eq!(on.n_gpu_layers(), i32::MAX);
        assert!(on.load_mtp());

        let off = model_params_with(u32::MAX, false);
        assert!(
            !off.use_mmap(),
            "the `off` arm must report mmap NOT used (the reference --load-mode none)"
        );
        assert!(!off.use_mlock(), "`off` is not the mlock arm");
        assert_eq!(off.n_gpu_layers(), i32::MAX);
        assert!(off.load_mtp());
    }

    /// Spec #3281 ST-10: the convenience entry carries the BAKED shipped mapping
    /// mode, so it cannot silently keep mapping weights while the engine does not.
    /// Before the bake this entry hardcoded `true`; the assertion follows the
    /// SYMBOL, and the opposite arm is derived from it (never spelled `true`), so
    /// a later re-bake does not turn this into a booby trap.
    ///
    /// The discriminating control is the OTHER arm of the same builder: it must
    /// disagree, so a builder that ignores its argument cannot pass both rows.
    #[test]
    fn model_params_carry_the_shipped_mmap_mode() {
        let shipped = model_params(u32::MAX);
        assert_eq!(
            shipped.use_mmap(),
            super::super::engine_config::SHIPPED_MMAP.is_on(),
            "the convenience entry must read the shipped mmap default, not a literal"
        );
        let opposite = model_params_with(u32::MAX, !super::super::engine_config::SHIPPED_MMAP.is_on());
        assert_ne!(
            opposite.use_mmap(),
            shipped.use_mmap(),
            "the builder must honour its argument (the mode is discriminating)"
        );
        assert!(shipped.load_mtp(), "the shipped entry still loads MTP weights");
    }

    // ── The companion directory (moved from the retired process.rs) ──────────

    #[test]
    fn default_companion_dir_appends_the_companion_subdir() {
        let app_data = PathBuf::from(r"C:\data\fredo");
        assert_eq!(
            default_companion_dir(&app_data),
            app_data.join("companion")
        );
    }

    #[test]
    fn resolve_companion_dir_from_prefers_a_non_blank_trimmed_override() {
        let default = PathBuf::from(r"C:\data\fredo\companion");

        assert_eq!(
            resolve_companion_dir_from(
                Some(r"C:\Code\fredo\.runtime\companion\"),
                default.clone()
            ),
            PathBuf::from(r"C:\Code\fredo\.runtime\companion\")
        );
        // Surrounding whitespace is trimmed off the override.
        assert_eq!(
            resolve_companion_dir_from(Some("  C:\\runtime\\companion  "), default.clone()),
            PathBuf::from(r"C:\runtime\companion")
        );
    }

    #[test]
    fn resolve_companion_dir_from_falls_back_when_blank_or_absent() {
        let default = PathBuf::from(r"C:\data\fredo\companion");

        assert_eq!(resolve_companion_dir_from(None, default.clone()), default);
        assert_eq!(
            resolve_companion_dir_from(Some(""), default.clone()),
            default
        );
        assert_eq!(
            resolve_companion_dir_from(Some("   "), default.clone()),
            default
        );
        assert_eq!(
            resolve_companion_dir_from(Some("\t\n"), default.clone()),
            default
        );
    }
}

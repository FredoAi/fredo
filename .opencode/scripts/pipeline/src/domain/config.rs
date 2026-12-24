//! Pipeline config — `.opencode/pipeline.json` as typed data.

use crate::prelude::*;

// ── Pipeline config (loaded from .opencode/pipeline.json) ────────────────────

pub(crate) static CONFIG: OnceLock<PipelineConfig> = OnceLock::new();


#[derive(Deserialize)]
pub(crate) struct PipelineConfig {
    pub(crate) phases: BTreeMap<String, PhaseConfig>,
    pub(crate) transitions: HashMap<String, bool>,
    pub(crate) issue_types: HashMap<String, IssueTypeConfig>,
    pub(crate) blocked: BlockedConfig,
    pub(crate) project: Option<ProjectConfig>,
    pub(crate) agents: HashMap<String, AgentConfig>,
}


#[derive(Deserialize)]
pub(crate) struct PhaseConfig {
    pub(crate) order: u32,
    pub(crate) exit_guard: String,
    pub(crate) owner: String,
}


#[derive(Deserialize)]
pub(crate) struct IssueTypeConfig {
    pub(crate) start_phase: String,
}


#[derive(Deserialize)]
pub(crate) struct BlockedConfig {
    pub(crate) label: String,
}


/// GitHub project (v2) Status-field sync config (#3590): the machine mirrors the
/// phase onto the project's Status single-select as its 1:1 mirror. `status_by_phase`
/// maps a phase/canceled key to its Status option NAME — the option id is resolved by
/// exact NAME at sync time (never a stored or hardcoded option id), so the human's
/// option-id set is never duplicated in config.
#[derive(Deserialize)]
pub(crate) struct ProjectConfig {
    pub(crate) id: String,
    pub(crate) status_field_id: String,
    pub(crate) status_by_phase: BTreeMap<String, String>,
}


#[derive(Deserialize)]
pub(crate) struct AgentConfig {
    pub(crate) playbook: String,
}


pub(crate) fn load_config() -> anyhow::Result<&'static PipelineConfig> {
    if let Some(c) = CONFIG.get() {
        return Ok(c);
    }
    let root = project_root()?;
    let path = root.join(".opencode").join("pipeline.json");
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| anyhow::anyhow!("cannot read {}: {}", path.display(), e))?;
    let cfg: PipelineConfig = serde_json::from_str(&raw)
        .map_err(|e| anyhow::anyhow!("invalid pipeline.json: {}", e))?;
    Ok(CONFIG.get_or_init(|| cfg))
}

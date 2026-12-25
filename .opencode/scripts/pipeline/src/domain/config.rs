//! Pipeline config — `.opencode/pipeline.json` as typed data.

use crate::prelude::*;

// ── Pipeline config (loaded from .opencode/pipeline.json) ────────────────────

pub(crate) static CONFIG: OnceLock<PipelineConfig> = OnceLock::new();


#[derive(Deserialize)]
pub(crate) struct PipelineConfig {
    pub(crate) phases: BTreeMap<String, PhaseConfig>,
    pub(crate) transitions: HashMap<String, bool>,
    pub(crate) issue_types: HashMap<String, IssueTypeConfig>,
    /// The classification-label vocabulary (#3591): the ONE source for the
    /// `area:*` / `feature:*` / `revision:*` families. Nothing mirrors it — every
    /// refusal renders its `allowed:` list FROM here, so a message cannot drift
    /// from its predicate. NOT `#[serde(default)]`: a missing object is a loud
    /// config error, never a silently empty vocabulary.
    pub(crate) labels: LabelsConfig,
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
    /// The canonical native GitHub Issue Type name (`Feature`/`Bug`/`Task`) — the
    /// ONLY value ever sent to `gh issue create --type` (#3591). Type lives on the
    /// issue's native Issue Type, never on a `type:*` label.
    pub(crate) native: String,
    pub(crate) start_phase: String,
}


/// The classification-label vocabulary (#3591). `areas`/`features` hold BARE
/// slugs (`pipeline`, not `area:pipeline`); the rendered label is
/// `area:<slug>` / `feature:<slug>`. `revision_intent` maps the `--intent` token
/// (`fix`/`enhancement`) to the label the machine applies.
#[derive(Deserialize)]
pub(crate) struct LabelsConfig {
    pub(crate) areas: Vec<String>,
    pub(crate) features: Vec<String>,
    pub(crate) revision_intent: BTreeMap<String, String>,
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

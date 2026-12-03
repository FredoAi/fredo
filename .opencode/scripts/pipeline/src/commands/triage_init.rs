//! `triage-init` — seed the A2A planning file.

use crate::prelude::*;


/// `triage-init` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    ensure_triage_a2a(issue, &a.actor)?;
    Ok(())
}


/// Resolve the ephemeral A2A working file for a feature issue.
pub(crate) fn triage_a2a_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("triage.md"))
}


/// Idempotently seed the ephemeral A2A working file from the triage template.
/// Returns a note when created. Used by the `triage-init` action and as an auto
/// side-effect of `intake → triage`.
pub(crate) fn ensure_triage_a2a(issue: u32, actor: &str) -> anyhow::Result<Option<String>> {
    let path = triage_a2a_path(issue)?;
    if path.exists() {
        return Ok(None);
    }
    let root = project_root()?;
    let title = get_issue(issue)?
        .map(|i| i.title)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| anyhow::anyhow!("cannot resolve the title of #{} (pass --title)", issue))?;
    let template = root.join("docs").join("agentic-pipeline").join("templates").join("triage-plan-template.md");
    let raw = std::fs::read_to_string(&template)
        .map_err(|_| anyhow::anyhow!("triage template not found (create docs/agentic-pipeline/templates/triage-plan-template.md)"))?;
    let backlog = format!("#{}", issue);
    let seeded = raw
        .replace("{{issue}}", &issue.to_string())
        .replace("<issue>", &issue.to_string())
        .replace("{{title}}", &title)
        .replace("<title>", &title)
        .replace("{{backlog}}", &backlog)
        .replace("<backlog>", &backlog);
    let body = format!("{}{}\n## Discussion\n", TRIAGE_A2A_HEADER, seeded.trim_end());
    std::fs::create_dir_all(path.parent().unwrap())?;
    std::fs::write(&path, &body)?;
    println!("TRIAGE A2A FILE CREATED: {}", path.display());
    append_event(issue, "triage-init", actor, "triage", "success", &path.to_string_lossy().to_string())?;
    Ok(Some(format!("A2A file `{}` seeded", path.display())))
}


/// Working-conventions header prepended to every triage A2A file. The triage
/// planners write under their own sections and converse in `## Discussion`
/// instead of GitHub comments; the converged plan is written back via
/// `update-plan` and the SM posts the 'Triage converged' marker.
pub(crate) const TRIAGE_A2A_HEADER: &str = "\
<!-- A2A working file for the triage cluster. Ephemeral scratch (gitignored).
     Each planner writes under its own section and appends agent-tagged lines
     to ## Discussion. The converged result is assembled into the GitHub plan by
     the triage -> implementation transition, and the orchestrator posts the
     'Triage converged' marker. -->

";

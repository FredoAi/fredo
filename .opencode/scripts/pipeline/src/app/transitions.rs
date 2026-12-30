//! The transition flow — phase resolution from the event log, plan assembly, project
//! status sync, and the tests-commit root-checkout follow-up.

use crate::prelude::*;


pub(crate) fn current_phase(issue: u32) -> anyhow::Result<Phase> {
    // The event log is the SINGLE phase authority (#3590): the resolved phase is
    // the issue's RECORDED phase, defaulting to `backlog` when the issue has no
    // log or no `phase.started`. Signature unchanged for every existing caller.
    Ok(recorded_phase(issue).unwrap_or(Phase::Backlog))
}


/// Find the open issue that is the Implementation Plan **for feature `issue`**.
/// Single-issue model: the plan is a `## Triage Plan` comment on the feature
/// issue — NO separate plan issue is created — so this always returns `None`.
/// Kept as a legacy fallback only (pre-refactor specs that still carry a plan
/// issue retain evidence resolution); new specs never have one.
pub(crate) fn find_impl_plan(issue: u32) -> Option<u32> {
    let _ = issue;
    None
}


/// The plan-assembly parity refusal (ST-2, #3613): the extractor's captured
/// non-blank line count for a required plan section is shorter than the section's
/// authored source span. SHAPE only — a dropped tail, never meaning.
pub(crate) struct ParityMismatch {
    pub(crate) section: String,
    pub(crate) authored_lines: usize,
    pub(crate) captured_lines: usize,
}

impl std::fmt::Display for ParityMismatch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "REFUSED: plan assembly parity \u{2014} section '{}' captured {} non-blank line(s) against {} authored; the assembly would drop {} line(s). This leg checks SHAPE only (a dropped tail), never meaning.",
            self.section,
            self.captured_lines,
            self.authored_lines,
            self.authored_lines.saturating_sub(self.captured_lines)
        )
    }
}


/// **The plan-assembly parity leg** (ST-2, #3613; guard `plan_assembly_parity`,
/// G-603). Compares the extractor's captured span (non-blank line count, trailing
/// blanks dropped — trim-invariant) against the section's authored source span
/// (`authored_section_nonblank_lines`: heading line exclusive to the next KNOWN
/// A2A top-level heading, or EOF). Refuses when `captured_nonblank <
/// authored_nonblank` (materiality = one non-blank line). The leg checks SHAPE
/// only (a dropped tail), never meaning.
pub(crate) fn plan_assembly_parity(a2a: &str, key: &str, captured: &str) -> Result<(), ParityMismatch> {
    let captured_lines = captured.trim_end().lines().filter(|l| !l.trim().is_empty()).count();
    let Some(authored_lines) = authored_section_nonblank_lines(a2a, plan_heading(key)) else {
        // The authored file carries no such heading: nothing was extracted to
        // compare (the assembly only fills non-empty sections).
        return Ok(());
    };
    if captured_lines < authored_lines {
        return Err(ParityMismatch { section: key.to_string(), authored_lines, captured_lines });
    }
    Ok(())
}


/// Assemble the plan at the `triage → implementation` transition into the
/// `## Triage Plan` timeline-comment draft (`.opencode/tmp/<issue>/triage-plan.md`),
/// which the transition's `post_pending_comments` then auto-posts ON the feature
/// issue. Single-issue model: no separate Implementation Plan issue is created —
/// the feature issue is the only issue per spec and carries the plan as a comment.
/// Returns `Some(())` when the draft was written (idempotent).
///
/// ST-2 (#3613): every extracted required section runs the parity leg BEFORE the
/// replace; a materially short capture refuses the whole assembly — no
/// `triage-plan.md` draft is written and no `assemble-plan` event is appended —
/// recording the `guard.fired` (G-603) event and printing the refusal literal.
pub(crate) fn assemble_impl_plan(issue: u32, actor: &str) -> anyhow::Result<Option<()>> {
    let a2a_path = triage_a2a_path(issue)?;
    let a2a = std::fs::read_to_string(&a2a_path)
        .map_err(|_| anyhow::anyhow!("A2A file missing at {} — run triage-init (or transition intake→triage) first", a2a_path.display()))?;
    let title = get_issue(issue)?
        .map(|i| i.title)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| anyhow::anyhow!("cannot resolve the title of #{}", issue))?;
    let mut body = seed_triage_plan_body(&title)?
        .replace("#<TBD>", &format!("#{}", issue))
        .replace("{{issue}}", &issue.to_string())
        .replace("<issue>", &issue.to_string());
    let mut filled: Vec<String> = Vec::new();
    for key in PLAN_KEYS {
        let content = section(&a2a, plan_heading(key));
        if !content.trim().is_empty() {
            if let Err(mismatch) = plan_assembly_parity(&a2a, key, &content) {
                let msg = mismatch.to_string();
                let authored_s = mismatch.authored_lines.to_string();
                let captured_s = mismatch.captured_lines.to_string();
                let _ = append_event_attrs(
                    issue,
                    "guard.fired",
                    actor,
                    "implementation",
                    "blocked",
                    &msg,
                    &[
                        ("guardId", "G-603"),
                        ("guardKey", "plan_assembly_parity"),
                        ("failureClass", "plan_section_truncated_in_assembly"),
                        ("site", "assemble-plan"),
                        ("section", mismatch.section.as_str()),
                        ("authored_lines", authored_s.as_str()),
                        ("captured_lines", captured_s.as_str()),
                    ],
                );
                println!("{}", msg);
                anyhow::bail!(msg);
            }
            body = replace_section(&body, key, &content.trim_end())?;
            filled.push(key.to_string());
        }
    }
    // The `## Triage Plan` timeline draft must carry the agent footer (anti-spoofing).
    if !body.to_lowercase().contains("*authored by") {
        body.push_str("\n\n*Authored by Orchestrator*");
    }
    // Mirror the assembled plan's story-point total onto the Project `Size` and
    // `Estimate` fields (#3600 ST-3, R-1.2 / R-3.1). Placement is load-bearing: the
    // write runs AFTER the assembled `body` is complete — so it parses the IN-MEMORY
    // body, never the posted comment, which does not exist yet — and strictly BEFORE
    // `post_pending_comments` posts the `## Triage Plan`. The absence arm (no canonical
    // effort line) prints the shared `NO_EFFORT_NOTE` and issues NO project write.
    let _ = sync_project_size_estimate(issue, Phase::Implementation.as_str(), &body);
    let draft_dir = project_root()?.join(".opencode").join("tmp").join(issue.to_string());
    std::fs::create_dir_all(&draft_dir)?;
    let draft = draft_dir.join("triage-plan.md");
    std::fs::write(&draft, &body)?;
    let filled_note = if filled.is_empty() { "none".to_string() } else { filled.join(", ") };
    println!("TRIAGE PLAN DRAFTED: {} (sections: {})", draft.display(), filled_note);
    append_event(issue, "assemble-plan", actor, "implementation", "success", &format!("triage plan drafted (sections: {})", filled_note))?;
    Ok(Some(()))
}



/// GitHub project (v2) Status sync (#3590): the issue's phase is mirrored 1:1 onto
/// the configured project's Status single-select field. The project item is resolved
/// from the issue's GraphQL node id (`node(id:$id){ … on Issue { projectItems(first:100)
/// { nodes { id project { id } } } } }` matched on the configured `project.id`; no
/// project-wide scan), and the Status option id is resolved by exact NAME from the
/// project's Status field at sync time (asserting the configured `status_field_id`),
/// so config stores no option id.
///
/// **Self-healing provisioning (#3624):** when the mapped Status option NAME is absent
/// from the project's Status field, the sync appends every missing pipeline Status
/// option (the `status_by_phase` NAMEs absent from the field, in canonical phase order)
/// through ONE `updateProjectV2Field(input:{fieldId, singleSelectOptions:[…]})`
/// mutation, re-reads the field, re-resolves the mapped option id by exact NAME and
/// sets the item's Status — the board shows the real phase in the same run. The payload
/// ECHOES every existing option with its `id`/`name`/`description`/`color` (GitHub
/// replaces the option list wholesale, so an un-echoed option would be dropped) and
/// appends each missing NAME as `{name, description:"", color:GRAY}` with no id. A
/// successful provisioning records the non-failure event `project.status_provisioned`
/// (attrs `site`, `phase`, `status`, `provisioned`) and prints
/// `PROJECT STATUS PROVISIONED: #<N> <phase> -> <Status>: <names>`. A converged field
/// (mapped option present) issues NO `updateProjectV2Field` call.
///
/// **Visible failure, phase-safe:** any failure (node-id read, field/options read,
/// item lookup, add, update) is recorded as a `state_machine.failure` event
/// (`site=sync-project-status`, `phase`, `reason`, `status`) AND surfaced on stdout
/// with the literal `PROJECT STATUS SYNC FAILED: #<N> <phase> -> <Status>: <reason>` —
/// never the old silent `— skipping` success. The sync is a ONE-WAY mirror: a failure
/// never aborts the action and never changes the resolved phase (the event log is the
/// phase authority).
///
/// **Every id is passed with `-f` (raw string), never `-F`** (#3071): `gh` coerces an
/// all-digit `-F` value to an Int, and GitHub rejects an Int against a GraphQL `String!`
/// variable (`Could not coerce value … to String`); `-f` sends the value as a raw string.
pub(crate) enum SyncOutcome {
    /// The Status option was set (the item was found or added, the option resolved by NAME).
    Applied,
    /// A legitimate no-op: no project configured, or no Status mapped for this phase key.
    Skipped,
    /// The sync failed. The failure has already been recorded as a
    /// `state_machine.failure` event and printed with the `PROJECT STATUS SYNC FAILED:`
    /// literal; the reason is carried for callers that wish to surface it further.
    Failed(String),
}

pub(crate) fn sync_project_status(issue: u32, phase: &str) -> SyncOutcome {
    match sync_project_status_inner(issue, phase) {
        Ok(outcome) => outcome,
        Err(e) => {
            let reason = e.to_string();
            let status = status_name_for(phase).unwrap_or_default();
            let _ = append_event_attrs(
                issue,
                "state_machine.failure",
                "pipeline-state",
                phase,
                "failure",
                &format!("project-status sync failed ({}): {}", phase, reason),
                &[("site", "sync-project-status"), ("phase", phase), ("reason", reason.as_str()), ("status", status.as_str())],
            );
            println!("PROJECT STATUS SYNC FAILED: #{} {} -> {}: {}", issue, phase, status, reason);
            SyncOutcome::Failed(reason)
        }
    }
}


/// Read a `SyncOutcome`'s carried failure reason (the payload of `Failed`), `None`
/// otherwise. This is the read site for the outcome vocabulary: the sync's callers
/// keep running after a failure (the event log is the phase authority), and this names
/// the reason they may surface.
pub(crate) fn sync_failure_reason(outcome: &SyncOutcome) -> Option<&str> {
    match outcome {
        SyncOutcome::Failed(reason) => Some(reason.as_str()),
        SyncOutcome::Applied | SyncOutcome::Skipped => None,
    }
}


/// The configured Status option NAME for a phase/canceled key (best-effort; renders
/// the failure literal even when the sync failed before resolving the option).
fn status_name_for(phase: &str) -> Option<String> {
    load_config()
        .ok()
        .and_then(|c| c.project.as_ref())
        .and_then(|p| p.status_by_phase.get(phase).cloned())
}


/// The fallible body of `sync_project_status`. Every failure returns `Err` so the
/// caller records and surfaces it; the only `Ok` early-returns are the legitimate
/// no-ops (no project configured / no Status mapping for the phase key).
pub(crate) fn sync_project_status_inner(issue: u32, phase: &str) -> anyhow::Result<SyncOutcome> {
    let cfg = load_config()?;
    let project = match cfg.project.as_ref() {
        Some(p) => p,
        None => return Ok(SyncOutcome::Skipped), // no project configured — status sync is a no-op
    };
    let status_name = match project.status_by_phase.get(phase) {
        Some(s) => s.clone(),
        None => return Ok(SyncOutcome::Skipped), // no Status mapping for this phase — skip
    };
    let owner_repo = gh_repo()?;
    // Resolve the issue's GraphQL node id (REST exposes it as `node_id`).
    let node_id = run_gh(&["api", &format!("repos/{}/issues/{}", owner_repo, issue), "--jq", ".node_id"])?
        .trim()
        .to_string();
    // Resolve (or mint) the issue's project item id — the ONE shared implementation
    // (`resolve_project_item_id`), so the issue-scoped lookup + `addProjectV2ItemById`
    // exist ONCE across every project-field writer (G-494). The two query TEXTS were
    // moved there byte-identical; the node-id-empty and item-missing refusals live there.
    let item_id = resolve_project_item_id(issue, &project.id, &node_id)?;

    // Query 2 — the Status single-select field + its options (`id`, `name`,
    // `description`, `color`), resolved by NAME. The configured `status_field_id` is
    // ASSERTED so a mis-pointed field fails loudly instead of writing to the wrong
    // field. A mapped option that is ABSENT triggers the self-healing provisioning
    // below (#3624) — every missing pipeline Status option is appended through ONE
    // `updateProjectV2Field` mutation that echoes each existing option with its id.
    let options = read_status_field(&project.id, &project.status_field_id)?;
    let option_id = match find_status_option(&options, &status_name) {
        Some(id) => id,
        None => {
            let required = required_status_option_names(cfg);
            let missing = missing_status_option_names(&options, &required);
            provision_status_options(&project.id, &project.status_field_id, &options, &missing)?;
            let reread = read_status_field(&project.id, &project.status_field_id)?;
            let Some(id) = find_status_option(&reread, &status_name) else {
                anyhow::bail!(
                    "option '{}' not found in the Status field options after provisioning",
                    status_name
                );
            };
            let names = missing.join(",");
            append_event_attrs(
                issue,
                "project.status_provisioned",
                "pipeline-state",
                phase,
                "success",
                &format!("project-status sync provisioned missing Status option(s): {}", names),
                &[
                    ("site", "sync-project-status"),
                    ("phase", phase),
                    ("status", status_name.as_str()),
                    ("provisioned", names.as_str()),
                ],
            )?;
            println!("PROJECT STATUS PROVISIONED: #{} {} -> {}: {}", issue, phase, status_name, names);
            id
        }
    };

    // Set the Status field to the phase's NAME-resolved option.
    let q_upd = "mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){ updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){ projectV2Item{ id } } }";
    run_gh(&["api", "graphql", "-f", &format!("query={}", q_upd), "-f", &format!("p={}", project.id), "-f", &format!("i={}", item_id), "-f", &format!("f={}", project.status_field_id), "-f", &format!("o={}", option_id)])?;
    println!("[project-status] #{} → Status '{}'", issue, status_name);
    Ok(SyncOutcome::Applied)
}


// ── Status option provisioning (#3624) ───────────────────────────────────────

/// One option of the Project `Status` single-select field, as the sync reads it. The
/// provisioning mutation must ECHO every existing option with its `id`/`name`/
/// `description`/`color` (the field update replaces the option list wholesale), which
/// is why the read carries all four values.
pub(crate) struct StatusOption {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) description: String,
    pub(crate) color: String,
}


/// Read the Project `Status` single-select field's options (`id`, `name`, `description`,
/// `color`) and ASSERT the configured `status_field_id`, so a mis-pointed field fails
/// loudly instead of writing to the wrong field. Used for the initial read and for the
/// post-provisioning re-read.
pub(crate) fn read_status_field(project_id: &str, expected_field_id: &str) -> anyhow::Result<Vec<StatusOption>> {
    let q_field = "query($p:ID!){ node(id:$p){ ... on ProjectV2 { field(name:\"Status\"){ ... on ProjectV2SingleSelectField { id options { id name description color } } } } } }";
    let field = run_gh(&["api", "graphql", "-f", &format!("query={}", q_field), "-f", &format!("p={}", project_id)])?;
    let fv: serde_json::Value = serde_json::from_str(&field)?;
    let field_node = &fv["data"]["node"]["field"];
    let field_id = field_node["id"].as_str().unwrap_or_default();
    if field_id != expected_field_id {
        anyhow::bail!(
            "Status field id mismatch: the project reports '{}', config expects '{}'",
            field_id, expected_field_id
        );
    }
    let options = field_node["options"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|o| StatusOption {
                    id: o["id"].as_str().unwrap_or_default().to_string(),
                    name: o["name"].as_str().unwrap_or_default().to_string(),
                    description: o["description"].as_str().unwrap_or_default().to_string(),
                    // A legacy option missing its color is filled with the GitHub
                    // default `GRAY` so the document literal stays valid.
                    color: o["color"].as_str().filter(|c| !c.is_empty()).unwrap_or("GRAY").to_string(),
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(options)
}


/// Resolve a Status option's id by exact NAME (case-sensitive). An option whose id is
/// empty/missing counts as not found — the shipped lookup's predicate.
fn find_status_option(options: &[StatusOption], name: &str) -> Option<String> {
    options
        .iter()
        .find(|o| o.name == name)
        .map(|o| o.id.clone())
        .filter(|id| !id.is_empty())
}


/// The pipeline's required Status option NAMEs, in canonical order: every phase in
/// `cfg.phases` sorted by `PhaseConfig.order` ascending (backlog 0 .. done 7), each
/// mapped through `project.status_by_phase`; then the `canceled` key; then any other
/// `status_by_phase` key in BTreeMap key order. Deduplicated, first occurrence kept.
pub(crate) fn required_status_option_names(cfg: &PipelineConfig) -> Vec<String> {
    let Some(project) = cfg.project.as_ref() else {
        return Vec::new();
    };
    let mut phases: Vec<(&str, u32)> = cfg
        .phases
        .iter()
        .map(|(key, p)| (key.as_str(), p.order))
        .collect();
    phases.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(b.0)));
    let mut names: Vec<String> = Vec::new();
    for (key, _) in &phases {
        push_unique_status_name(&mut names, project.status_by_phase.get(*key));
    }
    push_unique_status_name(&mut names, project.status_by_phase.get("canceled"));
    for (key, name) in &project.status_by_phase {
        if key.as_str() != "canceled" && !cfg.phases.contains_key(key) {
            push_unique_status_name(&mut names, Some(name));
        }
    }
    names
}


/// Append `name` to `names` unless it is absent or already present (first occurrence kept).
fn push_unique_status_name(names: &mut Vec<String>, name: Option<&String>) {
    if let Some(name) = name {
        if !names.contains(name) {
            names.push(name.clone());
        }
    }
}


/// The required NAMEs absent from `existing` by exact NAME (case-sensitive), in
/// `required` order.
pub(crate) fn missing_status_option_names(existing: &[StatusOption], required: &[String]) -> Vec<String> {
    required
        .iter()
        .filter(|name| !existing.iter().any(|o| o.name.as_str() == name.as_str()))
        .cloned()
        .collect()
}


/// A JSON string literal for `s` (`serde_json::to_string`-escaped), so a quote or a
/// backslash in an option NAME can never break the GraphQL document literal.
fn json_string_literal(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| String::from("\"\""))
}


/// Render the `singleSelectOptions` document literal: every EXISTING option first, in
/// the field's current order, with its `id`/`name`/`description`/`color` echoed
/// verbatim; then every MISSING pipeline NAME in canonical order as
/// `{name, description:"", color:GRAY}` with no `id`. String values are
/// `serde_json::to_string`-escaped; `color` is the read enum token verbatim (existing)
/// or `GRAY` (new).
pub(crate) fn status_options_literal(existing: &[StatusOption], missing: &[String]) -> String {
    let mut entries: Vec<String> = Vec::with_capacity(existing.len() + missing.len());
    for o in existing {
        entries.push(format!(
            "{{id:{},name:{},description:{},color:{}}}",
            json_string_literal(&o.id),
            json_string_literal(&o.name),
            json_string_literal(&o.description),
            o.color
        ));
    }
    for name in missing {
        entries.push(format!("{{name:{},description:\"\",color:GRAY}}", json_string_literal(name)));
    }
    entries.join(",")
}


/// Provision the `missing` Status options through ONE
/// `updateProjectV2Field(input:{fieldId:$f, singleSelectOptions:[…]})` mutation. The
/// option list is a DOCUMENT LITERAL (`status_options_literal`) because `gh -F` cannot
/// send a JSON array; `$f` is passed with `-f` (raw string — NEVER `-F`, the #3071
/// coercion trap). Any error is wrapped as
/// `Status option provisioning failed (<names>): <err>`.
pub(crate) fn provision_status_options(
    project_id: &str,
    field_id: &str,
    existing: &[StatusOption],
    missing: &[String],
) -> anyhow::Result<()> {
    // `project_id` is carried for call-site symmetry with the other project-field
    // writers; the mutation addresses the field by its id alone (`$f`), so no
    // `projectId` variable exists in this document.
    let _ = project_id;
    let q_upd = format!(
        "mutation($f:ID!){{ updateProjectV2Field(input:{{fieldId:$f, singleSelectOptions:[{}]}}){{ projectV2Field{{ ... on ProjectV2SingleSelectField {{ id options {{ id name }} }} }} }} }} }}",
        status_options_literal(existing, missing)
    );
    run_gh(&["api", "graphql", "-f", &format!("query={}", q_upd), "-f", &format!("f={}", field_id)])
        .map_err(|e| anyhow::anyhow!("Status option provisioning failed ({}): {}", missing.join(","), e))?;
    Ok(())
}


// ── Project-field writers (#3600) ─────────────────────────────────────────────
//
// The Project `Priority`/`Size`/`Estimate` fields are a ONE-WAY mirror of the issue's
// recorded value (Priority) and of the assembled plan's story-point total (Size +
// Estimate). They mirror `sync_project_status`: the field and its option are resolved
// by EXACT NAME at write time — NO field id and NO option id is stored anywhere — and
// any failure is a LOUD named failure that never aborts the surrounding action.

/// The Project single-select field the create seam mirrors the recorded Priority onto.
pub(crate) const PROJECT_PRIORITY_FIELD: &str = "Priority";
/// The Project single-select field the assembly seam mirrors the plan's Size band onto.
pub(crate) const PROJECT_SIZE_FIELD: &str = "Size";
/// The Project number field the assembly seam mirrors the plan's story-point total onto.
pub(crate) const PROJECT_ESTIMATE_FIELD: &str = "Estimate";


/// A project field resolved BY NAME: its id and its options as `(id, NAME)` pairs.
/// NAMES are carried so a caller resolves an option by exact NAME at write time; no
/// field id and no option id is EVER stored (the AC's constraint).
pub(crate) struct ProjectField {
    pub(crate) id: String,
    pub(crate) options: Vec<(String, String)>,
}


/// Resolve the issue's project ITEM id within `project_id`, adding the item when it is
/// not yet in the project. SHARED by every project-field writer (the Status sync and the
/// Priority/Size/Estimate writers), so the issue-scoped lookup + `addProjectV2ItemById`
/// exist ONCE (G-494).
///
/// The two query TEXTS are the shipped ones, moved here byte-identical: the issue-scoped
/// `projectItems(first:100)` lookup — matched on the configured `project.id`, NEVER a
/// project-wide scan — and `addProjectV2ItemById`. Every variable is passed `-f` (raw
/// string) — see the `-F` coercion note on `sync_project_status`.
pub(crate) fn resolve_project_item_id(issue: u32, project_id: &str, node_id: &str) -> anyhow::Result<String> {
    if node_id.is_empty() {
        anyhow::bail!("empty node_id for #{}", issue);
    }

    // Query 1 — the issue-scoped project item lookup, resolved by node id (never a
    // project-wide `items(first:100)` scan). `-f` (raw string) for every variable —
    // see the `-F` coercion note on `sync_project_status`.
    let q_find = "query($id:ID!){ node(id:$id){ ... on Issue { projectItems(first:100){ nodes { id project { id } } } } } }";
    let find = run_gh(&["api", "graphql", "-f", &format!("query={}", q_find), "-f", &format!("id={}", node_id)])?;
    let item_id: String = serde_json::from_str::<serde_json::Value>(&find)
        .ok()
        .and_then(|v| v["data"]["node"]["projectItems"]["nodes"]
            .as_array()
            .and_then(|a| a.iter()
                .find(|it| it["project"]["id"].as_str() == Some(project_id))
                .and_then(|it| it["id"].as_str().map(|s| s.to_string()))))
        .unwrap_or_default();

    // Not in THIS project yet — add it, then capture the new item id.
    let item_id = if item_id.is_empty() {
        let q_add = "mutation($p:ID!,$c:ID!){ addProjectV2ItemById(input:{projectId:$p,contentId:$c}){ item{ id } } }";
        let s = run_gh(&["api", "graphql", "-f", &format!("query={}", q_add), "-f", &format!("p={}", project_id), "-f", &format!("c={}", node_id)])?;
        serde_json::from_str::<serde_json::Value>(&s)
            .ok()
            .and_then(|v| v["data"]["addProjectV2ItemById"]["item"]["id"].as_str().map(|x| x.to_string()))
            .unwrap_or_default()
    } else {
        item_id
    };
    if item_id.is_empty() {
        anyhow::bail!("no project item id for #{}", issue);
    }
    Ok(item_id)
}


/// Resolve a project field BY EXACT NAME (the shipped `field(name:)` resolver form,
/// `transitions.rs:196`), returning its id and its options as `(id, NAME)` pairs. No id
/// is stored — it is resolved per write. A missing/empty field id is a FAILURE naming
/// the field, never a silent skip.
///
/// ONE query serves both field kinds: the single-select fragment carries `options`, the
/// plain-field fragment carries `dataType`; a caller requires NEITHER of the other's
/// keys — which is why `Estimate` (a number field) is NOT required to carry `options`.
pub(crate) fn resolve_project_field(project_id: &str, field_name: &str) -> anyhow::Result<ProjectField> {
    let q_field = "query($p:ID!,$n:String!){ node(id:$p){ ... on ProjectV2 { field(name:$n){ ... on ProjectV2SingleSelectField { id name options { id name } } ... on ProjectV2Field { id name dataType } } } } }";
    let field = run_gh(&["api", "graphql", "-f", &format!("query={}", q_field), "-f", &format!("p={}", project_id), "-f", &format!("n={}", field_name)])?;
    let fv: serde_json::Value = serde_json::from_str(&field)?;
    let field_node = &fv["data"]["node"]["field"];
    let id = field_node["id"].as_str().unwrap_or_default().to_string();
    if id.is_empty() {
        anyhow::bail!("field '{}' not found in the project fields", field_name);
    }
    let options: Vec<(String, String)> = field_node["options"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|o| Some((o["id"].as_str()?.to_string(), o["name"].as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default();
    Ok(ProjectField { id, options })
}


/// Write a single-select project field value (`Priority`, `Size`). The option id is
/// resolved by exact NAME from `resolve_project_field`'s options and passed `-f` (an
/// option id can be all digits — the #3071 trap). The query TEXT is the shipped Status
/// write (byte-identical).
pub(crate) fn write_project_field_single_select(item_id: &str, project_id: &str, field_id: &str, option_id: &str) -> anyhow::Result<()> {
    let q_upd = "mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){ updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){ projectV2Item{ id } } }";
    run_gh(&["api", "graphql", "-f", &format!("query={}", q_upd), "-f", &format!("p={}", project_id), "-f", &format!("i={}", item_id), "-f", &format!("f={}", field_id), "-f", &format!("o={}", option_id)])?;
    Ok(())
}


/// Write a number project field value (`Estimate`). The number is a document LITERAL
/// (`value:{number:N}`) formatted from a `u32` — no user input reaches the document —
/// because a raw `-f` string against a `Float!` variable is rejected by GitHub's own
/// input coercion and `-F` is forbidden outright. Every GraphQL VARIABLE stays `-f`.
pub(crate) fn write_project_field_number(item_id: &str, project_id: &str, field_id: &str, value: u32) -> anyhow::Result<()> {
    let q_upd = format!(
        "mutation($p:ID!,$i:ID!,$f:ID!){{ updateProjectV2ItemFieldValue(input:{{projectId:$p,itemId:$i,fieldId:$f,value:{{number:{}}}}}){{ projectV2Item{{ id }} }} }}",
        value
    );
    run_gh(&["api", "graphql", "-f", &format!("query={}", q_upd), "-f", &format!("p={}", project_id), "-f", &format!("i={}", item_id), "-f", &format!("f={}", field_id)])?;
    Ok(())
}


/// Resolve a single-select field BY NAME and write `value` as its option (the option
/// resolved by exact NAME from that field's own options). Shared by the Priority mirror
/// and the Size band write.
fn write_named_single_select(project_id: &str, item_id: &str, field_name: &str, value: &str) -> anyhow::Result<()> {
    let field = resolve_project_field(project_id, field_name)?;
    let option_id = field.options.iter()
        .find(|(_, name)| name == value)
        .map(|(id, _)| id.clone())
        .ok_or_else(|| anyhow::anyhow!("option '{}' not found in the {} field options", value, field_name))?;
    write_project_field_single_select(item_id, project_id, &field.id, &option_id)
}


/// Resolve a number field BY NAME and write `value` to it.
fn write_named_number(project_id: &str, item_id: &str, field_name: &str, value: u32) -> anyhow::Result<()> {
    let field = resolve_project_field(project_id, field_name)?;
    write_project_field_number(item_id, project_id, &field.id, value)
}


/// Record ONE `site=project-fields` failure and print the byte-exact literal
/// `PROJECT FIELDS SYNC FAILED: #<n> <field> -> <value>: <reason>`. The SAME `reason`
/// string feeds BOTH the event and the printed line, so the two can never disagree
/// (G-466). The event carries NO `action` attribute — it lands in
/// `tool_call_accuracy.unmeasured`, never `unknown_action`. One-way: the caller
/// continues and never aborts.
pub(crate) fn record_project_fields_failure(issue: u32, phase: &str, field: &str, value: &str, reason: &str) -> SyncOutcome {
    let _ = append_event_attrs(
        issue,
        "state_machine.failure",
        "pipeline-state",
        phase,
        "failure",
        &format!("project-field sync failed ({} -> {}): {}", field, value, reason),
        &[("site", "project-fields"), ("field", field), ("value", value), ("phase", phase), ("reason", reason)],
    );
    println!("PROJECT FIELDS SYNC FAILED: #{} {} -> {}: {}", issue, field, value, reason);
    SyncOutcome::Failed(reason.to_string())
}


/// Combine two per-field outcomes into one: a failure anywhere wins (its reason
/// carried), else an applied write wins, else it is a skip.
fn combine_project_field_outcomes(a: SyncOutcome, b: SyncOutcome) -> SyncOutcome {
    match (a, b) {
        (SyncOutcome::Failed(reason), _) | (_, SyncOutcome::Failed(reason)) => SyncOutcome::Failed(reason),
        (SyncOutcome::Applied, _) | (_, SyncOutcome::Applied) => SyncOutcome::Applied,
        _ => SyncOutcome::Skipped,
    }
}


/// Mirror the issue's RECORDED Priority (R-2.2) onto the Project `Priority` field. The
/// value is parsed from the issue body; an absent value prints the byte-exact
/// `PRIORITY NOT RECORDED: #<n> — no P0–P3 value in the body` (`\u{2014}` U+2014 EM DASH;
/// inner `\u{2013}` U+2013 EN DASH) and issues NO project write (R-1.3, R-2.1).
/// Best-effort: a failure is recorded + printed and never propagates.
pub(crate) fn sync_project_priority(issue: u32, phase: &str, body: &str) -> SyncOutcome {
    let Some(value) = parse_priority_label(body) else {
        println!("PRIORITY NOT RECORDED: #{} \u{2014} no P0\u{2013}P3 value in the body", issue);
        return SyncOutcome::Skipped;
    };
    match sync_project_priority_inner(issue, &value) {
        Ok(outcome) => outcome,
        Err(e) => record_project_fields_failure(issue, phase, PROJECT_PRIORITY_FIELD, &value, &e.to_string()),
    }
}


/// The fallible body of `sync_project_priority` for a RESOLVED value: resolve the
/// issue's project item and the `Priority` field by NAME, resolve the option by exact
/// NAME, and write it. Mirrors `sync_project_status_inner`; the only `Ok` early-return
/// is the no-project no-op.
pub(crate) fn sync_project_priority_inner(issue: u32, value: &str) -> anyhow::Result<SyncOutcome> {
    let cfg = load_config()?;
    let Some(project) = cfg.project.as_ref() else { return Ok(SyncOutcome::Skipped) };
    let owner_repo = gh_repo()?;
    let node_id = run_gh(&["api", &format!("repos/{}/issues/{}", owner_repo, issue), "--jq", ".node_id"])?.trim().to_string();
    let item_id = resolve_project_item_id(issue, &project.id, &node_id)?;
    write_named_single_select(&project.id, &item_id, PROJECT_PRIORITY_FIELD, value)?;
    println!("[project-priority] #{} \u{2192} {} '{}'", issue, PROJECT_PRIORITY_FIELD, value);
    Ok(SyncOutcome::Applied)
}


/// Mirror the assembled plan's story-point total onto the Project `Size` and `Estimate`
/// fields. When the plan carries no canonical effort line, both stay unset and the
/// shared `NO_EFFORT_NOTE` prints (R-3.1) — NO project write is issued (R-1.3). The two
/// field writes are attempted INDEPENDENTLY: a failure of one records its OWN failure
/// (one line + one event per field, R-4.2) and never suppresses the other. Best-effort:
/// never propagates to the caller.
pub(crate) fn sync_project_size_estimate(issue: u32, phase: &str, plan_body: &str) -> SyncOutcome {
    let Some(points) = plan_total_points(plan_body) else {
        println!("{}", NO_EFFORT_NOTE);
        return SyncOutcome::Skipped;
    };
    match sync_project_size_estimate_inner(issue, phase, points) {
        Ok(outcome) => outcome,
        Err(e) => {
            // A SHARED failure (config/gh_repo/node-id/item resolution) fails BOTH
            // fields — one failure per field (R-4.2), then the first is returned.
            let reason = e.to_string();
            let band = size_band_for(points);
            let first = record_project_fields_failure(issue, phase, PROJECT_SIZE_FIELD, band, &reason);
            let _ = record_project_fields_failure(issue, phase, PROJECT_ESTIMATE_FIELD, &points.to_string(), &reason);
            first
        }
    }
}


/// The fallible body of `sync_project_size_estimate` for a RESOLVED total. Resolves the
/// issue's project item ONCE, then attempts the `Size` and `Estimate` writes
/// independently — each records its OWN failure (R-4.2) and returns its outcome; the
/// only propagated `Err` is a SHARED resolution failure (which the caller records once
/// per field). The only `Ok` early-return is the no-project no-op.
pub(crate) fn sync_project_size_estimate_inner(issue: u32, phase: &str, points: u32) -> anyhow::Result<SyncOutcome> {
    let cfg = load_config()?;
    let Some(project) = cfg.project.as_ref() else { return Ok(SyncOutcome::Skipped) };
    let owner_repo = gh_repo()?;
    let node_id = run_gh(&["api", &format!("repos/{}/issues/{}", owner_repo, issue), "--jq", ".node_id"])?.trim().to_string();
    let item_id = resolve_project_item_id(issue, &project.id, &node_id)?;
    let band = size_band_for(points);
    let size_outcome = match write_named_single_select(&project.id, &item_id, PROJECT_SIZE_FIELD, band) {
        Ok(()) => {
            println!("[project-size] #{} \u{2192} {} '{}'", issue, PROJECT_SIZE_FIELD, band);
            SyncOutcome::Applied
        }
        Err(e) => record_project_fields_failure(issue, phase, PROJECT_SIZE_FIELD, band, &e.to_string()),
    };
    let estimate_outcome = match write_named_number(&project.id, &item_id, PROJECT_ESTIMATE_FIELD, points) {
        Ok(()) => {
            println!("[project-estimate] #{} \u{2192} {} {}", issue, PROJECT_ESTIMATE_FIELD, points);
            SyncOutcome::Applied
        }
        Err(e) => record_project_fields_failure(issue, phase, PROJECT_ESTIMATE_FIELD, &points.to_string(), &e.to_string()),
    };
    Ok(combine_project_field_outcomes(size_outcome, estimate_outcome))
}


/// Extract the feature issue number from an impl-plan's title
/// (`Implementation Plan #<N> — …` or `Implementation Plan #<N> - …`) so the
/// manual `generate-work` can build a correct spec branch reference
/// (`spec/<feature>`, not `spec/<plan>`). Parses the leading digits directly —
/// robust to both dash styles and to hyphens inside the feature name.
pub(crate) fn plan_feature(plan_issue: u32) -> Option<u32> {
    let title = get_issue(plan_issue).ok().flatten().map(|i| i.title)?;
    let rest = title.strip_prefix("Implementation Plan #")?;
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { digits.parse().ok() }
}


/// Return `bytes` with CRLF (`\r\n`) normalized to LF (`\n`) when the content is
/// TEXT, or the bytes unchanged when it is BINARY.
///
/// WHY: `persist_tests` writes the RAW working-tree bytes to `main` through the
/// GitHub Contents API, which bypasses git's clean filter. On a Windows checkout
/// (`core.autocrlf` set globally) the working tree materialises CRLF, while every
/// commit made through git stores LF (the clean filter normalizes CRLF→LF on
/// `git add`/`commit`). Without this normalization a `tests-commit` write puts CRLF
/// blobs on `main` for text that the spec branch stores as LF, and `sync-spec-branch`
/// then reports a CONFLICT on files that are byte-identical modulo CR — a whole-file
/// EOL artefact, never a content difference (#3145). Normalizing here makes the
/// Contents-API write equivalent to what git itself would have stored.
///
/// Heuristic (small + conservative): a file is TEXT unless its first 8 KiB contain a
/// NUL byte — the classic binary sniff. Binary content is returned byte-exact. Only
/// the CRLF pair is collapsed (a lone CR is preserved), matching git's own
/// `crlf_to_git` clean filter.
pub(crate) fn normalize_line_endings(bytes: Vec<u8>) -> Vec<u8> {
    let sniff_len = bytes.len().min(8192);
    if bytes[..sniff_len].contains(&0u8) {
        return bytes;
    }
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' && bytes.get(i + 1) == Some(&b'\n') {
            out.push(b'\n');
            i += 2;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    out
}


/// Which of the suite's repo-relative paths the repository's OWN ignore rules exclude.
///
/// THE DEFECT THIS CLOSES (#3237). The machine persists suite files through the GitHub
/// Contents API, which never consults git — so `tests-commit` walked the feature directory
/// and published whatever it found, `.gitignore` or not. Measured: three ~2 MB
/// `console.log` llama.cpp transcripts under
/// `.opencode/tests/companion/kv-cache/verify/<arm>/` (correctly covered by the repo's
/// `*.log`) were committed to `main` while the SAME action's local-sync leg then reported
/// `git add … failed: The following paths are ignored` — the rules were visible to git and
/// bypassed by the action's own directory walk.
///
/// The persisted set must therefore be the set `git add` would accept, so the question is
/// asked OF GIT (`check-ignore`) rather than re-implemented here: a second copy of git's
/// ignore semantics would drift, and a drifted predicate silently changes what ships.
///
/// THREE STATES, never two (G-523): exit `0` = at least one path is ignored (stdout names
/// them), exit `1` = a MEASURED ZERO (the rules exclude none of them), anything else (a
/// signal kill reports `-1`) = the question could not be answered. "Could not ask" must
/// never read as "nothing is ignored" — that collapse is precisely the bug — so it is an
/// `Err` the caller fails closed on, naming the failed step.
///
/// Paths are BATCHED: `check-ignore` is invoked once per chunk, because a fixture-heavy
/// suite can exceed the platform's argv limit, and a truncated argv would silently leave
/// the tail of the set unmeasured.
pub(crate) fn git_ignored_paths(root: &Path, rel_paths: &[String]) -> anyhow::Result<Vec<String>> {
    const CHUNK: usize = 200;
    let mut ignored: Vec<String> = Vec::new();
    for chunk in rel_paths.chunks(CHUNK) {
        let mut owned: Vec<String> = vec![
            "-C".to_string(),
            root.to_string_lossy().to_string(),
            "check-ignore".to_string(),
            "--".to_string(),
        ];
        owned.extend(chunk.iter().cloned());
        let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
        let (code, out, err) = run_cmd_exit("git", &refs).map_err(|e| {
            anyhow::anyhow!("`git check-ignore` could not be run ({}), so the persistable suite set is UNKNOWN", e)
        })?;
        match code {
            0 => {
                for line in out.lines() {
                    let p = line.trim().replace('\\', "/");
                    if !p.is_empty() && !ignored.iter().any(|i| *i == p) {
                        ignored.push(p);
                    }
                }
            }
            // 1 = a MEASURED ZERO: the repository's rules exclude none of these paths.
            1 => {}
            other => anyhow::bail!(
                "`git check-ignore` exited {} ({}), so whether the repository excludes these suite paths is UNKNOWN — refusing to persist rather than committing files the repo excludes",
                other,
                err.trim()
            ),
        }
    }
    Ok(ignored)
}


/// G-200: reconcile the ROOT checkout after a `tests-commit` write to
/// `origin/main` (Contents API) so a later branch switch does not abort on the
/// now-persisted suite files. The served root is frequently on `spec/<N>` during
/// testing (not `main`), so this is NOT limited to `main`.
///
/// SAFETY (deliberately narrow; never discards work; no-op in mock mode so the
/// harness never mutates the real repo; no-op in a linked worktree — this is a
/// root-checkout concern only):
///
/// - **NEVER moves HEAD and NEVER switches the root's branch.** The root is a
///   shared, LEASED resource (it holds `spec/<N>` for a live round), so this
///   reconcile only STAGES the just-persisted paths (`git add`) so their content
///   equals `origin/main`. HEAD is untouched, so serving-currency (`root HEAD ==
///   spec tip`, `serving_currency_ok`) is preserved and the worktree can never
///   diverge from its own HEAD; the staged entries clear on the next
///   `git checkout`. This removes the "untracked/modified would be overwritten"
///   block the final switch back to `main` hit.
/// - **The former `main` fast-forward is REMOVED (#3308).** `git reset --mixed
///   origin/main` on a stale local `main` moved `refs/heads/main` + the index
///   while leaving the WORKTREE at the old tree — so the serving checkout no
///   longer matched its OWN HEAD (~100 paths then showed modified/deleted). That
///   corruption is INVISIBLE to every gate (the G-052 serving-currency guard reads
///   HEAD, not worktree content) and was silently fed to every later reader
///   (tester, auditor, dev-env serve). Delivery to `main` is the Contents-API
///   write above; this local reconcile is best-effort and must never move the
///   shared root.
pub(crate) fn sync_root_checkout_after_tests_commit(paths: &[std::path::PathBuf]) -> anyhow::Result<()> {
    if ports().git.is_simulated() {
        return Ok(());
    }
    let root = project_root()?;
    // Linked worktrees carry a `.git` FILE; only the root checkout has a `.git`
    // dir. Never touch a worktree's refs from here.
    if root.join(".git").is_file() {
        return Ok(());
    }
    let _ = run_cmd("git", &["fetch", "origin", "main"]);
    // The root is a shared, LEASED resource — this reconcile must NEVER move its
    // HEAD or switch its branch. Staging is the ONE reconcile (see the SAFETY
    // block above); the former `main` fast-forward is removed (#3308).
    let branch = run_cmd("git", &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap_or_default();
    let branch = branch.trim().to_string();
    if paths.is_empty() {
        return Ok(());
    }
    // Stage the persisted paths by ABSOLUTE path (CWD-independent). `--` guards
    // against a path being read as an option.
    let mut owned: Vec<String> = vec!["add".to_string(), "--".to_string()];
    for path in paths {
        if path.exists() {
            owned.push(path.to_string_lossy().to_string());
        }
    }
    if owned.len() <= 2 {
        return Ok(());
    }
    let refs: Vec<&str> = owned.iter().map(|s| s.as_str()).collect();
    run_cmd("git", &refs)?;
    println!(
        "STAGED: reconciled {} persisted suite path(s) on '{}' (HEAD untouched; clears on next checkout)",
        refs.len() - 2,
        branch
    );
    Ok(())
}


/// Seed the Implementation Plan issue body from the triage-plan template when the
/// orchestrator creates an impl-plan without a
/// `--body-file`. Substitutes the title and a backlog marker; the `<issue>`
/// placeholder cannot be filled until the issue number is known, so it is patched
/// by the caller after creation.
pub(crate) fn seed_triage_plan_body(title: &str) -> anyhow::Result<String> {
    let root = project_root()?;
    let path = root.join("docs").join("agentic-pipeline").join("templates").join("triage-plan-template.md");
    let raw = std::fs::read_to_string(&path).map_err(|_| {
        anyhow::anyhow!("triage template not found — create docs/agentic-pipeline/templates/triage-plan-template.md")
    })?;
    // The template line is `> Backlog: #<backlog>`. Replace the WHOLE token (with
    // its leading `#`) so the final plan reads `> Backlog: #<issue>` — a single
    // hash that `find_impl_plan`'s body marker can match.
    Ok(raw
        .replace("{{title}}", title)
        .replace("<title>", title)
        .replace("#<backlog>", "#<TBD>")
        .replace("{{backlog}}", "#<TBD>")
        .replace("<backlog>", "#<TBD>"))
}


/// Apply a phase transition — the orchestration MOVED VERBATIM out of the
/// `run_action` dispatcher (ST-3 / AC2). The dispatcher's `transition` arm is now
/// `transition::run`, which applies the actor gate and calls this.
///
/// ORDERING IS THE ROUND and MUST NOT BE REORDERED:
/// guards -> leg predicates -> side-effects -> lease release -> print ->
/// project sync -> events -> pending-comment flush -> `phase.started` LAST (pin A5).
pub(crate) fn apply_transition(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let phase = current_phase(issue)?;
    // `--to-phase` is optional: infer the unique legal next phase; require
    // it only when the phase has several exits (testing, audit).
    let to = match a.to_phase.as_deref() {
        Some(s) => Phase::from_str(s).ok_or_else(|| anyhow::anyhow!("invalid --to-phase: {}", s))?,
        None => next_phase(phase)
            .ok_or_else(|| anyhow::anyhow!("transition requires --to-phase ({} has no unique next phase)", phase.as_str()))?,
    };
    if !is_legal_transition(phase, to) {
        append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &format!("illegal transition {} -> {}", phase.as_str(), to.as_str()))?;
        println!("BLOCKED: illegal transition {} -> {}", phase.as_str(), to.as_str());
        return Ok(());
    }
    // `done` is reached only through the cleanup close
    // (`close-issue --to-phase done`), after the audit verdict moved the issue
    // audit → post-audit and the post-audit ran; a bare `transition` to `done`
    // would relabel without closing — refuse it.
    if to == Phase::Done {
        let msg = "transition to done is not allowed — use audit-record --verdict success (audit → post-audit), then transition post-audit → cleanup, then close-issue --to-phase done to close as done".to_string();
        append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &msg)?;
        println!("BLOCKED: {}", msg);
        return Ok(());
    }
    // Spike outcome semantics (#3541 R-3 / AC3): a recorded `reject` or
    // `inconclusive` outcome ENDS the run — no build starts. Every transition into
    // implementation, testing, audit or post-audit is refused naming the recorded
    // outcome. The block sits with the legality checks, BEFORE the exit guard.
    if matches!(to, Phase::Implementation | Phase::Testing | Phase::Audit | Phase::PostAudit) {
        if let Some(decision) = recorded_spike_decision(issue) {
            if decision.outcome == "reject" || decision.outcome == "inconclusive" {
                let msg = format!(
                    "the recorded spike decision outcome is `{}` — a `{}` spike ends the run and starts no build (no transition into {})",
                    decision.outcome, decision.outcome, to.as_str()
                );
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &msg)?;
                println!("BLOCKED: {}", msg);
                return Ok(());
            }
        }
    }
    // A backward rescope (`implementation → planning`) is the pipeline's
    // sanctioned scope-redesign loop-back ("if an AC is blocked by
    // infrastructure or architectural constraints, loop back to Phase 2
    // (Architect) and redesign the spec scope"). The FORWARD exit gate —
    // "spec branch has commits beyond main" — governs the forward handoff
    // to testing only; a human-authorized rescope back to planning must
    // not be blocked by it (the event log records the transition as the
    // authority, and entering planning re-seeds the A2A fresh so the
    // planning cluster re-converges the new scope). All other transitions
    // keep their normal exit guard.
    //
    // There is NO `done → planning` reopen leg: a post-merge defect is
    // handled by a follow-up spec linked to the finished one via the PO's
    // `revises: #N` (`feature.revised`) — the revised issue is never
    // reopened. `done` is terminal in the machine; only the human closes it.
    // Serving-currency guard (G-052): entering testing requires the repo
    // root (the serving checkout) to sit on spec/<N> at the origin tip.
    // Checked BEFORE the exit gate — a wrong-branch/stale root is the most
    // fundamental precondition for any live testing.
    if to == Phase::Testing {
        serving_currency_ok(issue)?;
    }
    // Human-authorized pre-verdict rework (SI hardening). A binding human
    // directive may add scope to a feature whose testing entry was aborted
    // before any tester verdict and require the dev work to precede
    // testing. The rework leg's normal precondition is a tester FAIL
    // verdict, which cannot exist yet, so the standard `has_evidence`
    // guard would strand the directive. Allow ONLY `testing ->
    // implementation`, ONLY when `--human-authorized` is passed together
    // with a non-empty `--reason`; the authorization is recorded as an
    // auditable `human.authorization` event. Every other leg keeps its
    // normal exit guard.
    let human_authorized_rework = phase == Phase::Testing
        && to == Phase::Implementation
        && a.human_authorized
        && a.reason.as_deref().map(|r| !r.trim().is_empty()).unwrap_or(false)
        && a.authorization_ref.as_deref().map(|r| !r.trim().is_empty()).unwrap_or(false);
    // H3 provenance: `--human-authorized` is self-asserted by whoever runs
    // the transition. Require the recorded human directive reference so the
    // flag is auditable rather than an arbitrary bypass.
    if a.human_authorized
        && phase == Phase::Testing
        && to == Phase::Implementation
        && a.authorization_ref.as_deref().map(|r| r.trim().is_empty()).unwrap_or(true)
    {
        let reason = "human-authorized rework requires --authorization-ref <url|comment-id> (H3 provenance)".to_string();
        append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
        println!("BLOCKED: {}", reason);
        return Ok(());
    }
    // The Testing exit guard requires a POSTED tester verdict comment (a FAIL
    // routes to rework, a PASS to audit). The tester leaves that verdict as a
    // `tests-runs.md` draft and the transition's own flush runs AFTER the guard,
    // so post pending timeline drafts BEFORE evaluating the guard for any leg
    // leaving Testing. Idempotent (a no-op when nothing is pending); the normal
    // end-of-transition flush then finds them consumed. This removes the manual
    // `post-comments` step — and its duplicate-Fix-Plan hazard — from the
    // retry/PASS workflow (G-344).
    if phase == Phase::Testing {
        let _ = post_pending_comments(issue, &a.actor, phase.as_str(), Some(phase.as_str()), Some(to.as_str()));
        // FAIL CLOSED on a refused verdict draft (#3152). The flush above
        // REFUSES a `tests-runs.md` draft that fails the verdict content gate
        // and keeps it on disk. Completing this transition anyway would advance
        // the round stamp (a rework re-entry counts) while the round's verdict
        // stays unposted: the corrected verdict then posts under the ADVANCED
        // round and collides with the next round's legitimate verdict under
        // G-020 — a permanent deadlock with no reconcile affordance. So while
        // the ENDING round has no verdict-carrying comment AND a refused
        // verdict draft is pending, the leg is BLOCKED (the draft is kept).
        // Remedy (documented): fix the draft so it passes the gate, or hold it
        // aside, then re-run the transition. EXEMPT: the human-authorized
        // pre-verdict rework (a binding directive that overrides the evidence
        // guard for an aborted round) must not be stranded by a leftover draft.
        let (ending_round, _) = retry_state(issue);
        if !human_authorized_rework && count_verdict_comments_in_round(issue, ending_round) == 0 {
            if let Some((gid, msg)) = pending_tests_runs_content_refusal(issue) {
                let reason = format!(
                    "a pending `## Tests Runs` verdict draft was refused by the content gate ({}) and round {} has no posted verdict — completing this transition would advance the round while the verdict stays unposted (the corrected verdict would then collide with the next round's under G-020, #3152). Fix the draft (or hold it aside), then re-run the transition",
                    msg, ending_round);
                let _ = append_event_attrs(issue, "guard.fired", &a.actor, phase.as_str(), "blocked", &reason,
                    &[("guardId", gid.as_str()), ("guardKey", "verdict_draft_refused_counter_advance"), ("failureClass", "round_advanced_without_verdict"), ("site", "transition")]);
                append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
                println!("BLOCKED: {}", reason);
                return Ok(());
            }
        }
    }
    let (ok, reason) = if (phase == Phase::Implementation && to == Phase::Planning)
        || human_authorized_rework
    {
        (true, String::new())
    } else {
        exit_guard_passes(phase, issue)
    };
    if !ok {
        append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
        println!("BLOCKED: {}", reason);
        return Ok(());
    }
    // Success-only post-audit gate: `post-audit → cleanup` (the road to
    // `done`) ADDITIONALLY requires the SPEC MAINT PR to have MERGED. A
    // restart exit (`post-audit → <phase>`) does NOT require it — the run is
    // not done. Net effect: `done` is unreachable unless the maintenance PR
    // merged. Enforced here (not in `exit_guard_passes`) because only this
    // leg is the success path.
    if phase == Phase::PostAudit && to == Phase::Cleanup {
        // G-421 descent at the GATE (M5): the SAME "a branch behind
        // origin/main is refused" rule that guards `implementation → testing`
        // applies to the success exit too — same predicate, same hard
        // refusal, same remedy. A PASS round never re-enters `testing`, so a
        // branch that fell behind mid-round reached the gate unchecked
        // (#3145: round 3 passed, main advanced, and the stale branch was
        // only discovered inside the gate). A PASS is the COMMON case — the
        // leg the deferral assumed must not be the only one that checks
        // descent. `sync-spec-branch` (the remedy the refusal names) is now
        // callable in the gate phases.
        spec_branch_descends_from_main(issue)?;
        // B4: the SUCCESS exit is the only one that still requires the
        // Curator's recorded lesson. A restart exit does not (curation may run
        // concurrently with the rework).
        let recorded = read_issue_events(issue)
            .iter()
            .any(|e| e.event_name == "pipeline.improvement");
        if !recorded {
            let reason = "no Curator improvement recorded — the success exit (post-audit → cleanup) requires record-improvement".to_string();
            append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
            println!("BLOCKED: {}", reason);
            return Ok(());
        }
        if let Err(e) = maint_pr_merged(issue) {
            let reason = e.to_string();
            append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &reason)?;
            println!("BLOCKED: {}", reason);
            return Ok(());
        }
    }
    if human_authorized_rework {
        append_event_attrs(issue, "human.authorization", &a.actor, phase.as_str(), "success",
            &format!("human-authorized rework {} -> {}: {} (ref: {})", phase.as_str(), to.as_str(),
                a.reason.as_deref().unwrap_or("").trim(),
                a.authorization_ref.as_deref().unwrap_or("").trim()),
            &[("authorizationRef", a.authorization_ref.as_deref().unwrap_or(""))])?;
        println!("HUMAN-AUTHORIZED REWORK: {} -> {} (bypasses the tester-evidence exit guard; reason recorded)",
            phase.as_str(), to.as_str());
    }
    // Testing → audit requires the FULL verification (verdict PASS + live
    // evidence per the plan's policy, fail-closed) — a FAIL verdict may
    // leave testing only to rework (testing → implementation).
    if phase == Phase::Testing && to == Phase::Audit {
        let (_, _, _, _, vok, vreason) = verification_status(issue);
        if !vok {
            append_event(issue, "transition", &a.actor, phase.as_str(), "blocked", &vreason)?;
            println!("BLOCKED: {}", vreason);
            return Ok(());
        }
    }
    // Deterministic side-effects of entering each phase (idempotent). Run
    // before mutating the record so a failed side-effect leaves no half-state.
    let mut notes: Vec<String> = Vec::new();
    match to {
        Phase::Planning => {
            // Auto-seed the A2A deliberation file (idempotent) so the planning
            // cluster has a place to draft before the SI dispatches it.
            // On an `audit → planning` restart or an `implementation →
            // planning` rescope, back up the stale converged file and
            // re-seed fresh — the retry/rescope cluster must not inherit
            // the previous round's converged drafts (the fix round
            // re-converges a new plan from scratch). An audit restart now
            // routes `audit → post-audit → planning`, so `post-audit` is a
            // restart source too.
            if phase == Phase::Audit || phase == Phase::PostAudit || phase == Phase::Implementation {
                let p = triage_a2a_path(issue)?;
                if p.exists() {
                    let ts = chrono::Utc::now().format("%Y%m%d%H%M%S");
                    let backup = p.with_file_name(format!("triage.restart-{}.md", ts));
                    if std::fs::rename(&p, &backup).is_ok() {
                        notes.push(format!("A2A re-seeded (previous file backed up as `{}`)", backup.display()));
                    }
                }
            }
            if let Some(n) = ensure_triage_a2a(issue, &a.actor)? { notes.push(n); }
        }
        Phase::Implementation => {
            // Assemble the Implementation Plan from the converged A2A file
            // and persist the QA-seeded test suites — both deterministic,
            // both before the label swap. No sub-issues are generated: all
            // work is tracked directly on the plan issue + the spec branch.
            if assemble_impl_plan(issue, &a.actor)?.is_some() {
                // Persist the QA-seeded suites to main ONLY on the FIRST entry
                // into implementation. On a rework (`testing → implementation`)
                // or rescope (`implementation → planning → implementation`)
                // re-entry the root checkout may still sit on a spec branch whose
                // `.opencode/tests/**` copies predate the tester's later suite
                // extensions; re-running `persist_tests` from that stale tree
                // REVERTS main's suite guidance (the G-038 hazard; observed on
                // #2878's round 1→2 re-entry, where it silently dropped 107 lines
                // of tester-extended rows). The tester owns suite persistence
                // during testing, so a re-entry has nothing new to add.
                if prior_phase_entries(issue, "implementation") == 0 {
                    let a2a = std::fs::read_to_string(triage_a2a_path(issue)?).unwrap_or_default();
                    let features = parse_feature_names(&a2a);
                    // G-240: the QA marker line must carry ONLY bare comma-separated
                    // lowercase-kebab feature names. A marker embedded in a comma-rich
                    // sentence parses to ZERO valid tokens, and the suites would be
                    // silently skipped — the parser is lenient about POSITION but
                    // strict about TOKEN SHAPE (same family as #2877/#2897, whose
                    // fixes only covered position). Surface it loudly instead.
                    // The sanctioned exception is the deliberate no-suite form:
                    // `**Feature tests:** none` (case-insensitive, optional
                    // parentheses) means "nothing to seed on purpose" — print an
                    // explicit note and fire no guard. A genuinely EMPTY marker
                    // still warns: it is a forgotten declaration, not a decision.
                    if features.is_empty() && section(&a2a, "## QA Expert").contains(FEATURE_TESTS_PREFIX) {
                        if feature_tests_declared_none(&a2a) {
                            notes.push("NO SUITES (declared none)".to_string());
                        } else {
                            let msg = "QA `**Feature tests:**` marker present but no valid feature names parsed — no suites persisted (write `**Feature tests:** <lowercase-kebab>[, <name>]`, `**Feature tests:** none` for a deliberately suite-less spec, and put any prose on a following line)";
                            notes.push(format!("WARNING: {}", msg));
                            let _ = append_event_attrs(issue, "guard.fired", &a.actor, to.as_str(), "blocked", msg, &[("guardId", "G-240"), ("guardKey", "feature_tests_marker_token_shape"), ("failureClass", "suite_persistence_silently_skipped"), ("site", "transition")]);
                        }
                    }
                    for feat in features {
                        match persist_tests(&feat) {
                            Ok(r) => { if r.written > 0 || r.unchanged > 0 { notes.push(format!("tests for '{}' → main", feat)); } }
                            // A declared-but-unseeded suite must surface, not vanish:
                            // the QA Expert seeds the files, and a silent skip here hides
                            // a brief/QA gap until the tester finds it mid-round.
                            Err(e) => { notes.push(format!("tests for '{}' NOT persisted: {}", feat, e)); }
                        }
                    }
                } else {
                    notes.push("test-suite persistence skipped (rework re-entry — suites already on main)".to_string());
                }
            }
            if let Some(n) = ensure_spec_branch(issue)? { notes.push(n); }
        }
        Phase::Testing => {
            // G-421 descent RE-CHECK (#3198): a stale spec branch must not
            // enter a test round — sync it with the trunk first (the machine
            // action, since no agent holds `git merge`).
            spec_branch_descends_from_main(issue)?;
            if let Some(n) = ensure_spec_pr(issue)? { notes.push(n); }
        }
        Phase::Audit => { if phase == Phase::Testing { if let Some(n) = ensure_spec_pr_merged(issue)? { notes.push(n); } } }
        Phase::Cleanup => {
            // Deterministic ad-hoc-script surfacing (the #3077 lesson): at the
            // cleanup boundary list every script an agent improvised under
            // `.opencode/tmp/<issue>/` and record it, so the Orchestrator can
            // route recurring ones to the Toolsmith before the run closes.
            // Best-effort and additive — it never blocks the transition.
            surface_adhoc_scripts(issue, &a.actor, to.as_str());
        }
        _ => {}
    }
    // M1 ROOT LEASE: the round's end RELEASES the root lease — a verdict is
    // now posted. Explicit by construction, never inferred from branch state.
    if phase == Phase::Testing && release_root_lease(issue) {
        println!(
            "ROOT LEASE RELEASED: #{} no longer holds the repo root (round ended: {} -> {})",
            issue, phase.as_str(), to.as_str()
        );
    }
    println!("TRANSITIONED: {} -> {}", phase.as_str(), to.as_str());
    // Mirror the new phase onto the GitHub project Status field (best-effort,
    // one-way: a failure is recorded + surfaced but never blocks the transition).
    let sync_outcome = sync_project_status(issue, to.as_str());
    if let Some(reason) = sync_failure_reason(&sync_outcome) {
        println!("[project-status] transition sync failure for #{}: {}", issue, reason);
    }
    append_event(issue, "transition", &a.actor, to.as_str(), "success", &format!("transitioned {} -> {}", phase.as_str(), to.as_str()))?;
    // Phase lifecycle events feed the duration metrics (cycle/lead time).
    append_event_attrs(issue, "phase.completed", &a.actor, phase.as_str(), "success", &format!("completed {}", phase.as_str()), &[("phase", phase.as_str()), ("to", to.as_str())])?;
    // Side-effect notes are printed (no auto Status comment is posted — the
    // feature issue is the single source of truth, agents comment explicitly).
    if !notes.is_empty() {
        println!("SIDE-EFFECTS: {}", notes.join("; "));
    }
    // Post any pending timeline-comment drafts (`.opencode/tmp/<issue>/*.md`):
    // Triage Plan, Fix Plan, Development Summary, Tests Runs.
    // NOTE ordering: this MUST run BEFORE the destination `phase.started` is
    // appended — the plan-comment decision counts prior `phase.started`
    // entries for the destination phase (prior_phase_entries), so appending
    // the new phase first makes a FIRST entry look like a rework and
    // collapses the full `## Triage Plan` into a `## Fix Plan (round 2)`
    // (bug observed on #2694). Re-entries (rework) still see the prior
    // round's phase.started in the log, so they correctly get the compact
    // Fix Plan.
    post_pending_comments(issue, &a.actor, to.as_str(), Some(phase.as_str()), Some(to.as_str()))?;
    append_event_attrs(issue, "phase.started", &a.actor, to.as_str(), "success", &format!("started {}", to.as_str()), &[("phase", to.as_str()), ("from", phase.as_str())])?;
    Ok(())
}

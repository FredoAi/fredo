//! `dispatch` / `dispatch-superseded` — the dispatch WRITE verbs.

use crate::prelude::*;


/// `dispatch` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    record_dispatch(issue, &a.actor, a)
}


/// `dispatch-superseded` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run_superseded(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    record_dispatch_superseded(issue, &a.actor, a)
}


/// `dispatch` — record the commit a role was dispatched against, BEFORE it runs.
pub(crate) fn record_dispatch(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch")?;
    let phase = current_phase(issue)?;
    let (target, source) = match a.target.as_deref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(t) => {
            if !is_hex_sha(t) {
                anyhow::bail!(
                    "dispatch --target `{}` is not a commit sha (7–40 hex characters) — record the commit the role is being told to read, not a branch name or prose; a target the machine cannot compare against the tip re-creates the ambiguity this record exists to remove",
                    t
                );
            }
            (t.to_string(), "explicit --target".to_string())
        }
        None => match current_dispatch_tip(issue) {
            Measured::Known(t) => (t, "resolved spec tip".to_string()),
            Measured::Unknown(why) => anyhow::bail!(
                "cannot record a dispatch with no target: {} — pass `--target <sha>` naming the commit the role is told to read (a record with no target cannot be compared against the tip, so it would re-create the ambiguity it exists to remove)",
                why
            ),
        },
    };
    let branch = format!("spec/{}", issue);
    let (round, _) = retry_state(issue);
    let rec = DispatchRecord {
        role: role.clone(),
        target: target.clone(),
        branch: branch.clone(),
        phase: phase.as_str().to_string(),
        round,
        recorded_at: ports().clock.now_rfc3339(),
    };
    let path = dispatch_record_path(issue, &role)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&rec)?)?;
    // A re-dispatch RESOLVES any prior supersession for this role — the marker is
    // the record of a void dispatch, and this one is new work.
    let marker = dispatch_marker_path(issue, &role)?;
    let cleared = std::fs::remove_file(&marker).is_ok();
    append_event_attrs(
        issue,
        "dispatch.recorded",
        actor,
        phase.as_str(),
        "success",
        &format!("dispatch to {} recorded against {}", role, short_sha(&target)),
        &[
            ("role", role.as_str()),
            ("target", target.as_str()),
            ("branch", branch.as_str()),
            ("round", &round.to_string()),
            ("target_source", source.as_str()),
        ],
    )?;
    println!(
        "DISPATCH RECORDED: {} @ {} ({}) — round {}; the context block now compares this target against the tip, so a moved branch is a REPORTED fact, not a silence",
        role,
        short_sha(&target),
        source,
        round
    );
    if cleared {
        println!("NOTE: cleared a prior supersession marker for `{}` — this dispatch supersedes it", role);
    }
    Ok(())
}


/// `dispatch-superseded` — declare a recorded dispatch VOID and place the marker.
pub(crate) fn record_dispatch_superseded(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch-superseded")?;
    let reason = a.reason.as_deref().map(|s| s.trim().to_string()).unwrap_or_default();
    if reason.is_empty() {
        anyhow::bail!(
            "dispatch-superseded requires --reason \"<why this dispatch is void>\" — the marker's whole value is that a later reader can tell WHY the round carried no result"
        );
    }
    let Some(rec) = read_dispatch_record(issue, &role) else {
        anyhow::bail!(
            "no recorded dispatch for `{}` on #{} — nothing to supersede. A dispatch is recorded with `--action dispatch --role {}` before the role runs; declaring an UNRECORDED dispatch superseded would assert a fact the machine never had, and would make the marker indistinguishable from a fabricated one",
            role, issue, role
        );
    };
    let phase = current_phase(issue)?;
    let (tip_render, tip_attr) = match current_dispatch_tip(issue) {
        Measured::Known(t) => (format!("`{}`", t), t),
        Measured::Unknown(w) => (format!("could not measure ({})", w), String::new()),
    };
    let marker = dispatch_marker_path(issue, &role)?;
    if let Some(parent) = marker.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let body = format!(
        "# Dispatch superseded — {role}\n\n\
         - role: {role}\n\
         - targeted commit: `{target}`\n\
         - recorded at: {recorded}\n\
         - tip at supersession: {tip}\n\
         - reason: {reason}\n\
         - recorded: {now}\n\n\
         This dispatch produced nothing and will produce nothing: it is VOID, not pending. An empty\n\
         directory therefore means the role NEVER STARTED rather than 'maybe running'.\n\n\
         Re-dispatch against the current tip, and state in the new brief what changed since the\n\
         targeted commit so the role does not re-derive work already done.\n\n\
         *Recorded by the pipeline state machine (`dispatch-superseded`).*\n",
        role = role,
        target = rec.target,
        recorded = if rec.recorded_at.is_empty() { "(unknown)".to_string() } else { rec.recorded_at.clone() },
        tip = tip_render,
        reason = reason,
        now = ports().clock.now_rfc3339(),
    );
    std::fs::write(&marker, body)?;
    let marker_rel = format!(".opencode/tmp/{}/dispatch-superseded-{}.md", issue, role);
    let mut attrs: Vec<(&str, &str)> = vec![
        ("role", role.as_str()),
        ("target", rec.target.as_str()),
        ("reason", reason.as_str()),
        ("marker", marker_rel.as_str()),
    ];
    if !tip_attr.is_empty() {
        attrs.push(("tip", tip_attr.as_str()));
    }
    append_event_attrs(
        issue,
        "dispatch.superseded",
        actor,
        phase.as_str(),
        "success",
        &format!("dispatch to {} against {} declared VOID: {}", role, short_sha(&rec.target), reason),
        &attrs,
    )?;
    println!(
        "DISPATCH SUPERSEDED: {} — targeted {}; tip was {}; reason: {}",
        role,
        short_sha(&rec.target),
        tip_render,
        reason
    );
    println!(
        "MARKER WRITTEN: {} (an empty directory now means 'never started')",
        marker.display()
    );
    Ok(())
}


/// The `--role` for the dispatch actions: required, and a KNOWN pipeline agent —
/// a mistyped role would record a dispatch nobody can be held to, which is the same
/// absence-with-two-meanings one level in.
pub(crate) fn validated_role(a: &ActionArgs, action: &str) -> anyhow::Result<String> {
    let role = a.role.as_deref().unwrap_or("").trim().to_ascii_lowercase();
    if role.is_empty() {
        anyhow::bail!("{} requires --role <agent> (the dispatched role)", action);
    }
    let mut known: Vec<String> = load_config()?.agents.keys().cloned().collect();
    known.sort();
    if !known.iter().any(|k| *k == role) {
        anyhow::bail!(
            "{} --role `{}` is not a pipeline agent — known roles: {}. A mistyped role records a dispatch no agent can answer for",
            action, role, known.join(", ")
        );
    }
    Ok(role)
}

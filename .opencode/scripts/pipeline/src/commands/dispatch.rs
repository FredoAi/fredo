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


/// `dispatch-session` — settle the join key of an already-recorded dispatch (Spec #3361).
pub(crate) fn run_session(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    record_dispatch_session(issue, &a.actor, a)
}


/// `dispatch-session` — settle a `pending` dispatch record's `session` field, AFTER the
/// `subagent` tool result told the Orchestrator which session it started. The record is
/// written BEFORE the role runs (the #3201 guarantee), so a fresh dispatch cannot know
/// its session id at pre-write time; this action is the second write point, and it is
/// the only route from `pending` to an attributed id (or to the `unattributed` sentinel).
///
/// Non-gameable, mirroring `dispatch-superseded`:
///   - an UNRECORDED role is refused (nothing to settle);
///   - a `legacy` record is refused — it predates the field, so a settle here would
///     write a session id no span can carry (a FABRICATED attribution);
///   - a record already settled as a DIFFERENT value is refused — a dispatch starts
///     exactly one session;
///   - an identical repeat is a NO-OP (no event, no write).
pub(crate) fn record_dispatch_session(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch-session")?;
    let stream = dispatch_stream(a)?;
    let reason = a.reason.as_deref().map(|s| s.trim().to_string()).unwrap_or_default();
    if a.session_id.is_some() && a.unattributed {
        anyhow::bail!(
            "dispatch-session takes EITHER --session-id <id> OR --unattributed --reason \"<why>\" — never both. A session id and a named absence are different readings, and a record carrying both would be neither"
        );
    }
    let session = if a.unattributed {
        if reason.is_empty() {
            anyhow::bail!(
                "dispatch-session --unattributed requires --reason \"<why the session could not be determined>\" — a named absence with no reason is indistinguishable from a blank field, which is exactly the silence AC-2 forbids"
            );
        }
        SESSION_UNATTRIBUTED.to_string()
    } else {
        let Some(raw) = a.session_id.as_deref() else {
            anyhow::bail!(
                "dispatch-session requires --session-id <id> (the id the `subagent` tool result carries) or --unattributed --reason \"<why>\" (a named absence)"
            );
        };
        if !reason.is_empty() {
            anyhow::bail!(
                "dispatch-session --reason belongs to the --unattributed settle only — an attributed session needs no reason, and a reason on an attributed settle would blur a declaration with a measurement"
            );
        }
        validated_session_id(raw)?
    };
    let Some(mut rec) = read_dispatch_record(issue, &role, &stream) else {
        anyhow::bail!(
            "no recorded dispatch for `{}` on #{} — nothing to settle. A dispatch is recorded with `--action dispatch --role {}` before the role runs; settling an UNRECORDED dispatch would assert a fact the machine never had",
            role, issue, role
        );
    };
    if rec.session == SESSION_LEGACY {
        anyhow::bail!(
            "the recorded dispatch for `{}` on #{} predates the `session` field (read-side literal `legacy`) — re-dispatch to capture it (`--action dispatch --role {} --session-id <id>`). Settling it here would write a session id that was never captured, and no span can carry it: a fabricated attribution",
            role, issue, role
        );
    }
    if rec.session == session {
        println!(
            "NO-OP: the dispatch for `{}` on #{} already records session `{}` — nothing to settle",
            role, issue, session
        );
        return Ok(());
    }
    if rec.session != SESSION_PENDING {
        anyhow::bail!(
            "the recorded dispatch for `{}` on #{} is already settled as `{}` — a dispatch starts exactly ONE session, so a second settle naming `{}` is refused. Re-dispatch the role to record a new session",
            role, issue, rec.session, session
        );
    }
    rec.session = session.clone();
    let path = dispatch_record_path(issue, &role, &stream)?;
    std::fs::write(&path, serde_json::to_string_pretty(&rec)?)?;
    // The phase is the RECORD's own phase (the dispatch's phase), read from disk rather
    // than from GitHub: a settle must stay drivable on a scratch issue whose record
    // exists but whose issue does not (the `tokens` contract's fixture rule).
    let phase = if rec.phase.is_empty() { "unknown".to_string() } else { rec.phase.clone() };
    let mut attrs: Vec<(&str, &str)> = vec![
        ("role", role.as_str()),
        ("stream", stream.as_str()),
        ("session", session.as_str()),
    ];
    if session == SESSION_UNATTRIBUTED {
        attrs.push(("reason", reason.as_str()));
    }
    append_event_attrs(
        issue,
        "dispatch.session",
        actor,
        &phase,
        "success",
        &format!("dispatch to {} settled session {}", role, session),
        &attrs,
    )?;
    println!(
        "DISPATCH SESSION SETTLED: {} — session `{}` recorded on .opencode/tmp/{}/dispatch-{}.{}.json",
        role, session, issue, role, stream
    );
    if session == SESSION_UNATTRIBUTED {
        println!("NAMED ABSENCE: reason — {}", reason);
    }
    Ok(())
}


/// `dispatch` — record the commit a role was dispatched against, BEFORE it runs.
pub(crate) fn record_dispatch(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch")?;
    let stream = dispatch_stream(a)?;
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
    // The join key (Spec #3361): a resume dispatch knows the session id up front, so
    // it can be recorded BEFORE the role runs; otherwise the record is `pending` and
    // `dispatch-session` settles it once the `subagent` tool result carries the id.
    let session = match a.session_id.as_deref() {
        Some(raw) => validated_session_id(raw)?,
        None => SESSION_PENDING.to_string(),
    };
    let rec = DispatchRecord {
        role: role.clone(),
        stream: stream.clone(),
        target: target.clone(),
        branch: branch.clone(),
        phase: phase.as_str().to_string(),
        round,
        recorded_at: ports().clock.now_rfc3339(),
        session: session.clone(),
    };
    let path = dispatch_record_path(issue, &role, &stream)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&rec)?)?;
    // A re-dispatch RESOLVES any prior supersession for this `(role, stream)` — the
    // marker is the record of a void dispatch, and this one is new work. The DEFAULT
    // stream also clears a LEGACY role-keyed marker: the read-side projection maps it
    // to the same key, so leaving it would make the fresh record read SUPERSEDED.
    let marker = dispatch_marker_path(issue, &role, &stream)?;
    let mut cleared = std::fs::remove_file(&marker).is_ok();
    if stream == STREAM_DEFAULT {
        if let Ok(legacy) = legacy_dispatch_marker_path(issue, &role) {
            cleared = std::fs::remove_file(&legacy).is_ok() || cleared;
        }
    }
    append_event_attrs(
        issue,
        "dispatch.recorded",
        actor,
        phase.as_str(),
        "success",
        &format!("dispatch to {} recorded against {}", role, short_sha(&target)),
        &[
            ("role", role.as_str()),
            ("stream", stream.as_str()),
            ("target", target.as_str()),
            ("branch", branch.as_str()),
            ("round", &round.to_string()),
            ("target_source", source.as_str()),
            ("session", session.as_str()),
        ],
    )?;
    println!(
        "DISPATCH RECORDED: {} @ {} ({}) — round {}; session {}; the context block now compares this target against the tip, so a moved branch is a REPORTED fact, not a silence",
        role,
        short_sha(&target),
        source,
        round,
        session
    );
    if cleared {
        println!("NOTE: cleared a prior supersession marker for `{}` — this dispatch supersedes it", role);
    }
    Ok(())
}


/// `dispatch-superseded` — declare a recorded dispatch VOID and place the marker.
pub(crate) fn record_dispatch_superseded(issue: u32, actor: &str, a: &ActionArgs) -> anyhow::Result<()> {
    let role = validated_role(a, "dispatch-superseded")?;
    let stream = dispatch_stream(a)?;
    let reason = a.reason.as_deref().map(|s| s.trim().to_string()).unwrap_or_default();
    if reason.is_empty() {
        anyhow::bail!(
            "dispatch-superseded requires --reason \"<why this dispatch is void>\" — the marker's whole value is that a later reader can tell WHY the round carried no result"
        );
    }
    let Some(rec) = read_dispatch_record(issue, &role, &stream) else {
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
    let marker = dispatch_marker_path(issue, &role, &stream)?;
    if let Some(parent) = marker.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let body = format!(
        "# Dispatch superseded — {role}\n\n\
         - role: {role}\n\
         - stream: {stream}\n\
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
        stream = stream,
        target = rec.target,
        recorded = if rec.recorded_at.is_empty() { "(unknown)".to_string() } else { rec.recorded_at.clone() },
        tip = tip_render,
        reason = reason,
        now = ports().clock.now_rfc3339(),
    );
    std::fs::write(&marker, body)?;
    let marker_rel = format!(".opencode/tmp/{}/dispatch-superseded-{}.{}.md", issue, role, stream);
    let mut attrs: Vec<(&str, &str)> = vec![
        ("role", role.as_str()),
        ("stream", stream.as_str()),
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


/// The `--stream` label for a dispatch write verb (Spec #3613): the validated
/// `--stream <label>` value, or the `default` stream when the flag is omitted. The
/// grammar check runs again here (it already ran at the entry point in `stream_argv`)
/// so the verb's own call site can never write an unvalidated label into a path.
pub(crate) fn dispatch_stream(a: &ActionArgs) -> anyhow::Result<String> {
    match a.stream.as_deref() {
        Some(raw) => validated_stream(raw),
        None => Ok(default_stream_state()),
    }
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

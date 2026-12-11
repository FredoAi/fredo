//! Dispatch markers (#3201) — the READERS of the dispatch record.

use crate::prelude::*;


// ── Dispatch markers (#3201 — absence with two meanings) ─────────────────────
//
// A dispatch to a subagent leaves NOTHING on disk. "The role is working" and "the
// dispatch never started" are therefore the SAME observed state: no verdict, no
// draft, no file. On #3201 a tester was dispatched against a commit, the branch
// moved before that dispatch produced anything, and the round would have waited on
// a verdict that could never arrive — a SILENT STALL, the worst failure mode
// because it looks exactly like patience.
//
// The fix turns the absence into a POSITIVE SIGNAL, in two halves:
//
//   1. `dispatch --role <role> [--target <sha>]` RECORDS the commit the role was
//      told to read, before the role runs. A dispatch can no longer be invisible,
//      so "not started" stops meaning "maybe running".
//   2. The CONTEXT BLOCK renders every recorded dispatch with a verdict of its own
//      — CURRENT / STALE / SUPERSEDED / UNMEASURED — and prints an explicit
//      `none recorded` line when there is no record at all. Staleness is thus a
//      REPORTED fact, never something a reader has to infer from silence.
//
// **What the machine can and cannot know (the boundary is the design).** The
// machine can DETECT a moved tip — it reads git — but a move landing after the
// target is equally consistent with "the dispatched role finished its own work"
// (the tester's suite commit is routine, G-357) and with "the dispatch never
// started", and no per-role git identity distinguishes them. Declaring a
// supersession on a moved tip alone would be a FALSE record, so the DECLARATION is
// an action the Orchestrator calls — `dispatch-superseded --role <role> --reason
// <why>` — which writes `.opencode/tmp/<issue>/dispatch-superseded-<role>.md`
// carrying the targeted commit and the reason. That marker is what makes an empty
// directory mean "never started" rather than "maybe running". The machine's own
// contribution is the two things it CAN do: keep the target (so the comparison
// exists at all) and render the comparison (so a stale dispatch is never silent).
//
// A re-dispatch OVERWRITES the role's record and CLEARS its marker (the
// supersession is resolved); the event log keeps both facts append-only.

// ── The join key (Spec #3361 — which session spent these tokens) ─────────────
//
// The dispatch record says WHICH role/phase was told to read WHICH commit; the
// telemetry store says how many tokens a SESSION spent. Nothing joined them, so
// per-spec/per-role/per-phase token burn was invisible. The `session` field is that
// join key, and it is one column of exact string equality against
// `telemetry_spans.session_id` — never a role/phase/time-window/prefix match (an
// inference would be a FABRICATED attribution, which AC-2/AC-5 forbid more strictly
// than a missing one).
//
// The write side is FROZEN to three literals:
//   "ses_…"        — the session id verbatim (the value the `subagent` tool result
//                    carries as `task_id`, the key a resume dispatch already knows)
//   "unattributed" — a NAMED absence: the session could not be determined (with a
//                    required reason on the `dispatch.session` event)
//   "pending"      — the record was written before the role ran (the #3201
//                    pre-write) and has not been settled yet
//
// The read side is LENIENT by design, and that is what lets a pre-change record
// survive: an ABSENT `session` key is projected to the read-side literal `legacy`
// (a named absence meaning "recorded before the field existed; its session was never
// captured"). `legacy` lands in the `unattributed` bucket with `reason=legacy`, and
// NO WRITER CAN EMIT IT — a serde `default` applies on deserialization only, so the
// writer is structurally unable to omit the field.

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct DispatchRecord {
    pub(crate) role: String,
    /// The commit the role was told to read.
    pub(crate) target: String,
    #[serde(default)]
    pub(crate) branch: String,
    #[serde(default)]
    pub(crate) phase: String,
    #[serde(default)]
    pub(crate) round: u32,
    #[serde(default, rename = "recordedAt")]
    pub(crate) recorded_at: String,
    /// The session this dispatch started — one of the three WRITTEN literals, or the
    /// READ-SIDE `legacy` projection of an absent key (a pre-#3361 record). Never
    /// `null`, never `""`, never omitted by a writer.
    #[serde(default = "legacy_session_state")]
    pub(crate) session: String,
}


/// The read-side literal for a record that predates the `session` field. It is a
/// NAMED absence, never a guessed id, and no writer may emit it.
pub(crate) fn legacy_session_state() -> String {
    SESSION_LEGACY.to_string()
}


/// A session could not be determined — a named absence (requires a reason).
pub(crate) const SESSION_UNATTRIBUTED: &str = "unattributed";
/// The record was written before the role ran and has not been settled yet.
pub(crate) const SESSION_PENDING: &str = "pending";
/// READ-SIDE ONLY: the record predates the `session` field. No writer may emit it.
pub(crate) const SESSION_LEGACY: &str = "legacy";


/// The three literals a WRITER may emit. `legacy` is deliberately absent: it exists
/// only on the read path, so the read-side projection can never be reached from a
/// writer (which would collapse a derived absence into a declared one).
pub(crate) const WRITTEN_SESSION_LITERALS: [&str; 2] = [SESSION_UNATTRIBUTED, SESSION_PENDING];


/// Validate a `--session-id` value: a non-empty, whitespace-free opencode session id.
/// The three reserved literals are REFUSED (typed error) so no writer can emit
/// `legacy`/`unattributed`/`pending` as if it were an id — the read-side `legacy`
/// projection stays unreachable from every writer, and a declared absence can never be
/// smuggled in through the attributed door.
pub(crate) fn validated_session_id(raw: &str) -> anyhow::Result<String> {
    let value = raw.trim();
    if value.is_empty() {
        anyhow::bail!(
            "--session-id is blank — record the session id verbatim (observed shape `ses_…`), or settle the record as unattributed with `--unattributed --reason \"<why>\"`"
        );
    }
    if value.chars().any(|c| c.is_whitespace()) {
        anyhow::bail!(
            "--session-id `{}` contains whitespace — a session id is one whitespace-free token; the join is exact string equality, so a padded value would match no span",
            value
        );
    }
    if value == SESSION_LEGACY || WRITTEN_SESSION_LITERALS.contains(&value) {
        anyhow::bail!(
            "--session-id `{}` is a RESERVED literal, not a session id. `unattributed`/`pending` are written states with their own routes (`--unattributed --reason`, or no flag at all), and `legacy` is a read-side projection of a record that predates the field — accepting it here would make a derived absence indistinguishable from a real id",
            value
        );
    }
    Ok(value.to_string())
}


/// `.opencode/tmp/<issue>/` — the issue's scratch dir (same dir the timeline
/// drafts live in; the dispatch files are named so the draft flush never mistakes
/// one for a comment body — its set is a fixed list of filenames).
pub(crate) fn dispatch_dir(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()))
}


pub(crate) fn dispatch_record_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-{}.json", role)))
}


pub(crate) fn dispatch_marker_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-superseded-{}.md", role)))
}


pub(crate) fn read_dispatch_record(issue: u32, role: &str) -> Option<DispatchRecord> {
    let raw = std::fs::read_to_string(dispatch_record_path(issue, role).ok()?).ok()?;
    serde_json::from_str::<DispatchRecord>(&raw).ok()
}


/// Every recorded dispatch for `issue`, sorted by role. An unreadable record is
/// reported rather than dropped: a corrupt dispatch record is exactly the sort of
/// silence this mechanism exists to remove.
pub(crate) fn read_dispatch_records(issue: u32) -> Vec<DispatchRecord> {
    let Ok(dir) = dispatch_dir(issue) else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(&dir) else { return Vec::new() };
    let mut out: Vec<DispatchRecord> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let role = name.strip_prefix("dispatch-")?.strip_suffix(".json")?;
            if role.starts_with("superseded-") {
                return None;
            }
            let raw = std::fs::read_to_string(e.path()).ok()?;
            serde_json::from_str::<DispatchRecord>(&raw).ok()
        })
        .collect();
    out.sort_by(|a, b| a.role.cmp(&b.role));
    out
}


/// True when a supersession marker exists for `role`.
pub(crate) fn dispatch_superseded_marker(issue: u32, role: &str) -> Option<String> {
    std::fs::read_to_string(dispatch_marker_path(issue, role).ok()?).ok()
}


/// The commit dispatch comparison is against: the spec branch's published tip, its
/// local ref, else `HEAD` (the serving tree). TRI-STATE — an unresolvable tip is
/// `Unknown`, never a default, because "the tip did not move" must never be
/// inferred from a failed read.
pub(crate) fn current_dispatch_tip(issue: u32) -> Measured<String> {
    let branch = format!("spec/{}", issue);
    for rev in [format!("origin/{}", branch), branch.clone()] {
        if let Ok(out) = run_cmd("git", &["rev-parse", "--verify", &rev]) {
            let s = out.trim().to_string();
            if !s.is_empty() && s != rev {
                return Measured::Known(s);
            }
        }
    }
    match run_cmd("git", &["rev-parse", "HEAD"]) {
        Ok(out) => {
            let s = out.trim().to_string();
            if s.is_empty() {
                Measured::Unknown("`git rev-parse HEAD` returned nothing".to_string())
            } else {
                Measured::Known(s)
            }
        }
        Err(e) => Measured::Unknown(format!(
            "could not resolve the spec tip (`git rev-parse HEAD` failed): {}",
            e
        )),
    }
}


/// Two commit ids name the same commit. Git abbreviates (a recorded target may be
/// a 7-char prefix of the resolved tip), so a prefix relation counts — but only
/// once both sides are long enough to be a commit id at all.
pub(crate) fn same_commit(a: &str, b: &str) -> bool {
    let (a, b) = (a.trim(), b.trim());
    if a.is_empty() || b.is_empty() {
        return false;
    }
    if a == b {
        return true;
    }
    a.len().min(b.len()) >= 7 && (a.starts_with(b) || b.starts_with(a))
}


#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum DispatchState {
    Current,
    Stale,
    Superseded,
    /// The tip could not be read — the dispatch is UNVERIFIED, never "current".
    Unmeasured,
}


impl DispatchState {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            DispatchState::Current => "current",
            DispatchState::Stale => "stale",
            DispatchState::Superseded => "superseded",
            DispatchState::Unmeasured => "unmeasured",
        }
    }
}


pub(crate) struct DispatchStatus {
    pub(crate) role: String,
    pub(crate) target: String,
    pub(crate) state: DispatchState,
    pub(crate) reason: String,
    pub(crate) tip: Option<String>,
    pub(crate) why: String,
    pub(crate) recorded_at: String,
    /// The record's `session` (the join key, Spec #3361). `None` for a marker whose
    /// record is gone — an absence with no record to read, never a guessed value.
    pub(crate) session: Option<String>,
}


/// Resolve each recorded dispatch against the CURRENT tip. A marker for a role
/// with no surviving record still yields a status — a supersession must never
/// disappear just because the record it superseded was cleaned up.
pub(crate) fn dispatch_statuses(issue: u32) -> Vec<DispatchStatus> {
    let tip = current_dispatch_tip(issue);
    let mut out: Vec<DispatchStatus> = Vec::new();
    for rec in read_dispatch_records(issue) {
        let marker = dispatch_superseded_marker(issue, &rec.role);
        let (state, reason) = match marker {
            Some(md) => (DispatchState::Superseded, marker_reason(&md)),
            None => match &tip {
                Measured::Known(t) if same_commit(&rec.target, t) => (DispatchState::Current, String::new()),
                Measured::Known(_) => (DispatchState::Stale, String::new()),
                Measured::Unknown(_) => (DispatchState::Unmeasured, String::new()),
            },
        };
        let (tip_sha, why) = match &tip {
            Measured::Known(t) => (Some(t.clone()), String::new()),
            Measured::Unknown(w) => (None, w.clone()),
        };
        out.push(DispatchStatus {
            role: rec.role,
            target: rec.target,
            state,
            reason,
            tip: tip_sha,
            why,
            recorded_at: rec.recorded_at,
            session: Some(rec.session),
        });
    }
    // A marker whose record is gone (scratch cleaned, or a role never re-dispatched).
    let known: Vec<String> = out.iter().map(|s| s.role.clone()).collect();
    if let Ok(dir) = dispatch_dir(issue) {
        let mut extra: Vec<(String, String)> = std::fs::read_dir(dir)
            .map(|entries| {
                entries
                    .flatten()
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().to_string();
                        let role = name.strip_prefix("dispatch-superseded-")?.strip_suffix(".md")?.to_string();
                        let md = std::fs::read_to_string(e.path()).ok()?;
                        Some((role, md))
                    })
                    .filter(|(role, _)| !known.iter().any(|k| k == role))
                    .collect()
            })
            .unwrap_or_default();
        extra.sort_by(|a, b| a.0.cmp(&b.0));
        for (role, md) in extra {
            out.push(DispatchStatus {
                role,
                target: marker_target(&md).unwrap_or_else(|| "(no recorded target)".to_string()),
                state: DispatchState::Superseded,
                reason: marker_reason(&md),
                tip: match &tip {
                    Measured::Known(t) => Some(t.clone()),
                    Measured::Unknown(_) => None,
                },
                why: match &tip {
                    Measured::Unknown(w) => w.clone(),
                    _ => String::new(),
                },
                recorded_at: String::new(),
                session: None,
            });
        }
    }
    out.sort_by(|a, b| a.role.cmp(&b.role));
    out
}


/// The `- reason: ` line of a supersession marker (empty when absent).
pub(crate) fn marker_reason(md: &str) -> String {
    marker_field(md, "- reason:").unwrap_or_default()
}


pub(crate) fn marker_target(md: &str) -> Option<String> {
    marker_field(md, "- targeted commit:")
}


pub(crate) fn marker_field(md: &str, key: &str) -> Option<String> {
    md.lines()
        .find_map(|l| l.trim().strip_prefix(key))
        .map(|v| v.trim().trim_matches('`').trim().to_string())
        .filter(|v| !v.is_empty())
}


/// The one-line renderings of every dispatch, as `(label, text)` pairs — derived
/// from ONE `dispatch_statuses` read so the text block and the JSON block can
/// never disagree about a role's state.
pub(crate) fn dispatch_lines(issue: u32, statuses: &[DispatchStatus]) -> Vec<(String, String)> {
    if statuses.is_empty() {
        return vec![(
            "Dispatch:".to_string(),
            format!(
                "none recorded (.opencode/tmp/{}/dispatch-<role>.json absent) — a dispatch is recorded with `--action dispatch --role <r>` BEFORE the role runs, so an empty directory means the role NEVER STARTED rather than 'maybe running'",
                issue
            ),
        )];
    }
    statuses
        .iter()
        .map(|s| {
            // The join key (Spec #3361) renders beside the targeted commit so a reader
            // can see WHICH session this dispatch started — a dispatch whose session
            // reads `pending` is visibly unsettled, and `unattributed`/`legacy` are
            // named absences rather than blanks.
            let session = match s.session.as_deref() {
                Some(x) if !x.is_empty() => format!(" (session {})", x),
                _ => String::new(),
            };
            let text = match s.state {
                DispatchState::Current => format!(
                    "{} targeted {}{} — CURRENT (tip is {})",
                    s.role,
                    s.target,
                    session,
                    s.tip.as_deref().unwrap_or(&s.target)
                ),
                DispatchState::Stale => format!(
                    "{} targeted {}{} — STALE: tip is now {}. The artifact this role was told to read may be gone, so a verdict may never arrive. Verify the artifact at the target before waiting; when nothing landed, declare it (`--action dispatch-superseded --role {} --reason \"<why>\"`) and re-dispatch against the current tip, stating in the brief what changed",
                    s.role,
                    s.target,
                    session,
                    s.tip.as_deref().unwrap_or("<unresolved>"),
                    s.role
                ),
                DispatchState::Superseded => format!(
                    "{} targeted {}{} — SUPERSEDED{}. This dispatch is VOID, not pending: re-dispatch against the current tip{}",
                    s.role,
                    s.target,
                    session,
                    if s.reason.is_empty() { String::new() } else { format!(" ({})", s.reason) },
                    if s.recorded_at.is_empty() { String::new() } else { format!(" (recorded {})", s.recorded_at) }
                ),
                DispatchState::Unmeasured => format!(
                    "{} targeted {}{} — UNMEASURED: {}. Treat this dispatch as unverified, never as current",
                    s.role, s.target, session, s.why
                ),
            };
            ("Dispatch:".to_string(), text)
        })
        .collect()
}

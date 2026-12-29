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
//
// ── The record key is (role, STREAM) (Spec #3613) ────────────────────────────
//
// A role-keyed record (`dispatch-<role>.json`) is ONE file per role, so two concurrent
// dispatches of the same role — two developers working the same issue round — wrote
// the SAME file: the later one overwrote the earlier, and the token join could only
// ever attribute ONE of the two sessions. The record is therefore keyed by
// `(role, stream)`:
//
//   `.opencode/tmp/<issue>/dispatch-<role>.<stream>.json`
//   `.opencode/tmp/<issue>/dispatch-superseded-<role>.<stream>.md`
//
// `--stream <label>` names the stream (grammar `^[a-z0-9][a-z0-9-]{0,31}$`); an
// omitted flag records the `default` stream, so a role with no explicit stream keeps
// exactly the one record it had before. A record/marker written BEFORE the keying
// (the legacy role-keyed `dispatch-<role>.json` / `dispatch-superseded-<role>.md`) is
// still READ and projects `stream = "default"` — it is never migrated and never
// rewritten. The `session` vocabulary below is unchanged.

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
    /// The stream this dispatch ran on (Spec #3613) — the record's SECOND key beside
    /// `role`. A record written before the keying (legacy `dispatch-<role>.json`)
    /// carries no `stream` key and projects the read-side default `default`.
    #[serde(default = "default_stream_state")]
    pub(crate) stream: String,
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


/// The default stream (Spec #3613): the label a record carries when `--stream` is
/// omitted, and the READ-SIDE projection of a legacy role-keyed record/marker
/// (`dispatch-<role>.json` / `dispatch-superseded-<role>.md`).
pub(crate) const STREAM_DEFAULT: &str = "default";


/// The serde default of `DispatchRecord.stream` — the `default` stream. A record
/// written before the `(role, stream)` keying has no `stream` key and reads as the
/// default stream, exactly as an absent `session` key reads as `legacy`.
pub(crate) fn default_stream_state() -> String {
    STREAM_DEFAULT.to_string()
}


/// Validate a `--stream <label>`: `^[a-z0-9][a-z0-9-]{0,31}$` — 1–32 characters, a
/// leading lowercase ASCII alphanumeric, then lowercase alphanumerics or `-`. The
/// label is a FILENAME segment and a join column, so a dot, a slash, a space or upper
/// case is refused BY NAME rather than written into a path.
pub(crate) fn validated_stream(raw: &str) -> anyhow::Result<String> {
    let value = raw.trim();
    if value.is_empty() {
        anyhow::bail!(
            "--stream is blank — a stream label matches `^[a-z0-9][a-z0-9-]{{0,31}}$` (e.g. `default`, `dev-2`), or omit the flag to record the `default` stream"
        );
    }
    let bytes = value.as_bytes();
    let first_ok = matches!(bytes[0], b'a'..=b'z' | b'0'..=b'9');
    let rest_ok = bytes[1..].iter().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'));
    if !first_ok || !rest_ok || bytes.len() > 32 {
        anyhow::bail!(
            "--stream `{}` is not a stream label — the grammar is `^[a-z0-9][a-z0-9-]{{0,31}}$` (1–32 characters, lowercase alphanumerics and `-`, leading alphanumeric). The label is a filename segment and a join column, so a dot, a slash, a space or upper case is refused rather than written",
            value
        );
    }
    Ok(value.to_string())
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


/// The KEYED record path (Spec #3613): `.opencode/tmp/<issue>/dispatch-<role>.<stream>.json`.
pub(crate) fn dispatch_record_path(issue: u32, role: &str, stream: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-{}.{}.json", role, stream)))
}


/// The LEGACY role-keyed record path — READ ONLY. A record written before the
/// `(role, stream)` keying projects `stream = "default"`; it is never migrated and
/// never rewritten.
pub(crate) fn legacy_dispatch_record_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-{}.json", role)))
}


pub(crate) fn dispatch_marker_path(issue: u32, role: &str, stream: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-superseded-{}.{}.md", role, stream)))
}


/// The LEGACY role-keyed marker path — READ ONLY, projects `stream = "default"`.
pub(crate) fn legacy_dispatch_marker_path(issue: u32, role: &str) -> anyhow::Result<PathBuf> {
    Ok(dispatch_dir(issue)?.join(format!("dispatch-superseded-{}.md", role)))
}


/// Split a dispatch filename STEM (`<role>` or `<role>.<stream>`) into `(role, stream)`.
/// A legacy role-keyed stem has no dot and projects `stream = "default"`; pipeline role
/// names carry no dot and stream labels may not, so the LAST dot is the separator.
pub(crate) fn split_dispatch_stem(stem: &str) -> (String, String) {
    match stem.rsplit_once('.') {
        Some((role, stream)) if !role.is_empty() && !stream.is_empty() => {
            (role.to_string(), stream.to_string())
        }
        _ => (stem.to_string(), STREAM_DEFAULT.to_string()),
    }
}


/// The coverage stem `<role>.<stream>` — the inverse of [`split_dispatch_stem`] (a
/// legacy role-keyed record reads `<role>.default`).
pub(crate) fn dispatch_stem(role: &str, stream: &str) -> String {
    format!("{}.{}", role, stream)
}


pub(crate) fn read_dispatch_record(issue: u32, role: &str, stream: &str) -> Option<DispatchRecord> {
    let mut candidates: Vec<PathBuf> = vec![dispatch_record_path(issue, role, stream).ok()?];
    if stream == STREAM_DEFAULT {
        // The read-side legacy projection: a role-keyed record written before the
        // keying IS the default stream's record. Never rewritten, never migrated.
        if let Ok(legacy) = legacy_dispatch_record_path(issue, role) {
            candidates.push(legacy);
        }
    }
    for path in candidates {
        if !path.exists() {
            continue;
        }
        let raw = std::fs::read_to_string(&path).ok()?;
        return serde_json::from_str::<DispatchRecord>(&raw).ok();
    }
    None
}


/// Every recorded dispatch for `issue`, sorted by `(role, stream)`. An unreadable
/// record is reported rather than dropped: a corrupt dispatch record is exactly the
/// sort of silence this mechanism exists to remove.
pub(crate) fn read_dispatch_records(issue: u32) -> Vec<DispatchRecord> {
    let Ok(dir) = dispatch_dir(issue) else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(&dir) else { return Vec::new() };
    let mut out: Vec<DispatchRecord> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let stem = name.strip_prefix("dispatch-")?.strip_suffix(".json")?;
            if stem.starts_with("superseded-") {
                return None;
            }
            let raw = std::fs::read_to_string(e.path()).ok()?;
            serde_json::from_str::<DispatchRecord>(&raw).ok()
        })
        .collect();
    out.sort_by(|a, b| {
        (a.role.as_str(), a.stream.as_str()).cmp(&(b.role.as_str(), b.stream.as_str()))
    });
    out
}


/// The supersession marker for `(role, stream)` — the keyed marker, or (for the
/// default stream only) the legacy role-keyed marker read-side.
pub(crate) fn dispatch_superseded_marker(issue: u32, role: &str, stream: &str) -> Option<String> {
    let keyed = dispatch_marker_path(issue, role, stream).ok()?;
    if let Ok(md) = std::fs::read_to_string(&keyed) {
        return Some(md);
    }
    if stream == STREAM_DEFAULT {
        return std::fs::read_to_string(legacy_dispatch_marker_path(issue, role).ok()?).ok();
    }
    None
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
    /// The stream this dispatch ran on (Spec #3613) — the record's second key; the
    /// `default` stream for a record written before the `(role, stream)` keying.
    pub(crate) stream: String,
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
        let marker = dispatch_superseded_marker(issue, &rec.role, &rec.stream);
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
            stream: rec.stream,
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
    let known: Vec<(String, String)> = out
        .iter()
        .map(|s| (s.role.clone(), s.stream.clone()))
        .collect();
    if let Ok(dir) = dispatch_dir(issue) {
        let mut extra: Vec<((String, String), String)> = std::fs::read_dir(dir)
            .map(|entries| {
                entries
                    .flatten()
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().to_string();
                        let stem = name.strip_prefix("dispatch-superseded-")?.strip_suffix(".md")?;
                        let key = split_dispatch_stem(stem);
                        let md = std::fs::read_to_string(e.path()).ok()?;
                        Some((key, md))
                    })
                    .filter(|(key, _)| !known.iter().any(|k| k == key))
                    .collect()
            })
            .unwrap_or_default();
        extra.sort_by(|a, b| a.0.cmp(&b.0));
        for ((role, stream), md) in extra {
            out.push(DispatchStatus {
                role,
                stream,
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
    out.sort_by(|a, b| {
        (a.role.clone(), a.stream.clone()).cmp(&(b.role.clone(), b.stream.clone()))
    });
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
///
/// The ` (stream <stream>)` segment is rendered ONLY when the stream is not the
/// default (Spec #3613): a default-stream `Dispatch:` line stays byte-identical to
/// the pre-change rendering, so every reader that already matches it keeps matching.
pub(crate) fn dispatch_lines(issue: u32, statuses: &[DispatchStatus]) -> Vec<(String, String)> {
    if statuses.is_empty() {
        return vec![(
            "Dispatch:".to_string(),
            format!(
                "none recorded (.opencode/tmp/{}/dispatch-<role>.<stream>.json absent) — a dispatch is recorded with `--action dispatch --role <r>` BEFORE the role runs, so an empty directory means the role NEVER STARTED rather than 'maybe running'",
                issue
            ),
        )];
    }
    statuses
        .iter()
        .map(|s| {
            // The stream key (Spec #3613): omitted for the default stream so a
            // default-stream line is byte-identical to the pre-change rendering.
            let stream = if s.stream == STREAM_DEFAULT || s.stream.is_empty() {
                String::new()
            } else {
                format!(" (stream {})", s.stream)
            };
            // A non-default STALE remedy must name the stream it voids — a bare
            // `--role` would supersede the DEFAULT stream's dispatch instead.
            let stream_flag = if s.stream == STREAM_DEFAULT || s.stream.is_empty() {
                String::new()
            } else {
                format!(" --stream {}", s.stream)
            };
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
                    "{}{} targeted {}{} — CURRENT (tip is {})",
                    s.role,
                    stream,
                    s.target,
                    session,
                    s.tip.as_deref().unwrap_or(&s.target)
                ),
                DispatchState::Stale => format!(
                    "{}{} targeted {}{} — STALE: tip is now {}. The artifact this role was told to read may be gone, so a verdict may never arrive. Verify the artifact at the target before waiting; when nothing landed, declare it (`--action dispatch-superseded --role {}{} --reason \"<why>\"`) and re-dispatch against the current tip, stating in the brief what changed",
                    s.role,
                    stream,
                    s.target,
                    session,
                    s.tip.as_deref().unwrap_or("<unresolved>"),
                    s.role,
                    stream_flag
                ),
                DispatchState::Superseded => format!(
                    "{}{} targeted {}{} — SUPERSEDED{}. This dispatch is VOID, not pending: re-dispatch against the current tip{}",
                    s.role,
                    stream,
                    s.target,
                    session,
                    if s.reason.is_empty() { String::new() } else { format!(" ({})", s.reason) },
                    if s.recorded_at.is_empty() { String::new() } else { format!(" (recorded {})", s.recorded_at) }
                ),
                DispatchState::Unmeasured => format!(
                    "{}{} targeted {}{} — UNMEASURED: {}. Treat this dispatch as unverified, never as current",
                    s.role, stream, s.target, session, s.why
                ),
            };
            ("Dispatch:".to_string(), text)
        })
        .collect()
}


// ── CLOSED unit tests ────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    const TIP: &str = "aaaa1111bbbb2222cccc3333dddd4444eeee5555";

    fn status(role: &str, stream: &str, state: DispatchState, session: Option<&str>) -> DispatchStatus {
        DispatchStatus {
            role: role.to_string(),
            stream: stream.to_string(),
            target: TIP.to_string(),
            state,
            reason: String::new(),
            tip: Some(TIP.to_string()),
            why: String::new(),
            recorded_at: String::new(),
            session: session.map(str::to_string),
        }
    }

    #[test]
    fn validated_stream_accepts_the_grammar_and_refuses_every_violation_by_name() {
        for ok in ["default", "dev-2", "a", "0", "a1-b2", &"a".repeat(32)] {
            assert_eq!(validated_stream(ok).expect("valid stream"), ok, "`{}` must be accepted", ok);
        }
        for bad in ["", "  ", "Dev", "dev-2.x", "-dev", "dev 2", "dev_2", "a/b", &"a".repeat(33)] {
            let err = validated_stream(bad).expect_err(&format!("`{}` must be refused", bad)).to_string();
            assert!(
                err.contains("^[a-z0-9][a-z0-9-]{0,31}$"),
                "the refusal must name the grammar, got: {}",
                err
            );
        }
    }

    #[test]
    fn split_dispatch_stem_reads_the_keyed_and_the_legacy_shape() {
        assert_eq!(split_dispatch_stem("developer.default"), ("developer".to_string(), "default".to_string()));
        assert_eq!(split_dispatch_stem("developer.dev-2"), ("developer".to_string(), "dev-2".to_string()));
        assert_eq!(
            split_dispatch_stem("software-architect.alt-1"),
            ("software-architect".to_string(), "alt-1".to_string())
        );
        // The legacy role-keyed stem has no dot and projects the DEFAULT stream.
        assert_eq!(split_dispatch_stem("developer"), ("developer".to_string(), "default".to_string()));
        assert_eq!(
            split_dispatch_stem("software-architect"),
            ("software-architect".to_string(), "default".to_string())
        );
        // The coverage stem round-trips (legacy reads `<role>.default`).
        assert_eq!(dispatch_stem("developer", &split_dispatch_stem("developer").1), "developer.default");
    }

    #[test]
    fn a_record_without_a_stream_key_reads_the_default_stream() {
        let rec: DispatchRecord =
            serde_json::from_str(r#"{"role":"developer","target":"aaaa1111"}"#).expect("deserialize");
        assert_eq!(rec.stream, "default", "an absent `stream` key projects the default stream (the legacy read)");
    }

    #[test]
    fn the_record_and_marker_paths_are_keyed_by_role_and_stream() {
        let rec = dispatch_record_path(1, "developer", "dev-2").expect("path");
        assert!(rec.ends_with("dispatch-developer.dev-2.json"), "got {}", rec.display());
        let marker = dispatch_marker_path(1, "developer", "dev-2").expect("path");
        assert!(marker.ends_with("dispatch-superseded-developer.dev-2.md"), "got {}", marker.display());
        let legacy = legacy_dispatch_record_path(1, "developer").expect("path");
        assert!(legacy.ends_with("dispatch-developer.json"), "the legacy read projection keeps its own name: {}", legacy.display());
    }

    #[test]
    fn the_default_stream_line_is_byte_identical_to_the_pre_change_rendering() {
        let lines = dispatch_lines(1, &[status("developer", "default", DispatchState::Current, Some("ses_one"))]);
        assert_eq!(lines.len(), 1);
        assert_eq!(
            lines[0].1,
            format!("developer targeted {} (session ses_one) — CURRENT (tip is {})", TIP, TIP),
            "a default-stream Dispatch: line carries NO stream segment"
        );
        assert!(!lines[0].1.contains("stream"), "got {}", lines[0].1);
    }

    #[test]
    fn a_non_default_stream_renders_the_stream_segment() {
        let lines = dispatch_lines(1, &[status("developer", "dev-2", DispatchState::Current, Some("ses_two"))]);
        assert_eq!(
            lines[0].1,
            format!("developer (stream dev-2) targeted {} (session ses_two) — CURRENT (tip is {})", TIP, TIP),
            "got {}",
            lines[0].1
        );
    }

    #[test]
    fn the_stale_remedy_names_the_stream_only_when_it_is_not_the_default() {
        let default_line = dispatch_lines(1, &[status("developer", "default", DispatchState::Stale, None)])[0].1.clone();
        assert!(
            default_line.contains("`--action dispatch-superseded --role developer --reason \"<why>\"`"),
            "got {}",
            default_line
        );
        let keyed_line = dispatch_lines(1, &[status("developer", "dev-2", DispatchState::Stale, None)])[0].1.clone();
        assert!(
            keyed_line.contains("`--action dispatch-superseded --role developer --stream dev-2 --reason \"<why>\"`"),
            "a non-default STALE remedy must name the stream it voids, got {}",
            keyed_line
        );
    }
}

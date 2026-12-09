//! Verdict parsing — `## Tests Runs` / `## Audit Verdict` content gates and the
//! verification-status reading a phase transition decides on.

use crate::prelude::*;


/// Does a comment body carry a `Verdict:` line? Bold- and blockquote-tolerant
/// (mirrors the policy-line parser below): `**Verdict: PASS**` and
/// `> Verdict: **PASS**` both count.
pub(crate) fn has_verdict_line(body: &str) -> bool {
    body.lines().any(line_has_verdict)
}


/// Single-line check: does this line start with a (bold/blockquote/BOM-tolerant)
/// `Verdict:` marker? (BOM: a UTF-8 BOM (U+FEFF) written at the start of a
/// comment body or draft would otherwise hide the verdict line and fail-closed
/// with a confusing "no `Verdict: PASS` line" — observed on #2700.)
pub(crate) fn line_has_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:")
}


/// Whether a line carries an audit-verdict marker — `Verdict: ...` (the
/// `## Audit Verdict` template's first content line) or the legacy
/// `Audit verdict: ...` phrasing. Case-insensitive; tolerant of a leading
/// BOM/blockquote/bold. Used by the audit/cleanup exit guards and by the
/// `audit-record` injection (so a draft written in either phrasing is read).
pub(crate) fn line_has_audit_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:") || t.starts_with("audit verdict:")
}


/// Whether a posted `## Audit Verdict` comment records a SUCCESS verdict (the
/// template's first content line `Verdict: **SUCCESS**`, or the machine's
/// synthesized default). Used by the cleanup exit guard. Tolerant of bolding —
/// the verdict word is matched case-insensitively, and a `restart` line is never
/// read as a success even if its prose mentions the word.
pub(crate) fn audit_verdict_is_success(body: &str) -> bool {
    body.lines().any(|l| {
        if !line_has_audit_verdict(l) {
            return false;
        }
        let t = l.to_lowercase();
        t.contains("success") && !t.contains("restart")
    })
}


/// The content gate for a `## Tests Runs` verdict body — SHARED by the timeline
/// draft flush and the `reconcile-verdict` action, so the supersede path can never
/// become a bypass of the verdict-line (G-013) or evidence-renderability (G-104)
/// gates. Returns `(guardId, guardKey, failureClass, eventMessage)` on refusal.
pub(crate) fn tests_runs_content_refusal(body: &str) -> Option<(&'static str, &'static str, &'static str, &'static str)> {
    // PO feedback (#2688): a `## Tests Runs` body MUST carry a literal `Verdict:`
    // line (template format). A malformed header like `## Tests Runs -- PASS 7/7`
    // is REFUSED so the timeline never receives an unparseable verdict comment.
    if !body.lines().any(|l| l.trim_start().to_lowercase().starts_with("verdict:")) {
        return Some(("G-013", "tests_runs_verdict_line", "unparseable_verdict_comment",
            "tests-runs draft refused: no literal Verdict: line"));
    }
    // Evidence-renderability guard (#2756): a screenshot referenced by bare
    // filename or local scratch path can never render or even open as a link on
    // GitHub. Every image reference in a verdict MUST be an `https://` URL.
    let has_dead_image_ref = body.lines().any(|l| {
        let t = l.to_lowercase();
        (t.contains(".jpeg") || t.contains(".jpg") || t.contains(".png") || t.contains(".webp") || t.contains(".gif"))
            && !t.contains("https://")
    });
    if has_dead_image_ref {
        return Some(("G-104", "tests_runs_evidence_renderability", "unviewable_evidence",
            "tests-runs draft refused: image reference without https:// (unviewable evidence)"));
    }
    // C2: a consumed draft is not durable evidence. A verdict citing a
    // `.opencode/tmp/<issue>/<draft>.md` path points at a file the transition
    // consumes, so the record would describe something that no longer exists
    // (G-415). Refuse it — cite the telemetry/webview receipt instead.
    const DRAFT_NAMES: [&str; 5] = ["triage-plan.md", "tests-runs.md", "fix-plan.md", "dev-summary.md", "dev-verify-"];
    let has_draft_ref = body.lines().any(|l| {
        let t = l.to_lowercase();
        t.contains(".opencode/tmp/") && DRAFT_NAMES.iter().any(|n| t.contains(n))
    });
    if has_draft_ref {
        return Some(("G-415", "tests_runs_consumed_draft_evidence", "consumed_draft_as_evidence",
            "tests-runs draft refused: a `.opencode/tmp/` draft is not durable evidence — cite the telemetry/webview receipt (the draft is consumed at post)"));
    }
    None
}


/// A PENDING `tests-runs.md` draft that the verdict content gate would REFUSE.
/// Returns `(guardId, message)` when such a draft exists. Used by the `transition`
/// arm to FAIL CLOSED on a leg that leaves `testing`: a refused verdict draft means
/// the round's verdict stays unposted, and completing the transition would advance
/// the round stamp (a rework re-entry counts) while the guard sees no fresh verdict
/// — the #3152 deadlock, where the corrected verdict then posted under the ADVANCED
/// round and collided with the next round's legitimate verdict under G-020.
pub(crate) fn pending_tests_runs_content_refusal(issue: u32) -> Option<(String, String)> {
    let p = project_root().ok()?
        .join(".opencode").join("tmp").join(issue.to_string()).join("tests-runs.md");
    if !p.exists() { return None; }
    let body = std::fs::read_to_string(&p).ok()?;
    // Unattributed drafts are a different (already-fail-closed) gate — the flush keeps
    // them and nothing posts, but the round's verdict state is unaffected by them.
    if !body.to_lowercase().contains("*authored by") { return None; }
    tests_runs_content_refusal(&body).map(|(gid, _, _, msg)| (gid.to_string(), msg.to_string()))
}


// ── Audit completeness (Spec #3352) ──────────────────────────────────────────
//
// A `## Audit Verdict` that omits a declared acceptance criterion used to post
// exactly like a complete one: the machine read only the verdict LINE
// (`has_verdict_line` / `audit_verdict_is_success`, above), so a verdict covering
// 6 of 11 declared criteria was indistinguishable from one covering 11 and the
// failure was silent and unfalsifiable in the record. The declared set lives in
// the issue BODY's `## Acceptance criteria` section — the only machine-readable
// declaration the pipeline holds (`INTAKE_SECTIONS`, domain/doc.rs) — and the
// verdict's per-AC table is judged against it here.

/// The declared acceptance-criteria set a spec carries.
pub(crate) enum AcDeclaration {
    /// No `## Acceptance criteria` heading: legacy and harness-fixture issues
    /// must stay postable, so this is a printed `NOTE` + allow, never a refusal.
    Absent,
    /// The heading is present but declares no id — an empty/unnumbered
    /// declaration is a defect in the spec, not a licence to post.
    Malformed(String),
    /// The declared ids (`AC<n>`) derived from the bullets' NUMBERS.
    Declared(Vec<String>),
}


/// The normalised `## Acceptance criteria` heading key. Mirrors
/// `normalize_section_key` / `has_section` (domain/doc.rs) so the parser and the
/// PO intake gate agree on the spelling — `## acceptance criteria [REQUIRED]`
/// counts, and the match is case-insensitive and suffix-tolerant.
const AC_SECTION_KEY: &str = "acceptancecriteria";


fn ac_heading_matches(line: &str) -> bool {
    let t = line.trim().trim_start_matches('\u{feff}').trim();
    if !t.starts_with('#') { return false; }
    let name = t.trim_start_matches('#').trim();
    !name.is_empty() && normalize_section_key(name).starts_with(AC_SECTION_KEY)
}


/// A bullet in the acceptance-criteria section: `Some(Some(n))` for a NUMBERED
/// bullet (`- [ ] <n>.` / `- [x] <n>.` / `- <n>.`), `Some(None)` for a bullet
/// that declares no id, `None` for a line that is not a bullet at all.
///
/// The id is the bullet's NUMBER, never its sequence index: an unnumbered `- ...`
/// bullet declares nothing, so a list of unnumbered bullets is `Malformed` rather
/// than silently re-indexed (AC3).
fn ac_bullet_id(line: &str) -> Option<Option<u32>> {
    let t = line.trim_start();
    let rest = if let Some(r) = t.strip_prefix('-') {
        r
    } else if let Some(r) = t.strip_prefix('*') {
        r
    } else {
        return None;
    };
    // A bullet marker is `-`/`*` followed by whitespace — `---` is a rule, not a bullet.
    if !rest.chars().next().map(|c| c.is_whitespace()).unwrap_or(false) {
        return None;
    }
    let mut s = rest.trim_start();
    // Optional task-list checkbox `[ ]` / `[x]` / `[X]` (a checked bullet is still
    // a numbered bullet).
    if s.starts_with('[') {
        let mut it = s.chars();
        it.next(); // '['
        let mark = it.next();
        let close = it.next();
        if close == Some(']') && matches!(mark, Some(' ') | Some('x') | Some('X')) {
            s = s[3..].trim_start();
        }
    }
    let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        return Some(None);
    }
    let n = match digits.parse::<u32>() {
        Ok(n) => n,
        Err(_) => return Some(None),
    };
    // The number must be an ordinal marker (`1.`, `1)`, `1:` or `1 <text>`) — not
    // the leading digits of a word such as `1st`.
    let after = &s[digits.len()..];
    match after.chars().next() {
        None => Some(Some(n)),
        Some(c) if c == '.' || c == ')' || c == ':' || c.is_whitespace() => Some(Some(n)),
        _ => Some(None),
    }
}


/// The ids the issue body declares under `## Acceptance criteria` — its numbered
/// checkbox bullets, until the next `## ` (or `# `) heading. Ids are `AC<n>`,
/// derived from the bullet NUMBERS. No marker is added to any other artifact:
/// a second declaration surface would be a second source of truth.
pub(crate) fn declared_ac_ids(issue_body: &str) -> AcDeclaration {
    let body = issue_body.strip_prefix('\u{feff}').unwrap_or(issue_body);
    let mut saw_heading = false;
    let mut in_section = false;
    let mut bullets = 0usize;
    let mut ids: Vec<u32> = Vec::new();
    for line in body.lines() {
        if !in_section {
            if ac_heading_matches(line) {
                in_section = true;
                saw_heading = true;
            }
            continue;
        }
        // The section ends at the next level-1/level-2 heading (`###` stays inside).
        let level = heading_level(line);
        if (1..=2).contains(&level) {
            break;
        }
        match ac_bullet_id(line) {
            Some(Some(n)) => {
                bullets += 1;
                if !ids.contains(&n) {
                    ids.push(n);
                }
            }
            Some(None) => bullets += 1,
            None => {}
        }
    }
    if !saw_heading {
        return AcDeclaration::Absent;
    }
    if ids.is_empty() {
        let why = if bullets == 0 {
            "the `## Acceptance criteria` heading carries no bullets".to_string()
        } else {
            format!(
                "the `## Acceptance criteria` heading carries {} bullet(s) but none is a NUMBERED bullet (`- [ ] <n>. <observable>`)",
                bullets
            )
        };
        return AcDeclaration::Malformed(why);
    }
    ids.sort_unstable();
    AcDeclaration::Declared(ids.iter().map(|n| format!("AC{}", n)).collect())
}


/// Normalise a markdown table cell for comparison: keep alphanumerics, `-` and
/// space (so `**AC**`, `` `AC1` `` and `AC-1` all survive as tokens), drop the rest.
fn normalize_table_cell(cell: &str) -> String {
    cell.chars()
        .filter(|c| c.is_alphanumeric() || *c == '-' || *c == ' ')
        .collect::<String>()
        .trim()
        .to_lowercase()
}


/// A row-key cell as its declared id: `AC<n>` | `AC-<n>` | `AC <n>` | `<n>`,
/// case-insensitive, backtick/bold stripped. `None` when the cell is not an id
/// (notably `GA-1`, the retired vocabulary, matches no declared id).
fn row_key_to_ac_id(cell: &str) -> Option<String> {
    let norm = normalize_table_cell(cell);
    let rest = norm.strip_prefix("ac").unwrap_or(&norm);
    let rest = rest.trim().trim_start_matches('-').trim();
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    // The WHOLE cell must be the id — trailing prose is not a row key.
    if digits.is_empty() || rest.len() != digits.len() {
        return None;
    }
    let n = digits.parse::<u32>().ok()?;
    Some(format!("AC{}", n))
}


/// The judged cell (cell 2) carries a verdict word: `PASS`, `FAIL` or
/// `UNVERIFIED` (an `UNVERIFIED` row naming its blocker is a verdict, not an
/// omission).
fn cell_is_judged(cell: &str) -> bool {
    let t = cell.to_lowercase();
    t.contains("pass") || t.contains("fail") || t.contains("unverified")
}


fn ac_id_number(id: &str) -> u32 {
    id.chars()
        .filter(|c| c.is_ascii_digit())
        .collect::<String>()
        .parse::<u32>()
        .unwrap_or(u32::MAX)
}


/// The audit completeness refusal: does the verdict's per-AC table judge every
/// id the spec declares? Reads the FIRST markdown table whose header cell 1
/// normalises to `ac`; a row is JUDGED when its cell 1 is a declared id AND its
/// cell 2 carries `PASS` | `FAIL` | `UNVERIFIED`. Returns
/// `(guardId, guardKey, failureClass, message)` naming EVERY missing id, sorted,
/// else `None`.
pub(crate) fn audit_verdict_ac_refusal(
    verdict_body: &str,
    declared: &[String],
) -> Option<(&'static str, &'static str, &'static str, String)> {
    // `Declared([])` cannot occur (it is `Malformed`), but a caller passing an
    // empty slice must not produce a "0 of 0" refusal naming no id.
    if declared.is_empty() {
        return None;
    }
    let mut judged: Vec<String> = Vec::new();
    let mut in_table = false;
    for line in verdict_body.lines() {
        let t = line.trim();
        if !t.starts_with('|') {
            // A table ends at the first non-table line; once the AC table has
            // started, a later table must not be read as its continuation.
            if in_table {
                break;
            }
            continue;
        }
        let cells: Vec<&str> = t.trim_matches('|').split('|').collect();
        let c0 = cells.first().copied().unwrap_or("");
        if !in_table {
            if normalize_table_cell(c0) == "ac" {
                in_table = true;
            }
            continue;
        }
        // The `| --- | --- |` separator row is not a data row.
        if c0.chars().all(|c| c == '-' || c == ':' || c == ' ') {
            continue;
        }
        let id = match row_key_to_ac_id(c0) {
            Some(id) => id,
            None => continue,
        };
        if !cell_is_judged(cells.get(1).copied().unwrap_or("")) {
            continue;
        }
        if declared.iter().any(|d| d.eq_ignore_ascii_case(&id))
            && !judged.iter().any(|j| j.eq_ignore_ascii_case(&id))
        {
            judged.push(id);
        }
    }
    let mut missing: Vec<String> = declared
        .iter()
        .filter(|d| !judged.iter().any(|j| j.eq_ignore_ascii_case(d)))
        .cloned()
        .collect();
    if missing.is_empty() {
        return None;
    }
    missing.sort_by_key(|id| ac_id_number(id));
    let total = declared.len();
    let covered = total - missing.len();
    let message = format!(
        "cannot record the audit verdict: it carries judged per-AC rows for {} of {} declared acceptance criteria (issue body ## Acceptance criteria) - missing: {}. Add one judged row per missing AC to the ## Per-AC re-derivation table (PASS, FAIL or UNVERIFIED with a named blocker), then re-run audit-record.",
        covered,
        total,
        missing.join(", ")
    );
    Some((
        "audit_ac_coverage",
        "audit_verdict_ac_coverage",
        "incomplete_audit_verdict",
        message,
    ))
}


/// A line that mentions `telemetry_spans` but in a NEGATING / explain-why-not
/// context is static-only evidence, not a live query result (G-099 #2798). The
/// canonical config-only justification is "No `telemetry_spans` surface exists" —
/// it must not count as live-telemetry evidence, which would let a static plan's
/// evidence be misread as live and defeat the fail-closed live policy.
pub(crate) fn line_is_telemetry_negation(line_lower: &str) -> bool {
    // A line that ALSO carries a positive live-query signal is NOT a static-only
    // sentence, even when it contains a disclosure such as "the feature emits no
    // `telemetry_spans` row". That disclosure is REQUIRED for a native-loop feature
    // whose telemetry surface differs from the derived-span pipeline, and combining
    // it with the genuine live count on one (markdown table) line must not be read
    // as static-only evidence (Spec #3026 hardening). The false positive blocked a
    // genuinely live verdict, and the timeline's per-round verdict dedup (G-020)
    // forbids a corrected re-post — so the guard MUST accept the combined line.
    // Only a negation line WITHOUT a positive signal counts as static-only.
    const POSITIVE_SIGNALS: [&str; 5] = [
        "spancount",
        "span_count",
        "ingested_at",
        "rows=",
        "rows =",
    ];
    if POSITIVE_SIGNALS.iter().any(|s| line_lower.contains(s)) {
        return false;
    }
    const NEGATION_MARKERS: [&str; 9] = [
        "no `telemetry_spans`",
        "no telemetry_spans",
        "not `telemetry_spans`",
        "not telemetry_spans",
        "without telemetry_spans",
        "no telemetry",
        "not telemetry",
        "no such telemetry",
        "telemetry_spans does not",
    ];
    NEGATION_MARKERS.iter().any(|m| line_lower.contains(m))
}


pub(crate) fn verification_status(issue: u32) -> (bool, bool, String, bool, bool, String) {
    let (evidence, verdict_pass, policy, live_evidence, ok, reason, _notes) = verification_status_with_notes(issue);
    (evidence, verdict_pass, policy, live_evidence, ok, reason)
}


/// The same verdict as `verification_status`, PLUS the acceptance notes a caller may
/// print. Split so the read-only consumers (`--action audit --json`, the exit-guard
/// probes) keep the six-tuple they already destructure, while a MUTATING caller
/// (`close-issue`, `audit-record`) can surface a tolerance it exercised — a
/// tolerance that passes silently is indistinguishable from a check that never ran
/// (#3243: the whole defect was a reader concluding the record was stale when the
/// product subtree was provably identical).
pub(crate) fn verification_status_with_notes(issue: u32) -> (bool, bool, String, bool, bool, String, Vec<String>) {
    let mut notes: Vec<String> = Vec::new();
    let plan = find_impl_plan(issue);
    // The LATEST evidence comment across the feature + plan issues (timestamped),
    // plus the round it carries (`## Tests Runs (round N)`; 1 when untagged).
    let (latest, evidence_round) = latest_evidence_comment(issue, plan).unwrap_or_default();
    let has_evidence = !latest.trim().is_empty();
    // Round-aware guard: a retry round is only satisfied by evidence carrying the
    // CURRENT round. A stale round-1 PASS can never clear a round-2 audit — the
    // tester must post fresh round-N evidence. Round 1 (first pass) accepts any
    // untagged or round-1 evidence.
    let (current_round, _) = retry_state(issue);
    let round_ok = current_round <= 1 || evidence_round == current_round;
    // Parse the explicit `Verdict:` line — a FAIL verdict that also contains the
    // substring "PASS" in its per-AC rows must NOT be read as PASS. Bold- and
    // blockquote-tolerant: `**Verdict: PASS**` / `> Verdict: **PASS**` count,
    // matching the policy-line tolerance below (Spec #2680). The DECLARED value
    // is the FIRST TOKEN after the colon — NOT a whole-line contains: a PASS
    // verdict whose parenthetical explains a prior round's FAIL (e.g. `Verdict:
    // PASS (6/6 ACs — the round-1 sole FAIL is cleared)`) must not be misread
    // as FAIL by a whole-line `!contains("fail")` (#2850 round 2 — the guard
    // misfired on exactly this pattern and blocked a genuine PASS).
    let verdict_pass = latest.lines()
        .find(|l| line_has_verdict(l))
        .map(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*')
                .trim().to_lowercase();
            match t.strip_prefix("verdict:") {
                Some(rest) => {
                    // The DECLARED value is the first token after the colon
                    // (mirrors the policy-line parser below): `Verdict: PASS (...)` →
                    // token "pass"; `Verdict: **FAIL** (...)` → token "fail".
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']')
                        .trim();
                    value.contains("pass") && !value.contains("fail")
                }
                None => false,
            }
        })
        .unwrap_or(false);
    // The verification policy comes from the plan. Single-issue model: the plan is
    // the feature issue's `## Triage Plan` comment (or the A2A file's QA section
    // pre-posting); the legacy plan-issue body remains a fallback for old specs.
    let mut plan_source = get_issue_comments(issue).into_iter().rev()
        .find(|b| b.trim_start().starts_with("## Triage Plan"))
        .unwrap_or_default();
    if plan_source.trim().is_empty() {
        if let Ok(p) = triage_a2a_path(issue) {
            plan_source = std::fs::read_to_string(p).unwrap_or_default();
        }
    }
    if plan_source.trim().is_empty() {
        plan_source = plan
            .map(|p| get_issue(p).ok().flatten().map(|i| i.body).unwrap_or_default())
            .unwrap_or_default();
    }
    let policy_static = plan_source
        // Line-anchored + bold-tolerant: an actual `> **Verification policy: static**`
        // blockquote line (the template convention) counts — prose that merely
        // MENTIONS the policy in a sentence must not drop the live-evidence rule.
        // The DECLARED value is the first token after the colon: the template's own
        // explanatory sentence ("replace `live` with `static` ONLY if every AC...")
        // contains the word `static`, so a whole-line `contains` would misclassify a
        // live plan as static (Spec #2680) and weaken the fail-closed guard.
        .lines()
        .any(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
            match t.strip_prefix("verification policy:") {
                Some(rest) => {
                    // Backtick-tolerant (Spec #3200 round 3): `static` is a code-ish
                    // token, so a markdown-inclined author writes it in backticks —
                    // `> **Verification policy: `static`**` — and the trim set
                    // (`* . ) ]`) silently MISSED it, classifying a correct static
                    // declaration as `live` and demanding a telemetry receipt the spec
                    // cannot honestly produce. A parser that accepts one spelling of a
                    // declared value and rejects a semantically identical one is
                    // measuring punctuation, not policy. Backticks are added to the ONE
                    // trim set below — nothing else about the parse is relaxed:
                    // `parse_root_cause_class` already carries the same tolerance for
                    // `Root cause class:` (#2768). The value is STILL the first token
                    // after the colon and the line is STILL anchored on the declaration,
                    // so the template's explanatory sentence ("replace `live` with
                    // `static` …") keeps a `live` plan `live` (#2680).
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']' || c == '`')
                        .trim();
                    value == "static"
                }
                None => false,
            }
        });
    let policy = if policy_static { "static".to_string() } else { "live".to_string() };
    // Genuine live-telemetry evidence: a `telemetry_spans` reference that is a real
    // observable query/result, NOT an explain-why-not mention (e.g. "No `<telemetry_spans>`
    // surface exists" — a config-only plan's QA justification, G-099 #2798). A
    // negating line (no/not/without/absent ... telemetry_spans) is a static-only
    // evidence sentence, not a live query result. Line-scoped so a negative mention
    // on one line does not suppress a genuine query on another.
    let live_evidence = latest.lines().any(|l| {
        let t = l.to_lowercase();
        if t.contains("telemetry_spans") {
            return !line_is_telemetry_negation(&t);
        }
        // G-108 (#2824): a pure-rendering feature (no telemetry/emission surface)
        // produces live evidence as a rendered-webview receipt, not a
        // `telemetry_spans` query. The documented policy (tester playbook +
        // qa-expert playbook) accepts "telemetry_spans OR DOM/screenshot receipts"
        // for a live-verified UI feature. Recognize ONLY a receipt that a tester who
        // actually drove the running webview can produce: a `user-attachments` URL
        // (the `upload-evidence` output, plus legacy `.opencode/evidence/` raw URLs),
        // a live `tauri_webview_*` tool receipt (DOM snapshot / screenshot), or a live
        // rendered-geometry measurement (`getBoundingClientRect`). Never a bare
        // screenshot filename or a local scratch path — those are unviewable dead
        // strings (refused earlier by the upload-evidence guard) and do NOT count.
        t.contains("user-attachments")
            || t.contains(".opencode/evidence/")
            || t.contains("tauri_webview_")
            || t.contains("getboundingclientrect")
    });
    // B5: a verdict may stamp the commit it tested (`Tested commit: <sha>`). The
    // commit is the LEADING whitespace-delimited token (backticks trimmed): verdicts
    // routinely append context on the same line — `Tested commit: 34567eb5 (spec/3198
    // tip; served tree …; env …)` — and comparing that WHOLE tail against a sha
    // produced a nonsense refusal. Only a bare 7–40 hex sha is accepted; a malformed
    // leading token is a hard refusal that names what it recognised and tells the
    // tester to put the context on the next line.
    let tested_line = latest.lines().find_map(|l| {
        let t = l.trim().trim_start_matches('\u{feff}').trim_start_matches('>').trim()
            .trim_start_matches('*').trim().to_lowercase();
        t.strip_prefix("tested commit:").map(|r| r.trim().trim_matches('*').trim().to_string())
    });
    let (tested_commit, tested_parse_error) = match tested_line {
        None => (None, None),
        Some(rest) => {
            let token = rest.split_whitespace().next().unwrap_or("").trim_matches('`').trim().to_string();
            if is_hex_sha(&token) {
                (Some(token.to_ascii_lowercase()), None)
            } else {
                let shown = if token.is_empty() { "(empty)".to_string() } else { token };
                (None, Some(shown))
            }
        }
    };
    let intended_commit = intended_served_commit(issue);
    // #3197: the intended commit is re-resolved from the LOCAL `spec/<N>` ref, and
    // `prune` legitimately deletes that ref once the squash merge removed its remote
    // counterpart. Comparing against the resulting EMPTY string made a merged spec
    // unclosable (`… is not the intended served commit ()`), so when the ref is gone
    // fall back to the MERGED spec PR's head oid — gh's durable record of the last
    // published tip. A stale-head verdict still fails (the oids differ); a tip with
    // NO record at all refuses with a distinguishable "cannot resolve" error.
    let tested_present = tested_commit.is_some() || tested_parse_error.is_some();
    let merged_head = if intended_commit.is_empty() && tested_present {
        merged_spec_pr_head(issue)
    } else {
        None
    };
    let sha_matches = |anchor: &str| -> bool {
        let anchor = anchor.trim();
        let sha = tested_commit.as_deref().unwrap_or("").trim();
        !anchor.is_empty()
            && (anchor.eq_ignore_ascii_case(sha) || anchor.starts_with(sha) || sha.starts_with(anchor))
    };
    // THE STAMP ANCHOR: the tip the verdict is judged against — the live
    // `spec/<N>` tip when it resolves, else the MERGED spec PR's recorded head.
    // `anchor_is_merged` only selects the refusal wording.
    let anchor: Option<&str> = if !intended_commit.is_empty() {
        Some(intended_commit.as_str())
    } else {
        merged_head.as_deref()
    };
    let anchor_is_merged = intended_commit.is_empty();
    // C2 — THE SAME PREDICATE AS C1 (#3243). A verdict stamps the commit that was
    // TESTED; a later docs/pipeline-only commit does not invalidate product
    // evidence, so an oid difference alone is not a reason to refuse. C1's
    // env-evidence check already tolerates exactly this via
    // `product_subtree_unchanged`; before this fix the close guard tested oid
    // equality ONLY, so a completed spec whose product subtree was byte-identical
    // could not close and the named remedy ("re-test at the current head") would
    // have produced a PROVABLY IDENTICAL result. That is the tell: when a refusal's
    // remedy cannot change the outcome, the refusal is measuring the wrong thing.
    //
    // Both consumers now call the ONE function — its pathspec, its generated-
    // artefact exemption and its `0=UNCHANGED / 1=CHANGED / else=unknown` mapping
    // are defined and documented there once, so the two cannot drift apart.
    //
    // TRI-STATE (G-523): an oid mismatch with an UNREADABLE subtree is not
    // "changed" and not "unchanged" — it refuses, and the refusal NAMES the failed
    // measurement instead of prescribing a re-test whose result cannot differ.
    //
    // PRESERVED (G-522): the genuinely-superseded case still fails with the same
    // wording it always used (the product really did change between the tested and
    // the intended commit, so the evidence genuinely does not cover the shipped
    // tree), and the unresolvable case still refuses distinguishably.
    let (sha_ok, sha_refusal): (bool, Option<String>) = if tested_parse_error.is_some() {
        // The parse-error reason is built by the ladder below, unchanged.
        (false, None)
    } else {
        match tested_commit.as_deref() {
            None | Some("") => (true, None),
            Some(t) => match anchor {
                // No record of the tip at all — the ladder's pre-existing
                // "cannot resolve the intended served commit" refusal.
                None => (false, None),
                Some(a) if sha_matches(a) => (true, None),
                Some(a) => match product_subtree_unchanged(t, a) {
                    // Same product bytes: the delta is docs/pipeline-only, which
                    // cannot alter what the tester exercised. Say so — a tolerance
                    // that passes SILENTLY is indistinguishable from a check that
                    // never ran, and the whole defect was a reader concluding the
                    // record was stale when the product was provably identical. The
                    // note is RETURNED, never printed here: this function feeds
                    // `--action audit --json`, and a stray stdout line would corrupt
                    // a payload the harness parses.
                    Measured::Known(true) => {
                        notes.push(format!(
                            "PRODUCT SUBTREE UNCHANGED between the verdict's `Tested commit:` ({}) and {} ({}) — the evidence stands; a docs/pipeline-only delta cannot alter what the tester exercised",
                            short_sha(t),
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a)
                        ));
                        (true, None)
                    }
                    Measured::Known(false) => {
                        let changed = render_path_list(&changed_product_paths(t, a));
                        let msg = if anchor_is_merged {
                            format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — the product subtree CHANGED between them{}, so a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        } else {
                            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — the product subtree CHANGED between them{}; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        };
                        (false, Some(msg))
                    }
                    Measured::Unknown(why) => {
                        let msg = format!(
                            "cannot close as done: the product subtree between the verdict's `Tested commit:` ({}) and {} ({}) could NOT be measured ({}) — this is a MEASUREMENT failure, not evidence of a product change, so a re-test cannot be shown to change the outcome. Restore the git read (the tested commit must still exist in the tree) and retry; do NOT re-dispatch the tester on this alone",
                            t,
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a),
                            why
                        );
                        (false, Some(msg))
                    }
                },
            },
        }
    };
    let ok = has_evidence && round_ok && sha_ok && verdict_pass && (policy_static || live_evidence);
    let reason = if let Some(recognised) = tested_parse_error.as_deref() {
        format!(
            "the verdict's `Tested commit:` leading token `{}` is not a commit sha (expected 7–40 hex characters) — put the context on the next line, e.g. `Tested commit: <sha>` then `Tested on: <context>`",
            recognised
        )
    } else if !has_evidence {
        "no tester Evidence / Tests Runs comment found on the feature issue".to_string()
    } else if !round_ok {
        format!("evidence is from round {} but the issue is on round {} — the tester must post fresh `## Tests Runs (round {})` evidence for the current round", evidence_round, current_round, current_round)
    } else if !sha_ok {
        let tested = tested_commit.as_deref().unwrap_or("");
        // The subtree-aware refusals (product CHANGED / could-not-measure) are built
        // with their own anchors above; fall back to the pre-existing wording for the
        // unresolvable-tip case, which has no subtree to compare.
        if let Some(msg) = sha_refusal.clone() {
            msg
        } else if !intended_commit.is_empty() {
            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — re-test at the current head and stamp the verdict", tested, short_sha(&intended_commit))
        } else {
            match merged_head.as_deref() {
                Some(h) => format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", tested, short_sha(h)),
                None => format!("cannot resolve the intended served commit for #{issue}: no serving checkout, no `spec/{issue}` ref (local or origin) and no MERGED spec PR records its tip — the verdict's `Tested commit:` ({}) cannot be verified; re-serve the spec head (dev-env.ps1 -Action Up -Spec {issue}) and re-stamp the verdict", tested),
            }
        }
    } else if !verdict_pass {
        "tester verdict is not PASS (no `Verdict: PASS` line) — a failing feature must route back to implementation, not audit".to_string()
    } else if !policy_static && !live_evidence {
        "Evidence is static-only for a live-policy plan — include a telemetry-query result (a `telemetry_spans` reference) for emission ACs, or the plan must declare `> Verification policy: static`".to_string()
    } else {
        String::new()
    };
    (has_evidence, verdict_pass, policy, live_evidence, ok, reason, notes)
}


/// Per-round root-cause class, parsed from the Architect-authored fix plan's
/// required declaration line: `Root cause class: defect|technique|environment|scope`
/// (case-insensitive). An optional markdown heading prefix (`##`) is accepted —
/// authors naturally write the declaration as a heading (observed #2768 round 1,
/// where a `## Root cause class: defect` line was rejected and needed a manual
/// rewrite). None = missing/invalid.
pub(crate) fn parse_root_cause_class(body: &str) -> Option<&'static str> {
    const CLASSES: [&str; 4] = ["defect", "technique", "environment", "scope"];
    for line in body.lines() {
        let t = line.trim().trim_start_matches('#').trim().to_lowercase();
        if let Some(rest) = t.strip_prefix("root cause class:") {
            let v = rest.trim().trim_matches('*').trim().trim_matches('`').trim();
            // Tolerate trailing prose after the class token (observed #2773 round 2:
            // an author appended a rationale on the same line, which broke the strict
            // full-value match and refused the plan). Compare the FIRST
            // whitespace-delimited token so `Root cause class: defect — <reason>` and
            // the bare `Root cause class: defect` both classify, while non-class
            // tokens are still refused.
            let token = v
                .split_whitespace()
                .next()
                .unwrap_or("")
                .trim_matches('*')
                .trim_matches('`')
                .trim();
            return CLASSES.iter().find(|c| **c == token).copied();
        }
    }
    None
}


#[cfg(test)]
mod ac_completeness_tests {
    //! Executed coverage for the declaration parser and the completeness refusal,
    //! over the SAME fixture shapes the harness pins build (Spec #3352, ST-7).
    //! The harness itself is the plan's instrument; these run wherever the crate is
    //! test-compiled, so a parser regression reddens without a PowerShell host.
    use super::*;

    /// The harness pin's fixture body: a lower-case heading carrying a suffix, a
    /// checked bullet, an UNNUMBERED bullet inside the section, and a numbered
    /// bullet under a later `## ` heading. The derived set must be {AC1, AC2, AC3}.
    const FIXTURE: &str = "# temp: audit AC coverage\n\n## acceptance criteria [REQUIRED]\n\n- [ ] 1. An incomplete verdict cannot post.\n- unnumbered bullet inside the section declares nothing.\n- [x] 2. A checked bullet is still a declared id.\n- [ ] 3. A malformed declaration is refused.\n\n## Out of scope\n\n- [ ] 4. This bullet sits under another heading and declares nothing.\n";

    fn declared(body: &str) -> Vec<String> {
        match declared_ac_ids(body) {
            AcDeclaration::Declared(ids) => ids,
            AcDeclaration::Absent => panic!("expected Declared, got Absent"),
            AcDeclaration::Malformed(why) => panic!("expected Declared, got Malformed: {}", why),
        }
    }

    fn is_malformed(body: &str) -> bool {
        matches!(declared_ac_ids(body), AcDeclaration::Malformed(_))
    }

    fn draft(judged: &[&str]) -> String {
        let rows: Vec<String> = judged
            .iter()
            .map(|id| format!("| {} | PASS | record row | re-derived |", id))
            .collect();
        format!(
            "## Audit Verdict\n\nVerdict: **RESTART -> implementation (round 1)**\n\n## Per-AC re-derivation\n\n| AC | Verdict | Evidence in the record | Basis |\n|----|---------|------------------------|-------|\n{}\n\n*Authored by Auditor*",
            rows.join("\n")
        )
    }

    #[test]
    fn fixture_declares_exactly_three_ids() {
        assert_eq!(declared(FIXTURE).join(","), "AC1,AC2,AC3");
    }

    #[test]
    fn heading_absent_is_absent() {
        assert!(matches!(
            declared_ac_ids("acceptance of this scratch fixture is prose only, with no declaration heading.\n"),
            AcDeclaration::Absent
        ));
    }

    #[test]
    fn heading_with_zero_bullets_is_malformed() {
        assert!(is_malformed("# t\n\n## Acceptance criteria\n\n## Out of scope\n\n- [ ] 1. declares nothing here.\n"));
    }

    #[test]
    fn heading_as_the_last_line_is_malformed() {
        assert!(is_malformed("# t\n\n## Acceptance criteria"));
    }

    #[test]
    fn unnumbered_bullets_are_malformed() {
        assert!(is_malformed("## Acceptance criteria\n\n- a bullet\n- another bullet\n"));
    }

    #[test]
    fn omitting_one_id_names_only_that_id() {
        let ids = declared(FIXTURE);
        let r = audit_verdict_ac_refusal(&draft(&["AC1", "AC2"]), &ids);
        let (gid, gkey, fclass, msg) = match r {
            Some(t) => t,
            None => panic!("an incomplete verdict must be refused"),
        };
        assert_eq!(gid, "audit_ac_coverage");
        assert_eq!(gkey, "audit_verdict_ac_coverage");
        assert_eq!(fclass, "incomplete_audit_verdict");
        assert!(msg.contains("missing: AC3."), "got: {}", msg);
        assert!(!msg.contains("AC1"), "got: {}", msg);
        assert!(msg.contains("2 of 3 declared acceptance criteria"), "got: {}", msg);
    }

    #[test]
    fn a_checked_bullet_is_still_declared() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["AC1", "AC3"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("AC2 is declared by a `- [x] 2.` bullet, so this verdict is incomplete"),
        };
        assert!(msg.contains("missing: AC2."), "got: {}", msg);
        assert!(!msg.contains("AC3"), "got: {}", msg);
    }

    #[test]
    fn every_missing_id_is_named_sorted() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["AC1"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("a verdict judging one of three ids must be refused"),
        };
        assert!(msg.contains("missing: AC2, AC3."), "got: {}", msg);
        assert!(msg.contains("1 of 3 declared acceptance criteria"), "got: {}", msg);
    }

    #[test]
    fn a_complete_verdict_is_accepted() {
        let ids = declared(FIXTURE);
        assert!(audit_verdict_ac_refusal(&draft(&["AC1", "AC2", "AC3"]), &ids).is_none());
    }

    #[test]
    fn an_unverified_row_counts_as_judged() {
        let ids = declared(FIXTURE);
        let body = "## Audit Verdict\n\n| AC | Verdict | Evidence | Basis |\n|----|----|----|----|\n| AC1 | PASS | x | y |\n| AC2 | UNVERIFIED | blocked on G-000 | y |\n| AC3 | FAIL | x | y |\n";
        assert!(audit_verdict_ac_refusal(body, &ids).is_none());
    }

    #[test]
    fn the_retired_ga_row_key_judges_nothing() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["GA-1", "GA-2", "GA-3"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("GA-n keys match no declared id, so nothing is judged"),
        };
        assert!(msg.contains("missing: AC1, AC2, AC3."), "got: {}", msg);
    }

    #[test]
    fn a_verdict_with_no_per_ac_table_names_every_id() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal("## Audit Verdict\n\nVerdict: **SUCCESS**\n", &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("zero judged rows must be refused when ids are declared"),
        };
        assert!(msg.contains("missing: AC1, AC2, AC3."), "got: {}", msg);
    }
}

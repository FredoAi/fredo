//! Document rules — section surgery, the PO-intake template, feature-test
//! declarations, effort parsing and the plan keys.

use crate::prelude::*;


/// The ONE shared fence state for every plan-document reader (ST-2, #3613).
/// `marker` is the opening fence character (`` ` `` or `~`); `len` is its run length.
#[derive(Clone, Copy)]
pub(crate) struct Fence {
    marker: char,
    len: usize,
}


/// ONE shared fence step: returns `true` iff the line is a fence delimiter OR the
/// reader is inside a fence after this line — so a line where `fence_step` is
/// `true` is NEVER a structural heading.
///
/// Grammar: an opener is a trimmed line starting with `>= 3` of `` ` `` or `~`
/// (run length `L`), an info string allowed; a closer is a trimmed line starting
/// with the SAME char run of length `>= L` with only whitespace after it; an
/// unclosed fence runs to EOF. Indented code blocks are NOT fences (declared
/// boundary, matching `check-plan-drivability.ps1:112-113`).
pub(crate) fn fence_step(line: &str, open: &mut Option<Fence>) -> bool {
    let t = line.trim_start();
    let Some(first) = t.chars().next() else {
        // A blank line has no delimiter shape; it is content while a fence is open.
        return open.is_some();
    };
    if first != '`' && first != '~' {
        return open.is_some();
    }
    let run_len = t.chars().take_while(|&c| c == first).count();
    if run_len < 3 {
        return open.is_some();
    }
    let rest = &t[run_len..];
    match *open {
        Some(f) => {
            if first == f.marker && run_len >= f.len && rest.trim().is_empty() {
                // A matching closer: a delimiter line; the fence is closed after it.
                *open = None;
                true
            } else {
                // Inside the fence: content, never a structural heading.
                true
            }
        }
        None => {
            *open = Some(Fence { marker: first, len: run_len });
            true
        }
    }
}


/// Extract the text under a `## Heading` in a markdown body (until the next heading).
/// Fence-aware (ST-2, #3613): a `## ` line inside an open fence is content, never
/// a section boundary; signature unchanged.
pub(crate) fn section(body: &str, heading: &str) -> String {
    let mut out = String::new();
    let mut capture = false;
    let mut fence: Option<Fence> = None;
    for line in body.lines() {
        if fence_step(line, &mut fence) {
            // A fence delimiter (or a line inside an open fence) is never a
            // structural heading. It is ordinary content while capturing.
            if capture {
                out.push_str(line);
                out.push('\n');
            }
            continue;
        }
        let t = line.trim_start();
        if t.starts_with("## ") {
            if t == heading {
                capture = true;
            } else if capture {
                break;
            }
        } else if capture {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}


/// The number of leading `#` on a markdown line (0 for non-heading lines).
pub(crate) fn heading_level(line: &str) -> usize {
    line.trim_start().chars().take_while(|&c| c == '#').count()
}


/// Normalize a section key / heading for case-insensitive matching: lowercase and
/// drop all non-alphanumerics, so `software-architect` matches `Software Architect`
/// and `ui-ux` matches `UI/UX Expert`.
pub(crate) fn normalize_section_key(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect()
}


/// Whether a heading (without the leading `#`) matches a normalized section key.
pub(crate) fn section_key_matches(heading: &str, key_norm: &str) -> bool {
    let h = normalize_section_key(heading);
    h == key_norm || h.starts_with(key_norm)
}


/// Replace the block under the first top-level `## <key>` heading (matched
/// case-insensitively) with `new_text`, keeping the heading line. The block runs
/// until the next same-or-higher-level heading (`# ` or `## `) — nested `###`
/// subsections are part of the block and are replaced too. Errors when no
/// matching heading exists. Idempotent: re-running replaces the same section.
pub(crate) fn replace_section(body: &str, key: &str, new_text: &str) -> anyhow::Result<String> {
    let key_norm = normalize_section_key(key);
    let mut out: Vec<String> = Vec::new();
    let mut found = false;
    let mut in_block = false;
    let mut fence: Option<Fence> = None;
    for line in body.lines() {
        if fence_step(line, &mut fence) {
            // Fence delimiter / fenced content: never a structural heading. While
            // the block is being replaced it is dropped; otherwise it is kept.
            if !in_block {
                out.push(line.to_string());
            }
            continue;
        }
        let level = heading_level(line);
        if in_block {
            // Skip everything until the next same-or-higher-level heading.
            if level >= 1 && level <= 2 {
                in_block = false;
                out.push(line.to_string());
            }
            continue;
        }
        if !found && level == 2 {
            let heading = line.trim_start().trim_start_matches('#').trim();
            if section_key_matches(heading, &key_norm) {
                found = true;
                in_block = true;
                out.push(line.to_string());
                out.push(String::new());
                out.extend(new_text.lines().map(|l| l.to_string()));
                continue;
            }
        }
        out.push(line.to_string());
    }
    if !found {
        anyhow::bail!("update-plan: no '## ' section matching '{}' in the issue body", key);
    }
    if body.ends_with('\n') {
        out.push(String::new());
    }
    Ok(out.join("\n"))
}


/// The heading-line marker the QA Expert uses in its A2A section to declare which
/// feature-domain test suites were seeded (`**Feature tests:** a, b`).
pub(crate) const FEATURE_TESTS_PREFIX: &str = "**Feature tests:**";


/// The raw tokens after the QA Expert's `**Feature tests:**` marker, wherever the
/// marker appears on a line (see `parse_feature_names` for the position rationale).
/// One token per comma-separated entry, backticks trimmed.
pub(crate) fn feature_test_marker_tokens(a2a: &str) -> Vec<String> {
    section(a2a, "## QA Expert")
        .lines()
        .map(|l| l.trim().trim_start_matches(|c: char| c == '>' || c == ' ').trim())
        .filter_map(|l| l.find(FEATURE_TESTS_PREFIX).map(|i| &l[i + FEATURE_TESTS_PREFIX.len()..]))
        .flat_map(|rest| rest.split(','))
        .map(|s| s.trim().trim_matches('`').trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}


/// True when the token is the sanctioned **"no suites, deliberately"** declaration:
/// the literal `none`, case-insensitive, optionally parenthesised (`(none)`), with
/// optional surrounding backticks and trailing punctuation. A docs-only spec seeds
/// no durable suite, and without this form QA wrote bare `none`, which the token
/// parser read as a suite NAME and the G-240 shape warning then fired on (#3196).
pub(crate) fn feature_tests_none_token(token: &str) -> bool {
    let t = token.trim().trim_matches(|c: char| matches!(c, '(' | ')' | '`' | '.' | ';'));
    t.eq_ignore_ascii_case("none")
}


/// True when the QA declaration says this spec deliberately seeds NO feature suite.
/// Only an all-`none` declaration counts: `none, foo` is a genuinely mixed/malformed
/// declaration and keeps warning (the G-240 shape check) rather than discarding `foo`.
pub(crate) fn feature_tests_declared_none(a2a: &str) -> bool {
    let tokens = feature_test_marker_tokens(a2a);
    !tokens.is_empty() && tokens.iter().all(|t| feature_tests_none_token(t))
}


/// Parse feature-domain names from the QA Expert's A2A section so the
/// `planning → implementation` transition can persist each suite automatically.
pub(crate) fn parse_feature_names(a2a: &str) -> Vec<String> {
    // Accept the declaration wherever it appears on a line — inside a
    // blockquote (`> **Feature tests:** …`) AND appended after other prose on
    // the same line. Requiring the marker to LEAD the line silently skipped
    // EVERY suite in the planning -> implementation transition when the QA
    // Expert appended the declaration to the end of a paragraph (observed
    // #2877 for the blockquote case and #2897 for the mid-line case).
    feature_test_marker_tokens(a2a)
        .into_iter()
        .filter(|s| !feature_tests_none_token(s))
        .filter(|s| s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_'))
        .collect()
}


/// The `## ` heading each plan section key maps to in the A2A file / template.
pub(crate) fn plan_heading(key: &str) -> &'static str {
    match key {
        "software-architect" => "## Software Architect",
        "ui-ux" => "## UI/UX Expert",
        "qa" => "## QA Expert",
        "summary" => "## Summary",
        "staffing" => "## Staffing Plan",
        "deployment" => "## Deployment Notes",
        "risks" => "## Risks & Mitigations",
        _ => unreachable!("unknown plan key"),
    }
}


/// Plan section keys, in display order, matching the triage-plan template.
pub(crate) const PLAN_KEYS: &[&str] = &["software-architect", "ui-ux", "qa", "summary", "staffing", "deployment", "risks"];


/// The KNOWN A2A top-level headings that bound an authored plan section's source
/// span (the assembly parity leg's measurement, ST-2 #3613): the seven plan
/// headings plus `## Discussion`, `## Convergence: agreed` and `## Scope Override`.
/// A heading-shaped line that is NOT in this set (`## Metrics`, say — even at
/// column 0 inside a fence) is NOT a boundary of the authored span.
pub(crate) const KNOWN_A2A_TOP_LEVEL_HEADINGS: &[&str] = &[
    "## Software Architect",
    "## UI/UX Expert",
    "## QA Expert",
    "## Summary",
    "## Staffing Plan",
    "## Deployment Notes",
    "## Risks & Mitigations",
    "## Discussion",
    "## Convergence: agreed",
    "## Scope Override",
];


/// The authored source span of a plan section: the count of NON-BLANK lines from
/// the heading line (exclusive) to the next KNOWN A2A top-level heading (the seven
/// plan headings plus `## Discussion`, `## Convergence: agreed` and `## Scope
/// Override`), or EOF. `None` when the heading is absent.
///
/// Measured WITHOUT the fence-aware scanner — deliberately independent of
/// `section()` — so a heading-shaped line inside a fence is not itself a boundary
/// unless it names a KNOWN A2A heading, and the tail after a bare custom heading
/// (`## Metrics`) stays inside the authored span. That independence is what lets
/// the assembly parity leg catch a section the extractor truncated.
pub(crate) fn authored_section_nonblank_lines(authored: &str, heading: &str) -> Option<usize> {
    let mut found = false;
    let mut count = 0usize;
    let wanted = heading.trim();
    for line in authored.lines() {
        let t = line.trim();
        if !found {
            if t == wanted {
                found = true;
            }
            continue;
        }
        if KNOWN_A2A_TOP_LEVEL_HEADINGS.contains(&t) {
            break;
        }
        if !t.is_empty() {
            count += 1;
        }
    }
    if found { Some(count) } else { None }
}


/// A1: parse the plan's `- **Effort:** N story points` line from text (the A2A
/// plan draft) for the planning size cap. Tolerates the bold marker anywhere on
/// the line and a trailing parenthetical.
///
/// SCOPE PRECEDENCE (shared with `regex_lite_find`; documented, not accidental): a
/// plan legitimately carries MORE THAN ONE effort line — the Architect's
/// decomposition ends with a per-TASK estimate and `## Staffing Plan` carries the
/// spec TOTAL, in the same `- **Effort:** N story points` shape. The plan's size is
/// the Staffing Plan total, so when that section exists only its lines are read;
/// the whole-text scan is the fallback for a plan with no Staffing Plan section
/// (#3193: first-match read the Architect's 6 for a 15-point plan).
pub(crate) fn parse_effort_points(text: &str) -> Option<u32> {
    let staffing = staffing_plan_section(text);
    let scope = staffing.as_deref().unwrap_or(text);
    for line in scope.lines() {
        let t = line.trim();
        let Some(pos) = t.find("**Effort:**").or_else(|| t.find("Effort:")) else { continue };
        let rest = &t[pos..];
        let digits: String = rest.chars()
            .skip_while(|c| !c.is_ascii_digit())
            .take_while(|c| c.is_ascii_digit())
            .collect();
        if let Ok(n) = digits.parse::<u32>() { return Some(n); }
    }
    None
}


// ── Fold-in: po-intake validation ─────────────────────────────────────────────

pub(crate) const INTAKE_SECTIONS: &[&str] = &[
    "## Title",
    "## Problem / Why now",
    "## Intended users",
    "## Proposed behavior / Scope",
    "## Success metrics",
    "## Acceptance criteria",
    "## Out of scope",
    "## Priority",
];


pub(crate) fn intake_missing_sections(body: &str) -> Vec<&'static str> {
    // Strip a UTF-8 BOM so line-anchored matching isn't broken by a leading
    // zero-width marker on the first heading.
    let body = body.strip_prefix('\u{feff}').unwrap_or(body);
    INTAKE_SECTIONS
        .iter()
        .copied()
        .filter(|s| !has_section(body, s))
        .collect()
}


/// Canonical form used ONLY for `edit-issue` idempotence comparison and hashing:
/// BOM stripped, CRLF → LF, trailing whitespace per line trimmed, trailing blank
/// lines dropped. It never rewrites what is posted (the caller's file is sent
/// as-is) — it just makes "identical content" mean content, not line endings.
pub(crate) fn normalize_body(body: &str) -> String {
    let body = body.strip_prefix('\u{feff}').unwrap_or(body);
    body.replace("\r\n", "\n")
        .lines()
        .map(|l| l.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end()
        .to_string()
}


/// Stable, dependency-free body hash recorded on `issue.edited` (FNV-1a 64, hex).
/// It identifies WHICH body was written without storing the body in the record.
pub(crate) fn body_hash_hex(body: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in body.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{:016x}", hash)
}


/// Match a `## Heading` on its own line, allowing a continuation suffix where the
/// next char after the heading is one of: space, `/`, `&`, `[`, `(`. This covers
/// template variants like `## Out of scope / constraints`, `## Priority & value`,
/// and the PO template's `[REQUIRED ...]` annotations (e.g. `## Success metrics
/// [REQUIRED]`, `## Acceptance criteria  [REQUIRED — 3-5...]`). Avoids substring
/// false-positives like a body mention of a heading inside prose.
pub(crate) fn has_section(body: &str, heading: &str) -> bool {
    let heading_norm = normalize_section_key(heading);
    body.lines().any(|l| {
        let t = l.trim();
        if !t.starts_with('#') { return false; }
        let name = t.trim_start_matches('#').trim();
        !name.is_empty() && normalize_section_key(name).starts_with(&heading_norm)
    })
}


/// Spec size, parsed deterministically from the posted plan (no agent input): the
/// `## Staffing Plan` section of the `## Triage Plan` comment carries
/// `- **Effort:** N story points (...)`. Recorded as an `audit.verdict` attribute
/// so the `health` read verb can report the un-normalised `Spec size:` figure
/// (`story_points_total`/`sized_issues`) and the plan sizing that
/// `parse_effort_points` gates the A1 cap with — it is NOT a denominator for a
/// size-normalised rework rate (that normaliser was retired in #3376: a value the
/// measured party writes about itself is not a measurement).
/// The Staffing Plan section is authoritative — the Architect section carries a
/// per-task estimate in the same shape (#3193 recorded 6 for a 15-point plan);
/// see `regex_lite_find`'s precedence note.
/// Best-effort: None when no plan/effort line exists.
pub(crate) fn parse_story_points(issue: u32) -> Option<u32> {
    // `--json comments` ONLY (#3304): gh rejects `--comments` together with `--json`
    // ("specify only one of --comments or --json"), so the redundant flag made this
    // read return None on every real issue — silently skipping the size trend.
    let json = run_gh(&["issue", "view", &issue.to_string(), "--json", "comments"]).ok()?;
    let v: serde_json::Value = serde_json::from_str(&json).ok()?;
    let arr = v.get("comments").and_then(|c| c.as_array())?;
    for c in arr {
        let body = c.get("body").and_then(|b| b.as_str()).unwrap_or("");
        if !body.trim_start().starts_with("## Triage Plan") { continue; }
        if let Some(m) = regex_lite_find(body) {
            return m.parse::<u32>().ok();
        }
    }
    None
}


/// The plan's `## Staffing Plan` section body: everything under that heading until
/// the next LEVEL-2 heading (`## ` — an `###` sub-heading stays inside it). `None`
/// when the plan carries no such heading (the section is optional in prose but
/// required by the planning exit guard, so a plan normally has one). The heading
/// match is prefix-tolerant (`## Staffing Plan (3 developers)` counts) and
/// case-insensitive.
///
/// This is the documented home of the spec's TOTAL effort, and the scope both
/// effort parsers prefer — see `regex_lite_find`'s precedence note.
pub(crate) fn staffing_plan_section(text: &str) -> Option<String> {
    let mut out = String::new();
    let mut capture = false;
    let mut found = false;
    let mut fence: Option<Fence> = None;
    for line in text.lines() {
        if fence_step(line, &mut fence) {
            if capture {
                out.push_str(line);
                out.push('\n');
            }
            continue;
        }
        let t = line.trim_start();
        if t.starts_with("## ") {
            if !found && t[3..].trim().to_lowercase().starts_with("staffing plan") {
                found = true;
                capture = true;
                continue;
            }
            if capture {
                break;
            }
        } else if capture {
            out.push_str(line);
            out.push('\n');
        }
    }
    if found { Some(out) } else { None }
}


/// The CANONICAL `- **Effort:** N story points` line inside `scope`: the marker
/// must be immediately followed by the digit run and then `story point(s)`.
pub(crate) fn canonical_effort_line(scope: &str) -> Option<String> {
    const CANONICAL: &str = "**effort:**";
    for line in scope.lines() {
        let lower = line.to_lowercase();
        let pos = match lower.find(CANONICAL) {
            Some(p) => p,
            None => continue,
        };
        let rest = line[pos + CANONICAL.len()..].trim_start();
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        let after = rest[digits.len()..].trim_start().to_lowercase();
        if !digits.is_empty() && after.starts_with("story point") {
            return Some(digits);
        }
    }
    None
}


/// The original loose capture inside `scope`: the first `**Effort:**` marker's
/// digit run, whether or not the canonical `N story points` tail follows.
pub(crate) fn first_effort_line(scope: &str) -> Option<String> {
    let marker = "**Effort:**";
    let idx = scope.find(marker)?;
    let rest = &scope[idx + marker.len()..];
    let digits: String = rest.chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { Some(digits) }
}


/// Tiny capture helper for the posted plan's Effort line (avoids pulling a regex
/// crate dependency into rust-script for one call site).
///
/// PRECEDENCE (documented, not accidental): the `## Staffing Plan` section is the
/// ONLY place the spec's TOTAL lives — the Architect's decomposition carries a
/// per-TASK estimate in the very same `- **Effort:** N story points` shape (#3193:
/// a 15-point plan's Architect section also read `- **Effort:** 6 story points`, so
/// a first-match scan recorded 6 and every multi-task plan silently recorded a task
/// estimate instead of the spec total). Therefore: when the plan HAS a Staffing
/// Plan section, ONLY that section is scanned; the whole-plan scan is the fallback
/// for a plan with no such section — the previous first-match behaviour.
///
/// WITHIN a scope the CANONICAL form wins over a loose marker: the Architect also
/// writes `**Effort:** ST-1 3 + ST-2 5 + ST-3 3 = **11 story points**`, and the old
/// first-marker behaviour captured `1` from `ST-1` (observed #2870: an 11-point spec
/// was recorded as 1). A miss returns None — the caller only skips the trend
/// attribute.
pub(crate) fn regex_lite_find(haystack: &str) -> Option<String> {
    let staffing = staffing_plan_section(haystack);
    let scope = staffing.as_deref().unwrap_or(haystack);
    canonical_effort_line(scope).or_else(|| first_effort_line(scope))
}


// ── Fold-in: recorded-value parsers + the Size band table (#3600) ─────────────

/// The recorded Priority option NAME set the create seam mirrors onto the Project
/// `Priority` field: exactly `P0`..`P3` (accepted range `n` in `0..=3`). A value
/// outside this set records no Priority (nothing is invented).
pub(crate) const PRIORITY_LABELS: [&str; 4] = ["P0", "P1", "P2", "P3"];


/// The literal marker a PO body records a Priority after (`- **Priority:** P<n>`).
const PRIORITY_MARKER: &str = "**Priority:**";


/// The Size band option NAMEs, ascending — the exact option NAMEs resolved in the
/// Project `Size` field (never a numeric total on the `Size` field).
pub(crate) const SIZE_BAND_LABELS: [&str; 5] = ["XS", "S", "M", "L", "XL"];


/// The inclusive upper point bound of each band in `SIZE_BAND_LABELS` (same index):
/// `XS` for a total <= 2, `S` <= 5, `M` <= 8, `L` <= 13, `XL` otherwise. A band is
/// never INFERRED — a caller writes the NAME `size_band_for` returns.
pub(crate) const SIZE_BAND_MAX_POINTS: [u32; 5] = [2, 5, 8, 13, u32::MAX];


/// The ONE absence note shared by the audit-record site and the plan-assembly seam
/// (G-466): byte-identical to the text `audit.rs:349` printed before it was extracted
/// as a constant, so the two sites can never disagree. `\u{2014}` is the U+2014 EM DASH.
pub(crate) const NO_EFFORT_NOTE: &str = "NOTE: no 'Effort: N story points' line found in the ## Triage Plan comment \u{2014} spec size not recorded for trend normalization";


/// The Priority value a PO body RECORDS (R-2.2) — EXACTLY two accepted forms, first
/// match wins: (a) a line whose text after the literal marker `**Priority:**` is
/// exactly one of `P0`/`P1`/`P2`/`P3`; (b) a line whose entire trimmed text is exactly
/// one of those. A miss returns `None`: the template's RANGE line
/// (`- **Priority:** P0–P3 (or Urgent / High / Medium / Low).`, whose tail is not a
/// single `P<n>` token) and a bare `P4`/`P9` produce NO value — nothing is invented.
pub(crate) fn parse_priority_label(body: &str) -> Option<String> {
    for line in body.lines() {
        if let Some(pos) = line.find(PRIORITY_MARKER) {
            let tail = line[pos + PRIORITY_MARKER.len()..].trim();
            if PRIORITY_LABELS.contains(&tail) {
                return Some(tail.to_string());
            }
        }
        let t = line.trim();
        if PRIORITY_LABELS.contains(&t) {
            return Some(t.to_string());
        }
    }
    None
}


/// The Size band NAME for a spec story-point total (R-1.2): the first band in
/// `SIZE_BAND_LABELS` whose inclusive upper bound in `SIZE_BAND_MAX_POINTS` the total
/// does not exceed. Every `u32` falls in exactly one band, so no value is invented.
pub(crate) fn size_band_for(points: u32) -> &'static str {
    for (i, max) in SIZE_BAND_MAX_POINTS.iter().enumerate() {
        if points <= *max {
            return SIZE_BAND_LABELS[i];
        }
    }
    SIZE_BAND_LABELS[SIZE_BAND_LABELS.len() - 1]
}


/// The spec's story-point total parsed from an assembled plan body — a thin WRAPPER
/// over `regex_lite_find` (R-3.2) so the assembly seam and the audit-record site share
/// ONE precedence: `regex_lite_find` scopes to `## Staffing Plan` when it exists and
/// prefers the canonical effort line within the scope. It NEVER re-implements the
/// precedence; a miss returns `None` (no total is invented).
pub(crate) fn plan_total_points(plan_body: &str) -> Option<u32> {
    regex_lite_find(plan_body).and_then(|digits| digits.parse::<u32>().ok())
}


// ── Fold-in: the `### Family Inheritance` record parser (ST-2, Spec #3596) ─────
//
// C1's record is an OPTIONAL `###` subsection of `## Software Architect`, so its
// ABSENCE is the no-inheritance case (R-4.1) and the planning-exit arm adds no
// check for it. This parser is the ONE read of the record's grammar: it is
// deliberately NOT a validator — every validity rule that a gate enforces lives in
// the arm (`domain/guards.rs::family_inheritance_verdict`), so a malformed record
// still parses and is refused BY NAME rather than silently read as absent.
//
// The template's UNFILLED record carries `<...>` scaffold values, which read as
// ABSENT (C1's validity rule): only a record with at least one NON-scaffold field
// is PRESENT.

/// The `### Family Inheritance` heading (C1) — the optional `###` subsection of
/// `## Software Architect` whose absence is the no-inheritance case (R-4.1).
pub(crate) const FAMILY_INHERITANCE_HEADING: &str = "### Family Inheritance";


/// The `- **Family:**` marker — the declared family key (C1).
pub(crate) const FAMILY_MARKER: &str = "- **Family:**";
/// The `- **Inherited from:**` marker — the source member id (C1).
pub(crate) const INHERITED_FROM_MARKER: &str = "- **Inherited from:**";
/// The `- **Inherited:**` marker — the inherited class vocabulary (C1; ST-1's census
/// owns its values, this parser only needs it for presence).
pub(crate) const INHERITED_MARKER: &str = "- **Inherited:**";
/// The `- **Changed:**` marker — the changed class vocabulary (C1; ST-1's census
/// owns its values, this parser only needs it for presence).
pub(crate) const CHANGED_MARKER: &str = "- **Changed:**";
/// The `- **Coverage delta:**` marker — one clause per declared AC id (C1).
pub(crate) const COVERAGE_DELTA_MARKER: &str = "- **Coverage delta:**";
/// The `- **No family link:**` marker — the decline form (C1; R-4.4).
pub(crate) const NO_FAMILY_LINK_MARKER: &str = "- **No family link:**";


/// The parsed `### Family Inheritance` record (C1). The two forms are mutually
/// exclusive: the declaration form (its fields) or the decline form (a reason).
pub(crate) enum FamilyInheritance {
    /// No `### Family Inheritance` subsection, or one whose every field is a
    /// `<...>` scaffold placeholder (the unfilled template record reads ABSENT).
    Absent,
    /// The decline form: `- **No family link:** <reason>`.
    Decline(String),
    /// The declaration form's fields.
    Declared(FamilyDeclaration),
}


/// The declaration form's parsed fields. Every field is optional at the PARSE
/// layer — a missing `Family:` or `Inherited from:` is the arm's refusal to make,
/// not the parser's, so a partial record is still named rather than dropped.
pub(crate) struct FamilyDeclaration {
    /// `- **Family:**` — the declared family key, trimmed.
    pub(crate) family: Option<String>,
    /// `- **Inherited from:**` exactly as written (for naming the offender verbatim).
    pub(crate) inherited_from_raw: String,
    /// The `#<id>` parsed from `- **Inherited from:**`; `None` when absent/unparseable.
    pub(crate) inherited_from: Option<u32>,
    /// `- **Coverage delta:**` clauses, one per `;`-separated entry, trimmed, empties
    /// dropped.
    pub(crate) coverage_delta: Vec<String>,
}


/// True for a `<...>` scaffold placeholder — the template's UNFILLED value
/// (`<the key ... renders ...>`). A value wrapped in angle brackets is the
/// template's instruction, never a filled-in key or id (C1: a placeholder reads
/// ABSENT).
fn is_scaffold(value: &str) -> bool {
    let v = value.trim();
    v.starts_with('<') && v.ends_with('>')
}


/// The text of the `### Family Inheritance` subsection of `a2a` — every line until
/// the next `#`/`##`/`###` heading — or `None` when the subsection is absent.
pub(crate) fn family_inheritance_section(a2a: &str) -> Option<String> {
    let mut out = String::new();
    let mut capture = false;
    let mut fence: Option<Fence> = None;
    for line in a2a.lines() {
        if fence_step(line, &mut fence) {
            if capture {
                out.push_str(line);
                out.push('\n');
            }
            continue;
        }
        let t = line.trim_start();
        if t.starts_with("# ") || t.starts_with("## ") || t.starts_with("### ") {
            if capture { break; }
            if t.trim_end() == FAMILY_INHERITANCE_HEADING { capture = true; }
            continue;
        }
        if capture { out.push_str(line); out.push('\n'); }
    }
    if capture { Some(out) } else { None }
}


/// The non-scaffold value after `marker` on the first line of `body` carrying it,
/// trimmed and backtick-stripped. `None` when the marker is absent or its value is
/// a `<...>` scaffold (or empty).
fn record_field_value(body: &str, marker: &str) -> Option<String> {
    for line in body.lines() {
        // Tolerate a blockquote-prefixed line (`> - **Family:** …`).
        let t = line.trim().trim_start_matches('>').trim();
        if let Some(i) = t.find(marker) {
            let v = t[i + marker.len()..].trim().trim_matches('`').trim();
            if !v.is_empty() && !is_scaffold(v) {
                return Some(v.to_string());
            }
        }
    }
    None
}


/// The `#<id>` a `- **Inherited from:**` value names, if any (C1: exactly one
/// `#<id>`). A missing `#` prefix or a non-numeric id yields `None`.
fn parse_source_id(value: &str) -> Option<u32> {
    let rest = value.trim().strip_prefix('#')?;
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() { None } else { digits.parse::<u32>().ok() }
}


/// Split a `- **Coverage delta:**` value into its `;`-separated clauses, trimmed.
fn parse_coverage_clauses(value: &str) -> Vec<String> {
    value.split(';')
        .map(|c| c.trim().trim_matches('`').trim().to_string())
        .filter(|c| !c.is_empty())
        .collect()
}


/// Parse the `### Family Inheritance` record from the A2A plan file (C1's grammar).
/// Tolerant of the record's ABSENCE — a plan without the subsection (or with only
/// the template's unfilled `<...>` scaffolds) reads [`FamilyInheritance::Absent`].
pub(crate) fn parse_family_inheritance(a2a: &str) -> FamilyInheritance {
    let Some(body) = family_inheritance_section(a2a) else {
        return FamilyInheritance::Absent;
    };
    // The decline form wins when present: C1 declares the two forms mutually
    // exclusive, and a decline reason is a complete record on its own.
    if let Some(reason) = record_field_value(&body, NO_FAMILY_LINK_MARKER) {
        return FamilyInheritance::Decline(reason);
    }
    let family = record_field_value(&body, FAMILY_MARKER);
    let inherited_from_raw = record_field_value(&body, INHERITED_FROM_MARKER);
    let coverage_value = record_field_value(&body, COVERAGE_DELTA_MARKER);
    // Presence's other half: a record carrying only `Inherited:`/`Changed:` is still
    // PRESENT (ST-1's census owns those two vocabularies; this parser must not read
    // such a record as absent).
    let presence_only = record_field_value(&body, INHERITED_MARKER)
        .or_else(|| record_field_value(&body, CHANGED_MARKER));
    if family.is_none() && inherited_from_raw.is_none() && coverage_value.is_none() && presence_only.is_none() {
        return FamilyInheritance::Absent;
    }
    FamilyInheritance::Declared(FamilyDeclaration {
        inherited_from: inherited_from_raw.as_deref().and_then(parse_source_id),
        inherited_from_raw: inherited_from_raw.unwrap_or_default(),
        coverage_delta: coverage_value.map(|v| parse_coverage_clauses(&v)).unwrap_or_default(),
        family,
    })
}

//! `final_kpi` (#3593) — the machine-computed `## Final Status` KPI block: the
//! per-spec KPI table plus the ONE feature family the closed spec belongs to.
//!
//! **One derivation, never two.** The nine `metrics --issue`-sourced rows read
//! `app::metrics::issue_kpis(issue)` — the SAME value `commands::metrics::`
//! `metrics_per_issue` renders — and the family row is read through
//! `app::families::family_rollup(FamilyInput{..})` / `family_of(issue)`, the SAME
//! computation the `families` verb renders. The per-spec `tokens` row reuses
//! `app::families::compute_tokens` over the spec's OWN attributed sessions, so the
//! table equals the verb reads **by construction**.
//!
//! **No fabricated zeros.** Every MEASUREMENT that could not be read prints the
//! literal `absent` (never `0`); only the COUNTS (`events`, `rework_loops`,
//! `blocked_count`, `failures`, `round`, `ad_hoc_scripts`, `transitions`,
//! `guards_fired`, and the family `Slices` / `Sized` / `Story points` cells) may
//! legitimately read a measured `0`. `rework_root_causes`' empty form is the
//! literal `none`; `audit_verdict`'s absent form is `none`.
//!
//! **Per-spec only (AC3).** The block carries NO pipeline-level figure (no
//! `little_law`, `throughput` or `first_pass_rate`) — those stay in `health` /
//! `improvement`.
//!
//! Best-effort and read-only: the record read and the token-export read never fail
//! the close (a missing record is an empty population; a missing, unreadable OR
//! malformed export is `absent` — the caller degrades a malformed export to the
//! absent reading and warns on stdout, never losing the closing comment); this
//! module appends no event, writes no file and spawns nothing (SM-2). The `## Metrics` heading is owned by the caller
//! (`app::comments::post_final_status`); this returns the BODY under it.

use crate::prelude::*;
use std::collections::BTreeSet;


/// The only unmeasured MEASUREMENT spelling — lowercase, no emphasis.
const ABSENT: &str = "absent";


/// The composed block: the per-spec KPI table, then the feature-family cost table.
/// The caller owns the `## Metrics` heading and folds this body beneath it.
pub(crate) fn final_kpi_block(issue: u32, export: &Measured<TokenExport>) -> String {
    format!(
        "{}\n\n{}",
        per_spec_kpi_block(issue, export).trim_end(),
        family_block(issue, export).trim_end()
    )
}


/// The per-spec KPI table (`**Per-spec KPIs (machine-computed):**`): the nine
/// `metrics --issue`-sourced rows (from `issue_kpis`), the four `event log`-sourced
/// rows, and the `token join` row.
pub(crate) fn per_spec_kpi_block(issue: u32, export: &Measured<TokenExport>) -> String {
    let k = issue_kpis(issue);
    let log = event_log_rows(issue);
    // The spec's OWN attributed sessions, summed by the SAME `compute_tokens` seam
    // the family rollup uses (exact session-id equality).
    let sessions: BTreeSet<String> = dispatch_dir(issue)
        .map(|d| token_inventory(&d).attributed.into_iter().map(|r| r.session).collect())
        .unwrap_or_default();
    let spec_tokens = compute_tokens(&sessions, export, log.story_points.unwrap_or(0));

    let mut out = String::from("**Per-spec KPIs (machine-computed):**\n\n");
    out.push_str("| KPI | Value | Source |\n");
    out.push_str("|---|---|---|\n");
    out.push_str(&row("events", k.events.to_string(), "metrics --issue"));
    out.push_str(&row("rework_loops", k.rework_loops.to_string(), "metrics --issue"));
    out.push_str(&row("blocked_count", k.blocked_count.to_string(), "metrics --issue"));
    out.push_str(&row("failures", k.failures.to_string(), "metrics --issue"));
    out.push_str(&row("round", k.round.to_string(), "metrics --issue"));
    out.push_str(&row("phase_durations_min", phase_durations_cell(&k.phase_durations_min), "metrics --issue"));
    out.push_str(&row("rework_root_causes", rework_root_causes_cell(&k.rework_root_causes), "metrics --issue"));
    out.push_str(&row("ad_hoc_scripts", k.ad_hoc_scripts.to_string(), "metrics --issue"));
    out.push_str(&row("transitions", k.transitions.len().to_string(), "metrics --issue"));
    out.push_str(&row("guards_fired", log.guards_fired.to_string(), "event log"));
    out.push_str(&row(
        "story_points",
        log.story_points.map(|n| format!("{} (self-reported)", n)).unwrap_or_else(|| ABSENT.to_string()),
        "event log",
    ));
    out.push_str(&row(
        "cycle_hrs",
        log.cycle_hrs.map(|h| format!("{:.1}", h)).unwrap_or_else(|| ABSENT.to_string()),
        "event log",
    ));
    out.push_str(&row("audit_verdict", log.audit_verdict.to_string(), "event log"));
    out.push_str(&row("tokens", tokens_cell(&spec_tokens), "token join"));
    out
}


/// The feature-family cost table (`**Feature family (machine-computed):**`) for the
/// ONE family containing `issue`, read through `family_rollup` / `family_of` — never
/// re-derived. AC5 arm B (a spec with no `create-issue` event is not in the record
/// population → `family_of` is `None`) emits NO row, only the named absence line.
pub(crate) fn family_block(issue: u32, export: &Measured<TokenExport>) -> String {
    let mut out = String::from("**Feature family (machine-computed):**\n\n");
    // Best-effort: an unreadable record is an empty population, never a close failure.
    let events = read_record_events().unwrap_or_default();
    let rollup = family_rollup(FamilyInput {
        events: &events,
        export,
        scope: FamilyScope::Issue(issue),
    });
    match rollup.family_of(issue) {
        Some(family) => {
            out.push_str("| Family | Slices | Sized | Story points | Tokens | Tokens/SP | Wall-clock | Pipeline-active |\n");
            out.push_str("|---|---|---|---|---|---|---|---|\n");
            out.push_str(&format!(
                "| {} | {} | {} | {} ({}) | {} | {} | {} | {} |",
                family.family,
                family.slices,
                family.sized_slices,
                family.story_points_total,
                STORY_POINTS_PROVENANCE,
                tokens_cell(&family.tokens),
                measurement_cell(family.tokens.per_story_point, 3),
                hours_cell(family.wall_clock_hrs),
                hours_cell(family.pipeline_active_hrs),
            ));
        }
        None => out.push_str(&format!(
            "Family: none — #{} is not a spec in the record population (no create-issue event)",
            issue
        )),
    }
    out
}


// ── the four `event log`-sourced rows ─────────────────────────────────────────

/// The issue's own record-derived rows: the `guard.fired` count, the accepted
/// story points, the `planning -> terminal` cycle and the terminal audit outcome.
struct EventLogRows {
    guards_fired: usize,
    story_points: Option<u64>,
    cycle_hrs: Option<f64>,
    audit_verdict: &'static str,
}


/// Read the four `event log`-sourced rows from the issue's OWN record. The story
/// point rule mirrors `app::families::accepted_story_points` (accept `0 < n <= 100`,
/// refuse `n == issue id`) and the cycle mirrors the family `planning -> terminal`
/// interval; `final_kpi` owns these small helpers because the plan widens NO
/// `app::families.rs` symbol but `compute_tokens`.
fn event_log_rows(issue: u32) -> EventLogRows {
    let events = read_issue_events(issue);
    let issue_id = issue.to_string();
    let guards_fired = events.iter().filter(|e| e.event_name == "guard.fired").count();
    let story_points = events
        .iter()
        .filter(|e| e.event_name == "audit.verdict" && e.outcome == "passed")
        .filter_map(|e| e.attributes.get("storyPoints"))
        .find_map(|raw| accepted_story_points(raw, &issue_id));
    let planning_start = events
        .iter()
        .filter(|e| e.event_name == "phase.started" && e.phase == "planning")
        .filter_map(|e| parse_ts(&e.ts))
        .min();
    let terminal = events
        .iter()
        .filter(|e| is_terminal_event(e))
        .filter_map(|e| parse_ts(&e.ts))
        .min();
    let cycle_hrs = match (planning_start, terminal) {
        (Some(start), Some(end)) if end > start => Some((end - start) as f64 / 3600.0),
        _ => None,
    };
    let audit_verdict = events
        .iter()
        .filter(|e| e.event_name == "audit.verdict")
        .max_by_key(|e| parse_ts(&e.ts).unwrap_or(0))
        .map(|e| match e.outcome.as_str() {
            "passed" => "passed",
            "failed" => "failed",
            _ => "none",
        })
        .unwrap_or("none");
    EventLogRows { guards_fired, story_points, cycle_hrs, audit_verdict }
}


/// The accepted-story-points rule (mirrors `app::families.rs`): parse the
/// `storyPoints` attribute, accept `0 < n <= 100`, refuse `n == issue id`.
fn accepted_story_points(raw: &str, issue_id: &str) -> Option<u64> {
    let parsed = raw.parse::<u64>().ok()?;
    if parsed > 0 && parsed <= 100 && parsed.to_string() != *issue_id { Some(parsed) } else { None }
}


/// The ONE terminal predicate (mirrors `app::families.rs`): a spec is terminal when
/// it carries a `close-issue` event or a PASSING `audit.verdict`.
fn is_terminal_event(e: &ReadEvent) -> bool {
    e.event_name == "close-issue" || (e.event_name == "audit.verdict" && e.outcome == "passed")
}


fn parse_ts(s: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|t| t.timestamp())
}


// ── cell renderers ────────────────────────────────────────────────────────────

/// One per-spec table row.
fn row(kpi: &str, value: String, source: &str) -> String {
    format!("| {} | {} | {} |\n", kpi, value, source)
}


/// `input <n|absent> / output <n|absent> / reasoning <n|absent> / cost <n|absent>` —
/// the SAME four figures the family `tokens` object carries, each `absent` when
/// that column has no measured figure.
fn tokens_cell(t: &FamilyTokens) -> String {
    format!(
        "input {} / output {} / reasoning {} / cost {}",
        number_or_absent(t.input_tokens.map(|v| v.to_string())),
        number_or_absent(t.output_tokens.map(|v| v.to_string())),
        number_or_absent(t.reasoning_tokens.map(|v| v.to_string())),
        number_or_absent(t.cost_usd.map(|v| format!("{:.4}", v))),
    )
}


fn number_or_absent(v: Option<String>) -> String {
    v.unwrap_or_else(|| ABSENT.to_string())
}


/// The whole `phase:minutes` map, or the literal `absent` when no phase pair exists.
fn phase_durations_cell(durations: &BTreeMap<String, f64>) -> String {
    if durations.is_empty() {
        return ABSENT.to_string();
    }
    durations.iter().map(|(phase, minutes)| format!("{}:{}", phase, minutes)).collect::<Vec<_>>().join(", ")
}


/// The `cause=count` mix, or the literal `none` when no rework cause was recorded.
fn rework_root_causes_cell(causes: &BTreeMap<String, usize>) -> String {
    if causes.is_empty() {
        return "none".to_string();
    }
    causes.iter().map(|(cause, count)| format!("{}={}", cause, count)).collect::<Vec<_>>().join(", ")
}


/// A MEASUREMENT figure at `precision` decimals, or `absent`.
fn measurement_cell(v: Option<f64>, precision: usize) -> String {
    v.map(|x| format!("{:.*}", precision, x)).unwrap_or_else(|| ABSENT.to_string())
}


/// An hours figure (one decimal), or `absent`.
fn hours_cell(v: Option<f64>) -> String {
    v.map(|h| format!("{:.1}", h)).unwrap_or_else(|| ABSENT.to_string())
}


// ── CLOSED unit tests ────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// A sentinel id that is never a spec in any record or scratch dir, so the
    /// block renders the empty/non-population arms regardless of checkout state.
    const SENTINEL: u32 = 4_000_000_000;

    fn empty_export() -> Measured<TokenExport> {
        Measured::Unknown("no --token-export supplied".to_string())
    }

    #[test]
    fn empty_map_renders_absent_never_zero() {
        assert_eq!(phase_durations_cell(&BTreeMap::new()), ABSENT);
        assert_eq!(rework_root_causes_cell(&BTreeMap::new()), "none");
        assert_eq!(hours_cell(None), ABSENT);
        assert_eq!(measurement_cell(None, 3), ABSENT);
    }

    #[test]
    fn counts_may_render_a_measured_zero_but_measurements_do_not() {
        let mut durations = BTreeMap::new();
        durations.insert("planning".to_string(), 12.0);
        assert_eq!(phase_durations_cell(&durations), "planning:12");
        assert_eq!(hours_cell(Some(5.0)), "5.0");
        assert_eq!(measurement_cell(Some(2.5), 3), "2.500");
    }

    #[test]
    fn tokens_cell_reads_the_four_figures_each_absent_capable() {
        use std::collections::BTreeSet;
        // absent arm: no export → every figure reads `absent`, never `0`.
        let no_export = Measured::Unknown("none".to_string());
        let absent = compute_tokens(&BTreeSet::new(), &no_export, 0);
        assert_eq!(tokens_cell(&absent), "input absent / output absent / reasoning absent / cost absent");

        // measured arm: one attributed session matched by the export.
        let mut sessions = BTreeSet::new();
        sessions.insert("sess-a".to_string());
        let export = Measured::Known(TokenExport {
            rows: vec![TokenExportRow {
                session_id: "sess-a".to_string(),
                input_tokens: Some(10),
                output_tokens: Some(20),
                reasoning_tokens: Some(3),
                cost_usd: Some(1.5),
            }],
            unreadable: 0,
            display: "x.json".to_string(),
        });
        let measured = compute_tokens(&sessions, &export, 11);
        assert_eq!(tokens_cell(&measured), "input 10 / output 20 / reasoning 3 / cost 1.5000");
    }

    #[test]
    fn per_spec_block_carries_the_fourteen_row_labels_with_measured_counts() {
        // A non-population issue: no record, no dispatch records, no token export →
        // the counted cells read a measured `0`, every MEASUREMENT reads `absent`.
        let block = per_spec_kpi_block(SENTINEL, &empty_export());
        for label in [
            "events", "rework_loops", "blocked_count", "failures", "round",
            "phase_durations_min", "rework_root_causes", "ad_hoc_scripts", "transitions",
            "guards_fired", "story_points", "cycle_hrs", "audit_verdict", "tokens",
        ] {
            assert!(block.contains(&format!("| {} | ", label)), "missing row {}", label);
        }
        assert!(block.contains("**Per-spec KPIs (machine-computed):**"));
        for source in ["metrics --issue", "event log", "token join"] {
            assert!(block.contains(&format!("| {}", source)), "missing source {}", source);
        }
        assert!(block.contains("| events | 0 | metrics --issue |"));
        assert!(block.contains("| guards_fired | 0 | event log |"));
        assert!(block.contains("| story_points | absent | event log |"));
        assert!(block.contains("| cycle_hrs | absent | event log |"));
        assert!(block.contains("| audit_verdict | none | event log |"));
        assert!(block.contains("| phase_durations_min | absent | metrics --issue |"));
        assert!(block.contains("| rework_root_causes | none | metrics --issue |"));
        assert!(block.contains("| tokens | input absent / output absent / reasoning absent / cost absent | token join |"));
        // AC3: no pipeline-level figure anywhere in the per-spec block.
        for forbidden in ["little_law", "throughput", "first_pass_rate"] {
            assert!(!block.to_lowercase().contains(forbidden), "per-spec block leaked {}", forbidden);
        }
    }

    #[test]
    fn family_block_renders_the_no_population_line_without_a_row() {
        let block = family_block(SENTINEL, &empty_export());
        assert!(block.contains("**Feature family (machine-computed):**"));
        assert!(block.contains(&format!(
            "Family: none — #{} is not a spec in the record population (no create-issue event)",
            SENTINEL
        )));
        assert!(!block.contains("unlinked:#"), "arm B must render NO family row");
        assert!(!block.contains("| Family | Slices |"), "arm B renders no family table header");
    }

    #[test]
    fn composed_block_has_both_markers_in_order() {
        let block = final_kpi_block(SENTINEL, &empty_export());
        let per = block.find("**Per-spec KPIs (machine-computed):**").expect("per-spec marker");
        let fam = block.find("**Feature family (machine-computed):**").expect("family marker");
        assert!(per < fam, "the per-spec table precedes the family table");
    }
}

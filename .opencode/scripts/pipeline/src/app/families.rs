//! `families` (Spec #3592) — the REUSABLE feature-family computation: the
//! two-edge join (union-find over `revises` lineage and a shared `feature:*`
//! label) and the per-family cost rollup.
//!
//! **This module is the BINDING deliverable.** #3593 reuses it for the
//! `## Final Status` KPI table, so the computation is a callable struct/function
//! with a production call site (`commands/families.rs::run`) — NOT a print.
//! `println!` is forbidden here; the caller owns the output.
//!
//! **Read-only by construction.** The read consumes `.opencode/state/issues/*.jsonl`
//! and one optional external artifact (`--token-export`); it appends no event,
//! writes no file, spawns nothing (SM-2) and never contacts the store. A figure it
//! could not measure reads `null` + its state discriminator in JSON / the literal
//! `absent` (token figures) or `unmeasured` (time figures) in the human rendering —
//! NEVER a fabricated `0`. A COUNT (`slices`, `sized_slices`, `story_points_total`,
//! `rows_contributed`, the `token_export_*` and `dangling_refs` counts) may
//! legitimately read a **measured** `0`.
//!
//! **One binding per figure.** Each of the four meaning literals below is emitted
//! as a JSON leaf AND printed byte-identically on its human line (the `#3452`
//! one-binding rule), so the two renderings cannot drift.
//!
//! **The acceptance rule is reused, not re-invented.** `accepted_story_points`
//! mirrors `commands/health.rs:329-333` (parse `storyPoints`, accept
//! `0 < n <= 100`, refuse `n == issue id`) so a family total is comparable with
//! `Spec size:`; `is_terminal_event` mirrors `commands/health.rs:29-31`. Those two
//! files are deliberately left byte-identical (R-1.3 / F-32) — this module is the
//! #3592 owner of the family read, not a second definition of `health`.

use crate::prelude::*;
use std::collections::BTreeSet;
// The one shared derivation of the pipeline-active union window (#3452): the
// family's active time IS this union over the family's members, so importing it
// keeps the two reads in agreement by construction.
use crate::commands::kpi::{PipelineActiveThroughput, RECORD_SOURCE};


// ── The four meaning literals (one binding, both renderings) ─────────────────

/// How family membership is computed — the join rule (AC2). Byte-identical
/// between `population.join_rule` (JSON) and the human `Join:` line.
pub(crate) const JOIN_RULE: &str = concat!(
    "family membership: connected components of two recorded edges over the spec population ",
    "(issues with a create-issue event in .opencode/state/issues/*.jsonl, fixtures 0/633 excluded) — ",
    "(a) revises lineage (the child's create-issue/feature.revised `revises` attribute names its parent) ",
    "and (b) a shared feature:* label (the child's create-issue `featureLabels` attribute); the family key ",
    "is feature:<lexicographically-first shared slug> when two or more members share one, else ",
    "revises:#<root>, else the member's own feature:<slug>, or unlinked:#<id> when the member carries NEITHER ",
    "edge (no revises edge and no featureLabels); a member whose only revises edge names an id OUTSIDE the ",
    "population is its own root and keys revises:#<its own id> with join revises (unlinked:#<id> is reserved ",
    "for the neither-edge member); an id named by an edge but not itself a spec in the population is a ",
    "DANGLING reference, surfaced through population.dangling_refs and never merged",
);

/// What the family wall-clock figure means — includes the operator gate (AC1).
pub(crate) const WALL_CLOCK_MEANING: &str = concat!(
    "family wall-clock: earliest member first event -> latest member last event in ",
    "hours, INCLUDING awaiting-operator dwell and the gap between slices; population: the family's members ",
    "with a parseable event timestamp; for a family whose latest slice is in flight the right edge is that ",
    "slice's latest recorded event; source: .opencode/state/issues/*.jsonl",
);

/// What the family pipeline-active figure means — excludes the operator gate (AC1).
pub(crate) const PIPELINE_ACTIVE_MEANING: &str = concat!(
    "family pipeline-active: the union of the members' phase.started planning -> ",
    "terminal intervals in hours, EXCLUDING awaiting-operator time; population: the family's completed ",
    "members (a member is completed at close-issue or a passing audit.verdict); source: ",
    ".opencode/state/issues/*.jsonl",
);

/// What the family token figure means — the export join (AC1/AC3).
pub(crate) const TOKENS_MEANING: &str = concat!(
    "family tokens: the export's per-session figures summed over the sessions attributed ",
    "to the family's members by their dispatch records (exact session-id equality, never a role/phase/time ",
    "or prefix match); a figure with no token-bearing span reads absent, never 0; population: the family's ",
    "attributed sessions; window: undeclared (the export carries none); source: the --token-export file",
);

/// The `story_points_total` provenance literal — **byte-identical** to the one
/// `commands/health.rs:414` emits, so a family total is read against the same
/// disclosed basis as `Spec size:`.
pub(crate) const STORY_POINTS_PROVENANCE: &str =
    "self-reported, unvalidated, not used for normalisation";

/// The window an external export is measured over. An external artifact carries
/// no window, and this read will not restate a producer's `WHERE` clause as if it
/// had measured it.
pub(crate) const TOKEN_WINDOW: &str = "undeclared";


// ── The scope of a read ──────────────────────────────────────────────────────

/// What the rollup covers: every family, or the ONE family containing a spec
/// (the #3593 call shape).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum FamilyScope {
    All,
    Issue(u32),
}


// ── The token export (Recipe 18f) ────────────────────────────────────────────

/// One parsed row of the `--token-export` artifact: the join key plus the four
/// optional figures.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct TokenExportRow {
    pub(crate) session_id: String,
    pub(crate) input_tokens: Option<i64>,
    pub(crate) output_tokens: Option<i64>,
    pub(crate) reasoning_tokens: Option<i64>,
    pub(crate) cost_usd: Option<f64>,
}

/// The parsed `--token-export` artifact: the readable rows, the count of rows that
/// carried no usable `session_id` (surfaced, never dropped) and the path as given.
#[derive(Debug, Clone)]
pub(crate) struct TokenExport {
    pub(crate) rows: Vec<TokenExportRow>,
    pub(crate) unreadable: usize,
    pub(crate) display: String,
}

/// Parse the Recipe 18f export: a bare **JSON array** of row objects. A JSON
/// OBJECT root (or any non-array) is REFUSED naming the accepted shape — a
/// supplied-but-wrong artifact is a caller error, distinct from "no artifact". A
/// row whose `session_id` is absent/blank is COUNTED in `unreadable`, never
/// dropped. An absent optional key, or a JSON `null`, is `absent` for that column
/// (never a fabricated `0`). Extra keys are ignored.
pub(crate) fn parse_token_export(raw: &str, display: &str) -> anyhow::Result<TokenExport> {
    let value: serde_json::Value = serde_json::from_str(raw).map_err(|e| anyhow::anyhow!(
        "--token-export {}: not valid JSON ({}); expected the bare JSON array Recipe 18f prints",
        display, e
    ))?;
    let arr = match value {
        serde_json::Value::Array(a) => a,
        other => anyhow::bail!(
            "--token-export {}: expected a bare JSON array of row objects (the Recipe 18f `-Format json` output); got {}",
            display, json_kind(&other)
        ),
    };
    let mut rows: Vec<TokenExportRow> = Vec::new();
    let mut unreadable = 0usize;
    for row in arr {
        let Some(obj) = row.as_object() else { unreadable += 1; continue };
        let session_id = obj.get("session_id").and_then(|v| v.as_str()).map(str::trim).unwrap_or("");
        if session_id.is_empty() { unreadable += 1; continue; }
        rows.push(TokenExportRow {
            session_id: session_id.to_string(),
            input_tokens: json_i64(obj.get("input_tokens")),
            output_tokens: json_i64(obj.get("output_tokens")),
            reasoning_tokens: json_i64(obj.get("reasoning_tokens")),
            cost_usd: json_f64(obj.get("cost_usd")),
        });
    }
    Ok(TokenExport { rows, unreadable, display: display.to_string() })
}

fn json_kind(v: &serde_json::Value) -> &'static str {
    match v {
        serde_json::Value::Object(_) => "a JSON object",
        serde_json::Value::Array(_) => "a JSON array",
        serde_json::Value::String(_) => "a string",
        serde_json::Value::Number(_) => "a number",
        serde_json::Value::Bool(_) => "a boolean",
        serde_json::Value::Null => "null",
    }
}

/// A numeric figure from a JSON value: a JSON number, or a numeric STRING (the
/// `psql --csv` → JSON path renders columns as strings). Anything else is absent.
fn json_i64(v: Option<&serde_json::Value>) -> Option<i64> {
    match v? {
        serde_json::Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)),
        serde_json::Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
}

fn json_f64(v: Option<&serde_json::Value>) -> Option<f64> {
    match v? {
        serde_json::Value::Number(n) => n.as_f64(),
        serde_json::Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
}


// ── The computation input ────────────────────────────────────────────────────

/// The bundled inputs of one family rollup — one parameter, so the call site stays
/// inside the repo's `clippy::too_many_arguments` budget.
pub(crate) struct FamilyInput<'a> {
    /// The record's events, both sinks not needed.
    pub(crate) events: &'a [ReadEvent],
    /// `Measured::Unknown(..)` when no export was supplied (or its path was
    /// unreadable); `Measured::Known(..)` when the artifact parsed.
    pub(crate) export: &'a Measured<TokenExport>,
    pub(crate) scope: FamilyScope,
}


// ── The emitted rows ─────────────────────────────────────────────────────────

/// The derived token figures of one family (contract B's `tokens` object).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct FamilyTokens {
    pub(crate) cost_usd: Option<f64>,
    pub(crate) input_tokens: Option<i64>,
    pub(crate) output_tokens: Option<i64>,
    pub(crate) reasoning_tokens: Option<i64>,
    pub(crate) per_story_point: Option<f64>,
    pub(crate) rows_contributed: usize,
    pub(crate) sessions_matched: usize,
    state: &'static str,
}

impl FamilyTokens {
    fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "cost_usd": self.cost_usd,
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "per_story_point": self.per_story_point,
            "reasoning_tokens": self.reasoning_tokens,
            "rows_contributed": self.rows_contributed,
            "sessions_matched": self.sessions_matched,
            "state": self.state,
        })
    }

    /// The human figures after the `tokens:` label: the `absent` line when nothing
    /// was measured, else the three token sums and the cost (each `absent` when
    /// that column carried no figure).
    fn human_figures(&self) -> String {
        if self.state == "absent" {
            return "absent — input/output/reasoning/cost unmeasured".to_string();
        }
        let i = self.input_tokens.map(|v| v.to_string()).unwrap_or_else(|| "absent".into());
        let o = self.output_tokens.map(|v| v.to_string()).unwrap_or_else(|| "absent".into());
        let r = self.reasoning_tokens.map(|v| v.to_string()).unwrap_or_else(|| "absent".into());
        let c = self.cost_usd.map(|v| format!("{:.4}", v)).unwrap_or_else(|| "absent".into());
        format!("{}/{}/{} tokens · cost {}", i, o, r, c)
    }
}

/// One family row (contract B).
#[derive(Debug, Clone)]
pub(crate) struct FamilyRow {
    pub(crate) family: String,
    pub(crate) join: &'static str,
    pub(crate) labels: Vec<String>,
    /// Member ids as strings, ascending NUMERIC (never lexicographic).
    pub(crate) members: Vec<String>,
    pub(crate) slices: usize,
    pub(crate) sized_slices: usize,
    pub(crate) story_points_total: u64,
    pub(crate) wall_clock_hrs: Option<f64>,
    pub(crate) pipeline_active_hrs: Option<f64>,
    pub(crate) tokens: FamilyTokens,
    /// The smallest member id — the row-order tiebreak. Never emitted.
    min_id: u32,
}

impl FamilyRow {
    fn wall_state(&self) -> &'static str {
        if self.wall_clock_hrs.is_some() { "present" } else { "unestablished" }
    }

    fn pipeline_state(&self) -> &'static str {
        if self.pipeline_active_hrs.is_some() { "present" } else { "unestablished" }
    }

    fn contains(&self, issue: u32) -> bool {
        let needle = issue.to_string();
        self.members.contains(&needle)
    }

    fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "family": self.family,
            "join": self.join,
            "labels": self.labels,
            "members": self.members,
            "pipeline_active_hrs": self.pipeline_active_hrs,
            "pipeline_active_state": self.pipeline_state(),
            "slices": self.slices,
            "story_points_provenance": STORY_POINTS_PROVENANCE,
            "story_points_total": self.story_points_total,
            "sized_slices": self.sized_slices,
            "tokens": self.tokens.json(),
            "wall_clock_hrs": self.wall_clock_hrs,
            "wall_clock_state": self.wall_state(),
        })
    }
}

/// The rollup's population block (contract B's `population` object minus the
/// scope-derived `family_rows`).
struct Population {
    dangling_refs: usize,
    slices: usize,
    token_export: String,
    token_export_matched: usize,
    token_export_rows: usize,
    token_export_unreadable: usize,
}

impl Population {
    fn token_source_line(&self) -> String {
        if self.token_export == "absent" {
            "Token source: absent (no --token-export supplied — run Recipe 18f in .opencode/skills/telemetry-query/SKILL.md and pass its JSON)".to_string()
        } else {
            format!(
                "Token source: {} ({} rows, {} matched; window {})",
                self.token_export, self.token_export_rows, self.token_export_matched, TOKEN_WINDOW
            )
        }
    }

    fn json(&self, family_rows: usize) -> serde_json::Value {
        serde_json::json!({
            "dangling_refs": self.dangling_refs,
            "family_rows": family_rows,
            "join_rule": JOIN_RULE,
            "pipeline_active_meaning": PIPELINE_ACTIVE_MEANING,
            "slices": self.slices,
            "source": RECORD_SOURCE,
            "token_export": self.token_export,
            "token_export_matched": self.token_export_matched,
            "token_export_rows": self.token_export_rows,
            "token_export_unreadable": self.token_export_unreadable,
            "token_window": TOKEN_WINDOW,
            "tokens_meaning": TOKENS_MEANING,
            "wall_clock_meaning": WALL_CLOCK_MEANING,
        })
    }
}

/// The computed rollup: the scoped family rows plus the population block. Both
/// renderings are built from these structures, so they cannot drift.
pub(crate) struct FamilyRollup {
    rows: Vec<FamilyRow>,
    pop: Population,
}

impl FamilyRollup {
    /// Contract B — the JSON rendering.
    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "families": self.rows.iter().map(|r| r.json()).collect::<Vec<_>>(),
            "population": self.pop.json(self.rows.len()),
        })
    }

    /// Contract E — the human rendering. No print; the caller prints the lines.
    pub(crate) fn human_lines(&self) -> Vec<String> {
        let mut out = vec![
            "=== Feature families ===".to_string(),
            format!(
                "Population: {} spec issues over {} families [record: {}]",
                self.pop.slices, self.rows.len(), RECORD_SOURCE
            ),
            format!("Join: {}", JOIN_RULE),
            format!("Wall-clock: {}", WALL_CLOCK_MEANING),
            format!("Pipeline-active: {}", PIPELINE_ACTIVE_MEANING),
            format!("Tokens: {}", TOKENS_MEANING),
            self.pop.token_source_line(),
        ];
        for row in &self.rows {
            out.push(format!(
                "family {} — {} slices ({}), join={}",
                row.family, row.slices, row.members.join(", "), row.join
            ));
            out.push(format!(
                "  story points: {} ({} of {} slices sized; {})",
                row.story_points_total, row.sized_slices, row.slices, STORY_POINTS_PROVENANCE
            ));
            out.push(format!("  tokens: {}", row.tokens.human_figures()));
            out.push(format!(
                "  tokens per story point: {}",
                row.tokens.per_story_point.map(|v| format!("{:.3}", v)).unwrap_or_else(|| "absent".into())
            ));
            out.push(format!(
                "  wall-clock: {}",
                row.wall_clock_hrs.map(|v| format!("{:.1}h", v)).unwrap_or_else(|| "unmeasured".into())
            ));
            out.push(format!(
                "  pipeline-active: {}",
                row.pipeline_active_hrs.map(|v| format!("{:.1}h", v)).unwrap_or_else(|| "unmeasured".into())
            ));
        }
        out
    }

    /// The ONE family containing `issue`, or `None`. #3593's selector — the
    /// `--issue <N>` read path and the `## Final Status` table resolve a family
    /// through this same method, so they cannot diverge about "the family of N".
    pub(crate) fn family_of(&self, issue: u32) -> Option<&FamilyRow> {
        self.rows.iter().find(|r| r.contains(issue))
    }
}


// ── The computation ──────────────────────────────────────────────────────────

/// The reusable feature-family computation: the two-edge join + the per-family
/// cost rollup, scoped to `input.scope`. Read-only — no print, no event, no file.
pub(crate) fn family_rollup(input: FamilyInput<'_>) -> FamilyRollup {
    // Index the record's events by issue id (order-independent for every figure).
    let mut by_issue: BTreeMap<String, Vec<&ReadEvent>> = BTreeMap::new();
    for e in input.events {
        if let Some(id) = e.entity.as_ref().and_then(|x| x.issue_id.as_deref()) {
            by_issue.entry(id.to_string()).or_default().push(e);
        }
    }
    // The spec population: every issue with a `create-issue` event, fixtures 0/633
    // excluded (the ONE population filter — never a second one).
    let mut members: BTreeMap<u32, MemberInfo> = BTreeMap::new();
    for (id_str, evs) in &by_issue {
        if is_fixture_issue(id_str) { continue; }
        let Some(create) = evs.iter().find(|e| e.event_name == "create-issue") else { continue };
        let Ok(id) = id_str.parse::<u32>() else { continue };
        let labels = parse_labels(create.attributes.get("featureLabels").map(String::as_str));
        let revises = create.attributes.get("revises").and_then(|v| parse_revises(v)).or_else(|| {
            evs.iter()
                .filter(|e| e.event_name == "feature.revised")
                .find_map(|e| e.attributes.get("revises").and_then(|v| parse_revises(v)))
        });
        members.insert(id, MemberInfo { id, revises, labels });
    }
    // Union-find over the two edges.
    let mut uf: BTreeMap<u32, u32> = members.keys().map(|&k| (k, k)).collect();
    let mut dangling: BTreeSet<u32> = BTreeSet::new();
    for m in members.values() {
        if let Some(t) = m.revises {
            if members.contains_key(&t) { uf_union(&mut uf, m.id, t); } else { dangling.insert(t); }
        }
    }
    let mut slug_members: BTreeMap<String, BTreeSet<u32>> = BTreeMap::new();
    for m in members.values() {
        for s in &m.labels { slug_members.entry(s.clone()).or_default().insert(m.id); }
    }
    for ids in slug_members.values() {
        if ids.len() >= 2 {
            let first = *ids.iter().next().unwrap();
            for &other in ids { uf_union(&mut uf, first, other); }
        }
    }
    // Connected components.
    let mut comps: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
    for &id in members.keys() {
        let root = uf_find(&mut uf, id);
        comps.entry(root).or_default().push(id);
    }
    // One row per component, then order: slices descending, then smallest member
    // id ascending (deterministic — never read_dir order).
    let mut rows: Vec<FamilyRow> = comps.values().map(|ids| {
        let mut ids = ids.clone();
        ids.sort_unstable();
        build_row(&ids, &members, &by_issue, input.export)
    }).collect();
    rows.sort_by(|a, b| b.slices.cmp(&a.slices).then(a.min_id.cmp(&b.min_id)));
    // Apply the scope.
    let rows: Vec<FamilyRow> = match input.scope {
        FamilyScope::All => rows,
        FamilyScope::Issue(n) => rows.into_iter().filter(|r| r.contains(n)).collect(),
    };
    // The population block.
    let (token_export, token_export_rows, token_export_unreadable) = match input.export {
        Measured::Known(e) => (e.display.clone(), e.rows.len(), e.unreadable),
        Measured::Unknown(_) => ("absent".to_string(), 0, 0),
    };
    let token_export_matched: usize = rows.iter().map(|r| r.tokens.sessions_matched).sum();
    let pop = Population {
        dangling_refs: dangling.len(),
        slices: members.len(),
        token_export,
        token_export_matched,
        token_export_rows,
        token_export_unreadable,
    };
    FamilyRollup { rows, pop }
}

/// One population member's raw edges, as recorded.
struct MemberInfo {
    id: u32,
    /// The parsed `revises` target (decimal id, `none`/absent → `None`). The
    /// target may name an id OUTSIDE the population — a dangling reference.
    revises: Option<u32>,
    labels: Vec<String>,
}

fn build_row(
    ids: &[u32],
    members: &BTreeMap<u32, MemberInfo>,
    by_issue: &BTreeMap<String, Vec<&ReadEvent>>,
    export: &Measured<TokenExport>,
) -> FamilyRow {
    // Slugs shared by >= 2 members of THIS component (the label edge).
    let mut slug_counts: BTreeMap<String, usize> = BTreeMap::new();
    for id in ids {
        for s in &members[id].labels { *slug_counts.entry(s.clone()).or_insert(0) += 1; }
    }
    let mut shared: Vec<String> =
        slug_counts.iter().filter(|(_, c)| **c >= 2).map(|(s, _)| s.clone()).collect();
    shared.sort();
    let mut labels: Vec<String> = slug_counts.keys().cloned().collect();
    labels.sort();
    let has_revises = ids.iter().any(|id| members[id].revises.is_some());
    let (family, join) = if let Some(first) = shared.first() {
        (format!("feature:{}", first), "feature-label")
    } else if has_revises {
        // The root: a member whose revises target is absent OR names an id OUTSIDE
        // the population (the pinned JOIN_RULE arm). The smallest such id is the
        // lineage root.
        let root = ids.iter().copied()
            .filter(|id| match members[id].revises {
                None => true,
                Some(t) => !members.contains_key(&t),
            })
            .min()
            .unwrap_or(ids[0]);
        (format!("revises:#{}", root), "revises")
    } else {
        // No shared slug and no revises edge: a lone label (its own slug) or a
        // member carrying NEITHER edge (`unlinked:#<id>`).
        match ids.iter().flat_map(|id| members[id].labels.iter()).min() {
            Some(slug) => (format!("feature:{}", slug), "feature-label"),
            None => (format!("unlinked:#{}", ids[0]), "unlinked"),
        }
    };
    // Per-member figures.
    let mut sized = 0usize;
    let mut sp_total: u64 = 0;
    let mut min_ts: Option<i64> = None;
    let mut max_ts: Option<i64> = None;
    let mut intervals: Vec<(i64, i64)> = Vec::new();
    let mut sessions: BTreeSet<String> = BTreeSet::new();
    for &id in ids {
        let id_str = id.to_string();
        let evs: &[&ReadEvent] = by_issue.get(&id_str).map(|v| v.as_slice()).unwrap_or(&[]);
        let mut sp: Option<u64> = None;
        for e in evs {
            if let Some(ts) = parse_ts(&e.ts) {
                min_ts = Some(min_ts.map_or(ts, |m| m.min(ts)));
                max_ts = Some(max_ts.map_or(ts, |m| m.max(ts)));
            }
            if e.event_name == "audit.verdict" && e.outcome == "passed" {
                if let Some(v) = e.attributes.get("storyPoints") {
                    if let Some(p) = accepted_story_points(v, &id_str) { sp = Some(p); }
                }
            }
        }
        if let Some(p) = sp { sp_total += p; sized += 1; }
        // The completed `[phase.started planning, terminal]` interval, exactly as
        // `commands/health.rs` derives it.
        let planning_start = evs.iter()
            .filter(|e| e.event_name == "phase.started" && e.phase == "planning")
            .filter_map(|e| parse_ts(&e.ts)).min();
        let terminal = evs.iter().filter(|e| is_terminal_event(e)).filter_map(|e| parse_ts(&e.ts)).min();
        if let (Some(s), Some(d)) = (planning_start, terminal) {
            if d > s { intervals.push((s, d)); }
        }
        // The member's attributed sessions (exact session-id equality).
        if let Ok(dir) = dispatch_dir(id) {
            for r in token_inventory(&dir).attributed { sessions.insert(r.session); }
        }
    }
    // The wall-clock envelope: earliest first event -> latest last event, INCLUDING
    // awaiting-operator dwell and inter-slice gaps. A zero-length envelope (no
    // elapsed time observed) is UNMEASURED, never a fabricated 0.
    let wall_clock_hrs = match (min_ts, max_ts) {
        (Some(a), Some(b)) if b > a => Some((b - a) as f64 / 3600.0),
        _ => None,
    };
    let pipeline_active_hrs = PipelineActiveThroughput::from_intervals(&intervals).window_hrs;
    let tokens = compute_tokens(&sessions, export, sp_total);
    FamilyRow {
        family,
        join,
        labels,
        members: ids.iter().map(|i| i.to_string()).collect(),
        slices: ids.len(),
        sized_slices: sized,
        story_points_total: sp_total,
        wall_clock_hrs,
        pipeline_active_hrs,
        tokens,
        min_id: ids[0],
    }
}

/// Sum the export's per-session figures over the family's attributed sessions.
/// Exact session-id equality only; a figure with no matched row reads `absent`.
///
/// `pub(crate)` (widened by #3593 ST-1, the ONLY edit to this file): the per-spec
/// `tokens` row reuses this SAME token-sum rule over the spec's own attributed
/// sessions instead of duplicating it.
pub(crate) fn compute_tokens(
    sessions: &BTreeSet<String>,
    export: &Measured<TokenExport>,
    sp_total: u64,
) -> FamilyTokens {
    let mut matched: Vec<&TokenExportRow> = Vec::new();
    let mut sessions_matched = 0usize;
    if let Measured::Known(exp) = export {
        for s in sessions {
            if exp.rows.iter().any(|r| &r.session_id == s) { sessions_matched += 1; }
        }
        for r in &exp.rows {
            if sessions.contains(&r.session_id) { matched.push(r); }
        }
    }
    let state = if sessions_matched > 0 { "present" } else { "absent" };
    let input_tokens = sum_i64(matched.iter().filter_map(|r| r.input_tokens));
    let output_tokens = sum_i64(matched.iter().filter_map(|r| r.output_tokens));
    let reasoning_tokens = sum_i64(matched.iter().filter_map(|r| r.reasoning_tokens));
    let cost_usd = sum_f64(matched.iter().filter_map(|r| r.cost_usd));
    // `per_story_point` is measured IFF `state == present` AND all three sums are
    // non-null AND `story_points_total > 0` (Recipe 18's rule: output_billed =
    // output + reasoning, so the three sums ARE the token total).
    let per_story_point = match (state == "present", input_tokens, output_tokens, reasoning_tokens, sp_total) {
        (true, Some(i), Some(o), Some(r), sp) if sp > 0 => Some((i + o + r) as f64 / sp as f64),
        _ => None,
    };
    FamilyTokens {
        cost_usd,
        input_tokens,
        output_tokens,
        reasoning_tokens,
        per_story_point,
        rows_contributed: matched.len(),
        sessions_matched,
        state,
    }
}

fn sum_i64(values: impl Iterator<Item = i64>) -> Option<i64> {
    let mut any = false;
    let mut total: i64 = 0;
    for v in values { any = true; total += v; }
    if any { Some(total) } else { None }
}

fn sum_f64(values: impl Iterator<Item = f64>) -> Option<f64> {
    let mut any = false;
    let mut total: f64 = 0.0;
    for v in values { any = true; total += v; }
    if any { Some(total) } else { None }
}

/// The ONE terminal predicate (mirrors `commands/health.rs:29-31`): a spec is
/// terminal when it carries a `close-issue` event or a PASSING `audit.verdict`.
fn is_terminal_event(e: &ReadEvent) -> bool {
    e.event_name == "close-issue" || (e.event_name == "audit.verdict" && e.outcome == "passed")
}

/// The accepted-story-points rule (mirrors `commands/health.rs:329-333`): parse
/// the `storyPoints` attribute, accept `0 < n <= 100`, refuse `n == issue id`.
fn accepted_story_points(raw: &str, issue_id: &str) -> Option<u64> {
    let parsed = raw.parse::<u64>().ok()?;
    if parsed > 0 && parsed <= 100 && parsed.to_string() != *issue_id { Some(parsed) } else { None }
}

fn parse_ts(s: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|t| t.timestamp())
}

/// The bare `feature:*` slugs a `create-issue` recorded (comma-joined). Sorted and
/// de-duplicated, so a slug repeated within one member never counts as a SECOND
/// member sharing it.
fn parse_labels(raw: Option<&str>) -> Vec<String> {
    let mut labels: Vec<String> = raw
        .map(|s| s.split(',').map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();
    labels.sort();
    labels.dedup();
    labels
}

/// The parsed `revises` target: a decimal id, or `None` for the literal `none` /
/// an absent or non-numeric value.
fn parse_revises(raw: &str) -> Option<u32> {
    let t = raw.trim();
    if t.is_empty() || t == "none" { None } else { t.parse::<u32>().ok() }
}

fn uf_find(uf: &mut BTreeMap<u32, u32>, x: u32) -> u32 {
    let mut root = x;
    while uf[&root] != root { root = uf[&root]; }
    let mut cursor = x;
    while uf[&cursor] != root {
        let next = uf[&cursor];
        uf.insert(cursor, root);
        cursor = next;
    }
    root
}

fn uf_union(uf: &mut BTreeMap<u32, u32>, a: u32, b: u32) {
    let ra = uf_find(uf, a);
    let rb = uf_find(uf, b);
    if ra != rb {
        let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
        uf.insert(hi, lo);
    }
}


// ── The effects (IO) — owned by the APP layer, never a command module ────────
//
// A command module is a DISPATCHER (`test-scripts.ps1` pin A2-b): it must perform
// no effect, so it may not read a file. Both reads below live here, in the app
// layer that owns the record seam the rest of the crate uses, and the command
// module hands back only the already-read content / the parsed artifact.

/// Read the record's events (`.opencode/state/issues/*.jsonl`) into ONE vector —
/// the same seam `commands/health.rs` reads (`issue_logs_dir()` → `state_dir()` →
/// the `Workspace` port's root, with the `FREDO_MOCK_STORE` redirect). A missing
/// dir is an empty record, not an error; a torn line is normalised by
/// `parse_event_log`.
pub(crate) fn read_record_events() -> anyhow::Result<Vec<ReadEvent>> {
    let dir = issue_logs_dir()?;
    let mut all: Vec<ReadEvent> = Vec::new();
    if !dir.exists() {
        return Ok(all);
    }
    for entry in std::fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().map(|e| e == "jsonl").unwrap_or(false) {
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            all.extend(parse_event_log(&content));
        }
    }
    Ok(all)
}

/// Load the optional `--token-export` artifact, read **as given** (relative to the
/// process CWD, the `--body-file` rule) and parsed by [`parse_token_export`].
///
/// - no flag supplied, or the path is absent/unreadable → `Measured::Unknown(..)`
///   (tokens read `absent`, `population.token_export` reads `"absent"`, exit 0) —
///   "no artifact" is a valid state, never an error;
/// - the path reads but is not a bare JSON array → the parse REFUSES naming the
///   accepted shape (a supplied-but-wrong artifact is a caller error, and the
///   report does NOT print).
pub(crate) fn load_token_export(path: Option<&str>) -> anyhow::Result<Measured<TokenExport>> {
    let Some(p) = path else {
        return Ok(Measured::Unknown("no --token-export supplied".to_string()));
    };
    match std::fs::read_to_string(p) {
        Ok(raw) => Ok(Measured::Known(parse_token_export(&raw, p)?)),
        Err(e) => Ok(Measured::Unknown(format!("--token-export {}: {}", p, e))),
    }
}


// ── CLOSED unit tests ────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn evt(id: u32, name: &str, phase: &str, outcome: &str, ts: &str, attrs: &[(&str, &str)]) -> ReadEvent {
        ReadEvent {
            ts: ts.to_string(),
            event_name: name.to_string(),
            actor: "test".to_string(),
            phase: phase.to_string(),
            outcome: outcome.to_string(),
            message: String::new(),
            entity: Some(EntityRef { issue_id: Some(id.to_string()) }),
            attributes: attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        }
    }

    /// A population member: `create-issue` (+ `phase.started planning`), so a
    /// member is a spec and a completed interval can be derived.
    fn spec(id: u32, ts: &str, attrs: &[(&str, &str)]) -> Vec<ReadEvent> {
        vec![
            evt(id, "create-issue", "backlog", "success", ts, attrs),
            evt(id, "phase.started", "planning", "success", ts, &[]),
        ]
    }

    fn run(events: &[ReadEvent], scope: FamilyScope) -> FamilyRollup {
        let export = Measured::Unknown("no --token-export supplied".to_string());
        family_rollup(FamilyInput { events, export: &export, scope })
    }

    fn key_of<'a>(roll: &'a FamilyRollup, issue: u32) -> &'a FamilyRow {
        roll.family_of(issue).expect("family row for issue")
    }

    // ── the join & precedence ──

    #[test]
    fn shared_slug_beats_revises_and_is_lexicographically_first() {
        let mut events = Vec::new();
        events.extend(spec(900010, "2026-01-01T00:00:00Z", &[("revises", "none"), ("featureLabels", "zulu,alfa")]));
        events.extend(spec(900011, "2026-01-01T01:00:00Z", &[("revises", "none"), ("featureLabels", "alfa,zulu")]));
        events.extend(spec(900012, "2026-01-01T02:00:00Z", &[("revises", "900010")]));
        let roll = run(&events, FamilyScope::All);
        assert_eq!(roll.rows.len(), 1, "the three members form ONE family");
        let row = key_of(&roll, 900012);
        assert_eq!(row.family, "feature:alfa", "the lexicographically-first SHARED slug wins over revises");
        assert_eq!(row.join, "feature-label");
        assert_eq!(row.members, vec!["900010", "900011", "900012"]);
        assert_eq!(row.labels, vec!["alfa", "zulu"]);
    }

    #[test]
    fn revises_chain_is_transitive_and_keys_its_root() {
        let mut events = Vec::new();
        events.extend(spec(900001, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        events.extend(spec(900002, "2026-01-01T01:00:00Z", &[("revises", "900001")]));
        events.extend(spec(900003, "2026-01-01T02:00:00Z", &[("revises", "900002")]));
        let roll = run(&events, FamilyScope::All);
        assert_eq!(roll.rows.len(), 1);
        let row = key_of(&roll, 900003);
        assert_eq!(row.family, "revises:#900001");
        assert_eq!(row.join, "revises");
        assert_eq!(row.members, vec!["900001", "900002", "900003"]);
    }

    #[test]
    fn dangling_parent_is_its_own_root_with_join_revises() {
        // 900050's only revises edge names 900099, which has no create-issue.
        let events = spec(900050, "2026-01-01T00:00:00Z", &[("revises", "900099")]);
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900050);
        assert_eq!(row.family, "revises:#900050", "a dangling revises edge makes the member its own root");
        assert_eq!(row.join, "revises");
        assert_eq!(row.members, vec!["900050"]);
        assert!(roll.rows.iter().all(|r| !r.members.iter().any(|m| m == "900099")), "a dangling id is never merged");
    }

    #[test]
    fn dangling_ref_is_surfaced_in_the_population_block() {
        let events = spec(900050, "2026-01-01T00:00:00Z", &[("revises", "900099")]);
        let roll = run(&events, FamilyScope::All);
        assert_eq!(roll.pop.dangling_refs, 1);
        assert_eq!(roll.json()["population"]["dangling_refs"], serde_json::json!(1));
    }

    #[test]
    fn neither_edge_keys_unlinked_and_two_unlinked_are_two_rows() {
        let mut events = Vec::new();
        events.extend(spec(900060, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        events.extend(spec(900061, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        let roll = run(&events, FamilyScope::All);
        assert_eq!(roll.rows.len(), 2, "two unlinked specs are never merged");
        assert_eq!(key_of(&roll, 900060).family, "unlinked:#900060");
        assert_eq!(key_of(&roll, 900060).join, "unlinked");
        assert_eq!(key_of(&roll, 900061).family, "unlinked:#900061");
    }

    #[test]
    fn lone_label_keys_its_own_slug() {
        let events = spec(900070, "2026-01-01T00:00:00Z", &[("revises", "none"), ("featureLabels", "solo")]);
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900070);
        assert_eq!(row.family, "feature:solo");
        assert_eq!(row.join, "feature-label");
        assert_eq!(row.labels, vec!["solo"]);
    }

    // ── the wall-clock envelope & the pipeline-active union ──

    #[test]
    fn wall_clock_is_the_min_first_to_max_last_envelope() {
        let mut events = Vec::new();
        events.extend(spec(900001, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        events.push(evt(900001, "phase.started", "testing", "success", "2026-01-01T01:00:00Z", &[]));
        events.extend(spec(900002, "2026-01-01T03:00:00Z", &[("revises", "900001")]));
        events.push(evt(900002, "phase.started", "testing", "success", "2026-01-01T05:00:00Z", &[]));
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900002);
        // 00:00 -> 05:00 = 5h (INCLUDING the 2h gap between the slices).
        assert_eq!(row.wall_clock_hrs, Some(5.0));
        assert_eq!(row.json()["wall_clock_state"], serde_json::json!("present"));
    }

    #[test]
    fn overlapping_member_intervals_are_unioned() {
        let mut events = Vec::new();
        // 900001: planning 00:00 -> terminal 04:00 (4h)
        events.extend(spec(900001, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        events.push(evt(900001, "audit.verdict", "audit", "passed", "2026-01-01T04:00:00Z", &[("storyPoints", "3")]));
        // 900002 revises 900001: planning 02:00 -> terminal 06:00 (4h), overlapping the first by 2h.
        events.extend(spec(900002, "2026-01-01T02:00:00Z", &[("revises", "900001")]));
        events.push(evt(900002, "audit.verdict", "audit", "passed", "2026-01-01T06:00:00Z", &[("storyPoints", "2")]));
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900002);
        // Union 00:00 -> 06:00 = 6h (NOT 8h: the overlap is counted once).
        assert_eq!(row.pipeline_active_hrs, Some(6.0));
        assert_eq!(row.story_points_total, 5);
        assert_eq!(row.sized_slices, 2);
    }

    #[test]
    fn an_uncompleted_member_leaves_pipeline_active_unmeasured() {
        let events = spec(900080, "2026-01-01T00:00:00Z", &[("revises", "none")]);
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900080);
        assert_eq!(row.pipeline_active_hrs, None);
        assert_eq!(row.json()["pipeline_active_state"], serde_json::json!("unestablished"));
        assert_eq!(row.json()["pipeline_active_hrs"], serde_json::Value::Null);
    }

    // ── the export's arms ──

    #[test]
    fn absent_export_reads_absent_and_the_counts_still_print() {
        let events = spec(900090, "2026-01-01T00:00:00Z", &[("revises", "none")]);
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900090);
        assert_eq!(row.tokens.state, "absent");
        assert_eq!(row.tokens.input_tokens, None);
        assert_eq!(row.tokens.output_tokens, None);
        assert_eq!(row.tokens.reasoning_tokens, None);
        assert_eq!(row.tokens.cost_usd, None);
        assert_eq!(row.tokens.per_story_point, None);
        assert_eq!(row.tokens.rows_contributed, 0);
        let j = roll.json();
        assert_eq!(j["population"]["token_export"], serde_json::json!("absent"));
        assert_eq!(j["population"]["slices"], serde_json::json!(1));
        // The human lines still print a non-token figure.
        let lines = roll.human_lines();
        assert!(lines.iter().any(|l| l.starts_with("Population:")));
        assert!(lines.iter().any(|l| l.contains("wall-clock:")), "wall-clock prints even with no export");
    }

    #[test]
    fn export_row_without_a_session_id_is_counted_not_dropped() {
        let raw = r#"[{"session_id":"sess-a","input_tokens":10},{"input_tokens":99},{"session_id":"  "}]"#;
        let exp = parse_token_export(raw, "x.json").expect("a bare array parses");
        assert_eq!(exp.rows.len(), 1);
        assert_eq!(exp.rows[0].session_id, "sess-a");
        assert_eq!(exp.rows[0].input_tokens, Some(10));
        assert_eq!(exp.unreadable, 2);
    }

    #[test]
    fn export_object_root_is_refused_naming_the_shape() {
        let err = parse_token_export(r#"{"rows":[]}"#, "x.json").unwrap_err().to_string();
        assert!(err.contains("bare JSON array"), "refusal names the accepted shape: {}", err);
    }

    #[test]
    fn export_optional_keys_absent_are_none_never_zero() {
        let raw = r#"[{"session_id":"s","input_tokens":null,"cost_usd":"1.50"}]"#;
        let exp = parse_token_export(raw, "x.json").unwrap();
        assert_eq!(exp.rows[0].input_tokens, None);
        assert_eq!(exp.rows[0].cost_usd, Some(1.5));
    }

    // ── the story-point refusals ──

    #[test]
    fn story_points_refusals_match_health() {
        assert_eq!(accepted_story_points("5", "1"), Some(5));
        assert_eq!(accepted_story_points("0", "1"), None, "zero is refused");
        assert_eq!(accepted_story_points("101", "1"), None, "over 100 is refused");
        assert_eq!(accepted_story_points("1234", "1234"), None, "a size equal to the issue id is corrupt");
        assert_eq!(accepted_story_points("abc", "1"), None);
    }

    #[test]
    fn a_corrupt_story_point_is_refused_from_the_family_total() {
        let mut events = Vec::new();
        events.extend(spec(9001234, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        // A size equal to the issue id (the #2842 corrupt shape) must NOT count.
        events.push(evt(9001234, "audit.verdict", "audit", "passed", "2026-01-01T01:00:00Z", &[("storyPoints", "9001234")]));
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 9001234);
        assert_eq!(row.story_points_total, 0);
        assert_eq!(row.sized_slices, 0);
    }

    // ── the scope & the JSON key set ──

    #[test]
    fn scope_issue_keeps_only_the_one_family() {
        let mut events = Vec::new();
        events.extend(spec(900001, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        events.extend(spec(900002, "2026-01-01T00:00:00Z", &[("revises", "900001")]));
        events.extend(spec(900060, "2026-01-01T00:00:00Z", &[("revises", "none")]));
        let all = run(&events, FamilyScope::All);
        assert_eq!(all.rows.len(), 2);
        let scoped = run(&events, FamilyScope::Issue(900002));
        assert_eq!(scoped.rows.len(), 1);
        assert_eq!(scoped.family_of(900002).unwrap().family, "revises:#900001");
        assert!(scoped.family_of(900060).is_none(), "an out-of-scope spec is not in the scoped rollup");
        assert_eq!(scoped.json()["population"]["family_rows"], serde_json::json!(1));
    }

    #[test]
    fn row_key_set_is_the_published_thirteen() {
        let events = spec(900100, "2026-01-01T00:00:00Z", &[("revises", "none")]);
        let roll = run(&events, FamilyScope::All);
        let row = key_of(&roll, 900100).json();
        let mut keys: Vec<&str> = row.as_object().unwrap().keys().map(String::as_str).collect();
        keys.sort();
        assert_eq!(keys, vec![
            "family", "join", "labels", "members", "pipeline_active_hrs", "pipeline_active_state",
            "sized_slices", "slices", "story_points_provenance", "story_points_total", "tokens",
            "wall_clock_hrs", "wall_clock_state",
        ]);
        let mut tkeys: Vec<&str> = row["tokens"].as_object().unwrap().keys().map(String::as_str).collect();
        tkeys.sort();
        assert_eq!(tkeys, vec![
            "cost_usd", "input_tokens", "output_tokens", "per_story_point", "reasoning_tokens",
            "rows_contributed", "sessions_matched", "state",
        ]);
    }
}

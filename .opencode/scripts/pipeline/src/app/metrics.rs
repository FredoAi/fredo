//! The metric event log (append-only) and the per-issue / aggregate metrics
//! readers that compose it.

use crate::prelude::*;


/// The ONE derivation of a spec's `metrics --issue` figures (#3593 ST-1).
///
/// Every field is the figure `metrics --issue <N> --json` emits, so the
/// `## Final Status` per-spec KPI table (`app::final_kpi`, which reads this SAME
/// value) cannot drift from the verb: ONE app-layer call, ONE derivation — the
/// table equals `metrics --issue` **by construction**, never by two
/// implementations staying in lockstep. The field names match the emitted JSON
/// keys; `transitions` carries the raw list (its rendered cell is the list's
/// LENGTH — `metrics --issue` emits the array).
pub(crate) struct IssueKpis {
    pub(crate) issue: u32,
    pub(crate) events: usize,
    pub(crate) phase_durations_min: BTreeMap<String, f64>,
    pub(crate) rework_loops: usize,
    pub(crate) blocked_count: usize,
    pub(crate) failures: usize,
    pub(crate) round: u32,
    pub(crate) rework_root_causes: BTreeMap<String, usize>,
    pub(crate) ad_hoc_scripts: usize,
    pub(crate) transitions: Vec<String>,
}


/// Compute the nine-value per-issue aggregation ONCE — the loop moved VERBATIM out
/// of `commands::metrics::metrics_per_issue`'s inline block so that verb's JSON +
/// human renderings AND `app::final_kpi`'s per-spec table all consume the SAME
/// value (AC1). The emitted shapes are unchanged: the `--json` key set, the
/// `metrics --all` keys and the human `metrics` text are byte-identical, because
/// this only moves WHERE the numbers are computed.
pub(crate) fn issue_kpis(issue: u32) -> IssueKpis {
    let events = read_issue_events(issue);
    let mut phase_starts: BTreeMap<String, i64> = BTreeMap::new();
    let mut phase_completes: BTreeMap<String, i64> = BTreeMap::new();
    let mut rework = 0usize;
    let mut blocked = 0usize;
    let mut failures = 0usize;
    let mut transitions: Vec<String> = Vec::new();
    for e in &events {
        let ts = chrono::DateTime::parse_from_rfc3339(&e.ts).map(|t| t.timestamp()).unwrap_or(0);
        match e.event_name.as_str() {
            "phase.started" => { phase_starts.entry(e.phase.clone()).or_insert(ts); }
            "phase.completed" => { phase_completes.insert(e.phase.clone(), ts); }
            "transition" => {
                transitions.push(e.message.clone());
                if is_rework(e) { rework += 1; }
            }
            "block" => blocked += 1,
            _ => {}
        }
        if e.outcome == "blocked" { blocked += 1; }
        if e.outcome == "failure" { failures += 1; }
    }
    let mut durations: BTreeMap<String, f64> = BTreeMap::new();
    for (p, s) in &phase_starts {
        if let Some(en) = phase_completes.get(p) {
            durations.insert(p.clone(), (en - s) as f64 / 60.0);
        }
    }
    // G4 retrospective fields: per-spec rework-cause mix + ad-hoc script load.
    let mut rework_causes: BTreeMap<String, usize> = BTreeMap::new();
    let mut adhoc = 0usize;
    for e in &events {
        if e.event_name == "rework.rootcause" {
            if let Some(rc) = e.attributes.get("rootCause") {
                *rework_causes.entry(rc.clone()).or_insert(0) += 1;
            }
        }
        if e.event_name == "ad-hoc-scripts" {
            if let Some(c) = e.attributes.get("count").and_then(|c| c.parse::<usize>().ok()) {
                adhoc = adhoc.max(c);
            }
        }
    }
    let (current_round, _) = retry_state(issue);
    IssueKpis {
        issue,
        events: events.len(),
        phase_durations_min: durations,
        rework_loops: rework,
        blocked_count: blocked,
        failures,
        round: current_round,
        rework_root_causes: rework_causes,
        ad_hoc_scripts: adhoc,
        transitions,
    }
}


/// Deterministically inventory the ad-hoc scripts an agent improvised under the
/// issue's scratch directory (the #3077 lesson: the tester wrote throwaway
/// `e2e/*.ps1` scripts and nothing ever surfaced them for promotion into the
/// tooling library).
///
/// Walks `.opencode/tmp/<issue>/**` and returns repo-relative, forward-slashed,
/// sorted paths of every `*.ps1` / `*.js` / `*.ts` file (`node_modules` is not
/// descended into — an improvised script may have installed one). Deterministic
/// and best-effort: a missing or unreadable directory/entry yields an empty list,
/// never an error, and surface never blocks a transition or a close.
pub(crate) fn adhoc_scripts(issue: u32) -> Vec<String> {
    let root = match project_root() {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };
    let mut out: Vec<String> = Vec::new();
    let mut stack: Vec<PathBuf> = vec![root.join(".opencode").join("tmp").join(issue.to_string())];
    while let Some(dir) = stack.pop() {
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(_) => continue,
        };
        for entry in entries.flatten() {
            let file_type = match entry.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            let path = entry.path();
            if file_type.is_dir() {
                if entry.file_name().to_string_lossy().eq_ignore_ascii_case("node_modules") {
                    continue;
                }
                stack.push(path);
            } else if file_type.is_file() {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(ext.as_str(), "ps1" | "js" | "ts") {
                    if let Ok(rel) = path.strip_prefix(&root) {
                        out.push(rel.to_string_lossy().replace('\\', "/"));
                    }
                }
            }
        }
    }
    out.sort();
    out.dedup();
    out
}


/// Print + record the ad-hoc-script inventory for an issue. Prints the list (or a
/// `none` line) and appends an additive `ad-hoc-scripts` event carrying `count` and
/// the comma-joined `scripts` paths so the Orchestrator can route recurring ones to
/// the Toolsmith. Every failure is swallowed — surfacing is instrumentation, never a
/// gate.
pub(crate) fn surface_adhoc_scripts(issue: u32, actor: &str, phase: &str) {
    let scripts = adhoc_scripts(issue);
    if scripts.is_empty() {
        println!("AD-HOC SCRIPTS: none under .opencode/tmp/{}/ (no .ps1/.js/.ts to promote)", issue);
    } else {
        println!("AD-HOC SCRIPTS ({}): {}", scripts.len(), scripts.join(", "));
    }
    // G5: the inventory is surfaced at cleanup AND again at close; record it ONCE
    // per issue — a second event double-counted every ad-hoc script in the metrics.
    if read_issue_events(issue).iter().any(|e| e.event_name == "ad-hoc-scripts") {
        return;
    }
    let count = scripts.len().to_string();
    let paths = scripts.join(",");
    let message = format!("{} ad-hoc script(s) under .opencode/tmp/{}", scripts.len(), issue);
    let _ = append_event_attrs(
        issue,
        "ad-hoc-scripts",
        actor,
        phase,
        "success",
        &message,
        &[("count", count.as_str()), ("scripts", paths.as_str())],
    );
}


/// The machine-computed `## Ad-hoc Scripts` block for the `## Final Status`
/// comment: the deterministic closing inventory so a recurring improvised script is
/// visible at the end of the run (#3077) instead of vanishing with the scratch dir.
pub(crate) fn final_adhoc_text(issue: u32) -> String {
    let scripts = adhoc_scripts(issue);
    if scripts.is_empty() {
        return format!(
            "None — no `.ps1` / `.js` / `.ts` scripts under `.opencode/tmp/{}/`.",
            issue
        );
    }
    let mut text = format!(
        "{} ad-hoc script(s) under `.opencode/tmp/{}/` — promote recurring ones to the toolsmith's tooling library:\n",
        scripts.len(),
        issue
    );
    for s in &scripts {
        text.push_str(&format!("\n- `{}`", s));
    }
    text
}


// ── Metric event log (per-issue JSONL) ───────────────────────────────────────

pub(crate) fn project_root() -> anyhow::Result<PathBuf> {
    ports().ws.root()
}


/// The ROOT of the machine's append-only record (`.opencode/state/`).
///
/// **Why this is not just `project_root()`.** The record root is the one artefact
/// every guard reads, and the offline harness (`test-scripts.ps1`) drives the machine
/// hundreds of times per run using SYNTHETIC issue numbers — so a harness that writes
/// the live record pollutes the very evidence a live round is judged on. That is not
/// hypothetical: the harness defaulted to issue `633` and accumulated 5,869 lines of
/// fixture events inside `.opencode/state/issues/633.jsonl`, beside the real specs.
///
/// **The composite failure that makes this a correctness bug, not hygiene.** The
/// harness writes fixtures with FIXED `event_id`s (`t1`/`t2`/`v2`) and FIXED
/// timestamps (`2026-08-10T00:00:00`). `check_log_integrity` validates duplicate ids
/// and out-of-order timestamps ACROSS THE TREE, so harness fixtures make it report
/// `TAMPER DETECTED` against an untampered record — and two harness runs at once make
/// it report tamper by construction. `verify` is principle-6 gate 3; a gate whose
/// failure is indistinguishable from fixture noise is not a gate.
///
/// **ONE resolution, every consumer.** `FREDO_MOCK_STORE` already redirects `gh`/`git`
/// for the offline harness; it now redirects the RECORD ROOT too, so one env var names
/// one root and no path builder can opt out. Every reader and writer of the record
/// (`event_log_path`, `check_log_integrity`, the aggregate metrics/health/improvement
/// scans, the script-error log, the root lease, the env leases) resolves THROUGH this
/// function — a single `project_root().join(".opencode/state")` left inline would be a
/// second anchor that silently escapes the redirect, which is exactly the defect.
///
/// **Direction is unchanged for a live run:** with no `FREDO_MOCK_STORE` set this is
/// `project_root()/.opencode/state` — byte-identical to the previous behaviour.
pub(crate) fn state_dir() -> anyhow::Result<PathBuf> {
    if let Ok(root) = std::env::var("FREDO_MOCK_STORE") {
        let root = root.trim();
        if !root.is_empty() {
            // The harness store already holds the mock `gh`/`git` files; the record
            // lives in a `state/` subdir so a fixture sweep of the store cannot
            // mistake the record for a gh artefact (or vice versa).
            return Ok(PathBuf::from(root).join("state"));
        }
    }
    Ok(project_root()?.join(".opencode").join("state"))
}


/// The per-issue event-log DIRECTORY (`<state_dir>/issues`).
pub(crate) fn issue_logs_dir() -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("issues"))
}


pub(crate) fn event_log_path(issue: u32) -> anyhow::Result<PathBuf> {
    let dir = issue_logs_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join(format!("{}.jsonl", issue)))
}


#[derive(Serialize)]
pub(crate) struct MetricEvent {
    pub(crate) ts: String,
    pub(crate) event_id: String,
    pub(crate) event_name: String,
    pub(crate) actor: String,
    pub(crate) entity: HashMap<String, String>,
    pub(crate) phase: String,
    pub(crate) outcome: String,
    pub(crate) attempt: u32,
    pub(crate) correlation_id: String,
    pub(crate) attributes: HashMap<String, String>,
    pub(crate) message: String,
}


pub(crate) fn append_event(
    issue: u32,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
) -> anyhow::Result<()> {
    append_event_attrs(issue, event_name, actor, phase, outcome, message, &[])
}


/// Append an event with structured `attributes` (e.g. `[("from", "intake"), ("to", "triage")]`).
///
/// Every line this writer produces ALSO carries `fredo.pipeline.build` (AC-1): the
/// identity of the build that emitted it, read from the value `build.rs` embedded
/// at compile time. The attribute is additive — a reader that does not know the
/// key is unaffected — and the emit path performs no spawn, no file read and no
/// per-event resolution (AC-2).
pub(crate) fn append_event_attrs(
    issue: u32,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    let mut entity = HashMap::new();
    entity.insert("issueId".into(), issue.to_string());
    let mut attributes: HashMap<String, String> = attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    // AC-1's stamp. Inserted AFTER the caller's attributes so the embedded value is
    // authoritative even if a caller ever passes the same key.
    attributes.insert(IDENTITY_KEY.to_string(), embedded().to_string());
    // Retry ordinal: how many times this event_name has fired for this issue before.
    let attempt = read_issue_events(issue)
        .iter()
        .filter(|e| e.event_name == event_name)
        .count() as u32
        + 1;

    let event = MetricEvent {
        ts: ports().clock.now_rfc3339(),
        event_id: uuid::Uuid::new_v4().to_string(),
        event_name: event_name.into(),
        actor: actor.into(),
        entity,
        phase: phase.into(),
        outcome: outcome.into(),
        attempt,
        correlation_id: format!("issue-{}", issue),
        attributes,
        message: message.into(),
    };
    let line = serde_json::to_string(&event)?;
    // Validate-on-append (G5): never write a line the reader cannot parse back.
    serde_json::from_str::<serde_json::Value>(&line)
        .map_err(|e| anyhow::anyhow!("refusing to append an unparseable event line: {}", e))?;
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(event_log_path(issue)?)?;
    // Single-buffer append: `writeln!` here issues TWO write syscalls (content,
    // then `\n`). Two concurrent invocations racing that (observed #2745: the
    // tester's upload-evidence retry burst at 23:26:07 interleaved attempts 6-8)
    // tore two complete events onto one physical line with no newline between
    // them. Writing the record + newline in ONE `write_all` makes a concurrent
    // append land only as a complete record; if a torn line still appears,
    // readers normalize it via `split_torn_line` (see `parse_event_log`).
    f.write_all(format!("{}\n", line).as_bytes())?;
    Ok(())
}


// ── Actions (single writer to GitHub) ────────────────────────────────────────

/// **The MACHINE landing ledger** — `<state>/machine-landings.jsonl`.
///
/// Why not a per-issue log. A machine change belongs to NO issue, so `land-machine-pr`
/// used to fall back to issue `0`. That is a fixture id: `is_fixture_issue` declares
/// `0` and `633` as harness fixtures (G1), and `.opencode/state/issues/0.jsonl` is the
/// harness's own scratch store (G-540), which a validation run writes to and sweeps.
/// A REAL landing record written there is evidence living inside a store its owner
/// treats as disposable — the next harness run can erase it, and `--action verify`
/// would then truthfully report a clean log that is missing a landing. G-540's class
/// in the opposite direction.
///
/// So machine landings get their own append-only file in the same STATE directory,
/// carrying the SAME line shape as an issue event (`eventId`/`ts`/`eventName`/…), so
/// every reader and the integrity scan parse it unchanged. `check_log_integrity`
/// scans it EXPLICITLY (it scans `issues/*.jsonl` + `script-errors.jsonl`, so a new
/// file is NOT covered by iterating the issues dir — that was measured, not assumed).
pub(crate) fn machine_log_path() -> anyhow::Result<PathBuf> {
    Ok(state_dir()?.join("machine-landings.jsonl"))
}


/// Append one machine-landing event. Mirrors `append_event_attrs` byte-for-byte in
/// LINE SHAPE and reuses its validate-on-append rule; only the destination differs.
///
/// The stamp is the SAME key and the SAME value as the per-issue writer's (AC-1):
/// one binary emits events carrying one identity, whichever log they land in.
pub(crate) fn append_machine_event(
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    let mut entity = HashMap::new();
    // The machine is not a spec: the entity names the ledger, never an issue id, so a
    // reader cannot mistake a landing for a spec's event and no per-issue aggregate
    // can attribute it to #0.
    entity.insert("entityType".to_string(), "machine".to_string());
    let mut attributes: HashMap<String, String> = attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    attributes.insert(IDENTITY_KEY.to_string(), embedded().to_string());
    let attempt = read_machine_events().iter().filter(|e| e.event_name == event_name).count() as u32 + 1;
    let event = MetricEvent {
        ts: ports().clock.now_rfc3339(),
        event_id: uuid::Uuid::new_v4().to_string(),
        event_name: event_name.into(),
        actor: actor.into(),
        entity,
        phase: phase.into(),
        outcome: outcome.into(),
        attempt,
        correlation_id: "machine-landing".into(),
        attributes,
        message: message.into(),
    };
    let line = serde_json::to_string(&event)?;
    serde_json::from_str::<serde_json::Value>(&line)
        .map_err(|e| anyhow::anyhow!("refusing to append an unparseable machine event line: {}", e))?;
    use std::io::Write;
    let path = machine_log_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&path)?;
    f.write_all(format!("{}\n", line).as_bytes())?;
    Ok(())
}


/// Every event in the machine ledger (read-only; `[]` when the file is absent).
pub(crate) fn read_machine_events() -> Vec<ReadEvent> {
    let Ok(path) = machine_log_path() else { return Vec::new() };
    match std::fs::read_to_string(&path) {
        Ok(content) => parse_event_log(&content),
        Err(_) => Vec::new(),
    }
}


/// True when the issue is readable. Real `gh` exits non-zero for a missing issue;
/// the offline mock always resolves an unknown number, so this is a best-effort
/// guard (it still blocks a clearly invalid target like an unreadable reference).
pub(crate) fn issue_exists(issue: u32) -> bool {
    run_gh(&["issue", "view", &issue.to_string(), "--json", "number"]).is_ok()
}


// ── Fold-in: pipeline-metrics ─────────────────────────────────────────────────

#[derive(Deserialize)]
pub(crate) struct ReadEvent {
    pub(crate) ts: String,
    pub(crate) event_name: String,
    pub(crate) actor: String,
    pub(crate) phase: String,
    pub(crate) outcome: String,
    #[serde(default)]
    pub(crate) message: String,
    pub(crate) entity: Option<EntityRef>,
    #[serde(default)]
    pub(crate) attributes: std::collections::HashMap<String, String>,
}


#[derive(Deserialize)]
pub(crate) struct EntityRef {
    #[serde(rename = "issueId")]
    pub(crate) issue_id: Option<String>,
}


pub(crate) fn read_issue_events(issue: u32) -> Vec<ReadEvent> {
    let path = event_log_path(issue).unwrap_or_default();
    let content = std::fs::read_to_string(&path).unwrap_or_default();
    parse_event_log(&content)
}


/// Parse a JSONL event log, normalizing torn appends. A torn line (two complete
/// JSON objects concatenated on one physical line with no newline between them)
/// is a writer race the appenders could previously produce (`writeln!` = two
/// syscalls; two concurrent invocations interleaved them — observed #2745). The
/// record is append-only and must never be rewritten, so readers split such a
/// line at read time instead: each fragment is its own event, in append order.
pub(crate) fn parse_event_log(content: &str) -> Vec<ReadEvent> {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    content.lines()
        .filter(|l| l.trim_start().starts_with('{'))
        .flat_map(|l| split_torn_json(l))
        .filter_map(|l| serde_json::from_str::<ReadEvent>(&l).ok())
        .collect()
}


/// Split a physical log line into its individual JSON-object fragments. A normal
/// line yields itself; a torn line like `{...}{...}` yields both objects.
/// Fragments are found by scanning for object boundaries at brace depth 0, so a
/// `}{` inside a string value is not a boundary. Returns the whole line when no
/// boundary is found (the line is either a single record or genuinely corrupt —
/// the caller's JSON parse decides).
pub(crate) fn split_torn_json(line: &str) -> Vec<String> {
    let mut fragments: Vec<String> = Vec::new();
    let bytes = line.as_bytes();
    let mut depth: i32 = 0;
    let mut in_string = false;
    let mut escaped = false;
    let mut start = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        let b = bytes[i];
        if in_string {
            if escaped { escaped = false; }
            else if b == b'\\' { escaped = true; }
            else if b == b'"' { in_string = false; }
        } else {
            match b {
                b'{' => depth += 1,
                b'}' => {
                    depth -= 1;
                    if depth == 0 && i + 1 < bytes.len() {
                        // End of one object with more content after it: emit it
                        // and start the next fragment right after the closing brace.
                        fragments.push(line[start..=i].to_string());
                        start = i + 1;
                    }
                }
                b'"' => in_string = true,
                _ => {}
            }
        }
        i += 1;
    }
    if fragments.is_empty() {
        vec![line.to_string()]
    } else {
        // Trailing content after the last boundary (should be empty for a clean
        // torn append, but keep any remainder so the JSON parse can flag it).
        if start < line.len() {
            fragments.push(line[start..].to_string());
        }
        fragments
    }
}

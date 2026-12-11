//! `tokens` (Spec #3361) — the READ-ONLY join + bucket skeleton for token
//! attribution.
//!
//! The maintainer's question is "which spec, agent role and phase consumed the tokens
//! a run spent?" The two halves of that join live in different places: the dispatch
//! record (`.opencode/tmp/<issue>/dispatch-<role>.json`) names the SESSION a role was
//! dispatched into, and `telemetry_spans` carries the usage attributes for that
//! session. This module renders the MACHINE half — the buckets and a paste-ready
//! `dispatch_join(session_id, role, phase)` fragment — and the summing read is
//! Recipe 18 in `.opencode/skills/telemetry-query/SKILL.md`.
//!
//! **The machine stays dependency-free** (no PostgreSQL client, no `psql` spawn), so
//! this read has NO store access. Consequences, stated so no reading is mistaken for a
//! measurement:
//!   - every token figure it cannot read prints the literal `absent` — NEVER `0` (the
//!     plugin omits a zero token count, so `0` and "no usage attribute" are the same
//!     bytes; a `0` here would be a fabricated reading);
//!   - it prints NO token total (the sums are Recipe 18's, and a second derivation
//!     would be the duplicate the issue forbids) — the `total:` line is always
//!     `absent`;
//!   - it writes NOTHING: no event append, no file creation, no `gh`/`current_phase`
//!     call. `--issue N` resolves `.opencode/tmp/<N>/` ONLY, so a scratch issue is
//!     drivable without a real GitHub issue or an event log.
//!
//! **The bucket classification (frozen by the plan; never widened here):**
//!
//! - `attributed` — the record's `session` is an id; one row per (role, phase).
//! - `unattributed` — the record's `session` is the sentinel `unattributed`
//!   (`reason=declared`) or the read-side literal `legacy` (`reason=legacy`, a record
//!   that predates the field). Surfaced, never assigned by inference, never dropped.
//! - `pending` — the record was written and never settled. A real third state: it must
//!   never read as attributed OR as unattributed.
//! - `unreadable` — a record on disk that did not parse. COUNTED and named by role,
//!   never dropped by `.ok()?`.
//!
//! A named absence is a READING, not a failure — but it must be NAMED, which is why the
//! `unattributed` rows always carry their `reason` and the unreadable records are
//! counted with the roles that failed to parse.

use crate::prelude::*;


/// One record's join-relevant identity, as read from its dispatch record.
pub(crate) struct TokenBucketRow {
    pub(crate) role: String,
    pub(crate) phase: String,
    pub(crate) session: String,
}


/// The four buckets a spec's dispatch records resolve into, plus the coverage count.
#[derive(Default)]
pub(crate) struct TokenInventory {
    pub(crate) attributed: Vec<TokenBucketRow>,
    pub(crate) unattributed_declared: Vec<TokenBucketRow>,
    pub(crate) unattributed_legacy: Vec<TokenBucketRow>,
    pub(crate) pending: Vec<TokenBucketRow>,
    /// Roles whose record exists but did not parse (the `unreadable: N (roles…)` line).
    pub(crate) unreadable: Vec<String>,
    /// Every `dispatch-*.json` file seen in the directory, parseable or not.
    pub(crate) record_files: usize,
}


impl TokenInventory {
    fn sort(&mut self) {
        let key = |r: &TokenBucketRow| (r.role.clone(), r.phase.clone());
        self.attributed.sort_by_key(key);
        self.unattributed_declared.sort_by_key(key);
        self.unattributed_legacy.sort_by_key(key);
        self.pending.sort_by_key(key);
        self.unreadable.sort();
        self.unreadable.dedup();
    }

    fn unattributed(&self) -> Vec<(&TokenBucketRow, &'static str)> {
        let mut out: Vec<(&TokenBucketRow, &'static str)> = self
            .unattributed_declared
            .iter()
            .map(|r| (r, "declared"))
            .chain(self.unattributed_legacy.iter().map(|r| (r, "legacy")))
            .collect();
        out.sort_by(|a, b| (a.0.role.clone(), a.0.phase.clone()).cmp(&(b.0.role.clone(), b.0.phase.clone())));
        out
    }
}


/// Read one scratch dir's dispatch records into buckets. A MISSING directory yields an
/// empty inventory (the caller prints the named `no dispatch records` line); an
/// unparseable record is counted, never dropped.
pub(crate) fn token_inventory(dir: &Path) -> TokenInventory {
    let mut inv = TokenInventory::default();
    let Ok(entries) = std::fs::read_dir(dir) else { return inv };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(role) = name
            .strip_prefix("dispatch-")
            .and_then(|r| r.strip_suffix(".json"))
        else {
            continue;
        };
        if role.starts_with("superseded-") {
            continue;
        }
        inv.record_files += 1;
        let parsed = std::fs::read_to_string(entry.path())
            .ok()
            .and_then(|raw| serde_json::from_str::<DispatchRecord>(&raw).ok());
        match parsed {
            Some(rec) => {
                let phase = if rec.phase.is_empty() { "unknown".to_string() } else { rec.phase.clone() };
                let row = TokenBucketRow { role: rec.role.clone(), phase, session: rec.session.clone() };
                // The frozen classification. An empty/blank session is a state no
                // writer produces; it is unsettled (`pending`) rather than a guessed
                // attribution or a fabricated declared absence.
                if rec.session == SESSION_PENDING || rec.session.trim().is_empty() {
                    inv.pending.push(row);
                } else if rec.session == SESSION_UNATTRIBUTED {
                    inv.unattributed_declared.push(row);
                } else if rec.session == SESSION_LEGACY {
                    inv.unattributed_legacy.push(row);
                } else {
                    inv.attributed.push(row);
                }
            }
            None => inv.unreadable.push(role.to_string()),
        }
    }
    inv.sort();
    inv
}


/// The exact text the report prints for pasting into Recipe 18 — one `VALUES` row per
/// attributed (session, role, phase) triple. A hand-written fragment would be a second
/// derivation of the record; this one IS the record.
pub(crate) fn dispatch_join_fragment(inv: &TokenInventory) -> String {
    let mut out = String::new();
    out.push_str("WITH dispatch_join(session_id, role, phase) AS (\n");
    if inv.attributed.is_empty() {
        // `VALUES` cannot express an empty set, so the zero-row body is the
        // `SELECT … WHERE FALSE` idiom: the block PARSES in every state the verb can
        // print (a comments-only body is not a statement), and the absence is the
        // reading. The two honesty lines below stay verbatim — an empty join is an
        // unmeasured read, never zero tokens.
        out.push_str("  -- no attributed sessions in this scratch dir: every record is unattributed/pending/unreadable,\n");
        out.push_str("  -- so there is nothing to join. (An empty join is NOT zero tokens — it is an unmeasured read.)\n");
        out.push_str("  SELECT NULL::text AS session_id, NULL::text AS role, NULL::text AS phase WHERE FALSE\n");
    } else {
        let rows: Vec<String> = inv
            .attributed
            .iter()
            .map(|r| {
                format!(
                    "({}, {}, {})",
                    sql_literal(&r.session),
                    sql_literal(&r.role),
                    sql_literal(&r.phase)
                )
            })
            .collect();
        // `  VALUES ` opens the list; continuation rows align under the `(`.
        out.push_str("  VALUES ");
        out.push_str(&rows.join(",\n         "));
        out.push('\n');
    }
    out.push_str(")\n");
    out.push_str("-- sessions recorded `unattributed`/`pending` have NO row here by construction: they cannot be summed.\n");
    out
}


fn sql_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}


/// Render one spec's report. `has_records` is false when the scratch dir is absent or
/// carries no `dispatch-*.json` file at all — then every bucket prints `absent` (never
/// `0`, never a crash), which is a different reading from a directory of measured,
/// parseable records.
pub(crate) fn print_token_report(label: &str, scratch_display: &str, inv: &TokenInventory, has_records: bool) {
    println!("Spec: {} — token attribution", label);
    println!("Price: unconfigured");
    println!("Reasoning: billed as output (output_billed = output + reasoning)");
    println!("Token figures and span counts come from Recipe 18 (telemetry-query SKILL.md) — this read renders the join skeleton and has no store access.");
    println!();

    if !has_records {
        println!("no dispatch records ({} absent)", scratch_display);
        println!("attributed: absent");
        println!("unattributed: absent");
        println!("pending: absent");
        println!("unreadable: absent (roles: none)");
        println!("total: absent");
        println!();
        return;
    }

    println!("attributed:");
    if inv.attributed.is_empty() {
        println!("  none");
    } else {
        for row in &inv.attributed {
            println!(
                "  role={} phase={} session={} spans=absent input=absent output=absent reasoning=absent output_billed=absent total=absent",
                row.role, row.phase, row.session
            );
        }
    }

    let unattributed = inv.unattributed();
    println!("unattributed:");
    if unattributed.is_empty() {
        println!("  records: 0  spend=unmeasured");
    } else {
        let detail: Vec<String> = unattributed
            .iter()
            .map(|(r, reason)| format!("{}/{} reason={}", r.role, r.phase, reason))
            .collect();
        println!(
            "  records: {}  ({})  spend=unmeasured",
            unattributed.len(),
            detail.join(", ")
        );
    }
    // `spans` is a MEASURED count the recipe renders (it may legitimately be 0); the
    // machine cannot count spans, so its reading is `absent` — never a fabricated 0.
    println!("  spans: absent");

    println!("pending:");
    if inv.pending.is_empty() {
        println!("  records: 0");
    } else {
        let detail: Vec<String> = inv
            .pending
            .iter()
            .map(|r| format!("{}/{}", r.role, r.phase))
            .collect();
        println!(
            "  records: {}  ({} — dispatch written, never settled)",
            inv.pending.len(),
            detail.join(", ")
        );
    }

    if inv.unreadable.is_empty() {
        println!("unreadable: 0 (roles: none)");
    } else {
        println!("unreadable: {} (roles: {})", inv.unreadable.len(), inv.unreadable.join(", "));
    }
    // The machine prints NO token total: the sums are Recipe 18's, and a second
    // derivation is exactly the duplicate the issue forbids. `absent` is the honest
    // reading of a total this read did not measure.
    println!("total: absent");
    println!();
    println!("dispatch_join — paste into Recipe 18 (telemetry-query SKILL.md) verbatim:");
    print!("{}", dispatch_join_fragment(inv));
    println!();
}


/// `--action tokens --issue N`: the per-spec report. Resolves `.opencode/tmp/<N>/`
/// ONLY — no GitHub read, no event log, no `current_phase`.
pub(crate) fn tokens_for_issue(issue: u32) -> anyhow::Result<()> {
    let dir = dispatch_dir(issue)?;
    let inv = token_inventory(&dir);
    let scratch = format!(".opencode/tmp/{}/", issue);
    print_token_report(&format!("#{}", issue), &scratch, &inv, inv.record_files > 0);
    Ok(())
}


/// `--action tokens --all`: the coverage form — every numeric scratch dir that carries
/// dispatch records, so a record from ANOTHER issue is visible (the read is not scoped
/// to one spec).
pub(crate) fn tokens_for_all() -> anyhow::Result<()> {
    let tmp = project_root()?.join(".opencode").join("tmp");
    let mut scanned = 0usize;
    let mut with_records = 0usize;
    println!("=== Token attribution — all specs ===");
    println!();
    let Ok(entries) = std::fs::read_dir(&tmp) else {
        println!("no scratch dirs ({} absent)", tmp.display());
        return Ok(());
    };
    let mut dirs: Vec<(u32, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let issue = name.parse::<u32>().ok()?;
            Some((issue, e.path()))
        })
        .collect();
    dirs.sort_by_key(|(issue, _)| *issue);
    for (issue, path) in dirs {
        scanned += 1;
        let inv = token_inventory(&path);
        if inv.record_files == 0 {
            continue;
        }
        with_records += 1;
        print_token_report(&format!("#{}", issue), &format!(".opencode/tmp/{}/", issue), &inv, true);
    }
    println!(
        "scratch dirs scanned: {} (numeric); with dispatch records: {}",
        scanned, with_records
    );
    Ok(())
}

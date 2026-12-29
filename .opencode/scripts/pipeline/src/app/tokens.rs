//! `tokens` (Spec #3361; keyed by `(role, stream)` since #3613) — the READ-ONLY
//! join + bucket skeleton for token attribution.
//!
//! The maintainer's question is "which spec, agent role and phase consumed the tokens
//! a run spent?" The two halves of that join live in different places: the dispatch
//! record (`.opencode/tmp/<issue>/dispatch-<role>.<stream>.json`, or a legacy
//! role-keyed `dispatch-<role>.json` projecting `stream = "default"`) names the
//! SESSION a role was dispatched into, and `telemetry_spans` carries the usage
//! attributes for that session. This module renders the MACHINE half — the buckets
//! and a paste-ready `dispatch_join(session_id, role, phase, stream)` fragment — and
//! the summing read is Recipe 18 in `.opencode/skills/telemetry-query/SKILL.md`.
//!
//! **The stream is a COLUMN, not a comment (Spec #3613).** Two concurrent dispatches
//! of the SAME role (two developers working one issue round) are two records with two
//! sessions; each is its own attributed row and its own join VALUES row, so the join
//! can attribute each stream separately instead of under-counting to one.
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
//! - `attributed` — the record's `session` is an id; one row per (role, phase, stream).
//! - `unattributed` — the record's `session` is the sentinel `unattributed`
//!   (`reason=declared`) or the read-side literal `legacy` (`reason=legacy`, a record
//!   that predates the field). Surfaced, never assigned by inference, never dropped.
//! - `pending` — the record was written and never settled. A real third state: it must
//!   never read as attributed OR as unattributed.
//! - `unreadable` — a record on disk that did not parse. COUNTED and named by its stem
//!   `<role>.<stream>` (legacy `<role>.default`), never dropped by `.ok()?`.
//!
//! A named absence is a READING, not a failure — but it must be NAMED, which is why the
//! `unattributed` rows always carry their `reason`, the unreadable records are counted
//! with the stems that failed to parse, and the `unattributable:` line reports the
//! WHOLE unattributable population (`unattributed` + `pending` + `unreadable`) as
//! `<n> of <m> records` naming each record's role/stream.

use crate::prelude::*;


/// One record's join-relevant identity, as read from its dispatch record.
pub(crate) struct TokenBucketRow {
    pub(crate) role: String,
    pub(crate) phase: String,
    pub(crate) session: String,
    /// The record's stream (Spec #3613) — `default` when the record predates the
    /// `(role, stream)` keying or was written without `--stream`.
    pub(crate) stream: String,
}


/// The four buckets a spec's dispatch records resolve into, plus the coverage count.
#[derive(Default)]
pub(crate) struct TokenInventory {
    pub(crate) attributed: Vec<TokenBucketRow>,
    pub(crate) unattributed_declared: Vec<TokenBucketRow>,
    pub(crate) unattributed_legacy: Vec<TokenBucketRow>,
    pub(crate) pending: Vec<TokenBucketRow>,
    /// The record STEMS (`<role>.<stream>`; legacy `<role>.default`) whose record
    /// exists but did not parse (the `unreadable: N (roles…)` line).
    pub(crate) unreadable: Vec<String>,
    /// Every `dispatch-*.json` file seen in the directory, parseable or not.
    pub(crate) record_files: usize,
}


impl TokenInventory {
    fn sort(&mut self) {
        let key = |r: &TokenBucketRow| (r.role.clone(), r.phase.clone(), r.stream.clone());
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
        out.sort_by(|a, b| {
            (a.0.role.clone(), a.0.phase.clone(), a.0.stream.clone())
                .cmp(&(b.0.role.clone(), b.0.phase.clone(), b.0.stream.clone()))
        });
        out
    }
}


/// The unattributable population, in ONE line (Spec #3613 R-2.3):
/// `unattributable: <n> of <m> records (unattributed=<a> pending=<p> unreadable=<u>) — role/stream: <comma list | none>`
/// where `n = a + p + u` and `m` is EVERY record in the dir (attributed included), so
/// the coverage of the join is readable at a glance and every unattributable record is
/// NAMED by its role/stream.
fn unattributable_line(inv: &TokenInventory) -> String {
    let a = inv.unattributed_declared.len() + inv.unattributed_legacy.len();
    let p = inv.pending.len();
    let u = inv.unreadable.len();
    let n = a + p + u;
    let mut names: Vec<String> = Vec::new();
    for row in inv
        .unattributed_declared
        .iter()
        .chain(inv.unattributed_legacy.iter())
        .chain(inv.pending.iter())
    {
        names.push(format!("{}/{}", row.role, row.stream));
    }
    for stem in &inv.unreadable {
        // A stem is `<role>.<stream>`; the list names role/stream. Role names carry
        // no dot and stream labels may not, so the first dot is the separator.
        names.push(stem.replacen('.', "/", 1));
    }
    names.sort();
    format!(
        "unattributable: {} of {} records (unattributed={} pending={} unreadable={}) — role/stream: {}",
        n,
        inv.record_files,
        a,
        p,
        u,
        if names.is_empty() { "none".to_string() } else { names.join(", ") }
    )
}


/// Read one scratch dir's dispatch records into buckets. A MISSING directory yields an
/// empty inventory (the caller prints the named `no dispatch records` line); an
/// unparseable record is counted, never dropped.
pub(crate) fn token_inventory(dir: &Path) -> TokenInventory {
    let mut inv = TokenInventory::default();
    let Ok(entries) = std::fs::read_dir(dir) else { return inv };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(stem) = name
            .strip_prefix("dispatch-")
            .and_then(|r| r.strip_suffix(".json"))
        else {
            continue;
        };
        if stem.starts_with("superseded-") {
            continue;
        }
        inv.record_files += 1;
        let parsed = std::fs::read_to_string(entry.path())
            .ok()
            .and_then(|raw| serde_json::from_str::<DispatchRecord>(&raw).ok());
        match parsed {
            Some(rec) => {
                let phase = if rec.phase.is_empty() { "unknown".to_string() } else { rec.phase.clone() };
                let row = TokenBucketRow {
                    role: rec.role.clone(),
                    phase,
                    session: rec.session.clone(),
                    stream: rec.stream.clone(),
                };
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
            // The unreadable entry is named by its STEM: `<role>.<stream>` for a
            // keyed record, `<role>.default` for a legacy role-keyed one (the
            // read-side projection, never a rewritten filename).
            None => {
                let (role, stream) = split_dispatch_stem(stem);
                inv.unreadable.push(dispatch_stem(&role, &stream));
            }
        }
    }
    inv.sort();
    inv
}


/// The exact text the report prints for pasting into Recipe 18 — one `VALUES` row per
/// attributed (session, role, phase, stream) quadruple. A hand-written fragment would
/// be a second derivation of the record; this one IS the record.
pub(crate) fn dispatch_join_fragment(inv: &TokenInventory) -> String {
    let mut out = String::new();
    out.push_str("WITH dispatch_join(session_id, role, phase, stream) AS (\n");
    if inv.attributed.is_empty() {
        // `VALUES` cannot express an empty set, so the zero-row body is the
        // `SELECT … WHERE FALSE` idiom: the block PARSES in every state the verb can
        // print (a comments-only body is not a statement), and the absence is the
        // reading. The two honesty lines below stay verbatim — an empty join is an
        // unmeasured read, never zero tokens.
        out.push_str("  -- no attributed sessions in this scratch dir: every record is unattributed/pending/unreadable,\n");
        out.push_str("  -- so there is nothing to join. (An empty join is NOT zero tokens — it is an unmeasured read.)\n");
        out.push_str("  SELECT NULL::text AS session_id, NULL::text AS role, NULL::text AS phase, NULL::text AS stream WHERE FALSE\n");
    } else {
        let rows: Vec<String> = inv
            .attributed
            .iter()
            .map(|r| {
                format!(
                    "({}, {}, {}, {})",
                    sql_literal(&r.session),
                    sql_literal(&r.role),
                    sql_literal(&r.phase),
                    sql_literal(&r.stream)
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
        // The unattributable population is a COUNT of records in the dir (0 records
        // present IS a measured reading) — printed, never omitted, so a clean
        // directory and a report that lost the line are different bytes.
        println!("{}", unattributable_line(inv));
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
                "  role={} stream={} phase={} session={} spans=absent input=absent output=absent reasoning=absent output_billed=absent total=absent",
                row.role, row.stream, row.phase, row.session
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
            .map(|(r, reason)| format!("role/stream={}/{} reason={}", r.role, r.stream, reason))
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
            .map(|r| format!("role/stream={}/{}", r.role, r.stream))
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
    // The unattributable population (Spec #3613 R-2.3): every record NOT in the
    // attributed bucket, counted against ALL records in the dir and NAMED by
    // role/stream — so an under-counting join can never hide behind three buckets.
    println!("{}", unattributable_line(inv));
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


// ── CLOSED unit tests ────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// One scratch dir per test, under the OS temp dir, removed on drop.
    struct Scratch(PathBuf);

    impl Scratch {
        fn new(tag: &str) -> Scratch {
            let dir = std::env::temp_dir().join(format!("fredo-tokens-{}-{}", tag, std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).expect("scratch dir");
            Scratch(dir)
        }

        fn write(&self, file: &str, body: &str) {
            std::fs::write(self.0.join(file), body).expect("fixture write");
        }

        fn dir(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// A dispatch record body. `stream: None` omits the `stream` key (the pre-change
    /// shape); `session` is always written.
    fn record(role: &str, stream: Option<&str>, phase: &str, session: &str) -> String {
        match stream {
            Some(s) => format!(
                r#"{{"role":"{}","stream":"{}","target":"aaaa1111","branch":"spec/1","phase":"{}","round":1,"recordedAt":"2026-01-01T00:00:00+00:00","session":"{}"}}"#,
                role, s, phase, session
            ),
            None => format!(
                r#"{{"role":"{}","target":"aaaa1111","branch":"spec/1","phase":"{}","round":1,"recordedAt":"2026-01-01T00:00:00+00:00","session":"{}"}}"#,
                role, phase, session
            ),
        }
    }

    #[test]
    fn two_streams_of_one_role_are_two_attributed_rows_and_two_join_rows() {
        let s = Scratch::new("two-streams");
        s.write("dispatch-developer.dev-1.json", &record("developer", Some("dev-1"), "implementation", "ses_one"));
        s.write("dispatch-developer.dev-2.json", &record("developer", Some("dev-2"), "implementation", "ses_two"));
        let inv = token_inventory(s.dir());
        assert_eq!(inv.record_files, 2, "both records are counted");
        assert_eq!(inv.attributed.len(), 2, "one attributed row PER (role, stream) record");
        assert_eq!(inv.attributed[0].stream, "dev-1");
        assert_eq!(inv.attributed[1].stream, "dev-2");
        assert_eq!(inv.attributed[0].session, "ses_one");
        assert_eq!(inv.attributed[1].session, "ses_two");
        let frag = dispatch_join_fragment(&inv);
        assert!(
            frag.starts_with("WITH dispatch_join(session_id, role, phase, stream) AS (\n"),
            "got: {}",
            frag
        );
        assert!(frag.contains("('ses_one', 'developer', 'implementation', 'dev-1')"), "got: {}", frag);
        assert!(frag.contains("('ses_two', 'developer', 'implementation', 'dev-2')"), "got: {}", frag);
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 0 of 2 records (unattributed=0 pending=0 unreadable=0) — role/stream: none"
        );
    }

    #[test]
    fn a_legacy_role_keyed_record_projects_the_default_stream_and_reads_reason_legacy() {
        let s = Scratch::new("legacy");
        // The pre-change six-field shape: no `session` key and no `stream` key.
        s.write(
            "dispatch-developer.json",
            r#"{"role":"developer","target":"aaaa1111","branch":"spec/1","phase":"implementation","round":1,"recordedAt":"2026-01-01T00:00:00+00:00"}"#,
        );
        let inv = token_inventory(s.dir());
        assert_eq!(inv.record_files, 1);
        assert!(inv.attributed.is_empty(), "a legacy record is NEVER a fabricated attribution");
        assert!(inv.pending.is_empty(), "a legacy record has nothing that could ever settle it");
        assert_eq!(inv.unattributed_legacy.len(), 1);
        assert_eq!(inv.unattributed_legacy[0].role, "developer");
        assert_eq!(inv.unattributed_legacy[0].stream, "default", "the legacy name projects the DEFAULT stream");
        let detail: Vec<String> = inv
            .unattributed()
            .iter()
            .map(|(r, reason)| format!("role/stream={}/{} reason={}", r.role, r.stream, reason))
            .collect();
        assert_eq!(detail, vec!["role/stream=developer/default reason=legacy".to_string()]);
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 1 of 1 records (unattributed=1 pending=0 unreadable=0) — role/stream: developer/default"
        );
    }

    #[test]
    fn an_unreadable_record_is_named_by_its_stem_and_never_suppresses_its_neighbour() {
        let s = Scratch::new("unreadable");
        s.write("dispatch-developer.default.json", r#"{"role":"developer","stream":"default""#);
        s.write("dispatch-tester.default.json", &record("tester", Some("default"), "testing", "ses_ok"));
        let inv = token_inventory(s.dir());
        assert_eq!(inv.record_files, 2, "an unparseable record is COUNTED, never dropped");
        assert_eq!(inv.unreadable, vec!["developer.default".to_string()], "the stem is <role>.<stream>");
        assert_eq!(inv.attributed.len(), 1, "one bad file must not suppress its neighbour");
        assert_eq!(inv.attributed[0].session, "ses_ok");
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 1 of 2 records (unattributed=0 pending=0 unreadable=1) — role/stream: developer/default"
        );
    }

    #[test]
    fn a_legacy_named_unreadable_record_reads_its_stem_with_the_default_stream() {
        let s = Scratch::new("unreadable-legacy");
        s.write("dispatch-developer.json", "{ not json");
        let inv = token_inventory(s.dir());
        assert_eq!(inv.unreadable, vec!["developer.default".to_string()]);
    }

    #[test]
    fn the_unattributable_line_counts_the_whole_population_and_names_each_record() {
        let s = Scratch::new("population");
        s.write("dispatch-developer.default.json", &record("developer", Some("default"), "implementation", "unattributed"));
        s.write("dispatch-tester.default.json", &record("tester", Some("default"), "testing", "unattributed"));
        let inv = token_inventory(s.dir());
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 2 of 2 records (unattributed=2 pending=0 unreadable=0) — role/stream: developer/default, tester/default"
        );
    }

    #[test]
    fn a_clean_dir_reads_zero_of_zero_and_never_omits_the_line() {
        let s = Scratch::new("clean");
        let inv = token_inventory(s.dir());
        assert_eq!(inv.record_files, 0);
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 0 of 0 records (unattributed=0 pending=0 unreadable=0) — role/stream: none"
        );
    }

    #[test]
    fn the_pending_and_declared_buckets_name_role_and_stream() {
        let s = Scratch::new("buckets");
        s.write("dispatch-developer.dev-2.json", &record("developer", Some("dev-2"), "implementation", "pending"));
        s.write("dispatch-tester.default.json", &record("tester", Some("default"), "testing", "unattributed"));
        let inv = token_inventory(s.dir());
        assert_eq!(inv.pending.len(), 1);
        assert_eq!(inv.pending[0].stream, "dev-2");
        assert_eq!(inv.unattributed_declared.len(), 1);
        assert_eq!(inv.unattributed_declared[0].stream, "default");
        assert_eq!(
            unattributable_line(&inv),
            "unattributable: 2 of 2 records (unattributed=1 pending=1 unreadable=0) — role/stream: developer/dev-2, tester/default"
        );
    }

    #[test]
    fn the_empty_join_body_is_four_columns_and_still_states_the_absence() {
        let inv = TokenInventory::default();
        let frag = dispatch_join_fragment(&inv);
        assert!(frag.starts_with("WITH dispatch_join(session_id, role, phase, stream) AS (\n"), "got: {}", frag);
        assert!(
            frag.contains("SELECT NULL::text AS session_id, NULL::text AS role, NULL::text AS phase, NULL::text AS stream WHERE FALSE"),
            "got: {}",
            frag
        );
        assert!(frag.contains("An empty join is NOT zero tokens"), "got: {}", frag);
    }
}

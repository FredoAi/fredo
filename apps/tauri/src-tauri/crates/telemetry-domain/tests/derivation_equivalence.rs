//! AC2 — derivation is unchanged across the extraction boundary, compared as VALUES
//! (Spec #3201 F-4 / F-5).
//!
//! # What this proves
//!
//! The five committed classifier-input envelopes in `tests/corpus/` are fed through the REAL
//! [`IngestClassifier`] and every emitted `(RowUpsert, changed_fields)` is compared, field by
//! field and in emission order, against `tests/fixtures/row_upserts_before.json` — a capture of
//! the SAME five envelopes through the PRE-extraction classifier at the merge-base commit
//! `3f940ad` (ST-6, produced by a run; never hand-written, never hand-edited).
//!
//! # The instrument, and its two disclosed limits
//!
//! 1. **One normalised field only: `updatedAt`** — it is `Utc::now()` and cannot be equal across
//!    two runs by construction. It is replaced by the sentinel `<WALL_CLOCK>` on BOTH sides. The
//!    pin also asserts the sentinel stands in for a field that is PRESENT, so the normalisation
//!    cannot mask an absent `updatedAt`.
//! 2. **The fake sink implements `seq`.** `seq` is the SINK's contract, not the crate's
//!    (`rows.rs`: "DURABLE (seeded from MAX(seq) on backfill)"); the platform's `Rtdb` stamps it
//!    inside `ingest_row_upsert` (`rtdb/commands.rs:341-346`). A recorder that did not model it
//!    would see `0` where the baseline has `1` on every record — one spurious diff per row, with
//!    nothing wrong in the product (the G-509 over-strict-instrument class). The counter here is
//!    per-key from 1, which is what one write per key per envelope produces on the real path.
//!
//! # What this does NOT prove
//!
//! The corpus is five **copilot-shaped** envelopes (`Resource.service.name = "copilot-cli"`).
//! No OpenCode/provider-neutral classification path is exercised, and no frontend
//! delivery/projection path is covered (that is F-13's live leg). The AC's named fixture
//! `realCorpus.ts` is projected `ContractDelivery` data and can never be classifier input; the
//! corpus substitution and this residual are the plan's recorded disclosure — a CONDITION of the
//! 2026-11-27 human approval of the substitution (`triage.md:1227`).
//!
//! # The failure mode this pin exists to catch, and the one it must not become
//!
//! A future reader who finds a mismatch may conclude the fixture is stale and re-capture it.
//! **The mismatch is the finding; the fixture is the reference.** Re-capturing from a later tree
//! measures the MOVE, not the EXTRACTION, and destroys the proof in the act of greening it.
//!
//! # Compile precondition (and why this file needs NO manifest change)
//!
//! The round-2 Fix Plan adjudicates `tokio` as an acceptable `[dev-dependencies]` entry. **This
//! file deliberately does not use it.** The QA grant is `edit` on `crates/*/tests/**` only — the
//! manifest and `Cargo.lock` are outside it — so a `tokio` dev-edge cannot be landed by the sole
//! author of this pin. Rather than commit a file that cannot compile without a change its author
//! cannot make, the async entry point is driven by a ~15-line **safe** single-threaded executor
//! (`std::task::Wake`, stable since 1.51 — no `unsafe`, no new dependency, no lockfile delta).
//!
//! This is a deliberate, disclosed deviation from the Fix Plan, which rejected a hand-rolled
//! executor on the grounds that it puts future-polling machinery into a domain test. That
//! objection holds; it is outweighed here only by the grant, and it is reversible: if whoever
//! holds the `Cargo.toml` grant adds `tokio = { version = "1", features = ["macros", "rt"] }`
//! under `[dev-dependencies]` and regenerates `Cargo.lock`, `block_on` below can be deleted and
//! the two `#[test]` fns marked `#[tokio::test]` with no other edit.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};

use serde_json::Value;

use telemetry_domain::classifier::IngestClassifier;
use telemetry_domain::event::Transport;
use telemetry_domain::rows::{RowKey, RowKind, RowUpsert};
use telemetry_domain::RowSink;

/// The five committed envelopes, in the fixed order the baseline was captured in.
const CORPUS: &[(&str, &str)] = &[
    ("content-on", include_str!("corpus/content-on.json")),
    ("content-off", include_str!("corpus/content-off.json")),
    ("tool-failure", include_str!("corpus/tool-failure.json")),
    ("session-only", include_str!("corpus/session-only.json")),
    ("turn-split", include_str!("corpus/turn-split.json")),
];

/// The wall-clock sentinel the baseline used (ST-6 §3).
const WALL_CLOCK: &str = "<WALL_CLOCK>";

const BASELINE: &str = include_str!("fixtures/row_upserts_before.json");

/// The merge-base commit the baseline was captured at. A re-capture from any other tree measures
/// the MOVE, not the EXTRACTION.
const BASELINE_COMMIT: &str = "3f940ad29872d47a6bdcbff53aa8e91789a1400f";

/// The baseline's record count: 3 + 3 + 3 + 2 + 4. The non-vacuity floor.
const BASELINE_RECORDS: usize = 15;

type Key = (RowKind, String, String);

// ── A minimal single-threaded block-on ────────────────────────────────────────
//
// Safe on stable Rust: `Wake` + `Waker::from(Arc<W>)` is the sanctioned way to build a waker
// without `unsafe`. The sink is either immediately ready or already-completed, so this executor
// never actually parks; the spin is bounded and a livelock escalates to a named panic instead of
// hanging the suite.

/// A waker that only records that it was woken.
struct FlagWaker(Mutex<bool>);

impl Wake for FlagWaker {
    fn wake(self: Arc<Self>) {
        *self.0.lock().unwrap() = true;
    }
    fn wake_by_ref(self: &Arc<Self>) {
        *self.0.lock().unwrap() = true;
    }
}

/// Drive a future to completion on the current thread. No timer, no I/O — the futures here
/// resolve from in-memory state only.
fn block_on<F: Future>(fut: F) -> F::Output {
    let flag = Arc::new(FlagWaker(Mutex::new(false)));
    let waker = Waker::from(flag.clone());
    let mut cx = Context::from_waker(&waker);
    let mut fut = Box::pin(fut);
    let mut polls = 0u32;
    loop {
        match fut.as_mut().poll(&mut cx) {
            Poll::Ready(out) => return out,
            Poll::Pending => {
                polls += 1;
                assert!(
                    polls < 1_000_000,
                    "block_on: the future never resolved against an in-memory sink — this is a \
                     harness failure, not a product finding"
                );
            }
        }
    }
}

// ── The fake sink ─────────────────────────────────────────────────────────────

/// What the sink observed, in call order.
#[derive(Default)]
struct Captured {
    /// Latest row per composite key — what `get_row` answers from (the real sink's durable state).
    rows: Mutex<HashMap<Key, RowUpsert>>,
    /// Every upsert the crate handed over, in call order, with its `changed_fields`.
    upserts: Mutex<Vec<(RowUpsert, Vec<String>)>>,
    /// Per-key monotonic sequence — the sink's own contractual job.
    seq: Mutex<HashMap<Key, i64>>,
}

#[derive(Default)]
struct RecordingSink(Captured);

fn key_of(upsert: &RowUpsert) -> Key {
    match upsert {
        RowUpsert::Chat(r) => (RowKind::Chat, r.session_id.clone(), r.correlation_id.clone()),
        RowUpsert::ToolUse(r) => (RowKind::ToolUse, r.session_id.clone(), r.correlation_id.clone()),
        RowUpsert::AgentSession(r) => (
            RowKind::AgentSession,
            r.session_id.clone(),
            r.correlation_id.clone(),
        ),
    }
}

fn with_seq(upsert: RowUpsert, seq: i64) -> RowUpsert {
    match upsert {
        RowUpsert::Chat(mut r) => {
            r.seq = seq;
            RowUpsert::Chat(r)
        }
        RowUpsert::ToolUse(mut r) => {
            r.seq = seq;
            RowUpsert::ToolUse(r)
        }
        RowUpsert::AgentSession(mut r) => {
            r.seq = seq;
            RowUpsert::AgentSession(r)
        }
    }
}

#[async_trait::async_trait]
impl RowSink for RecordingSink {
    async fn ingest_row_upsert(
        &self,
        upsert: RowUpsert,
        changed_fields: &[String],
    ) -> anyhow::Result<usize> {
        let key = key_of(&upsert);
        // The sink's contractual job: per-key monotonic seq from 1.
        let seq = {
            let mut seqs = self.0.seq.lock().unwrap();
            let next = seqs.entry(key.clone()).or_insert(0);
            *next += 1;
            *next
        };
        let upsert = with_seq(upsert, seq);
        self.0.rows.lock().unwrap().insert(key, upsert.clone());
        self.0
            .upserts
            .lock()
            .unwrap()
            .push((upsert, changed_fields.to_vec()));
        // The delivered-to-subscription count. Irrelevant here: the classifier derives its own
        // mutation count (`process_span_rows`), never this return value — verified at
        // `classifier/turn.rs:66-74`, where the result is matched only for `Err`.
        Ok(0)
    }

    async fn get_row(
        &self,
        kind: RowKind,
        session_id: &str,
        correlation_id: &str,
    ) -> anyhow::Result<Option<RowUpsert>> {
        Ok(self
            .0
            .rows
            .lock()
            .unwrap()
            .get(&(kind, session_id.to_string(), correlation_id.to_string()))
            .cloned())
    }

    async fn keys_for_session(
        &self,
        kind: RowKind,
        session_id: &str,
    ) -> anyhow::Result<Vec<RowKey>> {
        Ok(self
            .0
            .rows
            .lock()
            .unwrap()
            .keys()
            .filter(|(k, s, _)| *k == kind && s.as_str() == session_id)
            .map(|(_, s, c)| RowKey {
                session_id: s.clone(),
                correlation_id: c.clone(),
            })
            .collect())
    }
}

// ── Normalisation + comparison ────────────────────────────────────────────────

/// Serialise a captured row the way the baseline did, then sentinel the wall clock.
fn normalise(upsert: &RowUpsert) -> Value {
    let mut v = match upsert {
        RowUpsert::Chat(r) => serde_json::to_value(r),
        RowUpsert::ToolUse(r) => serde_json::to_value(r),
        RowUpsert::AgentSession(r) => serde_json::to_value(r),
    }
    .expect("row serialises");
    let obj = v.as_object_mut().expect("row is an object");
    // The sentinel must stand in for a PRESENT field — see `the_sentinel_requires_a_present_updated_at`.
    assert!(
        obj.contains_key("updatedAt"),
        "every row must carry updatedAt before normalisation, else the sentinel masks an absent field"
    );
    obj.insert("updatedAt".into(), Value::String(WALL_CLOCK.into()));
    v
}

fn kind_name(upsert: &RowUpsert) -> &'static str {
    match upsert {
        RowUpsert::Chat(_) => "chat",
        RowUpsert::ToolUse(_) => "toolUse",
        RowUpsert::AgentSession(_) => "agentSession",
    }
}

/// Field-by-field diff that NAMES the differing field and key (F-5 leg ii's requirement).
fn diff(expected: &Value, actual: &Value) -> Vec<String> {
    let mut out = Vec::new();
    let (Some(e), Some(a)) = (expected.as_object(), actual.as_object()) else {
        return vec![format!("shape: expected {expected:?}, actual {actual:?}")];
    };
    for (k, ev) in e {
        match a.get(k) {
            None => out.push(format!("{k}: expected {ev}, but the key is ABSENT")),
            Some(av) if av != ev => out.push(format!("{k}: expected {ev}, actual {av}")),
            _ => {}
        }
    }
    for k in a.keys() {
        if !e.contains_key(k) {
            out.push(format!("{k}: unexpected key in the captured row"));
        }
    }
    out
}

// ── F-4 — the equivalence assertion ───────────────────────────────────────────

#[test]
fn derivation_equivalence_across_the_extraction_boundary() {
    block_on(derivation_equivalence_body())
}

async fn derivation_equivalence_body() {
    let base: Value = serde_json::from_str(BASELINE).expect("committed baseline is valid JSON");

    // The fixture is bound to the tree that produced it: a re-capture from elsewhere measures the
    // MOVE, not the EXTRACTION.
    assert_eq!(
        base["baselineCommit"].as_str(),
        Some(BASELINE_COMMIT),
        "the baseline's provenance moved — investigate the extraction; NEVER re-capture \
         the fixture to make this test green"
    );

    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);

    let envelopes = base["envelopes"].as_array().expect("baseline envelopes");
    assert_eq!(
        envelopes.len(),
        CORPUS.len(),
        "the baseline must describe exactly the committed corpus"
    );

    let mut total_records = 0usize;
    let mut counts: HashMap<&'static str, usize> = HashMap::new();

    for (i, (name, raw)) in CORPUS.iter().enumerate() {
        let expected = &envelopes[i];
        assert_eq!(
            expected["envelope"].as_str(),
            Some(*name),
            "corpus order must match the baseline's order"
        );

        // Clear the ORDERED capture only. The durable `rows` map deliberately persists across
        // envelopes, because the real sink persists — a fresh store per envelope would be the
        // wrong model of the pipeline this pin is comparing.
        sink.0.upserts.lock().unwrap().clear();

        let parsed: Value = serde_json::from_str(raw).expect("corpus is valid JSON");
        let ingest = classifier.ingest_otlp(Transport::OtlpHttp, &parsed).await;

        // ingestCount: the classifier's own row-mutation count, asserted per envelope.
        assert_eq!(
            Some(ingest as i64),
            expected["ingestCount"].as_i64(),
            "[{name}] ingest_otlp returned {ingest}; the baseline recorded a different count"
        );

        let captured: Vec<(RowUpsert, Vec<String>)> = sink.0.upserts.lock().unwrap().clone();
        let want = expected["records"].as_array().expect("records");

        assert_eq!(
            captured.len(),
            want.len(),
            "[{name}] captured {} rows, baseline expects {}",
            captured.len(),
            want.len()
        );

        for (j, ((upsert, changed), want_rec)) in captured.iter().zip(want.iter()).enumerate() {
            let label = format!("[{name}] record {j} (kind {})", kind_name(upsert));

            assert_eq!(
                kind_name(upsert),
                want_rec["kind"].as_str().unwrap_or("<none>"),
                "{label}: row kind differs"
            );

            // changed_fields — compared VERBATIM and in order.
            let want_changed: Vec<String> = want_rec["changedFields"]
                .as_array()
                .expect("changedFields")
                .iter()
                .map(|v| v.as_str().unwrap_or_default().to_string())
                .collect();
            assert_eq!(
                changed, &want_changed,
                "{label}: changedFields differ — this is the merge-input diff, a VALUE"
            );

            // the row, every field except the one normalised field.
            let actual = normalise(upsert);
            let d = diff(&want_rec["row"], &actual);
            assert!(
                d.is_empty(),
                "{label}: derivation differs from the pre-extraction baseline:\n  {}",
                d.join("\n  ")
            );

            *counts.entry(kind_name(upsert)).or_insert(0) += 1;
        }
        total_records += captured.len();
    }

    // ── F-5 leg (i): the non-vacuity floor, enforced unconditionally ──────────
    // Two empty readings compare equal. An empty or single-kind capture must FAIL here, never
    // pass as a clean bill — that is an INSTRUMENT failure, not a PASS.
    for kind in ["chat", "toolUse", "agentSession"] {
        eprintln!(
            "F-5 per-kind count: {kind} = {}",
            counts.get(kind).copied().unwrap_or(0)
        );
    }
    eprintln!("F-5 total record count: {total_records}");

    assert_eq!(
        total_records, BASELINE_RECORDS,
        "captured {total_records} records — the corpus baseline is {BASELINE_RECORDS} \
         (3+3+3+2+4); a short capture is a FAILED INSTRUMENT, not a clean bill"
    );
    for kind in ["chat", "toolUse", "agentSession"] {
        let n = counts.get(kind).copied().unwrap_or(0);
        assert!(
            n > 0,
            "no `{kind}` row was captured — an all-one-kind (or empty) fixture is a vacuous \
             comparison, which is an INSTRUMENT failure and never a PASS"
        );
    }
}

// ── F-5 leg (ii) — the comparator CAN fail (the G-509/G-520 control) ──────────

/// Runs every attempt: a corrupted copy of the baseline must produce a diff that NAMES the
/// differing field. Without this, a comparator that cannot fail and a correct one are
/// indistinguishable — "a pin you have not seen fail is a pin you have not tested".
#[test]
fn the_comparator_reports_a_corrupted_baseline() {
    let mut base: Value = serde_json::from_str(BASELINE).expect("baseline parses");

    // Change ONE character of ONE userMessage in a COPY. The committed fixture is untouched (it
    // is `include_str!`; there is no write path here).
    let rec = &mut base["envelopes"][0]["records"][1]["row"];
    let original = rec["userMessage"]
        .as_str()
        .expect("content-on records[1] carries a userMessage")
        .to_string();
    rec["userMessage"] = Value::String(format!("{original}!"));

    // Compare the corrupted expectation against the UNTOUCHED committed value.
    let clean: Value = serde_json::from_str(BASELINE).expect("baseline parses");
    let d = diff(
        &base["envelopes"][0]["records"][1]["row"],
        &clean["envelopes"][0]["records"][1]["row"],
    );

    assert!(
        !d.is_empty(),
        "the comparator did not notice a corrupted baseline — it cannot fail, so its green on \
         the real comparison means nothing"
    );
    assert!(
        d.iter().any(|line| line.starts_with("userMessage:")),
        "the comparator failed to NAME the differing field; it reported: {d:?}"
    );
    eprintln!("F-5 corruption control reddened, naming the field:\n  {}", d[0]);
}

/// The sentinel must stand in for a PRESENT field, not mask an absent one (ST-6 §3).
#[test]
fn the_sentinel_requires_a_present_updated_at() {
    let base: Value = serde_json::from_str(BASELINE).expect("baseline parses");
    let mut checked = 0usize;
    for env in base["envelopes"].as_array().expect("envelopes") {
        for rec in env["records"].as_array().expect("records") {
            assert_eq!(
                rec["row"]["updatedAt"].as_str(),
                Some(WALL_CLOCK),
                "every baseline record must carry the sentinel at a PRESENT updatedAt"
            );
            checked += 1;
        }
    }
    assert_eq!(
        checked, BASELINE_RECORDS,
        "the sentinel check must cover every baseline record, not a subset"
    );
}

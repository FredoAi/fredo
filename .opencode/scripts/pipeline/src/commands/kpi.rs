//! The four 2026 agent-observability KPIs (#3365, AC1-AC4) — **read-side
//! aggregation only**.
//!
//! This module adds NO instrumentation: no emit site, no event name, no attribute.
//! It reads the record the machine already writes and derives four figures, each
//! with its population stated beside it:
//!
//! | KPI | Population |
//! |---|---|
//! | K1 `tool_call_accuracy` | action-outcome records in `state/issues/*.jsonl` (fixture ids 0/633 excluded by name) ∪ `state/machine-landings.jsonl`, restricted by [`OUTCOME_EVENT_MAP`] — one population, both sinks, **no spec filter** |
//! | K2 `pass_k` | the spec population (`create-issue` ids, fixtures excluded) |
//! | K4 `latency` | the per-spec `cycle_hrs` vector — one observation per completed spec |
//! | K5 `human_intervention` | the spec population; components `unblock` / `human.review` |
//!
//! **The four-state rule** (`null` + `state`, never a fabricated `0`):
//! `unestablished` = zero denominator (rate `null`); `unreachable` = a source could
//! not be read (the read REFUSES, never a figure); `absent` = a COMPONENT with no
//! events (`count: null`); `present` = measured over a non-zero denominator. `0`
//! prints only for "looked, and the count is zero" over a non-zero denominator.

use crate::prelude::*;


// ── K1 — the outcome-event map (the binding contract) ────────────────────────

/// What an action's SUCCESS looks like in the record. One kind per
/// [`ACTION_SPECS`](crate::commands::help::ACTION_SPECS) entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum OutcomeEvent {
    /// The action's success event name IS the action name; success token `"success"`.
    Same,
    /// The success event name differs from the action name; success token `"success"`.
    Alias(&'static str),
    /// The success event name differs AND its success token is not `"success"`. The
    /// token is DECLARED IN THE ROW, so a non-`success` token can never be silently
    /// excluded from the numerator — a future handler with a novel token must declare
    /// it in the row the totality pin already forces it to add (R-1.13).
    AliasToken(&'static str, &'static str),
    /// No SUCCESS event exists for this action (a read verb, or an action whose
    /// only recorded arm is a refusal / a decision).
    None,
}

/// The tokens a **failed** action-outcome record can carry. Declared once, and
/// asserted VERBATIM by the coverage pin, so widening the failure vocabulary is a
/// deliberate, visible edit rather than a silent string (R-1.10).
pub(crate) const FAILURE_TOKENS: &[&str] = &["blocked", "failed"];

/// The TOTAL outcome-event map: one row per `ACTION_SPECS` entry, in
/// `ACTION_SPECS` order. Every `Alias`/`AliasToken` names the event its handler
/// appends on success; every `None` names an action with no success record.
///
/// **Order is part of the contract** — the coverage pin asserts ORDERED equality
/// against `ACTION_SPECS`, so a new action without a row reddens and a reorder
/// reddens (a set comparison would let a silent re-key pass).
///
/// **Recount: 13 `Alias` + 1 `AliasToken` + 12 `None` + 17 `Same` = 43.**
///
/// `None` rows (12): `context` records only `state_machine.call`, which AC1
/// excludes from both sides; `prune` / `metrics` / `build-identity` / `health` /
/// `trunk-bypass` / `improvement` / `verify` / `tokens` / `families` are read or
/// hygiene verbs that append no success event; `audit` emits only a `blocked` arm;
/// `human.review` records the OPERATOR'S DECISION as its outcome, not a machine
/// verdict.
///
/// `audit-record` is the one `AliasToken`: `app/audit.rs:351-353` writes
/// `outcome:"passed"` on a passing verdict and `"failed"` on a restart, so a global
/// `outcome == "success"` predicate would exclude EVERY audit success from the
/// numerator — the very defect this AC exists to remove, one action deep.
pub(crate) const OUTCOME_EVENT_MAP: &[(&str, OutcomeEvent)] = &[
    ("context", OutcomeEvent::None),
    ("create-issue", OutcomeEvent::Same),
    ("edit-issue", OutcomeEvent::Alias("issue.edited")),
    ("link-revision", OutcomeEvent::Alias("feature.revised")),
    ("comment", OutcomeEvent::Same),
    ("post-comments", OutcomeEvent::Alias("comment")),
    ("reconcile-verdict", OutcomeEvent::Alias("verdict.reconciled")),
    ("record-improvement", OutcomeEvent::Alias("pipeline.improvement")),
    ("transition", OutcomeEvent::Same),
    ("block", OutcomeEvent::Same),
    ("unblock", OutcomeEvent::Same),
    ("close-issue", OutcomeEvent::Same),
    ("create-worktree", OutcomeEvent::Same),
    ("remove-worktree", OutcomeEvent::Same),
    ("update-plan", OutcomeEvent::Same),
    ("triage-init", OutcomeEvent::Same),
    ("tests-commit", OutcomeEvent::Same),
    ("prune", OutcomeEvent::None),
    ("metrics", OutcomeEvent::None),
    ("build-identity", OutcomeEvent::None),
    ("audit", OutcomeEvent::None),
    ("audit-record", OutcomeEvent::AliasToken("audit.verdict", "passed")),
    ("upload-evidence", OutcomeEvent::Same),
    ("health", OutcomeEvent::None),
    ("trunk-bypass", OutcomeEvent::None),
    ("improvement", OutcomeEvent::None),
    ("verify", OutcomeEvent::None),
    ("hardening-lock-open-issues", OutcomeEvent::Alias("hardening.lock-open-issues")),
    ("interaction-limit", OutcomeEvent::Same),
    ("close-dependabot-prs", OutcomeEvent::Same),
    ("set-permission", OutcomeEvent::Same),
    ("human.review", OutcomeEvent::None),
    ("dispatch", OutcomeEvent::Alias("dispatch.recorded")),
    ("dispatch-superseded", OutcomeEvent::Alias("dispatch.superseded")),
    ("dispatch-session", OutcomeEvent::Alias("dispatch.session")),
    ("tokens", OutcomeEvent::None),
    ("families", OutcomeEvent::None),
    ("maint-pr-waive", OutcomeEvent::Alias("maint-pr.waived")),
    ("maint-pr", OutcomeEvent::Same),
    ("land-machine-pr", OutcomeEvent::Same),
    ("sync-spec-branch", OutcomeEvent::Alias("spec-branch.synced")),
    ("align-root", OutcomeEvent::Alias("root.aligned")),
    ("spike-decide", OutcomeEvent::Alias("spike.decided")),
];


/// The map's row for an ACTION name (never for an alias — a refusal event carries
/// the action name, so keying the failure arm on the alias would miss it).
pub(crate) fn outcome_row(action: &str) -> Option<&'static OutcomeEvent> {
    OUTCOME_EVENT_MAP.iter().find(|(name, _)| *name == action).map(|(_, kind)| kind)
}


/// Is this action's outcome OBSERVABLE — i.e. does its row name a success event
/// (`Same` / `Alias` / `AliasToken`)? A `None` row has no observable outcome, so
/// both its failures and its refusals are `unmeasured`, never in the denominator.
pub(crate) fn outcome_observable(action: &str) -> bool {
    matches!(
        outcome_row(action),
        Some(OutcomeEvent::Same) | Some(OutcomeEvent::Alias(_)) | Some(OutcomeEvent::AliasToken(_, _))
    )
}


/// The ACTION whose SUCCESS record arrives under this event name — the `MAPPED` set
/// of the contract. (`comment` is both an action name and the `post-comments` alias;
/// this is evaluated per EVENT, so one event still counts once.)
pub(crate) fn mapped_action_for(event_name: &str) -> Option<&'static str> {
    OUTCOME_EVENT_MAP.iter().find_map(|(action, kind)| {
        let name = match kind {
            OutcomeEvent::Same => *action,
            OutcomeEvent::Alias(alias) => *alias,
            OutcomeEvent::AliasToken(alias, _) => *alias,
            OutcomeEvent::None => return None,
        };
        if name == event_name { Some(*action) } else { None }
    })
}


/// The token this action's SUCCESS record carries — read PER ROW (R-1.13), never as a
/// global `outcome == "success"`. `None` for a `None` row (no success record exists).
pub(crate) fn success_token(action: &str) -> Option<&'static str> {
    match outcome_row(action) {
        Some(OutcomeEvent::Same) | Some(OutcomeEvent::Alias(_)) => Some("success"),
        Some(OutcomeEvent::AliasToken(_, token)) => Some(token),
        _ => None,
    }
}


/// How one record is dispositioned by K1. Exactly one class per event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum OutcomeClass {
    /// A mapped success event carrying ITS ROW'S success token.
    Success,
    /// An attributable failure: a `state_machine.failure` on an observable action, or
    /// a `FAILURE_TOKENS` outcome (`blocked` **or** `failed`) on a declared action's
    /// own or mapped event name.
    Failure,
    /// A failure naming no declared action — the largest failure class, kept in the
    /// denominator.
    UnknownAction,
    /// A record that cannot be placed on either side (an unattributable failure, a
    /// `None`-row failure, a `None`-row failure token) — counted, never in the
    /// denominator.
    Unmeasured,
    /// Neither side: not an outcome record at all.
    Neither,
}


/// The K1 predicate — the contract, implemented once.
///
/// Three traps this shape survives, each of which a plausible-looking alternative
/// falls into:
/// 1. `FAILURE_TOKENS` ALONE would also catch `state_machine.call`'s entry-guard
///    verdict, which AC1 forbids on either side. It is in neither `MAPPED` nor `OWN`,
///    so neither arm can reach it — no special case.
/// 2. `event_name == "block"` as a failure predicate would put the `block` ACTION's
///    own event (`outcome: "success"`) on the failure side. It never carries a
///    failure token, so the token arm cannot reach it either.
/// 3. The failure arm reads `MAPPED ∪ OWN`, never `ACTION_SPECS` alone: an
///    `audit.verdict` restart arrives under the ALIAS name (`audit.verdict`) and the
///    action returns `Ok(())`, so no `state_machine.failure` follows it.
pub(crate) fn classify_outcome(e: &ReadEvent) -> OutcomeClass {
    // (1) The one event that reports an action's own failure.
    if e.event_name == "state_machine.failure" {
        return match e.attributes.get("action") {
            // Unattributable: the best-effort project-Status sync records
            // `site=sync-project-status` with NO `action`, and it is a failure of a
            // SIDE EFFECT, not of the action that triggered it.
            None => OutcomeClass::Unmeasured,
            Some(action) if action_spec(action).is_none() => OutcomeClass::UnknownAction,
            Some(action) if outcome_observable(action) => OutcomeClass::Failure,
            Some(_) => OutcomeClass::Unmeasured,
        };
    }
    // (2) A SUCCESS: the row's mapped event name carrying THAT ROW'S success token.
    if let Some(action) = mapped_action_for(&e.event_name) {
        if success_token(action) == Some(e.outcome.as_str()) {
            return OutcomeClass::Success;
        }
    }
    // (3) A FAILURE TOKEN on a declared action's mapped or own name. Both halves are
    // real: `audit.verdict`/`failed` (a restart) arrives under the alias, and
    // `remove-worktree`/`failed` arrives under the action name with a non-`blocked`
    // token. A `None` row's failure token is UNCCOUNTABLE (R-1.4), never a failure.
    if FAILURE_TOKENS.contains(&e.outcome.as_str()) {
        if outcome_observable(&e.event_name) {
            return OutcomeClass::Failure;
        }
        if let Some(action) = mapped_action_for(&e.event_name) {
            return if outcome_observable(action) { OutcomeClass::Failure } else { OutcomeClass::Unmeasured };
        }
        if matches!(outcome_row(&e.event_name), Some(OutcomeEvent::None)) {
            return OutcomeClass::Unmeasured;
        }
    }
    OutcomeClass::Neither
}


/// The ACTION this record is an own/mapped FAILURE-TOKEN record of, or `None` when it
/// is not one (a success, a dispatcher `state_machine.failure`, or a `None`-row
/// record). Used only to pair a self-recorded failure with the dispatcher's record
/// for the same call (`double_recorded`).
fn own_failure_action(e: &ReadEvent) -> Option<&'static str> {
    if !FAILURE_TOKENS.contains(&e.outcome.as_str()) {
        return None;
    }
    if outcome_observable(&e.event_name) {
        // The event name IS the action name — resolve it to the map's own spelling.
        return OUTCOME_EVENT_MAP.iter().find(|(name, _)| *name == e.event_name).map(|(name, _)| *name);
    }
    mapped_action_for(&e.event_name)
}


/// K1 — tool-call accuracy over action OUTCOMES.
#[derive(Debug, Default, Clone, PartialEq)]
pub(crate) struct ToolCallAccuracy {
    pub(crate) numerator: usize,
    pub(crate) denominator: usize,
    pub(crate) unknown_action: usize,
    pub(crate) unmeasured: usize,
    /// `(issue, action)` of every own/mapped failure-token record seen.
    own_failures: HashSet<(String, String)>,
    /// `(issue, action)` of every attributable dispatcher failure seen (may repeat —
    /// the RECORD is the unit).
    dispatcher_failures: Vec<(String, String)>,
}


impl ToolCallAccuracy {
    /// Fold one record into the population. `Neither` records are invisible.
    pub(crate) fn observe(&mut self, e: &ReadEvent) {
        let issue = e.entity.as_ref().and_then(|x| x.issue_id.clone()).unwrap_or_default();
        match classify_outcome(e) {
            OutcomeClass::Success => { self.numerator += 1; self.denominator += 1; }
            OutcomeClass::Failure => {
                self.denominator += 1;
                if let Some(action) = own_failure_action(e) {
                    self.own_failures.insert((issue.clone(), action.to_string()));
                }
                if e.event_name == "state_machine.failure" {
                    if let Some(action) = e.attributes.get("action") {
                        self.dispatcher_failures.push((issue, action.clone()));
                    }
                }
            }
            OutcomeClass::UnknownAction => { self.unknown_action += 1; self.denominator += 1; }
            OutcomeClass::Unmeasured => { self.unmeasured += 1; }
            OutcomeClass::Neither => {}
        }
    }

    /// The count of the ONE documented over-count (R-1.14): a `state_machine.failure`
    /// whose action ALSO self-recorded a failure token on the same issue. Both records
    /// stay in the denominator — a suppression rule cannot distinguish this pair from
    /// the same action failing BEFORE its own match and producing only the dispatcher
    /// record — so the over-count is made VISIBLE here instead of hidden. It does not
    /// enter the numerator or the denominator, and the rate errs LOW (the safe
    /// direction for a metric whose failure mode is reading green).
    pub(crate) fn double_recorded(&self) -> usize {
        self.dispatcher_failures.iter().filter(|(issue, action)| {
            self.own_failures.contains(&(issue.clone(), action.clone()))
        }).count()
    }

    /// `numerator / denominator`, or `None` over a zero denominator. `unknown_action`
    /// is a SUBSET of the denominator (it is a failure), and `unmeasured` is not in
    /// it — so the rate can never exceed 1.
    pub(crate) fn rate(&self) -> Option<f64> {
        if self.denominator == 0 { None } else { Some(self.numerator as f64 / self.denominator as f64) }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.denominator == 0 { "unestablished" } else { "present" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "numerator": self.numerator,
            "denominator": self.denominator,
            "rate": self.rate(),
            "unknown_action": self.unknown_action,
            "unmeasured": self.unmeasured,
            // R-1.1 / R-1.14: the visible pair count. It does NOT enter the numerator
            // or the denominator — it exists so the over-count is stated, not hidden.
            "double_recorded": self.double_recorded(),
            "state": self.state(),
        })
    }

    /// The human rendering. TWO arms with pinned shapes: the measured arm states its
    /// numerator, denominator and the literal phrase `action outcomes`; the
    /// unestablished arm renders `unmeasured (0 action outcomes)` and **must not**
    /// render an `unmeasured` count at all (the word `absent` belongs to K5's
    /// components, never here).
    pub(crate) fn human_lines(&self) -> Vec<String> {
        let mut out = Vec::new();
        match self.rate() {
            Some(r) => out.push(format!(
                "Tool-call accuracy: {:.1}% ({}/{} action outcomes; unknown_action {}; unmeasured {})",
                r * 100.0, self.numerator, self.denominator, self.unknown_action, self.unmeasured
            )),
            None => out.push("Tool-call accuracy: unmeasured (0 action outcomes)".to_string()),
        }
        // R-1.8 — the documented gaps, stated beside the figure rather than hidden in
        // a bucket. A bucket that swallowed this class is the hiding place AC1 forbids.
        // The third clause is R-1.14's consequence: an action that records its own
        // failure and THEN bails contributes two records for one call, so the rate is
        // over records and errs LOW, never high. Stating it is the point — the
        // alternative (a suppression rule) would lose a real failure class.
        out.push(
            "  coverage: an action with no outcome event (e.g. `health`) is a silent no-op — no outcome event is \
             recorded, so it is not counted; the unit is the outcome RECORD, not the invocation (the log carries \
             no invocation id), so an action that records its own failure and then bails contributes two records \
             and the rate errs LOW, never high (see `double_recorded`)."
                .to_string(),
        );
        out
    }
}


// ── K2 — pass^k ──────────────────────────────────────────────────────────────

/// The default run count. `k` is a QUEUE depth, not a retry budget: `p^k` is the
/// chance that `k` consecutive independent runs all pass first time.
pub(crate) const DEFAULT_K: u32 = 3;
pub(crate) const K_MIN: u32 = 1;
pub(crate) const K_MAX: u32 = 20;


/// Parse `--k <N>`. Out-of-range and non-numeric values are REFUSED BY NAME —
/// never clamped (a clamp fabricates a population) and never defaulted.
pub(crate) fn parse_k(raw: &str) -> anyhow::Result<u32> {
    let n: u32 = raw.trim().parse().map_err(|_| anyhow::anyhow!(
        "--k must be an integer in {}..={} (got {:?})", K_MIN, K_MAX, raw
    ))?;
    if !(K_MIN..=K_MAX).contains(&n) {
        anyhow::bail!(
            "--k must be in {}..={} (got {}); a value outside the range is refused, never clamped",
            K_MIN, K_MAX, n
        );
    }
    Ok(n)
}


/// The `k` this invocation asked for (defaulting to [`DEFAULT_K`]).
pub(crate) fn requested_k(raw: Option<&str>) -> anyhow::Result<u32> {
    match raw {
        Some(r) => parse_k(r),
        None => Ok(DEFAULT_K),
    }
}


/// K2 — pass^k over the observed first-pass rate.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct PassK {
    /// The observed first-pass rate (`health`'s JSON `first_pass_rate`) — `None`
    /// when there is no spec population.
    pub(crate) p: Option<f64>,
    pub(crate) k: u32,
}


impl PassK {
    /// `p^k`, derived at read time — there is no constant in the computation, so a
    /// changed `p` changes the figure. `None` (never `0`) when there is no population
    /// OR nothing passed: `0^k` is a measured zero, and this KPI exists to plan a
    /// queue, so a measured zero is `unmeasured` here.
    pub(crate) fn value(&self) -> Option<f64> {
        match self.p {
            None => None,
            Some(p) if p <= 0.0 => None,
            Some(p) => Some(p.powi(self.k as i32)),
        }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.value().is_some() { "present" } else { "unestablished" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "p": self.p,
            "k": self.k,
            "value": self.value(),
            "state": self.state(),
        })
    }

    /// The human line — the EXPONENT moves with `k` (`Pass^5`), so a `--k` that
    /// never reached the verb is visible.
    pub(crate) fn human_line(&self) -> String {
        let p_text = match self.p {
            Some(p) => format!("p={:.1}%", p * 100.0),
            None => "p unmeasured".to_string(),
        };
        match self.value() {
            Some(v) => format!("Pass^{}: {:.1}% ({}, k={})", self.k, v * 100.0, p_text, self.k),
            None => format!("Pass^{}: unmeasured ({}, k={})", self.k, p_text, self.k),
        }
    }
}


// ── K4 — latency percentiles ─────────────────────────────────────────────────

/// The percentile method, stated in BOTH renderings (one string, so the two cannot
/// disagree). Nearest-rank, not linear interpolation: it needs no interpolation
/// constant, always returns an OBSERVED value, cannot land outside the observed
/// range, and is reproducible by hand — so a pin can assert an exact value.
pub(crate) const LATENCY_METHOD: &str = "nearest-rank (inverse empirical CDF): p_q = sorted[ceil(q*n)-1]; p50 floor n>=3, p95 floor n>=20; below the floor the percentile is null";

/// Below this many observations a median is not a median.
pub(crate) const P50_FLOOR: usize = 3;
/// Below this many observations nearest-rank p95 IS the sample maximum — one tail
/// observation presented as a percentile.
pub(crate) const P95_FLOOR: usize = 20;


/// Nearest-rank `p_q` over an ASCENDING slice: `sorted[ceil(q*n)-1]`.
///
/// The epsilon guard is load-bearing, not cosmetic: `q * n` is computed in binary
/// floating point, and `0.95 * 20` can land a few ulps ABOVE 19, which a bare
/// `ceil` would round up to 20 (the sample maximum instead of the 95th). Values
/// within `1e-9` of an integer are treated as that integer, which is what the
/// formula means.
pub(crate) fn nearest_rank(sorted: &[f64], q: f64) -> Option<f64> {
    let n = sorted.len();
    if n == 0 { return None; }
    let raw = q * n as f64;
    let rank = (raw - 1e-9).ceil() as usize;
    let idx = rank.max(1).min(n) - 1;
    Some(sorted[idx])
}


/// K4 — the latency distribution beside the mean.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Latency {
    pub(crate) n: usize,
    pub(crate) mean_hrs: Option<f64>,
    pub(crate) p50: Option<f64>,
    pub(crate) p95: Option<f64>,
}


impl Latency {
    /// From the SAME `cycle_hrs` vector the Little's Law mean uses — one vector, so
    /// `n` is `completed_specs` by construction rather than by a second derivation.
    pub(crate) fn from_cycles(cycles: &[f64]) -> Self {
        let mut sorted: Vec<f64> = cycles.to_vec();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let n = sorted.len();
        let mean_hrs = if n == 0 { None } else { Some(sorted.iter().sum::<f64>() / n as f64) };
        let p50 = if n >= P50_FLOOR { nearest_rank(&sorted, 0.5) } else { None };
        let p95 = if n >= P95_FLOOR { nearest_rank(&sorted, 0.95) } else { None };
        Latency { n, mean_hrs, p50, p95 }
    }

    pub(crate) fn p50_state(&self) -> &'static str {
        if self.p50.is_some() { "present" } else { "unmeasured" }
    }

    pub(crate) fn p95_state(&self) -> &'static str {
        if self.p95.is_some() { "present" } else { "unmeasured" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "n": self.n,
            "mean_hrs": self.mean_hrs,
            "p50_hrs": self.p50,
            "p95_hrs": self.p95,
            "p50_state": self.p50_state(),
            "p95_state": self.p95_state(),
            "method": LATENCY_METHOD,
        })
    }

    /// The human line. The METHOD string is embedded byte-identically (K4-8), so the
    /// two renderings cannot drift.
    pub(crate) fn human_line(&self) -> String {
        let p50 = match self.p50 {
            Some(v) => format!("p50 {:.1}h", v),
            None => "p50 unmeasured (n too small)".to_string(),
        };
        let p95 = match self.p95 {
            Some(v) => format!("p95 {:.1}h", v),
            None => "p95 unmeasured (n too small)".to_string(),
        };
        let mean = match self.mean_hrs {
            Some(v) => format!("mean {:.1}h", v),
            None => "mean unmeasured".to_string(),
        };
        format!("Latency: {}, {}, {} (n={}; {})", p50, p95, mean, self.n, LATENCY_METHOD)
    }
}


// ── K5 — human-intervention rate ─────────────────────────────────────────────

/// One component of the intervention rate. A component with zero events in the
/// population is `absent` with `count: null` — **never** `0`: an inferred
/// intervention is a fabricated numerator.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct InterventionComponent {
    pub(crate) count: Option<usize>,
}


impl InterventionComponent {
    pub(crate) fn new(count: usize) -> Self {
        InterventionComponent { count: if count == 0 { None } else { Some(count) } }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.count.is_some() { "present" } else { "absent" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({ "state": self.state(), "count": self.count })
    }

    /// The human fragment: the count, or the literal `absent`.
    pub(crate) fn human(&self, label: &str) -> String {
        match self.count {
            Some(n) => format!("{} {}", label, n),
            None => format!("{} absent", label),
        }
    }
}


/// K5 — the human-intervention rate over the SPEC population.
///
/// The rate dedupes per SPEC (a spec that needed two interventions counts once);
/// `raw_action_count` keeps every action, so the "twice in the raw count" clause is
/// observable without the reader adding two numbers. `manual close` is NOT a
/// component: `close-issue --to-phase done` always leaves the issue open for the
/// human, so a `close` component would read 100% by construction forever.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct HumanIntervention {
    pub(crate) intervened_specs: usize,
    pub(crate) denominator: usize,
    pub(crate) raw_action_count: usize,
    pub(crate) unblock: InterventionComponent,
    pub(crate) human_review: InterventionComponent,
}


impl HumanIntervention {
    pub(crate) fn rate(&self) -> Option<f64> {
        if self.denominator == 0 { None } else { Some(self.intervened_specs as f64 / self.denominator as f64) }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.rate().is_some() { "present" } else { "unestablished" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "rate": self.rate(),
            "intervened_specs": self.intervened_specs,
            "denominator": self.denominator,
            "state": self.state(),
            "raw_action_count": self.raw_action_count,
            "unblock_events": self.unblock.json(),
            "human_review_events": self.human_review.json(),
        })
    }

    pub(crate) fn human_line(&self) -> String {
        let components = format!("{}, {}", self.unblock.human("unblock"), self.human_review.human("human.review"));
        match self.rate() {
            Some(r) => format!(
                "Human intervention: {:.1}% ({}/{} specs; {})",
                r * 100.0, self.intervened_specs, self.denominator, components
            ),
            None => format!("Human intervention: unmeasured (0 specs; {})", components),
        }
    }
}


// ── #3452 — the operator's gate, the two throughputs and the named WIP set ───
//
// Pure, unit-tested derivations so `health.rs` has ONE binding per figure and the
// human and JSON renderings of a measure are built from the same struct — they
// cannot drift. The one-true literal block below is the ONLY spelling of every
// meaning/source string used in BOTH renderings (`health.rs` imports these).

/// The record files every new/changed figure is derived from (R-5.4).
pub(crate) const RECORD_SOURCE: &str = ".opencode/state/issues/*.jsonl";

/// The span the awaiting-operator measure names (R-1.1/R-1.2).
pub(crate) const AWAITING_OPERATOR_SPAN: &str = "backlog -> planning";

/// The unit the awaiting-operator measure names (R-1.1).
pub(crate) const AWAITING_OPERATOR_UNIT: &str = "hours";

/// What the awaiting-operator figure IS and IS NOT (R-6.1/R-6.2).
pub(crate) const AWAITING_OPERATOR_MEANING: &str = "the operator's intentional dwell between backlog and planning while a planned item waits for the operator to start implementation; not a defect, not pipeline-active time; included in wall-clock throughput; excluded from pipeline-active throughput, cycle time and Little's Law";

/// What the wall-clock throughput figure means — includes the gate (R-2.4/R-6.1).
pub(crate) const THROUGHPUT_WALL_MEANING: &str = "wall-clock throughput: spec issues divided by the arrival-window hours (first event of the earliest spec -> first event of the last-arriving spec); INCLUDES awaiting-operator time";

/// What the pipeline-active throughput figure means — excludes the gate (R-2.4/R-6.1).
pub(crate) const THROUGHPUT_ACTIVE_MEANING: &str = "pipeline-active throughput: completed specs divided by the hours during which at least one completed spec was in a planning -> terminal span (union of the completed specs' planning -> terminal intervals); EXCLUDES awaiting-operator time";

/// What the cycle-time figure means — excludes the gate (R-6.1).
pub(crate) const CYCLE_MEANING: &str = "cycle time W: mean per-spec hours from phase.started planning to the terminal event (close-issue or a passing audit.verdict) over completed specs; EXCLUDES awaiting-operator time";

/// The cycle window's literal name (R-4.2's `little_law.cycle_window`).
pub(crate) const CYCLE_WINDOW: &str = "planning -> terminal";

/// What the Little's Law rate input means — the pipeline-active rate (R-4.1/R-6.1).
pub(crate) const RATE_MEANING: &str = "lambda rate: completed specs divided by the pipeline-active window hours; EXCLUDES awaiting-operator time; identical to throughput_pipeline_active_per_hr";

/// What the WIP set means — and that the gate is excluded from it (R-3.4/R-6.1).
pub(crate) const WIP_MEANING: &str = "in-flight specs: spec issues whose latest phase.started is planning, implementation, testing or audit and which carry no terminal event (close-issue or a passing audit.verdict); awaiting-operator specs (latest phase.started backlog) are excluded";


/// R-1 — the operator's gate, read from the SAME dwell vector as the queue wait
/// (`phase.started backlog -> phase.started planning`; one vector, two views).
///
/// An anchor-less spec is EXCLUDED by the vector and never folded in as a 0 h
/// dwell: an empty vector is `hrs: None` + `state: "unestablished"`, never `0.0`.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct AwaitingOperator {
    pub(crate) hrs: Option<f64>,
    pub(crate) measured_specs: usize,
}


impl AwaitingOperator {
    /// From the shared dwell vector: mean over the anchor-bearing specs, or `None`
    /// over a zero population (the four-state rule: null + state, never a 0).
    pub(crate) fn from_waits(waits: &[f64]) -> Self {
        let n = waits.len();
        let hrs = if n == 0 { None } else { Some(waits.iter().sum::<f64>() / n as f64) };
        AwaitingOperator { hrs, measured_specs: n }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.hrs.is_some() { "present" } else { "unestablished" }
    }

    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "hrs": self.hrs,
            "meaning": AWAITING_OPERATOR_MEANING,
            "measured_specs": self.measured_specs,
            "source": RECORD_SOURCE,
            "span": AWAITING_OPERATOR_SPAN,
            "state": self.state(),
            "unit": AWAITING_OPERATOR_UNIT,
        })
    }

    /// Two arms with pinned shapes: the measured line names unit, population, span
    /// and meaning; the unmeasured line prints `n/a` with the 0 population and
    /// `not 0h` — never a fabricated figure.
    pub(crate) fn human_lines(&self) -> Vec<String> {
        match self.hrs {
            Some(hrs) => vec![format!(
                "Awaiting operator: {:.1}h avg ({}, {} measured specs) — {} [record: {}]",
                hrs, AWAITING_OPERATOR_SPAN, self.measured_specs, AWAITING_OPERATOR_MEANING, RECORD_SOURCE
            )],
            None => vec![format!(
                "Awaiting operator: n/a ({}, 0 measured specs) — no spec carries both a backlog anchor and a planning start; the operator's intentional dwell is unmeasured, not 0h [record: {}]",
                AWAITING_OPERATOR_SPAN, RECORD_SOURCE
            )],
        }
    }
}


/// R-2.4 — pipeline-active throughput: completed specs over the UNION of each
/// completed spec's `[phase.started planning, terminal]` interval.
///
/// Overlapping intervals are merged (an overlap is counted once); disjoint
/// intervals keep their gap uncounted. The union is positive for any completed
/// spec, so `completed_specs >= 1` always yields a measured rate — the Little's
/// Law verdict floor (`>= 2`) is NOT part of this type.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct PipelineActiveThroughput {
    pub(crate) per_hr: Option<f64>,
    pub(crate) window_hrs: Option<f64>,
    pub(crate) specs: usize,
}


impl PipelineActiveThroughput {
    /// Fold a slice of `(planning_start_secs, terminal_secs)` intervals: merge
    /// overlaps, sum the merged lengths / 3600, divide the spec count by that
    /// window. Zero intervals → all `None` + `unestablished`, never a 0.0.
    pub(crate) fn from_intervals(intervals: &[(i64, i64)]) -> Self {
        let specs = intervals.len();
        if specs == 0 {
            return PipelineActiveThroughput { per_hr: None, window_hrs: None, specs: 0 };
        }
        let mut sorted: Vec<(i64, i64)> = intervals.to_vec();
        sorted.sort_by_key(|&(start, end)| (start, end));
        let mut union_secs: i64 = 0;
        let mut current: Option<(i64, i64)> = None;
        for (start, end) in sorted {
            if end <= start { continue; }
            match current {
                None => current = Some((start, end)),
                Some((cur_start, cur_end)) => {
                    if start <= cur_end {
                        current = Some((cur_start, cur_end.max(end)));
                    } else {
                        union_secs += cur_end - cur_start;
                        current = Some((start, end));
                    }
                }
            }
        }
        if let Some((cur_start, cur_end)) = current { union_secs += cur_end - cur_start; }
        if union_secs <= 0 {
            return PipelineActiveThroughput { per_hr: None, window_hrs: None, specs };
        }
        let window_hrs = union_secs as f64 / 3600.0;
        PipelineActiveThroughput {
            per_hr: Some(specs as f64 / window_hrs),
            window_hrs: Some(window_hrs),
            specs,
        }
    }

    pub(crate) fn state(&self) -> &'static str {
        if self.per_hr.is_some() { "present" } else { "unestablished" }
    }

    /// The six flat health leaves (the `throughput_pipeline_active_*` family) in
    /// the published contract — merged into the health report map directly.
    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "throughput_pipeline_active_meaning": THROUGHPUT_ACTIVE_MEANING,
            "throughput_pipeline_active_per_hr": self.per_hr,
            "throughput_pipeline_active_source": RECORD_SOURCE,
            "throughput_pipeline_active_specs": self.specs,
            "throughput_pipeline_active_state": self.state(),
            "throughput_pipeline_active_window_hrs": self.window_hrs,
        })
    }

    pub(crate) fn human_lines(&self) -> Vec<String> {
        match (self.per_hr, self.window_hrs) {
            (Some(per_hr), Some(window_hrs)) => vec![format!(
                "Throughput (pipeline-active, excludes awaiting-operator): {:.3} issues/hr ({} completed specs over {:.1}h pipeline-active window — union of each completed spec's planning -> terminal interval) — {} [record: {}]",
                per_hr, self.specs, window_hrs, THROUGHPUT_ACTIVE_MEANING, RECORD_SOURCE
            )],
            _ => vec![format!(
                "Throughput (pipeline-active, excludes awaiting-operator): unmeasured (0 completed specs — no pipeline-active window) — {} [record: {}]",
                THROUGHPUT_ACTIVE_MEANING, RECORD_SOURCE
            )],
        }
    }
}


/// R-3 — the named WIP set: `(issue_id, latest_phase_started)` pairs already
/// filtered to the active four phases with no terminal event, sorted ascending by
/// NUMERIC issue id (never read_dir order; unequal-length ids must not sort
/// lexicographically). An empty set is an established `0`, never `n/a`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct WipSet {
    entries: Vec<(String, String)>,
}


impl WipSet {
    pub(crate) fn new(pairs: Vec<(String, String)>) -> Self {
        let mut entries = pairs;
        entries.sort_by(|a, b| match (a.0.parse::<u128>(), b.0.parse::<u128>()) {
            (Ok(x), Ok(y)) => x.cmp(&y),
            (Ok(_), Err(_)) => std::cmp::Ordering::Less,
            (Err(_), Ok(_)) => std::cmp::Ordering::Greater,
            (Err(_), Err(_)) => a.0.cmp(&b.0),
        });
        WipSet { entries }
    }

    pub(crate) fn count(&self) -> usize {
        self.entries.len()
    }

    /// `[{"issue": "<id>", "phase": "<phase>"}]` in the same order as the human
    /// member lines; `[]` when the set is empty.
    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::Value::Array(
            self.entries.iter().map(|(issue, phase)| serde_json::json!({
                "issue": issue,
                "phase": phase,
            })).collect(),
        )
    }

    /// The `WIP:` header (with the meaning literal) + one `  #<issue>  <phase>`
    /// line per entry. Empty: the header alone, with the literal `0`.
    pub(crate) fn human_lines(&self) -> Vec<String> {
        let mut lines = vec![format!("WIP: {} in flight — {}", self.count(), WIP_MEANING)];
        for (issue, phase) in &self.entries {
            lines.push(format!("  #{}  {}", issue, phase));
        }
        lines
    }
}


// ── Tests — the four KPIs' arithmetic, executable without a harness ──────────

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(name: &str, outcome: &str, attrs: &[(&str, &str)]) -> ReadEvent {
        ReadEvent {
            ts: "2026-01-01T00:00:00+00:00".to_string(),
            event_name: name.to_string(),
            actor: "orchestrator".to_string(),
            phase: "implementation".to_string(),
            outcome: outcome.to_string(),
            message: String::new(),
            entity: None,
            attributes: attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        }
    }

    fn observe_all(events: &[ReadEvent]) -> ToolCallAccuracy {
        let mut acc = ToolCallAccuracy::default();
        for e in events { acc.observe(e); }
        acc
    }

    /// `n` mapped successes of one action. `ReadEvent` is not `Clone` (it is a
    /// read-side type owned by `app/metrics.rs`), so a fixture is BUILT per leg
    /// rather than cloned.
    fn successes(action: &str, n: usize) -> Vec<ReadEvent> {
        (0..n).map(|_| ev(action, "success", &[])).collect()
    }

    // ── K1 ──

    #[test]
    fn k1_map_is_total_and_ordered_over_action_specs() {
        let map_names: Vec<&str> = OUTCOME_EVENT_MAP.iter().map(|(n, _)| *n).collect();
        let spec_names: Vec<&str> = ACTION_SPECS.iter().map(|s| s.name).collect();
        assert_eq!(map_names.len(), spec_names.len(), "map rows={} action specs={}", map_names.len(), spec_names.len());
        assert_eq!(map_names, spec_names, "OUTCOME_EVENT_MAP must be ordered-equal to ACTION_SPECS");
    }

    #[test]
    fn k1_map_kind_counts_are_a_recount_of_the_table() {
        let alias = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::Alias(_))).count();
        let alias_token = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::AliasToken(_, _))).count();
        let none = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::None)).count();
        let same = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::Same)).count();
        assert_eq!(
            (alias, alias_token, none, same), (13, 1, 12, 17),
            "recount of the map must be 13 Alias + 1 AliasToken + 12 None + 17 Same"
        );
        assert_eq!(alias + alias_token + none + same, OUTCOME_EVENT_MAP.len());
        // The failure vocabulary is DECLARED, so widening it is a visible edit.
        assert_eq!(FAILURE_TOKENS, &["blocked", "failed"][..]);
    }

    #[test]
    fn k1_present_arm_counts_successes_and_failures() {
        let mut events = successes("transition", 12);
        // 2 unknown-action failures + 1 declared-action failure.
        events.push(ev("state_machine.failure", "failure", &[("action", "frobnicate")]));
        events.push(ev("state_machine.failure", "failure", &[("action", "frobnicate")]));
        events.push(ev("state_machine.failure", "failure", &[("action", "transition")]));
        let acc = observe_all(&events);
        assert_eq!((acc.numerator, acc.denominator, acc.unknown_action, acc.unmeasured), (12, 15, 2, 0));
        assert_eq!(acc.state(), "present");
        assert!((acc.rate().unwrap() - 0.8).abs() < 1e-12);
    }

    #[test]
    fn k1_unknown_actions_stay_in_the_denominator() {
        let mut events = successes("comment", 10);
        for _ in 0..2 { events.push(ev("state_machine.failure", "failure", &[("action", "transition")])); }
        for _ in 0..8 { events.push(ev("state_machine.failure", "failure", &[("action", "nope")])); }
        let acc = observe_all(&events);
        assert_eq!((acc.numerator, acc.denominator, acc.unknown_action), (10, 20, 8));
        assert!((acc.rate().unwrap() - 0.5).abs() < 1e-12, "a declared-only population would read 0.833");
    }

    #[test]
    fn k1_clean_store_is_one_and_unknown_action_is_a_literal_zero() {
        let acc = observe_all(&successes("comment", 20));
        assert_eq!((acc.numerator, acc.denominator, acc.unknown_action), (20, 20, 0));
        assert_eq!(acc.rate(), Some(1.0));
    }

    #[test]
    fn k1_none_row_outcomes_are_unmeasured_not_denominator() {
        let mut events = successes("transition", 10);
        for _ in 0..2 { events.push(ev("state_machine.failure", "failure", &[("action", "transition")])); }
        // A declared action whose map row is None: unobservable, so uncountable.
        events.push(ev("state_machine.failure", "failure", &[("action", "health")]));
        let acc = observe_all(&events);
        assert_eq!((acc.denominator, acc.unmeasured, acc.unknown_action), (12, 1, 0));
        // Leg 2: a `blocked` event on the declared None-row action `audit`.
        events.push(ev("audit", "blocked", &[]));
        let acc = observe_all(&events);
        assert_eq!((acc.denominator, acc.unmeasured), (12, 2));
    }

    #[test]
    fn k1_state_machine_call_is_on_neither_side_even_blocked() {
        let build = |calls: usize| -> Vec<ReadEvent> {
            let mut v = successes("transition", 12);
            for _ in 0..3 { v.push(ev("state_machine.failure", "failure", &[("action", "nope")])); }
            // 50 context reads, mixed success/blocked — the entry-guard arm included.
            for i in 0..calls {
                v.push(ev("state_machine.call", if i % 2 == 0 { "success" } else { "blocked" }, &[]));
            }
            v
        };
        let before = observe_all(&build(0));
        let after = observe_all(&build(50));
        assert_eq!(before, after, "state_machine.call must move no K1 figure");
        assert_eq!(after.denominator, 15);
    }

    #[test]
    fn k1_empty_population_is_unestablished_with_a_zero_denominator() {
        let events = vec![ev("state_machine.call", "success", &[]), ev("phase.started", "success", &[])];
        let acc = observe_all(&events);
        assert_eq!((acc.denominator, acc.state()), (0, "unestablished"));
        assert_eq!(acc.rate(), None);
        assert_eq!(acc.human_lines()[0], "Tool-call accuracy: unmeasured (0 action outcomes)");
        assert!(!acc.human_lines()[0].contains("unmeasured 0"));
        assert!(!acc.human_lines()[0].contains("absent"));
    }

    #[test]
    fn k1_old_three_failures_one_call_shape_stays_inside_zero_one() {
        let events = vec![
            ev("state_machine.failure", "failure", &[("action", "x")]),
            ev("state_machine.failure", "failure", &[("action", "y")]),
            ev("state_machine.failure", "failure", &[("action", "z")]),
            ev("state_machine.call", "success", &[]),
        ];
        let acc = observe_all(&events);
        assert_eq!(acc.denominator, 3);
        assert_eq!(acc.rate(), Some(0.0));
        assert!(acc.rate().unwrap() <= 1.0);
    }

    #[test]
    fn k1_sync_project_status_failure_is_unmeasured() {
        let mut events: Vec<ReadEvent> = (0..10).map(|_| ev("transition", "success", &[])).collect();
        events.push(ev("state_machine.failure", "failure", &[("site", "sync-project-status")]));
        let acc = observe_all(&events);
        assert_eq!((acc.denominator, acc.unmeasured, acc.unknown_action), (10, 1, 0));
        assert_eq!(acc.rate(), Some(1.0));
    }

    #[test]
    fn k1_refused_declared_action_is_a_failed_outcome_with_three_controls() {
        // One builder, so every leg differs from the reference store in exactly ONE way.
        let build = |refusals: usize, blocked_calls: usize, block_success: bool, alias_refusal: bool| -> Vec<ReadEvent> {
            let mut v = successes("comment", 10);
            v.push(ev("state_machine.failure", "failure", &[("action", "undeclared-thing")]));
            for _ in 0..refusals { v.push(ev("transition", "blocked", &[])); }
            for _ in 0..blocked_calls { v.push(ev("state_machine.call", "blocked", &[])); }
            if block_success { v.push(ev("block", "success", &[])); }
            if alias_refusal { v.push(ev("issue.edited", "blocked", &[])); }
            v
        };

        let acc = observe_all(&build(2, 0, false, false));
        assert_eq!((acc.numerator, acc.denominator, acc.unknown_action, acc.unmeasured), (10, 13, 1, 0));
        assert!((acc.rate().unwrap() - 10.0 / 13.0).abs() < 1e-12);

        // Control 1 (down-move): without the two refusals the rate reads 10/11.
        let twin = observe_all(&build(0, 0, false, false));
        assert_eq!((twin.numerator, twin.denominator), (10, 11));
        assert!(twin.rate().unwrap() > acc.rate().unwrap(), "adding refusals must move the rate DOWN");

        // Control 2: a `blocked` state_machine.call changes nothing.
        assert_eq!(observe_all(&build(2, 5, false, false)), acc);

        // Control 3: the `block` ACTION's own event is ONE success, never a failure.
        let b = observe_all(&build(2, 0, true, false));
        assert_eq!((b.numerator, b.denominator), (11, 14));
        assert_eq!(b.denominator - b.numerator, 3, "the failure count must stay 3");

        // The ALIAS-named failure token IS a failure now (R-1.10's `MAPPED ∪ OWN`
        // arm) — that is exactly how an `audit.verdict` restart is caught. An earlier
        // draft asserted the opposite (alias-named `blocked` inert); the Architect's
        // adjudication widened the arm on a handler read, so this leg asserts the new
        // rule instead of the retired one.
        let alias_failure = observe_all(&build(2, 0, false, true));
        assert_eq!((alias_failure.numerator, alias_failure.denominator), (10, 14));
        assert_eq!(alias_failure.denominator - alias_failure.numerator, 4, "3 failures + the alias-named one");
    }

    #[test]
    fn k1_human_review_decision_is_on_neither_side_but_a_reject_is_unmeasured() {
        let mut events = successes("comment", 4);
        events.push(ev("human.review", "success", &[("decision", "accept")]));
        events.push(ev("human.review", "failed", &[("decision", "reject")]));
        let acc = observe_all(&events);
        // `accept` is neither side; `reject` carries a FAILURE TOKEN on a `None` row,
        // so it is uncountable (R-1.4) — never a failure, never dropped.
        assert_eq!((acc.numerator, acc.denominator, acc.unmeasured), (4, 4, 1));
    }

    // R-1.13: the success token is read PER MAP ROW. `audit-record` writes
    // `outcome:"passed"`, so a global `outcome == "success"` predicate excluded every
    // audit success from the numerator — the defect this test pins.
    #[test]
    fn k1_audit_success_and_restart_are_visible() {
        let mut events = successes("transition", 4);
        events.push(ev("audit.verdict", "passed", &[]));
        events.push(ev("audit.verdict", "failed", &[]));
        let acc = observe_all(&events);
        assert_eq!((acc.numerator, acc.denominator), (5, 6));
        assert!((acc.rate().unwrap() - 5.0 / 6.0).abs() < 1e-12);

        // Leg 2: without the passing verdict the numerator drops to 4 over 5 — the
        // `passed` leg really moves the numerator (a constant would not).
        let mut no_pass = successes("transition", 4);
        no_pass.push(ev("audit.verdict", "failed", &[]));
        let acc2 = observe_all(&no_pass);
        assert_eq!((acc2.numerator, acc2.denominator), (4, 5));
        assert!((acc2.rate().unwrap() - 0.8).abs() < 1e-12);

        // Leg 3 (the None-row control): a `human.review` reject is unmeasured, not a
        // failure — it must not enter this denominator.
        let mut with_reject = successes("transition", 4);
        with_reject.push(ev("audit.verdict", "failed", &[]));
        with_reject.push(ev("human.review", "failed", &[("decision", "reject")]));
        let acc3 = observe_all(&with_reject);
        assert_eq!((acc3.denominator, acc3.unmeasured), (5, 1));
    }

    // R-1.14: an action that records its OWN failure token AND bails records TWO
    // failures for one call. Both count (the record is the unit) and the pair is
    // reported as `double_recorded` rather than suppressed.
    #[test]
    fn k1_self_recorded_failure_counts_with_the_dispatcher_record() {
        let mut events = successes("comment", 6);
        events.push(ev("remove-worktree", "failed", &[]));
        let acc = observe_all(&events);
        assert_eq!((acc.numerator, acc.denominator), (6, 7));
        assert!((acc.rate().unwrap() - 6.0 / 7.0).abs() < 1e-12);
        assert_eq!(acc.double_recorded(), 0, "no dispatcher record yet, so no pair");

        // Leg 2: the dispatcher appends its own `state_machine.failure` for the same
        // call (main.rs). BOTH records stay in the denominator; the pair is printed.
        let mut both = successes("comment", 6);
        both.push(ev("remove-worktree", "failed", &[]));
        both.push(ev("state_machine.failure", "failure", &[("action", "remove-worktree")]));
        let acc2 = observe_all(&both);
        assert_eq!((acc2.numerator, acc2.denominator), (6, 8));
        assert_eq!(acc2.double_recorded(), 1);

        // Control: a dispatcher failure with NO self-recorded twin is not a pair —
        // that is the shape a pre-match failure produces, which a suppression rule
        // would lose.
        let mut solo = successes("comment", 6);
        solo.push(ev("state_machine.failure", "failure", &[("action", "remove-worktree")]));
        let acc3 = observe_all(&solo);
        assert_eq!((acc3.numerator, acc3.denominator, acc3.double_recorded()), (6, 7, 0));
    }

    // ── K2 ──

    #[test]
    fn k2_is_derived_not_constant() {
        assert!((PassK { p: Some(0.5), k: 3 }.value().unwrap() - 0.125).abs() < 1e-12);
        assert!((PassK { p: Some(0.4), k: 3 }.value().unwrap() - 0.064).abs() < 1e-12);
        assert_eq!(PassK { p: Some(1.0), k: 3 }.value(), Some(1.0));
        assert!((PassK { p: Some(0.5), k: 5 }.value().unwrap() - 0.03125).abs() < 1e-12);
    }

    #[test]
    fn k2_unmeasured_arms_are_null_never_zero() {
        assert_eq!(PassK { p: None, k: 3 }.value(), None);
        assert_eq!(PassK { p: None, k: 3 }.state(), "unestablished");
        // Nothing passed: p is a MEASURED 0.0, the value is still null.
        let none_passed = PassK { p: Some(0.0), k: 3 };
        assert_eq!(none_passed.p, Some(0.0));
        assert_eq!(none_passed.value(), None);
        assert_eq!(none_passed.human_line(), "Pass^3: unmeasured (p=0.0%, k=3)");
        assert_eq!(PassK { p: None, k: 3 }.human_line(), "Pass^3: unmeasured (p unmeasured, k=3)");
    }

    #[test]
    fn k2_label_exponent_moves_with_k() {
        assert_eq!(PassK { p: Some(0.5), k: 3 }.human_line(), "Pass^3: 12.5% (p=50.0%, k=3)");
        assert_eq!(PassK { p: Some(0.5), k: 5 }.human_line(), "Pass^5: 3.1% (p=50.0%, k=5)");
    }

    #[test]
    fn k2_k_is_validated_by_name_never_clamped() {
        assert_eq!(parse_k("3").unwrap(), 3);
        assert_eq!(parse_k("20").unwrap(), 20);
        assert_eq!(parse_k("1").unwrap(), 1);
        for bad in ["0", "21", "abc", "", "-2", "3.5"] {
            let err = parse_k(bad).unwrap_err().to_string();
            assert!(err.contains("--k"), "the refusal must name --k: {err}");
        }
        assert_eq!(requested_k(None).unwrap(), DEFAULT_K);
    }

    // ── K4 ──

    #[test]
    fn k4_nearest_rank_reads_the_observed_value() {
        let sorted: Vec<f64> = vec![1.0, 2.0, 4.0, 9.0];
        assert_eq!(nearest_rank(&sorted, 0.5), Some(2.0));
        // The float-epsilon case: 0.95 * 20 must not round up to the maximum.
        let twenty: Vec<f64> = (1..=18).map(|v| v as f64).chain([100.0, 200.0]).collect();
        assert_eq!(nearest_rank(&twenty, 0.95), Some(100.0));
        assert_eq!(nearest_rank(&[], 0.5), None);
    }

    #[test]
    fn k4_exact_values_on_a_heavy_tailed_distribution() {
        let cycles: Vec<f64> = (1..=18).map(|v| v as f64).chain([100.0, 200.0]).collect();
        let l = Latency::from_cycles(&cycles);
        assert_eq!(l.n, 20);
        assert_eq!(l.p50, Some(10.0));
        assert_eq!(l.p95, Some(100.0), "a max implementation would read 200, interpolation 105");
        assert!((l.mean_hrs.unwrap() - 23.55).abs() < 1e-9);
        assert!(l.mean_hrs.unwrap() * 3.0 < l.p95.unwrap());
        assert_eq!((l.p50_state(), l.p95_state()), ("present", "present"));
    }

    #[test]
    fn k4_floors_are_inclusive_and_per_percentile() {
        // n=19: p50 measured, p95 unmeasured (nearest-rank p95 would BE the maximum).
        let nineteen: Vec<f64> = (1..=18).map(|v| v as f64).chain([100.0]).collect();
        let l = Latency::from_cycles(&nineteen);
        assert_eq!((l.p50, l.p95), (Some(10.0), None));
        assert_eq!((l.p50_state(), l.p95_state()), ("present", "unmeasured"));

        // n=10: the branch PAIR in one reading.
        let ten: Vec<f64> = (1..=10).map(|v| v as f64).collect();
        let l = Latency::from_cycles(&ten);
        assert_eq!((l.p50, l.p95), (Some(5.0), None));

        // n=3 (INCLUSIVE floor), cycles 2/4/9.
        let l = Latency::from_cycles(&[2.0, 4.0, 9.0]);
        assert_eq!((l.p50, l.p95), (Some(4.0), None));

        // n=2 and n=1: both unmeasured.
        assert_eq!(Latency::from_cycles(&[1.0, 5.0]).p50, None);
        assert_eq!(Latency::from_cycles(&[7.0]).p50, None);
        assert_eq!(Latency::from_cycles(&[7.0]).p95, None);
        assert_eq!(Latency::from_cycles(&[]).n, 0);
        assert_eq!(Latency::from_cycles(&[]).mean_hrs, None);
    }

    #[test]
    fn k4_method_string_is_in_both_renderings() {
        let l = Latency::from_cycles(&[1.0, 2.0, 3.0]);
        assert_eq!(l.json()["method"], serde_json::Value::from(LATENCY_METHOD));
        assert!(l.human_line().contains(LATENCY_METHOD), "the human line must carry the method byte-identically");
        assert!(LATENCY_METHOD.contains("nearest-rank"));
        assert!(LATENCY_METHOD.contains("n>=3") && LATENCY_METHOD.contains("n>=20"));
    }

    // ── K5 ──

    #[test]
    fn k5_components_are_separate_and_absent_is_not_zero() {
        let present = HumanIntervention {
            intervened_specs: 2,
            denominator: 4,
            raw_action_count: 2,
            unblock: InterventionComponent::new(1),
            human_review: InterventionComponent::new(1),
        };
        assert_eq!(present.rate(), Some(0.5));
        assert_eq!(present.raw_action_count, 2);
        assert_eq!(present.human_line(), "Human intervention: 50.0% (2/4 specs; unblock 1, human.review 1)");

        let absent = HumanIntervention {
            intervened_specs: 1,
            denominator: 4,
            raw_action_count: 1,
            unblock: InterventionComponent::new(1),
            human_review: InterventionComponent::new(0),
        };
        assert_eq!(absent.human_review.state(), "absent");
        assert_eq!(absent.human_review.count, None);
        assert_eq!(absent.json()["human_review_events"]["count"], serde_json::Value::Null);
        assert_eq!(absent.raw_action_count, 1);
        assert!(absent.human_line().contains("human.review absent"));
        assert!(!absent.human_line().contains("human.review 0"));
    }

    #[test]
    fn k5_empty_population_is_unestablished_never_zero() {
        let empty = HumanIntervention {
            intervened_specs: 0,
            denominator: 0,
            raw_action_count: 0,
            unblock: InterventionComponent::new(0),
            human_review: InterventionComponent::new(0),
        };
        assert_eq!(empty.rate(), None);
        assert_eq!(empty.state(), "unestablished");
        assert!(empty.human_line().starts_with("Human intervention: unmeasured"));
        // A non-zero denominator with no intervention is a MEASURED zero.
        let clean = HumanIntervention { denominator: 4, ..empty.clone() };
        assert_eq!(clean.rate(), Some(0.0));
        assert_eq!(clean.state(), "present");
    }

    // ── #3452 — awaiting-operator, pipeline-active throughput, WIP set ──

    #[test]
    fn new_measures_literal_block_matches_the_published_contract() {
        assert_eq!(RECORD_SOURCE, ".opencode/state/issues/*.jsonl");
        assert_eq!(AWAITING_OPERATOR_SPAN, "backlog -> planning");
        assert_eq!(AWAITING_OPERATOR_UNIT, "hours");
        assert_eq!(CYCLE_WINDOW, "planning -> terminal");
        assert!(AWAITING_OPERATOR_MEANING.contains("intentional dwell"));
        assert!(AWAITING_OPERATOR_MEANING.contains("not a defect"));
        assert!(THROUGHPUT_WALL_MEANING.contains("INCLUDES awaiting-operator time"));
        assert!(THROUGHPUT_ACTIVE_MEANING.contains("EXCLUDES awaiting-operator time"));
        assert!(CYCLE_MEANING.contains("EXCLUDES awaiting-operator time"));
        assert!(RATE_MEANING.contains("EXCLUDES awaiting-operator time"));
        assert!(WIP_MEANING.contains("awaiting-operator specs (latest phase.started backlog) are excluded"));
    }

    #[test]
    fn awaiting_operator_present_renders_unit_population_span_and_meaning() {
        let ao = AwaitingOperator::from_waits(&[2.0, 4.0]);
        assert_eq!((ao.measured_specs, ao.hrs, ao.state()), (2, Some(3.0), "present"));
        let line = format!(
            "Awaiting operator: 3.0h avg (backlog -> planning, 2 measured specs) — {} [record: .opencode/state/issues/*.jsonl]",
            AWAITING_OPERATOR_MEANING
        );
        assert_eq!(ao.human_lines(), vec![line.clone()]);
        // R-6.1: the human meaning clause and the JSON meaning are the SAME literal.
        assert!(line.contains(AWAITING_OPERATOR_MEANING));
        let j = ao.json();
        let obj = j.as_object().expect("awaiting_operator json object");
        assert_eq!(obj.len(), 7, "exactly the published 7 keys");
        assert_eq!(j["hrs"].as_f64(), Some(3.0));
        assert_eq!(j["meaning"], serde_json::Value::from(AWAITING_OPERATOR_MEANING));
        assert_eq!(j["measured_specs"], serde_json::Value::from(2));
        assert_eq!(j["source"], serde_json::Value::from(RECORD_SOURCE));
        assert_eq!(j["span"], serde_json::Value::from(AWAITING_OPERATOR_SPAN));
        assert_eq!(j["state"], serde_json::Value::from("present"));
        assert_eq!(j["unit"], serde_json::Value::from(AWAITING_OPERATOR_UNIT));
    }

    #[test]
    fn awaiting_operator_unmeasured_is_null_and_never_zero_hours() {
        let ao = AwaitingOperator::from_waits(&[]);
        assert_eq!((ao.measured_specs, ao.hrs, ao.state()), (0, None, "unestablished"));
        assert_eq!(
            ao.human_lines(),
            vec![format!(
                "Awaiting operator: n/a (backlog -> planning, 0 measured specs) — no spec carries both a backlog anchor and a planning start; the operator's intentional dwell is unmeasured, not 0h [record: {}]",
                RECORD_SOURCE
            )]
        );
        assert!(!ao.human_lines()[0].contains("0.0h"));
        let j = ao.json();
        assert!(j["hrs"].is_null(), "an unestablished figure is null, never 0.0");
        assert_eq!(j["measured_specs"], serde_json::Value::from(0));
        assert_eq!(j["state"], serde_json::Value::from("unestablished"));
        assert_eq!(j["span"], serde_json::Value::from(AWAITING_OPERATOR_SPAN));
        assert_eq!(j["unit"], serde_json::Value::from(AWAITING_OPERATOR_UNIT));
    }

    #[test]
    fn pipeline_active_throughput_union_merges_overlaps_and_keeps_disjoint_gaps() {
        // Overlapping pair: 1 h + 1 h sharing 0.5 h -> union 1.5 h, NOT raw sum 2.0 h.
        let overlapping = PipelineActiveThroughput::from_intervals(&[(0, 3600), (1800, 5400)]);
        assert_eq!(overlapping.specs, 2);
        assert_eq!(overlapping.window_hrs, Some(1.5));
        assert_eq!(overlapping.per_hr, Some(2.0 / 1.5));
        assert_eq!(overlapping.state(), "present");
        // Nested interval: the inner one adds nothing to the union.
        let nested = PipelineActiveThroughput::from_intervals(&[(0, 7200), (1800, 3600)]);
        assert_eq!(nested.window_hrs, Some(2.0));
        assert_eq!(nested.per_hr, Some(1.0));
        // Disjoint intervals: the union equals the sum; the gap between them is not counted.
        let disjoint = PipelineActiveThroughput::from_intervals(&[(0, 3600), (7200, 10800)]);
        assert_eq!(disjoint.window_hrs, Some(2.0));
        assert_eq!(disjoint.per_hr, Some(1.0));
        // All-disjoint control: 3 x 1 h end-to-end -> 3.0 h, rate 1.0/hr.
        let three = PipelineActiveThroughput::from_intervals(&[(0, 3600), (3600, 7200), (7200, 10800)]);
        assert_eq!(three.window_hrs, Some(3.0));
        assert_eq!(three.per_hr, Some(1.0));
        // Unordered input gives the same union as sorted input.
        let unsorted = PipelineActiveThroughput::from_intervals(&[(7200, 10800), (0, 3600), (3600, 7200)]);
        assert_eq!(unsorted, three);
    }

    #[test]
    fn pipeline_active_throughput_single_completed_spec_is_still_measured() {
        // The rate is defined at one completed spec; the Little's Law verdict floor
        // (>= 2 completed specs) is NOT part of this type.
        let one = PipelineActiveThroughput::from_intervals(&[(0, 7200)]);
        assert_eq!((one.specs, one.window_hrs, one.per_hr), (1, Some(2.0), Some(0.5)));
        assert_eq!(one.state(), "present");
        assert_eq!(
            one.human_lines(),
            vec![format!(
                "Throughput (pipeline-active, excludes awaiting-operator): 0.500 issues/hr (1 completed specs over 2.0h pipeline-active window — union of each completed spec's planning -> terminal interval) — {} [record: {}]",
                THROUGHPUT_ACTIVE_MEANING, RECORD_SOURCE
            )]
        );
    }

    #[test]
    fn pipeline_active_throughput_unmeasured_arm_is_null_and_never_zero() {
        let none = PipelineActiveThroughput::from_intervals(&[]);
        assert_eq!((none.specs, none.window_hrs, none.per_hr), (0, None, None));
        assert_eq!(none.state(), "unestablished");
        assert_eq!(
            none.human_lines(),
            vec![format!(
                "Throughput (pipeline-active, excludes awaiting-operator): unmeasured (0 completed specs — no pipeline-active window) — {} [record: {}]",
                THROUGHPUT_ACTIVE_MEANING, RECORD_SOURCE
            )]
        );
        let j = none.json();
        assert_eq!(j.as_object().map(|o| o.len()), Some(6), "exactly the published 6 leaves");
        assert!(j["throughput_pipeline_active_per_hr"].is_null());
        assert!(j["throughput_pipeline_active_window_hrs"].is_null());
        assert_eq!(j["throughput_pipeline_active_specs"], serde_json::Value::from(0));
        assert_eq!(j["throughput_pipeline_active_state"], serde_json::Value::from("unestablished"));
        assert_eq!(j["throughput_pipeline_active_meaning"], serde_json::Value::from(THROUGHPUT_ACTIVE_MEANING));
        assert_eq!(j["throughput_pipeline_active_source"], serde_json::Value::from(RECORD_SOURCE));
    }

    #[test]
    fn pipeline_active_throughput_json_leaves_carry_the_measured_values() {
        let three = PipelineActiveThroughput::from_intervals(&[(0, 3600), (3600, 7200), (7200, 10800)]);
        let j = three.json();
        assert_eq!(j["throughput_pipeline_active_per_hr"].as_f64(), Some(1.0));
        assert_eq!(j["throughput_pipeline_active_window_hrs"].as_f64(), Some(3.0));
        assert_eq!(j["throughput_pipeline_active_specs"], serde_json::Value::from(3));
        assert_eq!(j["throughput_pipeline_active_state"], serde_json::Value::from("present"));
        assert_eq!(j["throughput_pipeline_active_meaning"], serde_json::Value::from(THROUGHPUT_ACTIVE_MEANING));
        assert_eq!(j["throughput_pipeline_active_source"], serde_json::Value::from(RECORD_SOURCE));
    }

    #[test]
    fn wip_set_sorts_numerically_and_renders_member_lines() {
        let wip = WipSet::new(vec![
            ("10".to_string(), "planning".to_string()),
            ("9".to_string(), "implementation".to_string()),
            ("100".to_string(), "testing".to_string()),
            ("2".to_string(), "audit".to_string()),
        ]);
        assert_eq!(wip.count(), 4);
        let j = wip.json();
        let arr = j.as_array().expect("in_flight json array");
        assert_eq!(arr.len(), 4);
        // Numeric ascending — the unequal-length pair ("9", "10") proves numeric over lexical.
        assert_eq!(arr[0], serde_json::json!({"issue": "2", "phase": "audit"}));
        assert_eq!(arr[1], serde_json::json!({"issue": "9", "phase": "implementation"}));
        assert_eq!(arr[2], serde_json::json!({"issue": "10", "phase": "planning"}));
        assert_eq!(arr[3], serde_json::json!({"issue": "100", "phase": "testing"}));
        // Exactly the two published keys per element.
        for el in arr {
            assert_eq!(el.as_object().map(|o| o.len()), Some(2));
        }
        let lines = wip.human_lines();
        assert_eq!(lines.len(), 5, "header + one member line per entry");
        assert_eq!(lines[0], format!("WIP: 4 in flight — {}", WIP_MEANING));
        assert_eq!(lines[1], "  #2  audit");
        assert_eq!(lines[2], "  #9  implementation");
        assert_eq!(lines[3], "  #10  planning");
        assert_eq!(lines[4], "  #100  testing");
    }

    #[test]
    fn wip_set_empty_renders_an_established_zero_with_no_members() {
        let empty = WipSet::new(Vec::new());
        assert_eq!(empty.count(), 0);
        assert_eq!(empty.json(), serde_json::json!([]));
        assert_eq!(
            empty.human_lines(),
            vec![format!("WIP: 0 in flight — {}", WIP_MEANING)],
            "the literal 0 with no member lines — never blank or n/a"
        );
    }
}

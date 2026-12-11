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
    /// The action's success event name IS the action name.
    Same,
    /// The success event name differs from the action name.
    Alias(&'static str),
    /// No SUCCESS event exists for this action (a read verb, or an action whose
    /// only recorded arm is a refusal / a decision).
    None,
}

/// The TOTAL outcome-event map: one row per `ACTION_SPECS` entry, in
/// `ACTION_SPECS` order. Every `Alias` names the event its handler appends on
/// success; every `None` names an action with no success record.
///
/// **Order is part of the contract** — the coverage pin asserts ORDERED equality
/// against `ACTION_SPECS`, so a new action without a row reddens and a reorder
/// reddens (a set comparison would let a silent re-key pass).
///
/// `None` rows (11): `context` records only `state_machine.call`, which AC1
/// excludes from both sides; `prune` / `metrics` / `build-identity` / `health` /
/// `trunk-bypass` / `improvement` / `verify` / `tokens` are read or hygiene verbs
/// that append no success event; `audit` emits only a `blocked` arm; `human.review`
/// records the OPERATOR'S DECISION as its outcome, not a machine verdict.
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
    ("audit-record", OutcomeEvent::Alias("audit.verdict")),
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
    ("maint-pr-waive", OutcomeEvent::Alias("maint-pr.waived")),
    ("maint-pr", OutcomeEvent::Same),
    ("land-machine-pr", OutcomeEvent::Same),
    ("sync-spec-branch", OutcomeEvent::Alias("spec-branch.synced")),
    ("align-root", OutcomeEvent::Alias("root.aligned")),
];


/// The map's row for an ACTION name (never for an alias — a refusal event carries
/// the action name, so keying the failure arm on the alias would miss it).
pub(crate) fn outcome_row(action: &str) -> Option<&'static OutcomeEvent> {
    OUTCOME_EVENT_MAP.iter().find(|(name, _)| *name == action).map(|(_, kind)| kind)
}


/// Is this action's outcome OBSERVABLE — i.e. does its row name a success event
/// (`Same` or `Alias`)? A `None` row has no observable outcome, so both its
/// failures and its refusals are `unmeasured`, never in the denominator.
pub(crate) fn outcome_observable(action: &str) -> bool {
    matches!(outcome_row(action), Some(OutcomeEvent::Same) | Some(OutcomeEvent::Alias(_)))
}


/// Is this EVENT name some row's success event name? (`comment` is both an action
/// name and the `post-comments` alias — one event still counts once, because this
/// is evaluated per EVENT.)
pub(crate) fn is_mapped_event(event_name: &str) -> bool {
    OUTCOME_EVENT_MAP.iter().any(|(action, kind)| match kind {
        OutcomeEvent::Same => *action == event_name,
        OutcomeEvent::Alias(alias) => *alias == event_name,
        OutcomeEvent::None => false,
    })
}


/// How one record is dispositioned by K1. Exactly one class per event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum OutcomeClass {
    /// A mapped success event with `outcome == "success"`.
    Success,
    /// An attributable failure: `state_machine.failure` on an observable action, or
    /// a `blocked` outcome on a DECLARED action's own event (a refused action).
    Failure,
    /// A failure naming no declared action — the largest failure class, kept in the
    /// denominator.
    UnknownAction,
    /// A record that cannot be placed on either side (an unattributable failure, a
    /// `None`-row failure, a `None`-row refusal) — counted, never in the denominator.
    Unmeasured,
    /// Neither side: not an outcome record at all.
    Neither,
}


/// The K1 predicate — the contract, implemented once.
///
/// Three traps this shape survives, each of which a plausible-looking alternative
/// falls into:
/// 1. `outcome == "blocked"` ALONE would also catch `state_machine.call`'s
///    entry-guard verdict, which AC1 forbids on either side. It is not a declared
///    action name, so neither arm can reach it — no special case.
/// 2. `event_name == "block"` as a failure predicate would put the `block` ACTION's
///    own event (`outcome: "success"`) on the failure side.
/// 3. The refusal arm keys on `ACTION_SPECS` membership of the EVENT's own name,
///    never on the map's success names: `audit-record` refuses AS `audit-record`
///    while its success is `audit.verdict`.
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
    let declared = action_spec(&e.event_name).is_some();
    if declared {
        if e.outcome == "blocked" {
            // A refused declared action IS a failed outcome (it is the dominant
            // refusal shape: the action appends `blocked` and returns `Ok(())`, so it
            // produces no `state_machine.failure` at all). A `None` row has no
            // observable outcome, so its refusal is uncountable too.
            return if outcome_observable(&e.event_name) { OutcomeClass::Failure } else { OutcomeClass::Unmeasured };
        }
        // `human.review` lands here with a `success`/`failed` DECISION as its
        // outcome; its row is `None`, so it stays on neither side.
        return if e.outcome == "success" && outcome_observable(&e.event_name) {
            OutcomeClass::Success
        } else {
            OutcomeClass::Neither
        };
    }
    // (2) An ALIAS success: the event is named for the action's success event, not
    // for the action. `state_machine.call` / `guard.fired` / `phase.started` are
    // not mapped names, so they fall through to `Neither`.
    if e.outcome == "success" && is_mapped_event(&e.event_name) {
        return OutcomeClass::Success;
    }
    OutcomeClass::Neither
}


/// K1 — tool-call accuracy over action OUTCOMES.
#[derive(Debug, Default, Clone, PartialEq)]
pub(crate) struct ToolCallAccuracy {
    pub(crate) numerator: usize,
    pub(crate) denominator: usize,
    pub(crate) unknown_action: usize,
    pub(crate) unmeasured: usize,
}


impl ToolCallAccuracy {
    /// Fold one record into the population. `Neither` records are invisible.
    pub(crate) fn observe(&mut self, e: &ReadEvent) {
        match classify_outcome(e) {
            OutcomeClass::Success => { self.numerator += 1; self.denominator += 1; }
            OutcomeClass::Failure => { self.denominator += 1; }
            OutcomeClass::UnknownAction => { self.unknown_action += 1; self.denominator += 1; }
            OutcomeClass::Unmeasured => { self.unmeasured += 1; }
            OutcomeClass::Neither => {}
        }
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
        out.push(
            "  coverage: an action with no outcome event (e.g. `health`) is a silent no-op — no outcome event is \
             recorded, so it is not counted; and the unit is the outcome RECORD, not the invocation (the log \
             carries no invocation id)."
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
        let none = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::None)).count();
        let same = OUTCOME_EVENT_MAP.iter().filter(|(_, k)| matches!(k, OutcomeEvent::Same)).count();
        assert_eq!((alias, none, same), (13, 11, 17), "recount of the map must be 13 Alias + 11 None + 17 Same");
        assert_eq!(alias + none + same, OUTCOME_EVENT_MAP.len());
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

        // The alias discriminator: a refusal named for an ALIAS success name is not a
        // declared action, so it enters neither side.
        assert_eq!(observe_all(&build(2, 0, false, true)), acc);
    }

    #[test]
    fn k1_human_review_decision_is_on_neither_side() {
        let mut events = successes("comment", 4);
        events.push(ev("human.review", "success", &[("decision", "accept")]));
        events.push(ev("human.review", "failed", &[("decision", "reject")]));
        let acc = observe_all(&events);
        assert_eq!((acc.numerator, acc.denominator, acc.unmeasured), (4, 4, 0));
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
}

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

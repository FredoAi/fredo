# Final Status Comment Template

> Drafted by the **Orchestrator** as `.opencode/tmp/<issue>/final-status.md`, posted as the `## Final Status` timeline comment by the `close-issue --to-phase done` action at the done close. **ONE closing comment** — it folds in the outcome, the doc-sync classification summary, the final metrics, and the merged PRs. Do **not** post a separate `## Status` doc-sync comment; the doc-sync summary belongs here.

## Outcome

- Audit verdict: **SUCCESS** — all N/N acceptance criteria evidenced; the feature is complete.
- <the shipped feature, one line, with the spec branch `spec/<N>`.>

## Doc sync

- **This section is machine-folded when a doc-sync draft exists.** The doc-sync summary is drafted to `.opencode/tmp/<N>/doc-sync.md` and folded into this section by the machine at the `close-issue --to-phase done` close — the same replace-in-place / append rule as `## Metrics`: when that draft exists the machine **replaces** this section in place (appending the section when the draft omits it), and when the draft is absent this section's text **stands** (the machine prints which arm it took, never silent). Do **not** post a separate doc-sync `## Status` comment — there is exactly ONE closing comment and the doc-sync summary belongs here.
- <the doc-sync classification summary: which product docs the merged diff touched — `ARCHITECTURE.md` / `CLI_GUIDE.md` / `SETUP.md` / `SECURITY.md` / `FAQ.md` — and that they merged in the SPEC MAINT PR `maint/<N>`. If no product docs were affected, say "no product docs affected".>

## Metrics

- **This section is machine-owned and mandatory.** The `## Metrics` body is not hand-written — the machine generates it at the `close-issue --to-phase done` close (from the issue's event log, `metrics --issue <N>`, and the token join) and folds it into the `## Final Status` comment. An Orchestrator draft can neither omit the block nor substitute hand-recalled numbers: when the draft omits a `## Metrics` section the machine **appends** the block, and when the draft supplies one the machine **replaces** that section in place.
- **Scope: per-spec only.** The block carries no pipeline-level figure — the whole-population `health` / `improvement` numbers (Little's Law, throughput, first-pass rate) do NOT belong in it and remain reachable through `--action health` / `--action improvement`.
- **`absent`, never `0`.** An unmeasured MEASUREMENT cell prints the literal `absent` (lowercase, no emphasis); only the enumerated COUNTS may legitimately read a measured `0`.
- **Token cells — the `--token-export` lever.** The closer may pass `--token-export <path>` (the telemetry-query skill's Recipe 18f export) to render MEASURED token cells; with no export supplied the token cells read `absent` and the close still succeeds.

The machine writes the `## Metrics` heading, then exactly this body (byte-literal markers are asserted by the QA rows):

```
**Per-spec KPIs (machine-computed):**

| KPI | Value | Source |
|---|---|---|
| events | <count> | metrics --issue |
| rework_loops | <count> | metrics --issue |
| blocked_count | <count> | metrics --issue |
| failures | <count> | metrics --issue |
| round | <count> | metrics --issue |
| phase_durations_min | <phase:min, … | absent> | metrics --issue |
| rework_root_causes | <cause=count, … | none> | metrics --issue |
| ad_hoc_scripts | <count> | metrics --issue |
| transitions | <count> | metrics --issue |
| guards_fired | <count> | event log |
| story_points | <n (self-reported) | absent> | event log |
| cycle_hrs | <h | absent> | event log |
| audit_verdict | <passed | failed | none> | event log |
| tokens | input <n|absent> / output <n|absent> / reasoning <n|absent> / cost <n|absent> | token join |

**Feature family (machine-computed):**

| Family | Slices | Sized | Story points | Tokens | Tokens/SP | Wall-clock | Pipeline-active |
|---|---|---|---|---|---|---|---|
| <family-key> | <n> | <n> | <n (self-reported)> | input <n|absent> / output <n|absent> / reasoning <n|absent> / cost <n|absent> | <n|absent> | <h|absent> | <h|absent> |
```

Per-spec column set: `| KPI | Value | Source |`, with the 14 row labels `events`, `rework_loops`, `blocked_count`, `failures`, `round`, `phase_durations_min`, `rework_root_causes`, `ad_hoc_scripts`, `transitions`, `guards_fired`, `story_points`, `cycle_hrs`, `audit_verdict`, `tokens`; `Source` is one of `metrics --issue`, `event log`, `token join`. Family column set: `| Family | Slices | Sized | Story points | Tokens | Tokens/SP | Wall-clock | Pipeline-active |`, read off the same family-rollup computation as the `families` verb.

## Merged PRs

- Spec PR: #<n> (`spec/<N>` → `main`) — merged.
- SPEC MAINT PR: #<n> (`maint/<N>`) — merged (the pipeline's own edits + the product docs).

## Handoff

- The issue is **closed** by the machine at the done close (`close-issue --to-phase done` sets Status `Done` and runs `gh issue close <N> --reason completed`) — no manual close step; the human reviews the finished feature afterwards, and the operator's accept/reject is recorded via `human.review`. `spec/<N>` is deleted (recreated from `origin/main` on a re-entry).

*Authored by Orchestrator*

# pipeline-machine-correctness — Regression

The "must not change" baseline for #3613 (slice 3) plus the prior suites this slice overlaps.
**Verification policy: `static`** (declared once in the plan's `## QA Expert` section). Tree
condition: the spec branch tip `spec/3613` with ST-2..ST-6 landed.

## Must not change

- [ ] **R-1 — the state machine stays dependency-free and warning-free.** No new crate in
  `.opencode/scripts/pipeline/Cargo.toml`; `.opencode/scripts/pipeline-state.rs` shim unchanged;
  `cargo build --manifest-path .opencode/scripts/pipeline/Cargo.toml` exits 0 with zero new
  warning lines; no added `#[allow(...)]`.
  **Reading:** the build output and `git diff origin/main HEAD -- .opencode/scripts/pipeline/src .opencode/scripts/pipeline-state.rs`.
  **Fails if:** a dependency, a warning line, an `#[allow(` line or a shim change appears.

- [ ] **R-2 — the offline harness is green with no skips.** `powershell -File .opencode/scripts/test-scripts.ps1`
  exits 0, `Passed:` equals `Total:`, no `Failed:` line, `Skipped:` 0; `Total:` is the fork-point
  baseline plus the new pins (delta named), never a hardcoded count.
  **Fails if:** any existing pin reddens or `Total:` shrinks (lost coverage).

- [ ] **R-3 — no product code, no human-owned file, no governed playbook, no Curator store.**
  `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks apps` prints NOTHING and
  `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks/references.md AGENTS.md opencode.json`
  prints NOTHING; command control:
  `git diff --name-only origin/main HEAD -- .opencode/scripts/check-playbook-ceilings.ps1` prints
  that path (non-empty).
  **Fails if:** a zero-diff path appears, or the control reads empty.

- [ ] **R-4 — the session literal vocabulary and bucket classification are unchanged.**
  `ses_…` / `unattributed` / `pending` / read-side `legacy` literals and their refusals, the
  `unattributed`/`pending`/`unreadable` classification, `absent`-never-`0`, and the
  `families`/`final_kpi` attributed-session arithmetic stay as shipped.
  **Reading:** the existing `pipeline-token-attribution` and `pipeline-health-measures` rows plus
  the harness pins.
  **Fails if:** a session-literal refusal pin reddens or a token figure reads `0` where it read
  `absent`.

- [ ] **R-5 — legacy dispatch records and markers stay readable.** A legacy role-keyed
  `dispatch-<role>.json` and `dispatch-superseded-<role>.md` are read with `stream = "default"`,
  never migrated or rewritten; a legacy record still reads `reason=legacy` in the unattributed
  bucket and its unreadable stem is `<role>.default`.
  **Fails if:** the legacy record is dropped, reads a stream other than `default`, or is rewritten.

- [ ] **R-6 — the required-heading / `## Convergence: agreed` planning-exit gate and the assembly
  order are unchanged.** `PLAN_KEYS` order and `replace_section`'s replacement text are unchanged;
  `section()`'s signature is unchanged.
  **Fails if:** a required-heading pin reddens or `PLAN_KEYS` order moved.

- [ ] **R-7 — `staging.deferred` rendering and the machine-ledger refusals are unchanged.** The
  raw JSON staging fields stay unchanged; machine-ledger (`machine-landings.jsonl`) refusals stay
  out of the issue context read; the empty-dirty early return records no acceptance.
  **Fails if:** `staging.deferred` text changed or the empty-dirty run records an acceptance.

- [ ] **R-8 — `$MeasuredAt` literal, `$Ceilings` rows and the ceiling check logic are
  byte-unchanged** (comment-only edit); `powershell -File .opencode/tests/playbook-trim/verify-playbook-trim.ps1`
  still prints CHECK 5/11 PASS (full 40-hex stamp); Recipe 17 in
  `.opencode/skills/telemetry-query/SKILL.md` is untouched.
  **Fails if:** a `$Ceilings` row, the literal or the check logic moved, CHECK 5/11 reddens, or
  Recipe 17 changed.

- [ ] **R-9 — the re-measure leg is read-only and offline.** It writes no repo file (`git status --short`
  unchanged after a `-DurableSuites` run); scratch under `$env:TEMP` is removed in `finally`; the
  harness stays mock-GH and its run-lock/accounting are unchanged.
  **Fails if:** the run leaves a modified or untracked repo path, or needs a real GitHub call.

## Overlapping suites to run alongside

- `pipeline-token-attribution` — the dispatch record + token join + buckets (re-cut in #3613).
- `pipeline-health-measures` — the family token join and fixtures (re-cut in #3613).
- `playbook-trim` — the `$MeasuredAt` stamp and the ceiling table (re-cut in #3613).
- `machine-landing` — the machine landing / `maint-pr` route (`staging.*` events).
- `pipeline-closing-gates` — the `maint-pr --path` landing-set declaration.
- `planning-census` — the plan-shape / size-marker checks.

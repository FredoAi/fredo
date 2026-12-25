# Machine currency (root/trunk) regression tests

The "must not change" baseline for the root/trunk currency slice. The retirement here is the
**stale-root evidence** behaviour (a machine action resolving from a root behind `origin/main`); the
widening is the **currency precondition** at the enumerated evidence-producing verbs plus the
teardown order. Everything else is preserved.

**Oracle:** `.opencode/scripts/test-scripts.ps1` (offline, `FREDO_MOCK_GH=1`) — the RUN is the
tester's (G-406/G-517).

---

- [ ] R-1 The SPEC-scoped serving-currency guard stays byte-identical and keeps firing:
  `pipeline/src/domain/evidence.rs:216-241` still resolves the ROOT's branch and refuses unless it is
  `spec/<N>` with `HEAD == origin/spec/<N>` (G-052). The new guard is a SECOND, trunk-scoped
  precondition; it never replaces or relaxes the spec-scoped one.
  **Reddening mutation:** route the spec-scoped check through the new predicate (or delete it) → the
  existing spec-currency pins redden.
- [ ] R-2 No guard-hook in the dispatcher: `commands/run_action.rs` stays "NO logic lives here", and
  every arm stays a one-line call (pin A2-a). The currency call is per-verb, AFTER the actor gate;
  `commands/metrics.rs` takes the call EXPLICITLY because it has no actor gate.
  **Reddening mutation:** add a dispatcher-level guard hook → the A2-a pin reddens.
- [ ] R-3 `metrics` loses no read arm and stays UNGATED in `ACTION_SPECS` (the guard is not an actor
  gate); `metrics --by-build` and its `--since`/`--issue` refusals are untouched.
- [ ] R-4 `maint-pr` / `land-machine-pr` checkout behaviour is untouched by this slice: the root-mover
  set is unchanged (the ONE advisory invariant in `app/branches.rs:435-440` is preserved), `prune
  --remote` still does not sweep `maint/*`, and `close-issue` gains NO checkout.
- [ ] R-5 The `## Metrics` fold in `post_final_status` (`app/comments.rs:164-194`) and the shipped
  `## Ad-hoc Scripts` fold are untouched — the currency slice adds a precondition, not a second
  Final-status mechanism.
- [ ] R-6 The harness stays fully offline and its existing pins stay green: the dev-verify family
  (`:12311-12474`), the doc-sync content pin (`:20629-20639`), the G-104 mutation control
  (`:11603-11677`), and the `maint-pr`/`land-machine-pr` closed-world pins are CONTROLs, never rows
  to relax (G-513).
  **Reddening mutation:** weaken any one of them → red.

## Overlapping prior suites

- [`.opencode/tests/machine-landing/`](../machine-landing/) — R-4 here overlaps its `regression.md`
  R-1..R-6 (state-based merge verdict, waiver, reconcile/NO-OP, closed-world discipline, surface
  composition, `REQUIRED_LEGS`).
- [`.opencode/tests/pipeline-hygiene/`](../pipeline-hygiene/) — the seam guard rows that pin "no raw
  spawn escapes the adapters" (SM-2) and the ports survivor set (AC4); the new module must satisfy
  both.
- [`.opencode/tests/pipeline/`](../pipeline/) — the `--action help` actor-gate baseline, which names
  `close-issue` / `audit-record` / `record-improvement` / `metrics` / `transition`.

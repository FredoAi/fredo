# Closing-channel content gates regression tests

The "must not change" baseline for the closing/verification channel slice. The retirement here is the
**second closing comment** (a separate doc-sync `## Status`) and the **un-consumed dev-verify
draft**; the widening is the `comment` channel's footer gate + consumption and the `## Doc sync`
fold. Everything else is preserved.

**Oracle:** `.opencode/scripts/test-scripts.ps1` (offline, `FREDO_MOCK_GH=1`) — the RUN is the
tester's (G-406/G-517).

---

- [ ] R-1 The documented per-developer header derivation stays EXACTLY as shipped: a
  `dev-verify-<ST-id>.md` body file (or a body starting `## Developer `) posts as
  `## Developer <ST-id> — verification`, never `## Status`; a body already carrying that heading is
  NOT double-headed; arbitrary prose still gets `## Status` (the prefix gate is unchanged).
  **Reddening mutation:** post a dev-verify draft under `## Status` → the `:12345`/`:12381` pins
  redden.
- [ ] R-2 The flush's non-fatal strictness and draft-keeping stay: an unattributed draft is refused,
  KEPT, and the transition still completes (`:12311-12346`).
- [ ] R-3 The `dev_verify_posted` title dedupe is KEPT as a belt — the consumption makes it a
  backstop, not the mechanism; the nested-`## Status` recognition (`:12437-12474`) still consumes the
  stale draft and posts no duplicate.
- [ ] R-4 `## Metrics` and `## Ad-hoc Scripts` folding, `ensure_author_footer`, the A2A-file guard
  and the G-020 one-verdict-per-round rule are all untouched.
- [ ] R-5 `maint-pr`'s shared refusal literal and the two-way set-equality gate keep BOTH arms
  (`undeclared` AND `declared-but-not-dirty`), and the claim-file route
  (`app/landing.rs:580-582`) stays the sole declaration when no `--path` is given;
  `land-machine-pr`'s behaviour and its `&a.paths` call site are untouched.
  **Reddening mutation:** drop the `declared-but-not-dirty` arm → the `land-machine-pr` pin reddens.
- [ ] R-6 `doc-sync.md` is NOT added to the timeline flush's work list (it is a machine-folded input,
  not an auto-posted draft), and the `## Orchestrator Summary` draft stays retired.
- [ ] R-7 The harness's existing pins stay green and are NOT relaxed: the doc-sync content pin
  (`:20629-20639`), the dev-verify family (`:12311-12474`), the `maint-pr` closed-world pins
  (`:15301-15550`) and the G-104 mutation control (`:11603-11677`).

## Overlapping prior suites

- [`.opencode/tests/machine-landing/`](../machine-landing/) — `maint-pr`'s declared-set discipline
  (R-4/R-5 here) and the closed-world negatives (its `functional.md` F-6).
- [`.opencode/tests/machine-currency/`](../machine-currency/) — the teardown order that must run
  `close-issue` BEFORE any checkout; the `## Final Status` this slice folds into is the same comment.
- [`.opencode/tests/pipeline/`](../pipeline/) — the `comment` / `post-comments` / `close-issue` actor
  gates in the `--action help` baseline.

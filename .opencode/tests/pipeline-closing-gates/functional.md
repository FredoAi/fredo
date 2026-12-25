# Closing-channel content gates functional tests

Durable suite for the pipeline's **closing and verification channels**: the `maint-pr --path`
landing-set declaration (AC-3), the `comment` ↔ timeline-flush equivalence for per-developer
verification records (AC-4), and the ONE closing comment carrying the doc-sync summary (AC-5).

**Verification policy: `static`** — the executable oracle is the committed offline harness
`.opencode/scripts/test-scripts.ps1` (run under its own `FREDO_MOCK_GH=1` world) plus `read`/`grep`
of the committed skills and templates. There is no app process, webview or `telemetry_spans` surface
here.

> **Executor (G-517/G-406).** `test-scripts.ps1` is EDITABLE by `developer`/`machinist` but RUNNABLE
> only by `tester`/`machinist`/`toolsmith`/`curator`/`auditor`/`orchestrator` — the RUN receipt is the
> TESTER's. The pins these rows name are shipped by **ST-5**; the code under test is **ST-3**
> (`maint_pr.rs`) and **ST-4** (`app/comments.rs` + the doc-sync skill + the Final-status template).
> A row whose owner has not landed is UNVERIFIED, not PASS.

**Baseline is relational, never a literal.** Take the harness's own `Total:`/`Passed:`/`Failed:` at
the fork point; the tip must carry no `Failed:` line, `Passed:` == `Total:`, and `Total:` == the
fork-point figure + the new pins (delta named).

**Row-id reservation (G-549).** This folder is NEW at the revision tip
`fcf978f2b3f7aec7eecaca80b0f79947600a34a3`; the `F-` ids below are PROVISIONAL.

---

- [ ] F-1 (R-3 / AC-3 — `--path` declares the landing set). The pin whose `Test-Script` title carries
  `maint-pr` and `--path`, with the `validate-check=success` covering-leg marker so the run reaches
  the declaration. Leg A0: ONE in-domain path A dirty, `--path A`, claim file ABSENT. Leg A: paths A
  and B dirty, `--path A`. Leg B: paths A and B dirty, `--path A --path B`.
  **Expected:** A0 exits 0 with `STAGING SET DECLARED: 1 path(s)`; A REFUSES naming the undeclared
  path B; B prints `STAGING SET DECLARED: 2 path(s)` and the recorded declared set is exactly those
  two paths.
  **Reddening mutation:** pre-change `--path` is IGNORED (an empty path slice reaches the gate), so
  A0 and B refuse with `REFUSED: there is NO declared staging set for #` → red. A union that drops
  the two-way closed-world check lets B through → leg A reddens. **Owner: ST-5 (pin) / ST-3.**

- [ ] F-2 (R-3a / AC-3 — the claim file stays the sole declaration). No `--path` at all;
  `.opencode/tmp/<n>/staging-claim.txt` = path A. Leg 1: only A dirty. Leg 2: A and B dirty.
  **Expected:** leg 1 exits 0 with `STAGING SET DECLARED: 1 path(s)`; leg 2 refuses, naming B.
  **Reddening mutation:** a re-cut treating an ABSENT `--path` as an empty override that wins over
  the claim file reddens leg 1. Pre-change both legs read as expected — this is the shipped
  behaviour kept as a CONTROL. **Owner: ST-5 / ST-3.**

- [ ] F-3 (R-4 / AC-4 — `comment` CONSUMES its draft, before any flush). Write
  `.opencode/tmp/<n>/dev-verify-ST-9.md` carrying the `*Authored by Developer*` footer; run
  `rust-script .opencode/scripts/pipeline-state.rs --issue <n> --agent developer --action comment
  --prefix Status --body-file <that file>`; assert the file is ABSENT **immediately, BEFORE any flush
  runs**; then run `--action post-comments` and count the `## Developer ST-9 — verification`
  comments.
  **Expected:** the draft is gone right after `comment`; the receipt `CONSUMED: ` ... `the timeline
  flush cannot re-post it` is printed; after the flush exactly ONE `## Developer ST-9 — verification`
  comment exists.
  **Reddening mutation:** pre-change the draft STILL EXISTS immediately after `comment` (only the
  flush consumed it, via the `dev_verify_posted` title dedupe) → the before-the-flush assertion
  reddens; a consume that still lets the flush re-post reddens the count (2). The existing pins
  `:12359-12396` and `:12311-12474` stay green and are NOT relaxed (CONTROL).
  **Owner: ST-5 (pin) / ST-4.**

- [ ] F-4 (R-4a / AC-4 — the footer gate on the `comment` path). Write a footer-LESS
  `.opencode/tmp/<n>/dev-verify-ST-10.md` and post it with `comment --prefix Status --body-file`.
  **Expected:** exits non-zero and prints the refusal literal — the sentence beginning `must carry
  its` and carrying the footer marker `*Authored by Developer*`, plus the closing clause `the draft
  has NOT been consumed`; NO `## Developer ST-10` comment is posted; the draft STILL EXISTS.
  **Reddening mutation:** pre-change the `comment` path has no footer gate, so the spoofed body POSTS
  as `## Developer ST-10 — verification` → red; a refusal that consumes the draft anyway reddens the
  draft-kept clause.
  **Pair proof (G-680):** the SAME footer-less shape through the flush is refused (F-5) — both
  channels refuse the SAME bodies. **Owner: ST-5 / ST-4.**

- [ ] F-5 (R-4b / AC-4 — the flush keeps the same rule, non-fatally). Leg 3: footer-less
  `.opencode/tmp/<n>/dev-verify-ST-11.md` + `--action post-comments`. Leg 4 (structural): read
  `pipeline/src/app/comments.rs` — exactly ONE `has_author_footer` definition, referenced from BOTH
  `post_pending_comments` and `comment_flow`.
  **Expected:** leg 3 prints `lacks an '*Authored by <Agent>*' footer — not posting (anti-spoofing)`,
  the flush still exits 0, and the draft is KEPT; leg 4 finds one shared predicate at both call sites.
  **Reddening mutation:** routing the flush through the `comment` path's FATAL semantics reddens the
  exit-0 clause; consuming the refused draft reddens the draft-kept clause; two footer predicates
  reddens the structural clause. Pre-change the flush is already correct (CONTROL) — the
  symmetric-gate mutation is the discriminator. **Owner: ST-5 / ST-4.**

- [ ] F-6 (R-5 / AC-5 — the doc-sync skill produces ONE closing comment). `read`/`grep`
  `.opencode/skills/doc-sync/SKILL.md` Step 5 (`:95-103`), its worked example (`:130`) and its
  failure-mode row (`:142`); and
  `docs/agentic-pipeline/templates/Final-status-comment-template.md` (`:3`, `:12`).
  **Expected:** Step 5 drafts the summary as an INPUT to `.opencode/tmp/<N>/final-status.md` /
  `doc-sync.md` and instructs NO `comment --prefix Status` post; the example and the failure-mode row
  agree (a separate doc-sync `## Status` is NOT a requirement); the template states the
  ONE-closing-comment rule and that `## Doc sync` belongs INSIDE `## Final Status`.
  **Reddening mutation:** the pre-change text instructs the separate doc-sync `## Status` in all
  three places (M8) → red; a partial re-cut leaving `:130`/`:142` prescribing the second comment
  reddens. **CONTROL:** the doc-sync content pin `:20629-20639` must stay GREEN (it pins `maint-pr` +
  the five product-doc categories + the ABSENCE of `git push origin main`, never the Step-5
  instruction). **Owner: ST-4.**

- [ ] F-7 (R-5a / AC-5 — the machine FOLDS the doc-sync input in place). The pin whose title carries
  `doc-sync.md` and `## Final Status`. Leg (i): `.opencode/tmp/<n>/doc-sync.md` present AND the
  drafted `final-status.md` ALREADY carrying a `## Doc sync` section; run `close-issue --to-phase
  done`. Leg (ii): the same draft with NO `## Doc sync` section.
  **Expected:** exactly ONE `## Final Status` comment and ZERO separate doc-sync `## Status`
  comments; the comment carries exactly ONE `## Doc sync` section holding the draft's bytes (REPLACED
  in (i), APPENDED in (ii)); the receipt `DOC SYNC FOLDED: ` names the byte count and
  `.opencode/tmp/<n>/doc-sync.md`; the draft is CONSUMED.
  **Reddening mutation:** pre-change nothing folds (no `doc-sync.md` input path exists) → red; an
  append-only fold with no replace arm renders TWO `## Doc sync` sections in leg (i) → the count-of-1
  clause reddens. The count is paired with the content assertion (G-520).
  **Owner: ST-5 (pin) / ST-4.**

- [ ] F-8 (R-5b / AC-5 — the absent-draft arm is never silent). A done-close fixture with
  `.opencode/tmp/<n>/doc-sync.md` ABSENT while the orchestrated `final-status.md` carries its OWN
  `## Doc sync` section.
  **Expected:** the draft's own `## Doc sync` section STANDS byte-identical, and the machine prints
  `DOC SYNC: no ` naming the absent draft path.
  **Reddening mutation:** a machine printing no receipt reddens the "never silent" clause; a machine
  appending an empty `## Doc sync` over the draft's section reddens the content clause. Pre-change no
  receipt exists at all → red. **Owner: ST-5 / ST-4.**

## Overlapping prior suites

- [`.opencode/tests/machine-landing/`](../machine-landing/) — `maint-pr`'s declared-landing-set
  surface (its `exploratory.md` E-1 names the declared-set route); F-1/F-2 here are the
  `--path`-specific extension of it.
- [`.opencode/tests/references-query/`](../references-query/) and the durable suites that assert
  `doc-sync/SKILL.md` appears in a skill listing — the F-6 re-cut changes the skill's CONTENT, never
  its path, so those rows must stay green.
- [`.opencode/tests/pipeline/`](../pipeline/) — the `--action help` actor-gate baseline, which names
  `comment`, `post-comments` and `close-issue`.

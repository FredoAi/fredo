# Machine currency (root/trunk) functional tests

Durable suite for the **root ⇄ trunk currency precondition** on the pipeline machine: the machine
builds from the LOCAL tree, so a stale repo root resolves a STALE machine and every artifact it
writes (a verdict, a metric, a plan, a `## Final Status`) reads as current while being wrong. This
suite covers the guard that refuses a behind root (AC-1) and the teardown that lands the root on
CURRENT trunk (AC-2).

**Verification policy: `static`** — the executable oracle is the committed offline harness
`.opencode/scripts/test-scripts.ps1` (run under its own `FREDO_MOCK_GH=1` world; every `gh`/`git`
seam is answered from a throwaway mock store, so a run never touches a real remote or branch), plus
`read`/`grep` of the committed docs. There is no app process, webview or `telemetry_spans` surface
here.

> **Executor (G-517/G-406).** `test-scripts.ps1` is EDITABLE by `developer`/`machinist` but RUNNABLE
> only by `tester`/`machinist`/`toolsmith`/`curator`/`auditor`/`orchestrator` — the RUN receipt is
> the TESTER's, and a developer-authored pin that has never run is not evidence. The pins these rows
> name are shipped by **ST-5**; the code under test is **ST-1** (guard) and **ST-2** (teardown docs).
> A row whose owner has not landed is UNVERIFIED, not PASS.

**Baseline is relational, never a literal.** At the spec's FORK POINT capture the harness's own four
summary lines (`Total:` / `Passed:` / `Failed:` / `Skipped:`). At the spec tip: no `Failed:` line,
`Passed:` == `Total:`, and `Total:` == the fork-point figure PLUS the new pins (the delta named).
A tip `Total:` below the baseline is a REMOVED pin, not a pass.

**Row-id reservation (G-549).** This folder is NEW at the revision tip
`fcf978f2b3f7aec7eecaca80b0f79947600a34a3`; the `F-` ids below are PROVISIONAL and must be re-read
against the folder tail before promotion.

---

- [ ] F-1 (R-1 / AC-1 — the guarded set is a POPULATION). Run
  `powershell -File .opencode/scripts/test-scripts.ps1`; the pin whose `Test-Script` title carries
  `CURRENCY_GUARDED_ACTIONS` and `stale root` writes mock marker `root-behind-trunk` (content `1`)
  into `$env:FREDO_MOCK_STORE` and drives EVERY member of `CURRENCY_GUARDED_ACTIONS` — `close-issue`,
  `audit-record`, `record-improvement`, `metrics`, `transition` — as
  `rust-script .opencode/scripts/pipeline-state.rs --issue <n> --agent <owner> --action <member>`.
  **Expected:** the driven action-name set EQUALS the constant's member set (the pin reports its
  executed count — 5 of 5); each drive exits non-zero, prints
  `REFUSED: the repo root is BEHIND origin/main by `, names the action plus `HEAD <head-sha> ->
  origin/main <trunk-sha>` and the count, and prints the remedy clause `git checkout -B main
  origin/main` and the limit clause `This is a precondition, not a sync`; each records `guard.fired`
  with `guardId=root_currency`, `guardKey=root_behind_trunk`,
  `failureClass=stale_machine_evidence`, `site=root-currency`.
  **Reddening mutation:** revert the guard (pre-change tree) → all members run on the stale root and
  the refusal is ABSENT; wire the guard into only one verb → the population assertion reports fewer
  than 5 of 5. A count over ONE sample is never this row (G-524).
  **Data:** `FREDO_MOCK_GH=1` (harness-owned), the `root-behind-trunk` marker (ST-1). **Owner: ST-5 (pin) / ST-1.**

- [ ] F-2 (R-1a / AC-1 — the non-refusing legs; the refuse-everything control). The same pin's
  negative legs, each driven for every member exactly as F-1: (i) no marker = current; (ii)
  `root-ahead-trunk` content `1` = ahead; (iii) BOTH `root-ahead-trunk=1` and `root-behind-trunk=1` =
  diverged.
  **Expected:** every leg exits 0, prints the action's own normal output, and records NO
  `guard.fired` with `guardId=root_currency`. In a live round this IS the served root's state (on
  `spec/<N>`, ahead of `origin/main`), so every round-phase action stays legal.
  **Reddening mutation:** a guard that refuses anything not exactly `Current` reddens (i)-(iii).
  This row is read as a PAIR with F-1: it is what makes F-1's green mean "refuses the behind world",
  not "refuses everything" (G-520). **Owner: ST-5 / ST-1.**

- [ ] F-3 (R-1b / AC-1 — an UNMEASURED read fails closed). Marker `root-currency-fail` present in the
  mock store (the `rev-list` probe BAILS for any range); drive one member.
  **Expected:** refuses, naming the unmeasured read; `guard.fired` carries
  `guardKey=root_currency_unmeasured` (never `root_behind_trunk`) with `guardId=root_currency`,
  `failureClass=stale_machine_evidence`, `site=root-currency`.
  **Reddening mutation:** a guard that reads a failed/unparseable probe as CURRENT (exit 0) reddens;
  a guard stamping the behind key here reddens the key clause (G-500 — two causes, one token is not a
  diagnosis). **Owner: ST-5 / ST-1.**

- [ ] F-4 (R-1c / AC-1 — the per-invocation exemptions). On the `root-behind-trunk` world: (i)
  `close-issue --maint <commit>`; (ii) `close-issue --to-phase canceled`; (iii)
  `transition --to-phase implementation` with the issue's RECORDED phase not `planning`; (iv)
  `transition` with the recorded phase `planning`.
  **Expected:** (i)-(iii) carry NO currency refusal and exercise their own gates; (iv) REFUSES,
  naming `--action transition`.
  **Reddening mutation:** a guard applied unconditionally to `close-issue`/`transition` reddens
  (i)-(iii); leg (iv) is the discriminator an unconditional guard cannot pass, and (i)-(iii) are the
  pair that stops (iv) being satisfied by refusing everything. **Owner: ST-5 / ST-1.**

- [ ] F-5 (AC-1 — the LOAD-BEARING control; the shipped #3352 shape at
  `test-scripts.ps1:11603-11670`). The pin rewrites the ONE `CURRENCY_ARM_ENABLED` line in
  `.opencode/scripts/pipeline/src/app/currency.rs` to `false`, re-drives the SAME stale-root fixture
  (the refusal must VANISH), restores the file BYTE-FOR-BYTE (sha256 equal), REBUILDS (the output
  MUST carry `Compiling pipeline`; a bare `Finished` FAILS), and re-drives (the refusal must RETURN).
  **Expected:** mutated leg — no refusal, the action runs on the stale root; restored leg — the F-1
  refusal returns, on the artifact that rebuild produced.
  **Reddening mutation:** restore WITHOUT a rebuild leaves a stale compiled artifact, so both legs
  read the MUTATED binary and the "returns" leg is vacuous (#3352) — only the `Compiling pipeline`
  assertion fails it. A missing anchor line fails the pin by name. **Owner: ST-5 / ST-1.**

- [ ] F-6 (R-2 / AC-2 — the teardown ORDER is close-then-checkout). `read`/`grep` the committed
  `docs/agentic-pipeline/playbooks/orchestrator.md` teardown step 13 (and step 11's post-merge
  restore) and `docs/agentic-pipeline/pipeline.md:211` at the spec-branch tip.
  **Expected:** the five-step sequence — worktrees/env/build-gc/disk-guard/prune; draft
  `final-status.md` + `doc-sync.md`; `close-issue --to-phase done` (posting the ONE
  `## Final Status`) with NO checkout before it; THEN `git fetch origin` +
  `git checkout -B main origin/main`; then the read-back.
  **Reddening mutation:** the pre-change text restores the root before/as the close runs (the #3593
  order) → the "no checkout before the close" clause reddens. **Owner: ST-2.**

- [ ] F-7 (R-2a / AC-2 — the harmful inverse is impossible, not merely discouraged). On the
  `root-behind-trunk` world, drive `close-issue --to-phase done` (the SPEC close, no `--maint`).
  **Expected:** refuses by the currency literal (F-1's reading); posts NO `## Final Status` and
  records NO close.
  **Reddening mutation:** pre-change, the close posts the machine-computed `## Metrics` block from a
  superseded machine and closes the issue (#3593) → red. **Owner: ST-1 (guard) / ST-2 (order) / ST-5 (pin).**

- [ ] F-8 (R-2b / AC-2 — the restore command's form). Read the same committed step-13 text.
  **Expected:** it names `git fetch origin` AND `git checkout -B main origin/main` (the
  fetch-then-fast-forward form the orchestrator provably holds), and states the "never a bare
  `git checkout main`" rule.
  **Reddening mutation:** the pre-change text carries no restore step → red; a re-cut prescribing a
  bare `git checkout main` reddens the negative clause (it lands on whatever the LOCAL ref holds).
  **Owner: ST-2.**

- [ ] F-9 (R-2c / AC-2 — the environment read; DEFERRED to the teardown). After a real teardown on the
  SERVED root, read both shas as `git log -1 --format=%H` and `git log -1 --format=%H origin/main`
  and compare. The contract's literal pair is `git rev-parse HEAD` / `git rev-parse origin/main`,
  which only `developer`/`machinist` hold; `tester` and `orchestrator` hold `git log*`, and a `..`
  RANGE is denied on the tester's allowlist — so this is the REACHABLE equivalent (G-517, #3282).
  **Tree condition (G-443):** the SERVED root checked out on `main` at the tested tip's `origin/main`,
  read AFTER the teardown. **Executor:** the orchestrator (it runs the teardown).
  **Expected:** the two printed shas are EQUAL.
  **Reddening mutation:** pre-change, the teardown leaves the root on `maint/<N>` (or a bare stale
  `main`) → the shas DIFFER.
  **Disposition:** the read cannot run during testing (the teardown is the cleanup phase, post-audit).
  A round that has not reached a teardown records it `not run at testing — teardown is post-audit`,
  with F-6/F-8's doc limb as that round's evidence — never a PASS by plausible reading (G-531).
  **Owner: ST-2.**

## Overlapping prior suites

- [`.opencode/tests/machine-landing/`](../machine-landing/) — `maint-pr` / `land-machine-pr` and the
  root-lease release; its `regression.md` R-4 covers the same checkout/refusal surface.
- [`.opencode/tests/pipeline-hygiene/`](../pipeline-hygiene/) — the ports-seam guard and machine
  behaviour (the #3200 refactor, the #3304 planning-exit gate).

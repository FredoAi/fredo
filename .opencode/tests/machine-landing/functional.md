# Machine landing functional tests

Durable suite for the machine-tooling maintenance surface: the post-audit **SPEC MAINT PR**
(`maint-pr`) reviewed-merge route, and the reviewed **MACHINE** landing (`land-machine-pr`)
with scoped staging.

**Verification policy: `static`** — the executable oracle is the committed offline harness
`.opencode/scripts/test-scripts.ps1` (run under `FREDO_MOCK_GH=1`), plus source / config /
ledger reads. There is no app process, webview, or `telemetry_spans` surface here.

> The harness pins that carry these rows are **ST-3's Work item** (`.opencode/scripts/test-scripts.ps1`
> is not QA-editable); the marker `last-git-add-args` is **ST-2's Work item**. A row whose owner
> has not landed is UNVERIFIED, not PASS.

**Baseline is relational, never a literal.** Capture `git rev-parse HEAD` and the harness's four
summary lines (`Total:` / `Passed:` / `Failed:` / `Skipped:`) at the spec's FORK POINT; the spec
tip must report the SAME `Total:` with `Passed:` == `Total:` and no `Failed:` line.

---

- [ ] F-1 (AC1 / R-1a — a covered declared landing REQUIRES its covering leg). Drive `maint-pr`
  with a declared `docs/**` set and the mock marker `validate-check=skipped` → REFUSES, naming
  `docs-validate` and `SKIPPED`, records no `maint-pr merged` event. Then `validate-check=success`
  → prints `SPEC MAINT PR MERGED` and records `maint-pr` `merged:true`.
  **Reddening mutation:** revert to the `--admin` forced merge → the merge no longer consults the
  leg and the recorded argv carries `--admin` → red.
  **Data:** `FREDO_MOCK_GH=1`; `maint-dirty` + `Set-StagingClaim` = the 11-member `$MaintAll`
  (`test-scripts.ps1:790`); `validate-check` marker. **Owner: ST-3.**

- [ ] F-2 (AC1 / R-1b — an UNCOVERED declared landing merges on the rollup, with a disclosure).
  Drive `maint-pr` with a declared set = `research/spikes/<file>` ONLY and `validate-check=success`
  → MERGES, records `maint-pr merged:true`, and prints the disclosure naming the uncovered landing
  / skipped leg.
  **Reddening mutation:** a blanket `["docs-validate"]` required set → this legitimate landing
  REFUSES (mock-green / production-red, G-520). The pre-change tree prints no disclosure at all.
  **Data:** a fixture dirtying ONLY the spike path (do NOT use `maint-dirty`, which dirties all 11).
  **Owner: ST-3.**

- [ ] F-3 (AC1 / R-1c — the recorded merge argv is force-free). After any `maint-pr` success arm,
  read the mock `last-pr-merge-args` → contains `--squash`, NOT `--admin` (and not `--auto`).
  **Non-vacuous:** `adapters/mock/github.rs:667` records the argv UNCONDITIONALLY, so the row
  reddens on the pre-change tree. **Owner: ST-3.**

- [ ] F-4 (AC2 / R-2 — harness green, no drop, old pin updated in the same change). At the spec
  tip run `powershell -File .opencode/scripts/test-scripts.ps1`; `Total:` equals the fork-point
  baseline, `Passed:` == `Total:`, no `Failed:`; the pin that asserted the old force-merge now
  asserts the reviewed route; every maint-pr success pin seeds `validate-check=success` (the
  ~17-pin class, incl. `Mock-DriveToCleanup` at `:11019`).
  **Reddening mutation:** delete a `Test-Script` block → `Total:` shrinks; leave a success pin
  un-seeded → "ZERO checks" refusal; revert the harness → the old `--admin` pin reddens.
  **Owner: ST-3.** **Baseline:** the harness's OWN `Total:` at `origin/main` — not the issue's
  literal 331.

- [ ] F-5 (AC3 / R-3 — an untracked foreign suite does not block, and is never staged).
  `dirty-untracked` = `.opencode/tests/foreign-suite/functional.md` (undeclared) + a declared own
  `.opencode/tests` path + `validate-check=success`; run
  `land-machine-pr --branch maint/<n> --path <declared>` → exit 0, `MACHINE PR MERGED`; the
  recorded `last-git-add-args` names ONLY the declared path; the event `paths` attr names only the
  declared set; the foreign suite is in no add-argv.
  **Reddening mutations:** whole-surface staging → `last-git-add-args` names `.opencode/tests`/the
  foreign path; no GUARD A exemption → the foreign suite REFUSES (#3305 shape).
  **Negative control:** a TRACKED dirty `.opencode/tests/**` path must STILL refuse.
  **Data:** the NEW marker `last-git-add-args` (**ST-2**) + the pin (**ST-3**). Until ST-2 lands,
  this row is UNVERIFIED — the mock `git add` is a no-op today (`adapters/mock/git.rs:326`).

- [ ] F-6 (AC4 / R-4 — the closed-world negatives are unweakened). Four legs, each REFUSES by
  name with no PR and no branch switch: (a) `land-machine-pr` declares an out-of-surface path
  (`research/spikes/…`); (b) declares a NOT-dirty path (**new arm** — absent today); (c) `maint-pr`
  with an undeclared dirty path (`test-scripts.ps1:8348`); (d) `maint-pr` declares a foreign
  `.opencode/tests` path (`:8837`).
  **Reddening mutation:** leg (b) has no check in the pre-change tree → a not-dirty declared path
  proceeds → red. (c)/(d) are existing controls and must stay byte-identical.
  **Owner: ST-3.**

- [ ] F-7 (AC5 / R-5 — preservation). Full harness run; the named preservation pins stay green:
  waiver (`:7702`..`:7790`), reconcile (`:8000`), NO-OP (`:8052`), presence attribution (`:8498`),
  root-lease release (`:11766`), machine ledger (`:8729`), `research/spikes` on the SPEC surface
  (`:8886`), `.opencode/tests` ON the machine surface (`:8799`) and OFF the spec surface (`:8837`),
  `await_maint_pr_merged` state-based verdict.
  **Reddening mutation:** edit/loosen any one of those pins → red.

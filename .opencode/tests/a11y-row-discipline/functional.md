# a11y-row-discipline — Functional

> Formalizes the `## QA Expert` QA Plan rows `C-1..C-10` (static) and `L-1..L-3` (live) from
> `.opencode/tmp/3306/triage.md` (EARS R-1..R-5, AC1..AC5). Read-base for every literal: spec tip
> `075f5fb`. **Verification policy: live** — AC2 mandates a DEMONSTRATED failure mode, and the live
> demonstration drives the real shipped launcher (keyboard focus, loaded CSSOM, `getBoundingClientRect`).
> Every receipt is a NON-DRAFT record (G-415): the committed check path, a committed suite path, or a
> live webview DOM/computed-style/geometry/screenshot receipt.

## Static — the planning-exit check (C-1..C-10)

- [ ] **F-1 (R-1 / AC1, C-1):** run
      `powershell -NoProfile -File .opencode/scripts/check-a11y-rows-declared.ps1 -File .opencode/tests/a11y-row-discipline/fixtures/staged-mutant.md`.
      **Expected:** exit **1**; the output NAMES `A11Y-FOCUS`, `A11Y-REDUCED-MOTION`, `A11Y-TARGET-SIZE`
      as missing. **Edge / world it differs from:** the defect (rows absent under a `present` surface)
      must read exit 1; a green here is a FAIL. Population: all three ids (naming only the first is a
      defect).
- [ ] **F-2 (R-1 / AC1, C-2):** run the same check with `-File …/fixtures/green.md` (same surface, all
      three rows present). **Expected:** exit **0** (`RESULT: CLEAN`). Non-vacuity close of F-1.
      **Edge:** `-File` at a non-existent path → exit **2**, never 0.
- [ ] **F-3 (R-1 / AC1, C-3):** run the check with `-File …/fixtures/marker-absent.md` (SA list names an
      `apps/ui/` path; no `**Motion/chrome:**` line). **Expected:** exit **1** (declaration skipped).
      **Edge:** delete the `apps/ui/` token from the SA list → exit 0 (no trigger).
- [ ] **F-4 (R-2 / AC2, C-4):** read `docs/agentic-pipeline/playbooks/qa-expert.md` — the
      `### Perceptual a11y rows (single-sourced)` subsection defines the three ids, each with
      rendered-state / fail-observation / control columns; then run F-1+F-2. **Expected:** three ids,
      three columns; the pair DEMONSTRATES the failure (mutant 1 / green 0), it is not asserted.
- [ ] **F-5 (R-3 / AC3, C-5):** run the check with `-File …/fixtures/omission.md` (marker
      `**Motion/chrome:** none` with a non-empty `reason:`; no a11y rows). **Expected:** exit **0**,
      the omission RECORDED. **Edge:** flip `none`→`present` → exit 1; `none` with an EMPTY `reason:`
      → exit 1.
- [ ] **F-6 (R-4 / AC4, C-6):** the three ids are defined EXACTLY ONCE (playbook hit count for the
      `### Perceptual a11y rows` subsection = 1); `docs/agentic-pipeline/templates/triage-plan-template.md`
      references the playbook and restates NO row text. **Expected:** one definition site; template row
      text absent at read-base `075f5fb`. **Edge:** a second definition site = FAIL.
- [ ] **F-7 (R-5 / AC5, C-7):** read the `A11Y-TARGET-SIZE` definition: it measures INTERACTIVE targets
      only and names the decorative control. **Expected:** the fail-observation is INTERACTIVE-scoped;
      the control names the decorative element that must NOT fail. **Edge:** dropping "INTERACTIVE"
      would fail a decorative 20×20.
- [ ] **F-8 (ST-5 / AC1, AC3, C-8):** run
      `powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -File …/fixtures/staged-mutant.md`.
      **Expected:** the census NAMES `check-a11y-rows-declared.ps1`, composes it as a CHILD, streams
      the child's `PROBLEM:` lines, and the MERGED exit is **1**. **Edge:** child exit 2 propagates as
      census exit 2.
- [ ] **F-9 (ST-4 / AC2, C-9):** run `powershell -NoProfile -File .opencode/scripts/check-a11y-rows-declared.ps1 -SelfTest`.
      **Expected:** the self-test includes the surface-present-rows-absent MUTANT (exit 1) AND the
      omission NON-VACUITY close (surface absent → exit 0 without rows); the run exits **0** when all
      controls pass.
- [ ] **F-10 (ST-6 / AC1, C-10):** run `powershell -NoProfile -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** the harness pins the check's `-SelfTest` and the census composition (that the
      census names `check-a11y-rows-declared.ps1`) and syntax-checks the new script; harness green.
      Population: the FULL harness run, not a filtered subset.

## Live — the demonstrated failure modes on the launcher (L-1..L-3)

- [ ] **F-11 (LIVE / A11Y-FOCUS, L-1):** `tauri_driver_session`; open the launcher (`primary+space`);
      `tauri_webview_keyboard` Tab onto a `LauncherAppGrid` tile; read the focused computed
      `outline`/`box-shadow` via `tauri_webview_execute_js` in BOTH theme presets; screenshot.
      **Expected PASSING:** a visible ring (`LauncherAppGrid.tsx:73` 2px accent `:focus-visible`;
      global rule in `apps/ui/src/app/theme/system.ts`). **Staged defect (same leg):** inject
      `outline: none !important; box-shadow: none !important` on `:focus-visible` → no ring; REVERT.
      **World it differs from:** ring present vs absent (mutation = the injected style).
- [ ] **F-12 (LIVE / A11Y-REDUCED-MOTION, L-2):** read the loaded CSSOM for the
      `@media (prefers-reduced-motion: reduce)` suppression on the mascot
      (`apps/ui/src/shared/components/fredo-avatar/fredoAvatarIdle.css`, `animation: none`) +
      `window.matchMedia('(prefers-reduced-motion: reduce)').matches`; cite the green unit pin.
      **Expected PASSING:** the suppression rule is in the CSSOM and the pin is green. **Staged
      defect:** inject an un-suppressed `animation` on the mascot selector → the animation runs under
      reduce; REVERT. **Named blocker:** the live preference FLIP is undrivable (no media-emulation
      lever in the Tauri MCP driver).
- [ ] **F-13 (LIVE / A11Y-TARGET-SIZE, L-3):** measure `getBoundingClientRect()` of a launcher tile
      (INTERACTIVE) and of the decorative mascot (control) via `tauri_webview_execute_js`; screenshot.
      **Expected PASSING:** interactive targets ≥ 24×24 CSS px; the decorative element (<24) does NOT
      fail (AC5). **Staged defect:** inject a focusable 20×20 control → fails; REVERT. **World it
      differs from:** an interactive 20×20 fails while a decorative 20×20 passes.

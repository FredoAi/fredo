# a11y-row-discipline — Regression

> "Must not change" baseline for the a11y-row discipline (#3306). This spec ships a READ-ONLY
> planning-exit check + committed prose + a `.md` durable suite — it must NOT alter the existing
> planning-exit census, the UI-surface gate, product behaviour, or any human-owned file.
> Read-base for every literal: spec tip `075f5fb`.
>
> Run this file alongside `.opencode/tests/pipeline-hygiene/` and `.opencode/tests/pipeline/`
> (overlapping planning-exit surface) whenever a spec touches the census or the check scripts.

## Invariants (must NOT change)

- [ ] **R-1 (census QA predicate unchanged):** the census's own QA-row predicate in
      `.opencode/scripts/check-plan-drivability.ps1` (the placeholder / empty-evidence / no-table
      logic) is byte-identical — ST-5 ADDS a child-composition block, it does not weaken the
      existing predicate.
- [ ] **R-2 (UI-child block unchanged):** the existing `check-ui-surface-declared.ps1` composition
      block in `check-plan-drivability.ps1` is byte-identical; the new a11y child is composed
      ALONGSIDE it, with the ONE merged exit code preserved.
- [ ] **R-3 (human-owned files untouched):** `opencode.json` and `AGENTS.md` are NOT edited; the new
      check takes NO new shell grant (reached only as a census child).
- [ ] **R-4 (no existing pin weakened):** `test-scripts.ps1` gains the new pin(s); no existing pin is
      renamed, weakened, disabled, or deleted (G-419 for the harness's own literals).
- [ ] **R-5 (single definition site):** the three a11y rows are defined ONCE in the QA playbook; no
      second definition site exists (and the plan template restates no row text).
- [ ] **R-6 (no product-code change; read-only instrument):** no file under `apps/**` is modified by
      this spec; `check-a11y-rows-declared.ps1` writes nothing (`git status --porcelain` clean after a
      run); `window-a11y.ps1` is untouched (it is an UNRELATED native-window instrument).

## Overlapping suites to run alongside

- `.opencode/tests/pipeline-hygiene/` and `.opencode/tests/pipeline/` — planning-exit / census
  surface; the new child is composed into the same census entry point.
- `.opencode/tests/theming/functional.md` — the global `:focus-visible` rule
  (`apps/ui/src/app/theme/system.ts`) the `A11Y-FOCUS` live row reads.
- `.opencode/tests/avatar-motion/` — the launcher mascot motion + `fredoAvatarIdle.css` suppression
  the `A11Y-REDUCED-MOTION` live row reads.

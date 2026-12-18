# contrast-gate — #3496 Appearance + Layout extension

> Extension of the **contrast-gate** feature domain for pipeline feature **#3496**. These rows
> extend `functional.md` — the gate must stay green over the Appearance + Layout redesign and the
> four carriers' new/changed surfaces must clear the contract floors. Row ids `CG3496-n` are
> PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-task: ST5
> (token-literals audit) with the carriers ST1–ST4.
>
> **Verification policy for this extension: the gate is the oracle** —
> `pnpm --filter @fredo/ui contrast:gate` exits 0 and the rendered values read below are taken on
> the served tree at the `Tested commit:`.

## Gate green over the redesign (ST5)

- [ ] **CG3496-1 (AC5 / ST5) — the gate exits 0 on the spec tip.** Run
      `pnpm --filter @fredo/ui contrast:gate`.
      **Expected:** `EXITCODE=0`; the preset/surface/state/pair enumeration is unchanged (the
      redesign adds no new pair class beyond the shipped set); the run is read-only
      (`git status --porcelain` clean after).
      **fails if:** the gate reddens (a redesigned carrier introduced a below-floor pair) or the
      enumeration shrinks.
- [ ] **CG3496-2 (AC5 / ST5) — the redesigned surfaces clear the floors.** Read the contrast of the
      section description text, the `<h3>` group headings, the enum-like rows' labels, the shared
      status region text and the destructive-confirm copy under the dark base and a light preset.
      **Expected:** body text ≥ 4.5:1, non-text UI ≥ 3:1; quote the measured ratios per surface.
      **fails if:** a pair is below its floor or the reading is taken in only one preset.
- [ ] **CG3496-3 (X4.2 / ST5) — no new literal enters the audited set.** Confirm the four carriers
      are in `AUDITED_FILES` and the absolute-literal scan finds zero new offenders.
      **fails if:** a carrier is unaudited or a chrome literal was added.

## Regression

- [ ] **CG3496-R1 (AC5) — sibling drain rows unchanged.** `.opencode/tests/theme-contrast-drain/`
      rows keep their verdicts; the gate's source files are untouched.
      **fails if:** the gate's contract source or baseline is edited to absorb a new offender.

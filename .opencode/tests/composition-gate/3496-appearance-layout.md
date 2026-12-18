# composition-gate — #3496 Appearance + Layout extension

> Extension of the **composition-gate** feature domain for pipeline feature **#3496**. These rows
> extend `functional.md` — the composition gate must stay green over the redesign, and the
> redesign REPLACES one-off composition with the shared primitives (fewer distinct heading/radius/
> spacing values, not more). Row ids `CPG3496-n` are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-tasks:
> ST1–ST4 (the carriers), ST5 (the audit).
>
> **Verification policy for this extension: the gate is the oracle** —
> `pnpm --filter @fredo/ui composition:gate` exits 0 on the spec tip, plus the committed-source
> read of the four carriers.

## Gate green + composition must not widen (ST1–ST5)

- [ ] **CPG3496-1 (AC5 / ST5) — the gate exits 0 on the spec tip.** Run
      `pnpm --filter @fredo/ui composition:gate`.
      **Expected:** `EXITCODE=0`; no rule fires on the four carriers or the section shell.
      **fails if:** the redesign introduced a fourth distinct radius / shadow / gradient / heading
      size (the local `SectionLabel` removal must REDUCE, not add, distinct heading treatments).
- [ ] **CPG3496-2 (X4.2 / ST5) — the redesign composes the shipped primitives.** Read the four
      carriers.
      **Expected:** each group/row/state uses `SettingsSectionPrimitives` / `SettingsSectionStates`
      rather than bespoke markup; the retired local `SectionLabel` / `RowOutcomeMessages` no longer
      define heading/row styles.
      **fails if:** a carrier still hand-rolls a heading/row state (the composition set widens).

## Regression

- [ ] **CPG3496-R1 (AC5) — the gate's constants are untouched.** `constants.ts` bounds are not
      relaxed to absorb the redesign.
      **fails if:** a bound/allowlist is widened to pass the redesign.

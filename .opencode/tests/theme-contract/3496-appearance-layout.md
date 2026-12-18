# theme-contract — #3496 Appearance + Layout extension

> Extension of the **theme-contract** feature domain for pipeline feature **#3496**. These rows
> extend `functional.md` — the contract's own consumption by the four redesigned carriers, and the
> `AUDITED_FILES` extension. Row ids `TC3496-n` are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-task: ST5
> (catalogue + token-literals audit).
>
> Both receipts are valid for this domain: the **contract** is the `pnpm --filter @fredo/ui
> contrast:gate` command + the rendered value read; the feature ships no telemetry producer, so no
> `telemetry_spans` leg (G-256).

## Contract consumption by the redesigned carriers (ST5)

- [ ] **TC3496-1 (AC5 / ST5) — the four carriers join `AUDITED_FILES`.** Read `AUDITED_FILES` in
      `apps/ui/src/applications/settings-app/components/__tests__/SettingsSurface.theming.test.tsx:43-69`,
      then list the four carriers.
      **Expected:** `BackgroundSettings.tsx`, `ThemingSettings.tsx`, `LayoutSettings.tsx`,
      `ZoneLayoutEditor.tsx` all appear in `AUDITED_FILES`; the audit run exits 0.
      **fails if:** a carrier is missing (the list is FIXED, so an unadded carrier is unaudited by
      construction).
      **Control (G-469):** the file list is enumerated from the directory, and the count of
      carriers present is quoted.
- [ ] **TC3496-2 (AC5 / ST5) — token-only paints resolve from the contract.** Read the computed
      values of the section description, the `<h3>` group headings, a colour row's swatch border
      and the error text under a light preset, the dark base and a user accent override.
      **Expected:** every chrome value traces to a semantic token / CSS var; a mutation of ONE
      token definition flips the rendered value (contract consumption, not a local copy).
      **fails if:** a value is a literal or a `var(--x)NN` alpha-append, or a token change does not
      move the rendered value.

## Regression

- [ ] **TC3496-R1 (AC5) — sibling gates unweakened.** `contrast:gate` + the theme-contract suite
      stay green with the four carriers audited; no existing assertion is weakened/disabled.
      **fails if:** a sibling assertion is weakened or the gate's enumeration shrinks.

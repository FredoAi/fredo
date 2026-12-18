# theming — #3496 Appearance + Layout extension

> Extension of the **theming** feature domain for pipeline feature **#3496**. These rows extend
> `functional.md` — the Theme Presets level-1 placement, the non-blocking preset affordance and
> the token-only paints after the Appearance redesign. Row ids `TH3496-n` are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-task: ST2
> (Appearance › Theme group).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the
> `Tested commit:`. No `telemetry_spans` leg (G-256).

## Theme Presets + affordance (ST2)

- [ ] **TH3496-1 (A1.2 / ST2) — preset select at level 1; affordance non-blocking.** Open
      Settings → Appearance.
      **Expected:** the preset select (`aria-label="Theme presets"`, `theme-preset-select`) renders
      at level 1; `theme-preset-affordance` is a `role="region"` with its
      `-count`/`-name`/`-save`/`-discard`/`-error` hooks, present ONLY while the selected preset's
      tokens have diverged; no `role="dialog"`, backdrop or focus trap exists.
      **fails if:** a dialog/backdrop/focus trap appears, the affordance is absent while diverged,
      or present while at the preset value.
- [ ] **TH3496-2 (X4.1 / ST2) — exports + hooks preserved.** Read `ThemingSettings.tsx`.
      **Expected:** `ThemePresetAffordance` / `ThemePresetAffordanceProps` still exported;
      `themingResetAffordance.test.tsx` green; every `theme-preset-affordance*`,
      `theme-reset-<key>` (×15), `theme-reset-defaults`, `theme-settings-status` hook unchanged.
      **fails if:** the export moved/renamed or a hook dropped (the consuming suite reddens).
- [ ] **TH3496-3 (AC5 / ST2) — token-only paints on the theming carrier.** Grep
      `ThemingSettings.tsx` and the Appearance carriers for `#[0-9a-fA-F]{3,8}`, `rgba(`, `hsla(`
      and `var(--x)NN` (excluding documented data-palette exemptions: the picked colour is USER
      DATA, not chrome).
      **Expected:** zero chrome literals; tints via `tint()`; the carriers are listed in
      `AUDITED_FILES` (`SettingsSurface.theming.test.tsx:43-69`).
      **fails if:** a carrier is missing from `AUDITED_FILES` or a chrome literal/alpha-append is
      found. Run `pnpm --filter @fredo/ui test:run src/applications/settings-app/components/__tests__/SettingsSurface.theming.test.tsx`.

## Regression

- [ ] **TH3496-R1 (AC5) — theming F-1..F-10 / R-11..R-17 stay green.** Preset select / override /
      reset semantics (`functional.md` F-4) are retained through the new row anatomy.
      **fails if:** a preset/override assertion is weakened or the reset observable changes
      silently.

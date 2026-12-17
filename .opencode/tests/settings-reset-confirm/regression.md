# settings-reset-confirm — Regression

> Durable regression baseline for the **Settings reset / destructive-confirmation /
> section-status** retained slice (Spec #3488): the "must not change" behaviour and the prior
> suites whose surfaces overlap this feature.
>
> **Row ids R-1 .. R-12 are PROVISIONAL (G-549):** new feature domain (folder absent at the
> spec tip `e550e373`, 2026-12-17 — directory read). Re-read the folder tail before promoting.

## Overlapping prior suites (run these on this testing phase)

- `.opencode/tests/settings/` — Settings shell, grouped nav, search, theme re-tint, section
  parity (`regression.md` + `functional.md`). This slice touches Theming, Telemetry and
  Database inside that shell.
- `.opencode/tests/settings-save/` — the immediate-apply / write-feedback contract
  (`useSettingsWrite` states, forced-failure lever protocol, no save footer). The resets reuse
  this exact controller and lever.
- `.opencode/tests/theming/` — theme presets, override precedence `override ?? preset ??
  base`, re-tint, reduced-motion and contrast behaviour of the theming surface.
- `.opencode/tests/postgres-config/` — the Database section's config/Apply/Reset-database
  contract and the deferred-commit exception.
- `.opencode/tests/theme-contract/` — the semantic-token contract (`bg.surface`,
  `border.default`, `status.errorStrong`, `accent.focusRing`).
- `.opencode/tests/composition-gate/` — distinct radii/shadows/spacing bounds the new dialog
  and affordance must stay inside.
- `.opencode/tests/contrast-gate/` — the WCAG contrast matrix across all 19 presets.

## Must-not-change baseline

- [ ] **R-1: Persistence literals unchanged.** `Fredo_theme_overrides`, `Fredo_theme_preset`,
  `Fredo_user_presets`, `tracing.enabled`, `tracing.metrics_enabled`,
  `tracing.metrics_aggregation_s`, `tracing.retention_days`, `tracing.logging_enabled`,
  `tracing.logging_level` — same keys, defaults (`true` / `true` / `'60'` / `'7'` / `true` /
  `'INFO'`) and serialization; `DEFAULT_PG_CONFIG` (`portMode: 'auto'`, `logVerbosity:
  'info'`) unchanged. `apps/ui/src/applications/settings/index.tsx:85-97` unchanged.

- [ ] **R-2: Theme precedence and reset semantics.** `override ?? preset ?? base` resolves
  identically; `resetTheme` still clears BOTH the preset and all overrides; 18 built-in
  presets + classic base unchanged; `USER_PRESET_PREFIX` = `user-`.

- [ ] **R-3: Immediate-apply contract.** No Save button / save footer added to Theming or
  Telemetry; `SettingsSectionPrimitives` keeps every existing export and the shipped
  `SettingsResetButton` defaults (no `confirmLabel` → one `onReset` call; dialog is
  `role="alertdialog"`, initial focus Cancel, focus returns to trigger, confirm calls
  `onReset` at most once, default `settings-reset-dialog` testid).

- [ ] **R-4: Database deferred-commit exception.** Postgres keeps its single Apply batch
  (`applyPostgresConfig`); no per-keystroke write added; password stays write-only and is
  never reset-able; port validation/clamping (`PG_PORT_MIN`/`PG_PORT_MAX`), `canApply` and the
  status strip preserved; `resetPostgresDatabase` contract unchanged and ONLY the confirmed,
  acknowledged `Reset database` action invokes it.

- [ ] **R-5: Telemetry backend contracts.** `telemetry_toggle`, `telemetry_metrics_toggle`,
  `telemetry_logging_toggle`, `telemetry_logging_set_level`, `telemetry_purge`,
  `telemetry_get_stats` payloads unchanged; the `!enabled` / `!metricsEnabled` /
  `!loggingEnabled` disabled-child logic preserved; the compact stats line stays; a section
  default-reset never purges and the purge action never counts as a default-reset.

- [ ] **R-6: Zero backend / IPC / schema / `gen_ai.*` change.** No new Tauri command; no change
  to any `save_setting` / `telemetry_*` / `postgres_*` payload; `Preferences` / `Settings`
  shapes untouched; zero `gen_ai.*` attributes added or changed.

- [ ] **R-7: Token-only paints.** All touched files stay token-only (semantic tokens / CSS
  vars / the shared `tint()`): zero hex/rgba literals, zero alpha-append onto a `var()`
  reference; `SettingsSurface.theming.test.tsx` `AUDITED_FILES` scan green; no new heading
  level (`Dialog.Title`, never a heading element); composition bounds green.

- [ ] **R-8: Accessibility baseline.** Every interactive control ≥ 24×24 CSS px; visible
  focus indicator through the theme focus token (`accent.focusRing` → `--accent-strong`), not
  the stock palette ring; `prefers-reduced-motion` honoured (`_motionReduce`); errors
  associated with their control (`role="alert"` / `aria-invalid` / `aria-describedby`); no
  keyboard trap outside an open `alertdialog`; state never carried by colour alone; every
  icon-only control has an accessible name (the reset button's `label`).

- [ ] **R-9: Existing Settings shell behaviour.** Grouped sidebar, nine static sections,
  search, nav parity and no `Fredo Setup` section (`#3468` keeps it retired); settings
  discovery of Terminal/SQL Studio pages unchanged.

- [ ] **R-10: Existing unit suites updated, not deleted.** `SettingsSectionPrimitives.test.tsx`,
  `usePersistedSetting.test.ts`, `ThemeProvider.test.tsx`, `SettingsSectionStates.test.tsx`,
  `SettingsSurface.theming.test.tsx` and `settingsService.test.ts` are all present and green.

- [ ] **R-11: Theming per-row editing untouched.** Colour picker, hex field, `FONT_OPTIONS`
  and per-row reset semantics for the 15 tokens unchanged; dirty-token semantics preserved (a
  token is dirty only on a true divergence; no affordance without a selected preset; preset
  switch clears it).

- [ ] **R-12: Regression behaviour on the retired modal.** `NewPresetPrompt` no longer mounts
  (no dialog on token divergence); nothing else that mounted it breaks; the theming surface
  remains fully keyboard-operable.

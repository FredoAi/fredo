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

- [x] **R-1: Persistence literals unchanged.** `Fredo_theme_overrides`, `Fredo_theme_preset`,
  `Fredo_user_presets`, `tracing.enabled`, `tracing.metrics_enabled`,
  `tracing.metrics_aggregation_s`, `tracing.retention_days`, `tracing.logging_enabled`,
  `tracing.logging_level` — same keys, defaults (`true` / `true` / `'60'` / `'7'` / `true` /
  `'INFO'`) and serialization; `DEFAULT_PG_CONFIG` (`portMode: 'auto'`, `logVerbosity:
  'info'`) unchanged. `apps/ui/src/applications/settings/index.tsx:85-97` unchanged.

- [x] **R-2: Theme precedence and reset semantics.** `override ?? preset ?? base` resolves
  identically; `resetTheme` still clears BOTH the preset and all overrides; 18 built-in
  presets + classic base unchanged; `USER_PRESET_PREFIX` = `user-`.

- [x] **R-3: Immediate-apply contract.** No Save button / save footer added to Theming or
  Telemetry; `SettingsSectionPrimitives` keeps every existing export and the shipped
  `SettingsResetButton` defaults (no `confirmLabel` → one `onReset` call; dialog is
  `role="alertdialog"`, initial focus Cancel, focus returns to trigger, confirm calls
  `onReset` at most once, default `settings-reset-dialog` testid).

- [x] **R-4: Database deferred-commit exception.** Postgres keeps its single Apply batch
  (`applyPostgresConfig`); no per-keystroke write added; password stays write-only and is
  never reset-able; port validation/clamping (`PG_PORT_MIN`/`PG_PORT_MAX`), `canApply` and the
  status strip preserved; `resetPostgresDatabase` contract unchanged and ONLY the confirmed,
  acknowledged `Reset database` action invokes it.

- [x] **R-5: Telemetry backend contracts.** `telemetry_toggle`, `telemetry_metrics_toggle`,
  `telemetry_logging_toggle`, `telemetry_logging_set_level`, `telemetry_purge`,
  `telemetry_get_stats` payloads unchanged; the `!enabled` / `!metricsEnabled` /
  `!loggingEnabled` disabled-child logic preserved; the compact stats line stays; a section
  default-reset never purges and the purge action never counts as a default-reset.

- [x] **R-6: Zero backend / IPC / schema / `gen_ai.*` change.** No new Tauri command; no change
  to any `save_setting` / `telemetry_*` / `postgres_*` payload; `Preferences` / `Settings`
  shapes untouched; zero `gen_ai.*` attributes added or changed.

- [x] **R-7: Token-only paints.** All touched files stay token-only (semantic tokens / CSS
  vars / the shared `tint()`): zero hex/rgba literals, zero alpha-append onto a `var()`
  reference; `SettingsSurface.theming.test.tsx` `AUDITED_FILES` scan green; no new heading
  level (`Dialog.Title`, never a heading element); composition bounds green.

- [ ] **R-8: Accessibility baseline.** Every interactive control ≥ 24×24 CSS px; visible
  focus indicator through the theme focus token (`accent.focusRing` → `--accent-strong`), not
  the stock palette ring; `prefers-reduced-motion` honoured (`_motionReduce`); errors
  associated with their control (`role="alert"` / `aria-invalid` / `aria-describedby`); no
  keyboard trap outside an open `alertdialog`; state never carried by colour alone; every
  icon-only control has an accessible name (the reset button's `label`).

  - **Round 1 (2026-12-17, served commit 65bd504) — FAIL.** Focus indicator, reduced-motion,
    error association, accessible names and no-trap all verified live (see functional F-27..F-29
    and the verdict); **the target-size clause fails**: the three Telemetry switches measure
    `40 × 20` CSS px (height 20 < 24) — see F-30. All other measured interactive controls
    ≥ 24×24.

- [x] **R-9: Existing Settings shell behaviour.** Grouped sidebar, nine static sections,
  search, nav parity and no `Fredo Setup` section (`#3468` keeps it retired); settings
  discovery of Terminal/SQL Studio pages unchanged.

- [ ] **R-10: Existing unit suites updated, not deleted.** `SettingsSectionPrimitives.test.tsx`,
  `usePersistedSetting.test.ts`, `ThemeProvider.test.tsx`, `SettingsSectionStates.test.tsx`,
  `SettingsSurface.theming.test.tsx` and `settingsService.test.ts` are all present and green.

  - **Round 1 (2026-12-17, served commit 65bd504) — FAIL.** The six named suites are present
    and green (49 / 7 / 20 / 14 / 17 / 15 tests = 122 tests, targeted run EXITCODE=0) and the
    new functional artifacts pass (70 tests). The pre-existing
    `src/app/providers/__tests__/ThemeProvider.doom.test.tsx` was NOT updated for the ST-2
    writer-signature change (Promise-returning `setOverride`/`setPreset`/…) and now fails 2 of
    3 tests (`pnpm --filter @fredo/ui test:run` → EXITCODE=1) — see F-22. Full run red: an
    existing ThemeProvider suite is red on the tested tree.

- [x] **R-11: Theming per-row editing untouched.** Colour picker, hex field, `FONT_OPTIONS`
  and per-row reset semantics for the 15 tokens unchanged; dirty-token semantics preserved (a
  token is dirty only on a true divergence; no affordance without a selected preset; preset
  switch clears it).

- [x] **R-12: Regression behaviour on the retired modal.** `NewPresetPrompt` no longer mounts
  (no dialog on token divergence); nothing else that mounted it breaks; the theming surface
  remains fully keyboard-operable.

---

## Round 1 execution log — 2026-12-17, served tree `spec/3488 @ 65bd504`

- **R-1 PASS** — `apps/ui/src/applications/settings/index.tsx` absent from
  `git diff origin/main HEAD --stat`; six `tracing.*` keys/defaults and the three `Fredo_*`
  theme keys read back from the embedded store (`telemetry-query.ps1 -Manifest
  .opencode/tmp/envs/spec3488/manifest.json`, PG port from manifest/pid file,
  `PG_PASSWORD_SOURCE=keychain`): `tracing.*` defaults true/true/`'60'`/`'7'`/true/`'INFO'`,
  `Fredo_theme_preset` / `Fredo_theme_overrides` / `Fredo_user_presets` unchanged shapes;
  `DEFAULT_PG_CONFIG` (`portMode: 'auto'`, `logVerbosity: 'info'`) via `pg_config_get`.
- **R-2 PASS** — `resetTheme` cleared BOTH keys live (`Fredo_theme_preset` row absent → reads
  `''`, `Fredo_theme_overrides` `{}`); `override ?? preset ?? base` observed (an override
  survived a preset switch; `--accent-primary` followed the override then reverted to the
  preset's value on row reset); 18 built-ins + user preset `user-…` prefix observed.
- **R-3 PASS** — no Save footer added (live DOM has no `*footer*`/`*save*` element in
  Appearance/Telemetry; source read of both sections); `SettingsSectionPrimitives.test.tsx`
  49 tests pass (exports + shipped `SettingsResetButton` defaults + alertdialog contract).
- **R-4 PASS** — draft resets wrote nothing (DB `pg_config_get` unchanged until Apply);
  Apply committed the batch; password field write-only (`type=password`, no reset control);
  `resetPostgresDatabase` only via the acknowledged Reset database confirm (never invoked by
  default-reset controls — F-8).
- **R-5 PASS (live)** — telemetry backend commands honored (toggle/reset produced the expected
  persisted keys); disabled-child logic preserved (children disabled while tracing OFF);
  stats line stays; section reset never purged (log table rows kept).
- **R-6 PASS** — `git diff origin/main HEAD --stat` lists only UI/TS + docs/ARCHITECTURE.md
  (no Rust, no Tauri command, no `gen_ai.*`).
- **R-7 PASS** — `contrast:gate` 50 passed, `composition:gate` 54 passed,
  `composition:selftest` 1 passed, `SettingsSurface.theming.test.tsx` 17 passed (AUDITED_FILES
  zero-literal scan); source read of the touched section files shows token-only paints.
- **R-8 FAIL** — see F-30 (Telemetry switches 40 × 20 CSS px).
- **R-9 PASS** — grouped sidebar with the five groups and nine static sections rendered;
  `settings-nav-telemetry`, `settings-nav-postgres` (Database), `settings-nav-appearance`
  reachable; no `Fredo Setup` section.
- **R-10 FAIL** — see F-22 (ThemeProvider.doom.test.tsx 2/3 red; full `test:run` exit 1).
- **R-11 PASS** — colour pickers / hex display / `FONT_OPTIONS` selects rendered; per-row
  reset disabled without an override, enabled with one; affordance only when a preset is
  selected and a true divergence exists; preset switch clears it.
- **R-12 PASS** — `NewPresetPrompt.tsx` deleted in the diff; no dialog/backdrop on token
  divergence live (zero `[role=dialog]`/`[role=alertdialog]` inside `window-content-settings`);
  the inline affordance is keyboard-reachable (Tab order input → Save → Discard; no trap).

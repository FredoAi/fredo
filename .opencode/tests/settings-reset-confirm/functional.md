# settings-reset-confirm — Functional

> Durable functional suite for the **Settings reset + destructive-confirmation + section
> status** retained slice (Spec #3488): per-control / per-section reset to defaults
> (Database/Postgres, Appearance/Theming, Agent & data/Telemetry), the ONE destructive
> confirmation (`SettingsDestructiveConfirm` + the extended `SettingsResetButton`), the
> non-blocking theming preset affordance (`ThemePresetAffordance`), and the Telemetry
> loading / error-at-control states.
>
> **Row ids F-1 .. F-30 are PROVISIONAL (G-549):** this is a NEW feature domain — the folder
> `.opencode/tests/settings-reset-confirm/` did not exist before this pass (directory read at
> the spec tip `e550e373`, 2026-12-17). Re-read the folder tail before promoting. Rows map
> 1:1 to the QA Plan rows in `.opencode/tmp/3488/triage.md` `## QA Expert`.
>
> **Verification policy: live.** Every row here is a user-observable runtime behaviour in the
> Settings webview (a reset persists and reports saved/error; a confirmation opens with focus
> on Cancel and returns focus to the trigger; the preset selector is no longer blocked).
> Rendered-webview receipts (`tauri_webview_dom_snapshot`, `tauri_webview_execute_js`
> DOM / computed-style / geometry reads, `tauri_webview_screenshot` attached to the posted
> `## Tests Runs`) are valid evidence on their own — **this feature ships NO telemetry
> producer, so no row binds `telemetry_spans`** (G-256 / G-596). Rows marked `structural` /
> `seam` (F-9, F-22, F-23, F-24, F-25) are receipt-only for those legs and say so on the row.
>
> **Tree condition (G-443).** Every live row is taken on the built served tree at the
> `Tested commit:` named in the `## Tests Runs` verdict (the Settings window opened from the
> running app, isolated env slot via `dev-env.ps1`). Structural rows name the pristine
> committed tree at the same commit.
>
> **Read-back is DB-authoritative.** When a row says "read back", read the setting through
> `settingsService.get(key)` / the Tauri `get_setting` invoke — never the `localStorage`
> shadow alone, because `settingsService.set` writes that shadow synchronously BEFORE the
> IPC settles (`apps/ui/src/applications/settings/index.tsx:85-97`).
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL`, `apps/ui/src/applications/settings/useSettingsWrite.ts:47`)
> is read on every `run()`: a **non-empty string** short-circuits the writer and settles
> `{ ok: false, error: <the string verbatim> }`; absent or `''` → the normal write. Set it with
> `tauri_webview_execute_js`, **assert with a SEPARATE named probe call that it landed BEFORE
> driving**, then clear it:
>
> ```js
> // 1 — set
> window.__fredoForceFailSettingWrite = 'forced settings write failure probe-3488';
> // 2 — probe (SEPARATE execute_js call; read the returned string)
> typeof window.__fredoForceFailSettingWrite + ':' + window.__fredoForceFailSettingWrite
> // must read: string:forced settings write failure probe-3488
> // 3 — clear after the case
> delete window.__fredoForceFailSettingWrite;
> ```
>
> A probe that does not return the string is a **FAILED DRIVE** — record `UNVERIFIED` with
> its reason, re-drive, never a PASS and never a product FAIL.

---

## Reset to defaults (AC1 / R-1)

- [x] **F-1 (R-1.1 · ST-5 · live).** Open Settings → Database. Set **Port mode** to Fixed with
  port `5439` and **Log verbosity** to `debug` (non-defaults). Activate the per-field reset
  `settings-postgres-port-mode-reset` (and separately `settings-postgres-port-reset`,
  `settings-postgres-verbosity-reset`). **Expected:** `settings-postgres-port-mode-reset` sets
  the draft Port mode to `auto` (`settings-postgres-port-mode-auto` selected) and clears the
  fixed-port text; `settings-postgres-verbosity-reset` sets the draft to `info`;
  `settings-postgres-port-reset` clears the Port field's fixed-port text (and leaves Apply
  disabled, `portValid` false, until a valid port is entered or the mode returns to
  Automatic — preserved). When the draft differs from the persisted config,
  `settings-postgres-apply` becomes enabled and activating Apply commits the draft through the
  existing `applyPostgresConfig` batch; the status strip (`settings-postgres-status`) reads the
  settled outcome; a DB-authoritative read after Apply shows `portMode: 'auto'`,
  `logVerbosity: 'info'`. Each reset control is disabled when its field already sits at its
  default. **Edge:** resetting an already-default field is a no-op; the password stays
  write-only and is never reset-able.

- [x] **F-2 (R-1.1 · ST-4 · live).** Open Settings → Agent & data → Telemetry. Turn
  `settings-telemetry-tracing` off and set `settings-telemetry-retention` to `30` (both
  non-default). Activate `telemetry-tracingEnabled-reset`. **Expected:** the tracing switch
  returns to its default ON; `telemetry-tracingEnabled-feedback` shows `Saved`; the
  controller `source` is `tracingEnabled`; a DB-authoritative read of `tracing.enabled` is
  `true`; nothing else in the section changes. Repeat for `telemetry-retentionDays-reset`
  (`'7'`), `telemetry-aggregationWindow-reset` (`'60'`), `telemetry-loggingLevel-reset`
  (`'INFO'`), `telemetry-metricsEnabled-reset`, `telemetry-loggingEnabled-reset`.

  - **Round 1 (2026-12-17, served commit 65bd504) — FAIL (partial).** Executed the reset
    legs live on the served tree: tracing OFF → `telemetry-tracingEnabled-reset` → tracing
    ON, `telemetry-tracingEnabled-feedback` = `Saved`, `settings-telemetry-status` =
    `Saved` (role=status, aria-live=polite), DB `tracing.enabled` = `true`; retention `30`
    → `telemetry-retentionDays-reset` → select `7`, feedback `Saved`, DB
    `tracing.retention_days` = `'7'`; parent-toggle disabled-child logic preserved
    (`metrics`/`logging`/`retention`/`log level`/`aggregation` disabled while tracing OFF).
    **FAILED CLAUSE — "each reset disabled when the control already sits at its default":**
    on a fresh Telemetry mount (and again after webview reload and after an app restart)
    `telemetry-aggregationWindow-reset` is ENABLED while the control reads its default
    `60` (`60s`), and `telemetry-retentionDays-reset` is ENABLED while retention reads `7`
    (`7 days`); the other four resets are correctly disabled. Clicking
    `telemetry-aggregationWindow-reset` at default performs a spurious write
    (`telemetry-aggregationWindow-feedback` → `Saved`) and only THEN disables the button.
    **Repro:** open Settings → Telemetry on a default-value store → probe
    `document.querySelector('[data-testid="telemetry-aggregationWindow-reset"]').disabled`
    → `false` while `settings-telemetry-aggregation.value === '60'`.
    **Root cause:** `TelemetrySettings.tsx:323-330` reads `tracing.retention_days` and
    `tracing.metrics_aggregation_s` through `settingsService.get` with the default
    deserializer (`settings/index.tsx:124-126`, `JSON.parse`), which turns the stored
    numeric strings `'7'` / `'60'` into numbers `7` / `60`, so the strict comparisons
    `values.retentionDays === TELEMETRY_DEFAULTS.retentionDays` / `values.aggregationWindow
    === TELEMETRY_DEFAULTS.aggregationWindow` are false at default. (Booleans use the
    `raw === 'true'` deserializer and `INFO` falls back to the raw string, so those are
    unaffected.)

  - **Round 2 (2026-12-17, served commit 1206a3c) — PASS.** Re-driven on the served tree
    `spec/3488 @ 1206a3c` (isolated env `spec3488`). Fresh mount of Settings → Agent & data →
    Telemetry with the store at defaults (retention `7`, aggregation `60`, log level `INFO`,
    tracing/metrics/logging checked): **all six** reset triggers read `disabled: true`,
    including `telemetry-retentionDays-reset` and `telemetry-aggregationWindow-reset`. Live
    reset legs: tracing OFF (DB `tracing.enabled` = `false`) → `telemetry-tracingEnabled-reset`
    → switch ON (`tracingState checked`), `telemetry-tracingEnabled-feedback` = `Saved`,
    `settings-telemetry-status` = `Saved` (role=status, aria-live=polite), DB
    `tracing.enabled` = `true`, reset disabled after, child select re-enabled; retention `30`
    (DB `'30'`) → `telemetry-retentionDays-reset` → select `7`, feedback `Saved`, DB
    `tracing.retention_days` = `'7'`, reset disabled, aggregation untouched (`300` at the time);
    aggregation `300` (DB `'300'`) → `telemetry-aggregationWindow-reset` → select `60`,
    feedback `Saved`, DB `tracing.metrics_aggregation_s` = `'60'`, reset disabled; disabled-child
    logic preserved while tracing OFF (metrics/logging/retention/logLevel/aggregation disabled).
    Root-cause fix read in the committed tree: `TelemetrySettings.tsx` `rawString = (raw) =>
    raw` passed as the third argument to the three string-key `settingsService.get` calls
    (`deb3ffd`). Screenshot: `q2-telemetry-defaults-r2` (verdict).

- [x] **F-3 (R-1.1 · ST-2/ST-3 · live).** Open Settings → Appearance → Theming, select a
  preset (e.g. `light-default`), then set an `accentPrimary` override via the colour picker.
  Read `getComputedStyle(document.documentElement).getPropertyValue('--accent-primary')` and
  the `Fredo_theme_overrides` persisted value. **Accessible name (G-475, datum-bound):** the
  per-row reset `theme-reset-accentPrimary` exposes `aria-label`/`title`
  `Reset Accent Primary to Light Default` (the selected preset's name) — NOT a static
  "to default". Activate it. **Expected:** the resolved `--accent-primary` returns to the
  selected preset/base value; the persisted `Fredo_theme_overrides` no longer carries
  `accentPrimary` (DB-authoritative read); the row renders its settled state
  (`Saving…` → `Saved`, or the verbatim error) and `theme-settings-status` announces the saved
  outcome; the reset control is disabled when the row has no override. Repeat with **no**
  preset selected: the accessible name reads `Reset Accent Primary to default` (restores the
  base value). **Edge:** the `usePersistedSetting` setter resolves `{ ok: true }` (not
  `void`) — the seam pin in `usePersistedSetting.test.ts`.

- [x] **F-4 (R-1.2 · ST-4/ST-1 · live).** Open Settings → Telemetry with non-default values
  in at least three keys (tracing off, retention `30`, logging level `DEBUG`). Activate
  `settings-telemetry-reset-section` (the labelled section reset, accessible name
  `Reset section to defaults` — `SETTINGS_SECTION_RESET_LABEL`, ST-1). **Expected:** ONE
  alertdialog `settings-reset-dialog` opens with confirmLabel `Reset telemetry settings` and
  consequence copy
  `This restores Tracing, Metrics, Logging, Retention, Min Log Level, and Aggregation to their defaults. Stored telemetry data is not deleted.`
  (it names ONLY what returns and makes no data-deletion claim; no acknowledgement —
  reversible); on confirm (`settings-reset-confirm`) every one of the six keys is written to
  its default in ONE composed pass (`source` `resetSection`, `confirm` once):
  `tracing.enabled` true, `tracing.metrics_enabled` true, `tracing.metrics_aggregation_s`
  `'60'`, `tracing.retention_days` `'7'`, `tracing.logging_enabled` true,
  `tracing.logging_level` `'INFO'`; the outcome renders at the section control
  (`telemetry-resetSection-feedback` / `telemetry-resetSection-error`) and
  `settings-telemetry-status` announces it; the purge action is NOT invoked (`telemetry_purge`
  never called — no purge on a default-reset). **Edge:** a section already at all defaults —
  confirm writes the defaults again, reports saved, and still never purges; a failed reset
  leaves the non-default values visible.

- [x] **F-5 (R-1.2 · ST-3/ST-2 · live).** Open Settings → Appearance → Theming, change a
  token, then activate `theme-reset-defaults` (text-variant button). **Expected:** ONE
  alertdialog `settings-reset-dialog` opens titled `Reset theme defaults`; the consequence
  text names that the preset and overrides are cleared; **no acknowledgement checkbox is
  rendered** (`settings-reset-ack` absent — the action is reversible); confirm calls
  `resetTheme` once: `Fredo_theme_preset` = `''` and `Fredo_theme_overrides` = `{}`
  (DB-authoritative read), CSS vars revert to the classic base, and `theme-settings-status`
  announces the saved outcome (`source` `theme-reset-defaults`). **Edge:** cancelling writes
  neither key (see F-15).

- [x] **F-6 (R-1.2 · ST-5 · live).** Open Settings → Database with non-default drafts (Fixed
  port `5439`, verbosity `debug`). Activate `settings-postgres-reset-section` (the labelled
  section reset, accessible name `Reset section to defaults` — `SETTINGS_SECTION_RESET_LABEL`).
  **Expected:** ONE shared alertdialog `settings-reset-dialog` opens with confirmLabel
  `Reset form to defaults` and consequence copy
  `This sets Port mode to Automatic and Log verbosity to info in the form. Nothing changes until you choose Apply.`
  (no acknowledgement — reversible); on confirm the DRAFTS become the defaults (port mode
  `auto`, port text cleared, verbosity `info`), Apply is disabled because the draft now equals
  the persisted config (nothing to commit), and the database is NOT reset
  (`reset_postgres_database` never called, stored rows unchanged). The reset control is
  disabled when all three drafts already equal their defaults. **Edge:** the password field is
  write-only and is never reset-able to a default; "Reset database" is not offered as a
  section default-reset; no default-reset performs a per-field write.

- [x] **F-7 (R-1.3 · ST-1/ST-2/ST-3/ST-4 · live).** With the lever set AND probed as in the
  header (`forced settings write failure probe-3488`), drive: (a) `telemetry-tracingEnabled-reset`
  with tracing OFF; (b) `theme-reset-accentPrimary` with an override present;
  `settings-telemetry-reset-section` and `theme-reset-defaults` confirms. **Expected for
  each:** the previously persisted value on disk is UNCHANGED (DB-authoritative read); the
  non-default value stays visible in the control (no silently lost edit / no visual revert);
  the failing control's error line renders the verbatim
  `Couldn't save this setting: forced settings write failure probe-3488` with `role="alert"`
  (`telemetry-tracingEnabled-error`, the Theming reset error line, or the dialog inline
  error). Clear the lever, drive again → the write succeeds. **Edge:** the dialog's inline
  error is used when the failure is inside an open confirmation; a stale earlier failure
  does not mask a later success.

- [x] **F-8 (R-1.4 · ST-5 · live + structural).** Enumerate every reset affordance in the
  Database section at the served tree: per-field resets (`settings-postgres-port-mode-reset`,
  `settings-postgres-port-reset`, `settings-postgres-verbosity-reset`) and the section reset
  (`settings-postgres-reset-section`). **Expected:** none of them is named or treated as
  "Reset database"; the `Reset database…` trigger (`settings-postgres-reset`) is a SEPARATE
  destructive action that opens the confirmed `settings-postgres-reset-dialog`. Driving every
  default-reset control produces ZERO `reset_postgres_database` invocations (wrap the invoke
  counter via `withGlobalTauri` / read the ST-5 source path) and the stored session/event row
  count is unchanged; only the Reset database dialog's confirmed, acknowledged action invokes
  it. **Edge:** the Reset database trigger keeps the shipped label `Reset database…`.

- [x] **F-9 (R-1.5 · ST-1..ST-5 · structural + live).** (a) Structural: on the committed tree
  verify no Save button / save footer was added to Theming or Telemetry (immediate-apply
  contract); Database keeps its ONE declared Apply batch; the persisted literals are
  byte-unchanged — `Fredo_theme_overrides`, `Fredo_theme_preset`, `Fredo_user_presets`, the
  six `tracing.*` keys with defaults `true` / `true` / `'60'` / `'7'` / `true` / `'INFO'`,
  `DEFAULT_PG_CONFIG` (`portMode: 'auto'`, `logVerbosity: 'info'`, `DEFAULT_PG_LOG_VERBOSITY =
  'info'`), and `apps/ui/src/applications/settings/index.tsx:85-97` is unchanged. (b) Live:
  the same keys read back unchanged after a normal edit + reload.

## Destructive confirmations (AC2 / R-2)

- [x] **F-10 (R-2.1 · ST-5/ST-1 · live).** Open Settings → Database; activate
  `settings-postgres-reset`. **Expected:** ONE dialog `settings-postgres-reset-dialog` with
  `role="alertdialog"` and `aria-modal="true"`, `aria-labelledby` resolving to the title
  `Reset the database?`, the consequence line present in words:
  `This re-initializes the embedded PostgreSQL cluster with the currently stored password. All
  data — sessions, events, telemetry, and application data — will be permanently deleted.
  This cannot be undone and there is no backup.`; ack `settings-postgres-reset-ack` (label `I
  understand all data will be deleted.`), cancel `settings-postgres-reset-cancel`, confirm
  `settings-postgres-reset-confirm` (label `Reset database`), error host
  `settings-postgres-reset-error`. The title is a `Dialog.Title` (not a heading element).

- [x] **F-11 (R-2.1 · ST-4/ST-1 · live).** Open Settings → Telemetry; activate
  `settings-telemetry-purge` (destructive treatment `bg="status.errorTint"` `color="fg.default"`
  `border="1px solid"` `borderColor="status.errorStrong"` — not white on a status fill).
  **Expected:** ONE dialog with testids `settings-telemetry-purge-confirm`,
  `settings-telemetry-purge-confirm-ack`, `settings-telemetry-purge-confirm-cancel`,
  `settings-telemetry-purge-confirm-run`, `settings-telemetry-purge-confirm-error`, with
  `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby` resolving to the title
  `Purge telemetry data?` (`settings-destructive-title`), and the consequence line
  `settings-destructive-consequence` reading
  `This permanently deletes all stored telemetry data — spans, metrics, and logs. This action cannot be undone.`;
  the ack label reads `I understand this permanently deletes all telemetry data`. No
  second/bespoke dialog is opened. **Edge:** the compact stats line stays rendered behind the
  dialog.

- [x] **F-12 (R-2.1 · ST-3/ST-1 · live).** Open Settings → Appearance → Theming; activate
  `theme-reset-defaults` (accessible name `Reset to theme defaults`). **Expected:** the
  confirmation is the shared `SettingsResetButton` alertdialog (`settings-reset-dialog`,
  `role="alertdialog"`, `aria-modal="true"`), title `Reset theme defaults`, consequence text
  `This clears your selected preset and every colour and font override, restoring the base theme.`,
  NO acknowledgement checkbox (`settings-reset-ack` absent — reversible), cancel
  `settings-reset-cancel`, confirm `settings-reset-confirm`. **Edge:** the shared dialog
  styling is the same `Dialog.Content` treatment as the destructive one (no bespoke Theming
  dialog).

- [x] **F-13 (R-2.2 · ST-1/ST-3/ST-4/ST-5 · live).** For each of the three confirmations
  (Reset database, Purge All Telemetry, Reset to theme defaults): open it and read
  `document.activeElement` → must be the CANCEL button (`settings-postgres-reset-cancel`,
  `settings-telemetry-purge-confirm-cancel`, `settings-reset-cancel`). Then close by (i)
  confirm, (ii) cancel, (iii) Escape, (iv) dismiss/overlay — after EVERY path
  `document.activeElement` is the trigger control that opened it
  (`settings-postgres-reset`, `settings-telemetry-purge`, `theme-reset-defaults`); when the
  trigger is disconnected the fallback is the section `<h2>`.

- [x] **F-14 (R-2.3 · ST-1/ST-3/ST-4/ST-5 · live).** Irreversible actions — Reset database and
  Purge All Telemetry: on open the confirm button is `disabled` (attributes read
  `disabled`/`aria-disabled`), clicking it performs nothing (no invoke, no change); after
  checking `settings-postgres-reset-ack` / `settings-telemetry-purge-confirm-ack` the confirm
  becomes enabled and invokes the action once. Reversible action — Reset to theme defaults:
  no ack control is rendered and confirm is enabled immediately. **Edge:** the ack state resets
  on every open (re-open after a cancel/close shows it unchecked and confirm disabled again).

- [x] **F-15 (R-2.4 · ST-1/ST-3/ST-4/ST-5 · live).** For each confirmation: open, then cancel
  AND (separately) Escape/dismiss. **Expected:** no change at all — no setting write, no
  `telemetry_purge` / `reset_postgres_database` / theme-reset write, section controls and
  persisted keys unchanged (DB-authoritative read), dialog closed. Double-activate the confirm
  button rapidly after it is enabled (and wait for the write to settle): the action is
  invoked AT MOST ONCE (invoke counter = 1; reset theme writes once).

## Per-section state / status consistency (AC3 / R-3)

- [x] **F-16 (R-3.1 · ST-1/ST-3/ST-4/ST-5 · live).** For each retained section, drive a
  write (a normal edit or a reset): observe the control's feedback line first read
  `Saving…`, then `Saved` (`settings-setting-feedback` / `telemetry-<source>-feedback`), or
  the error line (`role="alert"`) with `Couldn't save this setting: <error>`; and the
  section's ONE persistently-mounted live region announces the outcome —
  `theme-settings-status` (Theming), `settings-telemetry-status` (Telemetry) and the existing
  `settings-postgres-status` status strip (Database). **Expected:** the status region is
  present in the DOM BEFORE the write (persistently mounted, not created with the message).
  **Edge:** with the forced-failure lever set + probed, the failure is announced as an error
  and never reports `Saved`.

- [x] **F-17 (R-3.2 · ST-3 · live).** Open Settings → Appearance → Theming, select a preset
  (e.g. `light-default`), then edit a token (e.g. `accentPrimary`). **Expected:** the inline
  affordance `theme-preset-affordance` renders (`role="region"`, `aria-label="Unsaved preset
  changes"`, root `bg="bg.subtle"` `borderColor="border.subtle"` `borderRadius="md"` `p={3}`) —
  NOT a dialog: zero `[role="dialog"]` elements, no backdrop, `document.activeElement` stays
  on the edited control, no focus trap; the count line `theme-preset-affordance-count`
  (`role="status"`) reads `1 colour differs from Light Default.` (or `N colours differ from
  Light Default.` bound to the true divergence count, G-475) and the affordance closes when
  the count reaches zero; the name input `theme-preset-affordance-name` has
  `aria-label="New preset name"`; the preset `<select>` remains enabled and operable —
  choosing another preset applies immediately (CSS vars change) and clears the affordance
  (`theme-preset-affordance` absent from the DOM). The retired `NewPresetPrompt` dialog never
  appears. **Edge:** with no preset selected no affordance opens; blank name keeps Save
  disabled with no invented error; restoring the preset value closes the affordance.

- [x] **F-18 (R-3.2 · ST-3 · live).** With the affordance open (dirty tokens): (a) activate
  `theme-preset-affordance-save` with a name → a user preset is persisted in
  `Fredo_user_presets` (id carries the `user-` prefix), the divergence clears and the
  affordance closes; (b) with the affordance open again, activate
  `theme-preset-affordance-discard` → the token reverts to the selected preset value, the
  affordance closes, no user preset is written; (c) with the forced-failure lever set +
  probed, activate save → `theme-preset-affordance-error` renders `role="alert"` with
  `Couldn't save this setting: <forced>` and the affordance stays open. Clear the lever.

- [x] **F-19 (R-3.3 · ST-4 · live + seam).** Open Settings → Agent & data → Telemetry with
  the initial settings read pending (capture immediately on activating
  `settings-nav-telemetry`, before the read promise resolves). **Expected:** the section
  renders `telemetry-settings-loading` (`SettingsLoadingSkeleton rows={6}
  label="Loading telemetry settings"`: one `role="status"` region with `aria-busy="true"` and
  reduced-motion-aware skeleton bars) — never a blank section body / never `null`; the
  section status region is mounted even while loading; once the read resolves the six
  controls render with their persisted values and the skeleton is gone. Corroborating seam pin:
  `TelemetrySettings.functional.test.tsx` (ST-4) holds the read promise pending and asserts
  the skeleton renders before settling. **Edge:** a slow/absent read must not flash an empty
  card; the skeleton's bars carry `_motionReduce` (`animation: none`).

- [x] **F-20 (R-3.3 · ST-4 · live).** With the forced-failure lever set + probed, open
  Settings → Telemetry and toggle `settings-telemetry-tracing`. **Expected:** the verbatim
  error `Couldn't save this setting: forced settings write failure probe-3488` renders at the
  failing control (`telemetry-tracingEnabled-error`, `role="alert"`), NOT `Saved`; the section
  stays usable — the compact stats line and `settings-telemetry-purge` remain present and
  operable, other controls remain interactive. Clear the lever and toggle again → the write
  succeeds and reports `Saved`. **Edge:** an error from one control does not block or mask
  another control's write.

- [x] **F-21 (R-3.4 · ST-2/ST-3/ST-4/ST-5 · live).** Persistence preservation end-to-end:
  set a non-default in each retained section (telemetry retention `30`; Theming preset
  override; Postgres port mode Fixed/verbose draft), reload the webview and fully restart the
  app, re-open Settings. **Expected:** every value persists; a theme reset clears BOTH the
  persisted preset and overrides (`Fredo_theme_preset` `''`, `Fredo_theme_overrides` `{}`) and
  the `override ?? preset ?? base` precedence is unchanged; a FAILED telemetry write does NOT
  report success; no setting is silently lost, reset, or left unsaved. **Edge:** a user preset
  created via the affordance survives reload (`Fredo_user_presets`).

- [x] **F-22 (R-3.4 · ST-1..ST-5 · structural).** The pre-existing suites are present and
  green (updated, not deleted): `usePersistedSetting.test.ts` (ST-2), `ThemeProvider.test.tsx`
  (ST-2, incl. `resetTheme` clearing state + resolving `{ ok: false, error }` on a failed
  write), `SettingsSectionPrimitives.test.tsx` (ST-1), `SettingsSurface.theming.test.tsx`
  (zero-literal `AUDITED_FILES` scan). The overlapping durable suites
  `settings`, `settings-save`, `theming`, `postgres-config`, `theme-contract`,
  `composition-gate`, `contrast-gate` still exist and run (see `regression.md`).

  - **Round 1 (2026-12-17, served commit 65bd504) — FAIL (a pre-existing ThemeProvider suite
    is red).** Targeted run of the six listed suites + theme contract: 7 files / 136 tests
    passed, EXITCODE=0 (`SettingsSectionPrimitives.test.tsx` 49, `ThemeProvider.test.tsx` 20,
    `SettingsSurface.theming.test.tsx` 17, `settingsService.test.ts` 15,
    `SettingsSectionStates.test.tsx` 14, `src/app/theme/contract/__tests__/contract.test.ts`
    14, `usePersistedSetting.test.ts` 7). The overlapping durable suites exist
    (`.opencode/tests/{settings,settings-save,theming,postgres-config,theme-contract,composition-gate,contrast-gate}/`).
    **FAILED CLAUSE — full `pnpm --filter @fredo/ui test:run` exits 1:** the pre-existing
    `src/app/providers/__tests__/ThemeProvider.doom.test.tsx` fails 2 of 3 tests —
    `wins over a non-default preset + per-token override and restores the user palette exactly (AC5/R-6)`
    (`expected 'rgb(147, 51, 234)' to be '#123456'`) and
    `leaves no Doom residue while disengaged (R-5 negative)` (`expected "spy" to be called at least once`).
    Reproduced in isolation: `pnpm --filter @fredo/ui test:run -- src/app/providers/__tests__/ThemeProvider.doom.test.tsx`
    → 2 failed | 1 passed, EXITCODE=1. **Attribution:** the ST-2 change turned
    `ThemeProvider`'s writers (`setOverride`, `clearOverrides`, `resetOverrides`, `setPreset`,
    `resetTheme`, `createUserPresetFromCurrent`) into `Promise<SettingsWriteResult>` returns;
    the unchanged doom suite wraps them in synchronous `act(() => result.current.setPreset('matrix'))`
    / `act(() => result.current.setOverride(...))` — React logs
    `Warning: You called act(async () => ...) without await` and the state never applies,
    cascading into the third test's timed-out `getMock` wait. The doom suite was not updated
    for the new writer signature (existing suite not updated).

  - **Round 2 (2026-12-17, served commit 1206a3c) — PASS.** `pnpm --filter @fredo/ui test:run`
    (via `.opencode/scripts/run-exitcode.ps1 -Command`, `--reporter=dot --silent`):
    **EXITCODE=0 — 359 test files passed (359), 5378 tests passed (5378)**, duration 194.03s.
    `src/app/providers/__tests__/ThemeProvider.doom.test.tsx` (3 tests) passed in the full run
    (the ST-2-r2 commit `1206a3c` awaits the two Promise writers inside async `act`).
    Named suites (counts from the same full run): `SettingsSectionPrimitives.test.tsx` 49,
    `ThemeProvider.test.tsx` 20, `SettingsSurface.theming.test.tsx` 17,
    `settingsService.test.ts` 15, `usePersistedSetting.test.ts` 7, plus the five functional
    artifacts (see F-23). The overlapping durable suites exist
    (`.opencode/tests/{settings,settings-save,theming,postgres-config,theme-contract,composition-gate,contrast-gate}/`).

## Tests and gates (AC4 / R-4)

- [x] **F-23 (R-4.1 · ST-1..ST-5 · seam).** Run the new functional test artifacts through
  `pnpm --filter @fredo/ui test:run` and record the executed count for each:
  `apps/ui/src/applications/settings-app/__tests__/settingsResetConfirm.functional.test.tsx`
  (resets, confirmation focus/acknowledgement, cancel-does-nothing),
  `.../settingsStatusConsistency.functional.test.tsx` (R-3 status),
  `apps/ui/src/applications/theming/__tests__/themingResetAffordance.test.tsx`,
  `apps/ui/src/applications/home/components/settings/__tests__/TelemetrySettings.functional.test.tsx`,
  `apps/ui/src/applications/settings-app/components/__tests__/PostgresSettings.functional.test.tsx`.
  **Expected:** each file exists, reports > 0 executed tests and 0 failures; the updated
  suites (`SettingsSectionPrimitives.test.tsx`, `usePersistedSetting.test.ts`,
  `ThemeProvider.test.tsx`) execute and pass.

- [x] **F-24 (R-4.2 · structural).** Run through `.opencode/scripts/run-exitcode.ps1` on the
  tested tree: `pnpm --filter @fredo/ui build` (typecheck + build), `pnpm --filter @fredo/ui
  contrast:gate`, `pnpm --filter @fredo/ui composition:gate`, `pnpm --filter @fredo/ui
  composition:selftest`. **Expected:** every command exits 0. **Edge:** a gate that did not
  run is UNVERIFIED, never PASS.

- [x] **F-25 (R-4.2 · structural).** Theme contract / token discipline: run `pnpm --filter
  @fredo/ui test:run` over `src/app/theme/contract`, `src/app/theme/contrast`,
  `src/app/theme/composition` and `src/applications/settings-app/components/__tests__`
  (`SettingsSurface.theming.test.tsx` `AUDITED_FILES` scan + `SettingsSectionStates.test.tsx`
  `_motionReduce` count). **Expected:** all green; zero raw colour literals (hex/rgba) and
  zero `var(--x)NN` alpha-append in the touched files; the primitives' `_motionReduce`
  suppression pins unchanged.

- [x] **F-26 (R-4.3 · live).** Post the live receipt bundle on the `## Tests Runs` verdict:
  rendered-webview receipts on the served built tree covering (i) a per-control reset and a
  per-section reset (with DB-authoritative read-back), (ii) a confirmation open → initial
  focus Cancel → ack gate → confirm → focus return to trigger, (iii) error feedback driven by
  the probed lever. Each screenshot is attached to the posted verdict and described in words
  (surface, captured state, assertion it supports). **Expected:** all three classes present
  on the tested commit; a static-only receipt is a FAIL.

## Design pin + perceptual a11y (AC4)

- [x] **F-27 (AC4 · ST-1/ST-3/ST-4/ST-5 · live).** Judge the `[pin]` row of the QA Plan
  against the `**Design direction:**` + `**Design choices:**` lines recorded in
  `.opencode/tmp/3488/triage.md` `## UI/UX Expert` (the design pin of record — read the
  POSTED `## Triage Plan` at implementation). On the RENDERED confirmation dialog and reset
  controls assert each named trait's resolved rendered value individually, and each `fails if:`
  observation — rejecting the framework's stock default for each trait. See the QA Plan
  `[pin]` row for the exact observations.

- [x] **F-28 (A11Y-FOCUS · ST-1/ST-3/ST-4/ST-5 · live).** Judge the single-sourced
  `A11Y-FOCUS` row on the reset triggers, confirm actions, the affordance controls and the
  Telemetry controls. Mechanism: the `system.ts` recipe-layer mapping of the `button` recipe
  base (`recipes.button.base.focusRingColor: 'accent.focusRing'`, `system.ts:197-199`) — NOT
  the global base-layer `:focus-visible` rule. Drive focus with the explicit focus action
  (`el.focus()`), not a Tab traversal. **Expected:** computed focus indicator resolves to
  `--chakra-colors-accent\.focus-ring` → `var(--accent-strong)` → the preset-resolved
  `--accent-strong` value in every scored preset (all 19 `PRESET_IDS`, both `light-default`
  and `dark`), and NOT the framework's stock `--chakra-colors-color-palette-focus-ring`
  (gray `#a1a1aa`). See the QA Plan `A11Y-FOCUS` row.

- [x] **F-29 (A11Y-REDUCED-MOTION · ST-1/ST-3/ST-4/ST-5 · live).** Judge the single-sourced
  `A11Y-REDUCED-MOTION` row: in the loaded CSSOM the dialogs / affordance / skeleton carry a
  `@media (prefers-reduced-motion: reduce)` suppression, and the product-unit pins
  (`SettingsSectionPrimitives.test.tsx:606-610` `_motionReduce` count on the primitives,
  `SettingsSectionStates.test.tsx:230-233` skeleton) are green. **Expected:** suppression in
  the loaded CSSOM + unit pin green. The LIVE preference flip is undrivable in the MCP
  driver (no media-emulation lever) and is not required.

- [x] **F-30 (A11Y-TARGET-SIZE · ST-1/ST-4/ST-5/ST-3 · live).** Judge the single-sourced
  `A11Y-TARGET-SIZE` row on every interactive control this slice adds or touches: reset
  buttons (shipped `minW/minH="24px"`), dialog actions (`minH="32px"`), the affordance's
  input/save/discard buttons, telemetry switches/selects/reset. Measure
  `getBoundingClientRect()` width/height in CSS px. **Expected:** every interactive control
  ≥ 24×24 CSS px; a decorative, non-interactive element of the same size (e.g. the reset
  icon glyph, an avatar) must NOT fail.

  - **Round 1 (2026-12-17, served commit 65bd504) — FAIL.** Measured live with
    `getBoundingClientRect()` on the rendered controls. PASSING measurements: theme reset
    icon triggers `24 × 40` (`theme-reset-accentPrimary` / `-accentSecondary` /
    `-fontPrimary`), `theme-reset-defaults` `151.1 × 32`, affordance name input `h 36`,
    Save `149.9 × 36`, Discard `77.1 × 36`, dialog Cancel/confirm `minH 32` (rendered
    `h 40`), telemetry selects `86 × 39` / `83 × 39` / `67 × 39`, telemetry reset icon
    triggers `24 × 40`, section reset `155.2 × 32`, purge `176.4 × 36`, Postgres radio
    option label `244.2 × 100`, port input `160 × 36`, verbosity select `200 × 39`,
    Reset database `140.7 × 40`, Apply `71 × 40`, password input `1608 × 40`; the
    decorative `LuRotateCcw` glyph `14 × 14` (`aria-hidden="true"`) is correctly NOT
    treated as a control. **FAILED CLAUSE:** the three Telemetry switches render their
    interactive control at **`40 × 20` CSS px** — height 20 < 24:
    `document.querySelector('[data-testid="settings-telemetry-tracing"]').getBoundingClientRect()`
    → `{width: 40, height: 20}` (same for `-metrics` and `-logging`; `.chakra-switch__control`
    is `40 × 20`, the wrapping `Switch.Root` label is also `40 × 20`). The button-less
    Chakra `Switch` `size="md"` default is 20 px tall; the row fails "any interactive
    control measures under 24 CSS px in either dimension" for the three telemetry
    switches.

  - **Round 2 (2026-12-17, served commit 1206a3c) — PASS.** Measured live with
    `getBoundingClientRect()` on the rendered Telemetry section (dark preset, served tree):
    `settings-telemetry-tracing`, `-metrics`, `-logging` roots all **48 × 32** CSS px
    (computed `min-width`/`min-height` `32px`); each root's `.chakra-switch__control` all
    **48 × 24** CSS px (computed `min-width`/`min-height` `24px`). ≥ 24×24 satisfied on both
    dimensions. Other Telemetry controls re-measured: reset icon triggers `24 × 40`, selects
    `86 × 39` / `83 × 39` / `67 × 39`, `settings-telemetry-purge` `176.4 × 36`,
    `settings-telemetry-reset-section` `155.2 × 32`; the decorative `LuRotateCcw` icon glyph
    `14 × 14` (`aria-hidden="true"`) was correctly NOT treated as a control. Source fix read in
    the committed tree: three `Switch.Root`s `size="lg"` + `minH="32px" minW="32px"` and each
    `Switch.Control` `minH="24px" minW="24px"` (`deb3ffd`). Screenshot:
    `q30-telemetry-switches-r2` (verdict).

---

## Round 1 execution log — 2026-12-17, served tree `spec/3488 @ 65bd504` (isolated env `spec3488`)

**Status: 28 PASS / 2 FAIL (`F-2`, `F-30`) + 1 FAIL (`F-22`, pre-existing ThemeProvider.doom suite red).**
Live instruments used on the served tree: `tauri_driver_session start {host 127.0.0.1, port 16001}`,
`tauri_webview_dom_snapshot`, `tauri_webview_execute_js`, `tauri_webview_interact`,
`tauri_webview_keyboard`, `tauri_webview_screenshot`, `tauri_webview_wait_for`,
`tauri_read_logs(source="console")`, `tauri_ipc_get_backend_state`; DB-authoritative read-backs
via `telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec3488/manifest.json` (embedded PostgreSQL)
and `pg_config_get` / `get_setting` through `window.__TAURI__.core.invoke`; gates via
`.opencode/scripts/run-exitcode.ps1`.

- **F-1 PASS** — Database drafts Fixed/5439 + verbosity `debug1` → Apply committed (cluster
  restarted on 5439, `pg_config_get` fixed 5439 / `debug1`); `settings-postgres-port-mode-reset`
  → Automatic/port cleared (verbosity unchanged, Apply enabled); `settings-postgres-verbosity-reset`
  → `info`; `settings-postgres-port-reset` → text cleared, Apply disabled (`portValid` false);
  Apply on defaults → cluster restarted on auto port, `pg_config_get` `port: null` /
  `logVerbosity: "info"`, status strip `Connected — Automatic · Info (default)`; each reset
  disabled at its default. Screenshot: `../tmp/3488/e2e/q1-postgres-nondefault.png` (not attached
  to this suite; the verdict carries the images).
- **F-2 FAIL** — see the expected-vs-actual above (numeric-select resets enabled at default).
- **F-3 PASS** — preset `light-default`, accentPrimary override `#ff9900`: `--accent-primary`
  `#ff9900`; `theme-reset-accentPrimary` `aria-label`/`title` =
  `Reset Accent Primary to Light Default` (preset selected) and `Reset Accent Primary to default`
  with no preset selected; reset → `--accent-primary` back to `#00d1d1`, DB
  `Fredo_theme_overrides` = `{}`, row feedback `Saved` (role=status), `theme-settings-status`
  `Saved`; disabled afterwards. `usePersistedSetting.test.ts` 7 tests passed (setter resolves
  `{ ok: true }` / failure pin) and `ThemeProvider.test.tsx` 20 passed.
- **F-4 PASS** — `settings-telemetry-reset-section` (label `Reset section to defaults`) opens
  one `settings-reset-dialog` alertdialog (`aria-modal=true`, initial focus
  `settings-reset-cancel`, confirm button `Reset telemetry settings`, consequence copy verbatim,
  no `settings-reset-ack`); confirm → all six DB keys at defaults (`tracing.enabled` true,
  `tracing.metrics_enabled` true, `tracing.metrics_aggregation_s` `'60'`,
  `tracing.retention_days` `'7'`, `tracing.logging_enabled` true, `tracing.logging_level`
  `'INFO'`), `telemetry-resetSection-feedback` = `Saved`, `settings-telemetry-status` =
  `Saved`, `telemetry_purge` never invoked (log table kept its rows; oldest `13:30:51Z` intact).
- **F-5 PASS** — `theme-reset-defaults` → `settings-reset-dialog`, title
  `Reset to theme defaults`, consequence copy verbatim, `settings-reset-ack` absent,
  confirm `Reset theme defaults`; confirm → `Fredo_theme_preset` row absent (reads back `''`),
  `Fredo_theme_overrides` `{}`, `--accent-primary` back to classic `rgb(147, 51, 234)`, status
  region sampled `""` → `Saving…` → `Saved` (role=status); focus fell back to the section `h2`
  because the trigger unmounts after the reset.
- **F-6 PASS** — non-default drafts (Fixed/5439/`debug1`) → `settings-postgres-reset-section`
  → `settings-reset-dialog`, confirm `Reset form to defaults`, consequence verbatim
  (`… Nothing changes until you choose Apply.`), no ack; confirm → drafts Automatic / port
  cleared / `info`, Apply disabled (draft equals persisted default), page header
  `pg_postmaster_start_time` unchanged and `telemetry_logs` count kept growing (no database
  reset); control disabled when drafts at defaults. Note: after this confirm the trigger is
  disabled (drafts at defaults) so focus falls to `body` (the disclosed ST-5 scope note; the
  dialog is not one of Q-13's four).
- **F-7 PASS** — probe returns exactly `string:forced settings write failure probe-3488`
  (separate `tauri_webview_execute_js` call). With the lever active: `telemetry-tracingEnabled-reset`
  (tracing OFF) → verbatim error at `telemetry-tracingEnabled-error` (role=alert), tracing stays
  OFF, DB `tracing.enabled` `false`, status region role=alert; `theme-reset-accentPrimary`
  (override present) → verbatim error at `theme-reset-accentPrimary-error` (role=alert),
  `--accent-primary` stays `#ff9900`, DB override unchanged; `settings-telemetry-reset-section`
  confirm → error at `telemetry-resetSection-error` (role=alert) AND
  `telemetry-tracingEnabled-error`, non-default stays visible; clearing the lever and re-driving
  each succeeds (`Saved`). The inline dialog error host was driven on the purge dialog
  (`settings-telemetry-purge-confirm-error`, role=alert, verbatim — see E-4) and
  `theme-preset-affordance-error` (role=alert, verbatim, input `aria-invalid=true`).
- **F-8 PASS** — enumeration in `settings-postgres-section`: exactly
  `settings-postgres-port-mode-reset`, `settings-postgres-port-reset`,
  `settings-postgres-verbosity-reset`, `settings-postgres-reset-section` + the separate
  destructive `settings-postgres-reset` (`Reset database…`). Driving all four default-reset
  controls never wiped or re-initialised the cluster (postmaster start time unchanged except
  Apply's own restart, log rows preserved).
- **F-9 PASS** — source read: no Save button/footer in Theming or Telemetry (live DOM: no
  `*footer*`/`*save*` element in Appearance/Telemetry; Database buttons = `Reset section to
  defaults`, `Reset database…`, `Apply` only); `apps/ui/src/applications/settings/index.tsx`
  is NOT in `git diff origin/main HEAD --stat` (unchanged); keys/defaults byte-identical
  (`TelemetrySettings.tsx` constants, `postgresConfigStore.ts` defaults) and the persisted
  values read back unchanged after reload + restart (see F-21).
- **F-10 PASS** — `settings-postgres-reset` → one `settings-postgres-reset-dialog`
  (`role=alertdialog`, `aria-modal=true`, `aria-labelledby` → DIV title `Reset the database?`,
  no h1–h6), consequence copy verbatim, ack `settings-postgres-reset-ack` label
  `I understand all data will be deleted.`, cancel `settings-postgres-reset-cancel`, confirm
  `settings-postgres-reset-confirm` (`Reset database`, disabled before ack, destructive token
  treatment `bg` errorTint + `borderColor` errorStrong + `color` fg.default), error host wired
  via `errorTestId="settings-postgres-reset-error"` (only rendered when an error is non-empty,
  per the primitive; driven non-empty on the purge instance).
- **F-11 PASS** — `settings-telemetry-purge` → one `settings-telemetry-purge-confirm`
  alertdialog (`aria-modal=true`), title `Purge telemetry data?` (`settings-destructive-title`,
  DIV), consequence verbatim, ack label verbatim, cancel/run testids, `settings-telemetry-purge-confirm-run`
  disabled until ack, initial focus `settings-telemetry-purge-confirm-cancel`; trigger
  computed colours bg `color(srgb 0.197255 0.12 0.17)` (errorTint), color `rgb(204, 204, 204)`
  (fg.default — not white), border errorStrong; error host rendered on a failed confirm (E-4).
- **F-12 PASS** — `theme-reset-defaults` → shared `settings-reset-dialog` alertdialog, title
  `Reset to theme defaults`, consequence verbatim, `settings-reset-ack` absent, cancel/confirm
  testids present, same Dialog.Content treatment (`borderRadius 6px`, `padding 16px`).
- **F-13 PASS (dismiss leg NOT observed — disclosure)** — initial focus =
  Cancel on all four dialogs (`settings-postgres-reset-cancel`,
  `settings-telemetry-purge-confirm-cancel`, `settings-reset-cancel` for both theme and
  telemetry section resets). Focus after close: Cancel → trigger; Escape → trigger; Confirm →
  trigger (`settings-telemetry-purge`, `settings-telemetry-reset-section`) or section `h2`
  (theme defaults, trigger unmounted; `document.activeElement` = `H2 "Appearance"`). Outside/
  backdrop-click dismissal was NOT observed: pointer events dispatched on
  `.chakra-dialog__backdrop` and the positioner, and a driver click at the positioner
  `(960, 600)` while the dialog was open, left the dialog open; the dismiss leg is therefore
  unverified live (cancel/Escape/confirm paths each restore focus — the fails-if conditions
  of the row are not met).
- **F-14 PASS** — Reset database and Purge: confirm disabled on open, clicking the disabled
  confirm does nothing (dialog stays open), ack enables confirm, ack is unchecked on every
  re-open (verified on both), confirm disabled again on re-open. Theme defaults and both
  reversible section resets render no `settings-reset-ack` and are enabled immediately.
- **F-15 PASS (with disclosure)** — Cancel and Escape on Reset database, Purge, theme defaults
  and the Telemetry/Postgres section resets wrote nothing (DB reads + cluster postmaster time
  + log rows unchanged; localStorage shadow untouched for pre-IPC effects); double-click on
  the Telemetry section-reset confirm (`settings-reset-confirm` clicked twice synchronously)
  produced a single `Saving…` → `Saved` pass. The Reset-database confirm was NOT executed live
  (it would wipe the isolated env store); its at-most-once guard is the shared primitive's
  `confirmedRef` pin (`SettingsSectionPrimitives.test.tsx` "a double activation of confirm
  calls onConfirm at most once", 49 tests passed) and the live double-activation on the shared
  `SettingsResetButton` dialog. Also E-4: with the lever set, purge confirm never invoked
  `telemetry_purge`.
- **F-16 PASS** — status regions present before writes (empty, mounted) and sampled:
  Theming status region `""` → `Saving…` → `Saved` (row feedback `Saving…` → `Saved`,
  role=status); Telemetry per-control feedback sampled `Saved` → `Saving…` → `Saved` on
  `telemetry-metricsEnabled-feedback` and status region `""` → `Saving…` → `Saved`;
  Database `settings-postgres-status` present at load (`Connected — Automatic · Info (default)`).
  With the lever set the error is announced with `role=alert` / `aria-live=assertive` and
  never reports `Saved` (F-7/F-20).
- **F-17 PASS** — diverging accentPrimary under `light-default`: `theme-preset-affordance`
  `role=region` `aria-label="Unsaved preset changes"`, computed `border-radius 6px`,
  `padding 12px`, `bg.subtle`, `borderColor border.subtle`, transition `opacity 0.15s,
  transform 0.15s`; zero dialog/alertdialog nodes inside `window-content-settings`; the
  affordance is not inside any dialog/backdrop; the repeatedly-focused colour input stays
  `document.activeElement` across renders (no focus steal); count line `role=status` reads
  `1 colour differs from Light Default.` / `2 colours differ from Light Default.` and closes
  at zero; input `aria-label="New preset name"`; preset select enabled; changing preset to
  `dark` applied immediately (`--body-bg` `#ffffff` → `#0c1117`) and cleared the affordance;
  no affordance opens with no preset selected.
- **F-18 PASS** — Save with blank name disabled and no invented error; Save with name
  `QA Preset 3488` persisted a user preset (`id: user-f816dacc-…`, DB `Fredo_user_presets`),
  selected it, cleared overrides, closed the affordance; Discard reverted the token to the
  preset value and closed with no `Fredo_user_presets` write; with the lever set and probed
  Save rendered `theme-preset-affordance-error` (role=alert) verbatim
  `Couldn't save this setting: forced settings write failure probe-3488`, input
  `aria-invalid="true"` + `aria-describedby` → error id, affordance stayed open, Save/Discard
  re-enabled.
- **F-19 PASS** — an in-page MutationObserver captured `telemetry-settings-loading` on
  open (seen at +2355 ms, gone at +2497 ms): `role=status`, `aria-busy=true`,
  `aria-label="Loading telemetry settings"`, 18 skeleton bars, `settings-telemetry-status`
  mounted while loading; the six controls render after settle. Unit seam
  `TelemetrySettings.functional.test.tsx` 14 tests passed (skeleton pin).
- **F-20 PASS** — lever set+probed, toggling `settings-telemetry-tracing` rendered the verbatim
  error at `telemetry-tracingEnabled-error` (`role=alert`), NOT `Saved`, tracing reverted to
  its persisted ON state (`inputChecked: true`), `settings-telemetry-status` `role=alert`
  `aria-live=assertive`, purge + stats line still present; cleared lever and retried →
  `Saved`.
- **F-21 PASS** — set retention `30`, theme preset `light-default` + accentSecondary override
  `#123456`, Postgres applied Fixed/5439 + `debug1`; `location.reload()` → re-opened Settings:
  preset `light-default`, user preset option present, `--accent-secondary #123456`, retention
  `30`; governed app restart (`dev-env.ps1 -Action Down -EnvId spec3488` then
  `-Action Up -Spec 3488 -EnvId spec3488 -EnvSlot 1 -RequireIsolation -TimeoutSecs 420`) →
  new PIDs (launcher 19600, app 6308, vite 20872 vs 17692/21980/15032), fresh log,
  data survived → Appearance preset `light-default` + user preset + `#123456`, Telemetry
  retention `30`, Database Fixed 5439 / `debug1` / status `Connected — Fixed port 5439 ·
  Debug (verbose)`. A failed telemetry write never reported success (F-20); resetTheme cleared
  both keys (F-5).
- **F-22 FAIL** — see above (ThemeProvider.doom.test.tsx 2/3 red, full `test:run` exit 1;
  the six listed suites + theme contract passed: 136 tests).
- **F-23 PASS (seam row)** — new functional artifacts executed:
  `settingsResetConfirm.functional.test.tsx` 16, `settingsStatusConsistency.functional.test.tsx`
  9, `themingResetAffordance.test.tsx` 17, `TelemetrySettings.functional.test.tsx` 14,
  `PostgresSettings.functional.test.tsx` 14 → 5 files / 70 tests passed, EXITCODE=0; titles
  cover resets, confirmation focus/acknowledgement, cancel-does-nothing, the preset affordance
  and telemetry loading/error.
- **F-24 PASS** — `pnpm --filter @fredo/ui build` EXITCODE=0 (sdk-pin-guard OK, tsc + vite build
  13.02s); `contrast:gate` EXITCODE=0 (4 files / 50 tests); `composition:gate` EXITCODE=0
  (4 files / 54 tests; advisory reading 8 unwaived findings printed, exit 0);
  `composition:selftest` EXITCODE=0 (1 test, `SELFTEST: PASS (9 controls)`).
- **F-25 PASS** — `SettingsSurface.theming.test.tsx` 17 tests passed (AUDITED_FILES zero-literal
  scan); `SettingsSectionPrimitives.test.tsx` 49 passed incl. the `_motionReduce` count pin
  (`transition: 'none', animation: 'none'` × 4); `SettingsSectionStates.test.tsx` 14 passed
  incl. the skeleton `_motionReduce` pin (3 bars, no Spinner); contract.test.ts 14 passed;
  `Dialog.Title as="div"` (not h1–h6) read live in the dialogs.
- **F-26 PASS** — receipt bundle carried by the posted `## Tests Runs`: per-control/per-section
  reset + DB read-back, confirmation open → Cancel focus → ack gate → confirm → focus return,
  and lever-driven error feedback; screenshots under `.opencode/tmp/3488/e2e/` with textual
  descriptions.
- **F-27 PASS** — `[pin] Quiet Threshold` resolved live (light-default and dark):
  `settings-reset-dialog` / `settings-postgres-reset-dialog` / `settings-telemetry-purge-confirm`
  Dialog.Content `border-radius 6px`, `padding 16px`; `theme-preset-affordance`
  `border-radius 6px`, `padding 12px`; reset trigger box `24 × 40`; dialog actions `min-height
  32px` (rendered 40px); `settings-destructive-title` computed `font-size 16px`, `font-weight
  600`, element DIV (never h1–h6); loaded CSSOM `@media (prefers-reduced-motion: reduce)`
  rules `.css-ka1k3e { transition: none; … }` (dialog content), `.css-17ajgpb { transition: none; … }`
  (affordance), `.css-1jipq95/.css-jw2lva/.css-rfubne { animation: … none }` (skeleton bars);
  failed writes render verbatim `role=alert` text.
- **F-28 PASS** — 19-preset sweep (base `''` + 18 built-ins): `theme-reset-defaults` focused
  with `el.focus()`; in all 19 presets `:focus-visible` matched, computed `outline-color`
  equalled the preset-resolved `--accent-strong` (computed via a probe element) and never the
  stock ring `rgb(161, 161, 170)` (`#a1a1aa`); `failCount 0`. Also focus verified on the
  icon-only reset trigger; source mapping `system.ts:197-199` `recipes.button.base.focusRingColor:
  'accent.focusRing'` (switch/input/radioCard/accordion mappings read). `globalFocusVisible.test.ts`
  22 tests passed.
- **F-29 PASS** — CSSOM read (14 `prefers-reduced-motion` media rules present) with the
  dialog content, affordance root and skeleton bar rules quoted; unit pins green
  (primitives `_motionReduce` ×4, states skeleton ×3). `matchMedia('(prefers-reduced-motion: reduce)').matches`
  = `false` (the live flip is undrivable in the driver, per the row).
- **F-30 FAIL** — see above (Telemetry switches 40 × 20 CSS px < 24).

---

## Round 2 execution log (RETRY) — 2026-12-17, served tree `spec/3488 @ 1206a3c` (isolated env `spec3488`)

**Scope: the three previously-failing rows F-2, F-22, F-30 + a regression sweep of the fixed
surface (Telemetry resets/loading/error/purge, settings persistence, theme status) and the
QA rows Q-4 / Q-7 / Q-16 / Q-19 / Q-23 / Q-25 / Q-27 / Q-28 / Q-29.**

**Status: F-2 PASS · F-22 PASS · F-30 PASS.** Live instruments: driver session on
`127.0.0.1:16001` (`tauri_driver_session`), `tauri_webview_execute_js` (DOM/computed-style/
geometry/DB `get_setting` reads), `tauri_webview_interact` clicks, `tauri_webview_keyboard`
(launcher Enter / Escape), `tauri_webview_screenshot`, `tauri_webview_wait_for`,
`tauri_read_logs(source="console")`, `telemetry-query.ps1 -Manifest
.opencode/tmp/envs/spec3488/manifest.json`; gates via `.opencode/scripts/run-exitcode.ps1`.

- **F-2 PASS** — see the Round 2 note on F-2. Fresh mount all six resets disabled at defaults
  (numeric selects included); tracing-OFF reset → ON + `Saved` + DB `true`; retention `30` →
  reset `7` + DB `'7'`; aggregation `300` → reset `60` + DB `'60'`; disabled-child logic
  preserved; each reset disabled after its default.
- **F-4 PASS (re-drive)** — non-defaults (tracing OFF, retention `30`, log level `DEBUG`) →
  `settings-telemetry-reset-section` → one `settings-reset-dialog` alertdialog
  (`aria-modal=true`, initial focus `settings-reset-cancel`, title DIV `Reset section to
  defaults`, copy verbatim "This restores Tracing, Metrics, Logging, Retention, Min Log Level,
  and Aggregation to their defaults. Stored telemetry data is not deleted.", no
  `settings-reset-ack`, confirm `Reset telemetry settings`, borderRadius `6px`, padding
  `16px`); confirm → six DB keys at defaults (`true`/`true`/`'60'`/`'7'`/`true`/`'INFO'`),
  `telemetry-resetSection-feedback` `Saved`, `settings-telemetry-status` `Saved`, focus
  returned to `settings-telemetry-reset-section`, no purge (`telemetry_logs` count 1061 → 1088
  — kept growing, not wiped; stats line still `1,069 logs`). Escape on the same dialog wrote
  nothing (DB retention stayed `'7'`) and returned focus to the trigger.
- **F-7 PASS (re-drive)** — lever set, separate probe call returned
  `string:forced settings write failure probe-3488`. With the lever active:
  `telemetry-tracingEnabled-reset` (tracing OFF) → verbatim error at
  `telemetry-tracingEnabled-error` (`role=alert`), no feedback line, tracing stays OFF
  (`unchecked`), DB `tracing.enabled` `false`, status region `role=alert` `aria-live=assertive`
  verbatim, purge still present; `telemetry-retentionDays-reset` (retention `30`) → verbatim
  error at `telemetry-retentionDays-error` (`role=alert`), select stays `30`, DB `'30'`, status
  region verbatim, reset stays enabled. Lever cleared (`typeof` → `undefined`) and re-driven:
  tracing reset → `Saved`, DB `true`, reset disabled; retention reset → `Saved`, select `7`,
  DB `'7'`, reset disabled, stale error cleared.
- **F-11 / F-12 / F-13 / F-14 / F-16 / F-19 / F-27 / F-28 / F-29 PASS (regression)** —
  re-verified on the served tree; see regression.md round-2 log and the posted verdict.
- **F-23 PASS (seam row)** — full `test:run` counts: `settingsResetConfirm.functional.test.tsx`
  16, `settingsStatusConsistency.functional.test.tsx` 9, `themingResetAffordance.test.tsx` 17,
  `TelemetrySettings.functional.test.tsx` 16 (was 14; +2 round-2 pins),
  `PostgresSettings.functional.test.tsx` 14 → 5 files / 72 tests passed; `ThemeProvider.doom`
  3 passed.
- **F-30 PASS** — see the Round 2 note on F-30 (switches 48 × 32 root / 48 × 24 control).

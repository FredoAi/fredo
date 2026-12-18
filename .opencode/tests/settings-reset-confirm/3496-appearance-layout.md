# settings-reset-confirm — #3496 Appearance + Layout extension

> Extension of the **settings-reset-confirm** feature domain for pipeline feature **#3496**. These
> rows extend `functional.md` — the per-token / per-section reset, the ONE destructive
> confirmation and the two NEW per-setting Layout resets after the redesign. Row ids `RC3496-n`
> are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-tasks: ST2
> (Appearance resets) and ST3 (Layout resets + destructive confirm).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the
> `Tested commit:`. No `telemetry_spans` leg (G-256).
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite`
> (`useSettingsWrite.ts:47`) — a non-empty string forces a failed write.

## Appearance resets (ST2)

- [ ] **RC3496-1 (A1.4 / ST2) — per-row reset datum binding.** In Appearance › Advanced, read each
      `theme-reset-<key>`.
      **Expected:** accessible name = `Reset <label> to <preset name or default>`; enabled iff the
      token differs from its resolved default, disabled at default.
      **fails if:** the reset is unconditionally enabled/disabled or its name is a bare `Reset`.
- [ ] **RC3496-2 (A1.6 / ST2) — section reset confirms first, restores on failure.** Activate
      `theme-reset-defaults` with the forced-failure lever set.
      **Expected:** the confirm opens first; the failed write RESTORES the previous preset and
      every previous override and surfaces the verbatim error at `theme-reset-defaults-error`.
      **fails if:** a failed reset silently discards the user's override/preset.

## Layout resets + destructive confirm (ST3)

- [ ] **RC3496-3 (L1.8 / ST3) — gap / chord reset writes the shipped defaults, only those.**
      Activate `layout-gap-reset` / `layout-chord-reset`.
      **Expected:** `DEFAULT_ZONE_GAP` (=8) / `DEFAULT_ZONE_CHORD` (='alt') are written through
      `setZoneGap` / `setZoneChord` and announced; each reset is disabled at default; NO layout or
      assignment changes (read back `get_setting('Fredo_layout_zones')`).
      **fails if:** a reset deletes/modifies a layout or assignment, or is enabled at default.
- [ ] **RC3496-4 (L1.4 / ST3) — delete uses the ONE shared destructive confirm.** Activate
      `layout-delete-<id>`.
      **Expected:** `SettingsDestructiveConfirm` opens (`layout-delete-dialog` / `-confirm` /
      `-cancel`) with INITIAL FOCUS on Cancel, deletes at most once, returns focus to the delete
      trigger.
      **fails if:** the bespoke inline alertdialog remains, initial focus is on Delete, or a second
      activation deletes twice.

## Regression

- [ ] **RC3496-R1 (AC5) — retained contract.** The `ThemePresetAffordance` + `SettingsDestructiveConfirm`
      rows in `.opencode/tests/settings-reset-confirm/functional.md` (F-1..F-30) stay green; the
      10kms/`NewPresetPrompt` deletion records remain truthful.
      **fails if:** a retained assertion is weakened/deleted.

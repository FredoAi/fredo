# settings-save — #3496 Appearance + Layout extension

> Extension of the **settings-save** feature domain for pipeline feature **#3496**. These rows
> extend `functional.md` — the immediate-apply contract for the Appearance per-token rows and the
> Layout controls after the redesign. Row ids `SV3496-n` are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-task: ST2
> (Appearance per-token rows). Sub-task rows ST3 (Layout announcements) are hosted in
> `.opencode/tests/workspace-layout/`.
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the
> `Tested commit:`. No `telemetry_spans` leg (G-256).
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL`, `useSettingsWrite.ts:47`): a non-empty string short-circuits the
> writer and settles `{ ok: false, error: <verbatim> }`. Assert the lever landed BEFORE driving.

## Immediate apply + row-scoped feedback (ST2)

- [ ] **SV3496-1 (A1.5 / ST2) — a token change applies immediately with row-scoped feedback.**
      In Appearance › Advanced, change a colour token.
      **Expected:** the change applies with no Save action, and `Saving…` / `Saved` appears at THAT
      row's `theme-reset-<key>-feedback` slot (never a section-level status).
      **fails if:** a shared/section status is used instead of the row slot.
- [ ] **SV3496-2 (A3.1 / ST2) — a forced write failure renders at the control's OWN slot.** Set
      `window.__fredoForceFailSettingWrite` to a non-empty string; drive a token write, a per-row
      reset and the section reset.
      **Expected:** each renders the verbatim `settingsWriteErrorText` at `theme-reset-<key>-error`
      / `theme-reset-defaults-error`; no blank pane, no unhandled rejection.
      **fails if:** a failure produces a blank pane or a console-only error. Read-back through
      `settingsService.get` / the `get_setting` invoke — never the `localStorage` shadow alone.
- [ ] **SV3496-3 (A1.5 / ST2) — feedback colour is token-derived.** Read the computed colour of the
      `-feedback` and `-error` text under dark, light and a custom accent.
      **Expected:** each resolves from a theme token (`--status-error` for the error), never a
      hex/rgba literal.
      **fails if:** the colour is a literal.

## Regression

- [ ] **SV3496-R1 (AC5) — existing rows stay green.** `.opencode/tests/settings-save/functional.md`
      F-1..F-28 remain green; the Appearance rows are re-cut to the new row anatomy without
      weakening the save-contract assertions.
      **fails if:** an existing assertion is weakened/deleted.

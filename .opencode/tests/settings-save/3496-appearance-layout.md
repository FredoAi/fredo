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
      **Drive (unarmed control FIRST, then the immediacy control):** (1) with NO lever set, change
      the `theme-color-<key>` control → the hex / swatch updates immediately and
      `theme-reset-<key>-feedback` settles `Saving…` → `Saved`; repeat on a `theme-font-<key>`
      font token. (2) **Immediacy control, save GATED:** gate the save by replacing
      `window.__TAURI_INTERNALS__.invoke` (the route `adapterBridge.invoke` →
      `@tauri-apps/api/core` uses — `adapterBridge.ts:169-183`) with a wrapper that HOLDS
      `save_setting` (returns a pending promise) and releases it on signal; then drive the token
      change and assert the hex / swatch shows the NEW value WHILE `theme-reset-<key>-feedback`
      reads `Saving…`, and release the gate → the slot reads `Saved`. Restore the original
      `invoke` on completion (isolation, G-532). The same control exists as the committed unit
      pin's test-local `saveGate` (`themingResetAffordance.test.tsx:40,209-221`, ST2) — the live
      gate above is its served-tree analogue, not a second mechanism.
      **fails if:** a shared/section status is used instead of the row slot, or the new value
      appears only AFTER the write settles (the immediacy half lost).
- [ ] **SV3496-2 (A3.1 / ST2) — a forced write failure renders at the control's OWN slot.** Set
      `window.__fredoForceFailSettingWrite` to a non-empty string (assert the lever landed BEFORE
      driving, per this file's header); drive a token write, a per-row reset and the section reset.
      **Expected:** each renders the verbatim `settingsWriteErrorText` at `theme-reset-<key>-error`
      / `theme-reset-defaults-error`; no blank pane, no unhandled rejection.
      **All three arms are LIVE this round — no arm is unreachable** (this retires the round-1
      "token-write arm unreachable" disclosure, which this round's re-drive supersedes): a token
      change now routes through the shipped `useSettingsWrite` controller
      (`ThemingSettings.tsx:420`), so the lever reaches the token-write arm exactly as it reaches
      the per-row reset and the section reset. Drive all three with the lever set — a
      `theme-color-<key>` token change, a `theme-reset-<key>` activation and a
      `theme-reset-defaults` activation (confirm first) — each rendering the verbatim error at its
      own slot.
      **fails if:** a failure produces a blank pane or a console-only error, or any of the three
      arms is recorded as unreachable. Read-back through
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

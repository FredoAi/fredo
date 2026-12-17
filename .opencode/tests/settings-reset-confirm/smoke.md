# settings-reset-confirm — Smoke

> Durable smoke suite for the **Settings reset / destructive-confirmation / section-status**
> retained slice (Spec #3488). Short app-boots + core-path sanity checks; the detailed cases
> live in `functional.md`.
>
> **Row ids S-1 .. S-8 are PROVISIONAL (G-549):** new feature domain (folder absent at the
> spec tip `e550e373`, 2026-12-17 — directory read). Re-read the folder tail before promoting.

- [x] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a
  non-empty `<body>` with the Settings window reachable.

- [x] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no
  `Error:` / `Uncaught` / `Maximum update depth exceeded`.

- [x] **S-3: Settings surface reachable** — open Settings; the five task groups and nine
  static sections render; `settings-nav-telemetry`, `settings-nav-postgres` / Database and
  Appearance are reachable.

- [x] **S-4: Reset quick path** — Settings → Agent & data → Telemetry: set `retention` to
  `30`, activate `telemetry-retentionDays-reset`; the field reads `7` and the control
  feedback shows `Saved`; `settings-telemetry-status` announces the saved outcome.

- [x] **S-5: Confirmation quick path** — Settings → Database: activate
  `settings-postgres-reset`; the alertdialog opens with focus on
  `settings-postgres-reset-cancel`; Escape closes it and focus returns to
  `settings-postgres-reset`; no data changed.

- [x] **S-6: Theming affordance quick path** — Settings → Appearance → Theming: select a
  preset, change one token; `theme-preset-affordance` renders inline (no modal/dialog); change
  the preset; the affordance clears and the CSS vars update.

- [x] **S-7: Telemetry loading quick path** — activate `settings-nav-telemetry` and capture
  immediately: `telemetry-settings-loading` (role=status, aria-busy=true) renders rather than
  a blank section; the six controls appear once the read settles.

- [x] **S-8: Gates quick path** — `pnpm --filter @fredo/ui build` and
  `pnpm --filter @fredo/ui composition:gate` / `contrast:gate` exit 0; a screenshot captured
  with `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3488/e2e/smoke.jpeg")` succeeds.

---

## Round 1 execution log — 2026-12-17, served tree `spec/3488 @ 65bd504` (isolated env `spec3488`)

- **S-1 PASS** — `tauri_webview_dom_snapshot(type="structure", selector="body")` returned the
  non-empty app tree (`window-manager`, launcher command bar, status led); Settings opened via
  the launcher (`settings` → Enter → `window-frame-settings`).
- **S-2 PASS** — `tauri_read_logs(source="console", level="error")` → no error entries;
  filter `Error|Uncaught|Maximum update` → no output; recent console tail shows only the
  bridge + Vite connect + React DevTools info lines (read after the app restart; the
  pre-restart console buffer is not retained across the restart).
- **S-3 PASS** — `settings-sidebar` renders the five groups (`settings-group-*`) and nine
  static sections; `settings-nav-telemetry`, `settings-nav-postgres`, `settings-nav-appearance`
  reachable and each section heading rendered (`Telemetry`, `Database`, `Appearance`).
- **S-4 PASS** — Telemetry retention `30` → `telemetry-retentionDays-reset` → select `7`,
  `telemetry-retentionDays-feedback` = `Saved`, `settings-telemetry-status` = `Saved`, DB
  `tracing.retention_days` = `7`.
- **S-5 PASS** — `settings-postgres-reset` → `settings-postgres-reset-dialog` alertdialog opens
  with `document.activeElement` = `settings-postgres-reset-cancel`; Escape closes it and
  `document.activeElement` = `settings-postgres-reset`; postmaster start time and log rows
  unchanged.
- **S-6 PASS** — preset `light-default` + accentPrimary change → `theme-preset-affordance`
  inline (role=region; no dialog); preset switched to `dark` → affordance cleared and
  `--body-bg` changed `#ffffff` → `#0c1117`.
- **S-7 PASS** — MutationObserver on `settings-nav-telemetry`: `telemetry-settings-loading`
  seen (role=status, aria-busy=true, aria-label `Loading telemetry settings`, 18 bars) then
  gone as the six controls rendered.
- **S-8 PASS** — build EXITCODE=0; `composition:gate` EXITCODE=0 (54 tests);
  `contrast:gate` EXITCODE=0 (50 tests); screenshots captured to `.opencode/tmp/3488/e2e/`
  (PNG). (Note: the full `test:run` is red on the pre-existing ThemeProvider.doom suite —
  see regression R-10 / functional F-22.)

---

## Round 2 execution log (RETRY) — 2026-12-17, served tree `spec/3488 @ 1206a3c` (isolated env `spec3488`)

- **S-1 PASS** — app booted in the isolated env (window `main`, title `Fredo [spec3488]`),
  `tauri_webview_execute_js` DOM read non-empty; Settings opened via the launcher
  (`settings` → Enter → `window-frame-settings`).
- **S-2 PASS** — `tauri_read_logs(source="console")` after the drives and after the webview
  reload: MCP-bridge/Vite/DevTools info lines only;
  `tauri_read_logs(source="console", level="error")` returned nothing.
- **S-3 PASS** — sidebar renders the five groups / nine sections; `settings-nav-telemetry`
  opened and the `Telemetry` heading rendered.
- **S-4 PASS** — retention `30` → `telemetry-retentionDays-reset` → select `7`,
  `telemetry-retentionDays-feedback` = `Saved`, `settings-telemetry-status` = `Saved`,
  DB `tracing.retention_days` = `7`.
- **S-5 PASS** — regressed on Telemetry purge: `settings-telemetry-purge` opens
  `settings-telemetry-purge-confirm` alertdialog with focus on `-cancel`; Escape closed it,
  focus returned to `settings-telemetry-purge`, DB unchanged. (Reset-database quick path
  unchanged since round 1; Postgres files untouched.)
- **S-6 PASS (unchanged)** — no Theming file changed (`git diff --name-only 65bd504 1206a3c`);
  `theme-settings-status` mounted on the Appearance pane (role=status, aria-live=polite,
  empty before writes); round-1 affordance receipt stands.
- **S-7 PASS** — MutationObserver on the second open of Telemetry: `telemetry-settings-loading`
  seen at +1073 ms and gone at +1214 ms (`role=status`, `aria-busy=true`, `aria-label="Loading
  telemetry settings"`, 18 skeleton bars, controls absent), `settings-telemetry-status` mounted
  while loading; six controls rendered after settle.
- **S-8 PASS** — build EXITCODE=0 (9.93s, sdk-pin-guard OK); `composition:gate` EXITCODE=0
  (54 tests); `composition:selftest` EXITCODE=0 (1 test); `contrast:gate` EXITCODE=0 (50 tests);
  fresh screenshots captured under `.opencode/tmp/3488/e2e/` (`q2-telemetry-defaults-r2`,
  `q4-telemetry-section-reset-dialog-r2`, `q7-telemetry-tracing-error-r2`,
  `q30-telemetry-switches-r2`). Full `test:run` now green (359 files / 5378 tests).

# settings-reset-confirm — Smoke

> Durable smoke suite for the **Settings reset / destructive-confirmation / section-status**
> retained slice (Spec #3488). Short app-boots + core-path sanity checks; the detailed cases
> live in `functional.md`.
>
> **Row ids S-1 .. S-8 are PROVISIONAL (G-549):** new feature domain (folder absent at the
> spec tip `e550e373`, 2026-12-17 — directory read). Re-read the folder tail before promoting.

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a
  non-empty `<body>` with the Settings window reachable.

- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no
  `Error:` / `Uncaught` / `Maximum update depth exceeded`.

- [ ] **S-3: Settings surface reachable** — open Settings; the five task groups and nine
  static sections render; `settings-nav-telemetry`, `settings-nav-postgres` / Database and
  Appearance are reachable.

- [ ] **S-4: Reset quick path** — Settings → Agent & data → Telemetry: set `retention` to
  `30`, activate `telemetry-retentionDays-reset`; the field reads `7` and the control
  feedback shows `Saved`; `settings-telemetry-status` announces the saved outcome.

- [ ] **S-5: Confirmation quick path** — Settings → Database: activate
  `settings-postgres-reset`; the alertdialog opens with focus on
  `settings-postgres-reset-cancel`; Escape closes it and focus returns to
  `settings-postgres-reset`; no data changed.

- [ ] **S-6: Theming affordance quick path** — Settings → Appearance → Theming: select a
  preset, change one token; `theme-preset-affordance` renders inline (no modal/dialog); change
  the preset; the affordance clears and the CSS vars update.

- [ ] **S-7: Telemetry loading quick path** — activate `settings-nav-telemetry` and capture
  immediately: `telemetry-settings-loading` (role=status, aria-busy=true) renders rather than
  a blank section; the six controls appear once the read settles.

- [ ] **S-8: Gates quick path** — `pnpm --filter @fredo/ui build` and
  `pnpm --filter @fredo/ui composition:gate` / `contrast:gate` exit 0; a screenshot captured
  with `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3488/e2e/smoke.jpeg")` succeeds.

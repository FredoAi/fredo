# order-run — Smoke

> Boilerplate adapted for the run dispatcher. Feature-specific quick paths: the composer/placement is
> the run's entry (no new window), and the settle lands on the shipped ticker.

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` on `main` returns a non-empty `<body>`.
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded` after a one-step run settles (the shipped re-render-loop hazard).
- [ ] S-3: Feature surface reachable — with Fredo placed over an app that declares a `changing` action, the run's confirmation renders (`[data-testid="fredo-order-confirmation"]` count 1) and the settle sentence lands on `fredo-order-ticker`.
- [ ] S-4: Telemetry Settings accessible — gear/nav opens the settings dialog with sections visible.
- [ ] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3433/e2e/smoke.jpeg")` succeeds.

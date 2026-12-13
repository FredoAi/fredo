# order-confirmation — Smoke

> Boilerplate adapted for the run confirmation. The dialog is modal and blocks the rest of `main` while
> open, so the smoke cases read it FIRST and close it before anything else.

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` on `main` returns a non-empty `<body>` (read with no dialog open, or after dismissing one).
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded` while a run dialog is open and after it closes.
- [ ] S-3: Feature surface reachable — a `changing` run renders `[data-testid="fredo-order-confirmation"]` with the step list (`fredo-order-confirmation-steps`) and the target (`fredo-order-confirmation-target`), and Cancel dismisses it.
- [ ] S-4: Telemetry Settings accessible — gear/nav opens the settings dialog with sections visible.
- [ ] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3433/e2e/smoke.jpeg")` succeeds with the run dialog in frame.

# order-run-model — Smoke

> Boilerplate adapted for the run model. The feature has **no window of its own**: its surface is the
> confirmation dialog (owned by `order-confirmation`) and the turn record (owned by `order-run`).
> A smoke case that cannot see a node is therefore reported against the OWNING suite, never scored
> here.

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` on `main` returns a non-empty `<body>`.
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded` for the turn in which the model/lever drove an order.
- [ ] S-3: The feature's module loads — `pnpm --filter @fredo/ui test:run orderRun` executes a NON-ZERO test count and exits 0 (a zero count is a failed drive, not a pass; the suites live under `__tests__/`, so the filter is `orderRun`, not `shared/order/orderRun`).
- [ ] S-4: Telemetry Settings accessible — gear/nav opens the settings dialog with sections visible.
- [ ] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3433/e2e/smoke.jpeg")` succeeds.

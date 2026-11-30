# Order Classification - Smoke

> Standard boilerplate (adapted) from `.opencode/tests/README.md`, plus this feature's own core paths.
> Smoke proves the slice did not break the app before any scored row is attempted.

- [ ] **S-C1: App window renders** - `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
  `<body>` and the launcher grid is present.

- [ ] **S-C2: No console errors** - `tauri_read_logs(source="console", lines=50)` shows no `Error:`,
  `Uncaught`, or `Maximum update depth exceeded` (a subscribe loop in the new modules is the failure this
  catches; both new modules are pure, so any loop comes from a dispatcher arm).

- [ ] **S-C3: The order surface is still wired** - open Wireframe, place Fredo over it (composer chip
  `for Wireframe`), then run
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run applications/wireframe/__tests__/orderSurfaceRegistration"`
  -> `EXITCODE=0`. The registry is populated only while the app is mounted.

- [ ] **S-C4: Telemetry Settings accessible** - the settings surface opens (gear/nav) with sections
  visible; no settings shell file is edited by this slice.

- [ ] **S-C5: Screenshot captured** -
  `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")`
  succeeds.

- [ ] **S-C6: The four-unit suites are green before any scored drive** -
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/order"`
  and `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui typecheck"`
  both `EXITCODE=0`. A red unit suite means no live row below can be attributed to the product.

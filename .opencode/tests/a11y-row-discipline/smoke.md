# a11y-row-discipline — Smoke

> The standardized app-boot boilerplate (`.opencode/tests/README.md`) is adapted, not skipped: this
> spec ships a developer-facing planning-exit CHECK (`check-a11y-rows-declared.ps1`) + a QA row
> discipline, AND the live demonstration drives the running app — so the app-boot smoke IS required.
> Read-base for every literal: spec tip `075f5fb`. **Verification policy: live.**

- [ ] **S-1 (app window renders):** `tauri_driver_session`; `tauri_webview_dom_snapshot(type="structure")`
      returns a non-empty `<body>`. **Expected:** the main window renders.
- [ ] **S-2 (no console errors):** `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded`. **Expected:** clean console.
- [ ] **S-3 (feature surface / demo surface reachable):** `primary+space` opens the launcher;
      `LauncherAppGrid` tiles render and a tile takes keyboard focus. **Expected:** the live-demo
      surface is reachable in the MAIN window.
- [ ] **S-4 (planning-exit check runs):** `powershell -NoProfile -File .opencode/scripts/check-a11y-rows-declared.ps1 -SelfTest`
      exits **0**. **Expected:** the check's own controls pass.
- [ ] **S-5 (census runs):** `powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -Issue 3306`
      exits **0** on the converged plan. **Expected:** the census (with the composed a11y child) is
      clean on a plan that declares the discipline.
- [ ] **S-6 (screenshot captured):** `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3306/e2e/smoke.jpeg")`
      succeeds. **Expected:** a captured frame.

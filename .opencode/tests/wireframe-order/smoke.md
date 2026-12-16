# Wireframe Order — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the Wireframe order surface
> (#3467). Runs on a RUNNING Fredo desktop app on the spec build in an ISOLATED env: `powershell
> -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3467 -EnvId wforder3467-a -EnvSlot 1
> -RequireIsolation -EnvVar "FREDO_WIREFRAME_SAVE_PATH=…"`. Driver: `tauri_driver_session start`
> with `appIdentifier` = the env's MCP port decimal string (`"16001"` for slot 1).
>
> **Policy: live.** Each case carries a quoted `tauri_webview_*` result plus a screenshot; the
> confirmation/gate rows are document state, not telemetry (no `telemetry_spans` receipt is
> expected for those; F-4 names its own telemetry read).

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
      `<body>` (no `vite-error-overlay`).
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded`.
- [ ] **S-3: Wireframe reachable from the launcher** — the launcher grid shows a `Wireframe` tile;
      activating it renders `[data-testid="wireframe-root"]` with `data-wireframe-page="1280x800"`,
      `-element-count="0"`, `-dirty="true"`, plus `wireframe-canvas`, `wireframe-details-column`,
      `wireframe-control-strip`, `wireframe-page-controls`, `wireframe-insert` and `wireframe-status`.
- [ ] **S-4: Telemetry Settings accessible** — the Settings window renders its sections (Companion,
      Appearance, Fredo Setup, Telemetry) and shows NO Wireframe section (`hasSettings=false`).
- [ ] **S-5: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80,
      filePath=".opencode/tmp/3467/e2e/smoke.jpeg")` succeeds.
- [ ] **S-6: Order-surface quick path — add an element through the confirmed run** — bound over
      Wireframe (composer count 1, chip `for Wireframe`), lever dispatch one `wireframe.element.add`
      (type `text`) + `llm-done`; confirm the dialog.
      **Expected:** `fredo-order-confirmation` rendered before the click; `data-wireframe-element-count`
      0→1 after the click; `fredo-order-undo` present and one click restores count 0; console clean.
- [ ] **S-7: Compose quick path** — lever dispatch one `wireframe.document.compose` with the 12-item
      e-shop spec; confirm.
      **Expected:** count 0→12; `fredo-order-undo` present; one click reverts to 0; console clean.
- [ ] **S-8: CI-parity gate** — `pnpm --filter @fredo/ui build` exit 0, `pnpm --filter @fredo/ui
      test:run` green, `pnpm --filter @fredo/ui typecheck` exit 0, and the Rust gates
      (`cargo check` / `cargo clippy -D warnings` / `cargo nextest run`, all `--locked`) green. No
      weakened/disabled assertion.

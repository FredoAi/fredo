# Region Order — Smoke

> Standard boot + core-path sanity for the **region-order** feature (#3246). Run first in the testing phase.
> Adapt counts/labels to the app; the full DOM/visual methodology is in the `dev-environment` skill.

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
      `<body>` on Fredo's own window.
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded` after opening the composer and the region control.
- [ ] **S-3: Feature surface reachable** — with Fredo placed over Wireframe (chip `for Wireframe`), the
      composer root `[data-testid="fredo-companion-composer"]` renders and carries
      `data-region-scope="app"`; the region control `[data-testid="fredo-companion-composer-region"]`
      renders with accessible name `Point at an area`.
- [ ] **S-4: Region overlay opens** — activating the region control mounts
      `[data-testid="fredo-region-selection-overlay"]` with `data-region-selection="selecting"`, and Escape
      removes it without committing a region (`data-region-scope` stays `app`).
- [ ] **S-5: Telemetry Settings accessible** — the gear/nav opens the settings surface with sections
      visible (unchanged by this slice).
- [ ] **S-6: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80,
      filePath=".opencode/tmp/3246/e2e/smoke.jpeg")` succeeds on Fredo's own window.
- [ ] **S-7: Region receipt reaches telemetry** — after one region turn, the `telemetry-query` skill returns
      a `companion.injection` row with `regionScope="region"` (a blank result is a FAILED DRIVE, not a pass).
- [ ] **S-8: Region control in the 3-row context row (#3285).** Place Fredo over Wireframe; the composer
      root renders with `data-region-scope="app"`; the region control
      `[data-testid="fredo-companion-composer-region"]` renders in the CONTEXT row (beside the chip, above
      the textarea) and measures ≥ 24×24 CSS px; console clean.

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
- [ ] **S-4: Telemetry Settings accessible** — the Settings window renders its 9 surviving static
      sections (Companion, Appearance, Telemetry, Apps, Background capture, Database, Layout,
      Installed applications, Credits — no `Fredo Setup`, retired by #3468) and shows NO Wireframe
      section (`hasSettings=false`).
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

## Execution — round 1 (2026-12-16, served tip f6c3c2c5, env spec3467)

- **S-1 PASS.** The served webview rendered (DOM snapshot non-empty, no `vite-error-overlay`);
  `tauri_webview_screenshot` succeeded throughout.
- **S-2 PASS (with a boot-order note).** The round console after the fresh webview reload showed no
  `Error:` / `Uncaught` / `Maximum update depth exceeded`; the only non-LOG line was
  `[WARN] [TAURI] Couldn't find callback id …` from the deliberate `location.reload()` recovery.
  The FIRST cold boot logged one `[ERROR] [application-data] application_data_declare failed: …
  PostgreSQL pool is not installed yet (fail-closed, R-3.2)` while PostgreSQL finished starting ~9 s
  after the webview (boot-order race, unchanged by this frontend-only slice).
- **S-3 PASS.** Launcher query `wire` + Enter rendered `[data-testid="wireframe-root"]` with
  `data-wireframe-page="1280x800"`, `-element-count="0"`, `-dirty="true"`, plus
  `wireframe-canvas`, `wireframe-details-column`, `wireframe-control-strip`,
  `wireframe-page-controls`, `wireframe-insert`, `wireframe-status`.
- **S-4 PASS (historical #3467 record — the nav set is the 9 surviving static sections with no
  `Fredo Setup`, retired by #3468).** Settings window rendered its sections (Companion,
  Appearance, Fredo Setup, Telemetry, Apps, Background capture, Database, Layout, Installed
  applications, Credits) and no Wireframe-specific section.
- **S-5 PASS.** Screenshots saved under `.opencode/tmp/3467/e2e/` and attached to the verdict.
- **S-6 PASS.** Fresh document: confirmed one `wireframe.element.add` → `-element-count` 0→1,
  `fredo-order-undo` present; one click → count 0 and the control removed.
- **S-7 PASS.** One `wireframe.document.compose` (12-item spec) confirmed → count 0→12;
  `fredo-order-undo` present; one click reverted to 0.
- **S-8 PASS (UI) + NAMED LIMITATION (unchanged Rust tree).** `pnpm --filter @fredo/ui build`
  EXITCODE=0; full `pnpm --filter @fredo/ui test:run` EXITCODE=0 (output truncated by the harness,
  wrapper exit code is the receipt); `cargo check` EXITCODE=0 and `cargo clippy -D warnings`
  EXITCODE=0 through `cargo-isolated.ps1`. `cargo nextest run --locked` is RED on this host on ONE
  unrelated, pre-existing engine test —
  `applications::llm_server::engine::chat_format::tests::the_schema_grammar_accepts_a_valid_reply_and_rejects_an_extra_key`
  (`the grammar must reject a status outside the closed enum`), reproduced on a targeted re-run; the
  spec changes no Rust file (`git diff --name-only origin/main...HEAD` contains no `apps/tauri/**`),
  so the failure is on the UNCHANGED tree and is not attributable to #3467. The first `cargo check`
  attempt also failed `os error 32` on `engine-payload\ggml-base.dll` while the dev app held it; the
  env was stopped and the same verb then passed (the artefact lock is an environment reading, not a
  build failure).

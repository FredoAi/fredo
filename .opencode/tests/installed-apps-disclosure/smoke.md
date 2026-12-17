# installed-apps-disclosure — Smoke Tests

App-boots + core-path sanity for the third-party insecurity-warning and acknowledgement gate (#3463).
Run in the isolated DEV instance on the spec tip.

## Prerequisites

- `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3463 -EnvId <id> -EnvSlot <n>` reports ready (never `-Action Restart`, G-328). After `align-root`.
- `tauri_driver_session start` connected at the env's MCP port (a decimal-string `appIdentifier`).
- Screenshot dir: `.opencode/tmp/3463/e2e/`.
- `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` run once (valid package `qa3147-valid`; see `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json`).
- A fresh isolated boot can take 3–5 min before first paint (G-386) — wait it out; do not call it a wedge.

## Cases

- [ ] **S-1 — App window renders.** `tauri_webview_dom_snapshot(type="structure")` on `main` returns a non-empty `<body>`.
- [ ] **S-2 — No console errors.** `tauri_read_logs(source="console", lines=50)` before and after the core path shows no `Error:`, `Uncaught`, `Maximum update depth exceeded`.
- [ ] **S-3 — Feature surface reachable.** Settings opens with `[data-testid="settings-nav-installed-apps"]`; clicking it renders `[data-testid="installed-apps-pane"]` containing `[data-testid="installed-apps-install-button"]`.
- [ ] **S-4 — The warning dialog mounts.** On `main`, activate `[data-testid="installed-apps-install-button"]` → `[data-testid="third-party-warning-dialog"]` (`role="alertdialog"`) renders with `third-party-warning-title`, `third-party-warning-body`, `third-party-warning-acknowledge`, `third-party-warning-decline`; `window-a11y.ps1 -List` shows no file-picker dialog. Then activate `third-party-warning-decline` → `[data-testid="installed-apps-install-declined"]` (`role="alert"`) renders.
  - EXPECT: dialog renders, no picker, decline leaves a visible alert; no console error.
- [ ] **S-5 — The acknowledgement store is readable.** With one installed app acknowledged, `<env-root>/data/installed-apps-acknowledgements.json` exists and parses as `{"version":1,"acknowledged":[...]}`.
- [ ] **S-6 — Screenshot captured.** `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3463/e2e/smoke.jpeg")` succeeds and shows the rendered shell (not blank).
- [ ] **S-7 — Both build gates green.** `pnpm --filter @fredo/ui build` ⇒ `EXITCODE=0`; `cargo check --locked` (from `apps/tauri/src-tauri`) ⇒ `EXITCODE=0` with zero `warning:` lines. Use `run-exitcode.ps1`.

## Expected outcome

S-1..S-7 all PASS on the spec tip. A failing S-4 blocks the whole AC-1/AC-2 live groups: record the
failing step and mark the dependent rows `UNVERIFIED (blocked by S-4)`.

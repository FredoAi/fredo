# installed-apps-host — Smoke Tests

App-boots + core-path sanity for the third-party app opened as a Fredo app with the companion usable
in it (#3502). Run in the isolated DEV instance on the spec tip.

## Prerequisites

- `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3502 -EnvId <id> -EnvSlot <n>`
  reports ready (never `-Action Restart`, G-328). After `align-root`.
- `tauri_driver_session start` connected at the env's MCP port (a decimal-string `appIdentifier`).
- Screenshot dir: `.opencode/tmp/3502/e2e/`.
- `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` run once (valid package
  `qa3147-valid`; see `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json`).
- A fresh isolated boot can take 3–5 min before first paint (G-386) — wait it out; do not call it a wedge.

## Cases

- [ ] **S-1 — App window renders.** `tauri_webview_dom_snapshot(type="structure")` on `main` returns a
  non-empty `<body>`.
- [ ] **S-2 — No console errors.** `tauri_read_logs(source="console", lines=50)` before and after the
  core path shows no `Error:`, `Uncaught`, `Maximum update depth exceeded`.
- [ ] **S-3 — Feature surface reachable.** Install + acknowledge `qa3147-valid`, then open it from the
  launcher (or `installed_app_open { appId: "qa3147-valid" }`): `tauri_manage_window action="list"`
  shows `installed-qa3147-valid`; execute_js in that webview returns a non-empty
  `[data-testid="installed-app-host"]` root containing one `<iframe data-testid="installed-app-frame">`
  whose `src` is the app's `fredoapp` URL; the host log carries a current-boot `fredoapp` serve line.
  - EXPECT: host root + one full-viewport frame + serve line; no `installed-app-host-unknown`.
- [ ] **S-4 — The companion hosts in the window.** With the companion seated in `main`, activate the
  launcher's `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]`:
  the `installed-qa3147-valid` webview renders `[data-testid="fredo-companion-surface"]` and
  `.fredo-companion-avatar` over the frame; `main` shows the away state; no `companion-overlay` window
  appears in `tauri_manage_window action="list"`.
  - EXPECT: one companion in the host window, none in `main`, no overlay window; no console error.
- [ ] **S-5 — The unknown-id fallback renders.** In the `installed-qa3147-valid` webview execute_js
  `location.replace("index.html?view=installed-app&id=BAD%20ID")`, wait for the reload:
  `[data-testid="installed-app-host-unknown"]` renders with the two bound sentences, no iframe and no
  button. Then close and reopen the app to restore the host root.
  - EXPECT: fallback card renders, no iframe, copy exact; no console error.
- [ ] **S-6 — Screenshot captured.** `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3502/e2e/smoke.jpeg")` succeeds and shows the rendered host window (the
  third-party app framed, not blank).
- [ ] **S-7 — Both build gates green.** `pnpm --filter @fredo/ui build` => `EXITCODE=0`;
  `cargo check --locked` (from `apps/tauri/src-tauri`) => `EXITCODE=0` with zero `warning:` lines. Use
  `run-exitcode.ps1`.
- [ ] **S-8 — Both unit suites green.** `cargo test --lib --locked` (from `apps/tauri/src-tauri`) and
  `pnpm --filter @fredo/ui test:run` => `EXITCODE=0` (via `run-exitcode.ps1`).

## Expected outcome

S-1..S-8 all PASS on the spec tip. A failing S-3 blocks the whole AC-1 live group; a failing S-7 or
S-8 blocks the guard rows (AC-3). Record the failing step and mark the dependent rows `UNVERIFIED
(blocked by S-n)`.

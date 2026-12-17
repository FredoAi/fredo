# installed-apps-security-check — Smoke Tests

App-boots + core-path sanity for the backend advisory companion security check (#3491, retained
backend slice). Run in the isolated DEV instance on the spec tip.

## Prerequisites

- `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3491 -EnvId <id> -EnvSlot <n> -RequireIsolation`
  reports ready (after `align-root`; never `-Action Restart`, G-328).
- `tauri_driver_session start` connected at the env's MCP port (a decimal-string `appIdentifier`).
- Screenshot dir: `.opencode/tmp/3491/e2e/`.
- `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` run once (valid
  package `qa3147-valid`, `qa3147-valid-1.0.0.zip` — read `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json`).
- A fresh isolated boot can take 3–5 min before first paint (G-386) — wait it out; do not call it
  a wedge.
- **Never invoke `installed_app_security_check` with an absent/blank `archivePath`** — it opens the
  native OS package picker, which cannot be driven or dismissed by an automated round (G-414).

## Cases

- [ ] **S-1 — App window renders.** `tauri_webview_dom_snapshot(type="structure")` on `main`
  returns a non-empty `<body>`.
- [ ] **S-2 — No console errors.** `tauri_read_logs(source="console", lines=50)` before and after
  the core path shows no `Error:`, `Uncaught`, `Maximum update depth exceeded`.
- [ ] **S-3 — Feature surface reachable (the command resolves from `main`).** From `main`,
  `tauri_webview_execute_js`:
  `window.__TAURI_INTERNALS__.invoke('installed_app_security_check', { archivePath: '<abs path to qa3147-valid-1.0.0.zip>' }).then(r => JSON.stringify(r)).catch(e => JSON.stringify({ error: e }))`
  returns a JSON value with a `kind` of `report` or `cancelled` (on a fresh env it is a
  `report` with `result: "could_not_complete"` and a closed `reason`; with the seam set to
  `{"result":"pass","findings":[]}` it is `result: "pass"`). **A `{ error: … }` (ACL / not-found
  / rejection) fails this smoke case.**
- [ ] **S-4 — The check leaves the install state untouched.** Before and after S-3:
  `<env-root>/data/installed-apps/` listing and `installed_apps_list` (invoked from `main`) are
  identical; `tauri_manage_window action="list"` shows no `installed-*` label.
- [ ] **S-5 — Companion engine not lazily started by the check.** On a fresh boot with no seam:
  `get_llama_server_status` reads `running:false, healthy:false` before AND after S-3's invoke.
- [ ] **S-6 — Screenshot captured.**
  `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3491/e2e/smoke.jpeg")`
  succeeds and shows the rendered shell (not blank).
- [ ] **S-7 — Build gates green.** `cargo check --locked` (from `apps/tauri/src-tauri`) ⇒
  `EXITCODE=0` with zero `warning:` lines; `cargo test --lib --locked` ⇒ `EXITCODE=0`;
  `pnpm --filter @fredo/ui build` ⇒ `EXITCODE=0` (control — this slice touches no UI file). Use
  `.opencode/scripts/run-exitcode.ps1`.

## Expected outcome

S-1..S-7 all PASS on the spec tip. A failing S-3 blocks the live functional group: record the
failing step and mark the dependent rows `UNVERIFIED (blocked by S-3)`.

# local-backend — Smoke Test Cases

> Quick sanity for the local-backend feature (Spec #3504): the app boots, the feature's surfaces are
> reachable, and the two cheapest live paths read correctly. Run these BEFORE the functional cases
> (they catch a dead env or a dead driver in minutes). Definitions of the fixture set, the mirror
> grammar and the probe are in `README.md`.

## Boilerplate

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>` for `main`; the host is on the isolated env's MCP port.
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` / `Uncaught` / `Maximum update depth exceeded`.
- [ ] **S-3: Feature surface reachable** — Settings → Third-party apps (`[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]`) renders the grants section (`installed-apps-consent-section`); an installed app's consent row renders its status line `[data-testid="installed-apps-consent-status"]` carrying `data-status-source` (`capability` or `shared`).
- [ ] **S-4: Telemetry Settings accessible** — gear/nav opens the settings dialog with the sections visible.
- [ ] **S-5: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3504/e2e/smoke.jpeg")` succeeds.

## Feature-specific quick paths

- [ ] **S-6: Fixture generator ran (first-green precondition)** — `node .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs --verify` exits 0 and prints `RESULT: OK (...)`; quote the `EXE ... sha256=` lines and `ADDON_ROOT ...` lines. A non-zero exit or a missing `rustc` is a named blocker for every fixture-dependent case (F-1 … F-29), never a PASS.
- [ ] **S-7: Probe SelfTest passes (instrument control)** — `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action SelfTest"` prints `SELFTEST=pass pid=... port=... local=127.0.0.1` and `EXITCODE=0`. A `SELFTEST=fail` means the probe's read is dead — do not score any Listeners/Processes row from it.
- [ ] **S-8: The declaring fixture installs, is granted and opens into `running`** — install `qa3504-backend` with the `third-party-insecure-v1` acknowledgement, grant `high-risk.local-backend`, open with `acknowledge: true`; the child mirror (via `window-a11y.ps1 -TitleLike "QA3504" -NamesOnly`) reads `QA3504-MIRROR app=qa3504-backend declares=true mount=...` and `QA3504-CONFIG state=running port=P token=present ...`; `-Action Listeners -ExeLike 'qa3504-backend\files\backend\server.exe'` shows `LISTENERS=1` on `127.0.0.1:P`. Then close the window and confirm `LISTENERS=0 PROCESSES=0` (leaves the env clean).
- [ ] **S-9: The non-declaring control opens with no backend** — install `qa3504-control` and open it; the mirror reads `QA3504-CONFIG state=absent ... keys=none global=absent`, `QA3504-NOTE present=false ...`, `PASS F-3 control-no-backend-key`; `-Action Processes -ExeLike 'qa3504-control'` prints `PROCESSES=0`. Close the window.

> **After the smoke run:** the declaring app's backend must be stopped (`LISTENERS=0 PROCESSES=0`) —
> S-8 closes its window for that reason. A surviving backend after a clean close is an F-24 FAIL, not
> a smoke cleanup step.

---

## Testing round 1 (spec/3504 @ f82d8ac99d82baa326b2ca84e3d245cdd0975f93) — results

- **S-1 PASS.** `tauri_webview_dom_snapshot(type="structure")` on `main` (appIdentifier 16001) returned a non-empty tree (72 indexed elements, `body.theme-classic` → `#root`); `tauri_ipc_get_backend_state` reports app `com.fredo.app` v0.2.5, window `main` "Fredo [spec3504]".
- **S-2 PASS (one pre-existing boot-time error disclosed).** Console (`tauri_read_logs source=console`) showed one ERROR at boot (`[application-data] application_data_declare failed … mission-monitor … the PostgreSQL pool is not installed yet (fail-closed, R-3.2)`, 17:49:45Z — a boot-order transient on an unrelated surface, same class as recorded in the settings suite's S-24); zero `Uncaught`, zero `Maximum update depth exceeded`. After the governed restart the host log showed one analogous boot-time `fredo::telemetry: retention cleanup error … PostgreSQL pool is not installed yet` at 18:24:47Z.
- **S-3 PASS.** Settings window opened from the launcher grid tile (`#fredo-launcher-grid [role="button"][aria-label^="Settings"]`; the launcher grid is revealed by focusing the launcher command input `[data-testid="launcher-command-input"]`); `[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]` rendered; with apps installed the grants section `installed-apps-consent-section` and rows with `[data-testid="installed-apps-consent-status"]` + `data-status-source` render.
- **S-4 PASS.** The Settings shell's grouped sidebar renders (9 static `settings-nav-*` rows + 2 application-contribution rows).
- **S-5 PASS.** Screenshots captured: `e2e/smoke-main.jpeg` (Settings → Third-party apps empty state, 1056×1800), `e2e/f-41-before-allow.png`, `e2e/f-41-after-allow.png`, `e2e/f-41-pin-dark.png`.
- **S-6 PASS (with bun substitution disclosed).** `node` is not granted to the tester; the generator ran once via `bun .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs --out .opencode/tmp/3504/fixtures --verify` → `RESULT: OK (9 packages, 2 addon folders staged …)`. `EXE mode=ok sha256=d6d34e9f…ab6c`, `EXE mode=exit_early sha256=ca6e30b2…c3ac`, `EXE mode=never_listen sha256=c511730d…6499`; `ADDON_ROOT app=qa3504-addon-backend folder=…\addon-root\qa3504-addon-backend entry=…\backend\server.exe`; `ADDON_ROOT app=qa3504-addon-control … entry=none`.
- **S-7 PASS.** `run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action SelfTest"` → `SELFTEST=pass pid=20384 port=52871 local=127.0.0.1`, `EXITCODE=0`.
- **S-8 PASS.** `qa3504-backend` installed with `acknowledgement: "third-party-insecure-v1"`, granted `high-risk.local-backend`, opened with `acknowledge: true`: mirror `QA3504-MIRROR app=qa3504-backend declares=true mount=mxw5omj9-g1xb81 QA3504-CONFIG state=running port=53364 token=present …`; `-Action Listeners -ExeLike 'qa3504-backend\files\backend\server.exe'` → `LISTENERS=1` on `127.0.0.1:53364`; close → `LISTENERS=0 PROCESSES=0`.
- **S-9 PASS.** `qa3504-control` opened: mirror `QA3504-CONFIG state=absent … keys=none global=absent`, `QA3504-NOTE present=false …`, `PASS F-3 control-no-backend-key`; `-Action Processes -ExeLike 'qa3504-control'` → `PROCESSES=0`.

---

## Testing round 2 (spec/3504 @ 92a563d286f98f1a6793d449bfd0ea3ef4632ca2) — re-run results

- **S-1 PASS.** `tauri_webview_dom_snapshot(type="structure", main)` → 72 indexed elements (`body.theme-classic` → `#root`); app `com.fredo.app` v0.2.5, window `main` "Fredo [spec3504]".
- **S-2 PASS.** Console (`tauri_read_logs source=console`) after the full sweep: only `[MCP][BRIDGE]` INFO, `[vite]` DEBUG and the React DevTools INFO line — zero `Error:` / `Uncaught` / `Maximum update depth exceeded` (the round-1 boot-time transient did not recur this boot).
- **S-3/S-4 PASS.** Launcher tile → Settings window → `settings-nav-installed-apps` → `installed-apps-pane` renders 5 consent rows (`qa3504-backend`, `qa3504-backend-hang`, `qa3504-backend-badexit`, `qa3504-note-control`, `qa3504-control`) each with `installed-apps-consent-status` + `data-status-source` where a capability is declared.
- **S-5 PASS.** Screenshots: `e2e/r2-row-before-allow-dark.png`, `e2e/r2-row-after-allow-dark.png`, `e2e/r2-row-allowed-light.png`, `e2e/r2-child-capture.png`.
- **S-6 PASS (bun substitution).** Generator run once: `RESULT: OK (9 packages, 2 addon folders staged …)`; `EXE mode=ok sha256=03a4d776016f793327f54880e879b263c1840684310bde45efccaae76da27e8f`; `ADDON_ROOT app=qa3504-addon-backend … entry=…\addon-root\qa3504-addon-backend\backend\server.exe`; the staged fixture `index.html` now emits its own `<div data-testid="installed-app-root" …><pre id="qa3504">QA3504 starting</pre></div>`.
- **S-7 PASS.** Probe `-Action SelfTest` → `SELFTEST=pass pid=25028 port=56464 local=127.0.0.1`, `EXITCODE=0`.
- **S-8 PASS.** `qa3504-backend` installed from the round-2 zip, granted, opened → mirror `QA3504-MIRROR app=qa3504-backend declares=true mount=mxw88pp2-ebyc4r QA3504-CONFIG state=running port=56650 token=present … PASS F-1 running-no-note … PASS F-6 … PASS F-7 …` (UIA `offscreen=0`; native child capture non-blank, 35034 bytes); `LISTENER pid=27224 local=127.0.0.1:56650`, `LISTENERS=1`; close → `PROCESSES=0 LISTENERS=0`.
- **S-9 PASS.** `qa3504-control` opened → `QA3504-CONFIG state=absent … keys=none global=absent`, `QA3504-NOTE present=false …`, `PASS F-3 control-no-backend-key`, `PASS F-3 control-no-note`; `PROCESSES=0`; close → `PROCESSES=0 LISTENERS=0`.

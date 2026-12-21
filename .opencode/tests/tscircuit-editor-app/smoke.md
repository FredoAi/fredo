# tscircuit-editor-app — Smoke Test Cases

> Quick sanity for the tscircuit editor app package (Spec #3505, Slice A): the app boots, the
> feature's surfaces are reachable, and the cheapest live paths read correctly. Run these BEFORE the
> functional cases (they catch a dead env or a dead driver in minutes).

## Boilerplate

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>` for `main`; the host is on the isolated env's MCP port.
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` / `Uncaught` / `Maximum update depth exceeded`.
- [ ] **S-3: Feature surface reachable** — Settings → Third-party apps (`[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]`) renders and lists `tscircuit-editor` (displayName `tscircuit Editor`) once the addon folder points at the repo's `third-party-apps/`.
- [ ] **S-4: Telemetry Settings accessible** — gear/nav opens the settings dialog with the sections visible.
- [ ] **S-5: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3505/e2e/smoke.jpeg")` succeeds.

## Feature-specific quick paths

- [ ] **S-6: The repo addon folder lists the app as third-party** — from `main` execute_js
  `installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`; `installed_apps_list`;
  quote the `tscircuit-editor` entry (`origin: addon-folder`, `displayName: tscircuit Editor`). A
  folder reported invalid (`entry_missing` / a frozen code) is a named blocker for every live case.
- [ ] **S-7: The app opens in its own window and serves the package shell** — `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`
  resolves `"opened"`; `tauri_manage_window action="list"` shows `installed-tscircuit-editor` titled
  `tscircuit Editor`; the host log carries current-boot `installed-app serve` lines for the entry
  document and `main.js` (status 200) and zero `/editor/` line; close the window afterwards.
- [ ] **S-8: The framed shell shows the honest no-backend state** — with the app open,
  `window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly` shows the heading `tscircuit Editor` and the
  pinned note text; a native capture shows the shell (not the editor). Close the window.
- [ ] **S-9: The absence scan is clean** — write the token file (see `functional.md` F-8) and run
  `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt`
  through `run-exitcode.ps1`: `HITS: 0`, `EXITCODE=0`, quote `SCANNED:` / `EXCLUDED:`.
- [ ] **S-10: Provenance and notices present** — `Test-Path` the five shipped artifacts
  (`third-party-apps/tscircuit-editor/fredo-app.json`, `index.html`, `main.js`, `provenance.json`,
  `NOTICE`, `editor/main.js`) and read `docs/THIRD_PARTY_NOTICES.md` §8; all present and non-empty.

> **After the smoke run:** close the `installed-tscircuit-editor` window; there is no backend process
> to stop (the package declares no local backend) — a spawned `installed-app backend` line for the
> id is an F-4 FAIL, not a smoke cleanup step.

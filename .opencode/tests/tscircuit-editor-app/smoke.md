# tscircuit-editor-app — Smoke Test Cases

> Quick sanity for the tscircuit editor app package (Spec #3505 Slice A; **EXTENDED by Spec #3568
> Slice B** — `S-11`..`S-16` are the Slice B quick paths): the app boots, the feature's surfaces are
> reachable, and the cheapest live paths read correctly. Run these BEFORE the functional cases (they
> catch a dead env or a dead driver in minutes).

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
- [ ] **S-7: The app opens in its own window and serves the package shell (RE-CUT by Spec #3568)** —
  `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` resolves `"opened"`;
  `tauri_manage_window action="list"` shows `installed-tscircuit-editor` titled `tscircuit Editor`;
  the host log carries current-boot `installed-app serve` lines for the entry document and `main.js`
  (status 200). With the consent GRANTED the running app also serves `/tscircuit-editor/editor/…`
  (F-22/S-12); with the consent NOT granted there is zero `/editor/` line (S-13). Close the window
  afterwards.
- [ ] **S-8: The framed shell shows the honest no-backend state under `consent_required` (RE-CUT by
  Spec #3568)** — with the consent ungranted and the app open, `window-a11y.ps1 -TitleLike
  "tscircuit" -NamesOnly` shows the host note's shipped consent sentence and the package shell note;
  a native capture shows the shell (not the editor). The Slice A absence copy is retired. Close the
  window.
- [ ] **S-9: The absence scan is clean** — write the token file (see `functional.md` F-8) and run
  `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt`
  through `run-exitcode.ps1`: `HITS: 0`, `EXITCODE=0`, quote `SCANNED:` / `EXCLUDED:`.
- [ ] **S-10: Provenance and notices present** — `Test-Path` the five shipped artifacts
  (`third-party-apps/tscircuit-editor/fredo-app.json`, `index.html`, `main.js`, `provenance.json`,
  `NOTICE`, `editor/main.js`) and read `docs/THIRD_PARTY_NOTICES.md` §8; all present and non-empty.

## Slice B (Spec #3568) — the editor's own local backend quick paths

> Pre-state: addon folder → `<repo>/third-party-apps`; consent granted on
> `installed-apps-consent-row[data-app-id="tscircuit-editor"]`; probe first-green leg
> `tscircuit-backend-probe.ps1 -Action SelfTest` → `SELFTEST=pass … EXITCODE=0` (D12).

- [ ] **S-11: the package declares the local backend and the addon scan lists it** — from `main`
  execute_js `installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`;
  `installed_apps_list`; Read `third-party-apps/tscircuit-editor/fredo-app.json` and
  `Test-Path third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`. Expected: zero
  `invalidFolders`; the `tscircuit-editor` entry lists (`origin: addon-folder`, `capabilities`
  declared); `fredo-app.json` carries `capabilities.localBackend.entry =
  "backend/tscircuit-backend.exe"`; the exe exists. A folder reported `entry_missing` is a named
  blocker for every live case.
- [ ] **S-12: consent grant + open starts the backend and mounts the editor** — `installed_app_open
  { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`; read the current-boot host log for
  `installed-app backend started app_id=tscircuit-editor port=<P>`; probe `-Action Listeners -ExeLike
  'tscircuit-backend.exe'` → `LISTENERS=1`, `local=127.0.0.1:<P>`; probe `-Action Http -Port <P>
  -Path /api/health` (no token) → `HTTP=401`; UIA `window-a11y.ps1 -TitleLike "tscircuit"` +
  capture show the editor's own UI (not the honest shell). Close the window afterwards.
- [ ] **S-13: the honest `consent_required` state (no grant)** — with the consent revoked /
  ungranted: open → window opens, UIA shows the host note's shipped consent sentence + the package
  shell note; host log `installed-app backend consent required app_id=tscircuit-editor`; `-Action
  Processes` → `PROCESSES=0`. Close the window.
- [ ] **S-14: the backend access log is loopback-only** — with the editor open (S-12), read `probe
  -Action AccessLog -DataDir <env-root>/data/installed-apps-backend-data/tscircuit-editor`:
  `ACCESS_LINES` non-zero, `ACCESS_EXTERNAL=0`, `ACCESS_NON_API=0`, `TOKEN_HITS=unchecked`.
- [ ] **S-15: close leaves no orphan** — `installed_app_close { appId: "tscircuit-editor" }`; probe
  `-Action Processes -ExeLike 'tscircuit-backend.exe'` → `PROCESSES=0`; `-Action Listeners` →
  `LISTENERS=0`; `-Action Http -Port <P> -Path /api/health` → `HTTP=connect-failed`.
- [ ] **S-16: the absence scan is clean on the regenerated package** — write
  `.opencode/tmp/3568/tokens.txt` (see `functional.md` F-34) and run `guard-universe.ps1 -Root
  third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3568/tokens.txt` through
  `run-exitcode.ps1`: `HITS: 0`, `EXITCODE=0`, quote `SCANNED:` / `EXCLUDED:`.

> **After the smoke run (RE-CUT by Spec #3568):** close the `installed-tscircuit-editor` window and
> confirm the backend stopped (`PROCESSES=0 LISTENERS=0` via the probe) — a surviving
> `tscircuit-backend.exe` process or a leftover `installed-app backend` line with no stop line is a
> smoke FAIL (F-29), not a cleanup step. The Slice A note "there is no backend process to stop" is
> retired: the package now declares a local backend.

## Slice 1 (Spec #3507) — the companion-control quick paths

> Pre-state: the `README.md` recipe (addon folder → `<repo>/third-party-apps`; grant
> `high-risk.local-backend`; open with `acknowledge: true`); the companion bound to
> `installed-tscircuit-editor`; the harness first-green leg `node
> .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` →
> `SELFTEST=pass` (F-51).

- [ ] **S-17: the manifest declares the seven rows and the addon scan lists the app (RE-CUT by
  Spec #3581, Slice 2A; RE-CUT by Spec #3587, Slice 2B-2)** — Read
  `third-party-apps/tscircuit-editor/fredo-app.json` (`capabilities.orderActions` has the SEVEN
  rows: the two reads `tscircuit.design.read`, `tscircuit.preview.run` + the four editing rows
  `tscircuit.design.create`, `tscircuit.code.edit`, `tscircuit.design.save`,
  `tscircuit.design.load` + the seventh `tscircuit.export.manufacture` — label `Export fabrication
  files`, `changing`, `undoable: false`, consequence `Writes files locally through the editor's
  local backend; not removed by undo; local only, no hosted ordering.`, args `format` optional
  string, no `hostAction`); `installed_apps_list` → zero `invalidFolders`, the `tscircuit-editor`
  entry lists. Expected: `manifestVersion: 4`; the six pre-existing rows unchanged; all seven rows
  app-local (no `hostAction`). A folder reported `entry_missing` is a named blocker for every live
  case. (F-63/F-43.)
- [ ] **S-18: the bound turn carries the app-mode prompt + context and the seven-row catalogue on
  the addon-folder route (RE-CUT by the round-2 Fix Plan, ST-4; RE-CUT by Spec #3581 Slice 2A;
  RE-CUT by Spec #3587 Slice 2B-2)** — pre-state: the addon folder points at
  `<repo>/third-party-apps` (the primary install route); consent granted after the final manifest
  bytes; bind the companion to the editor; query `telemetry_spans` for the bound turn's
  `companion.injection` row. Expected: `appModePromptBytes` >0 (≤4096), `appModeContextBytes` >0
  (≤8192), `appModeContextDigest` non-empty, `appModeContextOmitted` false, `orderActionCount: 7`,
  `orderSurfaceScope: 'host'`, `orderSurfaceDigest` non-empty and ≠ `15202279b28c9e`. A zero
  prompt, a count other than 7, a scope other than `host` or the zero-catalogue digest
  `15202279b28c9e` is a smoke FAIL (F-44/F-45). CONTROL: the zip-install route reads the same `7` /
  `host` / non-empty digest ≠ `15202279b28c9e`.
- [ ] **S-19: `tscircuit.design.read` settles unconfirmed** — ask the companion to read the design;
  read the settle text on `main` and the reply `outcomes`. Expected: no confirmation dialog; settle
  `Done - Read the design in tscircuit Editor`; outcome `{status:'unchanged'}`; no design write in
  `backend-access.log`. (F-49.)
- [ ] **S-20: the handler harness is green (RE-CUT by Spec #3587 — 40 cases)** — `node
  .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` →
  `SELFTEST=pass`; then `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs`
  → `CASES=40 FAILED=0 EXITCODE=0`; quote the case lines (incl. the six `order-export-*` cases). A
  `SUBJECT=absent` reading means the handler/app-mode declaration is not in `main.js` yet (a named
  blocker for the live rows, F-51).

## Slice 2A (Spec #3581) — the editing actions and the bounded `code` disclosure quick paths

> Pre-state: the `README.md` Slice 2A pre-state (addon folder → `<repo>/third-party-apps`; consent
> granted AFTER the final manifest bytes; open with `acknowledge: true`; companion bound to
> `installed-tscircuit-editor`); the harness first-green leg and the probe `-Action SelfTest`
> first-green (README).

- [ ] **S-21: the harness is green (40 cases, RE-CUT by Spec #3587)** — the `--selftest` and
  subject commands above; expected `CASES=40 FAILED=0 EXITCODE=0` (quote the `manifest-rows`
  `rows=7`, `manifest-handler-census` `ids=7`, `readme-matches-manifest`, the `order-export-*`
  lines and the `order-*-performed` lines). `SELFTEST=fail` is an instrument defect;
  `SUBJECT=absent` is a named blocker. (F-51.)
- [ ] **S-22: a confirmed save lands a saved copy** — companion bound; ask to save the current
  design under a name; read the dialog → Confirm; probe `-Action DesignFile -Saved -DataDir
  <env-root>/data/installed-apps-backend-data/tscircuit-editor` → a `DESIGN id=<slug>` line;
  `-Action AccessLog` → `POST /api/designs/save 200`. A missing file, a non-slug id or a missing
  access-log line is a smoke FAIL (F-74/F-71).
- [ ] **S-23: the code payload dialog shows the full code** — companion bound; ask to edit the
  circuit code with a code longer than 192 chars; read the dialog on `main`: the group label
  `The circuit code that will be applied`, `[data-order-payload]` = the code JSON,
  `[data-order-payload-bytes]` = its UTF-8 byte length, ZERO `[data-order-submit]` and ZERO
  `[data-order-session]`; Cancel. A clipped block or a submit/session hook is a smoke FAIL
  (F-CODE-1).
- [ ] **S-24: a code over 16 384 UTF-8 bytes refuses before the gate** — companion bound; propose a
  `tscircuit.code.edit` with a code of 16 385 bytes; expected: NO dialog, the shipped refusal
  sentence `I can't show you exactly an argument too long to show you in full would do in tscircuit
  Editor, so I did not run it.`, design unchanged. A dialog or an applied change is a smoke FAIL
  (F-CODE-3).
- [ ] **S-25: the absence and stale-claim scans are clean (RE-CUT by Spec #3584, Slice 2B-1;
  RE-CUT by Spec #3587, Slice 2B-2)** — run the `guard-universe.ps1` commands of
  `fixtures/README.md` through `run-exitcode.ps1`: `slice1-absence-tokens.txt` over
  `third-party-apps/tscircuit-editor`; `slice2b2-stale-claims.txt` over `docs` and
  `third-party-apps/tscircuit-editor`; `slice2a-stale-claims.txt` over `docs` and
  `third-party-apps/tscircuit-editor`. Each prints `HITS: 0`, `EXITCODE=0` with
  `SCANNED:`/`EXCLUDED:`. (`slice2b1-absence-tokens.txt` is RETIRED — no row scans it.) Any hit
  is a smoke FAIL (F-58/F-59/F-60/F-78/F-DOC-4/F-100..F-104).

## Slice 2B-1 (Spec #3584) — the offline export substrate quick paths

> Pre-state: the Slice 2A pre-state (addon folder → `<repo>/third-party-apps`; consent granted
> AFTER the final manifest bytes; open with `acknowledge: true`); the new QA harness first-green
> leg `tscircuit-export-probe.ps1 -Action SelfTest` → `SELFTEST=pass positive=true negative=true`,
> `EXITCODE=0`.

- [ ] **S-26: the export route harness first-green leg is good** — `powershell -File
  .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action SelfTest"`
  → `SELFTEST=pass positive=true negative=true pid=<n>` and `EXITCODE=0`. A `SELFTEST=fail` or
  exit 2 is an instrument defect (reported distinctly, G-315), not a product reading.

- [ ] **S-27: the staged backend serves the export route (harness matrix)** — `powershell -File
  .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action ExportMatrix"`
  → `EXE_EXISTS=true`, `EXE=` ends with `third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe`,
  `write-valid-status PASS`, `write-no-token-status PASS`, `refusals-no-new-entry PASS`,
  `RESULT=pass PASSED=<n> FAILED=0`, `EXITCODE=0`; quote `DATA_DIR=` and `ACCESS_LINES=` /
  `TOKEN_HITS=0`. Any FAIL (e.g. `write-valid-status FAIL expected=[200] actual=[404]`) is a smoke
  FAIL; `RESULT=blocked EXE_EXISTS=false` is a named blocker (F-80/F-85).

- [ ] **S-28: the editor's Fabrication Files export flow makes no converter `/api/.../+esm`
  request** — with the editor open on a rendered design, click the editor's Download menu →
  `Fabrication Files` (SendInput at UIA bounds), read the UIA toast + `-Action AccessLog`:
  `Preparing fabrication files...` shown, no `Error Downloading Fabrication Files`, ZERO lines for
  `/api/circuit-json-to-*` or `+esm`. A converter `/api/.../+esm` 404 line or the error toast is a
  smoke FAIL (F-91).

- [ ] **S-29: the converter notices + credits gate are green** — run `powershell -File
  .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run -- src/applications/settings-app/credits"`
  → exit 0 with the `is byte-identical to a fresh generation` / `pins its header hash to the doc
  content` pass lines; Read `NOTICE` + `docs/THIRD_PARTY_NOTICES.md` §8 count sentences and the
  listed converter entries (`circuit-json-to-gerber`, `circuit-json-to-bom-csv`,
  `circuit-json-to-pnp-csv`). A red test, a stale count sentence or a missing converter entry is a
  smoke FAIL (F-97/F-98).

## Slice 2B-2 (Spec #3587) — the seventh declared export action, its handler arm and the docs re-cut quick paths

> Pre-state: the `README.md` pre-state (addon folder → `<repo>/third-party-apps`; consent granted
> AFTER the final manifest bytes; open with `acknowledge: true`; backend running; companion bound
> to `installed-tscircuit-editor`; editor on a rendered design with a rendered circuit).

- [ ] **S-30: the manifest declares the seventh export row and the harness is green (40 cases)** —
  Read `third-party-apps/tscircuit-editor/fredo-app.json` (`capabilities.orderActions` has 7 rows;
  the seventh `tscircuit.export.manufacture`, label `Export fabrication files`, `changing`,
  `undoable: false`, consequence `Writes files locally through the editor's local backend; not
  removed by undo; local only, no hosted ordering.`, args `format` optional string, no
  `hostAction`); run `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest`
  → `SELFTEST=pass positive=true negative=true`, then the subject run → `CASES=40 FAILED=0 EXITCODE=0`
  (quote `CASE manifest-rows PASS rows=7`, `CASE order-export-performed PASS`). A six-row manifest,
  a missing export row field or a red harness case is a smoke FAIL (F-63/F-105).

- [ ] **S-31: a confirmed export writes local fabrication files through the local backend** —
  companion bound → ask to export local fabrication files → Confirmation dialog shows `Export
  fabrication files`, `tscircuit Editor`, the consequence sentence and not-undoable → Confirm →
  read the settle text on `main`, `backend-access.log` and
  `<env-root>/data/installed-apps-backend-data/tscircuit-editor/exports/`: settle `Done - Export
  fabrication files in tscircuit Editor`, `POST /api/exports/write 200`, files under
  `exports/<designId>/<exportId>/` (default: gerber + `bom.csv` + `pick_and_place.csv`). No files,
  no 200 line, a dialog missing the consequence or an external host line is a smoke FAIL (F-113).

- [ ] **S-32: declining the export dialog does nothing** — companion bound → ask to export →
  dialog shows `Export fabrication files` + app + consequence → click Cancel: no `fredo-order-step`
  outcome, no `POST /api/exports/write` line, no `exports/` entry created, grant count stays 0.
  Any write or grant minted on cancel is a smoke FAIL (F-111).

- [ ] **S-33: the Slice 2B-2 stale-claim scans are clean** — run the two `slice2b2-stale-claims.txt`
  scans of `fixtures/README.md` (`docs` and `third-party-apps/tscircuit-editor`):
  `HITS: 0`, `EXITCODE=0`, `SCANNED:`/`EXCLUDED:` quoted. Any hit (e.g. `declared yet`,
  `orderActionCount: 6`, `version: 2;`) is a smoke FAIL (F-59/F-60/F-100..F-104).

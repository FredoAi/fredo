# `local-backend` — the third-party app local backend (Spec #3504)

The durable feature suite for **a third-party app declaring and running its own local backend
that Fredo starts host-side under a defined security boundary** (`manifestVersion: 4`,
`capabilities.localBackend.entry`, the `high-risk.local-backend` consent, the per-document
exact-port CSP, the host-owned lifecycle, the manifest-integrity pin, the guard pins and the
three product docs).

- `functional.md` — the QA Plan as `- [ ]` cases (`F-1` … `F-56`), one per QA Plan row.
- `smoke.md` — app boots + the feature's core path.
- `regression.md` — the "must not change" baseline and the prior suites whose surface overlaps.
- `exploratory.md` — unscripted probes.

This feature ships **no OTLP producer of its own**: every live receipt is a rendered-webview
receipt (main-webview DOM/screenshot, a native UIA read of the `installed-<id>` window's own
accessibility tree, a native capture) plus the host-side probe readings. No row binds a
`telemetry_spans` count to the app's boot or to an emit command.

## Row ownership (set-equality with the plan's sub-tasks)

- **ST-1** — `capabilities.localBackend` declaration, the capability id, the dispatch exemption and
  the package manifest-integrity pin (`authority.rs`, `manifest.rs`, `store.rs`, `dispatch.rs`).
- **ST-2** — `local_backend.rs` (the manager, the outcome vocabulary, the folder pin store).
- **ST-3** — the per-document CSP, the `backend` config object and the bootstrap note
  (`scheme.rs`, `bootstrap.js`).
- **ST-4** — the host lifecycle hooks (open / close / disable / remove / exit, the window
  `Destroyed` hook, `lib.rs`).
- **ST-5** — the folder declaration pin and the consent-command hooks (`addon_source.rs`,
  `commands_consent.rs`).
- **ST-6** — `runtime/capability_guard.rs` and the UI consent copy (`types.ts`,
  `capabilityRefusals.ts`).
- **ST-7** — `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`.

**QA-authored (sole test author, this suite — no ST ships them):** the `qa3504-*` fixture apps,
the fixture backend source `fixtures/backend/server.rs`, the generator
`fixtures/build-local-backend-fixtures.mjs`, the host probe `scripts/qa3504-backend-probe.ps1`,
and these four files.

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3504 -EnvId <id> -EnvSlot <n> -RequireIsolation` (never `-Action Restart`, G-328) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester); data dir `<env-root>/data` |
| Install root | `<env-root>/data/installed-apps/<id>/` (`files/`, `manifest.json`, `record.json` with `manifestSha256`) |
| Consent store | `<env-root>/data/installed-apps-consent.json` (`{"version":1,"grants":{"<id>":["high-risk.local-backend"]}}`) |
| Declaration pin store | `<env-root>/data/installed-apps-declaration-pins.json` (`{"version":1,"pins":{"<id>":"<sha256 hex>"}}`) |
| Backend data dir | `<env-root>/data/installed-apps-backend-data/<id>/` (the fixture writes `qa3504-backend-marker.txt` there) |
| Acknowledgements | `<env-root>/data/installed-apps-acknowledgements.json` (the #3463 gate: install/open need it) |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier`; `tauri_webview_*` on `main` |
| Command levers | `tauri_webview_execute_js` in `main` → `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` (the #3433 §7 recipe; the bridge drops command args) |
| Child evidence | `window-a11y.ps1 -TitleLike "QA3504" -NamesOnly` (native UIA text of the `installed-<id>` window) + a native capture — `tauri_webview_*` times out against a healthy child |
| Host probe | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action <Listeners|Processes|Http|DataMarker|SelfTest> ..."` |
| Host log | `<env-root>/logs/dev-env-stdout.log` (grep `installed-app serve` / `fredoapp` / `fredo::installed_apps`, current boot only) |
| Rust unit/gate suites | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --lib --locked"` from `apps/tauri/src-tauri` (disclose a `cargo test` substitution for `nextest`, G-282) |
| UI suites | `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui build"` and `"pnpm --filter @fredo/ui test:run"` |

## First-green precondition — run the fixture generator ONCE

```powershell
node .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs
node .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs --verify
```

Quote the printed `EXE ... sha256=`, `FIXTURE ... file=... entries=...` and `ADDON_ROOT ...` lines
before the first live row. The generator needs `rustc` on PATH (`rustc --edition 2021 -O`); if it is
absent the generator exits non-zero naming it, and every fixture-dependent row is UNVERIFIED with
that named blocker — never a PASS. Output root default `.opencode/tmp/3504/fixtures`
(`packages/`, `addon-root/`, `build/`).

## The fixture set (`qa3504-*`)

| Id | Kind | Manifest | Proves |
|---|---|---|---|
| `qa3504-backend` | package | v4, `capabilities.localBackend.entry = "backend/server.exe"`; healthy backend | the declaring happy path (F-1, F-2, F-7, F-8, F-9, F-10, F-15, F-19, F-22…F-27, F-41) |
| `qa3504-backend-badexit` | package | v4 declaring; its `backend/server.exe` exits 1 immediately | `backend.state:"failed"`, `code:"start_failed"` on an early exit (F-28) |
| `qa3504-backend-hang` | package | v4 declaring; its backend binds nothing and sleeps | `start_failed` on the readiness timeout inside the 8 s budget (F-29) |
| `qa3504-control` | package | v4, `capabilities: {version: 1}` only — NO `localBackend` | the non-declaring control: no `backend` key, no note, no spawn (F-3, F-44) |
| `qa3504-note-control` | package | v4, `capabilities: {version: 1, highRisk: ["high-risk.database-query"]}` — NO `localBackend` | the **no-note control** for the Settings consent status line: its row's `installed-apps-consent-status` carries `data-status-source="shared"` and renders the shipped `CONSENT_BLOCKED_LINE` / `CONSENT_ENABLED_LINE` byte-identically (F-41). Installed only — never opened; scored from the Settings pane DOM |
| `qa3504-bad-entry` | package | v4, `localBackend.entry = "backend/server.js"` | `manifest_invalid_field` at `capabilities.localBackend.entry` (F-11) |
| `qa3504-highrisk-declared` | package | v4, `highRisk: ["high-risk.local-backend"]` | `manifest_invalid_field` at `capabilities.highRisk[0]` (F-12) |
| `qa3504-v3-localbackend` | package | `manifestVersion: 3` + `capabilities.localBackend` | `manifest_unknown_field` at `capabilities.localBackend` (F-13) |
| `qa3504-backend-noentry` | package | v4 declaring `backend/server.exe`; archive omits it | `entry_missing` at install, field `capabilities.localBackend.entry` (F-14a) |
| `qa3504-addon-backend` | folder (addon root) | committed `fredo-app.json` + `index.html` + `main.js`; the generator stages `backend/server.exe` into `<out>/addon-root/qa3504-addon-backend/` | the declaring folder fixture (F-5, F-20, F-21, F-30) |
| `qa3504-addon-control` | folder (addon root) | v4, `capabilities: {version: 1}` only | the non-declaring folder control (F-3, F-44) |

> The committed folder tree `fixtures/addon/qa3504-addon-backend/` is **source-only** — the compiled
> entry lives in the live addon root the generator stages at `<out>/addon-root/`. Point
> `installed_apps_addon_folder_set { folderPath: "<out>/addon-root" }` at the staged root, never at
> the committed tree (a validity census over the committed tree sees `qa3504-addon-backend` as
> `entry_missing` by design, and `qa3504-addon-control` valid).

## The Settings consent status line (Option A — per-capability notes, G-023)

The consent row's status line is `<Text data-testid="installed-apps-consent-status" role="status"
aria-live="polite" data-status-source="capability" | "shared">` (the `data-status-source` attribute is
always present):

- `high-risk.local-backend` supplies both notes → `data-status-source="capability"`; before Allow it
  renders the capability `blockedNote` — `Fredo does not start this application's local backend until
  you allow the local backend for this application.` — and after Allow the capability `grantedNote` —
  `Fredo starts this application's local backend the next time you open the app. An already-open
  window is not connected to it until you reopen the app.` (never `CONSENT_BLOCKED_LINE` /
  `CONSENT_ENABLED_LINE`);
- a capability with no note (e.g. `high-risk.database-query` on `qa3504-note-control`, or the shipped
  `high-risk.database-reset` / `high-risk.process-spawn` rows) → `data-status-source="shared"`, the
  shipped shared line byte-identically (`CONSENT_BLOCKED_LINE` = `The application's requests for this
  are refused until you allow it.`; `CONSENT_ENABLED_LINE` = `The application can use this from its
  next request. No restart needed.`).

The no-note control is installed with `installed_app_install { archivePath: "<out>/packages/qa3504-note-control-1.0.0.zip",
acknowledgement: "third-party-insecure-v1" }`, read in Settings → Third-party apps, then
granted/revoked on `high-risk.database-query` (`installed_app_consent_grant` / `installed_app_consent_revoke
{ appId: "qa3504-note-control", capability: "high-risk.database-query" }`) to read both shared lines.
No window is opened for it.

## The fixture backend (`fixtures/backend/server.rs`)

One std-only Rust source compiled with `rustc --edition 2021 -O --crate-type bin`; the generator
substitutes the `MODE` const into a temp copy for the three variants (`ok`, `exit_early`,
`never_listen`). In `ok` mode it:

- binds `127.0.0.1:$FREDO_LOCAL_BACKEND_PORT` only;
- requires `Authorization: Bearer $FREDO_LOCAL_BACKEND_TOKEN` (missing/wrong → 401, marker
  `QA3504-UNAUTHORIZED`);
- answers `GET /probe` with `{"marker":"QA3504-OK","port":<p>,"requests":<n>,"dataWrite":<bool>,
  "dataDir":"…","packageDir":"…"}` and CORS for `http://fredoapp.localhost` (Windows) /
  `fredoapp://localhost` (elsewhere), including the `OPTIONS` preflight;
- writes `<data_dir>/qa3504-backend-marker.txt` (`QA3504-DATA-WRITE port=… package_dir=… data_dir=…`);
- spawns no child process and exits on kill.

## The mirror grammar (what the UIA read scores)

```
QA3504-MIRROR app=<id> declares=<true|false> mount=<id>
QA3504-CONFIG state=<running|consent_required|failed|absent> port=<p|absent> token=<present|absent>
              code=<code|absent> detail=<present|absent> keys=<sorted csv|none> global=<present|absent>
QA3504-NOTE present=<true|false> state=<consent_required|failed|none> code=<code|none>
            codeText=<code|none> role=<role|none> aria-live=<value|none> text=<sentence|none>
QA3504-PROBE leg=<with-token|no-token|wrong-token> status=<n> marker=<m> [dataWrite=<bool>]
QA3504-CANNOT-START action=<action> outcome=<rejected:code|resolved|shim-absent|…>
PASS <row-id> <detail>   /   FAIL <row-id> <detail>
```

**`text=` is the note's SENTENCE only** — the mirror clones the note, removes its mono code child
(`[data-testid="installed-app-backend-note-code"]`, rendered in the `failed` state) from the clone, and
reads the clone's `textContent.trim()`; the live node is never mutated. The code child is read
separately as `codeText=` (the code string in `failed`, `none` otherwise). So `text=` compares
verbatim to `BACKEND_NOTE_CONSENT_REQUIRED` in `consent_required` and to `BACKEND_NOTE_FAILED` in
`failed` — the code is NEVER part of `text=`.

A `mount=<id>` change between two reads is a **reload** (F-30 reads it). A window whose mirror has
no `QA3504-MIRROR app=<id>` line means the fixture never ran — a FAILED DRIVE, never a PASS.

## The host probe (`scripts/qa3504-backend-probe.ps1`)

Read-only. Actions: `Listeners` (`LISTENER pid=… local=<addr>:<port> exe=…`, `LISTENERS=<n>`),
`Processes` (`PROCESS pid=… ppid=… exe=… created=… cmdline=…`, `PROCESSES=<n>`), `Http` (`HTTP=<n>`,
`BODY=<json>`; `-Token` adds `Authorization: Bearer`), `DataMarker` (`DATA_MARKER=…`), `SelfTest`
(its first-green control: an in-process loopback listener read back through the same
`Get-NetTCPConnection` read — `SELFTEST=pass pid=… port=… local=127.0.0.1`). `-ExeLike` is a
substring matched against `Win32_Process.ExecutablePath`.

Run it through `run-exitcode.ps1` (the tester's sandbox cannot chain):

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action SelfTest"
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action Listeners -ExeLike 'qa3504-backend\files\backend\server.exe'"
```

## Levers the tester holds

- `installed_app_install { archivePath, acknowledgement: "third-party-insecure-v1" }`
- `installed_app_open { appId, acknowledge: true }` / `installed_app_close { appId }`
- `installed_app_disable { appId }` / `installed_app_enable { appId }` / `installed_app_remove { appId }`
- `installed_app_consent_grant { appId, capability: "high-risk.local-backend" }` /
  `installed_app_consent_revoke { appId, capability: "high-risk.local-backend" }`
- `installed_apps_addon_folder_set { folderPath }`
- File edits under `.opencode/tmp/envs/<envId>/` (the install root, `record.json`, `manifest.json`,
  the consent / pin stores, the live addon root) — `.opencode/*` is writable by the tester.
- `dev-env.ps1 -Action Down` (graceful `taskkill /PID <fredo> /T` first, hard-kill fallback).

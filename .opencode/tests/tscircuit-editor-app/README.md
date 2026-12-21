# `tscircuit-editor-app` — the self-hosted tscircuit Editor third-party app (Spec #3505 Slice A, extended by Spec #3568 Slice B)

The durable feature suite for **the self-hosted tscircuit editor app package**:

- **Slice A (Spec #3505)** — the package opens as a third-party Fredo app, serves its shell offline from the package, and records its provenance and notices (rows `F-1`..`F-20`).
- **Slice B (Spec #3568)** — the package declares and runs its own local backend (`capabilities.localBackend.entry = backend/tscircuit-backend.exe`), a same-origin `/api` → loopback runtime bridge carries the editor core's calls with the per-instance bearer token, a circuit design can be created/opened, edited, previewed live (schematic + PCB) and saved/loaded offline, and closing/revoking leaves no orphan backend and the honest no-backend state. The only host change is the PO-authorized, probe-conditional per-document CSP allowance (`'unsafe-eval'` in `script-src` of a running declaring document; `'wasm-unsafe-eval'` only if the ST-4 probe proves it needed); the baseline `INSTALLED_APP_CSP` stays byte-identical. Rows `F-21`..`F-42` are the Slice B QA Plan as `- [ ]` cases (same ids and order); `F-4`/`F-5`/`F-6`/`F-18`/`F-20` were rewritten in place for Slice B.

- `functional.md` — the QA Plan as `- [ ]` cases (`F-1` … `F-20` Slice A; `F-21` … `F-42` Slice B).
- `smoke.md` — app boots + the feature's core paths (Slice A `S-1`..`S-10`, Slice B `S-11`..`S-16`).
- `regression.md` — the "must not change" baseline (Slice A `R-1`..`R-13`, Slice B `R-14`..`R-20`) and the prior suites whose surface overlaps.
- `exploratory.md` — unscripted probes (Slice A `E-1`..`E-12`, Slice B `E-13`..`E-22`).
- `scripts/tscircuit-backend-probe.ps1` — the QA-authored read-only host probe for Slice B (D12).

This feature ships **no OTLP producer of its own**: every live receipt is a rendered-webview receipt (native UIA of the child, native capture, host log, loopback HTTP, main-webview DOM) — no row binds a `telemetry_spans` count to the app's boot or to an emit command.

## Environment / driver (Slice B)

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3568 -EnvId spec3568 -EnvSlot <n> -RequireIsolation` (after `align-root`; never `-Action Restart`, G-328) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester); data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier`; `tauri_webview_*` on `main` |
| Host commands | `tauri_webview_execute_js` in `main` invoking `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` (`installed_apps_addon_folder_set`, `installed_apps_list`, `installed_app_open`, `installed_app_close`, `installed_app_disable`, `installed_app_remove`, `installed_app_consent_grant`, `installed_app_consent_revoke`) |
| Window list | `tauri_manage_window action="list"`; `powershell -File .opencode/scripts/window-a11y.ps1 -List` |
| Child read | `powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "tscircuit"` (UIA text tree, read-only; `-NamesOnly` drops bounds) |
| Child capture | `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Capture -WindowLabel installed-tscircuit-editor -Port <mcp>` |
| Child input | `overlay-evidence.ps1 -Action Click -X <x> -Y <y>` / `-Action Type -Text <text>` / `-Action Key -Key <key>` (real Win32 SendInput; coordinates from the UIA bounds; receipt `FOREGROUND_AFTER_CLICK=<hwnd> title=[tscircuit Editor]`; `-Mode Vk` ALNUM fallback if Unicode typing does not reach the editor's textarea) |
| Host log | `<env-root>/logs/dev-env-stdout.log` (current boot only; grep `installed-app serve` / `installed-app backend`, target `fredo::installed_apps`; the serve-line `url` field records the handler-side spelling `fredoapp://localhost/...` on Windows) |
| Backend data dir | `<env-root>/data/installed-apps-backend-data/tscircuit-editor/` — `backend-access.log` (`<method> <path> <status>`, never the token), `designs/<designId>.json` |
| Host probe | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1 -Action <Listeners|Processes|Http|AccessLog|DesignFile|SelfTest> ..."` |
| Consent store | `<env-root>/data/installed-apps-consent.json` (`{"version":1,"grants":{"tscircuit-editor":["high-risk.local-backend"]}}`) |
| Declaration pin | `<env-root>/data/installed-apps-declaration-pins.json` (a folder-sourced app is pinned at consent grant) |
| Acknowledgements | `<env-root>/data/installed-apps-acknowledgements.json` (the #3463 gate: open needs it) |
| Addon folder | the repo's own `third-party-apps/` folder (`<repo>/third-party-apps`) — the primary install route |
| Absence scan | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3568/tokens.txt"` |
| Rust gate pins | `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'` from `apps/tauri/src-tauri` (disclose the `cargo test` substitution for `nextest`, G-282) |
| UI suite | `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run"` — the credits staleness gate stays green (no `apps/ui` diff in this slice) |

## Row ownership (set-equality with the plan's sub-tasks — Slice B)

- **ST-1** — the local backend service: `scripts/tscircuit-app/backend/{Cargo.toml,src/main.rs,src/store.rs}` (zero third-party dependencies), `scripts/tscircuit-app/build-backend.ps1`, the committed `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`.
- **ST-2** — the package declaration + runtime bridge + mount adapter: `third-party-apps/tscircuit-editor/fredo-app.json` (`capabilities.localBackend.entry`), `main.js` (state dispatch, `window.__FREDO_TSCIRCUIT_BRIDGE__`, the globals, the `window.fetch` wrapper, `./editor/main.js` + `mount(ctx.root)`, the honest-state copy + hooks), `provenance.json` (backend build script + source root).
- **ST-3** — the editor bundle build patch + regenerate: `scripts/tscircuit-app/upstream.patch`, `scripts/tscircuit-app/build-tscircuit-app.mjs`, the regenerated `third-party-apps/tscircuit-editor/editor/**`.
- **ST-4** — the conditional per-document CSP allowance + audit re-cut + docs: the live probe reading (`## Developer ST-4 — verification`), `scheme.rs` (`installed_app_csp_for(Some(port))`, `audit_installed_csp_with_port` + the re-cut tests), `capability_guard.rs` (`the_csp_is_the_baseline_plus_one_exact_port`), `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`.

**QA-authored (sole test author, this suite — no ST ships them):** `scripts/tscircuit-backend-probe.ps1`, this README, the Slice B rows, and the token file `.opencode/tmp/3568/tokens.txt` the tester writes.

## First-green leg for the probe (G-566)

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1 -Action SelfTest"
```

Expect `SELFTEST=pass pid=<n> port=<p> local=127.0.0.1`, `EXITCODE=0`. An instrument FAILURE is reported distinctly from a subject result (G-315): a `SELFTEST=fail` is a probe/environment defect, not a product row result.

## Slice B pre-state

1. `installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }` → `installed_apps_list` shows `tscircuit-editor` (`origin: addon-folder`).
2. Consent: Settings → Third-party apps row `installed-apps-consent-row[data-app-id="tscircuit-editor"]` (`high-risk.local-backend`); grant with `installed_app_consent_grant { appId: "tscircuit-editor", capability: "high-risk.local-backend" }` or the Settings Allow control.
3. `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`; window `installed-tscircuit-editor` titled `tscircuit Editor`.

## Slice B named limitations (carried, not hidden)

- **Child-window JS boundary:** `getComputedStyle` / `tauri_webview_*` inside the framed `fredoapp` document is unreachable; read the child with `window-a11y.ps1` + `overlay-evidence.ps1 -Action Capture`, the host log, and loopback HTTP. `data-backend-state` is child-window DOM — the visible note text (UIA + capture), the host log and `main.js` carry the state.
- **Token value:** not readable by any tester instrument (child-window JS unreachable; never logged). Its proof is a 200 in `backend-access.log` (the backend requires the bearer token on every request) plus a no-token loopback `401`.
- **Offline lever:** the OS-level network-disconnect toggle is not in the tester's sandbox; the machine-checkable half is `backend-access.log` loopback-only + the host serve lines + the document `connect-src` + the absence scan.
- **Title-bar close button:** not drivable with the committed tool set — the `Destroyed` hook pin covers it; `installed_app_close`/`disable`/`remove`/exit are driven live.
- **Theme:** a preset change reaches the editor on reopen, not live (accepted #3564 limitation).

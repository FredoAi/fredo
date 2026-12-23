# `tscircuit-editor-app` — the self-hosted tscircuit Editor third-party app (Spec #3505 Slice A, extended by Spec #3568 Slice B, extended by Spec #3507 Slice 1, extended by Spec #3581 Slice 2A)

The durable feature suite for **the self-hosted tscircuit editor app package**:

- **Slice A (Spec #3505)** — the package opens as a third-party Fredo app, serves its shell offline from the package, and records its provenance and notices (rows `F-1`..`F-20`).
- **Slice B (Spec #3568)** — the package declares and runs its own local backend (`capabilities.localBackend.entry = backend/tscircuit-backend.exe`), a same-origin `/api` → loopback runtime bridge carries the editor core's calls with the per-instance bearer token, a circuit design can be created/opened, edited, previewed live (schematic + PCB) and saved/loaded offline, and closing/revoking leaves no orphan backend and the honest no-backend state. The only host change is the PO-authorized, probe-conditional per-document CSP allowance (`'unsafe-eval'` in `script-src` of a running declaring document; `'wasm-unsafe-eval'` only if the ST-4 probe proves it needed); the baseline `INSTALLED_APP_CSP` stays byte-identical. Rows `F-21`..`F-42` are the Slice B QA Plan as `- [ ]` cases (same ids and order); `F-4`/`F-5`/`F-6`/`F-18`/`F-20` were rewritten in place for Slice B.
- **Slice 1 (Spec #3507)** — the editor's read observe/preview surface + its app-bound mode: the two `read` rows in `capabilities.orderActions` (`tscircuit.design.read`, `tscircuit.preview.run`, both `read`, `undoable: false`), the tscircuit app-mode prompt + fresh live circuit context (`window.__FREDO_APP_MODE__`), the read-only editor control bridge (`window.__FREDO_TSCIRCUIT_EDITOR__`: `getState()`, `runPreview()`) in the upstream patch + regenerated bundle, and the `fredo-order-step` handler for the two reads. **Round 2 (Fix Plan round 2) re-cut the plan's "no host change" claim to the deliberate two-file host change set** — `apps/tauri/src-tauri/src/applications/installed_apps/order_actions.rs` (ST-4: the order declaration read resolves the ONE published declaration source, `addon_source::read_published_declaration`, so the addon-folder route carries the two rows on the reply's `orders`) and `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs` (ST-5: the act-leg correlation window `BEACON_RUN_TIMEOUT_MS = 6_000` + the per-correlation nonce TTL; the read leg's `BEACON_TIMEOUT_MS = 2_000` unchanged); `apps/ui/**` and `apps/opencode-plugin/**` remain zero-diff; `capabilities/**`, `tauri.conf.json`, `scheme.rs` (the CSP), command/permission/event files, `main.js`, `fredo-app.json`, the manifest schema/validator, `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/THIRD_PARTY_NOTICES.md`, `provenance.json`, `NOTICE` and `credits.generated.ts` are unchanged. Rows `F-43`..`F-62` are the Slice 1 QA Plan as `- [ ]` cases (same ids and order); `F-5` was re-cut in place for the two read rows + the `main.js` additions; `F-43`/`F-44`/`F-52`/`F-53`/`F-54`/`F-57`/`F-59`/`F-60`/`F-61`/`F-62` were re-cut in place in round 2 (see the Slice 1 section note in `functional.md`).

- **Slice 2A (Spec #3581)** — the editor's four editing actions (`tscircuit.design.create`, `tscircuit.code.edit`, `tscircuit.design.save`, `tscircuit.design.load`; app-local), the bridge **v2** write/undo half (`createDesign`, `editCode`, `undoLastChange`, `saveDesign`, `loadDesign`, `savedDesigns`), the local backend saved-design library (`POST /api/designs/save`, `GET /api/designs/list`, `POST /api/designs/load`, `designs/saved/<designId>.json`; rebuilt staged `tscircuit-backend.exe`), the app-mode `design.saved`/`design.savedCount` context + re-cut prompt, the package README re-cut, the `docs/ARCHITECTURE.md` + `docs/SECURITY.md` docs re-cut, and the bounded `code` payload-style disclosure in the order gate (`apps/ui/src/shared/order/orderRun.ts` + `apps/ui/src/shared/components/companion/OrderConfirmation.tsx`; PO Option A). Export/manufacture moved to child **#3584** and is NOT in this slice. Rows `F-63`, `F-65`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`, `F-DOC-1`..`F-DOC-4` and the three perceptual a11y rows are the Slice 2A plan as `- [ ]` cases; the re-cut Slice 1 rows are `F-5`, `F-43`, `F-44`, `F-46`, `F-51`, `F-55`, `F-57`, `F-58`, `F-59`, `F-60`, `F-61`, `F-62`. The six-row surface supersedes the Slice 1 "two read rows" statements; the bridge is `version: 2` (supersedes "read-only"). See the Slice 2A section at the end of `functional.md`.

- `functional.md` — the QA Plan as `- [ ]` cases (`F-1` … `F-20` Slice A; `F-21` … `F-42` Slice B; `F-43` … `F-62` Slice 1; Slice 2A: `F-63`, `F-65`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`, `F-DOC-1`..`F-DOC-4` + `A11Y-FOCUS`/`A11Y-REDUCED-MOTION`/`A11Y-TARGET-SIZE`; Slice 2B-1: `F-80`..`F-99`; Slice 2B-2: `F-100`..`F-114`).
- `smoke.md` — app boots + the feature's core paths (Slice A `S-1`..`S-10`, Slice B `S-11`..`S-16`, Slice 1 `S-17`..`S-20`, Slice 2A `S-21`..`S-25`, Slice 2B-1 `S-26`..`S-29`, Slice 2B-2 `S-30`..`S-33`).
- `regression.md` — the "must not change" baseline (Slice A `R-1`..`R-13`, Slice B `R-14`..`R-20`, Slice 1 `R-21`..`R-28`, Slice 2A `R-29`..`R-34`, Slice 2B-1 `R-35`..`R-40`, Slice 2B-2 `R-41`..`R-43`) and the prior suites whose surface overlaps.
- `exploratory.md` — unscripted probes (Slice A `E-1`..`E-12`, Slice B `E-13`..`E-22`, Slice 1 `E-23`..`E-32`, Slice 2A `E-33`..`E-38`, Slice 2B-1 `E-39`..`E-43`, Slice 2B-2 `E-44`..`E-46`).
- `scripts/tscircuit-backend-probe.ps1` — the QA-authored read-only host probe for Slice B (D12), extended by Slice 2A (`-Action DesignFile -Saved`, `-Action Http -Method POST -Body` for no-token 401 legs, `CORS_ORIGIN=`/`VARY=` output).
- `scripts/tscircuit-export-probe.ps1` — the QA-authored **live route harness** for Slice 2B-1 (D-SA-3): launches the staged `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` with its own fresh loopback port / bearer token / scratch data dir and drives the `POST /api/exports/write` matrix (`-Action SelfTest` first-green; `-Action ExportMatrix` = rows F-80..F-85 / F-94).
- `fixtures/tscircuit-order-handler.mjs` — the QA-authored node seam harness for Slice 1, extended by Slice 2A and re-cut by Slice 2B-2 (40 cases; stub bridge **v3** with `exportManufacture`; seven declared ids / seven `EXPECTED_ROWS`; the manifest/README agreement; the four editing arms, the export arm and their failure tokens; the app-mode saved-design context; it stubs the editor bridge and does NOT execute it — the bridge contract is bound by F-62/F-72/F-86..F-92's structural pins).
- `fixtures/run-order-harness.ps1` — a thin runner for the harness (forwards to `node` and prints `HARNESS_EXITCODE=<n>`; adds no assertion) so a role whose shell allowlist admits `powershell -File .opencode/tests/*` but not a bare `node` can run it.
- `fixtures/slice1-absence-tokens.txt` — the Slice 1 absence-scan token list (reused by F-58/F-78/F-91/F-93/F-DOC-4).
- `fixtures/slice2a-absence-tokens.txt` — the RETIRED Slice 2A no-export token list (its tokens `exportManufacture` / `/api/exports/write` were shipped by Slice 2B-1; kept for history, not scanned).
- `fixtures/slice2a-stale-claims.txt` — the retired Slice 1 claims token list for the F-DOC-1/F-DOC-2/F-59/F-60 scans.
- `fixtures/slice2b1-absence-tokens.txt` — **RETIRED by Spec #3587 (Slice 2B-2)**: its token `tscircuit.export.manufacture` is now the declared seventh action; kept for history only, no row scans it.
- `fixtures/slice2b2-stale-claims.txt` — the Slice 2B-2 falsified-claim token list (the six-row / no-export / bridge-v2 / "not declared yet" / "no caller" sentences): scanned over `docs` and `third-party-apps/tscircuit-editor` (F-59/F-60/F-100..F-104/F-DOC-4).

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

## Slice 1 (Spec #3507) — the companion-control harness, pre-state and named limitations

### Row ownership (set-equality with the plan's sub-tasks — Slice 1)

- **ST-1** — the editor control bridge + bundle regeneration: `scripts/tscircuit-app/upstream.patch`,
  the regenerated `third-party-apps/tscircuit-editor/editor/**` (rows F-46, F-47, F-51, F-53, F-57,
  F-58, F-61, F-62).
- **ST-2** — the package declaration + handler + app-mode: `third-party-apps/tscircuit-editor/fredo-app.json`
  (the two read rows as Slice 1 declared them — re-cut to the **six-row** set by Spec #3581:
  F-63), `third-party-apps/tscircuit-editor/main.js` (the `window.__FREDO_APP_MODE__`
  declaration, the `fredo-order-step` handler, the context provider) (rows F-43..F-58, F-62).
- **ST-3** — the package docs + architecture contract: `third-party-apps/tscircuit-editor/README.md`
  (create), `docs/ARCHITECTURE.md` (rows F-59, F-60, F-61).

### Round-2 (rework) row ownership — Fix Plan round 2 (set-equality with the round's sub-tasks)

- **ST-4** — the order declaration read resolves the ONE published declaration source:
  `apps/tauri/src-tauri/src/applications/installed_apps/order_actions.rs` only (the
  `read_installed_order_actions` read now delegates to `addon_source::read_published_declaration`).
  Rows: F-43 (reply clause + addon-folder assertion), F-44, S-18, F-57/R-21 (re-cut), F-60.
- **ST-5** — the act-leg correlation window + per-correlation nonce TTL:
  `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs` only
  (`BEACON_RUN_TIMEOUT_MS = 6_000`; `BEACON_TIMEOUT_MS`/`BEACON_NONCE_TTL_MS` = 2 000 unchanged;
  nonce TTL follows its own correlation's window). Rows: F-52, F-53, F-54, E-31; prior-suite rows
  re-cut by QA: `installed-apps-host` F-46/F-48/R-16, `installed-order` F-18(c), `order-run`
  F-RUN-15.
- **ST-1 (rework)** — the editor bridge observes `RunFrame`'s `onRunCompleted` + bundle rebuild:
  `scripts/tscircuit-app/upstream.patch`, `third-party-apps/tscircuit-editor/editor/**` (rows
  F-53, F-62, E-31, E-32 method note).
- **ST-3 (rework)** — product docs re-cut for the two deliberate host changes:
  `docs/ARCHITECTURE.md`, `third-party-apps/tscircuit-editor/README.md` (rows F-59, F-60, F-61).
- **QA-2** — the R-26/F-31 revoke-while-open discrimination control (row R-26, the recipe below);
  authored by the QA Expert, executed live by the Tester.

**QA-authored (sole test author, this suite — no ST ships them):**
`fixtures/tscircuit-order-handler.mjs`, `fixtures/slice1-absence-tokens.txt`, this README, the
Slice 1 rows.

### First-green leg for the harness (G-566)

```powershell
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
```

Expect `SELFTEST=pass positive=true negative=true`, exit 0. Then run the subject cases:

```powershell
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
```

(Equivalently, through the thin runner for a role without a bare-`node` allow:
`powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1 [-Selftest]` —
see `fixtures/README.md`.)

Expect `CASE <name> PASS` lines and `CASES=14 FAILED=0 EXITCODE=0` (13 existing cases + the
round-2 `order-preview-timeout` handler arm). A `SELFTEST=fail` is an instrument defect (exit 2),
reported distinctly from a subject `FAIL` (exit 1, G-315); `SUBJECT=absent` (exit 2) means the
Slice 1 handler/app-mode declaration is not in `main.js` yet.
**Scope of the harness (corrected, Fix Plan round 2):** it mounts the REAL `main.js` and drives the
app-mode declaration + the `fredo-order-step` handler with a STUB
`window.__FREDO_TSCIRCUIT_EDITOR__` bridge. It does **not** import or execute the real editor
control bridge (the bridge is TypeScript compiled into the content-hashed editor bundle), so it
covers NO bridge-shape / `runPreview()` timeout / `getState()` field case — those are bound by the
**structural pins in F-62**, and E-32 is `UNVERIFIED-by-method` with those pin reads as its
receipt.

### Slice 1 pre-state

The Slice B pre-state (addon folder → `<repo>/third-party-apps`; consent `high-risk.local-backend`
granted; `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`; probe
`-Action SelfTest` first-green), then **bind the companion to `installed-tscircuit-editor`**
(`addressee.source === 'binding'`, the shipped #3502/#3508 binding —
`.opencode/tests/companion-teleport-binding/`, `.opencode/tests/app-mode/`). The bound-turn receipt
is the `companion.injection` span (`telemetry_spans`, `span_name = 'companion.injection'`, produced
by the bound companion turn, env live before the turn — never app boot, never `fredo emit`).

### Slice 1 named limitations (carried, not hidden)

- **Read content is not in the settle sentence (disclosed, R-2.3).** The installed carrier's step
  outcome carries only `status` + `detail`, and `applyInstalledOutcomes` drops `detail` for a
  performed/unchanged step (`orderDispatch.ts:495-504,1021-1056`). A read's content reaches the
  companion on the **next bound turn** through the fresh app-mode context — the rows assert that
  shape (settle sentence naming action/app + next turn's fresh context), never an unshipped
  content channel.
- **The `companion.injection` span carries bytes/digest only** — the context entry keys/values are
  asserted on the harness seam leg (F-46/F-51), never overclaimed on the span (G-404).
- **Child-window JS boundary** (carried from Slice B): the framed `fredoapp` document is unreachable
  by `tauri_webview_*`; read the child with `window-a11y.ps1` + `overlay-evidence.ps1 -Action
  Capture`, the host log, the access log, and the companion turn's span.
- **Offline lever** (carried): the OS-level network-disconnect toggle is not in the tester's sandbox;
  the machine-checkable half is `backend-access.log` loopback-only + the host serve lines + the
  document `connect-src` + the absence scan.
- **`runPreview()` timeout is `UNVERIFIED-by-method` (corrected, Fix Plan round 2).** It is not
  drivable live with the committed tool set, and the seam harness does **not** cover the arm (it
  stubs the bridge and never executes the real bridge). The contract — constants, `getState()`
  fields, `runPreview()` settling/never rejecting/the 15 000 ms timeout arm/one-shot settle, the
  `onRunCompleted` wiring, no write method — is bound by the **structural pins in F-62**; E-32 is
  re-cut to `UNVERIFIED-by-method` with those pin reads as its receipt.
- **`onRunCompleted` / the act-leg window** are round-2 behaviours: the bridge records an execution
  error from `RunFrame`'s `onRunCompleted({ hasExecutionError, errors })` (F-62 pin 5 — the
  reddening control: reverting to the pre-round wiring reddens the live F-53 re-run); the act-leg
  correlation wait is `BEACON_RUN_TIMEOUT_MS = 6_000` ms (F-52/F-53/F-54 quote the
  dispatch→beacon elapsed time; the read leg stays 2 000 ms).

### R-26 / F-31 revoke-while-open discrimination control (QA-2 — QA Expert authors, Tester executes live)

The full recipe and the written decision rule live on **R-26** in `regression.md`. In short, on the
tested tip:

1. **Fixture control (tip):** `qa3504-backend` open + `installed_app_consent_revoke` while open →
   child mirror `QA3504-MIRROR … mount=<id>` reads a **NEW `mount=` id** and `state=consent_required`;
   `qa3504-backend-probe.ps1 -Action Listeners/Processes` → `LISTENERS=0` / `PROCESSES=0`.
2. **Editor revoke-while-open (tip):** `tscircuit-editor` open + `installed_app_consent_revoke` →
   record the current-boot host log (`installed-app backend stopped`, `reloaded the live
   installed-app window … label=installed-tscircuit-editor`, any NEW `installed-app serve` lines),
   the probe (`LISTENERS=0`, `PROCESSES=0`), the child UIA + capture (mounted editor or
   `consent_required` shell), the host-window `mount=` state.
3. **`origin/main` control (same editor package, pre-Slice-1 host tree, same env recipe):** check
   out `origin/main` in a throwaway worktree/env, open `tscircuit-editor`, grant, revoke while open,
   record the same reading + the tree SHA and the package files served.

**Decision rule:** fixture green on the tip AND editor red identically on the tip and `origin/main`
→ pre-existing host behaviour (the #3504 reload leg for the editor window), not a Slice-1
regression: R-26 reads PASS on the preservation reading with the control quoted and the finding
disclosed in the verdict (routed to the Orchestrator/PO as a pre-existing host defect — no new
backlog issue from within the spec). Editor green on `origin/main` and red on the tip → Slice-1
regression: the verdict records FAIL and the developer owns the package-side fix. Fixture red on
the tip → host regression from ST-4/ST-5 must be fixed before testing. Never re-label R-26 PASS
without all three readings quoted.

## Slice 2A (Spec #3581) — the editing actions, bridge v2, the saved-design library and the bounded `code` disclosure

### Row ownership (set-equality with the plan's sub-tasks — Slice 2A, G-409)

- **ST-1a** — the local backend saved-design library + rebuilt/staged `tscircuit-backend.exe`:
  `scripts/tscircuit-app/backend/src/{main.rs,store.rs}`, the committed
  `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` (F-74, F-75, F-78, F-79,
  F-58, F-57, F-70, F-71).
- **ST-2a** — the bridge v2 write/undo half + regenerated bundle: `scripts/tscircuit-app/upstream.patch`,
  `third-party-apps/tscircuit-editor/editor/**` (F-62, F-72, F-73, F-78, F-74, F-79, F-58, F-57,
  F-5, F-70, F-71).
- **ST-3a** — the six-row declaration, the four handler arms, the app-mode context/prompt and the
  package README: `third-party-apps/tscircuit-editor/{fredo-app.json,main.js,README.md}`
  (F-63, F-5, F-43, F-44, F-65, F-66, F-67, F-68, F-79, F-69, F-70, F-71, F-73, F-55, F-77, F-46,
  F-51, F-57, F-58, F-60, F-61, F-CODE-1, F-CODE-2, F-76, F-DOC-1, F-DOC-4).
- **ST-4a** — the docs re-cut: `docs/ARCHITECTURE.md`, `docs/SECURITY.md` (F-57, F-DOC-2, F-DOC-3,
  F-DOC-4, F-59).
- **ST-5** — the bounded `code` disclosure: `apps/ui/src/shared/order/orderRun.ts`,
  `apps/ui/src/shared/components/companion/OrderConfirmation.tsx` + the two QA-owned suites
  (F-CODE-1b, F-CODE-1, F-CODE-2, F-CODE-3, F-69, F-76, F-57, F-61, A11Y-FOCUS,
  A11Y-REDUCED-MOTION, A11Y-TARGET-SIZE).

**QA-authored (sole test author, this suite — no ST ships them):** the extended
`fixtures/tscircuit-order-handler.mjs`, the extended `scripts/tscircuit-backend-probe.ps1`,
`fixtures/slice2a-absence-tokens.txt`, `fixtures/slice2a-stale-claims.txt`, this README, and the
Slice 2A rows (plus the re-cuts in `order-confirmation/functional.md` and
`order-run-model/functional.md`).

### Slice 2A pre-state

The Slice B pre-state (addon folder → `<repo>/third-party-apps`; `installed_app_open { appId:
"tscircuit-editor", acknowledge: true }` → `"opened"`; the probe `-Action SelfTest` first-green),
then: **grant the `high-risk.local-backend` consent AFTER the final manifest bytes** — a folder
declaration pin is recorded at consent grant (`installed-apps-declaration-pins.json`), and the
Slice 2A `fredo-app.json` edit invalidates a previously granted pin; on a reused profile revoke
then re-grant (`installed_app_consent_revoke` + `installed_app_consent_grant`, or the Settings
row). The Slice 1 companion binding (bound to `installed-tscircuit-editor`) is reused.

### Slice 2A first-green legs (G-566)

```powershell
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1 -Action SelfTest"
```

Expect `SELFTEST=pass positive=true negative=true` (harness) and `SELFTEST=pass … EXITCODE=0`
(probe), then the subject runs: harness `CASES=40 FAILED=0 EXITCODE=0` (40 after the Spec #3587
re-cut; 34 at Slice 2A); probe reads as named in the rows (the probe is a faithful reader and
prints `KEY=value` lines only).

### Slice 2A named limitations

- **Bridge structural pins:** the seam harness stubs the bridge (`version: 3` at the Spec #3587
  tip; `version: 2` at Slice 2A), so the real bridge
  contract (`getState().savedDesigns`, `runPreview()` timeout, the undo predicate, the v3
  `exportManufacture` addition) is bound by the structural pins in F-62/F-72/F-86..F-92; E-32
  stays `UNVERIFIED-by-method`. The harness proves `main.js` only.
- **Child-window JS boundary** (carried): read the editor with `window-a11y.ps1` +
  `overlay-evidence.ps1 -Action Capture`; read the backend with the probe.
- **Token value** (carried): never readable; a 200 in `backend-access.log` proves the token was
  attached; the no-token probes answer 401.
- **Offline lever** (carried): the OS-level network-disconnect toggle is not in the tester's
  sandbox; the machine-checkable half is the loopback-only access log + the serve lines + the
  served `connect-src` + the two absence scans.
- **The in-repo QA-owned suites** (`apps/ui/src/shared/order/__tests__/orderRun.test.ts`,
  `apps/ui/src/shared/components/companion/__tests__/OrderConfirmation.test.tsx`) are specified
  verbatim in the plan's `## QA Expert` section; they cannot be edited from the shared triage
  root and are applied either by the ST-5 developer in the ST-5 commit (the architect's test-file
  ownership) or by a QA pass after `align-root` — see the plan's `## Discussion` (QA points).
- **The probe extension was not executed at authoring** (no shell run grant in that dispatch); the
  `-Action SelfTest` first-green leg runs before the first live row, and any `REFUSED`/`SELFTEST=fail`
  is reported as an instrument defect (G-315), never a product PASS.

## Slice 2B-1 (Spec #3584) — the offline export substrate: export write route, bridge v3 fabrication composition + bundled converters, rebuilt/staged backend, converter notices

### Row ownership (set-equality with the plan's sub-tasks — Slice 2B-1, G-409)

- **ST-1** — the local-backend export write route + containment validation:
  `scripts/tscircuit-app/backend/src/{main.rs,store.rs}` (F-80, F-81, F-82, F-83, F-84, F-85,
  F-93, F-94, F-95).
- **ST-2** — bridge v3 fabrication composition + bundled converters + offline resolver; regenerated
  editor bundle: `scripts/tscircuit-app/upstream.patch`,
  `third-party-apps/tscircuit-editor/editor/**` (F-86, F-87, F-88, F-89, F-90, F-91, F-92, F-93,
  F-95, F-97).
- **ST-3** — rebuilt + staged `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`
  (F-85, F-93).
- **ST-4** — converter provenance co-change: `third-party-apps/tscircuit-editor/NOTICE`,
  `docs/THIRD_PARTY_NOTICES.md` §8, `apps/ui/src/applications/settings-app/credits/credits.generated.ts`
  (F-97, F-98, F-99, F-93).

**QA-authored (no ST ships them):** `scripts/tscircuit-export-probe.ps1` (the live route harness),
`fixtures/slice2b1-absence-tokens.txt`, the `F-80`..`F-99` rows, the re-cut rows
(`F-57`, `F-58`, `F-61`, `F-62`, `F-74`, `F-75`, `F-78`, `F-DOC-4`, `R-21`, `R-29`, `R-32`,
`S-25`), the new `R-35`..`R-40` baseline, `S-26`..`S-29` smoke rows, `E-39`..`E-43` probes and
this README's Slice 2B-1 section.

### Slice 2B-1 pre-state and first-green legs (G-566)

The Slice 2A pre-state (addon folder → `<repo>/third-party-apps`; grant `high-risk.local-backend`
AFTER the final manifest bytes; `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`
→ `"opened"`; the read-only probe `-Action SelfTest` first-green), then the new route harness's
first-green leg BEFORE the first live route row:

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action SelfTest"
```

Expect `SELFTEST=pass positive=true negative=true pid=<n>`, `EXITCODE=0` (a positive comparator leg
+ a corrupted-input negative leg that must print `FAIL expected=[expected] actual=[corrupted]` +
the loopback listener + the JSON-escape round-trip). Then the live matrix:

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action ExportMatrix"
```

It launches the staged `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` on its own
fresh loopback port with its own token and a per-run data dir under
`.opencode/tmp/3584/export-probe/<run>/`, drives the route matrix and prints `CASE <name> PASS|FAIL`
lines, `EXE_SHA256=`, `DATA_DIR=`, `ACCESS_*`, `TOKEN_HITS=`, `BODY_HITS=` and
`RESULT=pass PASSED=<n> FAILED=0`. The tester passes `-Exe <path>` to run the same matrix against
another backend binary (E-40's defect-world control).

### Slice 2B-1 named limitations

- **Bridge v3 has no live caller on this slice (R-3.3):** `exportManufacture` (composition, format
  matrix, no-circuit guard, argument validation, failure mapping) and the resolver seam
  (`src/fredo-export-converters.ts`) are bound by the structural pins F-86..F-90 / F-92 and the
  v2 pins of F-62 — never credited as live evidence. The AC2 live leg is the editor's own
  Fabrication Files control flow (F-91), which executes the same bundled-converter path through
  `globalThis.tscircuitDynamicImportResolver` in the running editor. Child-window JS is unreachable
  (`tauri_webview_*` does not reach `installed-*` child windows).
- **Offline lever** (carried): the OS-level network-disconnect toggle is not in the tester
  sandbox (G-414); the machine-checkable half is the access-log zero-hit reading + the absence
  scans + the served `connect-src`.
- **Token value** (carried): the app's per-instance token is never readable; a 200 in
  `backend-access.log` proves attachment. The route harness uses its OWN scratch token and checks
  `TOKEN_HITS=0`.
- **Docs stale until #3587 (D-SA-5):** `docs/ARCHITECTURE.md:1400-1403,1472-1473`, `docs/FAQ.md:70`
  and `third-party-apps/tscircuit-editor/README.md:35-36,234-237,330-331,386-388` still say "no
  export bridge method / route / converter / action" and `docs/SECURITY.md` does not yet record
  the export route; those are #3587's re-cut, disclosed here and NOT a FAIL on this slice.
- **Harness not executed at authoring:** authored in the planning dispatch (no shell run grant,
  G-314). The `-Action SelfTest` and the `-Action ExportMatrix` defect-world control (E-40) run in
  the testing round before the rows are scored; a `SELFTEST=fail` / `HARNESS_ERROR` is an
  instrument defect (exit 2), never a product row result.

## Slice 2B-2 (Spec #3587) — the seventh declared export action (`tscircuit.export.manufacture`), its handler arm, the docs re-cut and the confirmed local export

### Row ownership (set-equality with the plan's sub-tasks — Slice 2B-2, G-409)

- **ST-1** — `third-party-apps/tscircuit-editor/fredo-app.json` (seventh `capabilities.orderActions`
  row) and `main.js` (export arm, constants, extended detail-token lists): F-5 (re-cut), F-43
  (re-cut), F-44 (re-cut), F-51 (re-cut), F-55 (re-cut), F-57 (re-cut), F-58 (re-cut), F-61
  (re-cut), F-62 (re-cut), F-63 (re-cut), F-65 (re-cut), F-66 (re-cut), F-68 (re-cut), F-76
  (re-cut), F-77 (re-cut), F-78 (re-cut), F-93 (re-cut), F-95 (re-cut), F-105..F-113.
- **ST-2** — `third-party-apps/tscircuit-editor/README.md`: F-60 (re-cut), F-103, and the README
  clauses of F-100..F-102.
- **ST-3** — `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/FAQ.md`: F-59 (re-cut), F-100,
  F-101, F-102, F-104, F-114.
- **QA-authored (sole test author, this suite — no ST ships them):** the re-cut
  `fixtures/tscircuit-order-handler.mjs` (40 cases), `fixtures/slice2b2-stale-claims.txt`, the
  retirement of `fixtures/slice2b1-absence-tokens.txt`, `fixtures/README.md`, this README, and the
  Slice 2B-2 rows (`F-100`..`F-114`) plus the re-cuts in `functional.md`, `smoke.md`,
  `regression.md` and `exploratory.md`.

### Slice 2B-2 pre-state and first-green legs (G-566)

The Slice 2A pre-state (addon folder → `<repo>/third-party-apps`; grant `high-risk.local-backend`
AFTER the final manifest bytes; `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`
→ `"opened"`; backend running; companion bound to `installed-tscircuit-editor`; editor on a rendered
design with a rendered circuit — the F-23 recipe if none), then the harness's first-green leg
before the first seam case:

```powershell
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
```

Expect `SELFTEST=pass positive=true negative=true` (exit 0), then `CASE <name> PASS` lines and
`CASES=40 FAILED=0 EXITCODE=0` (equivalently through
`powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1 [-Selftest]`).
The live rows use the env table of the sections above; the stale-claim scans are in
`fixtures/README.md` (`slice2b2-stale-claims.txt` over `docs` and
`third-party-apps/tscircuit-editor`; `slice1-absence-tokens.txt` over the package).

### Slice 2B-2 named limitations

- **Bridge v3 now has a caller (Spec #3587):** the wrapper's export arm
  (`tscircuit.export.manufacture` → `bridge.exportManufacture({ format? })`) calls the shipped
  #3584 bridge. The bridge's own composition (`no-circuit`, `unsupported-format`, closed failure
  union) remains a structural pin (F-86..F-90/F-92; child-window JS is unreachable —
  `tauri_webview_*` does not reach `installed-*` child windows), while the handler's forwarding of
  those tokens is the seam rows (F-109/F-110) and the live export leg is F-113 (plus F-91's
  editor Fabrication Files flow).
- **Export `exportId` / `files` stay out of the settle sentence** — the installed carrier's
  outcome carries only `status` and `detail` (`applyInstalledOutcomes` drops `detail` for a
  performed step); a performed export is observable on disk under
  `exports/<designId>/<exportId>/` and in `backend-access.log` (a failed export carries its token
  through the halt/settle path).
- **Child-window JS boundary / token value / offline lever** (carried): the same named
  limitations as the sections above — every live receipt is a rendered-webview receipt (no
  `telemetry_spans` leg is owed; this app ships no OTLP producer).
- **Harness re-cut not executed at authoring:** the Slice 2B-2 harness edits were authored in a
  planning dispatch without a shell run grant (G-314); the `--selftest` first-green leg and the
  `CASES=40` subject run execute first in the testing round — a `SELFTEST=fail` (exit 2) is an
  instrument defect (G-315), never a product row result.

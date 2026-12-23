# tscircuit-editor-app — Functional Test Cases

> Durable functional suite for **Spec #3505 (Slice A)** — *the self-hosted tscircuit editor app
> package opens as a third-party Fredo app, serves its shell offline from the package, and records
> its provenance and notices* (AC1–AC3; R-1.1 … R-3.2; ST-1..ST-3, 11 SP) — **EXTENDED IN PLACE by
> Spec #3568 (Slice B)**: the package declares and runs its own local backend, the same-origin
> `/api` → loopback runtime bridge carries the editor core's calls with the per-instance bearer
> token, a circuit design is created/opened, edited, previewed live (schematic + PCB) and
> saved/loaded offline, and closing/revoking leaves no orphan backend and the honest no-backend
> state (AC1–AC3; R-1.1 … R-5.1; ST-1..ST-4). Rows `F-21`..`F-42` are the Slice B QA Plan (same ids,
> same order); `F-4`, `F-5`, `F-6`, `F-18` and `F-20` were REWRITTEN in place for Slice B (the Slice A
> "no `capabilities` key / no local backend / no editor mount" claims are superseded — G-555); `F-6`'s
> baseline `INSTALLED_APP_CSP` claim stays a control.
>
> **EXTENDED IN PLACE by Spec #3507 (Slice 1)** — the editor's read observe/preview surface
> (`tscircuit.design.read`, `tscircuit.preview.run`, both `read`, `undoable: false`) and its
> app-bound mode (the tscircuit app-mode prompt + fresh live circuit context, the read-only editor
> control bridge `window.__FREDO_TSCIRCUIT_EDITOR__` and the `fredo-order-step` handler). Rows
> `F-43`..`F-62` are the Slice 1 QA Plan (same ids, same order); **F-5 was RE-CUT in place** for
> the two read rows in `capabilities.orderActions` and the `main.js` app-mode/handler additions.
> **Round-2 re-cut (Fix Plan round 2 — ST-4/ST-5/ST-1/ST-3):** `F-43`/`F-44`/`F-52`/`F-53`/`F-54`/
> `F-57`/`F-59`/`F-60`/`F-61`/`F-62` were rewritten in place (G-555) for the addon-folder primary
> route, the act-leg correlation window, the `onRunCompleted` bridge wiring and the deliberate
> two-file host change set — see the Slice 1 section note.
> Verification policy: live (the bound-turn `companion.injection` span is the live receipt; the
> producer is the bound companion turn, never app boot or `fredo emit`). The Slice 1 harness is
> `fixtures/tscircuit-order-handler.mjs` (the `main.js` handler/app-mode arms — it stubs the
> editor bridge and never executes it); the absence token list is
> `fixtures/slice1-absence-tokens.txt`.
>
> **EXTENDED IN PLACE by Spec #3581 (Slice 2A)** — the companion's four editing actions
> (`tscircuit.design.create`, `tscircuit.code.edit`, `tscircuit.design.save`,
> `tscircuit.design.load`; all app-local), the editor control bridge **v2** write/undo half
> (`createDesign`, `editCode`, `undoLastChange`, `saveDesign`, `loadDesign`; `savedDesigns`), the
> local backend's saved-design library (`POST /api/designs/save`, `GET /api/designs/list`,
> `POST /api/designs/load`, `designs/saved/<designId>.json`), the app-mode `design.saved` /
> `design.savedCount` context entries and the re-cut prompt, the package `README.md` re-cut, the
> `docs/ARCHITECTURE.md` + `docs/SECURITY.md` docs re-cut, and the bounded `code` payload-style
> disclosure in the order gate (`orderRun.ts` + `OrderConfirmation.tsx`, PO Option A). The
> export/manufacture half moved to child #3584 and is NOT in this slice. Slice 2A rows are
> `F-63`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`, `F-DOC-1`..`F-DOC-4`
> and the three perceptual a11y rows (`A11Y-FOCUS`, `A11Y-REDUCED-MOTION`, `A11Y-TARGET-SIZE`),
> appended as a new section at the end of this file (same ids and order as the plan's `## QA Expert`
> table). **Re-cut in place (G-555, rewritten — not annotated beside the old sentence):**
> `F-5`, `F-43`, `F-44`, `F-46`, `F-51`, `F-55`, `F-57`, `F-58`, `F-59`, `F-60`, `F-61`, `F-62`
> (the Slice 1 "two read rows", "read-only bridge", "no write/undo method", "Slice-2 ids absent",
> "`orderActionCount: 2`" and "the docs diff is only ARCHITECTURE" pins are superseded by the
> six-row / bridge-v2 / saved-design / bounded-code-disclosure world; the harness's undeclared-id
> case now uses `tscircuit.export.manufacture`). `F-21`..`F-42` stay as the Slice B control rows.
> The Slice 2A QA-authored instruments are the extended `fixtures/tscircuit-order-handler.mjs`
> (v2 stub bridge + new cases), the extended `scripts/tscircuit-backend-probe.ps1`, and the token
> files `fixtures/slice2a-absence-tokens.txt` and `fixtures/slice2a-stale-claims.txt`.
>
> **EXTENDED IN PLACE by Spec #3584 (Slice 2B-1)** — the editor's **offline export substrate**
> (the export half moved off Slice 2A; 15 SP): the local backend's `POST /api/exports/write` route
> behind the existing loopback bearer gate with containment validation under
> `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` (rebuilt and staged
> `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`), the editor control bridge
> **v3** additive `exportManufacture` fabrication composition and the bundled/vendored
> `circuit-json-to-gerber` / `circuit-json-to-bom-csv` / `circuit-json-to-pnp-csv` converters served
> through `globalThis.tscircuitDynamicImportResolver(name, fallback)` (regenerated
> `third-party-apps/tscircuit-editor/editor/**` bundle), and the converter provenance co-change
> (`third-party-apps/tscircuit-editor/NOTICE`, `docs/THIRD_PARTY_NOTICES.md` §8, hash-only
> `apps/ui/src/applications/settings-app/credits/credits.generated.ts`). The **declared export
> action** (`tscircuit.export.manufacture` row), the `main.js` handler arm and the docs were child
> **#3587 (2B-2)** and landed there (SUPERSEDED by Spec #3587 — seven-row surface). Rows `F-80`..`F-99`
> are the Slice 2B-1 QA Plan (same ids and order as the plan's `## QA Expert` table). **Re-cut in
> place (G-555, rewritten — not annotated beside the superseded sentence):** `F-57`, `F-58`, `F-61`,
> `F-62`, `F-74`, `F-75`, `F-78`, `F-DOC-4` (the "no `/api/exports/*` route or `exports/` dir", "no
> export method / zero hits for `exportManufacture`", "bridge v2 only", "notices/credits byte-identical"
> and "`slice2a-absence-tokens.txt` HITS: 0" clauses are superseded by the export-route / bridge-v3 /
> bundled-converter / notices co-change world; the six declared rows and no declaration row were the
> Slice 2B-1 state and are re-cut by Spec #3587 below). The Slice 2B-1 QA-authored instruments are the
> new `scripts/tscircuit-export-probe.ps1` (the live route harness) and `fixtures/slice2b1-absence-tokens.txt`
> (RETIRED by Spec #3587 — the export action is now declared).
>
> **EXTENDED IN PLACE by Spec #3587 (Slice 2B-2)** — the editor declares the **seventh** order action
> `tscircuit.export.manufacture` (`Export fabrication files`, `changing`, `undoable: false`, exact
> consequence, arg `format?` optional string, app-local) in `fredo-app.json` and handles its
> `fredo-order-step` arm in `main.js` through the shipped safety gate, calling the shipped bridge v3
> `exportManufacture` → `POST /api/exports/write` (the substrate shipped by #3584); the package README
> and host docs (`docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/FAQ.md`) are re-cut (seven rows,
> `orderActionCount: 7`, the export arm, the extended closed detail-token set incl. `no-circuit` /
> `unsupported-format`, bridge v3 with a caller, inverted absence claims). **Re-cut in place (G-555,
> rewritten — not annotated beside the superseded sentence):** `F-5`, `F-43`, `F-44`, `F-51`, `F-55`,
> `F-57`, `F-58`, `F-59`, `F-60`, `F-61`, `F-62`, `F-63`, `F-65`, `F-66`, `F-68`, `F-76`, `F-77`,
> `F-78`, `F-93`, `F-95`, `F-DOC-4` (the six-row / no-export / bridge-v2 / one-diff vs `origin/main`
> pins are dropped); new rows **`F-100`..`F-114`** are appended in the Slice 2B-2 section at the end of
> this file (F-100..F-104 are the UI/UX Copy-contract rows). **QA-authored this pass:** the re-cut
> `fixtures/tscircuit-order-handler.mjs` (7 ids / 7 `EXPECTED_ROWS` / v3 stub bridge / 40 cases),
> `fixtures/slice2b2-stale-claims.txt`, the retirement of `fixtures/slice2b1-absence-tokens.txt` (no
> row scans it), and the Slice 2B-2 sections of the suite README/fixtures README.
>
> Every case below is the executable form of the `## QA Expert` → `### QA Plan` table in the
> implementation plan (same `F-` ids, same order). The plan declares `> Verification policy: live`;
> this feature ships **no OTLP producer of its own**, so the live receipts are rendered-webview /
> window-list / host-log / native-UIA / native-capture / loopback-HTTP readings — never a fabricated
> `telemetry_spans` leg. `tauri_webview_*` times out against a healthy `installed-*` window (the
> recorded child-window boundary): read the child with `window-a11y.ps1` and
> `overlay-evidence.ps1 -Action Capture` (Slice B adds the committed SendInput input route
> `overlay-evidence.ps1 -Action Click/Type/Key`), and call the host commands from `main` via
> `tauri_webview_execute_js` (`window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)`).
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **Slice A — ST-1** — the committed build script + patch set and the built bundle `third-party-apps/tscircuit-editor/editor/**` (`scripts/tscircuit-app/build-tscircuit-app.mjs`, `scripts/tscircuit-app/upstream.patch`, the ST-1 verification comment).
> - **Slice A — ST-2** — the package contract: `third-party-apps/tscircuit-editor/fredo-app.json` (manifestVersion 4, NO `capabilities` key), `index.html`, `main.js` (shell + honest no-backend state).
> - **Slice A — ST-3** — provenance and notices: `third-party-apps/tscircuit-editor/provenance.json`, `third-party-apps/tscircuit-editor/NOTICE`, `docs/THIRD_PARTY_NOTICES.md` §8.
> - **Slice B — ST-1** — the local backend service: `scripts/tscircuit-app/backend/{Cargo.toml,src/main.rs,src/store.rs}` (zero third-party dependencies), `scripts/tscircuit-app/build-backend.ps1`, the committed `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`.
> - **Slice B — ST-2** — the package declaration + runtime bridge + mount adapter: `fredo-app.json` (`capabilities.localBackend.entry`), `main.js` (state dispatch, `window.__FREDO_TSCIRCUIT_BRIDGE__`, the globals, the `window.fetch` wrapper, `./editor/main.js` + `mount(ctx.root)`, the honest-state copy + hooks), `provenance.json` (backend build script + source root).
> - **Slice B — ST-3** — the editor bundle build patch + regenerate: `scripts/tscircuit-app/upstream.patch`, `scripts/tscircuit-app/build-tscircuit-app.mjs`, the regenerated `third-party-apps/tscircuit-editor/editor/**`.
> - **Slice B — ST-4** — the conditional per-document CSP allowance + audit re-cut + docs: the live probe reading (`## Developer ST-4 — verification`), `scheme.rs`, `capability_guard.rs`, `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`.
>
> **Copy contract rows** (UI/UX `**Copy contract:**` block): Slice A's `COPY-SHELL-1` / `COPY-SHELL-2` live on **F-4** (re-cut to the `consent_required` honest state) and `COPY-NOTICES-1` / `COPY-NOTICES-2` on **F-14**; the Slice B copy-contract lines are carried by the row keys the UI/UX record names (R-4.1 → F-35; R-4.2 → F-36/F-37/F-38; R-3.1 → F-25; R-3.5 → F-33; R-2.2 → F-27; R-2.3 → F-28; the `false` lines bound to the executed-search absence clauses in F-22/F-25/F-27/F-33/F-35/F-38). The Slice A pinned design direction `Honest Shell` and its absence copy are RETIRED by Spec #3568 (the UI/UX record is `N/A` + copy contract + `Motion/chrome: none`); **F-18** is re-cut to the honest-state copy row over the datum.
>
> The Slice A note copy is retired (G-555): the Slice B honest-state copy reads its own datum (the
> host note's shipped sentence in `consent_required` / the refusal code in `failed`; the package
> shell note's datum is `backend.state = consent_required` / `backend.code` — never "this package
> declares no local backend", which is false once the package declares one).
>
> **Slice B probe instrument (QA-authored, D12):**
> `.opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1` — run it through
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1 -Action <Listeners|Processes|Http|AccessLog|DesignFile|SelfTest> ..."`;
> first-green leg: `-Action SelfTest` before the first live row (expect `SELFTEST=pass … EXITCODE=0`).
> The Slice B pre-state and the environment table are in `README.md`.

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3505 -EnvId <id> -EnvSlot <n> -RequireIsolation` (after `align-root`; never `-Action Restart`, G-328) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester), data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for DOM/JS reads |
| Host commands | `tauri_webview_execute_js` in `main` invoking `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` (`installed_apps_addon_folder_set`, `installed_apps_list`, `installed_app_open`, `installed_app_close`) |
| Window list | `tauri_manage_window action="list"`; `window-a11y.ps1 -List` |
| Child window | `powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly` (or without `-NamesOnly` for bounds) |
| Native capture | `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Capture -WindowLabel installed-tscircuit-editor -OutPath .opencode/tmp/3505/e2e/<name>.png` |
| Host log | `<env-root>/logs/dev-env-stdout.log` (grep `installed-app serve` / `installed-app backend`, current boot only) |
| Ack store | `<env-root>/data/installed-apps-acknowledgements.json` (`{"version":1,"acknowledged":[...]}`) |
| Consent store | `<env-root>/data/installed-apps-consent.json` |
| Addon folder | the repo's own `third-party-apps/` folder (`<repo>/third-party-apps`) |
| Absence scan | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt"` |
| Rust gate pins | `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'` from `apps/tauri/src-tauri` (disclose the `cargo test` substitution for `nextest`, G-282) |
| UI suite (credits staleness gate) | `pnpm --filter @fredo/ui test:run` — green; quote the `creditsGenerator.test.ts` pass lines (`is byte-identical to a fresh generation`, `pins its header hash to the doc content`) and the exit code |
| Static reads | `Read` / `Grep` on the tested commit; `git diff origin/main HEAD -- <path>` for the no-change rows |

> **Pre-state for the live cases:** point the addon folder at the repo's `third-party-apps/` folder
> once (`installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`), confirm
> `installed_apps_list` shows `tscircuit-editor`, then open it with
> `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`. The addon folder is read in
> place (no install copy, no hash pin).
>
> **Tokens file for F-8** (write with `Set-Content .opencode/tmp/3505/tokens.txt` — one per line):
> `googletagmanager.com`, `client.crisp.chat`, `crisp.chat`, `fonts.googleapis.com`,
> `fonts.gstatic.com`, `jscdn.tscircuit.com`, `cdn.jsdelivr.net`, `unpkg.com`, `api.tscircuit.com`,
> `ingest.sentry.io`, `sentry.io`, `app.posthog.com`, `posthog.com`, `gtag(`, `posthog.init`,
> `Sentry.init`.

---

## AC-1 (R-1.1 … R-1.4) — the tscircuit editor package opens as a third-party Fredo app (shell, no backend)

- [ ] **F-1 (R-1.1, ST-2, ST-1) [live]** — the app is discovered from the repo addon folder, listed
  as third-party, and opens in its own window; the package document and module are served.
  Steps: on `main` execute_js `installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`;
  `installed_apps_list`; read the `tscircuit-editor` entry; open the launcher and read the tile;
  open Settings → Third-party apps (`settings-nav-installed-apps` → `installed-apps-pane`); execute_js
  `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`; `tauri_manage_window action="list"`;
  read the current-boot host log; `window-a11y.ps1 -List`.
  - EXPECTED: the folder is valid (zero `invalidFolders`); `installed_apps_list` returns id
    `tscircuit-editor`, displayName `tscircuit Editor`, origin `addon-folder`; the launcher tile
    carries the third-party source-class badge; Settings → Third-party apps lists it; the open
    resolves `"opened"`; `tauri_manage_window action="list"` shows label
    `installed-tscircuit-editor` titled `tscircuit Editor`; the host log carries `installed-app serve`
    lines for `http://fredoapp.localhost/tscircuit-editor/` and
    `http://fredoapp.localhost/tscircuit-editor/main.js`, both status 200 mode `released`; zero
    serve line for `fredo-app.json`; `window-a11y.ps1 -List` shows the `tscircuit Editor` window
    visible.
  - FAIL IF: the addon scan reports `tscircuit-editor` invalid or `entry_missing`; the list entry
    is absent or carries another id, displayName or origin; the open resolves
    `acknowledgement_required` despite `acknowledge: true`; no `installed-tscircuit-editor` window
    exists; or the current-boot host log has no 200 serve line for the entry document and `main.js`
    (the pre-change world: no `third-party-apps/` folder exists).

- [ ] **F-2 (R-1.2, ST-2) [live]** — the #3463 acknowledgement gate applies to the folder-sourced
  app: an unacknowledged open returns `acknowledgement_required` and builds no window;
  `acknowledge: true` records and opens.
  Steps: set `<env-root>/data/installed-apps-acknowledgements.json` to `{"version":1,"acknowledged":[]}`;
  from `main` execute_js `installed_app_open { appId: "tscircuit-editor" }` (no `acknowledge`);
  `tauri_manage_window action="list"`; host log; open the launcher tile and decline the
  `third-party-warning-dialog`; CONTROL: `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`;
  read the store file; then `installed_app_close` + `installed_app_open` (no `acknowledge`).
  - EXPECTED: the unacknowledged open resolves `"acknowledgement_required"`; no
    `installed-tscircuit-editor` window; no current-boot serve line for the id; the store lists no
    `tscircuit-editor`; a declined launcher acknowledgement opens nothing; CONTROL: `acknowledge: true`
    resolves `"opened"`, builds the window, the store reads
    `{"version":1,"acknowledged":["tscircuit-editor"]}`, and the later open (no `acknowledge`)
    resolves `"opened"`.
  - FAIL IF: the unacknowledged open resolves `opened` or builds a window (the gate bypassed for an
    addon-folder app); `acknowledge: true` does not record the acknowledgement or does not open; or
    the declined launcher path opens a window.

- [ ] **F-3 (R-1.3, R-1.2, ST-2, ST-1) [live] — RE-CUT by Spec #3568** — the served document is the
  package's own shell (`index.html` + `main.js`); the built editor bundle ships as package content
  and is NOT loaded or mounted in the `consent_required` state (in `running` the bundle mounts —
  F-22). (The Slice A claim "not loaded or mounted in this slice" is scoped to the non-running
  state; the editor now mounts when the backend runs.)
  Steps: with the consent NOT granted (F-25 / F-4): read the current-boot host log; read the native
  UIA tree (`window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly`); native capture; read
  `third-party-apps/tscircuit-editor/index.html` and `main.js`; list
  `third-party-apps/tscircuit-editor/editor/`.
  - EXPECTED: the host log shows the entry document and `main.js` served 200 and **ZERO**
    `installed-app serve` line under `fredoapp://localhost/tscircuit-editor/editor/` in the
    `consent_required` state (the running state's `/editor/` lines are F-22's); the UIA tree shows
    the host note + the package shell's note and no circuit-editor UI; the capture shows the shell,
    not the editor; `editor/` exists and is non-empty with entry `editor/main.js`; `index.html`
    contains zero `<iframe>` elements and no `https://tscircuit.com` reference; `main.js` imports
    `./editor/main.js` ONLY in the `running` state.
  - FAIL IF: the host log carries any `installed-app serve` line under
    `/tscircuit-editor/editor/` in the `consent_required` state (the bundle was imported or mounted
    without a running backend); `editor/main.js` is absent (the bundle did not ship); `index.html`
    is an iframe of `https://tscircuit.com` or a page that only wraps `@tscircuit/runframe`; or the
    framed document renders no shell text.

- [ ] **F-4 (R-3.1, R-3.5, ST-2) [live] — RE-CUT by Spec #3568 — `COPY-SHELL-1`, `COPY-SHELL-2`** —
  the shell renders the honest no-backend state in the framed document when the
  `high-risk.local-backend` consent is NOT granted: the host note's shipped sentence plus the
  package shell's own datum-keyed note, `data-backend-state="consent_required"`, no editor mounted.
  (The Slice A "the package declares no local backend / the editor is not loaded here" copy is
  RETIRED — the package declares a local backend and the editor mounts when the backend runs, F-22.)
  Steps: with an empty consent store (or after `installed_app_consent_revoke` for `tscircuit-editor`):
  `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`; `window-a11y.ps1 -TitleLike
  "tscircuit" -NamesOnly`; native capture (`overlay-evidence.ps1 -Action Capture -WindowLabel
  installed-tscircuit-editor -Port <mcp>`); read the current-boot host log for `installed-app
  backend`; Read `main.js`; probe `-Action Processes -ExeLike 'tscircuit-backend.exe'`.
  - EXPECTED: the UIA tree carries the host note's shipped sentence (`installed-app-backend-note`,
    `role="status"`, `aria-live="polite"`: `This app's local backend is not running because you have
    not allowed it. To use it, allow the local backend for this app in Settings → Third-party apps,
    then reopen this app.`) and the package shell's own note whose datum is `backend.state =
    consent_required` (the permission-not-granted sentence — NOT an absent-declaration sentence and
    NOT the failed-start sentence); the capture shows that note, no editor UI, no
    preview/schematic/PCB, no working/running/ready/loaded claim; `main.js` sets
    `data-backend-state="consent_required"` on `[data-testid="tscircuit-editor-shell"]`, renders
    `[data-testid="tscircuit-editor-no-backend"]`, omits `[data-testid="tscircuit-editor-editor"]`
    and does not import `./editor/main.js`; host log `installed-app backend consent required
    app_id=tscircuit-editor` and ZERO `installed-app backend started` line; `PROCESSES=0`.
  - FAIL IF: the note sentence is absent or does not read its datum (a `consent_required` note
    claiming the package declares no backend, or borrowing the failed sentence); the shell renders a
    working editor or an empty editor state; `data-backend-state` is not `consent_required`; the
    host note is absent; a `tscircuit-backend.exe` process exists; or `main.js` imports the editor in
    this state.
  - NAMED LIMITATION: a JS read of `window.__FREDO_INSTALLED__.backend` / `data-backend-state`
    inside the framed document is not reachable (the child-window JS channel is ACL-denied); the
    attribute clause is bound structurally (`main.js`) and the visible text by UIA + capture.
  - CONTROL (the Slice A control): with the consent granted and the backend running, F-22 shows the
    editor mounted and the host log carries `installed-app backend started`.

- [ ] **F-5 (R-1.1, R-1.2, ST-1) [structural] — RE-CUT by Spec #3568, RE-CUT by Spec #3507
  (Slice 1), RE-CUT by Spec #3581 (Slice 2A), RE-CUT by Spec #3587 (Slice 2B-2)** — the manifest
  declares the local backend and the SEVEN-row order surface, and `main.js` is the
  state-dispatching bridge + mount adapter + app-mode declaration + order-step handler that
  includes the export arm. (The Slice A "no `capabilities` key / no Slice B surface", Slice 1
  "two read rows only" and Slice 2A "six-row surface" claims are RETIRED — the seven-row manifest
  is owned by F-63, the four editing handler arms by F-67/F-68 and the export arm by F-100..F-110.)
  Steps: Read `third-party-apps/tscircuit-editor/fredo-app.json`; Read `main.js`; quote the hooks.
  - EXPECTED: `fredo-app.json` parses with `manifestVersion: 4`, `id: tscircuit-editor`,
    `displayName: tscircuit Editor`, `version: 1.0.0`, `engines.fredo: ">=0.2.0"` (admitting the
    running host `0.2.5`, `apps/tauri/src-tauri/Cargo.toml`), `entry.document: index.html`,
    `entry.module: main.js`, and `capabilities: { "version": 1, "localBackend": { "entry":
    "backend/tscircuit-backend.exe" }, "orderActions": [<the seven rows owned by F-63>] }`
    (never `capabilities.highRisk` naming `high-risk.local-backend`; the
    `orderActions` rows and their exact shape are asserted by **F-63** — Spec #3587); the
    backend entry `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`
    exists; `main.js` reads `window.__FREDO_INSTALLED__.backend`, dispatches on `backend.state`
    (`running` → install bridge + `import('./editor/main.js')` + `mount(ctx.root)`;
    `consent_required`/`failed` → honest shell, no import), sets
    `window.__FREDO_TSCIRCUIT_BRIDGE__ = { port, token, apiBase, origin }` and the globals
    `window.TSCIRCUIT_REGISTRY_API_BASE_URL`, `window.TSCIRCUIT_FILESERVER_API_BASE_URL`,
    `window.TSCIRCUIT_REGISTRY_TOKEN` before the editor import, installs the `window.fetch` wrapper
    (document-origin `/api` and relative `/api` → `http://127.0.0.1:<port>/api` with
    `Authorization: Bearer <token>`), creates the wrapper `data-testid="tscircuit-editor-shell"`
    with `data-backend-state` in `none`/`consent_required`/`failed`/`running`, the note
    `data-testid="tscircuit-editor-no-backend"` and the editor host
    `data-testid="tscircuit-editor-editor"` (present only when running); the retired sentence
    `declares no local backend` has zero hits in `main.js`; `main.js` creates no `#root` and reads
    only `ctx`, `window.__FREDO_INSTALLED__`, and the shipped app-mode / handler surfaces — it sets
    `window.__FREDO_APP_MODE__` (prompt + context provider), installs the ONE document-level
    `fredo-order-step` listener (`handleTscircuitOrderStep`, holding the two read arms, the four
    editing arms and — Spec #3587 — the export arm: constants
    `TSCIRCUIT_ORDER_ACTION_DESIGN_READ`, `TSCIRCUIT_ORDER_ACTION_PREVIEW_RUN`,
    `TSCIRCUIT_ORDER_ACTION_DESIGN_CREATE`, `TSCIRCUIT_ORDER_ACTION_CODE_EDIT`,
    `TSCIRCUIT_ORDER_ACTION_DESIGN_SAVE`, `TSCIRCUIT_ORDER_ACTION_DESIGN_LOAD` and
    `TSCIRCUIT_ORDER_ACTION_EXPORT_MANUFACTURE = 'tscircuit.export.manufacture'`;
    `TSCIRCUIT_ORDER_DETAIL_TOKENS` including `noCircuit: 'no-circuit'` and
    `unsupportedFormat: 'unsupported-format'`; `TSCIRCUIT_ORDER_BRIDGE_FAILURE_TOKENS` including
    `'no-circuit'` and `'unsupported-format'`; the export arm calls `bridge.exportManufacture`
    with `{}` or `{ format }`), and the `design.saved`/`design.savedCount` context entries with
    `TSCIRCUIT_APP_MODE_SAVED_MAX_CHARS = 512`), and reads `window.__FREDO_TSCIRCUIT_EDITOR__`
    through the app-mode provider / handler (F-45/F-46/F-51/F-77; no other undocumented surface).
  - FAIL IF: `fredo-app.json` lacks the `capabilities.localBackend` declaration or names another
    entry; the backend exe is absent; a hook or the bridge/globals is absent from `main.js`;
    `main.js` imports `./editor/main.js` in `consent_required`/`failed`; `main.js` carries the
    retired `declares no local backend` sentence; `main.js` still carries only the two read ids,
    the two read handler arms or only the six declared ids without the export arm/constants/tokens;
    `main.js` creates a `#root` or reads an undocumented surface; or the manifest/`main.js`
    contradicts the rows F-63/F-66/F-45/F-46/F-51/F-100 (Spec #3587).

- [ ] **F-6 (R-1.3, R-4.1, ST-2, ST-4) [structural] — RE-CUT by Spec #3568 (baseline claim stays a
  CONTROL)** — the entry document is CSP-clean and the installed-tier baseline constant
  `INSTALLED_APP_CSP` is byte-identical; the running declaring document is served under the
  port-bearing policy (owned by `local-backend` F-16 and this suite's F-35/F-36/F-37), not under the
  baseline. (The Slice A claim "the entry document is served under the byte-identical baseline" is
  retired for a running declaring app — the baseline stays the policy for every non-declaring /
  non-running document, F-35.)
  Steps: Read `third-party-apps/tscircuit-editor/index.html`; Read `scheme.rs` `INSTALLED_APP_CSP`
  and `installed_app_csp_for(None)`; run the named `cargo test --lib --locked` pins
  (`the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched`,
  `installed_app_csp_for_none_is_the_constant_and_some_adds_only_the_exact_port`,
  `the_csp_is_the_baseline_plus_one_exact_port`, `the_csp_audit_passes_the_shipped_policy_and_reddens_on_each_widening`);
  live corroboration: the F-1 serve lines.
  - EXPECTED: every `<script>` carries a `src` attribute and an empty body (zero inline script
    bodies); zero inline `on*=` handler attributes; zero `http://`, `https://` or protocol-relative
    references; zero external `<link>`; `INSTALLED_APP_CSP` is the 8-directive baseline
    (`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
    font-src 'self' data:; connect-src ipc: http://ipc.localhost; base-uri 'none'; form-action
    'none'`); `installed_app_csp_for(None)` equals `INSTALLED_APP_CSP` byte-for-byte; the named pins
    are green; the F-1 serve lines for the entry document and `main.js` carry status 200 and no
    `reason=` field.
  - FAIL IF: `index.html` carries an inline `<script>` body, an `on*` handler or an external `src` or
    `href` (the upstream `index.html` shape: inline gtag, Crisp and process-polyfill scripts);
    `INSTALLED_APP_CSP` differs by a byte (e.g. `'unsafe-eval'` or a port-bearing `connect-src`
    added to the BASELINE constant); `installed_app_csp_for(None)` is not the constant; a named pin
    fails; or a serve line carries a refusal reason.

- [ ] **F-7 (R-2.1, ST-2) [structural]** — self-contained package: every asset the shell references
  is self-origin and served from the package; fonts are self-origin or system fallback.
  Steps: enumerate every `src`, `href`, `url()` and import specifier in `index.html` and `main.js`;
  read the F-1 serve lines.
  - EXPECTED: each reference resolves to a relative path inside the package; zero `http://`,
    `https://` or protocol-relative references; zero `fonts.googleapis.com` or `fonts.gstatic.com`;
    the live open's serve lines name only `http://fredoapp.localhost/tscircuit-editor/` paths; the
    entry document and `main.js` are served from the repo's own `third-party-apps/tscircuit-editor/`
    folder (the addon-folder route reads the folder in place).
  - FAIL IF: `index.html` or `main.js` references an external origin (the upstream Google Fonts link
    or a CDN URL); an asset resolves outside the package; a font is fetched from an external host;
    or a serve line names another origin.

- [ ] **F-8 (R-2.2, ST-1, ST-2) [structural]** — the shipped package carries no background
  analytics, telemetry or CDN reference; the patch set strips the upstream analytics, CDN and
  hosted-API default.
  Steps: run the absence scan (token file above):
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt"`;
  quote `SCANNED:`, `EXCLUDED:`, `HITS:` and `EXITCODE=`; Read `scripts/tscircuit-app/upstream.patch`
  (quote the removal hunks).
  - EXPECTED: `HITS: 0` and `EXITCODE=0`; the scan root is the shipped package only (the suite and
    the patch inputs are outside the universe, so the suite's own spelling of the vocabulary is not
    a hit); `upstream.patch` carries the removal hunks naming sentry, posthog, crisp, gtag, jscdn
    and the hosted API base; the baseline `connect-src ipc: http://ipc.localhost` refuses every
    external origin (F-6).
  - FAIL IF: `HITS` is non-zero (the upstream defaults shipped unpatched: gtag and Crisp in
    `index.html`, Sentry and PostHog init in the bundle, CDN worker URLs, the `api.tscircuit.com`
    default); the scan reports no `SCANNED` count (a zero-hit scan without its counts is not a
    receipt); or `upstream.patch` carries no removal hunk for the analytics and CDN.

- [ ] **F-9 (R-2.3, R-2.2, ST-2, ST-1) [live] — RE-CUT by Spec #3568** — the `consent_required` shell
  omits the online-only tscircuit.com surfaces without blocking or breaking; in the `running` state
  the editor's own views are upstream's and an online-only family answers 503 `offline_unavailable`
  (F-27). (The Slice A claim "the shell omits the online-only surfaces" is scoped to the
  non-running shell; the editor now mounts when the backend runs.)
  Steps: `consent_required` (F-25/F-4): F-3 UIA tree and native capture; read the posted
  `## Developer ST-1 — verification` comment on the issue timeline.
  - EXPECTED: in `consent_required` no community, publishing, search, ordering, AI-assistance or
    hosted-account surface and no login prompt in the child window; the shell renders fully (the
    F-4 host note + shell note present) with no host failure panel in the child and the open
    resolved `"opened"`; in `running` (F-27) no online-only feature renders a working-looking result;
    the ST-1 comment records the `/api/...` endpoint set the editor core calls and the offline
    findings (CSP refusal of the circuit-evaluation path, `webWorkerUrl` + `disableCdnLoading`,
    WASM and `blob:` needs, any external origin) for #3568.
  - FAIL IF: the `consent_required` shell renders an online-only surface or an account prompt; the
    child shows the host failure panel or the open is refused; an online-only feature renders a
    working-looking result in `running`; or the ST-1 record omits the endpoint set or the offline
    findings.

- [ ] **F-10 (R-2.1, R-5.1, ST-2, ST-1) [live] — RE-CUT by Spec #3568** — the app opens and shows
  the honest no-backend state in `consent_required` with no network use; in `running` the no-network
  proof is F-34/F-26 (the access log is loopback-only). (The Slice A "the app opens and shows the
  shell with the honest no-backend state" is scoped to the non-running state; the running app mounts
  the editor — F-22.)
  Steps: `consent_required` (F-25): read the F-1 open's current-boot `installed-app serve` lines;
  read `index.html`/`main.js` for external references (F-7); read the baseline policy (F-6).
  - EXPECTED: every serve line for the open names only
    `fredoapp://localhost/tscircuit-editor/` paths (entry document, `main.js`, any shell asset) and
    no external origin; the entry document and `main.js` reference no external origin; the baseline
    child policy admits no external origin; the shell renders with the F-4 notes.
  - FAIL IF: any serve line for the open names a non-`fredoapp.localhost/tscircuit-editor/` path;
    the entry document references an external origin; or the shell fails to render under the
    baseline policy.
  - NAMED LIMITATION: an OS-level network-disconnect lever is not in the tester's sandbox (G-414);
    the proof is the construction (self-origin serve lines, zero external references, the baseline
    policy pin) and, for the running state, the loopback-only `backend-access.log` (F-34/F-26).

---

## AC-2 (R-3.1, R-3.2, NFR) — provenance and third-party notices; the slice boundary

- [ ] **F-11 (R-1.3, R-3.1, ST-1) [seam]** — the committed build script pins the upstream 40-hex
  commit, applies the patch set and builds the shipped bundle; the executed build is recorded.
  Steps: Read `scripts/tscircuit-app/build-tscircuit-app.mjs` (quote the pin and the repo URL);
  Read `scripts/tscircuit-app/upstream.patch`; read the posted `## Developer ST-1 — verification`
  comment; list `third-party-apps/tscircuit-editor/editor/`.
  - EXPECTED: the build script pins a 40-hex commit for `https://github.com/tscircuit/tscircuit.com`,
    checks it out, applies `upstream.patch` and runs the app build (`tsc -b` and `vite build`),
    copying the output into `third-party-apps/tscircuit-editor/editor/` with entry `editor/main.js`;
    the ST-1 comment records the EXECUTED build: exit status 0, toolchain versions, the checked-out
    commit equal to the pin, the produced `editor/**` list, the bundle measurement against the zip
    budgets, the live CSP probe reading and the installed dependency set;
    `third-party-apps/tscircuit-editor/editor/main.js` exists (the shipped bundle is the upstream
    application build, not a hand-authored wrapper).
  - FAIL IF: the build script carries no 40-hex pin or a placeholder; the ST-1 verification comment
    is absent or records a non-zero exit (a build that never ran is not evidence); the pinned commit
    differs from `provenance.json`, `NOTICE` or `THIRD_PARTY_NOTICES.md` §8; or `editor/main.js` is
    absent.

- [ ] **F-12 (R-3.1, ST-3, ST-1) [structural]** — `provenance.json` records the upstream repository,
  the 40-hex commit, the MIT license and the build inputs.
  Steps: Read `third-party-apps/tscircuit-editor/provenance.json`; compare the commit with the build
  script pin.
  - EXPECTED: JSON parses; `upstreamRepository` is `https://github.com/tscircuit/tscircuit.com`;
    `upstreamCommit` is a 40-hex lowercase SHA equal to the build script's pin; `upstreamLicense` is
    `MIT`; `buildScript` is `scripts/tscircuit-app/build-tscircuit-app.mjs`; `upstreamPatch` is
    `scripts/tscircuit-app/upstream.patch`; `packageNotices` is `NOTICE`.
  - FAIL IF: `upstreamCommit` is absent, a placeholder, shorter than 40 hex or a tag, or differs from
    the build script pin; the repository is not the tscircuit.com repo; or the license is not MIT.

- [ ] **F-13 (R-3.2, ST-3, ST-1) [structural]** — the package `NOTICE` records the MIT license and
  attribution for tscircuit.com and the bundled-dependency notices at the pinned revision.
  Steps: Read `third-party-apps/tscircuit-editor/NOTICE`; compare the revision with
  `provenance.json`; compare the dependency list against the installed dependency set recorded by
  the ST-1 build (the ST-1 verification comment).
  - EXPECTED: `NOTICE` contains the MIT permission and warranty text with the tscircuit.com
    attribution; names the pinned 40-hex revision (equal to `provenance.json`); lists the bundled
    third-party dependency notices (non-empty; each names a package with its license or
    attribution); every package the list names is a member of the installed dependency set recorded
    by the ST-1 build; no non-bundled package is named.
  - FAIL IF: `NOTICE` is absent or carries no MIT text or attribution; the revision is absent or
    differs from `provenance.json`; the bundled-dependency list is empty; or a named package is
    outside the installed dependency set.
  - NOTE: if the ST-1 verification comment does not record the installed dependency set, the
    consistency clause is `UNVERIFIED` with that named reason (never a PASS).

- [ ] **F-14 (R-3.2, ST-3) [structural] — `COPY-NOTICES-1`, `COPY-NOTICES-2`** —
  `docs/THIRD_PARTY_NOTICES.md` gains §8 "tscircuit.com editor application" recording the MIT
  attribution and the bundled-dependency notices at the pinned revision; §1–§7 are unchanged.
  Steps: Read `docs/THIRD_PARTY_NOTICES.md` at the tested commit; `git diff origin/main HEAD -- docs/THIRD_PARTY_NOTICES.md`;
  compare the revision with `provenance.json`.
  - EXPECTED: §8 headed `tscircuit.com editor application` names
    `https://github.com/tscircuit/tscircuit.com`, the pinned 40-hex revision (equal to
    `provenance.json`), the MIT license and attribution, and the bundled-dependency notices; every
    package the notices name is a member of the installed dependency set recorded by the ST-1 build
    (no non-bundled package); the revision is not omitted or contradicted anywhere in §8; the diff
    shows only the appended §8 (every §1–§7 entry byte-identical to the pre-change file).
  - FAIL IF: §8 is absent or headed otherwise; the revision is omitted or differs; the MIT
    attribution or the bundled-dependency notices are missing; a named package is outside the
    installed dependency set; or any §1–§7 entry was edited or removed.

- [ ] **F-15 (R-3.1, R-3.2, ST-1, ST-3) [structural]** — the 40-hex upstream revision is one value
  across the build script, `provenance.json`, `NOTICE`, `THIRD_PARTY_NOTICES.md` §8 and the ST-1
  record.
  Steps: extract the 40-hex commit from `scripts/tscircuit-app/build-tscircuit-app.mjs`,
  `third-party-apps/tscircuit-editor/provenance.json`, `third-party-apps/tscircuit-editor/NOTICE`,
  `docs/THIRD_PARTY_NOTICES.md` §8 and the posted `## Developer ST-1 — verification` comment.
  - EXPECTED: five identical 40-hex values, zero disagreements.
  - FAIL IF: any two differ, or any value is absent, short or a tag (for example `main`).

- [ ] **F-16 (NFR-1, ST-1, ST-2, ST-3, ST-4) [structural] — RE-CUT by Spec #3568** — the Slice A
  "no host file changed / the regenerated credits artifact is the one allowed `apps/ui` diff" claim
  is RETIRED for Slice B: the host change is the PO-authorized, probe-conditional per-document CSP
  allowance (`scheme.rs` + `capability_guard.rs`, ST-4) and the three docs; `apps/ui/` and
  `docs/THIRD_PARTY_NOTICES.md` §8 / the credits artifact stay UNCHANGED (the backend crate is
  zero-third-party-dependency), and no new command, capability or permission is added. The current
  no-change baseline is F-41.
  Steps: `git diff origin/main HEAD --stat` over `apps/tauri/src-tauri/src/applications/installed_apps/`
  and `apps/tauri/src-tauri/src/runtime/capability_guard.rs` (the ST-4 files — quote the changed
  paths; the CSP allowance only), `apps/tauri/src-tauri/capabilities/` and
  `apps/tauri/src-tauri/tauri.conf.json` (must be empty), and `apps/ui/` +
  `docs/THIRD_PARTY_NOTICES.md` (must be empty); Read `credits.generated.ts` header + its
  `CREDITS_SOURCE.docSha256` and compare with the current EOL-normalised
  `docs/THIRD_PARTY_NOTICES.md` SHA-256; run the named `cargo test --lib --locked` pins; run
  `pnpm --filter @fredo/ui test:run` (the credits staleness gate); Read
  `capabilities/installed-app-commands.json` and `tauri.conf.json` (`app.security.csp`,
  `app.security.devCsp`, `app.withGlobalTauri`).
  - EXPECTED: the only host-source diffs are the ST-4 CSP allowance + audit re-cut (`scheme.rs`,
    `capability_guard.rs`) and the three docs (`docs/SECURITY.md`,
    `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`); the `apps/ui/` diff is EMPTY and
    `docs/THIRD_PARTY_NOTICES.md` is unchanged (the credits artifact's header hash and
    `CREDITS_SOURCE.docSha256` still equal the current doc SHA-256); `pnpm --filter @fredo/ui
    test:run` is green with the credits staleness gate passing; the named pins are green
    (`exactly_one_capability_reaches_the_installed_tier`,
    `every_other_capability_matches_no_installed_label`,
    `the_host_csp_frames_only_the_fredoapp_origin`,
    `the_local_backend_adds_no_command_no_capability_no_permission`,
    `the_csp_is_the_baseline_plus_one_exact_port`); `installed-app-commands.json` is still the
    ordered 8-entry named set; both CSPs still carry the one appended
    `frame-src http://fredoapp.localhost fredoapp:`; `app.withGlobalTauri` is `false`.
  - FAIL IF: a host file outside the ST-4 set changed (e.g. a capability entry, a settings/launcher
    edit, a new command); any `apps/ui` path or `docs/THIRD_PARTY_NOTICES.md` changed; the credits
    gate is red; a guard pin fails; or a new command or capability appears.

- [ ] **F-17 (NFR-2, ST-1) [seam]** — the built bundle is measured against the zip budgets (4,096
  entries, 256 MiB total, 64 MiB per file); the addon-folder route is the primary install route if a
  cap is exceeded.
  Steps: read the posted `## Developer ST-1 — verification` comment for the measurement; run the
  absence scan (F-8) for its `SCANNED:` count.
  - EXPECTED: the ST-1 comment records the measurement of
    `third-party-apps/tscircuit-editor/editor/**` against 4,096 entries, 256 MiB total and 64 MiB per
    file with the numbers; `SCANNED` equals the package file count (at most 4,096); the package is
    served by the addon-folder route in every live row (the folder-source path applies no archive
    budget).
  - FAIL IF: the ST-1 measurement is absent or exceeds a budget with no recorded route decision; or
    the `SCANNED` count exceeds 4,096.

---

## Design pin row (pinned UI/UX direction `Honest Shell`)

- [ ] **F-18 (R-3.5, ST-2) [live] — RE-CUT by Spec #3568 (the Slice A `Honest Shell` pin direction
  and its absence copy are RETIRED)** — the honest-state copy is a COPY row over the datum (the
  UI/UX record is `N/A` + copy contract + `**Motion/chrome:** none`): in `consent_required` the host
  note's shipped sentence names the consent state and the package shell note's datum is
  `backend.state = consent_required`; in `failed` the host note carries the refusal code
  (`installed-app-backend-note-code`) and the shell note's datum is `backend.code`; no sentence from
  the Slice A absence shell survives; the shell authors no control and no motion.
  Steps: RENDERED leg — F-25 (`consent_required`) and F-33 (`failed`): `window-a11y.ps1 -TitleLike
  "tscircuit"` (bounds mode, no `-NamesOnly`) + native capture; STRUCTURAL leg — Read
  `third-party-apps/tscircuit-editor/main.js`: quote the state sentences and an executed search for
  `declares no local backend`.
  - EXPECTED: in each state the visible note text (UIA) matches its datum — the host note's shipped
    sentence in `consent_required` (`This app's local backend is not running because you have not
    allowed it. To use it, allow the local backend for this app in Settings → Third-party apps, then
    reopen this app.`), the refusal code `start_failed` in `failed`; the shell note's sentence in
    `consent_required` is a permission-not-granted sentence (never an absent-declaration or
    failed-start sentence), and in `failed` its own per-code sentence (never the consent sentence);
    `data-backend-state` is `consent_required` / `failed`; the retired sentence
    `declares no local backend` has ZERO hits in `main.js` (executed search, quote examined/hits/
    exit); the shell creates no interactive control (no `button`/`input`/`select`/`textarea`/
    `a[href]`/`tabindex`) and declares no `transition` or `animation` (Motion/chrome: none); the
    `none`/absent-key arm is UNREACHABLE for this declaring package (the host emits the `backend`
    object for a declaring document; the absent-key document is the non-declaring control, F-35).
  - FAIL IF: a state's note text does not read its datum (a `failed` note borrowing the consent
    sentence; a `consent_required` note claiming the package declares no backend); the retired
    sentence survives in `main.js` or in any reachable state's rendered text; `data-backend-state`
    is not the state's value; the host note or its code is absent; or the shell authors an
    interactive control or a transition/animation.
  - NAMED LIMITATION: a `getComputedStyle` read inside the framed `fredoapp` document is
    unreachable (the installed window's capability set excludes the bridge result channel and the
    frame is cross-origin from the host bundle) — the rendered values are UIA text/bounds + capture
    + the inline-style source read; a row claiming `getComputedStyle` is `UNVERIFIED` by the
    boundary, never a PASS.

- [ ] **F-19 (R-3.5, ST-2) [live] — RE-CUT by Spec #3568 — `SHELL-TOKENS-1`** — the honest shell
  (the `consent_required`/`failed` states) paints only from the published theme token names and
  follows the active theme at **open** in both presets; a **fresh reopen** after a preset switch
  takes the current theme. (In `running` the mounted editor paints its own Tailwind light/dark
  palette — upstream's; the Slice A claim that the shell is the only painted surface is scoped to
  the honest states.)
  Steps: STRUCTURAL — Read `main.js` for the colour expressions. RENDERED — native captures of
  `installed-tscircuit-editor` in the `consent_required` state at open in the light preset and at
  open in the dark preset (set the preset in `main` before opening; close + reopen between presets
  so each open serves the current theme); then with the app open in `consent_required`, switch the
  preset in `main` (light → dark), close and reopen the app (`installed_app_close` +
  `installed_app_open`), and capture the reopened shell.
  - EXPECTED: `main.js` writes only `var(--body-bg)`, `var(--card-bg)`, `var(--border-strong)` and
    `var(--text-primary)` expressions; zero hex, rgb, rgba, hsl or named colour literals; zero
    `colorScheme` or `matchMedia` palette branch; zero paint from `ctx.theme`; the light-open and
    dark-open captures DIFFER (a light panel over the light body in light; a dark panel over the dark
    body in dark — vision read; the token names resolve at serve time); after the preset switch, the
    reopened shell takes the current theme (its capture matches the new preset, not the stale one);
    the heading and note stay legible in both presets.
  - FAIL IF: `main.js` contains a hand-written colour value, a `colorScheme`/media-query palette
    branch, or a paint from `ctx.theme`; the two preset captures show the same colours (the token
    names did not resolve); the shell shows a stale preset at open; or a reopen does not take the
    current theme.
  - NAMED LIMITATION (live theme change without reload — #3564): the #3502 framed model has no
    host→frame theme relay — `installed_apps_push_theme` evals
    `window.__FREDO_APPLY_THEME__(…)` into the top-level host-bundle webview (`InstalledAppHost.tsx`,
    which defines no `__FREDO_APPLY_THEME__` and has no listener/postMessage), the function is
    defined only inside the framed `fredoapp` document's bootstrap (`bootstrap.js`), and
    `docs/SECURITY.md:305` records "live theme push is a no-op" as the accepted interim degradation
    until **#3564** (the host→frame relay); #3502's own suite
    (`.opencode/tests/installed-apps-host/functional.md`) already reconciles this (the framed
    document keeps its served theme). A live switch therefore does NOT re-tint the open frame; a
    reopen does. The row no longer requires the open capture to change after a switch; a live switch
    is not an F-19 failure, and the gap is routed to #3564.

- [ ] **F-20 (R-3.5, R-1.2, ST-2) [live] — RE-CUT by Spec #3568 — `SHELL-STATE-1`** — the Slice B
  state matrix: `running` mounts the editor into the host root; `consent_required` and `failed`
  render the honest no-backend state (host note + package shell note, `data-backend-state`), zero
  interactive controls in the shell, no `#root`. (The Slice A `data-backend-state="none"` state is
  retired for this declaring package — the host emits the `backend` object with `consent_required`/
  `failed`/`running`; the absent-key arm is the non-declaring control, F-35.)
  Steps: (a) `consent_required` (F-25); (b) `failed` (F-33 induction lever); (c) `running` (F-21/
  F-22): `window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly`; native capture; Read `main.js`.
  - EXPECTED: in `consent_required`/`failed` the UIA tree shows the host note and the package shell
    note as Text nodes, zero interactive controls (zero `Button`, `Edit`, `Hyperlink`, `CheckBox`,
    `ComboBox`, `RadioButton` or `ListItem` nodes in the child window), no circuit-editor UI;
    `data-backend-state` is `consent_required` / `failed`; in `running` the editor's own UI is
    mounted behind `[data-testid="tscircuit-editor-editor"]` and the host note is absent; `main.js`
    creates the wrapper `data-testid="tscircuit-editor-shell"` with the four `data-backend-state`
    values, the note `data-testid="tscircuit-editor-no-backend"` (honest states only) and the editor
    host (running only); creates no `#root`; creates no `button`, `input`, `select`, `textarea`,
    `a[href]` or `tabindex` element in the shell; duplicates none of the host-owned test ids
    `installed-app-loading`, `installed-app-failure`, `installed-app-failure-reason`,
    `installed-app-retry` or `installed-app-backend-note`.
  - FAIL IF: a state renders the wrong shell (an editor in `consent_required`/`failed`, or the
    no-backend note in `running`); the UIA tree exposes a shell interactive control or an editor UI
    node in an honest state; `data-backend-state` is absent or wrong; `main.js` creates a `#root` or
    an interactive shell element or a host-owned test id; or the shell omits the note in an honest
    state.
  - NAMED LIMITATION: `data-backend-state` is child-window DOM (unreachable) — bound structurally
    via `main.js`; the visible state text via UIA + capture, the host log and loopback HTTP.

---

## Slice B (Spec #3568) — the editor's own local backend, runtime bridge, offline flow and conditional CSP allowance

> Every case below is the Slice B QA Plan as `- [ ]` cases (same ids `F-21`..`F-42`, same order).
> **Pre-state** (`README.md`): addon folder → `<repo>/third-party-apps`; grant
> `high-risk.local-backend` on `installed-apps-consent-row[data-app-id="tscircuit-editor"]`;
> `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`. **First-green
> leg:** `tscircuit-backend-probe.ps1 -Action SelfTest` before the first live row (D12). **Data
> keys** D1..D15 are listed in the plan's `## QA Expert` → Required test data and in `README.md`.
> Row ids `F-21`..`F-42` are PROVISIONAL, reserved at the tail read (`F-20`) at the tested tip
> (G-549). Child-window JS is unreachable (named limitation): live evidence rides UIA
> (`window-a11y.ps1`), native capture (`overlay-evidence.ps1 -Action Capture`), the committed
> SendInput input route (`overlay-evidence.ps1 -Action Click/Type/Key`), the host log
> (`<env-root>/logs/dev-env-stdout.log`, current boot only; the serve-line `url` field records the
> handler-side spelling `fredoapp://localhost/...` on Windows) and loopback HTTP via the probe.

- [ ] **F-21 (R-1.1, ST-1, ST-2) [live]** — open with consent granted: the declared backend starts
  from the package on a host-chosen `127.0.0.1:<P>` with a fresh per-instance token, and the served
  document carries `backend.state = "running"`, `port`, `token`.
  Steps: pre-state (D11 addon folder; D7 grant); `installed_app_open { appId: "tscircuit-editor",
  acknowledge: true }`; read the current-boot host log; probe `-Action Listeners -ExeLike
  'tscircuit-backend.exe'`; probe `-Action Http -Port <P> -Path /api/health` (no token); close
  (`installed_app_close`) + reopen and repeat the Listeners probe.
  - EXPECTED: window `installed-tscircuit-editor` titled `tscircuit Editor`; host log
    `installed-app backend started app_id=tscircuit-editor port=<P>` + 200 `installed-app serve`
    lines for `fredoapp://localhost/tscircuit-editor/...`; `LISTENER pid=… local=127.0.0.1:<P>
    exe=…\third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe`, `LISTENERS=1`, no
    `0.0.0.0`/`::` listener; no-token `/api/health` → `HTTP=401` with
    `{"error":{"error_code":"unauthorized",…}}`; the reopen yields a NEW port and the old listener
    is gone; token shape/freshness pinned by
    `the_token_is_a_fresh_uuid_v4_simple_string_with_122_random_bits` (`local_backend.rs`); the
    document `backend` object is emitted by `scheme.rs` `config_json` (structural corroboration).
  - FAIL IF: no `LISTENER` on `127.0.0.1:<P>` or a non-loopback bind; no-token `/api/health` answers
    200 (auth absent) or not 401; the host log lacks `installed-app backend started
    app_id=tscircuit-editor`; the reopen reuses the same port or leaves the old listener; or the open
    resolves `consent_required` with the grant present.
  - NAMED LIMITATION: the token VALUE is not readable by any tester instrument (child-window JS
    unreachable; never logged) — a 200 from the access log proves the token was attached (F-24).

- [ ] **F-22 (R-1.2, ST-2, ST-3) [live]** — with the backend running, the runtime bridge is
  installed and the editor bundle is mounted into the host root.
  Steps: with F-21 running: `window-a11y.ps1 -TitleLike "tscircuit"`; native capture
  (`overlay-evidence.ps1 -Action Capture -WindowLabel installed-tscircuit-editor -Port <mcp>`); read
  the current-boot host log `installed-app serve` lines under `/tscircuit-editor/editor/`; Read
  `main.js` (bridge + mount hooks).
  - EXPECTED: the child UIA tree and capture show the editor's own UI (circuit-editor views — NOT
    the honest no-backend note and NOT the Slice A shell text); the host log carries 200
    `installed-app serve` lines under `fredoapp://localhost/tscircuit-editor/editor/` for
    `editor/main.js` and its chunks; `main.js` sets `data-backend-state="running"` on
    `[data-testid="tscircuit-editor-shell"]`, renders `[data-testid="tscircuit-editor-editor"]`,
    omits `[data-testid="tscircuit-editor-no-backend"]`, and imports `./editor/main.js` →
    `mount(ctx.root)` ONLY in the `running` state.
  - FAIL IF: the child still shows the honest shell/no-backend note (the editor never mounted); no
    `/editor/main.js` serve line; the editor UI does not render; `main.js` imports the bundle in
    `consent_required`/`failed`; or the shell text still claims the package declares no local
    backend (the UI/UX copy-contract false line for R-1.2).

- [ ] **F-23 (R-1.2, ST-1, ST-2, ST-3) [live]** — create or open a circuit design, edit its code,
  and see the live schematic and PCB previews (and the editor's other shipped views) update from
  the design.
  Steps: with the editor open (F-22): create a new design (or open one) by a SendInput click on the
  control located from the UIA bounds (`overlay-evidence.ps1 -Action Click -X <x> -Y <y>`; receipt
  `FOREGROUND_AFTER_CLICK=<hwnd> title=[tscircuit Editor]`); capture the child before the edit; edit
  the design code via `-Action Click` on the code area + `-Action Type -Text <edit>` (Unicode;
  `-Mode Vk` ALNUM fallback if Unicode typing does not reach the editor's textarea); capture after;
  probe `-Action AccessLog -DataDir <env-root>/data/installed-apps-backend-data/tscircuit-editor`.
  - EXPECTED: the schematic and PCB preview views (and the editor's other shipped views) render
    populated from the design; the code edit produces a visible change in the previews between the
    before/after captures and the code area shows the new text; `backend-access.log` carries the
    flow's `/api` request lines with status 200 (never the token); no editor error panel.
  - FAIL IF: the editor renders with empty/stale previews after an edit; the edit does not change
    the previews; no design can be created/opened; the access log carries no `/api` line for the
    flow or a non-200 for a core route; the click receipt reads `FOREGROUND_AFTER_CLICK=none` (failed
    drive, not evidence); or a preview fails to render under the shipped policy (recorded against
    R-4.2 — the live-preview AC is not narrowed).

- [ ] **F-24 (R-1.3, ST-1, ST-2) [live + seam]** — the same-origin `/api` transport rewrite carries
  the per-instance bearer token and reaches no external origin.
  Steps: live leg — probe `-Action AccessLog` (`backend-access.log` population) + `-Action Http
  -Port <P> -Path /api/health` (no token); structural leg — Read `main.js` (`window.fetch` wrapper,
  `window.__FREDO_TSCIRCUIT_BRIDGE__`, `window.TSCIRCUIT_REGISTRY_API_BASE_URL`,
  `window.TSCIRCUIT_FILESERVER_API_BASE_URL`, `window.TSCIRCUIT_REGISTRY_TOKEN`).
  - EXPECTED: every access-log line is a loopback `/api/...` request with status 200 (the backend
    requires `Authorization: Bearer $FREDO_LOCAL_BACKEND_TOKEN` on every request, so a 200 proves
    the bridge attached the token); the log carries no token string (`TOKEN_HITS=unchecked` unless a
    token is supplied); the no-token loopback request returns 401 `unauthorized`; `main.js` installs
    the bridge BEFORE importing `./editor/main.js` and rewrites BOTH the document-origin `/api` form
    (`http://fredoapp.localhost/api/...` or `fredoapp://localhost/api/...`) and relative `/api/...`
    to `http://127.0.0.1:<P>/api/...` with the bearer header (overriding any editor-supplied
    Authorization); no access-log line names an external host.
  - FAIL IF: an editor request reaches the backend without a token or is refused 401 (the bridge
    missed a form — the editor overwrites `TSCIRCUIT_REGISTRY_API_BASE_URL` to
    `window.location.origin + "/api"` on mount and its fileserver fetches send no Authorization
    header); the log carries the token; or a request reaches an external host.

- [ ] **F-25 (R-3.1, ST-2) [live]** — without the `high-risk.local-backend` consent (or after
  declining) no backend starts and the document is `consent_required`.
  Steps: consent store without `tscircuit-editor` (fresh env, or `installed_app_consent_revoke`);
  `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`; read the host log; probe
  `-Action Processes -ExeLike 'tscircuit-backend.exe'` + `-Action Listeners`; UIA/capture; close +
  reopen without granting. CONTROL: grant + open → F-21.
  - EXPECTED: the window opens; host log `installed-app backend consent required
    app_id=tscircuit-editor` and ZERO `installed-app backend started` line for the app;
    `PROCESSES=0 LISTENERS=0` for `tscircuit-backend.exe`; the child shows the honest no-backend
    state (F-33) and NO working editor; Settings → Third-party apps carries the
    `high-risk.local-backend` consent row for `tscircuit-editor`
    (`installed-apps-consent-row[data-app-id="tscircuit-editor"]`); a close + reopen without a grant
    still starts nothing; CONTROL: after grant + open the backend starts (F-21).
  - FAIL IF: a `tscircuit-backend.exe` process or listener exists without the grant; the open is
    refused or fails; the host log carries a started line; a working editor opens without the grant
    (the UI/UX copy-contract false line for R-3.1); declining then reopening starts a backend; or no
    consent row renders.

- [ ] **F-26 (R-2.1, ST-1, ST-3, ST-4) [live + structural]** — the offline editing flow: with the
  network disconnected the app still opens the editor, creates/edits a design, shows the previews
  and saves/loads locally. Machine-checkable legs (NAMED LIMITATION: the OS-level network-disconnect
  toggle is not in the tester's sandbox — G-414/G-238; D9).
  Steps: the F-23/F-28 flow; probe `-Action AccessLog`; read the current-boot host log serve lines;
  read the served `connect-src` (F-35); run the absence scan (F-34).
  - EXPECTED: the editor opens, creates/edits a design, renders the previews and saves + reloads the
    design with zero request to any external origin in the access log or host log; the document's
    `connect-src` names only `ipc:`, `http://ipc.localhost`, `http://127.0.0.1:<P>` (the editor core
    cannot reach an external host even with the network up); the scan reports `HITS: 0` with
    `SCANNED`/`EXCLUDED`; the saved design is on disk under the backend data dir (F-28).
  - FAIL IF: any access-log or serve line names an external host; the flow fails or a preview is
    empty when every request is loopback; the document policy admits an external origin; the scan
    hits a hosted/API/CDN token; or the save/load leg depends on a hosted response.
  - NAMED LIMITATION: the physical-disconnect leg is a Product Owner scope deferral (D9); the
    machine-checkable half above is the receipt.

- [ ] **F-27 (R-2.2, ST-1, ST-2) [live]** — an online-only family is answered unavailable offline
  without blocking or breaking the editor core.
  Steps: read `backend-access.log` for the editor's own family lines; where a shipped view exposes a
  family, drive it from the editor UI (SendInput click; the access log then carries the family
  line); probe `-Action Http -Port <P> -Path /api/packages/fork` (no token → 401 leg: the auth
  applies to the family too); read the posted `## Developer ST-1 — verification` record's
  family-route probe for the 503 envelope.
  - EXPECTED: every online-only family line the editor's flow hits reads 503 in the access log; the
    family answers `{"error":{"error_code":"offline_unavailable","message":"This feature needs the
    hosted tscircuit service and is unavailable offline."}}` per the ST-1 route record (or the
    empty-list shape where the editor tolerates it); an unknown route → 404 `not_found`;
    `/api/health` → 200; the editor stays usable (the UI renders, no blocking error panel, a
    subsequent create/edit/save still completes); no online-only feature renders a working-looking
    result (the UI/UX copy-contract false line for R-2.2).
  - FAIL IF: a family line reads 200/500; a core route returns 503; the editor blocks on the offline
    answer; the ST-1 record lacks the family probe; the unknown-route shape is missing; or an
    online-only surface shows a working-looking result.

- [ ] **F-28 (R-2.3, ST-1) [live]** — a saved design persists under `FREDO_LOCAL_BACKEND_DATA_DIR`
  and reloads after close + reopen.
  Steps: save a design in the editor (F-23); probe `-Action DesignFile -DataDir
  <env-root>/data/installed-apps-backend-data/tscircuit-editor` (and with `-DesignId <id>`);
  `installed_app_close` + `installed_app_open` (consent granted); load the design in the editor;
  read UIA/capture + access log.
  - EXPECTED: `designs/<designId>.json` exists under
    `<env-root>/data/installed-apps-backend-data/tscircuit-editor/` with `version` 1, the id, the
    name, the files map carrying the edited text, and an rfc3339 `updatedAt`; after close + reopen
    the editor lists/loads the design and the code + previews show the saved content; the reopen
    serves a fresh document and starts a new backend instance (new port).
  - FAIL IF: no design file on disk (or written outside the data dir); the file lacks the edited
    text; the design is not listed/loaded after reopen; or the save is lost across the reopen.

- [ ] **F-29 (R-3.2, ST-1) [live]** — closing the editor stops the backend process tree: no orphan
  survives.
  Steps: with the backend running (F-21, `LISTENERS=1`), `installed_app_close { appId:
  "tscircuit-editor" }`; probe `-Action Processes -ExeLike 'tscircuit-backend.exe'` + `-Action
  Listeners` + `-Action Http -Port <P> -Path /api/health` (`HTTP=connect-failed`); repeat with
  `installed_app_disable` and `installed_app_remove`; read the host log `installed-app backend
  stopped app_id=tscircuit-editor`.
  - EXPECTED: after each lever `PROCESSES=0 LISTENERS=0` for `tscircuit-backend.exe`, the port
    refuses connections, the host log carries the stop line (`installed-app backend stopped
    app_id=tscircuit-editor`); no orphan pid survives; the title-bar close button is not drivable
    with the committed tool set (disclosed) — its `Destroyed` hook is pinned by
    `the_destroyed_hook_stops_the_local_backend_on_the_built_window` (`window.rs`).
  - FAIL IF: a `tscircuit-backend.exe` process or its listener survives any lever; the port still
    answers; or the host log has no stop line.

- [ ] **F-30 (R-3.2, ST-1) [live]** — Fredo exit leaves no backend behind.
  Steps: with the backend running (F-21), invoke the app's own exit path (`quit_app` from `main`,
  the same `quit()` the tray Quit item dispatches); read the host log + probe `-Action Processes`/
  `-Action Listeners`.
  - EXPECTED: host log `installed-app backend stopped on exit app_id=tscircuit-editor`;
    `PROCESSES=0 LISTENERS=0` for `tscircuit-backend.exe`; the port refuses connections; `fredo.exe`
    exits.
  - FAIL IF: the backend process or listener survives the exit; or no stopped-on-exit line appears.

- [ ] **F-31 (R-3.3, ST-1, ST-2) [live]** — revoking consent while the editor is open stops the
  backend and reloads the window into the honest `consent_required` state.
  Steps: with the editor running (F-21), revoke `high-risk.local-backend` through the Settings
  control `installed-apps-consent-revoke[data-app-id="tscircuit-editor"]` (or
  `installed_app_consent_revoke`); read the host log; probe Processes/Listeners; UIA/capture of the
  reloaded child.
  - EXPECTED: `PROCESSES=0 LISTENERS=0` for `tscircuit-backend.exe`; the live window reloads (new
    document) into the honest no-backend state (host note + package shell note,
    `data-backend-state="consent_required"`, no editor mounted); a later open without a grant
    resolves `consent_required` and starts nothing; a fresh grant + close + open starts a new
    instance (new port).
  - FAIL IF: a backend survives the revoke; the reloaded window still shows the editor; the reloaded
    child is blank or failed instead of the honest state; or a re-grant does not start a backend.

- [ ] **F-32 (R-3.4, ST-1, ST-2) [live]** — close and reopen with consent granted restores the
  editor and the locally saved designs.
  Steps: after F-28 (a saved design) + F-29 close, reopen `installed_app_open { appId:
  "tscircuit-editor", acknowledge: true }`; read the host log + probe; UIA/capture; load the saved
  design.
  - EXPECTED: the reopened window mounts the editor (F-22) on a fresh backend instance (new port,
    `LISTENERS=1`); the locally saved design is listed/loadable and renders its code + previews; the
    host log carries a new `installed-app backend started` line and fresh serve lines.
  - FAIL IF: the reopened window shows the no-backend state or an empty editor; the saved design is
    absent; or the backend is not restarted.

- [ ] **F-33 (R-3.5, ST-1, ST-2) [live]** — the honest no-backend state, a COPY row over the datum
  (the UI/UX record's states).
  Steps: (a) `consent_required` via F-25; (b) `failed` via the induction lever (D10) — a scratch
  copy `.opencode/tmp/3568/scratch-addon/tscircuit-editor/` with `backend/tscircuit-backend.exe`
  replaced by the local-backend fixture generator's exit-early stub (committed producer
  `.opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs`), addon folder pointed
  at the scratch root, grant + open; restore the addon folder to `<repo>/third-party-apps`
  afterwards. Read UIA (`window-a11y.ps1 -TitleLike "tscircuit"`), native capture, host log; run an
  executed search over `main.js` for the retired sentence.
  - EXPECTED: in `consent_required` the child shows the host note's shipped sentence
    (`installed-app-backend-note`, `role="status"`, `aria-live="polite"`: `This app's local backend
    is not running because you have not allowed it. To use it, allow the local backend for this app
    in Settings → Third-party apps, then reopen this app.`) and the package shell's own note whose
    datum is `backend.state = consent_required` (permission not granted — not an absent declaration,
    not a failed start); in `failed` the host note carries the refusal code
    (`installed-app-backend-note-code`: `start_failed`) and the shell note's datum is `backend.code`
    (its own honest sentence, never borrowing the consent sentence); `data-backend-state` is
    `consent_required` / `failed`; no editor UI mounts; no working/running/ready claim; host log
    `installed-app backend failed app_id=tscircuit-editor code=start_failed` (b) / `installed-app
    backend consent required` (a); `PROCESSES=0 LISTENERS=0`; the app window stays open and usable;
    the retired sentence `declares no local backend` has ZERO hits in `main.js` (executed search,
    quote examined/hits/exit); the `none`/absent-key arm is UNREACHABLE for this declaring package
    (the host emits the `backend` object with `consent_required`/`failed`/`running`; the absent-key
    document is the non-declaring control, F-35).
  - FAIL IF: the failed state shows a working editor or a blank child; the host note or package note
    is missing; the note's text does not read its own datum (a `failed` note borrowing the consent
    sentence, or a `consent_required` note claiming the package declares no backend); `declares no
    local backend` survives in `main.js` or any reachable state's rendered text; the code is absent
    or a different code; or the window fails to open.

- [ ] **F-34 (R-5.1, ST-1, ST-3, ST-4) [live + structural]** — no external network request while the
  editor is open with a running backend.
  Steps: probe `-Action AccessLog`; read the current-boot host log serve lines; write
  `.opencode/tmp/3568/tokens.txt` with the Slice A token set (`googletagmanager.com`,
  `client.crisp.chat`, `crisp.chat`, `fonts.googleapis.com`, `fonts.gstatic.com`,
  `jscdn.tscircuit.com`, `cdn.jsdelivr.net`, `unpkg.com`, `api.tscircuit.com`, `ingest.sentry.io`,
  `sentry.io`, `app.posthog.com`, `posthog.com`, `gtag(`, `posthog.init`, `Sentry.init`); run the
  absence scan `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens
  .opencode/tmp/3568/tokens.txt` through `run-exitcode.ps1`; quote `SCANNED`/`EXCLUDED`/`HITS`/
  `EXITCODE`; read the served policy `connect-src` (F-35).
  - EXPECTED: every `backend-access.log` line is a loopback `/api` request (`ACCESS_EXTERNAL=0`,
    `ACCESS_NON_API=0`); every host serve line names `fredoapp://localhost/tscircuit-editor/...`;
    the absence scan reports `HITS: 0`, `EXITCODE=0` with `SCANNED`/`EXCLUDED` counts; the document
    `connect-src` names only `ipc:`, `http://ipc.localhost`, `http://127.0.0.1:<P>`.
  - FAIL IF: any access-log or serve line names an external host; the scan reports a hit; or the
    policy admits an external origin.

- [ ] **F-35 (R-4.1, ST-4) [structural]** — the baseline `INSTALLED_APP_CSP` is byte-identical for
  every non-declaring / non-running document, and the port-bearing policy reaches every `Route::App`
  response of the running app id (not only its entry document).
  Steps: Read `INSTALLED_APP_CSP` and `installed_app_csp_for(None)` (`scheme.rs`); run the named
  `cargo test --lib` pins (`the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched`,
  `installed_app_csp_for_none_is_the_constant_and_some_adds_only_the_exact_port`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_csp_audit_passes_the_shipped_policy_and_reddens_on_each_widening`); read `request_csp`
  selection (`Route::App { id }` with `running_port(&id) == Some(port)`); live corroboration: with
  `tscircuit-editor` running, open the non-declaring control app `qa3504-control` (committed
  producer `.opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs`) and read its
  mirror `keys=none` + no backend key.
  - EXPECTED: `INSTALLED_APP_CSP` is the 8-directive baseline (`default-src 'none'; script-src
    'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:;
    connect-src ipc: http://ipc.localhost; base-uri 'none'; form-action 'none'`);
    `installed_app_csp_for(None)` == `INSTALLED_APP_CSP` byte-for-byte;
    `audit_installed_csp(INSTALLED_APP_CSP)` == `[]`; the pins are green; `request_csp` reaches the
    `Some(port)` arm ONLY for the running app's own `Route::App` (every `Route::App` response of the
    running app id — entry document, module, chunks, eval-worker script — gets the port-bearing
    policy; non-declaring app, another app, no running backend, bootstrap, beacon → `None`); the
    control app's document carries no backend key and the baseline policy.
  - FAIL IF: the baseline differs by a byte; `installed_app_csp_for(None)` is not the constant; a
    non-declaring/non-running/bootstrap/beacon route gets a port-bearing policy; a pin is red or
    deleted; the control reads a backend key; or the port policy reaches only the entry document
    while another served file of the running app keeps the baseline (the UI/UX copy-contract false
    line for R-4.1).

- [ ] **F-36 (R-4.2, ST-4) [structural]** — the conditional allowance, branch A (the ST-4 probe
  proved the shipped policy refuses the circuit-evaluation path): the port-bearing policy adds ONLY
  `'unsafe-eval'` to `script-src` (plus `'wasm-unsafe-eval'` ONLY if the probe's reading (ii) proves
  a core path needs it), 8 directives in order, every other directive unchanged.
  Steps: read the posted `## Developer ST-4 — verification` comment (the probe reading: (i) did
  baseline `script-src 'self'` refuse the circuit-evaluation path, (ii) is `'wasm-unsafe-eval'`
  needed, (iii) is any `/api` dynamic ESM module requested); IF reading (i) is a refusal, read the
  shipped `installed_app_csp_for(Some(port))` string (`scheme.rs`) and quote it; read the docs row
  F-38.
  - EXPECTED: the ST-4 probe record is present with all three readings; reading (i) is a refusal and
    the `Some(port)` policy is `default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'self'
    'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc:
    http://ipc.localhost http://127.0.0.1:<port>; base-uri 'none'; form-action 'none'` (with
    `'wasm-unsafe-eval'` appended to `script-src` ONLY IF reading (ii) says a core path needs it), 8
    directives in order, every other directive unchanged; the branch B row F-37 is the control (its
    expected value is the opposite and must NOT hold).
  - FAIL IF: the ST-4 probe record is absent or lacks a reading; reading (i) is a refusal and the
    allowance is absent (or present in a directive other than `script-src`); `'wasm-unsafe-eval'`
    appears without reading (ii) proving it; any directive other than `script-src`/`connect-src`
    changed, or the directive count/order moved; or `'unsafe-inline'` is added to `script-src`.

- [ ] **F-37 (R-4.2, ST-4) [structural]** — the conditional allowance, branch B (the ST-4 probe
  proved no allowance is needed): no allowance is added — the `Some(port)` policy is the baseline
  with only `connect-src` gaining `http://127.0.0.1:<port>`, and the probe receipt is the
  deliverable.
  Steps: read the posted `## Developer ST-4 — verification` comment; IF reading (i) is NOT a
  refusal, read `installed_app_csp_for(Some(port))` and quote it; confirm no policy/audit/doc change
  was made for the allowance.
  - EXPECTED: the ST-4 probe record is present with all three readings; reading (i) is NOT a refusal
    and the `Some(port)` policy is `default-src 'none'; script-src 'self'; style-src 'self'
    'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc:
    http://ipc.localhost http://127.0.0.1:<port>; base-uri 'none'; form-action 'none'` (no
    `'unsafe-eval'`, no `'wasm-unsafe-eval'`); the branch A row F-36 is the control (its expected
    value is the opposite and must NOT hold).
  - FAIL IF: the ST-4 probe record is absent or lacks a reading; reading (i) is NOT a refusal and
    `'unsafe-eval'` (or `'wasm-unsafe-eval'`) is present in the port policy; or a policy/audit change
    was made with no probe refusal recorded.

- [ ] **F-38 (R-4.2, ST-4) [structural]** — the docs are updated in the same change as the policy:
  the conditional allowance is stated, the scope is re-cut to every `Route::App` response of the
  running app id (never "only the declaring app's own entry document"), and the falsified "only
  `connect-src` changed / no other directive is touched" sentences are rewritten (G-555), never
  annotated.
  Steps: Read `docs/SECURITY.md` (the port-policy sentences, e.g. 267 and 231),
  `docs/authoring-applications.md` (621-627), `docs/ARCHITECTURE.md` (287, 1652, 1678); run an
  executed search over the three docs for the falsified sentences (`only \`connect-src\` changed`,
  `no other directive is touched`, `no other directive changes`, `own entry document`) and quote
  examined/excluded/hits + exit; quote the retained baseline claims.
  - EXPECTED: the three docs state the conditional allowance (present iff the probe proved a
    refusal), state the scope as every `Route::App` response for the running app id (entry document,
    module, chunks, eval-worker script), and no longer claim "only `connect-src` changed" / "no
    other directive is touched" / "own entry document" (executed search: zero hits for the falsified
    sentences in the three docs); the retained baseline claims (`INSTALLED_APP_CSP` stays
    byte-identical for every other document; exact port, never `:*`, never a second origin) stay;
    the docs are changed in the same commit as any policy change (`git diff origin/main HEAD --stat
    -- docs/` names them).
  - FAIL IF: the docs still carry the falsified "only `connect-src` changed" claim or the "own entry
    document" scope; the conditional allowance is unstated; a retained baseline claim was removed;
    or the docs were not updated with the policy change.

- [ ] **F-39 (R-4.3, ST-4) [structural]** — `audit_installed_csp_with_port` passes the port policy
  and reddens on each mutation with a named violation.
  Steps: run the re-cut `cargo test --lib` pins
  (`audit_installed_csp_with_port_passes_the_port_policy_and_reddens_on_each_departure`,
  `the_csp_is_the_baseline_plus_one_exact_port`); quote the assertions and the violation names.
  - EXPECTED: `audit_installed_csp_with_port(port_policy, port)` returns `[]`; each mutated fixture
    returns a NON-EMPTY violation naming the departure: wildcard port; second origin; widened
    `default-src`; `'unsafe-eval'` on the baseline policy (`audit_installed_csp`, test-local,
    unchanged); reordered directives; `'unsafe-inline'` in the port policy's `script-src`;
    `'unsafe-eval'` in a non-script directive (`default-src`/`connect-src`); `'wasm-unsafe-eval'` in
    the port policy when that arm is not enabled; the violation names `script-src must be 'self'
    with only the allowance 'unsafe-eval', found {script}` and `the CSP carries 'unsafe-eval'
    outside script-src`; the existing names (wildcard port / second origin / `default-src` must be
    `'none'` / missing the exact loopback origin / directive order moved) are kept.
  - FAIL IF: any mutated fixture returns empty; the port policy returns a violation; a violation
    name is missing or the script-src rule still demands exactly `'self'`; or a reddening control
    was dropped without a replacement.

- [ ] **F-40 (R-4.3, ST-4) [structural]** — the re-cut guard and test pins are green with their
  reddening controls.
  Steps: run `cargo test --lib` (via `cargo-isolated.ps1`) for `installed_apps` and
  `capability_guard`; quote the pass counts and the named tests.
  - EXPECTED: `installed_app_csp_for_none_is_the_constant_and_some_adds_only_the_exact_port`
    (re-cut), `audit_installed_csp_with_port_passes_the_port_policy_and_reddens_on_each_departure`
    (re-cut), `the_csp_is_the_baseline_plus_one_exact_port` (`capability_guard.rs`, re-cut) and the
    test-local `audit_installed_csp` (baseline, unchanged) are green with their reddening controls;
    the baseline constant pin is green.
  - FAIL IF: any named pin is red, deleted, or re-cut without a replacement assertion and a
    reddening control; or the baseline audit changed.

- [ ] **F-41 (NFR-1, ST-1, ST-4) [structural]** — the backend crate is zero-third-party-dependency;
  no notices/credits/`apps/ui` drift; no new host command, capability, permission or event.
  Steps: Read `scripts/tscircuit-app/backend/Cargo.toml` (no `[dependencies]`); `git diff origin/main
  HEAD --stat -- apps/ui docs/THIRD_PARTY_NOTICES.md apps/tauri/src-tauri/tauri.conf.json
  apps/tauri/src-tauri/capabilities` (empty); Read `capabilities/installed-app-commands.json` (the
  ordered 8-entry named set, unchanged); run the pins
  (`the_local_backend_adds_no_command_no_capability_no_permission`,
  `exactly_one_capability_reaches_the_installed_tier`,
  `the_host_csp_frames_only_the_fredoapp_origin`); `pnpm --filter @fredo/ui test:run` (the credits
  staleness gate green).
  - EXPECTED: `Cargo.toml` declares zero third-party dependencies (std-only); the diff over
    `apps/ui/`, `docs/THIRD_PARTY_NOTICES.md`, `tauri.conf.json` and `capabilities/` is empty;
    `NOTICE` unchanged; `installed-app-commands.json` is the ordered 8-entry named set with
    `windows: ["installed-*"]` and no `webviews`/`remote`; the pins are green; the UI suite (credits
    gate) is green; both CSPs in `tauri.conf.json` still carry the one appended `frame-src
    http://fredoapp.localhost fredoapp:`, `withGlobalTauri` false.
  - FAIL IF: a third-party dependency is added (and a notice/credits change follows); any `apps/ui`
    or `docs/THIRD_PARTY_NOTICES.md` path changed; a new command/capability/permission appears;
    `tauri.conf.json` or the installed capability changes; or the credits gate is red.

- [ ] **F-42 (NFR-2, ST-1, ST-2, ST-3) [structural]** — provenance/notices stay in step and the
  regenerated bundle is measured.
  Steps: Read `provenance.json` (records the backend build script
  `scripts/tscircuit-app/build-backend.ps1` + source root `scripts/tscircuit-app/backend/`); Read
  `NOTICE` (unchanged — the crate adds no dependency); list
  `third-party-apps/tscircuit-editor/editor/` and Read `editor/main.js` (still exports `mount`);
  run the absence scan (F-34); read the posted `## Developer ST-1 — verification` and `## Developer
  ST-3 — verification` records for the bundle measurement against 4,096 entries / 256 MiB / 64 MiB
  per file and the 40-hex upstream commit equality across the build script, `provenance.json`,
  `NOTICE`, §8 and the ST-1 record.
  - EXPECTED: `provenance.json` names the backend build script and source root, the upstream
    repository and the 40-hex commit; `NOTICE` is unchanged; `editor/main.js` exists and exports
    `mount`; the absence scan is `HITS: 0`; the bundle measurement is recorded within 4,096 entries
    / 256 MiB total / 64 MiB per file (or the addon-folder route is the recorded primary route); the
    40-hex upstream commit is one value across the five places.
  - FAIL IF: `provenance.json` omits the backend build script or source root; `NOTICE` changed with
    no new dependency; `editor/main.js` does not export `mount`; the scan hits; a budget is exceeded
    with no recorded route decision; or the 40-hex commit differs between any two places.

---

## Slice 1 (Spec #3507) — the read observe/preview surface + the editor's app-bound mode

> Every case below is the Slice 1 QA Plan as `- [ ]` cases (same ids `F-43`..`F-62`, same order).
> **Pre-state** (`README.md`): addon folder → `<repo>/third-party-apps` (the **primary install
> route** — the round-2 re-cut asserts the catalogue on this pre-state, with the zip-install route
> as the unchanged control); grant `high-risk.local-backend`; `installed_app_open { appId:
> "tscircuit-editor", acknowledge: true }` → `"opened"`; probe `-Action SelfTest` first-green.
> **Companion bound** to `installed-tscircuit-editor` (`addressee.source === 'binding'`). **Live
> receipt:** the `companion.injection` span (`telemetry_spans`, `span_name = 'companion.injection'`)
> produced by the bound companion turn (env live before the turn; never app boot, never `fredo
> emit`). **Harness:** `node
> .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs` (`--selftest`
> first-green). Row ids `F-43`..`F-62` are PROVISIONAL, reserved at the tail read (`F-42`) at the
> tested tip (G-549). Child-window JS is unreachable (named limitation): read the editor with
> `window-a11y.ps1` + `overlay-evidence.ps1 -Action Capture`; read the backend with
> `scripts/tscircuit-backend-probe.ps1`.
>
> **Round-2 re-cut (Fix Plan round 2, ST-4/ST-5/ST-1/ST-3; G-555 — rewritten in place, not
> annotated beside the superseded sentence):** `F-43`/`F-44`/`S-18` now assert the catalogue on the
> **addon-folder** pre-state (the host read resolves the ONE published declaration source via
> `addon_source::read_published_declaration` — ST-4; the zip-install route is the unchanged
> control); `F-52`/`F-54`/`F-53`/`E-31` assert the **act-leg** correlation window
> `BEACON_RUN_TIMEOUT_MS = 6_000` ms (the read leg's `BEACON_TIMEOUT_MS = 2_000` is unchanged — ST-5)
> and require the tester to quote the dispatch→beacon elapsed time; `F-53`/`F-62`/`E-32` bind the
> bridge error wiring (`RunFrame`'s `onRunCompleted` → `previewStatus`/`previewError` — ST-1) by
> structural pins because the seam harness never executes the real bridge; `F-57`/`F-61`/`R-21`/
> `R-22` are re-cut from "zero host diff" to the **deliberate two-file host change set**
> (`applications/installed_apps/order_actions.rs` + `applications/installed_apps/beacon.rs`); `F-59`/
> `F-60` assert the re-cut doc/README sentences; `E-24`/`E-26`/`E-30` carry their named reachability
> annotations (no AC narrowed).
>
> **Slice 2A re-cut (Spec #3581; G-555 — rewritten in place, not annotated beside the superseded
> sentence):** on that slice `F-5`/`F-43`/`F-44` read the then-six-row order surface (two preserved
> read rows + the four editing rows, all app-local; `orderActionCount: 6`, no
> `tscircuit.export.manufacture`) — SUPERSEDED by the Slice 2B-2 re-cut below (seven rows, the
> declared export row and arm);
> `F-46`/`F-51` include the `design.saved`/`design.savedCount` context entries and the extended
> harness cases (the stub bridge was then v2; the undeclared-id example was then
> `tscircuit.export.manufacture` — SUPERSEDED by the Slice 2B-2 re-cut: stub v3, control
> `tscircuit.board.fabricate`);
> `F-55` uses an undeclared request/id that is STILL undeclared; `F-57` reads the Slice 2A
> boundary (empty `apps/tauri/**` / `apps/opencode-plugin/**`, `apps/ui/**` exactly the two gate
> source files + two QA-owned suites, capabilities/CSP unchanged); `F-58` covers the editing
> actions' offline receipt too; `F-59`/`F-60`/`F-61` assert the re-cut docs/README and the Moved
> Slice 2B export expectations; `F-62` binds the bridge **v2** contract (write/undo half, no
> export). New Slice 2A rows `F-63`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`,
> `F-DOC-1`..`F-DOC-4` and the three perceptual a11y rows are in the Slice 2A section at the end of
> this file (PROVISIONAL ids reserved at the tail read `F-62`, G-549).

- [ ] **F-43 (R-1.1, R-1.3, ST-1) [structural + live] — RE-CUT by the round-2 Fix Plan (ST-4),
  RE-CUT by Spec #3581 (Slice 2A), RE-CUT by Spec #3587 (Slice 2B-2)** — the manifest declares the
  SEVEN rows, and the installed-agent reply's `orders` key carries all seven on the
  **addon-folder** pre-state (the primary install route).
  Steps: Read `third-party-apps/tscircuit-editor/fredo-app.json`; read the `orders` source
  (`beacon.rs:1352-1435`), the host read `read_installed_order_actions` (`order_actions.rs`) and
  the ONE published-declaration reader it delegates to (`addon_source::read_published_declaration`,
  `addon_source.rs:323-329`); on the **addon-folder** pre-state (README: addon folder →
  `<repo>/third-party-apps`), bind the companion to `installed-tscircuit-editor`, run a bound turn,
  and read the installed-agent reply's `orders` key (the reply surface / the reply captured on
  `main`) and that turn's `companion.injection` row (`span_name = 'companion.injection'`). CONTROL
  (unchanged): the zip-install route (canonical `installed-apps/<id>/manifest.json`) reads the same
  rows. Harness case `manifest-rows` asserts the same seven-row set (F-63).
  - EXPECTED: `manifestVersion: 4`; `capabilities.version: 1`; `capabilities.localBackend.entry`
    `backend/tscircuit-backend.exe` unchanged; `capabilities.orderActions` is EXACTLY 7 rows in
    declaration order: the two preserved read rows — `tscircuit.design.read` (label
    `Read the design`, risk `read`, `undoable: false`, `args: []`) and `tscircuit.preview.run`
    (label `Run preview`, risk `read`, `undoable: false`, `args: []`), byte-identical — then the
    four editing rows (`tscircuit.design.create` label `Create design`, risk `changing`, undoable
    `true`, args `name` optional + `code` optional; `tscircuit.code.edit` label `Edit circuit code`,
    risk `changing`, undoable `true`, args `code` required; `tscircuit.design.save` label
    `Save design`, risk `changing`, undoable `false`, consequence `Replaces a previously saved copy
    of this design.`, args `name` optional; `tscircuit.design.load` label `Load design`, risk
    `destructive`, undoable `false`, consequence `Replaces the design currently open; unsaved
    changes are lost.`, args `designId` required), byte-identical — then the seventh row
    `tscircuit.export.manufacture` (label `Export fabrication files`, risk `changing`, undoable
    `false`, consequence `Writes files locally through the editor's local backend; not removed by
    undo; local only, no hosted ordering.`, args `format` optional string, app-local); every row
    is app-local (no `hostAction`); **on the addon-folder route** the installed-agent reply's
    `orders` key carries the 7 rows and the bound turn's `companion.injection` reads
    `orderActionCount: 7`, `orderSurfaceScope: 'host'`, `orderSurfaceDigest` non-empty and
    **≠ `15202279b28c9e`** (the zero-catalogue digest); CONTROL: the zip-install route reads the
    same `7` rows / `orderActionCount: 7` / `'host'` / non-empty digest ≠ `15202279b28c9e` — **both
    routes are expected green**. Receipt: committed `fredo-app.json` + the reply `orders` and the
    span read in the posted `## Tests Runs` verdict.
  - FAIL IF: a row is missing/extra; any id/label/description/risk/undoable/consequence/args
    differs; a `hostAction` appears; a read row gains a `consequence`; `localBackend` changed; the
    addon-folder reply omits the `orders` key or its span reads `orderActionCount: 0` /
    `orderSurfaceScope: 'otherWebview'` / digest `15202279b28c9e`; or the zip-install control
    regresses. Defect world: the manifest still has only the six rows (count 6) or the old two read
    rows (count 2). Control: `tscircuit.board.fabricate` (an id the editor does not declare) is
    refused (F-55).

- [ ] **F-44 (R-1.3, R-5.4, ST-1) [live] — RE-CUT by the round-2 Fix Plan (ST-4), RE-CUT by
  Spec #3581 (Slice 2A), RE-CUT by Spec #3587 (Slice 2B-2)** — the catalogue carries exactly the
  SEVEN declared rows at host scope on the **addon-folder** pre-state (the primary install route).
  Steps: addon folder → `<repo>/third-party-apps`; bind the companion to the editor; run a bound
  turn; query `telemetry_spans` for the `companion.injection` row of that turn
  (`span_name = 'companion.injection'`). CONTROL (unchanged): repeat on the zip-install route.
  CONTROL: a turn outside the editor reads `orderActionCount: 0` (F-48).
  - EXPECTED: on the addon-folder route `orderActionCount: 7`; `orderSurfaceDigest` non-empty and
    not `EMPTY_ORDER_SURFACE_DIGEST` (`15202279b28c9e`); `orderSurfaceScope: 'host'`. CONTROL: the
    zip-install route reads the same `7` / `'host'` / non-empty digest ≠ `15202279b28c9e`.
  - FAIL IF: `orderActionCount` is 0, 2, 6 or any value other than 7; `orderSurfaceScope` is not
    `'host'` (the round-1 defect read `otherWebview`); or the digest is empty or `15202279b28c9e`.
    Defect world: the manifest has no rows (count 0), only the two read rows (count 2) or only the
    six pre-Spec-#3587 rows (count 6), or the catalogue is not visible at host scope. Control: a
    turn outside the editor has `orderActionCount: 0` (F-48).

- [ ] **F-45 (R-1.2, ST-2) [live]** — the bound turn carries the editor's app-mode `system` message
  (prompt + context) after the global persona and before the user message, alongside the catalogue.
  Steps: bind/teleport the companion to `installed-tscircuit-editor`; read the `companion.injection`
  span of the bound turn; read `TSCIRCUIT_APP_MODE_PROMPT` in `main.js` and compute its UTF-8 byte
  length (`node -e "console.log(Buffer.byteLength(require('fs').readFileSync(...)))"` or PowerShell
  `[Text.Encoding]::UTF8.GetByteCount`).
  - EXPECTED: the shipped header `APP MODE (tscircuit Editor / tscircuit-editor):` with `PROMPT:`
    and `CONTEXT:` (when a context exists) in the shipped slot order after the persona and before
    the user message, alongside the catalogue; `appModePromptBytes` equals the UTF-8 byte length of
    `TSCIRCUIT_APP_MODE_PROMPT` (>0, ≤4096); `appModeContextBytes` >0 and ≤8192;
    `appModeContextDigest` non-empty; `appModeContextOmitted` false.
  - FAIL IF: `appModePromptBytes` is 0 (global-persona-only defect world) or differs from the
    prompt literal's byte length; `appModeContextBytes` is 0 or >8192; the digest is empty; or
    `appModeContextOmitted` is true. The slot order is the shipped `companionDispatch.ts` order
    (unchanged — F-56). Control: a turn outside the editor has `appModePromptBytes: 0` (F-48).

- [ ] **F-46 (R-1.2, ST-3a) [live + seam] — RE-CUT by Spec #3581 (Slice 2A)** — the app-mode
  context carries the editor's live state entries plus the saved-design entries and self-bounds.
  Steps: LIVE — read the bound turn's `companion.injection` span. SEAM — run the harness
  (`fixtures/tscircuit-order-handler.mjs`), which calls `window.__FREDO_APP_MODE__.context()` with
  stub v3 bridges (cases `context-entries`, `context-caps`, `context-saved-caps`).
  - EXPECTED: live: `appModeContextBytes` >0 and ≤8192, `appModeContextDigest` non-empty,
    `appModeContextOmitted` false. Seam: `context()` returns `{ version: 1, appId:
    'tscircuit-editor', entries }` with `entries` an array of `{key, value}` string pairs whose keys
    are exactly `design.name`, `design.mainFile`, `design.fileCount`, `design.files`,
    `design.code`, `preview.status`, `design.saved`, `design.savedCount` (plus
    `design.codeTruncated: 'true'` iff `design.code` was cut and `preview.error` only when
    `preview.status === 'error'`); `design.saved` is the comma-joined `savedDesigns[].designId`
    ascending (`alpha,beta` for the fixture's two saved designs) and `design.savedCount` is the
    decimal count (`2`); `design.saved` is emitted after `preview.error` and before
    `design.files`; caps: `design.code` ≤4096 UTF-8 bytes on a code-point boundary,
    `design.files` ≤512 chars and omitted when longer, `design.saved` ≤512 chars and omitted when
    longer (with `design.savedCount` still the full decimal count), `preview.error` ≤512 bytes,
    `design.name` ≤128 chars, `design.mainFile` ≤256 chars; `context()` returns `null` when the
    bridge is absent (prompt-only).
  - FAIL IF: a key is missing or extra; `design.saved` is unsorted or present when >512 chars or
    absent when ≤512 chars; `design.savedCount` is not the decimal count; `design.code` exceeds
    4096 bytes or `design.codeTruncated` is absent when cut; `design.files` is present when >512
    chars; `context()` is non-null with no bridge; or the live span shows `appModeContextBytes` 0
    or >8192. NAMED LIMITATION: the span carries bytes/digest only — the entries are asserted on
    the seam leg (G-404).

- [ ] **F-47 (R-1.3, ST-1, ST-2) [live]** — the next bound turn's app-mode context reflects the
  fresh state (the provider is invoked per installed-agent report, never cached).
  Steps: bound turn 1 → read the span digest D1; edit the code in the editor
  (`overlay-evidence.ps1 -Action Click` + `-Action Type`) or let the preview re-render; bound turn 2
  → read the span digest D2.
  - EXPECTED: D2 ≠ D1 after a real state change; turn 2's `appModeContextBytes` >0 and ≤8192; the
    reporter reads `window.__FREDO_APP_MODE__` on every report (`agent_seam.js` — structural
    corroboration).
  - FAIL IF: D2 === D1 after a real state change (the context was cached — the defect world).
    Control: two back-to-back turns with no state change keep the same digest (no spurious churn).

- [ ] **F-48 (R-1.4, ST-2) [live]** — the app-mode is cleared on unbind, binding loss or return
  home.
  Steps: bound turn (F-45 control); then each lever once — explicit unbind; return home; close the
  editor window while bound (binding loss); read the next companion turn's `companion.injection`
  row.
  - EXPECTED: the next turn's `appModePromptBytes: 0`, `appModeContextBytes: 0`,
    `appModeContextDigest: ''`, `appModeContextOmitted: false`; no tscircuit token in the turn; the
    turn is the global persona only.
  - FAIL IF: `appModePromptBytes` >0 or a tscircuit token remains on the post-unbind turn. Control:
    the same companion bound again carries the app-mode again (F-45).

- [ ] **F-49 (R-2.1, ST-2) [live]** — `tscircuit.design.read` runs granted, unconfirmed, and changes
  nothing.
  Steps: companion bound → ask to read the design → the `order` skill selects
  `tscircuit.design.read` → read the companion settle text on `main` (`tauri_webview_dom_snapshot`),
  the reply `outcomes`, `backend-access.log` (probe `-Action AccessLog`), and the `probe -Action
  DesignFile` content before/after; then a next bound turn → read its `companion.injection` span.
  - EXPECTED: no confirmation dialog and no grant minted/consumed; settle sentence
    `Done - Read the design in tscircuit Editor`; outcome `{status:'unchanged'}` with no `detail`;
    record entry status `unchanged`; no design/persisted-state change (`backend-access.log` carries
    no `/api/files/*` write line for the run; `designs/default.json` byte-identical before/after);
    the next bound turn's `companion.injection` carries the fresh app-mode context
    (`appModeContextBytes` >0, digest of the current design state).
  - FAIL IF: a confirmation dialog or grant appears for the read; the settle sentence names another
    action/app or is absent; the outcome is `performed`/`failed`/`refused` for a design with files;
    a design/persisted write occurs; or the companion claims a design change.
  - NAMED LIMITATION (disclosed, R-2.3): the installed carrier's outcome carries only
    `status`/`detail` and `applyInstalledOutcomes` drops detail for a performed/unchanged step
    (`attemptedEntry(step,'granted',outcome.status,'')`), so the read's content is NOT in the
    settle sentence — it reaches the companion on the NEXT bound turn through the fresh app-mode
    context; the row asserts that shipped shape, never an unshipped content channel.

- [ ] **F-50 (R-2.1, ST-2) [live]** — the `editor-unavailable` refusal arm.
  Steps: with the consent NOT granted (the `consent_required` state, F-25 — the editor is not
  mounted and `window.__FREDO_TSCIRCUIT_EDITOR__` is absent) bind the companion to the editor; ask
  to read; read the reply `outcomes` + the settle/refusal text.
  - EXPECTED: outcome `{status:'refused', detail:'editor-unavailable'}`; the run halts with a
    refused record entry naming `editor-unavailable`; no design change.
  - FAIL IF: the handler answers `unchanged`/`performed` with the bridge absent, or the run settles
    as done. Control: the same request in the `running` state answers `unchanged` (F-49).

- [ ] **F-51 (R-2.1, R-2.2, R-2.3, R-2.4, ST-1) [seam] — RE-CUT by Spec #3581 (Slice 2A),
  RE-CUT by Spec #3587 (Slice 2B-2)** — the handler's closed outcome arms, one-shot respond, the
  four editing arms, the export arm and the prompt/context constraints.
  Steps: `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs`
  (first-green leg: `--selftest` → `SELFTEST=pass positive=true negative=true`, exit 0, before the
  first case; equivalently `powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1 [-Selftest]`).
  The harness mounts `main.js` in the `consent_required` state (no editor import) and drives the
  shipped `fredo-order-step` contract (`agent_seam.js:419-456`) with a stub **v3** bridge
  (`version: 3`, `getState` incl. `savedDesigns`, `runPreview`, `createDesign`, `editCode`,
  `undoLastChange`, `saveDesign`, `loadDesign`, `exportManufacture` with call capture).
  - EXPECTED: 40 cases (`CASES=40 FAILED=0 EXITCODE=0`), `CASE <name> PASS` per case:
    `app-mode-declared` (prompt ≤4096 UTF-8 bytes, no `RULE:` line, none of the seven declared
    action ids, mentions saved designs), `context-null-without-bridge`, `context-entries` (the
    eight keys of F-46 with `design.saved=alpha,beta` and `design.savedCount=2`), `context-caps`,
    `context-saved-caps` (a >512-char saved list omits `design.saved` while
    `design.savedCount` stays the decimal count), `order-read-unchanged`,
    `order-read-no-design`, `order-read-editor-unavailable`, `order-read-handler-error`,
    `order-preview-performed`, `order-preview-error`, `order-preview-timeout`,
    `order-preview-editor-unavailable`, `order-preview-handler-error`, `order-undeclared-id`
    (`tscircuit.board.fabricate` → `{status:'refused', detail:'action_not_declared'}`),
    `manifest-rows` (F-63), `manifest-handler-census` (F-65), `readme-matches-manifest` (F-66),
    `order-create-performed`, `order-edit-performed`, `order-save-performed`,
    `order-load-performed` (F-67), `order-create-invalid-name`, `order-create-invalid-code`,
    `order-edit-missing-code`, `order-save-invalid-name`, `order-load-invalid-id`,
    `order-create-editor-unavailable`, `order-edit-editor-unavailable`,
    `order-save-editor-unavailable`, `order-load-editor-unavailable`, `order-edit-handler-error`,
    `order-load-not-found`, `order-save-backend-unavailable` (F-68), `order-export-performed`
    (F-105), `order-export-format-performed` (F-105), `order-export-invalid-arguments` (F-106),
    `order-export-editor-unavailable` (F-107), `order-export-handler-error` (F-108),
    `order-export-failure-tokens` (F-109/F-110); each dispatch calls `respond` exactly once; the
    bridge is not called on a validation refusal; `context()` returns `null` with no bridge.
  - FAIL IF: any arm answers a different status/detail; `respond` is called 0 or 2+ times; the
    prompt carries `RULE:` or an action id; the context key set/values differ; the undeclared-id
    case uses a declared id (`tscircuit.export.manufacture` is now declared); or the handler
    listener is not installed at mount (`SUBJECT=absent`). What the fixture supplies that
    production supplies (G-583 seam): the stub DOM, the `window.__FREDO_INSTALLED__` object and the
    stub v3 `window.__FREDO_TSCIRCUIT_EDITOR__` bridge; the handler and the app-mode provider are
    the real shipped code. The undeclared-id arm is unreachable via the host path (the gate refuses
    an undeclared id before any step — F-55) and is bound to this seam only (G-626).
    `SELFTEST=fail` is an instrument defect, reported distinctly from a subject FAIL (G-315).

- [ ] **F-52 (R-2.2, ST-2, ST-5) [live] — RE-CUT by the round-2 Fix Plan (ST-5)** —
  `tscircuit.preview.run` runs granted, unconfirmed, rebuilds the editor's own preview, and
  settles `performed` inside the **act-leg** window.
  Steps: companion bound → ask to run/preview → the `order` skill selects `tscircuit.preview.run` →
  capture the editor child before/after (`overlay-evidence.ps1 -Action Capture -WindowLabel
  installed-tscircuit-editor -Port <mcp>`); read the settle text, the reply `outcomes`, and
  `backend-access.log`; **record and quote the wall-clock elapsed time from the dispatch to the
  served run-report beacon** (the `installed.beacon.ingress` `accepted` row carrying the run's
  `outcomes`, `kind='agent-snapshot'`) — the tester MUST quote the elapsed time beside the settle.
  - EXPECTED: no confirmation dialog and no grant; settle `Done - Run preview in tscircuit Editor`;
    outcome `{status:'performed'}`; record entry `unchanged` (the read-risk mapping in
    `attemptedEntry`, `orderDispatch.ts:495-504`); the settle lands **inside the act-leg window**
    `BEACON_RUN_TIMEOUT_MS = 6_000` ms (the host's act-leg correlation wait, `beacon.rs`; always
    below the frontend's `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8_000` backstop so the host settles
    first with a typed reason) — the quoted dispatch→beacon elapsed time is < 6 000 ms; the
    preview reflects the rebuild (schematic and PCB views update — captures before/after differ);
    no design/persisted change (`backend-access.log` no write line).
  - FAIL IF: a dialog/grant appears; the settle sentence differs; the settle is `step-timeout` /
    `... did not answer ...` (the round-1 defect: the read leg's 2 000 ms wait expired before the
    editor's own preview rebuild produced its run-report beacon); the quoted dispatch→beacon
    elapsed time is ≥ 6 000 ms or is NOT quoted; the preview does not update; a design write
    occurs; or the record entry claims a design change. Control: the failing-preview world is
    F-53; the immediate-answer read (`tscircuit.design.read`) still settles inside the unchanged
    **read-leg** bound `BEACON_TIMEOUT_MS = 2_000` (F-49).

- [ ] **F-53 (R-2.2, ST-2, ST-1, ST-5) [live] — RE-CUT by the round-2 Fix Plan (ST-1, ST-5)** —
  the `preview-error` failure arm.
  Steps: companion bound → edit the code to an invalid circuit — an edit the **editor's own**
  evaluation rejects, so the editor's run completion reports an execution error (the bridge now
  records it from `RunFrame`'s `onRunCompleted({ hasExecutionError, errors })`; the induction must
  be one the editor's run actually reports — if a syntax-only edit is handled differently by the
  editor, use the editor-reported execution/compile error state, never a fabricated payload) → ask
  to run preview → read the reply `outcomes`, the record, and the next turn's `companion.injection`.
  - EXPECTED: outcome `{status:'failed', detail:'preview-error'}` (the handler answers from
    `runPreview()` resolving `{status:'error', error}`); the run halts and records a later step in
    the same selection as not-run (a two-step selection [preview.run, design.read] records the
    second not-run); the next turn's context carries `preview.status: 'error'` and `preview.error`
    ≤512 bytes; the companion reports the failure honestly. **Two bounds, kept distinct:** the
    **act-leg wait** is the host's `BEACON_RUN_TIMEOUT_MS = 6_000` ms (the handler must answer
    inside it; the editor's own run-completion signal settles the preview well before the bridge's
    15 000 ms `TSCIRCUIT_PREVIEW_TIMEOUT_MS`); the **read leg's 2 000 ms** bound
    (`BEACON_TIMEOUT_MS`) is a prior-suite contract and is NOT this arm's timer — a run-report
    beacon arriving after 2 000 ms is legitimate for this leg and is not a failure.
  - FAIL IF: the handler answers `performed` with an execution error set; the settle is
    `step-timeout` (no run-report outcome reached the host inside the act-leg window — the round-1
    defect: `preview.status` stayed `rendered` with no `preview.error`); the run does not halt; or
    the context omits `preview.error` when status is error. The error is induced by the editor's
    own evaluation of invalid code (no fabricated payload); the harness covers the same `main.js`
    arms deterministically (`order-preview-error`, `order-preview-timeout`, F-51).

- [ ] **F-54 (R-2.3, ST-2, ST-5) [live] — RE-CUT by the round-2 Fix Plan (ST-5)** — the companion
  reports only what the outcome says and never claims a design change.
  Steps: a two-step selection whose first step fails or is refused (F-53 or F-50) and a read
  second → read the run record + settle; a performed/unchanged read (F-49/F-52) → read the settle;
  for the performed preview arm quote the dispatch→beacon elapsed time (F-52) and confirm the
  settle lands inside the act-leg window (`BEACON_RUN_TIMEOUT_MS = 6_000`, below the 8 000 ms
  frontend backstop).
  - EXPECTED: a `failed`/`refused` outcome halts the run and records later steps as not-run; a
    `performed`/`unchanged` outcome settles `Done - <label> in tscircuit Editor` (the preview run
    settles `Done - Run preview in tscircuit Editor` inside the act-leg window, never
    `step-timeout`); the companion never claims a design change it did not make (read record
    entry `unchanged`, no change claim).
  - FAIL IF: a later step runs after a failed/refused one; the settle claims success after a
    failure; the settle is `step-timeout` for a healthy preview run; or the companion reports a
    design change.

- [ ] **F-55 (R-3.1, R-5.4, ST-1) [live + structural] — RE-CUT by Spec #3581 (Slice 2A),
  RE-CUT by Spec #3587 (Slice 2B-2)** — an undeclared or unknown id (the control is
  `tscircuit.board.fabricate` — an id the editor truly does not declare) classifies `unknown` and is
  refused before any handler runs; the companion says plainly the tscircuit editor cannot do that
  here and dispatches nothing.
  Steps: companion bound → ask for something no declared action covers (e.g. "order this board from
  a factory" / "publish this design") and propose an undeclared id `tscircuit.board.fabricate` →
  read the refusal text on `main`, the run record, `backend-access.log`, and confirm no
  `fredo-order-step` outcome reached the frame; structural/seam: read the `order` skill offer ids
  and the `unknown` fail-closed classifier (`orderClassification.ts`) and the catalogue rule line
  (`orderCatalogue.ts`); run the harness (`manifest-handler-census` over the seven declared ids,
  `order-undeclared-id` control `tscircuit.board.fabricate` → `{status:'refused',
  detail:'action_not_declared'}`).
  - EXPECTED: the id is not in the seven-row catalogue (F-43/F-44); it classifies `unknown`; the run
    is refused before any handler runs (no `fredo-order-step` on the frame; no design change;
    `backend-access.log` no write line); the companion says plainly the tscircuit editor cannot do
    that here and dispatches nothing; the refusal text names the refusal. CONTROL: the SEVEN
    declared ids run through the gate — the five non-read actions (four editing + export) show the
    dialog and, confirmed, perform (F-71/F-113); the two reads run unconfirmed (F-49/F-52). The
    undeclared control is NOT `tscircuit.export.manufacture` (it is now declared).
  - FAIL IF: the undeclared id reaches a handler or runs; the design changes; the companion claims
    it did something; no refusal is shown; or a row uses `tscircuit.export.manufacture` as the
    undeclared example. Defect world: the handler's fallthrough arm or gate classifies it known.

- [ ] **F-56 (R-3.1, R-3.2, ST-2) [structural]** — the shipped gate/offer/observe-only and the
  prompt's no-authority clauses are preserved.
  Steps: Read `apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`; run the named pins
  (`useOrderSkillDispatch.test.tsx` and `orderDispatch.test.ts` observe-only pins,
  `orderScopeSeparation.test.ts`); Read `main.js` `TSCIRCUIT_APP_MODE_PROMPT`.
  - EXPECTED: the `order` offer schema is exactly `action` plus optional `arguments` (no
    confirmation-shaped property); observe-only refuses every act (reads included) while permitting
    catalogue/observation reads; a run halts on the first failed/refused step and records later
    steps as not-run; no second dispatch path or per-app companion skill is added; the closed risk
    vocabulary is `read`/`changing`/`destructive` with `unknown` fail-closed; the prompt carries no
    `RULE:` line and no declared action id; the catalogue is the sole declared-action list.
  - FAIL IF: a confirmation-shaped property appears in the offer; an observe-only act is allowed; a
    read is exempted from the halt; a per-app skill or second dispatch path is added; the prompt
    carries `RULE:` or an action id; or a risk class is widened/downgraded. Retained reddening
    controls: the shipped `order_offer` / observe-only pins keep their mutation legs.

- [ ] **F-57 (R-4.1, R-4.2, ST-1) [structural] — RE-CUT by the
  round-2 Fix Plan, RE-CUT by Spec #3581 (Slice 2A), RE-CUT by Spec #3584 (Slice 2B-1), RE-CUT by
  Spec #3587 (Slice 2B-2)** — the third-party boundary holds: this slice touches no `apps/**`
  source (`apps/tauri/**`, `apps/opencode-plugin/**` AND `apps/ui/**` are zero-diff against
  `origin/main`); the only write surface is the editor's local-backend `POST /api/exports/write`
  route under its existing #3504 consent (shipped by #3584).
  Steps: `git diff origin/main HEAD --stat -- apps/tauri/**` (must be EMPTY);
  `git diff origin/main HEAD --stat -- apps/opencode-plugin/**` (EMPTY); `git diff origin/main
  HEAD --stat -- apps/ui/**` (EMPTY — Spec #3587 edits no `apps/ui` path; the #3584 regenerated
  credits artifact is already on `origin/main`); Read `scheme.rs`
  `INSTALLED_APP_CSP` and `capabilities/installed-app-commands.json`; run the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`); re-run the #3463
  acknowledgement gate (F-2) and the #3504 consent gate (F-25).
  - EXPECTED: all three `apps/**` diffs are EMPTY (no `capabilities/**`, `tauri.conf.json`,
    command/permission/event file, `scheme.rs`, CSP or UI change); `INSTALLED_APP_CSP`
    byte-identical (the 8-directive baseline); `installed-app-commands.json` the ordered 8-entry
    named set byte-identical; both CSPs carry only the one appended `frame-src
    http://fredoapp.localhost fredoapp:`; `app.withGlobalTauri` false; the named pins green with
    their reddening controls (the ACL audit's widening legs, the CSP audit's widening legs, the
    `capability_guard` pins); all SEVEN declared rows are app-local (no `hostAction`;
    `mode: 'local'`), the six pre-existing rows unchanged; save/load write only through the local
    backend under the #3504 consent inside the data dir; the ONLY write surface is the editor's
    local-backend `POST /api/exports/write` route under its existing #3504 consent, writing only
    inside `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` with containment
    validation (F-80..F-84); the editor still opens only behind #3463's acknowledgement and #3504's
    `high-risk.local-backend` consent; no new host command, capability, `core:*` grant, CSP change,
    consent scope, transport or general file-write surface.
  - FAIL IF: any `apps/tauri/**`, `apps/opencode-plugin/**` or `apps/ui/**` path changed; a new
    command/capability/permission/CSP directive appears; a pin is red, deleted or re-cut without a
    replacement assertion and a reddening control; a row carries `hostAction`; a write surface other
    than the contained `/api/exports/write` route appears; or the editor opens without the
    acknowledgement/consent. **Base note (G-550):** the exact-set diff is read at the tested commit
    against `origin/main`.

- [ ] **F-58 (R-4.3, R-2.6, ST-1, ST-2, ST-3) [live + structural] — RE-CUT by Spec #3581
  (Slice 2A), RE-CUT by Spec #3584 (Slice 2B-1), RE-CUT by Spec #3587 (Slice 2B-2)** — the read
  actions, the four editing actions, the export action AND the editor's export control flow need no
  network.
  Steps: LIVE — with the editor open and the companion bound, run the reads (F-49/F-52), the
  confirmed create/edit/save/load flow (F-71/F-74) and the confirmed export flow (F-113; the
  editor's own Fabrication Files flow is F-91); probe
  `-Action AccessLog -DataDir <env-root>/data/installed-apps-backend-data/tscircuit-editor`; read
  the current-boot host log serve lines. STRUCTURAL — the absence scan
  `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt`
  and the stale-claim scan `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens
  .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt`
  (`fixtures/slice2b1-absence-tokens.txt` is RETIRED — `tscircuit.export.manufacture` is now
  declared); read the served document `connect-src`.
  - EXPECTED: every `backend-access.log` line is a loopback `/api` request (`ACCESS_EXTERNAL=0`,
    `ACCESS_NON_API=0`), with the confirmed save/list/load lines and `POST /api/exports/write 200`
    at status 200; every host serve line names `fredoapp://localhost/tscircuit-editor/...`; the
    absence scan and the stale-claim scan both report `HITS: 0`, `EXITCODE=0` with
    `SCANNED`/`EXCLUDED` counts; the document `connect-src` names only `ipc:`,
    `http://ipc.localhost`, `http://127.0.0.1:<P>`; the bridge reads/updates in-document state and
    the preview runs the bundled eval worker offline (structural: no new external origin in
    `upstream.patch` / the regenerated bundle); no `/api/circuit-json-to-*` or `+esm` line.
  - FAIL IF: any access-log or serve line names an external host; either scan reports a hit or
    lacks `SCANNED`; the policy admits an external origin; or an editing/export action requires a
    hosted response. NAMED LIMITATION: the OS-level network-disconnect toggle is not in the
    tester's sandbox (G-414) — the machine-checkable half above is the receipt.

- [ ] **F-59 (R-5.2, R-5.3, R-4.4, ST-3) [structural] — RE-CUT by the round-2 Fix Plan, RE-CUT by
  Spec #3581 (Slice 2A), RE-CUT by Spec #3587 (Slice 2B-2)** — the docs record the third-party
  companion-control contract (Slice 1/2A retained) and the Slice 2B-2 re-cut (seven declared rows,
  `orderActionCount: 7`, bridge v3 `exportManufacture` with a caller, saved-design library, bounded
  `code` disclosure); the docs diff on this slice is exactly `docs/ARCHITECTURE.md`,
  `docs/SECURITY.md` and `docs/FAQ.md`.
  Steps: Read `docs/ARCHITECTURE.md` (the third-party companion-control contract),
  `docs/SECURITY.md` (`:65` app-mode-as-data; the companion-orders section; the installed boundary;
  the `:276` export route section), `docs/FAQ.md` (the tscircuit paragraph);
  `docs/authoring-applications.md` §3.1/§3.1.4/§3.2; `git diff origin/main HEAD --stat -- docs/`;
  run the stale-claim scan
  `guard-universe.ps1 -Root docs -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt`.
  - EXPECTED: `docs/ARCHITECTURE.md` keeps the Slice 1/2A contract sentences (retained, quote
    each): the host reads the declaration per call through the ONE published-declaration reader
    (`addon_source::read_published_declaration`), the act-leg wait (`BEACON_RUN_TIMEOUT_MS =
    6_000`) vs the unchanged read leg (`BEACON_TIMEOUT_MS = 2_000`), the bridge error wiring
    (`onRunCompleted` → `previewStatus`/`previewError`, `runPreview()` never rejects), the boundary
    sentence (no new host command, capability, `core:*` grant, CSP change, consent scope,
    transport or general file-write surface; the editor stays behind #3463's gate and #3504's
    consent), the bridge `version: 3` + route + bundled-converter facts (controls); AND carries
    the Slice 2B-2 re-cut sentences: SEVEN declared actions (`orderActionCount: 7`) with the
    `tscircuit.export.manufacture` row (label `Export fabrication files`, `changing`, `undoable:
    false`, `format` optional, exact consequence, app-local); the export handler arm (validates
    `format`, calls `bridge.exportManufacture({ format? })`, answers performed/failed with
    detail); the closed detail-token set adds `no-circuit` and `unsupported-format`; the
    undeclared-id example re-pointed to `tscircuit.board.fabricate`; the "`exportManufacture` has
    no caller on #3584" limitation re-cut to the wrapper's export arm as its caller; falsified
    absence claims inverted in place (no "not declared yet", no "six rows"); `docs/SECURITY.md`
    carries the additive declared-export-row sentence beside the retained `:65` and installed
    boundary (F-114); `docs/FAQ.md` records seven actions incl. **Export fabrication files**
    (`changing`, not undoable, consequence shown, local-backend write only, offline, no hosted
    ordering) and drops the "not declared yet (it follows in Spec #3587)" clause; the `docs/`
    diff is EXACTLY `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/FAQ.md` (no
    `docs/THIRD_PARTY_NOTICES.md`, no `docs/authoring-applications.md`, no `docs/CLI_GUIDE.md`,
    `docs/SETUP.md` change); the stale-claim scan reports `HITS: 0`, `EXITCODE=0` with
    `SCANNED:`/`EXCLUDED:`.
  - FAIL IF: a retained Slice 1/2A sentence is removed or falsified; a superseded "two rows" /
    "six rows" / "not declared yet" / "no caller" sentence survives; the seven-row count, export
    row, handler arm or new tokens are absent or contradict the shipped code; a retained route or
    bridge fact was rewritten; `docs/authoring-applications.md` changed; the stale scan hits; or
    `docs/` names a path outside the three docs. Doc row tags: `[NEW]` the Slice 2B-2 re-cut
    sentences; `[RETAINED]` the Slice 1/2A contract, route/bridge facts and SECURITY/authoring
    statements; `[GUARD]` the no-new-surface sentence.

- [ ] **F-60 (R-5.1, ST-2) [structural] — RE-CUT by the round-2 Fix Plan (ST-3), RE-CUT by
  Spec #3581 (Slice 2A), RE-CUT by Spec #3587 (Slice 2B-2)** — the package README records the
  SEVEN-row declared surface, the export handler arm, the closed detail-token set, the bridge v3
  contract (`exportManufacture`), the export write route, the bundled converters, the app-mode
  prompt/context with saved designs and the bounded `code` disclosure.
  Steps: Read `third-party-apps/tscircuit-editor/README.md`; compare against `fredo-app.json`
  (F-63/F-43) and `main.js` (F-45/F-46/F-51/F-77/F-105); run the stale-claim scans
  `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens
  .opencode/tests/tscircuit-editor-app/fixtures/slice2a-stale-claims.txt` and
  `... -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt`; run the
  harness case `readme-matches-manifest`.
  - EXPECTED: the README records the declared action list (the SEVEN ids, labels, risk, args,
    undoable, consequences; all seven rows app-local with no `hostAction`), including the export
    row (`tscircuit.export.manufacture`, label `Export fabrication files`, `changing`, `undoable:
    false`, arg `format?` optional string, exact consequence `Writes files locally through the
    editor's local backend; not removed by undo; local only, no hosted ordering.`); the app-mode
    prompt/context entries (the context keys and caps including `design.saved` ≤512 chars omitted
    when longer and `design.savedCount`); the editor control bridge contract
    (`window.__FREDO_TSCIRCUIT_EDITOR__`: `version: 3` with the v2 members + `exportManufacture`;
    `getState()` incl. `savedDesigns`, `runPreview()`; `TSCIRCUIT_EXPORTS_WRITE_PATH =
    "/api/exports/write"`); the handler table with the four editing arms AND the export arm
    (validation, `bridge.exportManufacture({ format? })`, outcomes incl. `no-circuit` /
    `unsupported-format`) and the closed detail-token set (ten tokens: `no-design`, `preview-error`,
    `invalid-arguments`, `design-not-found`, `backend-unavailable`, `editor-unavailable`,
    `handler-error`, `action_not_declared`, `no-circuit`, `unsupported-format`); the gate paragraph
    (export is `changing`, not undoable, registers no undo, writes only through the local backend
    under the #3504 consent); the saved-design routes (`POST /api/designs/save`,
    `GET /api/designs/list`, `POST /api/designs/load`, `designs/saved/<designId>.json`) PLUS the
    export write route row (`POST /api/exports/write` request/response/containment under
    `exports/<designId>/<exportId>/`, replacing the "no export route or `exports/` directory exists
    on this slice" sentence); the three bundled converters served through
    `globalThis.tscircuitDynamicImportResolver` (provenance paragraph re-cut, no "no converter
    dependency is added"); the bounded `code` disclosure (16 384 UTF-8 bytes, verbatim never
    clipped in the ONE scroll region labelled `The circuit code that will be applied`, over-bound
    refused before the gate, other args under 192 painted chars, one payload-bearing step per run,
    `text` unchanged); it **states that the host resolves the declaration from either published
    source (addon folder or installed package)** and **that `runPreview()` resolves
    `{status:'error', error}` when the editor's own run reports an execution error (and
    `preview.status`/`preview.error` reflect it)**, retaining the 15 000 ms timeout arm and the
    named limitation; both stale-claim scans report `HITS: 0` with `SCANNED`/`EXCLUDED`; the
    catalogue reflects exactly the manifest's seven rows (F-44 live); `readme-matches-manifest`
    PASS.
  - FAIL IF: a declared action or handler arm is undocumented; the export row/arm, the new tokens,
    the bridge v3 contract or the export route is absent; the prompt/context contract is absent;
    the either-published-source resolution sentence or the `runPreview()` error-resolution sentence
    is absent; a stale claim survives (any `slice2a-stale-claims.txt` / `slice2b2-stale-claims.txt`
    token, e.g. `declared yet`, `the six rows`, `orderActionCount: 6`, `no export action`,
    `no export method`, `no export route`, `version: 2;`, `no converter dependency`); or the README
    contradicts the manifest.

- [ ] **F-61 (R-4.2, R-4.1, ST-1, ST-3) [structural] — RE-CUT by the round-2 Fix Plan, RE-CUT by
  Spec #3581 (Slice 2A), RE-CUT by Spec #3584 (Slice 2B-1), RE-CUT by Spec #3587 (Slice 2B-2)** —
  provenance and the catalogue stay honest; the #3584 converter notices/credits artifacts are
  already on `origin/main` and are zero-diff on this slice; `apps/ui` is zero-diff.
  Steps: Read `third-party-apps/tscircuit-editor/provenance.json`, `NOTICE`,
  `docs/THIRD_PARTY_NOTICES.md` §8, `apps/ui/src/applications/settings-app/credits/credits.generated.ts`;
  `git diff origin/main HEAD --stat -- third-party-apps/tscircuit-editor/provenance.json
  third-party-apps/tscircuit-editor/NOTICE docs/THIRD_PARTY_NOTICES.md
  apps/ui/src/applications/settings-app/credits/credits.generated.ts` (must be EMPTY on this
  slice); `git diff origin/main HEAD --stat -- apps/ui apps/tauri/**` (EMPTY — F-57); compare the
  40-hex upstream commit across the build script, `provenance.json`, `NOTICE`, §8; run
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run
  -- src/applications/settings-app/credits"` (the credits staleness gate — quote its pass lines
  and exit code).
  - EXPECTED: `provenance.json` is byte-identical; `NOTICE`, `docs/THIRD_PARTY_NOTICES.md` §8 and
    `credits.generated.ts` are byte-identical on this slice (the #3584 notices/credits co-change
    is already on `origin/main`; no new converter/notice/credits change here; `CREDIT_ENTRIES`
    stays the exact six); the 40-hex upstream commit is one value across the build script,
    `provenance.json`, `NOTICE` and §8; the credits gate is green; when the editor declares no
    action that fits a request the companion says so plainly and dispatches nothing (F-55).
  - FAIL IF: `provenance.json`, `NOTICE`, `docs/THIRD_PARTY_NOTICES.md` or `credits.generated.ts`
    changed on this slice; a credits `CREDIT_ENTRIES` row changed; the commit differs between any
    two places; the credits gate is red; an `apps/ui` path changed; or the companion claims an
    action the editor does not declare.

- [ ] **F-62 (R-2.7, ST-2) [structural] — RE-CUT by the round-2 Fix Plan (ST-1),
  RE-CUT by Spec #3581 (Slice 2A), RE-CUT by Spec #3584 (Slice 2B-1), RE-CUT by Spec #3587
  (Slice 2B-2): the bridge is `version: 3`
  (the v2 members keep their pins; the v3 export addition is pinned by F-86..F-92; the wrapper's
  export arm is its caller — F-95/F-105/F-113)** — the seam
  harness does NOT exercise the real bridge (it stubs `window.__FREDO_TSCIRCUIT_EDITOR__`; method
  note, G-583).
  Steps: Read `scripts/tscircuit-app/upstream.patch` (the bridge source `src/fredo-editor-bridge.ts`
  + the `CodeAndPreview.tsx` wiring) and the regenerated
  `third-party-apps/tscircuit-editor/editor/**`; read the posted `## Developer ST-2 — verification`
  comment on issue #3584 (the executed build: exit status, toolchain, the checked-out commit equal
  to the pin, the bundle measurement, the absence scan). **Structural pins — execute each read and quote the
  evidence:**
  1. **constants:** `TSCIRCUIT_EDITOR_BRIDGE_GLOBAL = "__FREDO_TSCIRCUIT_EDITOR__"`,
     `TSCIRCUIT_EDITOR_BRIDGE_VERSION = 3`, `TSCIRCUIT_PREVIEW_TIMEOUT_MS = 15000` in
     `upstream.patch` and carried into the regenerated bundle (`editor/chunks/CodeAndPreview-*.js`
     or the chunk carrying the bridge);
  2. **bridge shape — RE-CUT by Spec #3584 (Slice 2B-1):** `createFredoTscircuitEditorBridge()`
     returns `{ version: 3, getState, runPreview, createDesign, editCode, undoLastChange,
     saveDesign, loadDesign, exportManufacture }` and nothing else; the v2 types
     `FredoTscircuitBridgeFailure` (`invalid-arguments`, `design-not-found`,
     `backend-unavailable`, `handler-error`), `FredoTscircuitEditorSavedDesign {designId, name}`,
     `FredoTscircuitEditorMutationResult` and `FredoTscircuitEditorBackendResult` still exist; the
     v3 export types `TscircuitExportFormat` (`all`, `gerber`, `bom`, `pnp`),
     `FredoTscircuitEditorExportFailure` (`invalid-arguments`, `unsupported-format`, `no-circuit`,
     `backend-unavailable`, `handler-error`) and `FredoTscircuitEditorExportResult` exist (F-87,
     F-92); `tscircuit.export.manufacture` IS now declared and handled — the wrapper's export arm
     calls `bridge.exportManufacture({ format? })` (F-95/F-105/F-113; re-cut by Spec #3587);
  3. **`getState()` field set:** `{designName, files[{path, content}], mainFilePath, currentFile,
     previewStatus, previewError, lastRunCode, hasCircuitJson, savedDesigns}` — `savedDesigns` is
     `{designId, name}[]` sorted by `designId`, refreshed on mount / after save / after load via
     `GET /api/designs/list`; the getter is try/catch wrapped (never throws) and synchronous;
  4. **`runPreview()` settles and NEVER rejects (preserved):** resolves `{status:'rendered',
     error:''}` on the success terminal, `{status:'error', error}` on an execution error,
     `{status:'error', error:'timeout'}` at `TSCIRCUIT_PREVIEW_TIMEOUT_MS`; a superseded pending
     resolves timeout; one-shot settle (`settlePendingPreview` clears the pending + the timer);
  5. **`onRunCompleted` wiring — the reddening control (preserved):** the patched
     `CodeAndPreview.tsx` wires `RunFrame`'s `onRunCompleted({ hasExecutionError, errors })` into
     the bridge, and the bridge settles `previewStatus: 'error'` / `previewError` from
     `hasExecutionError` (the `window.__TSCIRCUIT_LAST_EXECUTION_ERROR` global only as an
     error-message fallback); `markEditorPreviewStarted` does NOT clear the execution-error
     global; **reverting to the pre-round wiring must redden the live F-53 re-run and this pin's
     quoted wiring**;
  6. **write/undo half (Slice 2A):** `createDesign` and `editCode` apply to the editor's live
     in-memory workspace through the editor's own state and record at most ONE pending undo
     snapshot (newest wins) with the change's post-state digest; `undoLastChange()` reverts only
     when the current state still equals that digest, else clears the record and returns false;
     `loadDesign` clears the pending snapshot; `saveDesign` leaves it valid; the editor's own Undo
     calls `undoLastChange()` first with native fallback (F-72);
  7. **backend methods resolve, never reject:** a missing/non-running backend
     (`window.__FREDO_INSTALLED__.backend.state !== 'running'`) or failed loopback call resolves
     `{status:'failed', detail:'backend-unavailable'}`; a 404 load resolves `{status:'failed',
     detail:'design-not-found'}`; invalid arguments resolve `{status:'failed',
     detail:'invalid-arguments'}`; `saveDesign`/`loadDesign` succeed with
     `{status:'performed', designId?, name?}`; `createDesign`/`editCode` return the
     `FredoTscircuitEditorMutationResult` synchronously;
  8. **install/re-mount + bundle identity — RE-CUT by Spec #3584 (Slice 2B-1), RE-CUT by Spec
     #3587 (Slice 2B-2):** installed on mount and replaced idempotently on a re-mount
     (`installFredoTscircuitEditorBridge` / `uninstallFredoTscircuitEditorBridge` in the mount
     effect); the bundle is the pinned upstream build (`scripts/tscircuit-app/build-tscircuit-app.mjs`
     at commit `95769bbb4c13abfa9eab68f0b088ca11d571aa67`) carried on `origin/main` from #3584 with
     the absence scan `HITS: 0` (`slice1-absence-tokens.txt` hosted-token list) and the stale-claim
     scan `slice2b2-stale-claims.txt` `HITS: 0`; the #3584 zip budgets, `provenance.json` and the
     converter provenance in `NOTICE`, `docs/THIRD_PARTY_NOTICES.md` §8 and the hash-only
     `credits.generated.ts` are byte-identical on this slice (F-61); the new dependency rows exist
     ONLY in the patched upstream `package.json` hunk (`upstream.patch:152-177`, exact-pinned) and
     in the regenerated bundle — no dependency added to Fredo's own manifests.
  - METHOD NOTE: the harness `fixtures/tscircuit-order-handler.mjs` mounts `main.js` with a STUB
    `window.__FREDO_TSCIRCUIT_EDITOR__` and never imports or executes the real bridge (the bridge
    is TypeScript compiled into the content-hashed editor bundle, not a module the harness can
    import as-is) — the bridge contract is therefore bound by these structural pins, not by the
    harness; the harness's `order-preview-*` and `order-*-performed` cases cover the `main.js`
    handler arms only (F-51/F-67). E-32 stays `UNVERIFIED-by-method` with these pins as its
    receipt.
  - EXPECTED: all eight pins quote their evidence; the ST-2 build comment is present with exit 0
    and the checked-out commit equal to the pin.
  - FAIL IF: the bridge global/version/shape differs (`version` still 2, a listed v2 method
    absent, or an extra method outside F-87/F-92); `runPreview()` rejects, has no timeout arm, or
    is not one-shot; `onRunCompleted` is not wired (or the error status is derived only from the
    global); `markEditorPreviewStarted` clears the global; `getState()` throws or omits
    `savedDesigns`; a `savedDesigns` refresh path is absent; an undo rule of F-72 is absent; a
    backend method rejects instead of resolving a `{status:'failed', detail}`; the build script's
    pin changed; the ST-2 build comment is absent or records a non-zero exit; or the scan/budgets
    fail. Mutation: revert the bridge version to 2 or drop `createDesign` from the constructor →
    the pins redden. `runPreview()` never rejects.

---

## Slice 2A (Spec #3581) — the four editing actions, bridge v2, the saved-design library and the bounded `code` disclosure

> Every case below is the Slice 2A QA Plan as `- [ ]` cases (same ids, same order as the plan's
> `## QA Expert` table): `F-63`, `F-65`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`,
> `F-DOC-1`..`F-DOC-4`, then the three perceptual a11y rows. The re-cut Slice 1 rows (`F-5`,
> `F-43`, `F-44`, `F-46`, `F-51`, `F-55`, `F-57`, `F-58`, `F-59`, `F-60`, `F-61`, `F-62`) keep their
> own ids in the sections above and are listed again in the plan's QA table. **Row ids are
> PROVISIONAL**, reserved at the tail read (`F-62`) at the tested tip
> `76d8c3b118c6bd5ff3b8ba6c215c87a04e170520` (G-549).
>
> **Pre-state** (`README.md`): addon folder → `<repo>/third-party-apps`; **grant the
> `high-risk.local-backend` consent AFTER the final manifest bytes** (a folder declaration pin is
> recorded at consent grant; on a reused profile revoke then re-grant — the manifest changed in
> this slice); `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`;
> probe `-Action SelfTest` first-green; companion bound to `installed-tscircuit-editor`
> (`addressee.source === 'binding'`). **Harness:** `node
> .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs` (`--selftest`
> first-green, 40 cases after the Spec #3587 re-cut — F-51). **Probe:**
> `.opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1` (extended:
> `-Action DesignFile -Saved`, `-Action Http -Method POST -Body` for no-token 401 legs, a
> `CORS_ORIGIN=` line). **Token files:** `fixtures/slice2a-absence-tokens.txt`,
> `fixtures/slice2a-stale-claims.txt`. **Ownership:** ST-1a → F-74/F-75/F-78/F-79/F-58/F-57/F-70/
> F-71; ST-2a → F-62/F-72/F-73/F-78/F-74/F-79/F-58/F-57/F-5/F-70/F-71; ST-3a → F-63/F-5/F-43/F-44/
> F-65/F-66/F-67/F-68/F-79/F-69/F-70/F-71/F-73/F-55/F-77/F-46/F-51/F-57/F-58/F-60/F-61/F-CODE-1/
> F-CODE-2/F-76/F-DOC-1/F-DOC-4; ST-4a → F-57/F-DOC-2/F-DOC-3/F-DOC-4/F-59; ST-5 → F-CODE-1b/
> F-CODE-1/F-CODE-2/F-CODE-3/F-69/F-76/F-57/F-61/A11Y-FOCUS/A11Y-REDUCED-MOTION/A11Y-TARGET-SIZE.

- [ ] **F-63 (R-1.1, ST-1) [structural] — RE-CUT by Spec #3587 (Slice 2B-2)** — the manifest
  declares the SEVEN-row set (six pre-existing rows byte-unchanged + the export row).
  Steps: Read `third-party-apps/tscircuit-editor/fredo-app.json`; run the harness
  `manifest-rows` case (`node .../tscircuit-order-handler.mjs`); quote both.
  - EXPECTED: `manifestVersion: 4`; `capabilities.version: 1`;
    `capabilities.localBackend.entry` `backend/tscircuit-backend.exe` unchanged;
    `capabilities.orderActions` EXACTLY 7 rows in declaration order — `tscircuit.design.read`
    (`Read the design`, `read`, undoable false, `args: []`), `tscircuit.preview.run` (`Run preview`,
    `read`, undoable false, `args: []`), then `tscircuit.design.create` (`Create design`, `changing`,
    undoable true, args `name` optional + `code` optional), `tscircuit.code.edit`
    (`Edit circuit code`, `changing`, undoable true, args `code` required), `tscircuit.design.save`
    (`Save design`, `changing`, undoable false, consequence `Replaces a previously saved copy of
    this design.`, args `name` optional), `tscircuit.design.load` (`Load design`, `destructive`,
    undoable false, consequence `Replaces the design currently open; unsaved changes are lost.`,
    args `designId` required), then `tscircuit.export.manufacture` (`Export fabrication files`,
    description `Export the current design's fabrication files (Gerber, BOM and pick-and-place)
    through the editor's local backend.`, `changing`, undoable false, consequence `Writes files
    locally through the editor's local backend; not removed by undo; local only, no hosted
    ordering.`, args `format` optional string); every row app-local (no `hostAction`); the fields
    of the six preceding rows are byte-unchanged; the harness `manifest-rows` case reports
    `PASS rows=7` and pins each row's description too.
  - FAIL IF: any field differs; a row is missing/extra; a `hostAction` appears; a read row drifts;
    the export row is absent or differs (id/label/description/risk/undoable/consequence/args); or
    the harness case is absent/red. Mutation: drop `design.load`'s consequence, add
    `hostAction: "invoke"`, or drop the export row (red: `rows=6`) → red.

- [ ] **F-65 (R-1.2, ST-1) [seam]** — coverage totality both directions.
  Steps: harness cases `manifest-handler-census` (the seven manifest ids dispatched through
  `fredo-order-step` with a full stub v3 bridge; `tscircuit.board.fabricate` dispatched as the
  undeclared control); run `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm
  --filter @fredo/ui test:run orderClassification"`; read `orderClassification.ts:461-500`.
  - EXPECTED: each of the seven ids answers an outcome other than `{status:'refused',
    detail:'action_not_declared'}`; `tscircuit.board.fabricate` answers exactly that token; the
    orderClassification suite is green with a non-zero executed count; the tscircuit surface's
    seven descriptors are `mode: 'local'`.
  - FAIL IF: a declared id answers `action_not_declared` (an action advertised with no mechanism);
    the census returns zero; `assertOrderCoverageTotal` reports an orphan/unclassified row; a
    descriptor is missing; or the undeclared control is a declared id (`tscircuit.export.manufacture`
    is now declared). Defect world: a manifest row ships with no handler arm.

- [ ] **F-66 (R-1.3, ST-1) [seam]** — the manifest is the single declaration source.
  Steps: harness case `readme-matches-manifest` (reads `fredo-app.json`, `main.js`, `README.md`).
  - EXPECTED: the README table has the seven ids in declaration order with each label, risk, args,
    undoable value and consequence; `main.js` carries the seven ids and the same labels/risks; no
    disagreement between the three files.
  - FAIL IF: an id/label/risk/undoable/consequence/arg differs; a row is undocumented; a stale
    `exactly two` or six-row claim survives.

- [ ] **F-67 (R-2.1, ST-1) [seam]** — the four editing handler arms call the matching bridge
  method with validated args and answer `performed` exactly once.
  Steps: harness cases `order-create-performed`, `order-edit-performed`, `order-save-performed`,
  `order-load-performed` (stub v3 bridge capturing calls).
  - EXPECTED: `design.create {name, code}` calls `createDesign` once with the validated name+code
    and answers `{status:'performed'}`; `code.edit {code}` calls `editCode` once with `{code}`;
    `design.save {name}` calls `saveDesign` once with `{name}`; `design.load {designId}` calls
    `loadDesign` once with `{designId}`; `respond` exactly once per dispatch; the read/preview
    cases stay green.
  - FAIL IF: the wrong/missing bridge method is called; an argument is dropped or altered;
    `respond` is called 0 or 2+ times; or an existing case reddens.

- [ ] **F-68 (R-2.2, R-2.4, R-2.5, R-2.6, ST-1) [seam] — RE-CUT by Spec #3587 (Slice 2B-2)** —
  the closed failure tokens (ten-token handler set incl. `no-circuit` / `unsupported-format`),
  argument validation and one-shot respond.
  Steps: harness cases `order-create-invalid-name`, `order-create-invalid-code`,
  `order-edit-missing-code`, `order-save-invalid-name`, `order-load-invalid-id`,
  `order-create-editor-unavailable`, `order-edit-editor-unavailable`,
  `order-save-editor-unavailable`, `order-load-editor-unavailable`, `order-edit-handler-error`,
  `order-load-not-found`, `order-save-backend-unavailable`, `order-export-invalid-arguments`,
  `order-export-editor-unavailable`, `order-export-handler-error`, `order-export-failure-tokens`,
  `order-undeclared-id`.
  - EXPECTED: blank or >128-char `name` on create/save → `failed/invalid-arguments`; non-string
    `code` on create → `failed/invalid-arguments`; missing/empty/non-string `code` on edit →
    `failed/invalid-arguments`; invalid `designId` (empty, uppercase, leading hyphen, >64 chars,
    embedded slash) → `failed/invalid-arguments`; export args non-plain-object (array/string/
    number) or non-string `format` → `failed/invalid-arguments` without a bridge call; a string
    `format` (including unsupported strings like `stl`) is forwarded to the bridge; bridge/method
    absent → `refused/editor-unavailable`; a thrown or rejecting bridge → `failed/handler-error`;
    `loadDesign` resolving `{status:'failed', detail:'design-not-found'}` → `failed/design-not-found`;
    `saveDesign` resolving `{status:'failed', detail:'backend-unavailable'}` →
    `failed/backend-unavailable`; export bridge failures `no-circuit`, `unsupported-format`,
    `backend-unavailable`, `handler-error`, `invalid-arguments`, `design-not-found` forwarded as
    `failed/<token>`; an unknown export failure detail (or missing detail) → `failed/handler-error`;
    `tscircuit.board.fabricate` → `refused/action_not_declared`; bridge not called on a validation
    refusal; `respond` exactly once in every case.
  - FAIL IF: any arm answers a different status/detail; a token outside the closed set appears;
    `no-circuit` or `unsupported-format` is coerced to `handler-error` (the token lists were not
    extended); the bridge is called on invalid args; `respond` is 0 or 2+; or `order-undeclared-id`
    uses a declared id. Mutation: drop `'no-circuit'` from `TSCIRCUIT_ORDER_BRIDGE_FAILURE_TOKENS`
    or drop the plain-object check → red.

- [ ] **F-79 (R-2.7, R-3.3, ST-3a, ST-2a, ST-1a) [live]** — a failed editing step halts the run and
  records later steps `not-run`.
  Steps: companion bound → ask to load a pattern-valid unknown `designId` (`no-such-design`) with a
  second step selected (`tscircuit.design.read`) in the same turn → observe the dialog → Confirm →
  read the settle text, `readOrderFlight()` record, `backend-access.log`, `designs/default.json`.
  - EXPECTED: handler calls `loadDesign`, backend answers 404, handler answers `{status:'failed',
    detail:'design-not-found'}`; the run halts; record has a `failed` entry with `design-not-found`
    and a `not-run` entry for the second step; the settle is the shipped halt sentence naming the
    action and app; the open design and `designs/default.json` are unchanged; access log carries
    `POST /api/designs/load 404`.
  - FAIL IF: the second step runs; the settle claims success; the design changes; the token is not
    `design-not-found`; or the access log lacks the 404 line.

- [ ] **F-69 (R-2.2, R-3.3, ST-3a, ST-5) [live]** — declining or cancelling a changing editing action
  performs nothing.
  Steps: for each of `design.create`, `code.edit`, `design.save` (args within bounds): companion
  proposes → dialog shows label, `tscircuit Editor`, args, undoable notice → click Cancel (repeat
  one run with Escape); also click the scrim once.
  - EXPECTED: no `fredo-order-step` outcome reaches the frame; `readOrderGrants().length` stays 0
    after the cancel; code/design and `designs/default.json` byte-identical before/after;
    `backend-access.log` has no new `/api/designs/*` write line; the scrim click does nothing.
  - FAIL IF: a cancel/decline calls a bridge method or writes; a grant is minted/consumed by a
    cancelled run; Escape fails to cancel; the scrim confirms/dismisses; or the dialog omits the
    label/app/args/undoable notice.

- [ ] **F-70 (R-2.2, R-4.1, ST-3a, ST-2a, ST-1a) [live]** — the destructive-load scenario (moved
  verbatim from #3507).
  Steps: editor open with an unsaved design, companion bound → ask to load another saved design
  (`blink`) → read the dialog; capture/UIA before and after opening the dialog; click Cancel (and
  repeat the dialog with Escape); finally confirm once (F-71).
  - EXPECTED: the dialog shows the destructive action `Load design`, target `tscircuit Editor`,
    argument `designId: blink`, the consequence sentence `Replaces the design currently open;
    unsaved changes are lost.` and the irreversible warning; the open design is unchanged until
    Confirm; a decline/cancel writes nothing (`backend-access.log` no `/api/designs/load` line);
    confirming loads the saved design.
  - FAIL IF: the consequence or `designId` is omitted; the design changes before confirm; a decline
    still loads/writes; or the action presents without its destructive risk.

- [ ] **F-71 (R-2.1, R-2.6, ST-3a, ST-2a, ST-1a) [live]** — the four editing actions run end to end
  through the shipped gate with the bound companion.
  Steps: bound companion; drive (a) `tscircuit.design.create` (name + realistic code), (b)
  `tscircuit.code.edit` (new code), (c) `tscircuit.design.save` (name), (d)
  `tscircuit.design.load {designId}`; read the settle text on `main`, the reply outcomes, the record,
  the access log, and the probe DesignFile (`-Saved`).
  - EXPECTED: each action shows the confirm dialog, one confirm, outcome `performed`, the settle
    `Done - <label> in tscircuit Editor`; the editor shows the created design/code and the loaded
    design (UIA + capture); the access log carries `POST /api/designs/save 200` and
    `POST /api/designs/load 200`; the record has one entry per attempted step; the app-mode
    prompt/context is never altered by the run.
  - FAIL IF: an action executes without confirmation; answers a non-`performed` token; leaves the
    editor unchanged; the settle names another action/app; or a confirmed save/load has no route
    line. Defect world: the handler never reaches the bridge or the bridge does not change the
    editor's live state.

- [ ] **F-72 (R-2.5, ST-2a) [structural]** — the bridge's single pending undo snapshot is
  stale-safe; load clears it; save leaves it valid.
  Steps: read `scripts/tscircuit-app/upstream.patch` (`src/fredo-editor-bridge.ts`) and the
  regenerated bundle chunks carrying the bridge; quote each rule.
  - EXPECTED: at most ONE pending snapshot (newest create/edit replaces the older); the snapshot
    stores the change's post-state digest; `undoLastChange()` returns true and reverts ONLY when
    the current state equals that digest, else clears and returns false; `loadDesign` clears the
    snapshot; `saveDesign` leaves it valid; the editor's Undo calls `undoLastChange()` first with
    native fallback; `createDesign`/`editCode` record a snapshot on success only.
  - FAIL IF: a second snapshot is kept; no digest comparison; `loadDesign` does not clear;
    `saveDesign` clears; the editor's Undo bypasses the bridge; or the bundle differs from the
    patch. Mutation: delete the digest comparison or the load clear → the pin and F-73's stale
    clause redden.

- [ ] **F-73 (R-2.5, ST-3a, ST-2a) [live]** — the editor's own Undo reverts a confirmed create/edit;
  a later state change makes the pending undo stale; save registers no undo and load clears the
  snapshot.
  Steps: bound companion; confirm a `code.edit` (A → B) → invoke the editor's Undo (SendInput key
  from the UIA bounds) → capture/UIA; confirm a `design.create` (name) → invoke Undo; stale-safe:
  confirm an edit, make a later edit in the editor, invoke Undo; confirm a save then Undo; confirm
  a load then Undo.
  - EXPECTED: Undo reverts the code to A and reverts the created design; the stale pending snapshot
    does NOT re-apply the earlier bridge change (the bridge answered false; mechanism pinned by
    F-72); a save leaves the preceding edit undoable; after a load the pending snapshot is cleared
    and Undo does not resurrect the replaced design.
  - FAIL IF: Undo does not revert a confirmed create/edit; a stale snapshot reverts a moved state;
    save clears the pending undo; or a post-load undo brings the replaced design back.

- [ ] **F-74 (R-2.6, ST-1a, ST-2a) [live]** — the saved-design library: save (overwrite), list
  (ordered), load (replace), working design and `/api/files/*` unchanged.
  Steps: with a working design named and non-empty files — confirmed `design.save {name: "Blink
  Blaster"}`; read probe `-Action DesignFile -Saved` and `-Action DesignFile -Saved -DesignId <id>`;
  save again with
  changed files and the same name; save with `name` omitted; read `getState().savedDesigns` and
  `GET /api/designs/list` through the bridge/access log; confirmed `design.load {designId}`; run
  the existing editor save flow (F-28); list the data dir.
  - EXPECTED: `designs/saved/<designId>.json` with `designId` matching `^[a-z0-9][a-z0-9-]*$`
    (≤64) and stable per name; the file carries the working files, name, rfc3339 `updatedAt`; a
    same-name save overwrites the same file (no second file); an omitted name uses the working
    design's name; the list is ordered ascending by `design_id` with `name`/`updated_at`/
    `file_count`; load replaces the working design's files+name, rewrites `designs/default.json`
    and the editor displays the loaded design; the `/api/files/*` flow (F-28) still works and
    `designs/default.json` keeps `{version, id, name, files, updatedAt}`; the save/list/load flow
    creates no `exports/` entry (an export route exists on this slice — F-80).
  - FAIL IF: a write lands outside the data dir or without a slug; the saved file lacks the
    files/name/updatedAt; a same-name save creates a second file or keeps stale files; the list is
    unordered; load does not replace/display; `/api/files/*` regresses; or the save/list/load flow
    creates an `exports/` entry.

- [ ] **F-75 (R-2.7, R-3.2, ST-1) [live + structural] — RE-CUT by Spec #3584 (Slice 2B-1)** — the
  design routes AND the Slice 2B-1 export write route apply the existing
  loopback/auth/CORS/access-log/error contract.
  Steps: LIVE — probe `-Action Http -Port <P> -Path /api/designs/list` (no token); probe
  `-Action Http -Port <P> -Method POST -Body "{\"name\":\"x\"}" -Path /api/designs/save` (no
  token); the same for `/api/designs/load`; read `-Action AccessLog`; `-Action Listeners`; drive
  F-79's 404 line; STRUCTURAL — read `main.rs` route table/handlers and `store.rs`.
  - EXPECTED: the three no-token probes answer `HTTP=401` with `{"error":{"error_code":
    "unauthorized",…}}` and write NO file (auth precedes routing, `main.rs:425,434`); authorized
    responses carry `Access-Control-Allow-Origin` = the shipped origin and `Vary: Origin`;
    access-log lines are `<method> <path> <status>` with no token; `LISTENER local=127.0.0.1:<P>`;
    invalid `design_id`/missing field → 400 `invalid_request`; unknown saved id → 404 `not_found`;
    500 body → `internal_error`; structural: `designs_save`, `designs_list`, `designs_load` wired
    as `POST /api/designs/save`, `GET /api/designs/list`, `POST /api/designs/load`; `store.rs` has
    `save_design_copy`, `list_saved_designs`, `load_design_copy`, `design_slug`,
    `SAVED_DESIGNS_SUBDIR = "saved"`, writes confined under `FREDO_LOCAL_BACKEND_DATA_DIR`; plus
    the Slice 2B-1 export route `POST /api/exports/write` with `Store::write_export` / `EXPORTS_DIR`
    (F-80..F-84); the existing routes are unchanged.
  - FAIL IF: a new route answers 200 without a token or writes on a no-token POST; CORS/`Vary`
    missing; a log line carries the token or an external host; a write leaves the data dir; an
    error code outside the vocabulary; or an existing route changed.

- [ ] **F-CODE-1b `[pin]` (R-2.3, ST-5) [live]** — the pinned direction `Code Payload Ledger` is
  what the code payload group paints.
  Steps: RENDERED leg on the real dialog for a confirmed-gate `tscircuit.code.edit { code }` with a
  code longer than 192 chars: read the group's rendered props/styles on `main` and the capture;
  structural corroboration: read `OrderConfirmation.tsx`.
  - EXPECTED: the group box is the shipped `Box` — 8px (`p="2"`), `borderRadius="4px"`,
    `gap="6px"`, 1px `border.subtle` on `bg.canvas`; the scroll region is mono 12px / line-height 1.6
    with `tabSize` 4; the label and byte summary are 11px `fg.muted`; the three static states
    (present, `(empty)`, `(missing)`) author NO transition/animation; exactly ONE `[role="group"]`
    scroll region in the dialog.
  - FAIL IF: a framework default replaces the named traits — a default radius (8px+), default 16px
    spacing, the product sans font for the scroll region, a missing 1px `border.subtle` on
    `bg.canvas`, or a second scroll region; or a state animates. Mutation: swap
    `borderRadius="4px"` for `borderRadius="md"` or add a second `overflowY="auto"` container →
    red.

- [ ] **F-CODE-1 (R-2.3, ST-5, ST-3a) [live]** — the realistic-code edit is shown in full before it
  runs; confirm applies it; decline is a no-op.
  Steps: bound companion; editor open with a realistic design; ask to edit the code with a code
  longer than 192 painted chars and ≤16 384 UTF-8 bytes → read the dialog DOM on `main`; then
  Confirm → read outcome/editor/preview; CONTROL: repeat and Cancel (or Escape).
  - EXPECTED: the dialog shows the step `1. Edit circuit code` (`changing`, undoable, action id in
    mono, no `name: value` line); the payload group labelled `The circuit code that will be
    applied`; the byte summary row; the undoable notice; footer Cancel / `Run Edit circuit code`;
    `[data-order-payload]` = `JSON.stringify(code)`; `[data-order-payload-bytes]` = UTF-8 byte
    length; the scroll region's textContent contains the FULL code (equal to
    `renderPayloadGlyphs(code)`, including an end sentinel — never a clipped row or truncated
    preview); `role="group"`, `aria-label` = the label, `tabIndex=0`; ZERO `[data-order-submit]`,
    ZERO `[data-order-session]`, no `Then Enter` text anywhere; the editor's code unchanged until
    Confirm; Confirm → outcome `performed`, editor shows the new code, preview re-renders;
    CONTROL: Cancel/Escape leaves the code unchanged, no access-log write, no grant minted/consumed.
  - FAIL IF: any part of the code is missing from the DOM; the scroll region is clipped or there is
    a second scroll region; the attributes are absent or the bytes are char-counted; the label
    differs; a submit/session/`Then Enter` claim appears; the editor changes before Confirm;
    confirming does not apply the code; or the cancel path writes/changes anything.

- [ ] **F-CODE-2 (R-2.3, ST-5, ST-3a) [live + seam]** — the `(empty)` and `(missing)` states and the
  confirm outcome of an empty edit.
  Steps: LIVE — (a) `tscircuit.code.edit { code: "" }` → read the dialog; Confirm; (b)
  `tscircuit.design.create { name: "Blink" }` → read the dialog; Confirm. SEAM — the QA-owned
  `OrderConfirmation.test.tsx` code cases (listed in the plan's `## QA Expert` section).
  - EXPECTED: (a) the dialog shows `(empty)`, `data-order-payload` `""`,
    `data-order-payload-bytes` `0`, the loud line `The circuit code is empty - nothing will be
    applied.`, the byte summary `0 bytes - 1 line - no control characters`, no submit row, no
    session line; Confirm → handler answers `failed/invalid-arguments`, run halts, code unchanged,
    a later step records `not-run`; (b) the dialog shows the step's `name: Blink` line and the
    group painting `(missing)`, the loud line `The circuit code did not arrive - there is nothing
    to apply.`, `data-order-payload`/`data-order-payload-bytes` ABSENT, no byte summary, no submit
    row, no session line, still confirmable → Confirm → `performed`; the unit cases assert the
    glyphs/lines/attr absence and the declaration-driven payload kind (a payload-less action
    renders no group; a declaration naming both `text` and `code` renders the TEXT branch).
  - FAIL IF: a glyph/line is absent or borrows the terminal wording; an attribute is fabricated for
    missing; a submit/session line renders; the empty Confirm does not halt; create-without-code
    is unconfirmable; or the unit cases are absent/red.

- [ ] **F-CODE-3 (R-2.4, R-3.1, ST-5) [live + seam]** — the 16 384-byte `code` bound, the 192-char
  other-args bound, the one-payload rule across `text`/`code`, and the shipped `text` branch
  unchanged.
  Steps: LIVE — (a) `tscircuit.code.edit { code }` of 16 385 UTF-8 bytes → observe refusal before
  the gate; (b) exactly 16 384 bytes → dialog shows it in full (F-CODE-1); (c)
  `tscircuit.design.create { name: 200 chars, code: 600 chars }` → refusal; `name: 186 chars` plus
  a ≤16 384-byte code → admitted; (d) two payload-bearing steps (`code`+`code`, or `text`+`code`)
  → `second-payload`; `code.edit` + `design.read` → admitted; (e) second payload + over-bound →
  `over-budget`. SEAM — QA-owned `orderRun.test.ts` and `OrderConfirmation.test.tsx` code cases
  (listed in the plan's `## QA Expert` section); purity sweep
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File
  .opencode/tests/order-classification/sweep-order-module-purity.ps1"`.
  - EXPECTED: 16 385 bytes refuses with the shipped sentence `I can't show you exactly an argument
    too long to show you in full would do in tscircuit Editor, so I did not run it.` — no dialog,
    no handler/bridge call, design unchanged; 16 384 bytes admitted; the multi-byte boundary
    (`é` × 8192 = 16 384 bytes admitted; `é` × 8192 + `a` = 16 385 refused) proves UTF-8 bytes;
    non-string `code` refused; `code` excluded from the 192 lines while other args stay bounded;
    one payload-bearing step across `text`/`code`, precedence `over-budget` before
    `second-payload`; the `text` branch byte-identical (existing payload cases green with their
    assertions unmodified — the one intended re-cut is the `_motionReduce` file-wide count); the
    purity sweep reads three modules (incl. `orderRun.ts`), 0 forbidden imports, `RESULT: PASS`,
    positive control fired.
  - FAIL IF: 16 385 reaches the dialog or 16 384 refuses; chars/UTF-16 units are counted; a
    non-string code is admitted; `code` is counted in the 192 lines or excluded from the payload
    count; one `text` + one `code` step is admitted; precedence flips; a new cause/sentence
    appears; an existing `text` assertion changed; or the purity sweep hits/fails its control.

- [ ] **F-76 (R-3.1, R-3.2, R-3.3, R-3.5, ST-1) [structural] — RE-CUT by Spec #3587 (Slice 2B-2)**
  — every other gate invariant is preserved;
  the gate change is ONLY the bounded `code` disclosure.
  Steps: `git diff origin/main HEAD --stat -- apps/ui/src/shared/order/orderReply.ts
  apps/ui/src/shared/order/orderDispatch.ts apps/ui/src/shared/order/confirmGate.ts
  apps/ui/src/shared/order/actionRisk.ts apps/ui/src/shared/order/orderFlight.ts`; Read
  `orderRun.ts` constants and `orderReply.ts` sentence; Read
  `apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`; run the shipped pins
  (`pnpm --filter @fredo/ui test:run orderDispatch useOrderSkillDispatch orderScopeSeparation
  confirmGate`; the shipped offer pins).
  - EXPECTED: the five listed gate modules are UNCHANGED (empty diff); `ORDER_RUN_MAX_STEPS = 8`,
    `ORDER_RUN_MAX_STEP_TEXT = 192`, `ORDER_RUN_PAYLOAD_ARG_NAME = 'text'`,
    `OrderRunUnrenderableCause` (over-budget or second-payload) and `orderRunUnrenderableReply`
    unchanged; `order_offer.rs` unchanged (offer exactly `action` + optional `arguments`, no
    confirmation-shaped property); observe-only refuses every act while permitting
    catalogue/observation reads; grants are user-minted and single-use
    (`ORDER_GRANT_LIMIT = 20`); one gate decision per run; halt-on-first-failure with later
    `not-run`; `unknown` fail-closed; closed risk vocabulary; the editor's `orderActionCount` is 7
    and all seven rows `mode: 'local'`.
  - FAIL IF: a gate module changed; a gate constant or sentence changed;
    a new cause/refusal code; a confirmation-shaped offer property; an observe-only act allowed; a
    grant minted without the user's click; a later step runs after a failure; or a pin is
    red/deleted without replacement.

- [ ] **F-77 (R-3.4, R-5.1, ST-1) [structural + seam] — RE-CUT by Spec #3587 (Slice 2B-2)** — no
  second dispatch path or per-app skill; app-mode prompt/context stay data, never authority.
  Steps: Read `main.js` (app-mode declaration, prompt literal, context provider, the one
  `fredo-order-step` listener); run harness cases `app-mode-declared`, `context-entries`,
  `context-caps`, `context-saved-caps`.
  - EXPECTED: no second listener, per-app skill file or invoke path; the prompt is ≤4096 UTF-8
    bytes, carries no `RULE:` line and none of the seven declared action ids, states the
    prompt/context are information not permission, and mentions the saved designs context; the
    context adds `design.saved` (comma-joined `savedDesigns[].designId` ascending, ≤512 chars,
    omitted when longer) and `design.savedCount` (decimal count); `design.saved` is emitted after
    `preview.error` and before `design.files`; the serialized context is ≤8192 bytes; the harness
    cases pass.
  - FAIL IF: a second dispatch path/per-app skill appears; the prompt exceeds 4096 bytes, carries
    `RULE:`/an action id, or claims authority; a context key is missing/extra or exceeds its cap;
    or a harness case is red.

- [ ] **F-78 (R-4.2, R-4.1, ST-1, ST-3) [structural] — RE-CUT by Spec #3584 (Slice 2B-1),
  RE-CUT by Spec #3587 (Slice 2B-2)** — no rebuild is owed on this slice: the #3584 build
  artifacts are placed and identified; budgets and absence scans green; std-only backend.
  Steps: read the posted `## Developer ST-1 — verification`, `## Developer ST-2 — verification`,
  `## Developer ST-3 — verification` and `## Developer ST-4 — verification` comments on issue
  #3584 (the #3584 build records, which stand); verify the `build-backend.ps1` EXE_SHA256 (built and staged), the
  package entry/total/max measurements; `Cargo.toml` (no `[dependencies]`); the
  `build-tscircuit-app.mjs` exit/toolchain/commit/bundle list/budgets/absence hits; the absence
  scan over `third-party-apps/tscircuit-editor` with `slice1-absence-tokens.txt` (the
  `slice2b1-absence-tokens.txt` scan is RETIRED by Spec #3587) and the stale-claim scan with
  `slice2b2-stale-claims.txt`; Read `build-backend.ps1` and `build-tscircuit-app.mjs` (unchanged).
  - EXPECTED: the four #3584 build comments present with exit 0; the staged exe's SHA-256 equals
    the built output's; the crate is std-only; the bundle is within ≤4,096 entries / ≤256 MiB
    total / ≤64 MiB per file with numbers; the absence scan and the stale-claim scan report
    `HITS: 0` with `SCANNED:`/`EXCLUDED:`; neither build script changed (`git diff origin/main HEAD
    --stat -- scripts/tscircuit-app/build-backend.ps1 scripts/tscircuit-app/build-tscircuit-app.mjs
    scripts/tscircuit-app/backend/Cargo.toml` EMPTY); only JSON/JS/Markdown changed on this slice
    (no Rust/TS build owed; the harness import proves `main.js` parses).
  - FAIL IF: a #3584 comment is absent/non-zero-exit; the staged SHA differs; a dependency appears;
    the bundle was hand-edited/over budget; a scan hits or lacks `SCANNED`; or a build script
    changed.

- [ ] **F-DOC-1 (R-5.1, ST-3a) [structural]** — the package README re-cut (full sentence list in
  the plan row; quote each sentence with `[NEW]`/`[RETAINED]` and its polarity/case mode; run
  `guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens
  .opencode/tests/tscircuit-editor-app/fixtures/slice2a-stale-claims.txt` → `HITS: 0`).

- [ ] **F-DOC-2 (R-5.2, ST-3) [structural] — RE-CUT by Spec #3587 (Slice 2B-2)** — the
  `docs/ARCHITECTURE.md` tscircuit bullet re-cut (seven rows, `orderActionCount: 7`, export arm,
  extended tokens, inverted absence claims) with the whole bounded `code` disclosure contract
  (quote each `[NEW]`/`[RETAINED]`/`[GUARD]` sentence; `git diff origin/main HEAD --stat -- docs/`
  names only ARCHITECTURE + SECURITY + FAQ).

- [ ] **F-DOC-3 (R-4.4, ST-3) [structural] — RE-CUT by Spec #3587 (Slice 2B-2)** — the
  `docs/SECURITY.md` companion-orders bullet for the bounded `code` disclosure plus the additive
  declared-export-row sentence (quote the bullet and the preserved protections; `[RETAINED]`
  existing protections byte-identical; the export row is `changing`, not undoable, writes only
  through `POST /api/exports/write` under the existing #3504 consent).

- [ ] **F-DOC-4 (R-4.1, R-4.2, R-4.4, ST-1, ST-3) [structural] — RE-CUT by Spec #3584 (Slice 2B-1),
  RE-CUT by Spec #3587 (Slice 2B-2)** — preservation and scope controls: `docs/authoring-applications.md`
  diff EMPTY; `provenance.json`, `NOTICE`, `docs/THIRD_PARTY_NOTICES.md` and `credits.generated.ts`
  zero-diff on this slice (the #3584 co-change is on `origin/main` — F-61); `pnpm --filter @fredo/ui
  test:run -- src/applications/settings-app/credits` green with its assertions quoted; the 40-hex
  upstream commit is one value; the `slice1-absence-tokens.txt` scan over
  `third-party-apps/tscircuit-editor` reports `HITS: 0` with `SCANNED:`/`EXCLUDED:`; the
  `slice2b2-stale-claims.txt` scans over `docs` and `third-party-apps/tscircuit-editor` report
  `HITS: 0` with `SCANNED:`/`EXCLUDED:`; the `slice2b1-absence-tokens.txt` scan is RETIRED (no row
  scans it).

- [ ] **A11Y-FOCUS (R-2.3, ST-5) [live]** — focus visibility on the code payload scroll region and
  the dialog's two controls, in BOTH presets.
  Steps: with the code dialog open on `main`: explicitly focus the `tabIndex=0` `role="group"`
  region, then the Cancel control, then the `Run <label>` control (G-629); read
  `getComputedStyle(el)` for each: `outlineStyle`, `outlineWidth`, `outlineOffset`, the computed
  `outlineColor` normalised through a probe node, and the resolved `accent.focusRing` token value
  normalised the same way; repeat in the dark preset.
  - EXPECTED: each focused element shows a visible ring: `outline: 2px solid` with colour equal to
    the resolved `accent.focusRing` in both presets (never the stock framework palette gray); the
    ring is the element's own `_focusVisible` prop (`chakra.div` / `chakra.button` primitives — no
    recipe layer decides it).
  - FAIL IF: keyboard focus shows NO visible ring, or the ring colour is the framework default
    gray rather than the resolved `accent.focusRing`, in either preset; or a static element paints
    a focus ring. Mutation: drop `_focusVisible` from the scroll region or map it to the default
    palette → red.

- [ ] **A11Y-REDUCED-MOTION (R-2.3, ST-5) [live]** — both dialog slots suppress their recipe
  animation under the reduce preference; the QA-owned unit pin binds both slots.
  Steps: with the reduce preference in force (`matchMedia('(prefers-reduced-motion: reduce)')
  .matches` true; the live flip is undrivable with the driver), read the loaded CSSOM/computed
  style on the dialog's `Dialog.Content` AND `Dialog.Backdrop` slots in the code dialog; run the
  QA-owned `OrderConfirmation.test.tsx` backdrop mirror pin; read `OrderConfirmation.tsx`.
  - EXPECTED: both slots carry `_motionReduce={{ animation: 'none !important' }}` so neither the
    content recipe's scale/fade nor the backdrop recipe's fade runs under reduce; the payload group
    and its three states author no animation/transition; the unit pin asserts both anchored opening
    tags carry the exact `REDUCE_FRAGMENT`, the file-wide fragment count is 3 (two slots → split
    length 3), the content tag carries one `_motionReduce`, and the planted-defect controls
    (removed fragment; weakened `animation: 'none'`) each defeat the pin.
  - FAIL IF: either slot animates under reduce or lacks `_motionReduce`; the backdrop suppression
    is missing; the unit pin or its controls are absent/vacuous; or a code payload state authors an
    animation. Defect world: the backdrop still fades (`fade-in`, slow) under reduce (the G-663
    reading at the installed recipe).

- [ ] **A11Y-TARGET-SIZE (R-2.3, ST-5) [live]** — the dialog's interactive controls measure at least
  24x24 CSS px.
  Steps: with the code dialog open on `main`, read each interactive control's bounding box (Cancel
  and `Run <label>`); record the scroll region (`tabIndex=0` static text region) as context only,
  not scored; locate a decorative non-interactive element (the 16px `aria-hidden` warning icon).
  - EXPECTED: Cancel and `Run <label>` each measure ≥24×24 CSS px on both dimensions; the
    decorative icon is NOT scored and MUST NOT fail this row (AC5).
  - FAIL IF: an interactive control measures below 24×24 CSS px on either dimension; or the row
    fails on a decorative non-interactive element instead of a control.

---

## Slice 2B-1 (Spec #3584) — the offline export substrate: the local-backend export write route, bridge v3 fabrication composition + bundled converters, the rebuilt/staged backend binary and converter provenance

> Every case below is the Slice 2B-1 QA Plan as `- [ ]` cases (same ids and order as the plan's
> `## QA Expert` → `### QA Plan` table): `F-80`..`F-99`. **Row ids are PROVISIONAL**, reserved at
> the tail read (`F-79` / `F-DOC-4` / `A11Y-TARGET-SIZE`) at the tested tip (G-549).
>
> **QA-authored (no ST ships them):** `scripts/tscircuit-export-probe.ps1` (the live route
> harness), `fixtures/slice2b1-absence-tokens.txt`, this section, and the re-cut rows
> (`F-57`, `F-58`, `F-61`, `F-62`, `F-74`, `F-75`, `F-78`, `F-DOC-4`, `R-21`, `R-29`, `R-32`,
> `S-25`). **Pre-state for live rows:** the `README.md` Slice 2A pre-state (addon folder →
> `<repo>/third-party-apps`; grant `high-risk.local-backend` AFTER the final manifest bytes;
> `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`; probe
> `-Action SelfTest` first-green) + the new harness first-green leg:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action SelfTest"`
> → `SELFTEST=pass positive=true negative=true pid=<n>`, `EXITCODE=0`.
> **Harness invocation (the live route rows F-80..F-85 / F-94):**
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action ExportMatrix"`
> — it launches the staged `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` with
> its own fresh loopback port, bearer token and scratch data dir under
> `.opencode/tmp/3584/export-probe/<run>/`, prints `EXE=`, `EXE_EXISTS=true`, `EXE_SHA256=`,
> `DATA_DIR=`, `PORT=`, `CASE <name> PASS|FAIL`, `ACCESS_*` / `TOKEN_HITS=` / `BODY_HITS=` and
> `RESULT=pass PASSED=<n> FAILED=0 EXITCODE=0`.
>
> **Named limitations (carried, not hidden — RE-CUT by Spec #3587, Slice 2B-2):**
> - **Bridge v3 is called by the wrapper's export arm on the Spec #3587 tip (F-100..F-110 /
>   F-113):** `exportManufacture`, its no-circuit guard, argument/format validation, failure
>   mapping and the resolver seam are STILL bound by the structural pins F-86..F-90 / F-92 (and
>   F-62) because the framed `fredoapp` document's JS is unreachable (`tauri_webview_*` does not
>   reach `installed-*` child windows; `window-a11y.ps1` is UIA) — the handler's forwarding of the
>   bridge's tokens is the seam rows' subject (F-109/F-110), the live export leg is F-113 (the
>   wrapper's confirmed export through the companion) and the editor's own Fabrication Files
>   control flow is F-91.
> - **Offline lever** (carried): the OS-level network-disconnect toggle is not in the tester
>   sandbox (G-414); the machine-checkable half is the access-log zero-hit reading + the absence
>   scans + the served `connect-src`.
> - **Token value** (carried): the app's per-instance token is never readable; a 200 in
>   `backend-access.log` proves attachment. The route harness uses its OWN scratch token and
>   checks `TOKEN_HITS=0` on the log it produces.
> - **Docs re-cut by Spec #3587 (D-SA-5 closed):** `docs/ARCHITECTURE.md`, `docs/FAQ.md` and
>   `third-party-apps/tscircuit-editor/README.md` were re-cut in this slice (F-59/F-60/F-100..F-104);
>   they now record the seven declared rows, bridge v3 with a caller, the export handler arm, the
>   extended tokens and the inverted absence claims.
> - **Harness not executed at authoring:** authored in the planning dispatch (no shell run grant,
>   G-314); the `-Action SelfTest` first-green leg runs before the first case in the testing round.

- [ ] **F-80 (R-1.1, ST-1) [live]** — a valid confirmed export write stores the files only under
  `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` and answers the documented 200
  envelope.
  Steps: run the harness `-Action ExportMatrix`; quote `CASE write-valid-*`, `write-client-design-*`,
  `write-repeat-*`, `write-empty-content-*`, `write-limits-*`, `write-path512-*` and the
  `fallback-default-*` cases. Shipped call chain reached by the harness POST:
  `handle_connection` (bearer gate) -> `route("POST", "/api/exports/write")` -> `exports_write` ->
  `Store::write_export` -> `fs::create_dir_all` + `fs::write` under `exports/<designId>/<exportId>/`
  -> `log_access`.
  - EXPECTED: `write-valid`: HTTP 200, `{"export":{"design_id":"blink-blaster","export_id":"export-probe-1",
    "files":["gerber/F_Cu.gbr","bom.csv","pick_and_place.csv"],"file_count":3}}`,
    `Access-Control-Allow-Origin: http://fredoapp.localhost`, `Vary: Origin`; the three files exist
    at `<DATA_DIR>/exports/blink-blaster/export-probe-1/{gerber/F_Cu.gbr,bom.csv,pick_and_place.csv}`
    with the exact request content (`gerber/F_Cu.gbr` = `G04 PROBE-BODY-SENTINEL*`);
    `write-client-design` (body adds `"design_id":"evil"`): response `design_id` is still
    `blink-blaster` and `<DATA_DIR>/exports/evil` does not exist;
    `write-repeat` (same `export_id`, changed `bom.csv` + new `gerber/F_Cu.gbr`): changed file
    replaced, sibling `pick_and_place.csv` kept;
    `write-empty-content`: 0-byte `empty.txt` exists;
    `write-limits`: 64-char export id + 64 files -> 200 `file_count: 64`;
    `write-path512`: a 512-char path -> 200 and the file exists;
    `fallback-default` (fresh data dir with no `designs/default.json`): `design_id: "default"` and
    `exports/default/export-fallback-1/bom.csv` exists.
  - FAIL IF: the route answers 404/500; any file lands outside `exports/<designId>/<exportId>/`;
    the client-supplied `design_id` is used; response keys/order differ; a repeated `export_id`
    deletes a sibling; or a boundary-valid path/id is refused.
    Defect world: pre-slice, every POST answers 404 `not_found` and no `exports/` directory exists.

- [ ] **F-81 (R-1.2, ST-1) [live]** — the route sits behind the existing loopback bearer gate: an
  absent or wrong token is `401 unauthorized` and writes nothing.
  Steps: quote `CASE health-no-token-*`, `preflight-*`, `write-no-token-*`, `write-wrong-token-*`,
  `auth-refusal-no-new-entry`.
  - EXPECTED: `GET /api/health` without token -> `401` `{"error":{"error_code":"unauthorized",...}}`
    (probe reaches the right server); `OPTIONS /api/exports/write` without token -> `204` with the
    shipped CORS origin (the existing preflight exemption, control the gate is not the whole
    server); `POST /api/exports/write` without token -> `401 unauthorized`; with a wrong token ->
    `401 unauthorized`; the `exports/blink-blaster` entry snapshot is unchanged after both refusals
    (no directory/file created).
  - FAIL IF: a write route answers 200 without/with a wrong token; an export directory appears;
    the error body differs; or `OPTIONS` requires auth (the existing contract would have
    regressed).

- [ ] **F-82 (R-1.3, ST-1) [live]** — export_id / files shape / entry shape / containment
  validation refuses with `400 invalid_request` and performs no write and creates no directory.
  Steps: quote the `CASE refuse-*` lines and `refusals-no-new-entry`; the controls are `write-valid`
    (F-80), `write-path512` (512 accepted) and `write-limits` (64 files accepted).
  - EXPECTED: every one of the 28 refusal cases answers `400 invalid_request`: export id missing /
    empty / uppercase `Export-1` / leading hyphen `-lead` / 65 chars / non-string; files missing /
    empty array / object not array / 65 entries; entry not object / missing path / non-string path
    / missing content / non-string content; paths `""` / `/abs/file.csv` / `../escape.csv` /
    `a/../../escape.csv` / `a/./b.csv` / `a//b.csv` / `a/` / `a\b.csv` / `C:evil.csv` / `a:b.csv` /
    513 chars / control char U+0001 / duplicate `bom.csv`; the `exports/blink-blaster` directory
    entry list is byte-identical before and after the refusal block (no new dir; nothing written).
  - FAIL IF: any vector answers non-400; a refused request creates a directory or file; the error
    code differs; or a boundary-valid input is refused. Defect world: a route without containment
    writes `../escape.csv` outside the export dir (or answers 200 for a traversal).

- [ ] **F-83 (R-1.4, ST-1) [live]** — malformed JSON, wrong method/path, oversize body and a
  filesystem failure map to the existing error vocabulary, and no file is written outside the
  export directory.
  Steps: quote `CASE write-malformed-json-*`, `write-empty-body-*`, `write-get-method-*`,
    `write-unknown-route-*`, `write-payload-too-large-*`, `write-fs-failure-*`,
    `write-after-500-*`, `final-health-*`.
  - EXPECTED: malformed body `{not json` -> `400 invalid_request`; empty body -> `400
    invalid_request`; `GET /api/exports/write` (token) -> `404 not_found`; `GET /api/exports/nope`
    (token) -> `404 not_found`; raw header-only POST with `Content-Length: 67108865` + token ->
    `413` body contains `payload_too_large`; the 500 lever (directory pre-created at
    `exports/blink-blaster/export-probe-fs/bom.csv`, POST that export id) -> `500 internal_error`;
    a following valid POST (`export-probe-after-500`) -> `200` (server healthy); no directory is
    created for the 400/404/413 refusals.
  - FAIL IF: any status/code differs; the 413 or 500 arms leave the server unusable; a file lands
    outside the export directory; or the 400/404/413 arm creates a directory.
    Defect world: pre-slice `POST /api/exports/write` answers 404 for every body (no route).

- [ ] **F-84 (R-1.5, ST-1) [live]** — the backend appends one `<method> <target> <status>` line
  per request to `<DATA_DIR>/backend-access.log`, never the token and never the body.
  Steps: quote the `CASE access-log-*` lines and the `ACCESS_LOG=`, `ACCESS_LINES=`,
    `ACCESS_MALFORMED=`, `ACCESS_NON_API=`, `ACCESS_EXTERNAL=`, `TOKEN_HITS=`, `BODY_HITS=` lines
    from the run; also cross-read with the read-only probe `-Action AccessLog -DataDir <DATA_DIR>`.
  - EXPECTED: `ACCESS_MALFORMED=0` (every line has exactly 3 whitespace-separated fields),
    `ACCESS_NON_API=0`, `ACCESS_EXTERNAL=0`, `TOKEN_HITS=0` (the harness token never appears),
    `BODY_HITS=0` (the body sentinel `PROBE-BODY-SENTINEL` never appears); the log contains
    `POST /api/exports/write 200`, `POST /api/exports/write 401`, `POST /api/exports/write 400`,
    `POST /api/exports/write 500`, `GET /api/exports/write 404`, `GET /api/exports/nope 404`,
    `OPTIONS /api/exports/write 204`, `UNKNOWN / 413` (the existing header-level refusal line),
    `GET /api/health 401`; `ACCESS_LINES` counts every request made.
  - FAIL IF: a request has no line; the token or a body sentinel appears; a line names an external
    host; or a status in the log differs from the response.

- [ ] **F-85 (R-1.6, ST-3, ST-1) [live]** — the staged
  `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` serves the route and is the
  `--release --locked` build of the ST-1 sources.
  Steps: the `-Action ExportMatrix` default run prints `EXE=` (ends with
    `third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe`), `EXE_EXISTS=true`,
    `EXE_SHA256=`; read the posted `## Developer ST-3 — verification` comment on issue #3584 (`EXE_SHA256=`,
    `RESULT=OK`, `ZIP_BUDGET_WITHIN=<n>`); run
    `git diff origin/main HEAD --stat -- third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe scripts/tscircuit-app/backend/src/main.rs scripts/tscircuit-app/backend/src/store.rs`
    and `git diff origin/main HEAD --stat -- scripts/tscircuit-app/build-backend.ps1 scripts/tscircuit-app/backend/Cargo.toml`.
  - EXPECTED: the harness run against the staged binary reports `RESULT=pass` with `write-valid-*`
    PASS (the route exists in the staged binary); `EXE_SHA256` equals the `EXE_SHA256=` recorded
    in the ST-3 comment; the ST-3 comment records `RESULT=OK` and `ZIP_BUDGET_WITHIN`; the diff
    names the binary + the two ST-1 sources; `build-backend.ps1` and `Cargo.toml` are unchanged.
  - FAIL IF: the staged binary answers 404 on the route (stale binary); the sha differs from the
    ST-3 recording; the ST-3 comment is absent or non-OK; or the build script / Cargo manifest
    changed. Defect world: the staged binary predates ST-1's route source (a source build passes
    while the packaged exe still answers 404).

- [ ] **F-86 (R-2.1, ST-2) [structural]** — the installed `globalThis.tscircuitDynamicImportResolver`
  serves exactly the three bundled converters and delegates every other module name.
  Steps: Read `scripts/tscircuit-app/upstream.patch` (the new `src/fredo-export-converters.ts` hunk
  and the `src/main.tsx` import hunk) and the regenerated
  `third-party-apps/tscircuit-editor/editor/**` chunks; quote the matched lines:
  `TSCIRCUIT_CONVERTER_MODULES` = `["circuit-json-to-gerber","circuit-json-to-bom-csv","circuit-json-to-pnp-csv"]`;
  the resolver handler returns the bundled module for those three ids only and calls the previously
  installed resolver else `fallback(name)` for every other name; the install guard makes a second
  install a no-op (no double wrap); the installer is imported and called at bundle boot from the
  patched `src/main.tsx`; the regenerated bundle carries the three module ids + a
  `tscircuitDynamicImportResolver` assignment. Live corroboration: F-91's zero
  `/api/circuit-json-to-*` and zero `/api/.../+esm` access-log lines.
  - EXPECTED: each quoted line is present in both the patch source and the regenerated bundle
    chunk; the id set is exactly 3; the fall-through branch delegates; the boot import is present.
  - FAIL IF: a fourth id is handled; a non-listed name is swallowed (no previous-resolver /
    `fallback(name)` delegation); a double wrap exists; the installer is never called at boot; or
    the bundle lacks the assignment/ids. Mutation: replace the delegation with the bundled module
    for all names, or drop the `main.tsx` import → the quoted pin reddens.

- [ ] **F-87 (R-2.2, ST-2) [structural]** — `exportManufacture` composes Gerber/BOM/pick-and-place
  through the bundled converters with the documented options, order and format subsets, POSTs
  `{export_id, files}` to `/api/exports/write` and resolves the documented result.
  Steps: Read `scripts/tscircuit-app/upstream.patch` (`src/fredo-editor-bridge.ts` +
  `src/fredo-export-converters.ts` hunks) and the regenerated bundle chunks; quote each contract
  line:
  - `TSCIRCUIT_EXPORT_FORMATS` = `["all","gerber","bom","pnp"]`, default `"all"`;
  - `convertCircuitJsonToGerberFiles(circuitJson, { flip_y_axis: false })` -> `gerber/<filename>`
    per `[filename, text]` entry; `convertCircuitJsonToBomRows({ circuitJson })` +
    `convertBomRowsToCsv(rows)` -> `bom.csv`; `convertCircuitJsonToPickAndPlaceCsv(circuitJson, { supplier: "jlcpcb" })`
    -> `pick_and_place.csv`; composed order gerber entries, then `bom.csv`, then
    `pick_and_place.csv`; format subsets: omitted/`all` = all three groups, `gerber` = gerber
    entries only, `bom` = `bom.csv` only, `pnp` = `pick_and_place.csv` only;
  - `TSCIRCUIT_EXPORTS_WRITE_PATH = "/api/exports/write"`; `fetch(path, { method: "POST", headers:
    { "content-type": "application/json" }, body: JSON.stringify({ export_id, files }) })`;
  - `exportId` = `"export-" + Date.now().toString(36) + "-" + <8 lowercase base36 chars>` (matches
    `^[a-z0-9][a-z0-9-]*$`, <= 64);
  - pre-check `window.__FREDO_INSTALLED__?.backend?.state !== "running"` -> `backend-unavailable`;
  - on HTTP 200 + a parsed `body.export.export_id` string + `body.export.files` string array ->
    `{ status: "performed", exportId, files }`.
  - EXPECTED: all lines quoted from the patch source and carried into the regenerated bundle; the
    three converter calls carry the exact options; the format selection matches the four-value
    matrix; the result shape matches.
  - FAIL IF: a path name/order differs; an option is omitted (`flip_y_axis: false`, `supplier:
    "jlcpcb"`); a format selects the wrong subset (e.g. `bom` still composes gerber entries); the
    POST body lacks `export_id`/`files`; or the result shape differs. Mutation: swap the
    `bom.csv`/`pick_and_place.csv` order, or omit `flip_y_axis: false` → the pin reddens.
  - NAMED LIMITATION (RE-CUT by Spec #3587): the bridge now has a caller — the wrapper's export arm
    (F-100/F-105/F-113) — but child-window JS is unreachable from the host runner, so this contract
    stays a structural pin; never credited as live evidence (the live leg is F-113).

- [ ] **F-88 (R-2.3, ST-2) [structural]** — the no-circuit guard: `lastCircuitJson` is retained by
  a successful render, cleared by an error render / a design-state replacement, and
  `exportManufacture` returns `{ status: "failed", detail: "no-circuit" }` with no POST when no
  circuit is rendered or the composed file list is empty.
  Steps: Read `upstream.patch` `src/fredo-editor-bridge.ts` + regenerated bundle; quote:
  `let lastCircuitJson: unknown = null`; `markEditorPreviewFinished(circuitJson)` assigns
  `lastCircuitJson = circuitJson` alongside `hasCircuitJson: circuitJson != null`;
  `recordPreviewError` and `applyLiveDesignState` set `lastCircuitJson = null`;
  `exportManufacture` checks `!Array.isArray(lastCircuitJson) || lastCircuitJson.length === 0`
  (and an empty composed list) and returns `{ status: "failed", detail: "no-circuit" }` BEFORE any
  compose/fetch call.
  - EXPECTED: all four sites quoted; the guard precedes the compose/fetch in the function body.
  - FAIL IF: the guard is absent/inverted; `recordPreviewError` or `applyLiveDesignState` does not
    clear the retained JSON (a stale circuit composes after an error/load); or a POST happens
    before the guard. Mutation: remove the `applyLiveDesignState` clear or the array/empty check →
    the pin reddens.

- [ ] **F-89 (R-2.4, ST-2) [structural]** — argument and format validation: non-plain-object
  `args` → `invalid-arguments`; unsupported/non-string `format` → `unsupported-format`; neither
  composes nor POSTs.
  Steps: Read `upstream.patch` `src/fredo-editor-bridge.ts` + bundle; quote the plain-object check
  on `args` (arrays/null/primitives rejected) and the `TSCIRCUIT_EXPORT_FORMATS.includes(format)`
  style membership check; quote that both failure returns precede the compose/fetch.
  - EXPECTED: `args` absent/undefined accepted; `args` present and not a plain object ->
    `{ status: "failed", detail: "invalid-arguments" }`; `format` present and not one of the four
    strings (incl. non-string) -> `{ status: "failed", detail: "unsupported-format" }`; no compose
    call and no POST in both arms.
  - FAIL IF: an invalid input reaches compose/fetch; a non-string format is coerced (e.g.
    `String(format)`); or another detail token is returned. Mutation: drop the plain-object check
    or replace the format membership test with truthiness → the pin reddens.

- [ ] **F-90 (R-2.5, ST-2) [structural]** — failure mapping: backend not running / network
  failure / non-2xx / missing-or-unreadable `export` object → `backend-unavailable`; a thrown
  converter or composition step → `handler-error`; every branch resolves, never rejects.
  Steps: Read `upstream.patch` `src/fredo-editor-bridge.ts` + bundle; quote the `try/catch` around
  the composition and the fetch-result mapping; quote the exact closed union
  `FredoTscircuitEditorExportFailure = "invalid-arguments" | "unsupported-format" | "no-circuit" |
  "backend-unavailable" | "handler-error"`; confirm every return is a resolved value/promise (no
  `throw` escapes the public method).
  - EXPECTED: the five tokens are the whole failure union; the catch maps a thrown compose step to
    `handler-error`; non-2xx or a body without a string `export.export_id`/string-array
    `export.files` maps to `backend-unavailable`; the method returns a resolved promise in every
    arm.
  - FAIL IF: an error escapes as a rejection; an unknown token appears; a non-2xx resolves
    `performed`; or the catch token is `backend-unavailable` for a thrown compose step. Mutation:
    remove the try/catch around the composition → the pin reddens.

- [ ] **F-91 (R-2.6, ST-2) [live + structural]** — the editor's own export control flow composes
  fabrication files offline through the bundled converters with no `/api/<name>/latest/+esm` or
  external request.
  Steps: LIVE — with the editor open on a rendered design (pre-state; if needed create/type a valid
  board per the F-23 recipe so the preview has a circuit), drive the editor's own Download menu →
  `Fabrication Files` via SendInput clicks at the UIA bounds (`overlay-evidence.ps1 -Action Click`
  receipts `FOREGROUND_AFTER_CLICK=<hwnd> title=[tscircuit Editor]`; shipped chain: the editor's
  download dispatcher -> `Promise.all` of the three dynamic loads -> the installed
  `globalThis.tscircuitDynamicImportResolver` serving the bundled modules -> `convertCircuitJsonToGerberFiles`
  / `convertCircuitJsonToBomRows`+`convertBomRowsToCsv` / `convertCircuitJsonToPickAndPlaceCsv` ->
  the zip); read the child UIA
  (`window-a11y.ps1 -TitleLike "tscircuit"`), native capture, and the read-only probe
  `-Action AccessLog -DataDir <env-root>/data/installed-apps-backend-data/tscircuit-editor`.
  If a native download dialog/save prompt appears (the composed zip succeeded), dismiss it — it is
  corroboration, not required. STRUCTURAL — run
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt"`
  and read the served document `connect-src`.
  - EXPECTED: the shipped busy toast `Preparing fabrication files...` appears and NO `Error
    Downloading Fabrication Files` toast; `ACCESS_EXTERNAL=0`, `ACCESS_NON_API=0`, ZERO log lines
    for `/api/circuit-json-to-gerber`, `/api/circuit-json-to-bom-csv`, `/api/circuit-json-to-pnp-csv`
    and ZERO `+esm` lines; the editor stays usable; the absence scan reports `HITS: 0`,
    `EXITCODE=0` with `SCANNED:`/`EXCLUDED:`; the document `connect-src` names only `ipc:`,
    `http://ipc.localhost`, `http://127.0.0.1:<P>`.
  - FAIL IF: `/api/circuit-json-to-*` or `+esm` request lines appear (defect world: the loader falls
    back to `/api/<name>/latest/+esm` → 404 + the `Error Downloading Fabrication Files` toast);
    the error toast appears; an external host appears in the log; or the policy admits an external
    origin. NAMED LIMITATION: the OS-level network-disconnect toggle is not in the tester sandbox
    (G-414) — the machine-checkable half above is the receipt.

- [ ] **F-92 (R-2.7, ST-2) [structural]** — the bridge is `version: 3`; `exportManufacture` is
  added with the pinned types/constants; every v2 member keeps its interface and behaviour.
  Steps: Read `upstream.patch` (`src/fredo-editor-bridge.ts` + `src/fredo-export-converters.ts`)
  and the regenerated bundle chunks; quote:
  `TSCIRCUIT_EDITOR_BRIDGE_VERSION = 3`; the `FredoTscircuitEditorBridge` interface and
  `createFredoTscircuitEditorBridge()` object carry `version: 3` plus exactly the v2 members
  (`getState`, `runPreview`, `createDesign`, `editCode`, `undoLastChange`, `saveDesign`,
  `loadDesign`) and the new `exportManufacture(args?: { format?: string }):
  Promise<FredoTscircuitEditorExportResult>`; global `"__FREDO_TSCIRCUIT_EDITOR__"` unchanged;
  types `TscircuitExportFormat`, `FredoTscircuitEditorExportFailure`,
  `FredoTscircuitEditorExportResult`, `TSCIRCUIT_EXPORTS_WRITE_PATH = "/api/exports/write"`,
  `TSCIRCUIT_EXPORT_GERBER_DIR = "gerber"`, `TSCIRCUIT_EXPORT_BOM_FILENAME = "bom.csv"`,
  `TSCIRCUIT_EXPORT_PNP_FILENAME = "pick_and_place.csv"`. Re-run F-62's v2 pins.
  - EXPECTED: version 3 in both the patch source and the bundle; the member set is the 7 v2
    members + `exportManufacture` and nothing else; v2 signatures/results unchanged; the constants
    exist with the pinned values.
  - FAIL IF: the version is still 2; a v2 member's signature/result changed or a v2 member is
    missing; an extra method appears; or a constant differs. Mutation: revert the version to 2 or
    drop `loadDesign` → the pin reddens.

- [ ] **F-93 (R-4.1, R-4.2, ST-1) [structural] — RE-CUT by Spec #3587 (Slice 2B-2)** — the
  third-party boundary holds: no `apps/**` diff at all (`apps/tauri/**`, `apps/opencode-plugin/**`
  and `apps/ui/**` are EMPTY), the boundary pins are green with their reddening controls, the
  seven declared rows are app-local, and the slice's own edits are the manifest, `main.js`, the
  README and the three docs only.
  Steps: run the diffs —
  `git diff origin/main HEAD --stat -- apps/tauri/** apps/opencode-plugin/** apps/ui/**` (EMPTY);
  `git diff origin/main HEAD --stat -- docs/` (EXACTLY `docs/ARCHITECTURE.md`, `docs/SECURITY.md`,
  `docs/FAQ.md`);
  `git diff origin/main HEAD --stat -- docs/authoring-applications.md third-party-apps/tscircuit-editor/provenance.json third-party-apps/tscircuit-editor/NOTICE docs/THIRD_PARTY_NOTICES.md apps/ui/src/applications/settings-app/credits/credits.generated.ts scripts/generate-credits.mjs scripts/tscircuit-app/build-tscircuit-app.mjs scripts/tscircuit-app/build-backend.ps1 scripts/tscircuit-app/backend/Cargo.toml`
  (EMPTY); Read `scheme.rs` `INSTALLED_APP_CSP`, `capabilities/installed-app-commands.json`,
  `tauri.conf.json`; run the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`); re-run F-2 / F-25.
  - EXPECTED: the `apps/**` diff is EMPTY; the `docs/` diff is exactly the three docs; the
    preservation diff set is EMPTY; `INSTALLED_APP_CSP` the 8-directive baseline byte-identical;
    `installed-app-commands.json` the ordered 8-entry named set byte-identical; both CSPs carry
    only the one appended `frame-src http://fredoapp.localhost fredoapp:`; `withGlobalTauri`
    false; every pin green with its reddening control; `DISPATCH_TABLE` 8 rows; no new host
    command/capability/grant/CSP/consent surface; the order surface is the SEVEN declared rows,
    all app-local; docs record the seven rows and inverted absence claims (F-59/F-100..F-104).
  - FAIL IF: any `apps/**` path changed; any doc outside the three changed; the preservation diff
    set is non-empty; a pin reddens or is re-cut without a replacement assertion and a reddening
    control; or a new command/capability/permission/CSP surface appears. **Base:** the tested
    commit vs `origin/main`.

- [ ] **F-94 (R-4.3, ST-1, ST-2) [live]** — the only write surface is the editor's
  local-backend `POST /api/exports/write` under the existing #3504 consent, writing only inside
  `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/`.
  Steps: LIVE — (a) the harness run (F-80/F-82) confined every write to the scratch `exports/` tree
    and refused every escape vector; quote `write-valid-*` PASS and `refusals-no-new-entry` PASS
    and list the scratch data dir (`DATA_DIR`); (b) in a fresh env with the `high-risk.local-backend`
    consent NOT granted (F-25 recipe), open the app: `PROCESSES=0`, `LISTENERS=0` for
    `tscircuit-backend.exe`, host log `installed-app backend consent required
    app_id=tscircuit-editor`, ZERO `installed-app backend started`; (c) with the consent granted
    (F-21/F-22), run the read-only probe
    `-Action Http -Method POST -Path /api/exports/write -Body "{}"` WITHOUT a token → `HTTP=401`
    and `{"error":{"error_code":"unauthorized",...}}`; `-Action Listeners` → `LISTENER
    local=127.0.0.1:<P>`.
  - EXPECTED: every written path is under `<DATA_DIR>/exports/<designId>/<exportId>/` (no file
    outside); without consent no backend runs and the route is unreachable; with consent a
    no-token POST to the export route is refused 401; the listener is loopback-only.
  - FAIL IF: a write lands outside the per-export directory; the route is reachable without the
    #3504 consent; or a no-token POST is accepted.

- [ ] **F-95 (R-4.3, R-3.4, ST-1) [structural + seam] — RE-CUT by Spec #3587 (Slice 2B-2)** — the
  bridge's `exportManufacture` is reachable ONLY through the wrapper's export arm
  (`fredo-order-step` actionId `tscircuit.export.manufacture`); no other caller, no second dispatch
  path, listener, skill or catalogue change.
  Steps: run an executed search over `third-party-apps/tscircuit-editor/main.js` for
  `exportManufacture` — exactly ONE call site (`bridge.exportManufacture(request)` inside the
  `tscircuit.export.manufacture` arm), no other caller; read `fredo-app.json`
  `capabilities.orderActions` (seven rows incl. the export row); run the seam harness
  `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` then
  the subject run → `CASES=40 FAILED=0 EXITCODE=0` (quote `manifest-rows`,
  `manifest-handler-census`, `order-export-performed`, `order-undeclared-id`); Read `main.js` (one
  document-level `fredo-order-step` listener; no per-app skill); Read `upstream.patch`
  (`installFredoTscircuitEditorBridge` is the only install site writing
  `window.__FREDO_TSCIRCUIT_EDITOR__`).
  - EXPECTED: exactly one `exportManufacture` call site in `main.js` (the export arm); the
    seven-row set includes the export row; the harness green with the export cases PASS and
    `order-undeclared-id` (`tscircuit.board.fabricate`) still `{status:'refused',
    detail:'action_not_declared'}`; one listener; no skill; one bridge install site.
  - FAIL IF: a second caller of `exportManufacture` exists; the export arm is absent; the manifest
    lacks the export row; a second listener/skill appears; or the harness reddens.

- [ ] **F-96 (R-3.4, ST-2, ST-1) [live]** — the editor stays behind #3463's acknowledgement gate
  and #3504's local-backend consent; the export route changes neither gate.
  Steps: re-run F-2 (acknowledgement gate) and F-25 (consent gate) on the tested tip; quote the
    outcomes and the host-log lines.
  - EXPECTED: unacknowledged `installed_app_open { appId: "tscircuit-editor" }` →
    `acknowledgement_required`, no `installed-tscircuit-editor` window, no serve lines; with
    `acknowledge: true` → `"opened"` + recorded store; with the `high-risk.local-backend` consent
    ungranted: window opens `consent_required`, host log `installed-app backend consent required
    app_id=tscircuit-editor`, `PROCESSES=0 LISTENERS=0` for `tscircuit-backend.exe`, no editor UI;
    CONTROL: after grant + open the backend starts (`installed-app backend started
    app_id=tscircuit-editor port=<P>`).
  - FAIL IF: the editor opens without acknowledgement; a backend starts without consent; or the
    consent shell shows the editor.

- [ ] **F-97 (R-4.1, ST-4, ST-2) [structural]** — the converter provenance is recorded truthfully
  in the package `NOTICE` and `docs/THIRD_PARTY_NOTICES.md` §8, with count sentences matching the
  lists.
  Steps: Read `third-party-apps/tscircuit-editor/NOTICE` and `docs/THIRD_PARTY_NOTICES.md` §8; read
  the posted `## Developer ST-4 — verification` comment on issue #3584 (the enumerated newly bundled set:
  `circuit-json-to-gerber`, `circuit-json-to-bom-csv`, `circuit-json-to-pnp-csv` + every other
  newly bundled third-party package, with installed version / licence / author-copyright from the
  ST-2 build's installed `node_modules/*/package.json`); count the list entries in each document
  and quote both counts + both count sentences; run an executed search for `87` in the count
  sentences.
  - EXPECTED: each of the three converters and each newly bundled transitive package (N total)
    has ONE entry in BOTH lists in the line shape `- \`<pkg>@<ver>\` — <licence> —
    <copyright/attribution>` with the installed exact version (matching the exact-pinned
    `package.json` hunk in `upstream.patch`), the licence the installed package declares and a
    matching copyright/attribution; the "bundled third-party packages" count sentence in each
    document equals the number of entries listed beneath it in that SAME document (old 87 + N; the
    two documents' counts agree); the existing #3505 tscircuit.com MIT notice/attribution and §8's
    component/MIT fields are intact; every named package is a member of the ST-2 build's installed
    dependency set (no non-bundled package); the notices make no hosted-ordering/fabrication/
    publishing or network-fetch claim for the converters and the converter entries describe them
    as bundled into the editor bundle / local fabrication files only (no notice sentence promises
    a hosted tscircuit.com ordering, fabrication, publishing or account service, and no converter
    is described as fetched from the network).
  - FAIL IF: the count sentence and the list beneath it disagree (e.g. a stale "87"); a converter
    or newly bundled transitive package is missing from either document; a version/licence/
    copyright is fabricated or absent; a non-bundled package is named; or a hosted/fetch claim
    appears (the UI/UX copy-contract `false` lines for R-4.1).

- [ ] **F-98 (R-4.2, ST-4) [structural]** — the regenerated credits artifact differs from its
  predecessor only by the source-document hash; the six-entry set is unchanged and the credits
  gate is green.
  Steps: Read `apps/ui/src/applications/settings-app/credits/credits.generated.ts`; run
  `git diff origin/main HEAD -- apps/ui/src/applications/settings-app/credits/credits.generated.ts`
  and quote the hunks; hash `docs/THIRD_PARTY_NOTICES.md` (EOL-normalised, as the generator does)
  and compare with `CREDITS_SOURCE.docSha256`; re-run `pnpm credits:generate` and confirm the file
  is byte-identical; run
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run -- src/applications/settings-app/credits"`
  and quote the pass lines + exit code.
  - EXPECTED: the diff touches ONLY the header line's `sha256:` token and
    `CREDITS_SOURCE.docSha256`; `CREDITS_SOURCE.docPath` and `generatorVersion` are unchanged (the
    Settings Credits pane shows the same six entries and the same source-document line);
    `CREDIT_ENTRIES` (six), `FREDO_LICENCE` and `DOOM_TRADEMARK` are
    byte-identical; `docSha256` equals the current doc hash; `pnpm credits:generate` leaves the
    file unchanged; the credits test is green quoting `is byte-identical to a fresh generation`,
    `pins its header hash to the doc content` and the six-entry exact-set case.
  - FAIL IF: a `CREDIT_ENTRIES`/`FREDO_LICENCE`/`DOOM_TRADEMARK` line differs; the hash does not
    match the doc; the generator was not run (stale hash); or the test is red. Mutation: add a
    seventh `CREDIT_ENTRIES` row → the six-entry pin reddens.

- [ ] **F-99 (R-4.3, ST-4) [structural]** — the credits generator, its test pin and
  `docs/THIRD_PARTY_NOTICES.md` §§1–7 are unchanged; §8's field table stays intact.
  Steps: run
  `git diff origin/main HEAD --stat -- scripts/generate-credits.mjs apps/ui/src/applications/settings-app/credits/__tests__/creditsGenerator.test.ts`
  (EMPTY); Read `scripts/generate-credits.mjs` (quote `SECTION_SHAPES`, `SKIPPED_SECTIONS`,
  `CREDIT_NAMES`); run
  `git diff origin/main HEAD -- docs/THIRD_PARTY_NOTICES.md` and quote the hunk headers; Read
  `docs/THIRD_PARTY_NOTICES.md` §8's component/MIT field lines.
  - EXPECTED: the generator and the test file are unchanged (`SECTION_SHAPES` = sections 1,2,3,4,7;
    `SKIPPED_SECTIONS` = [5,6]; `CREDIT_NAMES` = the exact six); the
    `docs/THIRD_PARTY_NOTICES.md` diff is confined to §8's bundled-deps count sentence and list
    (§§1–7 and the §8 field table are byte-identical); no `circuit-json` entry appears in
    `CREDIT_ENTRIES`.
  - FAIL IF: the generator or its test changed; any §1–§7 hunk changed; a §8 field-table line
    changed; or a converter entry appears in `CREDIT_ENTRIES`.

---

## Slice 2B-2 (Spec #3587) — the seventh declared export action, its handler arm, the docs re-cut and the confirmed local export

> Every case below is the Slice 2B-2 QA Plan as `- [ ]` cases (same ids and order as the plan's
> `## QA Expert` → `### QA Plan` table): `F-100`..`F-114`. **Row ids are PROVISIONAL**, reserved
> at the tail read (`F-99`) at the tested tip (G-549). `F-100`..`F-104` are the UI/UX Copy-contract
> rows (`row: F-100`..`row: F-104`). The re-cut rows (`F-5`, `F-43`, `F-44`, `F-51`, `F-55`,
> `F-57`, `F-58`, `F-59`, `F-60`, `F-61`, `F-62`, `F-63`, `F-65`, `F-66`, `F-68`, `F-76`, `F-77`,
> `F-78`, `F-93`, `F-95`, `F-DOC-4`) keep their ids in the sections above.
>
> **QA-authored this pass (no ST ships them):** the re-cut `fixtures/tscircuit-order-handler.mjs`
> (seven ids / seven `EXPECTED_ROWS` / v3 stub bridge + `exportManufacture` capture / 40 cases),
> `fixtures/slice2b2-stale-claims.txt`, the retirement of `fixtures/slice2b1-absence-tokens.txt`
> (scan retired; file kept as history), `fixtures/README.md`, and this section.
>
> **Pre-state for live rows:** the `README.md` pre-state (addon folder →
> `<repo>/third-party-apps`; grant `high-risk.local-backend` AFTER the final manifest bytes;
> `installed_app_open { appId: "tscircuit-editor", acknowledge: true }` → `"opened"`; backend
> running; companion bound to `installed-tscircuit-editor`; editor on a rendered design with a
> rendered circuit — F-23 recipe if none). **Harness first-green leg:**
> `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` →
> `SELFTEST=pass positive=true negative=true`, exit 0; subject run `CASES=40 FAILED=0 EXITCODE=0`.

- [ ] **F-100 (R-5.1, R-5.2, R-5.3, ST-2, ST-3) [structural] — COPY-CONTRACT (`row: F-100`)** —
  the docs state the editor declares seven order actions including `tscircuit.export.manufacture`
  labelled `Export fabrication files`.
  Steps: Read `third-party-apps/tscircuit-editor/README.md`, `docs/ARCHITECTURE.md`,
  `docs/FAQ.md`; quote each document's seven-actions sentence and the export row/label.
  - EXPECTED: all three documents state/intimate SEVEN declared actions including
    `tscircuit.export.manufacture` labelled `Export fabrication files`; no six-actions sentence
    survives.
  - FAIL IF: any document still says six actions or that `tscircuit.export.manufacture` is not
    declared; the label differs; or a document omits the export action. (False reading: six
    actions / "not declared yet".)

- [ ] **F-101 (R-1.1, R-5.2, R-5.3, ST-2, ST-3) [structural] — COPY-CONTRACT (`row: F-101`)** —
  the docs record the export action as `changing`, `undoable: false`, with its exact consequence.
  Steps: Read the three documents; quote each sentence carrying the export risk/undoable/
  consequence.
  - EXPECTED: each records risk `changing`, `undoable: false`, and the exact consequence
    `Writes files locally through the editor's local backend; not removed by undo; local only, no
    hosted ordering.`
  - FAIL IF: any document calls the export `read` or undoable, or omits/alters the consequence.

- [ ] **F-102 (R-4.3, R-5.1, R-5.2, R-5.3, ST-2, ST-3) [structural + live control] —
  COPY-CONTRACT (`row: F-102`)** — the docs state a confirmed export writes local fabrication
  files only through the editor's local backend `POST /api/exports/write` under its existing #3504
  consent, offline, with no hosted ordering.
  Steps: Read the three documents; quote the local-backend/route/consent/offline sentences; live
  control: F-113's access-log reading (`ACCESS_EXTERNAL=0`, `ACCESS_NON_API=0`) and the on-disk
  `exports/<designId>/<exportId>/` write.
  - EXPECTED: each document states local-only write through `POST /api/exports/write` under the
    existing #3504 consent, offline, and no hosted ordering; no document implies hosted/online
    ordering, board publishing or an external network request.
  - FAIL IF: any document implies a hosted/online order or external fetch; the route/consent
    wording is absent or contradicts the shipped route facts; or F-113's log shows an external
    request.

- [ ] **F-103 (R-5.1, ST-2) [structural] — COPY-CONTRACT (`row: F-103`)** — the package README
  records the seventh row, the export handler arm, the extended closed detail-token set, bridge
  `version: 3` with `exportManufacture`, the `POST /api/exports/write` route and the bundled
  converters.
  Steps: Read `third-party-apps/tscircuit-editor/README.md`; run the stale-claim scans
  `slice2a-stale-claims.txt` and `slice2b2-stale-claims.txt` over the package; run harness
  `readme-matches-manifest`; quote the README's export row, handler-table row, token list, bridge
  block, route row and converters sentence.
  - EXPECTED: README records the export row (id/label/changing/args `format?`/undoable false/exact
    consequence/app-local), the export handler row (`bridge.exportManufacture({ format? })`,
    `no-circuit`/`unsupported-format`), the ten-token closed set, bridge `version: 3` +
    `exportManufacture` + `TSCIRCUIT_EXPORTS_WRITE_PATH`, the `POST /api/exports/write` row
    (request/response/containment dir) replacing the "no export route or `exports/` directory
    exists" sentence, the three bundled converters via `tscircuitDynamicImportResolver`, and the
    provenance paragraph has no "no converter dependency"; both scans `HITS: 0` with
    `SCANNED`/`EXCLUDED`; `readme-matches-manifest` PASS.
  - FAIL IF: any listed fact is absent; the README still says bridge v2, "no export method", "no
    export route or `exports/` directory", or a six-row table; a scan hits; or the harness case is
    red.

- [ ] **F-104 (R-5.2, R-5.3, ST-3) [structural] — COPY-CONTRACT (`row: F-104`)** —
  `docs/ARCHITECTURE.md` and `docs/FAQ.md` record `orderActionCount: 7`, the export handler arm,
  the extended closed detail-token set and the inverted absence claims in place.
  Steps: Read the two documents; run `guard-universe.ps1 -Root docs -Tokens
  .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt`; quote each re-cut
  sentence; confirm the undeclared-id example is `tscircuit.board.fabricate`.
  - EXPECTED: ARCHITECTURE records seven rows / `orderActionCount: 7`, the export arm
    (`format` validated → `bridge.exportManufacture({ format? })` → performed/failed with detail),
    `no-circuit` + `unsupported-format` in the closed token set, the re-cut "exportManufacture now
    has a caller" limitation, the undeclared example `tscircuit.board.fabricate`, and its falsified
    absence claims inverted in place; FAQ states the editor declares seven actions incl. **Export
    fabrication files** (`changing`, not undoable, consequence shown, local-backend write only,
    offline, no hosted ordering) and drops "not declared yet (it follows in Spec #3587)"; the scan
    reports `HITS: 0`, `EXITCODE=0` with `SCANNED:`/`EXCLUDED:`; retained bridge v3/route/converter
    facts are byte-identical controls.
  - FAIL IF: either document still carries the falsified reading ("not declared yet",
    `orderActionCount: 6`, "has no caller on #3584", "six rows"); a required fact is absent; a
    retained route/bridge fact changed; or the scan hits.

- [ ] **F-105 (R-2.1, ST-1) [seam] — the export handler arm calls `bridge.exportManufacture` with
  `{}` or `{ format }` and answers `performed` once.**
  Steps: harness cases `order-export-performed` (args absent / `null` / `undefined` → bridge
  called with `{}`), `order-export-format-performed` (`{format:'gerber'}` → called with
  `{format:'gerber'}` only); first-green leg before the cases.
  - EXPECTED: args absent/null/undefined → `bridge.exportManufacture` called once with `{}` and
    response `{status:'performed'}`; `{format:'gerber'}` → called once with exactly
    `{format:'gerber'}` and response `{status:'performed'}`; `respond` exactly once per dispatch.
  - FAIL IF: the arm is absent (defect world: `{status:'refused', detail:'action_not_declared'}`,
    bridge never called); `request` carries `format: undefined` or any extra key; args dropped;
    or `respond` 0/2+ times. Mutation: omit the arm or always attach `format` → red.

- [ ] **F-106 (R-2.2, ST-1) [seam] — the export argument validation split: invalid TYPE →
  `failed/invalid-arguments` with NO bridge call; a string `format` is forwarded.**
  Steps: harness case `order-export-invalid-arguments` (args `[]`, `'export'`, `7`; format `7`,
  `true`, `null`, `{}`, `[]`; controls format `'all'` and `'stl'`).
  - EXPECTED: every invalid-type vector answers `{status:'failed', detail:'invalid-arguments'}`
    with zero `exportManufacture` calls; both string formats are forwarded to the bridge (the
    handler never enum-checks the four values; an unsupported string is the bridge's
    `unsupported-format`, F-110); `respond` once per dispatch.
  - FAIL IF: an invalid vector calls the bridge or answers another token; a string format is
    refused as `invalid-arguments`; or bridge calls > 0 before the string controls. Mutation: drop
    the plain-object check or replace the string-type check with the enum check → red.

- [ ] **F-107 (R-2.3, ST-1) [seam] — bridge or `exportManufacture` absent → `refused/editor-unavailable`.**
  Steps: harness case `order-export-editor-unavailable` (no bridge; bridge without
  `exportManufacture`; `exportManufacture` not a function).
  - EXPECTED: each arm answers `{status:'refused', detail:'editor-unavailable'}`, never throws,
    `respond` exactly once.
  - FAIL IF: answers `failed/handler-error` or throws; `respond` 0/2+; defect world: missing
    method not checked → TypeError caught as `handler-error`. Mutation: delete the method check →
    red.

- [ ] **F-108 (R-2.4, ST-1) [seam] — bridge throws synchronously or returns a rejecting promise
  → `failed/handler-error`.**
  Steps: harness case `order-export-handler-error` (throwing stub; rejecting stub).
  - EXPECTED: both arms answer `{status:'failed', detail:'handler-error'}`; `respond` exactly
    once; no unhandled rejection crash.
  - FAIL IF: a throw escapes; a rejection leaves the dispatch unanswered or double-answers;
    another token. Mutation: drop the try/catch or the rejection handler → red.

- [ ] **F-109 (R-2.5, ST-1) [structural + seam] — the `no-circuit` path: the handler forwards
  `no-circuit` and the shipped bridge guard is intact.**
  Steps: structural re-read of the F-88 pin sites in `scripts/tscircuit-app/upstream.patch` +
  regenerated `editor/**` (`lastCircuitJson` retention/clears, the no-circuit guard return, the
  closed 5-token failure union — unchanged #3584 artifacts); harness case
  `order-export-failure-tokens` with bridge `{status:'failed', detail:'no-circuit'}`; read
  `main.js` (`TSCIRCUIT_ORDER_DETAIL_TOKENS.noCircuit`, `TSCIRCUIT_ORDER_BRIDGE_FAILURE_TOKENS`
  contains `'no-circuit'`).
  - EXPECTED: the shipped bridge returns `{status:'failed', detail:'no-circuit'}` before any
    compose/POST when `lastCircuitJson` is absent/empty or the composed list is empty; the handler
    forwards `{status:'failed', detail:'no-circuit'}` (never `handler-error`); no file written /
    no `POST /api/exports/write` line on that run.
  - FAIL IF: `'no-circuit'` is missing from the bridge-failure list → coerced to `handler-error`
    (defect world); another token; the shipped guard sites changed; or the union changed.
    Mutation: remove `'no-circuit'` from `TSCIRCUIT_ORDER_BRIDGE_FAILURE_TOKENS` → red.

- [ ] **F-110 (R-2.6, ST-1) [structural + seam] — the `unsupported-format` path: the handler
  forwards `unsupported-format` and the shipped bridge format check is intact.**
  Steps: structural re-read of the F-89 pin sites (`TSCIRCUIT_EXPORT_FORMATS = ["all","gerber",
  "bom","pnp"]` membership check → `unsupported-format`, no compose/fetch; closed union
  unchanged); harness case `order-export-failure-tokens` with bridge `{status:'failed',
  detail:'unsupported-format'}`; read `main.js` (both token lists carry `'unsupported-format'`).
  - EXPECTED: the shipped bridge answers `{status:'failed', detail:'unsupported-format'}` for a
    string format outside the four with no compose/fetch; the handler forwards
    `{status:'failed', detail:'unsupported-format'}`; no file written.
  - FAIL IF: the token is coerced to `handler-error`; the handler refuses a string format as
    `invalid-arguments`; the bridge admits an unsupported format; or the union changed. Mutation:
    remove `'unsupported-format'` from the bridge-failure list or enum-check in the handler → red.

- [ ] **F-111 (R-2.7, ST-1) [live] — declining or cancelling the confirmed export performs
  nothing; the dialog shows the exact action copy.**
  Steps: editor open on a rendered design, backend running, companion bound; ask to export
  fabrication files (with and without `format: "bom"`); read the confirmation dialog DOM on `main`
  (step label, app, action id, argument line, consequence sentence, undoable presentation); click
  Cancel (repeat with Escape; click the scrim once); read `readOrderGrants()`, `backend-access.log`,
  the exports dir listing, design files + `designs/default.json`.
  - EXPECTED: dialog shows `Export fabrication files`, `tscircuit Editor`, action id
    `tscircuit.export.manufacture`, `format: bom` when supplied (≤192 painted chars), the exact
    consequence `Writes files locally through the editor's local backend; not removed by undo;
    local only, no hosted ordering.`, and the changing/not-undoable presentation; after
    Cancel/Escape/scrim: no `fredo-order-step` outcome, `readOrderGrants().length === 0`, no
    `POST /api/exports/write` line, exports tree snapshot unchanged, design files byte-identical.
  - FAIL IF: any dialog clause absent/different; a cancel/decline calls the bridge or writes; a
    grant minted/consumed; Escape fails; or the scrim confirms.

- [ ] **F-112 (R-2.8, ST-1) [live] — a failed export step halts the run, records later steps
  `not-run`, and carries the detail token.**
  Steps: companion bound; in one turn propose `tscircuit.export.manufacture { format: "stl" }`
  followed by `tscircuit.design.read`; confirm; read the outcome, settle text, `readOrderFlight()`
  record, `backend-access.log`, exports dir, design files.
  - EXPECTED: outcome `{status:'failed', detail:'unsupported-format'}`; run halts; record has a
    `failed` entry carrying `unsupported-format` and a `not-run` entry for the second step; the
    settle sentence names the failed action/app and the detail; zero `POST /api/exports/write`
    lines and no exports dir/files; design unchanged.
  - FAIL IF: the second step runs; settle claims success; the token is `handler-error` or another
    token; a file is written; or the run settles `step-timeout`/done.

- [ ] **F-113 (R-4.3, ST-1) [live] — a confirmed export writes local fabrication files only
  through the editor's local backend `POST /api/exports/write` under its #3504 consent.**
  Steps: pre-state (consent granted after final manifest bytes; backend running; editor on a
  rendered design with a rendered circuit; companion bound); ask the companion to export local
  fabrication files (default format; then `format: "bom"`; then `format: "gerber"`); read the
  dialog, Confirm, read the settle text/outcomes on `main`, the child UIA + capture, the access
  log (`probe -Action AccessLog -DataDir <env-root>/data/installed-apps-backend-data/tscircuit-editor`),
  and list `<env-root>/data/installed-apps-backend-data/tscircuit-editor/exports/`; CONTROL:
  with `high-risk.local-backend` revoked the backend is not running and the route unreachable;
  no-token `POST /api/exports/write` → 401 (F-94/F-25).
  - EXPECTED: dialog shows label/app/args/consequence; Confirm → outcome `{status:'performed'}` and
    settle `Done - Export fabrication files in tscircuit Editor`; `backend-access.log` carries
    `POST /api/exports/write 200`; files written ONLY under
    `exports/<designId>/<exportId>/` matching the format (default/`all`: `gerber/<file>` entries +
    `bom.csv` + `pick_and_place.csv`; `bom`: `bom.csv` only; `gerber`: gerber entries only);
    `<designId>` is the working design's name slug (fallback `default`); every access-log line a
    loopback `/api` request (`ACCESS_EXTERNAL=0`, `ACCESS_NON_API=0`); design files and
    `designs/default.json` unchanged; editor stays usable. NAMED LIMITATION: the installed
    outcome carries only `status`/`detail`, so `exportId`/`files` are not in the settle sentence
    — observable on disk and in the access log.
  - FAIL IF: no export dir/files appear (defect world: arm absent or bridge not called); a file
    lands outside `exports/<designId>/<exportId>/`; a `bom`-only export writes gerber/PNP; an
    external-host or `/api/circuit-json-to-*`/`+esm` line appears; the export runs without the
    dialog; consent-revoked still writes; or `designs/default.json` changes.

- [ ] **F-114 (R-4.4, ST-3) [structural] — `docs/SECURITY.md` records the declared export action
  and its write path additively; retained protections unchanged; `docs/authoring-applications.md`
  byte-identical.**
  Steps: `git diff origin/main HEAD --stat -- docs/authoring-applications.md` (EMPTY); read
  `docs/SECURITY.md` companion-orders section and `:276` export route section; quote the additive
  sentence(s) and the retained protections; `git diff origin/main HEAD -- docs/SECURITY.md`.
  - EXPECTED: SECURITY records the editor's seventh declared row (`tscircuit.export.manufacture`,
    `changing`, not undoable, carries its consequence, writes only through
    `POST /api/exports/write` under the existing #3504 consent, local only/no hosted ordering)
    additively beside the companion-orders protections and the route facts; existing protections
    and route facts survive; no existing protection weakened or re-worded; authoring-applications
    §3.1/§3.1.4 byte-identical.
  - FAIL IF: authoring-applications changed; a SECURITY protection removed/re-worded; a
    hosted-ordering/network claim appears; or the declared row/write path is absent.

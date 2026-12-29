# installed-apps-disclosure — Functional Test Cases

> Durable functional suite for the **third-party app insecurity-warning and recorded-acknowledgement
> gate** (Spec / backlog issue **#3463** — the kept disclosure-gate slice; the isolation relaxation /
> Fredo-app integration moved to follow-up `#3502`).
>
> Every case below is the executable form of the `## QA Expert` → `### QA Plan` table in the
> implementation plan. The plan states the single verification-policy declaration for this spec; these
> cases are executed under it. This feature ships **no OTLP producer of its own**, so live receipts are
> rendered-webview / window-list / host-log reads on the running app (never a fabricated
> `telemetry_spans` leg).
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **ST-1** — host acknowledgement store + install/open gates (`acknowledgement.rs`, `mod.rs`,
>   `commands_install.rs`, `commands_development.rs`, `commands_window.rs`, `commands_manage.rs`)
> - **ST-2** — shared warning dialog, wire mirrors, Settings install gating (`ThirdPartyWarningDialog.tsx`,
>   `types.ts`, `client.ts`, `InstalledAppsSettings.tsx`)
> - **ST-3** — launcher open and "Send Fredo over" acknowledgement flow (`LauncherInstalledAppsSection.tsx`)
> - **ST-4** — documentation (`docs/SECURITY.md`, `docs/ARCHITECTURE.md`)

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3463 -EnvId <id> -EnvSlot <n>` (after `align-root`; never `-Action Restart`, G-328) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester), data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for DOM/JS reads |
| Host commands | `tauri_webview_execute_js` in `main` invoking `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` (the MCP bridge drops command args on this version, so `installed_app_install` would otherwise open a picker — this is the #3433 §7 recipe) |
| OS window list | `powershell -File .opencode/scripts/window-a11y.ps1 -List` (read-only; shows native file-picker dialogs and window titles) |
| Host log | `<env-root>/logs/dev-env-stdout.log` (grep `installed-app serve` / `fredoapp`, current boot only) |
| Store file | `<env-root>/data/installed-apps-acknowledgements.json` (`{"version":1,"acknowledged":[...]}`) |
| Install root | `<env-root>/data/installed-apps/<id>/` |
| Fixture package | `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` — its committed manifest `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json` names `qa3147-valid` (`qa3147-valid-1.0.0.zip`, displayName `QA3147 Valid`, version `1.0.0`). Run the generator once before the cases. |
| UI unit/component suites | `pnpm --filter @fredo/ui test:run` (vitest) |
| Rust unit/gate suites | `cargo test --lib --locked` from `apps/tauri/src-tauri` (disclose a `cargo test` substitution for `nextest`, G-282), wrapped by `run-exitcode.ps1` for the exit code |

> **Pre-state for every "unacknowledged" case:** install `qa3147-valid` once (F-6), then write
> `<env-root>/data/installed-apps-acknowledgements.json` to `{"version":1,"acknowledged":[]}` (or
> delete the file — a missing store reads fail-closed as nothing acknowledged). Both files live under
> `.opencode/*`, so the tester edits them directly.

---

## AC-1 (R-2.1 … R-2.4) — installing a third-party app requires the warning and acknowledgement

- [ ] **F-1 (R-2.1) [live]** — Settings install control warns BEFORE any picker or install.
  Steps: on `main`, open Settings → Third-party apps (`[data-testid="settings-nav-installed-apps"]`
  → `[data-testid="installed-apps-pane"]`), activate `[data-testid="installed-apps-install-button"]`.
  - EXPECTED: `[data-testid="third-party-warning-dialog"]` renders with `role="alertdialog"` and
    `aria-modal="true"`; `[data-testid="third-party-warning-title"]` reads exactly
    `Third-party apps are insecure`; `[data-testid="third-party-warning-body"]` reads exactly
    `Third-party apps run code Fredo did not write or review. Installing or opening one is an insecure activity — check the app before you install or open it.`;
    `[data-testid="third-party-warning-decline"]` (label `Cancel`) and
    `[data-testid="third-party-warning-acknowledge"]` (label `I understand, continue`) are present;
    initial focus is the decline button; `window-a11y.ps1 -List` shows **no** file-picker dialog window
    for the app process;
    no `[data-testid="installed-apps-install-success"]`, no `[data-testid="installed-apps-refusal"]`,
    and no new directory under `<env-root>/data/installed-apps/`.
  - FAIL IF: no warning dialog renders (the pre-change handler calls `installPackage()` directly), a
    native file-picker dialog appears, or an install starts before any acknowledgement.

- [ ] **F-2 (R-2.1) [live]** — The development-load control (`installed-apps-install-development-button`)
  is gated by the same warning.
  Steps: activate `[data-testid="installed-apps-install-development-button"]`.
  - EXPECTED: the same `third-party-warning-dialog` renders, no file-picker window appears in
    `window-a11y.ps1 -List`, no new install dir is created.
  - FAIL IF: the development control bypasses the dialog (pre-change `handleInstallDevelopment` calls
    `installDevelopmentPackage()` directly) — dialog absent or picker opens.

- [ ] **F-3 (R-2.1) [seam]** — Committed component/client test: neither install wrapper is called
  before the explicit acknowledge control, and after acknowledgement the security check runs first
  (Spec #3531).
  Instrument: `pnpm --filter @fredo/ui test:run`, over the committed Settings-pane /
  `ThirdPartyWarningDialog` tests ST-2 adds (name the test titles from the run output).
  - EXPECTED: activating either Settings install control leaves the `installPackage` /
    `installDevelopmentPackage` mock at **0 calls** until `third-party-warning-acknowledge` is
    activated; acknowledging invokes `checkInstalledAppSecurity` (the `clientMock.checkSecurity`
    seam) and opens the report dialog; `installPackage` / `installDevelopmentPackage` stays at
    **0 calls** until the report's `security-report-install` action is activated, then exactly
    **1** call with the report's `archivePath`; the warning dialog test ids and
    `role="alertdialog"` are asserted.
  - FAIL IF: any install mock call count > 0 before acknowledgement or before the report's install
    action, the check does not run on acknowledge, or no committed test exercises the gate.

- [ ] **F-4 (R-2.2) [live]** — Acknowledging the install warning continues the install flow.
  Steps: open the install warning (F-1) and activate `[data-testid="third-party-warning-acknowledge"]`.
  - EXPECTED: `[data-testid="third-party-warning-dialog"]` is gone; the install flow proceeds —
    `[data-testid="installed-apps-install-button"]` enters its busy/disabled state and the native
    file-picker dialog appears in `window-a11y.ps1 -List`; `[data-testid="installed-apps-install-declined"]`
    is NOT rendered.
  - FAIL IF: the dialog stays open, acknowledge dismisses silently without continuing the flow, or the
    declined message renders.
  - NOTE (native picker is modal and not operable by the tester): run this leg **LAST** among the
    live UI drives. If the open picker blocks later bridge calls, recover with
    `dev-env.ps1 -Action Down` then `-Action Up` on the same env id/slot.

- [ ] **F-5 (R-2.2) [seam]** — Wire-args discipline and the cross-source literal pin.
  Instrument: `pnpm --filter @fredo/ui test:run` (client tests) and `cargo test --lib --locked` from
  `apps/tauri/src-tauri`.
  - EXPECTED: committed client tests assert `installPackage()` invokes `installed_app_install` with
    `{ acknowledgement: 'third-party-insecure-v1' }` (and with `archivePath` supplies
    `{ archivePath, acknowledgement }`), and `installDevelopmentPackage()` does the same for
    `installed_app_install_development`; the committed cross-source pin asserts the Rust
    `THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT` and the TS `INSTALL_ACKNOWLEDGEMENT_TOKEN` are both
    exactly `third-party-insecure-v1` and reads BOTH sources. Both suites green.
  - FAIL IF: either install wrapper omits `acknowledgement` or sends another literal, or the
    Rust/TS literals differ, or the pin test is absent.

- [ ] **F-31 (R-2.2) [live]** — Double activation of the Settings acknowledge control starts at most one install flow.
  Steps: Settings → Third-party apps; activate `[data-testid="installed-apps-install-button"]`; when
  `third-party-warning-dialog` renders, double-click `[data-testid="third-party-warning-acknowledge"]`.
  - EXPECTED: at most ONE native picker window appears (`window-a11y.ps1 -TitleLike "Choose an application package"`
    MATCHED=1; single activation control also MATCHED=1), one install flow is in flight (install controls
    busy/disabled), no console error. Pre-fix world: two picker windows (E-4).
  - FAIL IF: two pickers / two install flows start, or the acknowledge control remains able to start a
    second flow before the first settles.

- [ ] **F-6 (R-2.2) [live]** — A successful install records the acknowledgement for the installed id.
  Steps: from `main` execute_js, invoke `installed_app_install` with
  `{ archivePath: "<absolute path to qa3147-valid-1.0.0.zip>", acknowledgement: "third-party-insecure-v1" }`.
  - EXPECTED: the invoke resolves with the `InstalledAppEntry` for `qa3147-valid`;
    `<env-root>/data/installed-apps-acknowledgements.json` exists and reads
    `{"version":1,"acknowledged":["qa3147-valid"]}` (sorted array);
    `<env-root>/data/installed-apps/qa3147-valid/` exists.
  - SECOND LEG (development command): remove `qa3147-valid` in Settings (F-19), then invoke
    `installed_app_install_development` with the same archive path + token. EXPECTED: resolves with an
    entry whose `mode` is `development`, and the store again lists `qa3147-valid`.
  - FAIL IF: the invoke rejects, or the store file lacks the id / has a different shape.

- [ ] **F-7 (R-2.3) [live]** — Decline on the install warning installs nothing and shows a visible alert.
  Steps: open the install warning (F-1), activate `[data-testid="third-party-warning-decline"]`.
  - EXPECTED: the dialog closes; `[data-testid="installed-apps-install-declined"]` renders with
    `role="alert"` and text exactly
    `Nothing was installed — you declined the third-party app warning.`;
    `window-a11y.ps1 -List` shows no file-picker window; no new directory under
    `<env-root>/data/installed-apps/`; `installed-apps-install-success` and `installed-apps-refusal`
    are absent (decline is not a refusal code).
  - FAIL IF: decline proceeds to the picker/install, or nothing visible renders on decline.

- [ ] **F-8 (R-2.3) [live]** — Dismiss (Escape / backdrop) takes the decline branch, never acknowledge.
  Steps: open the install warning, press Escape (and on a second open, activate the backdrop route the
  dialog exposes); repeat for the development-load dialog.
  - EXPECTED: the dialog closes with the same `[data-testid="installed-apps-install-declined"]`
    `role="alert"` message; no picker window; no install-root change.
  - FAIL IF: dismiss closes with no visible message, or routes to acknowledge (picker opens).
  - NOTE (instrument): this plugin's `tauri_webview_interact` click emits `mousedown`/`mouseup`/`click` only and NO `pointerdown`; Ark's outside-interact backdrop dismissal is driven with an in-page `PointerEvent('pointerdown', { bubbles: true })` dispatched on `[data-scope="dialog"][data-part="backdrop"]` (observed working in both Settings and launcher contexts), or use the explicit Escape route.

- [ ] **F-9 (R-2.3) [seam]** — Committed component test: decline and dismiss both call `onDecline` only.
  Instrument: `pnpm --filter @fredo/ui test:run`.
  - EXPECTED: activating `third-party-warning-decline` and dismissing (Escape/backdrop) each call
    `onDecline` and never `onAcknowledge`; the settings test renders `installed-apps-install-declined`
    on decline with 0 install mock calls.
  - FAIL IF: dismiss calls `onAcknowledge`, or no committed test covers the decline branch.

- [ ] **F-10 (R-2.4) [live]** — Both install commands refuse an invocation without the valid literal token.
  Steps (from `main` execute_js; do this while `qa3147-valid` is NOT installed):
  `installed_app_install` with `{ archivePath: <abs path> }` (key absent), then with
  `{ archivePath, acknowledgement: "yes" }`, then `{ archivePath, acknowledgement: "" }`; repeat the
  absent-key and wrong-token forms for `installed_app_install_development`.
  - EXPECTED: every variant **rejects** (IPC argument rejection naming the `acknowledgement` argument);
    `<env-root>/data/installed-apps/qa3147-valid/` does not exist afterwards; `installed_apps_list`
    does not list it; the install root is unchanged.
  - FAIL IF: any variant installs (directory appears / resolves with an entry) or the rejection is absent.

- [ ] **F-11 (R-2.4) [seam]** — `InstallAcknowledgement` literal deserialisation and the re-cut arg-shape pins.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` (`run-exitcode.ps1`).
  - EXPECTED: the `acknowledgement` module tests assert `"third-party-insecure-v1"` deserialises Ok
    while `""`, `"yes"`, `"third-party-insecure-v2"` and `"THIRD-PARTY-INSECURE-V1"` deserialise Err;
    the re-cut command-shape assertions in `commands_install.rs` / `commands_development.rs` name the
    new `acknowledgement` parameter; the suite is green with zero warnings.
  - FAIL IF: a wrong literal is accepted, or the arg-shape tests still pin the old parameter list.

---

## AC-2 (R-3.1 … R-3.4) — an unacknowledged third-party app cannot open as a Fredo app

- [ ] **F-12 (R-3.1) [live]** — Direct open of an unacknowledged app returns `acknowledgement_required`
  and builds no window.
  Precondition: `qa3147-valid` installed, store = `{"version":1,"acknowledged":[]}`.
  Steps: execute_js in `main`: `window.__TAURI_INTERNALS__.invoke('installed_app_open', { appId: 'qa3147-valid' })`.
  - EXPECTED: resolves to the exact string `"acknowledgement_required"`;
    `tauri_manage_window action="list"` contains no label `installed-qa3147-valid`;
    `<env-root>/logs/dev-env-stdout.log` gains no `installed-app serve` line for this attempt.
  - FAIL IF: resolves `"opened"`, rejects with a refusal code, or any `installed-*` window exists after.

- [ ] **F-13 (R-3.1) [live]** — The launcher tile and the send-over lever are gated the same way.
  Steps: open the launcher; click `[data-testid="launcher-installed-app"][data-app-id="qa3147-valid"]`;
  then separately click `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]`
  (dismiss the first dialog before the second).
  - EXPECTED: each activation renders `[data-testid="third-party-warning-dialog"]`; no
    `installed-qa3147-valid` window appears in `tauri_manage_window action="list"`; the send-over
    activation creates no `companion-overlay` window.
  - FAIL IF: the window or overlay is created before acknowledgement, or the dialog does not render.

- [ ] **F-14 (R-3.2) [live]** — The launcher warning names the application.
  Steps: with the app unacknowledged, click the launcher tile.
  - EXPECTED: `[data-testid="third-party-warning-dialog"]` (`role="alertdialog"`, `aria-modal="true"`)
    renders with title `Third-party apps are insecure` and body exactly
    `QA3147 Valid is a third-party app. Third-party apps run code Fredo did not write or review. Installing or opening one is an insecure activity — check the app before you install or open it.`;
    both `third-party-warning-decline` (`Cancel`) and `third-party-warning-acknowledge`
    (`I understand, continue`) are present; initial focus is the decline button.
  - FAIL IF: the dialog omits the app name, no dialog renders, the copy differs from the shared
    install-context body plus the app-name prefix, or acknowledge has initial focus.

- [ ] **F-15 (R-3.2) [live]** — Launcher acknowledge opens the app; send-over acknowledge proceeds to the `installed-<id>` host window (RE-CUT by Spec #3563 — the #3383 overlay class is retired).
  Steps (leg A): from F-14's dialog activate `third-party-warning-acknowledge`.
  Steps (leg B): reset the store to `acknowledged: []`, open the launcher, click send-over, and
  activate `third-party-warning-acknowledge`.
  - EXPECTED (A): dialog closes; `installed-qa3147-valid` appears in `tauri_manage_window action="list"`
    (title `QA3147 Valid`); the store lists `qa3147-valid`; no `launcher-installed-app-open-declined`.
  - EXPECTED (B): same window appears AND the companion mounts IN that `installed-<id>` host window
    (the teleport arrival — `[data-testid="fredo-companion-surface"]` present there) with NO second
    window in the list (the `companion-overlay` class is retired by Spec #3563 — no label can create
    such a window); no declined message.
  - FAIL IF: acknowledge does not open the window, the send-over binds/teleports only after
    acknowledgement is missing, or the acknowledgement is not recorded.

- [ ] **F-16 (R-3.2) [live]** — Launcher decline shows a visible message and opens/binds/teleports nothing.
  Steps: unacknowledged app; launcher tile → dialog → activate `third-party-warning-decline`; repeat
  for the send-over lever after dismissing the first dialog.
  - EXPECTED: `[data-testid="launcher-installed-app-open-declined"]` renders with `role="alert"` and
    text exactly `The app was not opened — you declined the third-party app warning.`; no
    `installed-qa3147-valid` and no `companion-overlay` window in `tauri_manage_window action="list"`;
    the store stays
    `acknowledged: []`.
  - FAIL IF: a window or overlay is created, the acknowledgement is recorded anyway, or no declined
    message renders.

- [ ] **F-17 (R-3.2) [seam]** — Committed launcher component test.
  Instrument: `pnpm --filter @fredo/ui test:run`.
  - EXPECTED: on `acknowledgement_required` the dialog renders; decline performs no second open,
    binding or teleport; acknowledge calls `openInstalledApp(id, { acknowledge: true })` and only on
    `opened` continues; a refused open still renders the existing refusal block.
  - FAIL IF: the test mocks `opened` from the first call, or teleport/binding fires on decline/refusal,
    or no committed launcher test covers this.

- [ ] **F-30 (R-3.2) [live]** — Launcher warning keyboard dismissal routes to decline and keeps the launcher engaged.
  Steps: with `qa3147-valid` installed and the store `{"version":1,"acknowledged":[]}`, open the launcher,
  type a matching query, click `[data-testid="launcher-installed-app"]`; wait for
  `[data-testid="third-party-warning-decline"]` to have focus. (A) Press Escape. (B) Reopen and press Enter
  on the focused decline control.
  - EXPECTED: both Escape and Enter close `third-party-warning-dialog`, render
    `[data-testid="launcher-installed-app-open-declined"]` with `role="alert"` and exact text
    `The app was not opened — you declined the third-party app warning.`, keep the launcher engaged
    (`launcher-installed-apps-section` and the tile still present), leave the query unchanged, do NOT send/
    clear the query to the companion (no `runGeneration` / companion dispatch), and create no
    `installed-qa3147-valid`/`companion-overlay` window, no binding and no teleport. The pre-fix world
    collapses the launcher and omits the declined strip (E-8).
  - FAIL IF: Escape or Enter collapses the shelf, omits the declined alert, sends the query to the
    companion, activates the acknowledge path, or opens/binds/teleports.

- [ ] **F-18 (R-3.3) [live]** — `acknowledge: true` records the acknowledgement persistently; later opens
  return `opened` without the warning again.
  Steps (store empty, app installed): execute_js
  `installed_app_open { appId: 'qa3147-valid', acknowledge: true }`.
  - EXPECTED: resolves `"opened"`; `installed-qa3147-valid` window exists; the store file lists
    `qa3147-valid`. Then `installed_app_close { appId: 'qa3147-valid' }`; then
    `installed_app_open { appId: 'qa3147-valid' }` (no `acknowledge`) — EXPECTED: resolves `"opened"`,
    the window is created again, and no `third-party-warning-dialog` renders. Then click the launcher
    tile: the window opens directly with no warning dialog.
  - Persistence across a host restart is read from the on-disk store document (ST-1 `read_document`
    round-trip unit test + the file content) — a second boot is not driven here.
  - FAIL IF: the acknowledgement is not recorded, a later open returns `acknowledgement_required` or
    shows the warning, or the window fails to open.

- [ ] **F-19 (R-3.3) [live]** — Removal forgets the acknowledgement; a reinstall re-asks at install time and records a fresh acknowledgement.
  Steps: with `qa3147-valid` acknowledged, remove it in Settings
  (`[data-testid="installed-apps-remove"]` on its row → confirm the removal dialog).
  - EXPECTED: `installed-apps-acknowledgements.json` no longer lists `qa3147-valid` (reads
    `{"version":1,"acknowledged":[]}` or the key is absent) — removal forgot the old acknowledgement.
    Reinstall the same archive with the token (`installed_app_install { archivePath, acknowledgement: "third-party-insecure-v1" }`):
    the token is required at install time (an invocation without it is refused — F-10), and the
    successful install records a FRESH acknowledgement for `qa3147-valid` (R-2.2 / F-6: the store
    reads `{"version":1,"acknowledged":["qa3147-valid"]}`). Then open without `acknowledge`: EXPECTED
    `"opened"` — the fresh install-time acknowledgement authorizes the open; it is NOT
    `"acknowledgement_required"`.
  - FAIL IF: the id remains acknowledged after removal, a reinstall without the token succeeds, or the
    fresh install fails to record the acknowledgement (the subsequent open returns
    `"acknowledgement_required"`).

- [ ] **F-20 (R-3.4) [seam]** — Acknowledgement store unit tests: path, constants, fail-closed, atomic, per-id.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` (`run-exitcode.ps1`).
  - EXPECTED: `acknowledgement_store_path(data_dir)` resolves to
    `<data_dir>/installed-apps-acknowledgements.json` (sibling of `installed-apps/`, never inside an
    `<id>/` tree); `ACKNOWLEDGEMENT_STORE_FILENAME == "installed-apps-acknowledgements.json"` and
    `ACKNOWLEDGEMENT_STORE_VERSION == 1`; `read_document` returns `{version:1, acknowledged:[]}` for a
    missing file, corrupt JSON, and an unknown `version` — never an error; `is_acknowledged` is
    per-id (A acknowledged never enables B); `record_acknowledgement` writes a sorted set, leaves no
    `.tmp` sibling, and is idempotent; `forget_acknowledgement` drops only the named id, and a removal
    whose store write fails / whose install directory is already gone still completes (best-effort).
  - FAIL IF: any corrupt/unknown-version branch reads as acknowledged, a `.tmp` file remains, the path
    resolves inside `installed-apps/<id>/`, or removal fails when the store is unwritable.
  - NOTE: the corrupt/unknown-version branches here are the ST-1 unit pins; the live end-to-end
    induction is F-21.

- [ ] **F-21 (R-3.4) [live]** — Corrupt or unknown-version store fails closed end-to-end.
  Steps: with `qa3147-valid` installed, write the store to (a) `{ not json` then (b)
  `{"version":2,"acknowledged":["qa3147-valid"]}`; each time execute_js
  `installed_app_open { appId: 'qa3147-valid' }` (no `acknowledge`). Control: restore
  `{"version":1,"acknowledged":["qa3147-valid"]}` and repeat.
  - EXPECTED: (a) and (b) both resolve `"acknowledgement_required"` and no `installed-qa3147-valid`
    window exists; the control resolves `"opened"` and creates a window.
  - FAIL IF: either corrupt/unknown-version form resolves `"opened"` or creates a window.

- [ ] **F-22 (R-3.4) [live]** — No Fredo-app surface for an unacknowledged app.
  Steps: on a boot with no `installed-*` window and `qa3147-valid` installed + unacknowledged, list
  windows (`tauri_manage_window action="list"`) and grep `<env-root>/logs/dev-env-stdout.log` for a
  current-boot `installed-app serve` line for the id; then perform one unacknowledged open attempt
  (F-12) and re-read both. Control: acknowledge + open (F-18) and re-read — the serve line appears.
  - EXPECTED: zero `installed-*` windows and zero `installed-app serve` lines for `qa3147-valid`
    before any acknowledgement is recorded.
  - FAIL IF: an `installed-qa3147-valid` window or a serve line exists before an acknowledgement.

---

## AC-3 (R-4.1) — the warning gate is documented and the installed-tier isolation stays the control

- [ ] **F-23 (R-4.1) [structural]** — `docs/SECURITY.md` records the trust-model condition, the gate and
  the store semantics; the installed-tier control sentences are retained.
  Steps: Read/Grep `docs/SECURITY.md` at the spec tip. Quote each sentence read (search terms
  case-insensitive; quote the exact case found).
  - EXPECTED claim allowlist:
    - (a) **[NEW]** a sentence recording the human-accepted trust-model condition: relaxing the
      installed-app isolation is acceptable only behind the explicit user-facing insecurity warning
      and acknowledgement;
    - (b) **[NEW]** the install-time and open-time insecurity warning and the recorded-acknowledgement
      gate (open refused until warned and acknowledged);
    - (c) **[NEW]** the acknowledgement store's path `<app_data_dir>/installed-apps-acknowledgements.json`,
      version `1`, fail-closed reads (missing/corrupt/unknown-version reads as nothing acknowledged)
      and atomic writes;
    - (d) **[NEW]** the statement that this slice leaves the installed-tier capability isolation pins
      unchanged as the control (the capability-boundary re-cut is follow-up `#3502`);
    - (e) **[RETAINED][GUARD]** the control sentences are the #3502 re-cut ones and remain present
      and unedited by this slice: "`installed-*` matches exactly ONE capability, and it grants a named
      companion-host set (Spec #3146, re-cut by Spec #3502)" and "Named companion-host capability set,
      declared capabilities, per-app consent (re-cut by Spec #3502)". The pre-widening "One command,
      declared capabilities, per-app consent." sentence is GONE (rewritten to the named-set boundary,
      never an annotation beside the falsified sentence — G-555).
  - FAIL IF: any of (a) through (d) is absent (quote the file text proving the absence),
    a wrong store filename/version is recorded, or any (e) sentence was rewritten or removed.

- [ ] **F-24 (R-4.1) [structural]** — `docs/ARCHITECTURE.md` records the acknowledgement record and the
  changed command shapes.
  Steps: Read/Grep `docs/ARCHITECTURE.md` (the installed-apps module map and the command table) at the
  spec tip; quote the sentences read.
  - EXPECTED claim allowlist:
    - (a) **[NEW]** a module-map entry for `acknowledgement.rs` and the acknowledgement store
      filename / version;
    - (b) **[NEW]** the command-table rows for `installed_app_install` and
      `installed_app_install_development` name the `acknowledgement` token `third-party-insecure-v1`;
    - (c) **[NEW]** the `installed_app_open` row names the `acknowledgement_required` outcome and the
      optional `acknowledge` argument (the old `→ ()` row no longer describes the contract);
    - (d) **[RETAINED][GUARD]** the control sentences are the #3502 re-cut ones and remain present
      and unedited by this slice: "A third-party app's window holds a named companion-host capability
      set, and nothing else (Spec #3146, re-cut by Spec #3502)" and the host-route window-build
      sentence ("built at the host route — `WebviewUrl::App(installed_app_host_route(id))` … the
      former `WebviewUrl::External(<origin>/<id>/)` build was retired by Spec #3502"). The
      pre-widening "An installed application reaches exactly one capability." and "never the `App`
      URL variant" sentences are GONE (rewritten, G-555).
  - FAIL IF: the command table still states `installed_app_open` returns `()` with no outcome/option,
    `acknowledgement.rs` / the store is not recorded, or a retained control sentence was rewritten.

- [ ] **F-25 (R-4.1) [structural]** — The installed-tier boundary pins are the #3502 re-cut ones and green (the control).
  Steps: `cargo test --lib --locked` from `apps/tauri/src-tauri`; quote the pass lines and the
  capability population read (the four shipped capability files, enumerated by directory listing —
  Spec #3563 retired the #3383 `overlay-commands.json` third-class file).
  - EXPECTED: these named tests pass —
    `runtime::capability_guard::exactly_one_capability_reaches_the_installed_tier`,
    `runtime::capability_guard::every_other_capability_matches_no_installed_label`,
    `runtime::capability_guard::the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`,
    `runtime::capability_guard::control_c9_the_installed_tier_widenings_still_redden_g_o8`,
    `runtime::capability_guard::the_host_csp_frames_only_the_fredoapp_origin`,
    `applications::installed_apps::window::tests::the_constants_are_the_plans_values`,
    `applications::installed_apps::window::tests::the_host_route_is_the_installed_app_view_and_the_id`
    — and the population they assert is the **#3502 re-cut boundary**: exactly ONE capability file
    matching `installed-*` (`capabilities/installed-app-commands.json`, `windows: ["installed-*"]`,
    no `webviews`, no `remote`), its `permissions` exactly the ordered 8-entry named companion-host
    set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`), every `core:*` entry within the
    3-entry `core:event` allowlist (`INSTALLED_CAPABILITY_CORE_PERMISSIONS`), the file bytes equal to
    the re-cut `INSTALLED_CAPABILITY_FILE_LITERAL`; the `window.rs` build audit asserts the host
    route — one `WebviewWindowBuilder::new(` site, zero `WebviewUrl::External(`, one
    `WebviewUrl::App(` whose argument is `installed_app_host_route(` — and
    `installed_app_document_url(id)` stays the framed document URL `<fredoapp origin>/<id>/`.
  - FAIL IF: any named test fails, a second capability matches `installed-*`, the permission list is
    not the exact ordered 8-entry set, a `core:*` outside the 3-entry allowlist is accepted, the byte
    literal differs, or the window-build audit still pins `WebviewUrl::External` (the pre-change world).

---

## Perceptual a11y rows (definitions single-sourced in the QA playbook, referenced by id)

- [ ] **F-26 (A11Y-FOCUS) [live]** — Focus visibility of the warning dialog controls in BOTH shipped
  presets (light + dark). Drive with the explicit focus action on `third-party-warning-acknowledge`
  and `third-party-warning-decline` (not a Tab traversal); read `getComputedStyle` focus indicator.
  The observed mechanism is the recipe path `theme.recipes.button.base.focusRingColor: 'accent.focusRing'`
  at `apps/ui/src/app/theme/system.ts:197-199` (deep-merged over Chakra's built-in `button` recipe,
  outranking the `@layer base` global rule at `system.ts:149-152`), resolving to `var(--accent-strong)`
  (bridged by `system.ts:76-93` from `accent.focusRing`, `tokens.ts:165-179`).
  - EXPECTED: each focused control's computed focus indicator resolves to `var(--accent-strong)` in
    both presets and is NOT Chakra's framework stock gray `#a1a1aa`.
  - FAIL IF: no visible ring in either preset, the computed indicator is `#a1a1aa` instead of
    `var(--accent-strong)`, or the ring is only read from the base-layer rule.
  - CONTROL: the same control focused must be visibly indicated in both presets.

- [ ] **F-27 (A11Y-REDUCED-MOTION) [live]** — `prefers-reduced-motion` honoured on the warning dialog.
  Read the loaded CSSOM plus `matchMedia('(prefers-reduced-motion: reduce)').matches` (the live flip is
  undrivable by the bridge).
  - EXPECTED: either the loaded CSSOM carries a `@media (prefers-reduced-motion: reduce)` suppression
    for the dialog's animation/transition, OR the owning sub-task (ST-2) carries a committed
    static/unit pin asserting the suppression (name the pin and its reading).
  - FAIL IF: the surface's `animation`/`transition` still runs under the reduce rule AND ST-2 carries
    no unit pin.

- [ ] **F-28 (A11Y-TARGET-SIZE) [live]** — Minimum target size (>= 24x24 CSS px) on the rendered
  interactive controls `third-party-warning-acknowledge` and `third-party-warning-decline`, measured
  once via `getBoundingClientRect` (width and height).
  - EXPECTED: both interactive controls measure >= 24x24 CSS px (the UI/UX record sets `minH="44px"` /
    `minW="44px"` and states 44 x 44 CSS px; record the actual width x height).
  - FAIL IF: an interactive control measures < 24x24 CSS px (e.g. 20x20).
  - CONTROL: a decorative, non-interactive element of the same small size MUST NOT fail — record which
    element was used as the control.

---

## Design pin row

- [ ] **F-29 ([pin]) [live]** — The warning dialog renders the pinned UI/UX design direction
  `Third-party insecurity gate`: assert its named traits on the RENDERED warning dialog surface in
  both theme presets.
  - EXPECTED: title `Third-party apps are insecure`; body sentence (install context verbatim; open
    context prefixed `QA3147 Valid is a third-party app. `); left-hand decline `Cancel` and right-hand
    accent acknowledge `I understand, continue` with 8px gap; initial focus on decline; dialog `bg`
    resolves `--card-bg` (`bg.surface`) with a 1px `border.default` boundary and radius 6px
    (`radius md` — Chakra `md` = 0.375rem); warning band resolves a 10% `--status-warning`
    `color-mix` over the surface, radius 6px (`radius md`); title 600 weight at `md` size; body 14px
    (`sm`) `lineHeight="short"`; Escape/backdrop closes with no install invoked / no open, binding
    or teleport; light and dark both repaint from tokens with no hardcoded value.
  - FAIL IF: the dialog does not render, omits the insecurity sentence, names the app only in the
    install context, focuses acknowledge first, routes Escape/backdrop to acknowledge, renders the
    framework stock surface (default radius/shadow/font stack/palette colour) instead of the
    direction's named traits, or the dialog/warning-band computed border-radius is not 6px
    (`radius md`).

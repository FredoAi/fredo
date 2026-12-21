# installed-apps-host — Functional Test Cases

> Durable functional suite for **opening a third-party app as a Fredo app with the companion usable
> in it** (Spec / backlog issue **#3502** — the isolation-relaxation / Fredo-app integration slice;
> the disclosure gate is #3463, the local-backend step is #3504, the overlay class retirement is
> #3563, the eval-seam relay is #3564, the stale-prose sweep is #3565).
>
> Every case below is the executable form of the `## QA Expert` -> `### QA Plan` table in the
> implementation plan. The plan states the single verification-policy declaration for this spec;
> these cases are executed under it. This feature ships **no OTLP producer of its own**, so live
> receipts are rendered-webview / window-list / host-log reads on the running app (never a
> fabricated `telemetry_spans` leg).
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **ST-1** — host window build (`window.rs`: `INSTALLED_APP_HOST_VIEW`, `installed_app_host_route`)
> - **ST-2** — host bundle route + identity + fail-closed companion gates (`InstalledAppHost.tsx`,
>   `Router.tsx`, `windowIdentity.ts`, `CompanionEntity.tsx`)
> - **ST-3** — host CSP `frame-src`, capability widening, capability-guard re-cut, regenerated
>   `gen/schemas/capabilities.json`
> - **ST-4** — retire the `installed-*` -> overlay re-address + launcher comment re-cut
> - **ST-5** — boundary docs (`docs/ARCHITECTURE.md`, `docs/SECURITY.md`)

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3502 -EnvId <id> -EnvSlot <n>` (after `align-root`; never `-Action Restart`) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester), data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for DOM/JS reads |
| Host commands | `tauri_webview_execute_js` in `main` or the `installed-<id>` webview invoking `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` |
| Window list | `tauri_manage_window action="list"` |
| OS window list / mirror | `powershell -File .opencode/scripts/window-a11y.ps1 -List`; `-TitleLike "QA3504" -NamesOnly` for the local-backend mirror |
| Host log | `<env-root>/logs/dev-env-stdout.log` (grep `fredoapp` serve lines and `installed-app backend` lines, current boot only) |
| Ack store | `<env-root>/data/installed-apps-acknowledgements.json` (`{"version":1,"acknowledged":[...]}`) |
| Consent store | `<env-root>/data/installed-apps-consent.json` (`{"version":1,"grants":{...}}`) |
| Install root | `<env-root>/data/installed-apps/<id>/` |
| Fixture package | `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` — manifest `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json` names `qa3147-valid` (`qa3147-valid-1.0.0.zip`, displayName `QA3147 Valid`, version `1.0.0`). Run once before the cases. |
| Backend fixture | `node .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs`, then `--verify` — produces `qa3504-backend` (`<out>/packages/qa3504-backend-1.0.0.zip`), `qa3504-addon-backend` (`<out>/addon-root/...`), and probe `.opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1` (`-Action Listeners`, `-Action Http`, `-Action SelfTest`). Run once before F-1's folder leg and F-15/F-18. |
| UI unit/component suites | `pnpm --filter @fredo/ui test:run` (vitest) |
| Rust unit/gate suites | `cargo test --lib --locked` from `apps/tauri/src-tauri` (disclose a `cargo test` substitution for `nextest`, G-282), wrapped by `run-exitcode.ps1` for the exit code |

> **Pre-state for the live cases:** install `qa3147-valid` once (with
> `acknowledgement: "third-party-insecure-v1"`), then confirm
> `<env-root>/data/installed-apps-acknowledgements.json` lists `qa3147-valid`; write
> `{"version":1,"acknowledged":[]}` when a case needs the unacknowledged pre-state.

---

## AC-1 (R-1.1 .. R-1.8) — a third-party app opens as a Fredo app with the companion fully usable in it

- [x] **F-1 (R-1.1, ST-1) [live]** — Opening an acknowledged app builds the `installed-<id>` window
  as the Fredo host route.
  Steps: from `main` execute_js `installed_app_open { appId: "qa3147-valid" }`; `tauri_manage_window action="list"`;
  execute_js in the `installed-qa3147-valid` webview: `location.href`, then read the DOM snapshot:
  root `[data-testid="installed-app-host"]` with `data-app-id="qa3147-valid"`, exactly one
  `<iframe data-testid="installed-app-frame">`,
  its `src` and `title`, its `getBoundingClientRect()` and computed border width; read the host log for
  the current-boot `fredoapp` serve line; screenshot.
  - EXPECTED: `installed_app_open` resolves `"opened"`; window list shows label `installed-qa3147-valid`
    titled `QA3147 Valid`; `location.href` carries `view=installed-app` and `id=qa3147-valid`; the root
    carries `data-app-id="qa3147-valid"` and contains exactly ONE iframe with
    `src` `http://fredoapp.localhost/qa3147-valid/` (Windows; `fredoapp://localhost/qa3147-valid/`
    elsewhere) and non-empty `title` `QA3147 Valid`; the frame rect covers the viewport
    (`x <= 0`, `y <= 0`, `width >= innerWidth`, `height >= innerHeight`; computed border-width 0);
    the screenshot shows the third-party app's own interface; the host log carries a current-boot
    `fredoapp` serve line for `qa3147-valid`; zero `installed-app-host-unknown` nodes.
  - FOLDER-SOURCED LEG: point `installed_apps_addon_folder_set { folderPath: "<out>/addon-root" }`,
    install/acknowledge the folder app `qa3504-addon-backend` as needed, open it the same way —
    EXPECTED the same host root and one frame at its own `fredoapp` URL.
  - FAIL IF: the window loads `http://fredoapp.localhost/qa3147-valid/` directly with no
    `installed-app-host` root and no iframe (the pre-change world), the iframe count or `src` differs,
    the frame does not cover the viewport, no current-boot `fredoapp` serve line appears, or the
    folder-sourced leg renders no host root.
  - EDGE (singleton control): `installed_app_open` for the same id again focuses the existing window
    and does not create a second `installed-qa3147-valid` window.

- [x] **F-2 (R-1.1, ST-1) [seam]** — Window-build unit pins: host-route URL, label, document-URL
  helper, no `WebviewUrl::External`.
  Instrument: `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --lib --locked"`
  from `apps/tauri/src-tauri`; quote the pass lines.
  - EXPECTED: `installed_app_host_route("qa3147-valid") == "index.html?view=installed-app&id=qa3147-valid"`;
    `INSTALLED_APP_HOST_VIEW == "installed-app"`; `the_label_is_the_installed_prefix_plus_the_id`,
    `the_document_url_is_the_fredoapp_origin_and_never_the_host_origin`,
    `the_open_target_carries_the_display_name_as_the_title` and the close / singleton / `Destroyed`-hook
    pins stay green; `open_installed_app_window` builds `WebviewUrl::App(installed_app_host_route(id))`
    with zero `WebviewUrl::External` in `window.rs`.
  - FAIL IF: a named test fails, the route literal differs, the build still constructs
    `WebviewUrl::External` (the pre-change world), or the document-URL helper now returns the host route.

- [x] **F-3 (R-1.1, ST-2) [seam]** — TS host-route helpers and the cross-source origin and view pin.
  Instrument: `pnpm --filter @fredo/ui test:run`.
  - EXPECTED: `readInstalledAppHostId` accepts `id=qa3147-valid` (trimmed) and returns `null` for
    absent, blank, uppercase, underscore, leading-dash, dot-segment and space-bearing ids;
    `installedAppOrigin("http:") == "http://fredoapp.localhost"` and
    `installedAppOrigin("https:") == "fredoapp://localhost"`;
    `installedAppDocumentUrl("qa3147-valid", "http:") == "http://fredoapp.localhost/qa3147-valid/"`;
    the cross-source pin reads `apps/ui/src/applications/app-window/InstalledAppHost.tsx` and
    `apps/tauri/src-tauri/src/applications/installed_apps/window.rs`, asserts
    `INSTALLED_APP_HOST_VIEW == "installed-app"` in both, and the origin literals equal
    `INSTALLED_APP_ORIGIN` per platform.
  - FAIL IF: a helper returns another origin or a trailing-segment URL, a malformed id is accepted
    (returns a string), the TS mirror differs from the Rust constant, or the cross-source pin is absent.

- [x] **F-4 (R-1.1, ST-2) [live]** — An invalid or absent id renders `installed-app-host-unknown`
  instead of the frame. *(RE-CUT by Fix Plan round 2 — the evidence producer is the same shipped route
  rendered in `main` + the committed component test; the host-window JS channel is a named limitation.)*
  Steps: in `main` (`tauri_webview_execute_js` — `main` is a built-in bundle window where the bridge's
  channel works), navigate to the same shipped bundle route with a malformed id —
  `index.html?view=installed-app&id=BAD%20ID` — wait for the render, read the DOM; repeat with the
  blank-id form `index.html?view=installed-app&id=`. Then re-drive the host-window leg with the native
  instruments only: `installed_app_close` / `installed_app_open` from `main`,
  `tauri_manage_window action="list"`, `window-a11y.ps1 -TitleLike "QA3147"`, the host log.
  - EXPECTED: `[data-testid="installed-app-host-unknown"]` present; zero `<iframe>` in the document;
    zero focusable controls inside the card and the document (no button, input, select or `a[href]`);
    heading text exactly `This app window can't be opened`; body text exactly `This window has no valid
    installed-app id, so there is no app to show here. Close this window and open the app again from
    Fredo.`; the blank-id form renders the same fallback; the committed `InstalledAppHost.test.tsx`
    covers absent/blank/uppercase/underscore/leading-dash/dot-segment/space-bearing ids.
  - CONTROL: `installed_app_close { appId: "qa3147-valid" }` then `installed_app_open { appId: "qa3147-valid" }`
    restores the `installed-qa3147-valid` host window (window list + fresh current-boot `fredoapp` serve
    line) with the framed document (`window-a11y.ps1` shows the framed document; the capture shows the
    fixture UI).
  - FAIL IF: the route renders an iframe for a malformed or absent id, renders a close button or
    launcher chrome, the fallback copy differs from the two bound sentences, or the control open does
    not restore the host window.
  - NAMED LIMITATION (child-window JS channel boundary): `tauri_webview_execute_js` / `dom_snapshot` /
    `read_logs` time out at 2000 ms against the healthy `installed-*` child window (the bridge's
    `script_result` invoke is outside the named capability set; widening it is forbidden by AC3), so
    the host-window reload lever is NOT the producer. The DOM clauses are taken on the same shipped
    route rendered in `main` (the `?id=` route is pure — same component, same styles) and the committed
    component test; the host-window leg is taken with the native instruments. A row claiming a DOM read
    inside `installed-qa3147-valid` is UNVERIFIED by the boundary, never a PASS.

- [x] **F-5 (R-1.1, ST-2) [seam]** — Committed component tests: host-route DOM, fallback, one
  companion, Router branches.
  Instrument: `pnpm --filter @fredo/ui test:run` over the committed `InstalledAppHost`, `Router`
  tests (name the test titles from the run output).
  - EXPECTED: a valid id renders the root (`installed-app-host`, `data-app-id`) and one iframe
    (`installed-app-frame`) with the `displayName` as `title` and the raw id when the installed-apps
    list is unresolved or the app is not listed; an invalid or absent id renders
    `installed-app-host-unknown` with no iframe and no button; `InstalledAppHost` renders no companion
    element (no second `FredoCompanion` mount); a Router test renders `InstalledAppHost` for
    `view=installed-app` and keeps `view=app` -> `StandaloneAppWindow`, `view=overlay` ->
    `CompanionOverlayHost`, `view=terminal` -> `TerminalWindow`, `view=doom` -> `DoomWindow`, no view
    -> `Home`.
  - FAIL IF: a route branch changes, the component mounts a second companion, the title falls back
    empty, or no committed test covers the fallback.

- [x] **F-6 (R-1.2, ST-2, ST-4) [live]** — Teleport the companion into the `installed-<id>` host
  window with no `companion-overlay` window.
  Steps: with `qa3147-valid` open as the host window (F-1) and the companion seated in `main`,
  activate `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]` in `main`;
  DOM snapshots in `main` and in the `installed-qa3147-valid` webview; `tauri_manage_window action="list"`;
  invoke `companion_binding_get` from `main`; screenshot.
  - EXPECTED: in the `installed-qa3147-valid` webview the companion mounts over the frame —
    `[data-testid="fredo-companion-surface"]` and `.fredo-companion-avatar` present; the frame
    `[data-testid="installed-app-frame"]` still present and viewport-covering; `main` shows the away
    state (no second `.fredo-companion-avatar`, companion surface absent); `tauri_manage_window
    action="list"` shows no `companion-overlay` label; `companion_binding_get` returns
    `{appId: "qa3147-valid", hostingId: "installed-qa3147-valid"}`; the screenshot shows the avatar
    over the third-party app.
  - FAIL IF: the companion does not mount in the host window, a second companion renders in `main`, a
    `companion-overlay` window is created (the pre-change re-address), the binding `hostingId` differs,
    or the frame disappears.

- [x] **F-7 (R-1.2, ST-2) [seam]** — Identity pins: `labelFromSearch`, `isInstalledAppHostWindow`,
  teleport-destination and overlay predicates.
  Instrument: `pnpm --filter @fredo/ui test:run` (the committed `windowIdentity` tests).
  - EXPECTED: `labelFromSearch` maps `?view=installed-app&id=qa3147-valid` to `installed-qa3147-valid`
    and a blank id to `main`; `isInstalledAppHostWindow()` true for `installed-qa3147-valid` and false
    for `main`, `app-foo`, `terminal`, `doom`, `companion-overlay`; `isTeleportDestinationLabel("installed-qa3147-valid")`
    true (unchanged); `isCompanionOverlayWindow()` false for an `installed-*` label; a
    `companion-teleport` naming `installed-qa3147-valid` mounts the companion in that window
    (component test).
  - FAIL IF: the fallback maps to `main`, `isInstalledAppHostWindow` is true for a non-installed label,
    `isTeleportDestinationLabel` or `isCompanionOverlayWindow` changed, or no committed test covers
    the identity.

- [x] **F-8 (R-1.3, ST-2, ST-3) [live]** — A turn addressed to the companion in the host window
  dispatches and answers there. *(RE-CUT by Fix Plan round 2 — re-driven after ST-2-FIX-1 with the
  composer on-screen in the host window; the console clause is re-cut to the reply-settled observable +
  the built-in control + the committed gate test.)*
  Steps: with the companion hosted in `installed-qa3147-valid` (F-6, after ST-2-FIX-1 — the composer is
  on-screen: `window-a11y.ps1 -TitleLike "QA3147"` shows the composer bounds inside the host window
  content rect, `offscreen=0`), deliver a turn into the host-window composer with native input:
  `.opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn` against the host
  window title (the round-1 built-in-window recipe) or a native typed prompt + native activate on the
  composer submit control; wait for the reply; read the host-window a11y tree (`window-a11y.ps1
  -TitleLike "QA3147"`) and a native capture, the `main` DOM (reply absent), `tauri_manage_window
  action="list"`, and `tauri_read_logs(source="console")` on `main`.
  - EXPECTED: the reply settles on the host window's `[data-testid="fredo-companion-surface"]`
    (non-empty settled reply text readable in the a11y tree / capture of `installed-qa3147-valid`);
    `main` renders no reply (`main` DOM shows no reply surface text for the turn); the frame
    `[data-testid="installed-app-frame"]` remains present and viewport-covering (the a11y tree shows
    the framed `QA3147 Valid` document; the capture shows the fixture UI behind the companion); the
    host log carries the current-boot serve lines; `main`'s console carries no ACL refusal naming
    `llm_chat_with_status` on the turn; the built-in turn control (F-20, `app-wireframe`) still answers
    a turn (`DELIVERY_MATCH=true`, reply settled); the committed `CompanionEntity.installedAppHostGate`
    test stays green (the host-window gate: voice off, no order confirmation, the turn path unchanged).
  - FAIL IF: the turn is ACL-refused in the host window (a refusal surfaced in the reply surface or the
    a11y tree), the reply renders in another window, the surface stays empty (a hang before dispatch),
    the composer is off-screen (`offscreen=1`) so no turn can be addressed, or the frame disappears.
  - NOTE: requires the companion engine healthy in the env; if no engine is available record the
    limitation (the reply leg is the named limitation).
  - NAMED LIMITATION (child-window console boundary): the host window's console is unreadable
    (`tauri_read_logs(source="console")` times out on `installed-*`), so the round-1 console clause
    (`[companion] runGeneration called`) is NOT the producer here; the no-ACL-refusal clause is asserted
    where a console is reachable (`main` on the turn dispatch + the built-in control F-20) and the
    reply-settled observable carries the host-window leg.

- [x] **F-9 (R-1.4, ST-4) [live]** — The binding records the host window and the arrival is not
  re-addressed to the overlay.
  Steps: after F-6, invoke `companion_binding_get` from `main`; `tauri_manage_window action="list"`;
  read the host log for the current boot.
  - EXPECTED: `companion_binding_get` returns `{appId: "qa3147-valid", hostingId: "installed-qa3147-valid"}`;
    the window list contains no `companion-overlay` label; the host log carries no current-boot overlay
    create line; the companion is hosted only in the `installed-qa3147-valid` window.
  - FAIL IF: the binding is absent or its `hostingId` differs, a `companion-overlay` window exists or
    is created (the pre-change branch), or the companion mounts in the overlay instead of the host window.

- [x] **F-10 (R-1.4, ST-4) [structural]** — The retired `installed-*` -> overlay re-address branch is
  gone from the host binding module.
  Steps: Read/Grep `apps/tauri/src-tauri/src/applications/companion_binding/commands.rs`; grep
  `companion_overlay::run_arrival` over `apps/tauri/src-tauri/src`; `cargo test --lib --locked`.
  - EXPECTED: zero `starts_with("installed-")` branch and zero `companion_overlay::run_arrival` call in
    `companion_binding/commands.rs`; zero production callers of `companion_overlay::run_arrival` in
    `apps/tauri/src-tauri/src`; `companion_overlay::close_overlay(app)` remains in `raise_loss`;
    `cargo test --lib --locked` green with the `state.rs` label and destination tests unchanged
    (`is_known_window_label`, `is_teleport_destination_label`, `app_id_for_label`).
  - FAIL IF: the `installed-*` branch or a `run_arrival` production caller remains, `close_overlay` left
    `raise_loss`, or a companion-binding state test reddens.

- [x] **F-11 (R-1.5, ST-2) [live]** — The host-window companion offers no voice hold-to-talk promise
  and no order-confirmation control.
  Steps: with the companion hosted in `installed-qa3147-valid` (F-6) and voice enabled in Companion
  settings: DOM snapshot in the host window; then the control leg in `main`.
  - EXPECTED: the composer renders (`fredo-companion-composer`); the hint
    `[data-testid="fredo-companion-composer-hint-sr"]` is absent or does not contain `Hold Space to speak`;
    the input placeholder carries no hold-to-dictate text; a pending order-confirmation request renders
    NO `[data-testid="fredo-order-confirmation"]`. CONTROL: in `main` (a built-in window) with voice
    enabled the hint carries `Hold Space to speak` and the confirmation renders when requested.
  - FAIL IF: the host window offers the hold-to-talk promise (the hint carries `Hold Space to speak`)
    or renders `[data-testid="fredo-order-confirmation"]` (the pre-change world: the gates only
    checked the overlay window).

- [x] **F-12 (R-1.5, ST-2) [seam]** — Committed component tests: the `voiceUsable` and
  `OrderConfirmation` gates.
  Instrument: `pnpm --filter @fredo/ui test:run` over the committed `CompanionEntity` tests.
  - EXPECTED: with `isInstalledAppHostWindow()` true (mocked label `installed-qa3147-valid`) the
    composer gets `voiceUsable` false (no hold promise) and `OrderConfirmation` renders null; with a
    built-in label (`main`, `app-foo`, `terminal`, `doom`) both gates are unchanged (voice per the
    setting, confirmation rendered); with the overlay label the shipped treatment is unchanged.
  - FAIL IF: the gate is not applied in the host window, applied to a built-in label, or the overlay
    branch changed.

- [x] **F-13 (R-1.6, ST-1) [live]** — The #3463 acknowledgement gate still refuses an unacknowledged
  open and builds no window.
  Steps: with `qa3147-valid` installed and the store `{"version":1,"acknowledged":[]}`: execute_js in
  `main` `installed_app_open { appId: "qa3147-valid" }`; window list; host log; open the launcher tile
  and decline the warning dialog. CONTROL: `installed_app_open { appId: "qa3147-valid", acknowledge: true }`.
  - EXPECTED: resolves `"acknowledgement_required"`; window list contains no `installed-qa3147-valid`
    label; the host log gains no current-boot `fredoapp` serve line; the launcher shows the warning
    dialog and a decline opens nothing. CONTROL: resolves `"opened"`, builds the host window and
    records the acknowledgement.
  - FAIL IF: the open resolves `"opened"` or builds any window while unacknowledged, the gate sits
    after the window build, or a declined acknowledgement opens a window.

- [x] **F-14 (R-1.6, ST-1) [seam]** — Committed tests: the gate order, the outcome strings, the
  argument shape and the store contract.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` via `run-exitcode.ps1`.
  - EXPECTED: the `commands_window.rs` order pins place the acknowledgement gate after record
    verification and before declaration materialisation, the local-backend step and the window build;
    the outcome strings `opened` and `acknowledgement_required`, the `acknowledge: Option<bool>`
    argument shape, the store version 1, the fail-closed read and the `third-party-insecure-v1` token
    are unchanged.
  - FAIL IF: a gate-order pin fails, the outcome strings or argument shape changed, or the store
    contract weakened.

- [x] **F-15 (R-1.7, ST-1, ST-3) [live]** — The #3504 local-backend step is preserved with the host
  window.
  Steps: install `qa3504-backend` (`installed_app_install { archivePath: "<out>/packages/qa3504-backend-1.0.0.zip",
  acknowledgement: "third-party-insecure-v1" }`), grant `high-risk.local-backend`
  (`installed_app_consent_grant { appId: "qa3504-backend", capability: "high-risk.local-backend" }`),
  open with `installed_app_open { appId: "qa3504-backend", acknowledge: true }`; read the mirror
  `window-a11y.ps1 -TitleLike "QA3504" -NamesOnly`; probe `qa3504-backend-probe.ps1 -Action Listeners
  -ExeLike 'qa3504-backend\files\backend\server.exe'`; `-Action Http -Port P` (no token); close the
  window and re-probe; the consent-revoke reload leg is F-18; run `the_csp_is_the_baseline_plus_one_exact_port`.
  - EXPECTED: the host window `installed-qa3504-backend` frames the document; the mirror reads
    `QA3504-CONFIG state=running port=P token=present`; the probe shows one
    `LISTENER ... local=127.0.0.1:P`; `-Action Http -Port P` without the token reads `HTTP=401`;
    closing the window stops the backend (`LISTENERS=0 PROCESSES=0`); the per-document CSP pin is green.
  - FAIL IF: the backend is not launched on loopback before the window builds, the token is not
    required (`HTTP` is not 401 without it), the close or `Destroyed` hook leaves the backend running,
    or the consent gate is bypassed.

- [x] **F-16 (R-1.7, ST-3) [seam]** — The #3504 pins stay green: per-document CSP plus one exact
  port, local-backend absence, spawn, capability-id set, manifest.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` via `run-exitcode.ps1`.
  - EXPECTED: `the_csp_is_the_baseline_plus_one_exact_port`,
    `the_local_backend_adds_no_command_no_capability_no_permission`,
    `the_local_backend_spawn_is_direct_and_path_free`,
    `the_capability_id_set_is_the_five_and_the_host_only_set_is_one`,
    `the_manifest_pin_is_recorded_and_verified` — all unchanged and green; `INSTALLED_APP_CSP` and
    `installed_app_csp_for` keep their exact directives.
  - FAIL IF: any named #3504 pin fails or was edited, `INSTALLED_APP_CSP` changed, or the per-document
    port policy widened beyond one exact port.

- [x] **F-17 (R-1.8, ST-2) [live]** — Live theme push is a no-op while the app is framed; the framed
  document keeps its served theme; the built-in canvas re-tints live. *(RE-CUT by Fix Plan round 2 —
  reconciled to R-1.8's accepted interim degradation #3564; the "host canvas re-tints" clause is
  dropped — the host canvas sits behind the full-viewport frame and is not the push's target.)*
  Steps: (1) static/route: read `typeof window.__FREDO_APPLY_THEME__` in the same shipped route rendered
  in `main` and grep `apps/ui/src` for `__FREDO_APPLY_THEME__` (zero hits; `bootstrap.js` is the only
  definer); (2) capture the `installed-qa3147-valid` host window natively before and after a live theme
  change in `main` (`overlay-evidence.ps1 -Action Capture`; change light/dark and the accent in
  `main`); (3) read `main`'s canvas computed background before/after and read `main`'s console.
  - EXPECTED: `typeof window.__FREDO_APPLY_THEME__ === "undefined"` in the host bundle document (the
    same shipped route rendered in `main` reads undefined; `bootstrap.js` is the only definer — the
    eval target is absent in the host document, so the push is a no-op); the framed document keeps the
    theme it was served with (the host-window native capture before/after the theme change is
    byte-identical — the framed `fredoapp` document is not re-themed); no uncaught console error on the
    theme change where a console is reachable (`main` console clean, no `__FREDO_APPLY_THEME__`
    exception); BUILT-IN CONTROL: `main`'s own canvas re-tints live (computed `--body-bg` changes with
    the preset — the push mechanism itself still works for the bundle windows).
  - FAIL IF: the host document defines or applies `__FREDO_APPLY_THEME__` as if it were the app
    document, an uncaught error appears on the theme change, the framed document's capture changes
    (the frame re-themed — the accepted degradation is a no-op for the frame), or `main`'s canvas does
    not re-tint (the built-in control).
  - NAMED LIMITATION (child-window JS channel / console boundary): the host-window JS reads
    (`typeof window.__FREDO_APPLY_THEME__`, computed background) and the host-window console are
    unreachable (`execute_js` / `read_logs` time out on `installed-*`); the row's DOM/static clause is
    taken on the same shipped route rendered in `main` plus the `apps/ui/src` grep and `bootstrap.js`,
    and the host-window leg is the native before/after capture.

- [x] **F-18 (R-1.8, ST-2, ST-4) [live]** — The beacon read/act leg settles as its typed timeout and
  the consent-revoke reload still reloads the app. *(RE-CUT by Fix Plan round 2 — the beacon leg is
  re-driven after ST-2-FIX-1; the console clause is re-cut to the typed timeout outcome + the host log.)*
  Steps: with the companion hosted in the host window (F-6, after ST-2-FIX-1 — the composer on-screen),
  trigger the agent snapshot read / order-run act (a turn whose read/act leg runs the beacon reporter,
  via the host-window composer with native input); read the host-window a11y tree
  (`window-a11y.ps1 -TitleLike "QA3147"`) and a native capture for the settled reply, and the host log
  for the current boot. Then with `qa3504-backend` open (F-15), revoke its `high-risk.local-backend`
  consent; read the host log serve lines, the a11y mirror, and the backend probe `-Action Listeners`.
  - EXPECTED (beacon leg): the read/act leg settles with the existing **typed timeout outcome** (quote
    the exact timeout sentence or typed timeout token the run produces in the reply surface) — never a
    hang and never a capability refusal; the reporter runs in the host bundle document and posts
    `/__fredo/beacon` on the host origin, so no beacon reaches the `fredoapp` handler and the nonce wait
    (`beacon.rs` `request_via_seam`) settles as its timeout — R-1.8's accepted interim degradation
    (#3564). EXPECTED (consent-revoke leg, unchanged — passed round 1): revoking the consent reloads
    the host window (a fresh current-boot `fredoapp` serve line appears in the host log, i.e. the
    iframe is re-created) and the backend stops (`LISTENERS=0`); the a11y mirror reads
    `state=consent_required` with the consent note.
  - FAIL IF: the read/act leg hangs or returns a capability refusal instead of its typed timeout, or the
    consent-revoke reload does not reload the host window / leaves the backend running.
  - NAMED LIMITATION (child-window console boundary): the host-window console is unreachable
    (`tauri_read_logs(source="console")` times out on `installed-*`), so the round-1 "console shows no
    capability refusal" clause is re-cut to the typed timeout outcome in the reply surface + the host
    log (no refusal line) — a console-based claim is asserted only where a console is reachable (`main`).

- [x] **F-19 (R-1.8, ST-2, ST-3) [structural]** — The eval seams are unchanged and no frame-relay or
  widening reaches the framed document.
  Steps: Read/Grep at the spec tip: `theme_push.rs`, `beacon.rs`, `commands_consent.rs`,
  `InstalledAppHost.tsx`, `capabilities/installed-app-commands.json`, `tauri.conf.json`.
  - EXPECTED: `theme_push.rs`, `beacon.rs` and `commands_consent.rs` eval into the `installed-<id>`
    window unchanged (no host-to-frame relay, no frame-targeting command); `InstalledAppHost.tsx` adds
    no iframe postMessage bridge and no eval; `installed-app-commands.json` grants nothing beyond the
    named 8-entry set; the host CSP `frame-src` names only the `fredoapp` origin.
  - FAIL IF: a relay or a frame-targeting grant/CSP widening was added, the eval target changed, or
    the named capability set carries an extra entry.

- [x] **F-20 (R-2.1, ST-2) [live]** — The built-in companion path is unchanged.
  Steps: in `main`, teleport the companion to an `app-*` window (e.g. an app opened in its own window)
  and to `terminal`; DOM snapshots in `main` and the destination windows; send a turn in the built-in
  window.
  - EXPECTED: the companion mounts there with `.fredo-companion-avatar`,
    `[data-testid="fredo-companion-surface"]` and the composer; `main` shows the away state; a turn
    addressed there answers there; the home seat behaviour is unchanged.
  - FAIL IF: a built-in teleport destination refuses the companion, the companion does not mount in
    the built-in window, or the host-window gates are true for a built-in label.

- [x] **F-21 (R-2.2, ST-3) [structural]** — The built-in capability surface and the overlay class are
  untouched.
  Steps: Read `capabilities/app-commands.json`, `capabilities/default.json`,
  `capabilities/overlay-commands.json`, `permissions/app/default.toml`; `cargo test --lib --locked`.
  - EXPECTED: `capabilities/app-commands.json` keeps `windows: ["main","terminal","doom","app-*"]` and
    `permissions: ["default"]`; `capabilities/default.json` unchanged; `permissions/app/default.toml`'s
    permission list unchanged; `capabilities/overlay-commands.json` unchanged (shipped 7 permissions);
    no other capability matches `installed-*`; `the_built_in_capability_still_targets_the_whole_built_in_class`,
    `every_other_capability_matches_no_installed_label` and the overlay-class pins (G-O1..G-O8, C1..C11)
    are green.
  - FAIL IF: any built-in capability gains or loses a window or permission, a second capability matches
    `installed-*`, the overlay capability changed, or an overlay or built-in pin reddens.

- [x] **F-22 (R-2.3, ST-2) [seam]** — The built-in `?view=app` route and `StandaloneAppWindow` are
  unchanged.
  Instrument: `pnpm --filter @fredo/ui test:run`.
  - EXPECTED: a Router test renders `StandaloneAppWindow` for `?view=app&id=<appId>`; the
    `open_app_window` host pin still builds `WebviewUrl::App("index.html?view=app&id=<appId>")`.
  - FAIL IF: the `?view=app` branch changed or the built-in window URL pin changed.

- [x] **F-23 (R-2.3, ST-2) [live]** — Live control: a built-in app opened in its own window keeps the
  `?view=app` route.
  Steps: open a built-in app in its own window (e.g. via the app's window mode in Settings or the
  launcher); `tauri_manage_window action="list"`; execute_js in the `app-<id>` webview: `location.href`;
  DOM snapshot.
  - EXPECTED: the window list shows `app-<id>`; `location.href` carries `view=app` and `id=<appId>`;
    the app renders inside the window unchanged; no `installed-app-host` root and no iframe in that window.
  - FAIL IF: the built-in own-window route changed to the installed-app host route, the app does not
    render, or an iframe appears in a built-in window.

- [x] **F-24 (R-3.1, ST-3) [seam]** — The re-cut installed-tier guard pins assert the named
  8-permission set, the core allowlist, the byte literal, the host-route window build and the host
  frame-src.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` via `run-exitcode.ps1`; quote
  the pass lines and the capability population (the five shipped capability files).
  - EXPECTED: `exactly_one_capability_reaches_the_installed_tier` (exactly ONE capability matches
    `installed-*` = `installed-app-commands.json`; `windows == ["installed-*"]`; no `webviews`; no
    `remote`; `permissions == INSTALLED_CAPABILITY_PERMISSIONS` the ordered 8-entry set; every `core:*`
    entry in `INSTALLED_CAPABILITY_CORE_PERMISSIONS` the 3-entry allowlist; the file bytes equal the
    re-cut `INSTALLED_CAPABILITY_FILE_LITERAL`), `every_other_capability_matches_no_installed_label`,
    `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`,
    `control_c9_the_installed_tier_widenings_still_redden_g_o8`, `audit_installed_window_build`
    (installed-apps source population: exactly one `WebviewWindowBuilder::new(`, zero
    `WebviewUrl::External(`, exactly one `WebviewUrl::App(` whose argument is `installed_app_host_route(`,
    the format literal `index.html?view={INSTALLED_APP_HOST_VIEW}&id=` present),
    `the_host_csp_frames_only_the_fredoapp_origin`.
  - FAIL IF: any named test fails, the permission list is not the exact ordered 8-entry set, a `core:*`
    outside the 3-entry allowlist is accepted, the byte literal differs, or the window-build audit
    still pins `WebviewUrl::External`.

- [x] **F-25 (R-3.1, ST-3) [structural]** — The shipped capability file and the regenerated schema
  carry the ordered 8-entry named set.
  Steps: Read `apps/tauri/src-tauri/capabilities/installed-app-commands.json` (quote the JSON);
  Read `apps/tauri/src-tauri/gen/schemas/capabilities.json` and find the `installed-app-commands` entry.
  - EXPECTED: identifier `installed-app-commands`; `windows: ["installed-*"]`; no `webviews`; no
    `remote`; permissions exactly
    `["core:event:allow-listen","core:event:allow-unlisten","core:event:allow-emit","allow-companion-binding-get","allow-companion-binding-teleport","allow-installed-apps-list","allow-llm-chat-with-status","allow-installed-app-invoke"]`
    in that order; the generated schema's `installed-app-commands` entry lists the same 8 permissions.
  - FAIL IF: the file's permission list or order differs from the named 8, `windows` is widened, a
    sixth capability file exists, or the committed generated schema still carries the single
    `allow-installed-app-invoke` permission.

- [x] **F-26 (R-3.2, ST-3) [seam]** — The four widening controls redden by name and the shipped set
  passes with zero violations.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` via `run-exitcode.ps1`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` (population: the four in-code
  fixture copies + the shipped set).
  - EXPECTED: (a) an undeclared `allow-*` grant (`allow-installed-app-remove`, plus `allow-stt-start`)
    returns the named violation `the named companion-host permission set`; (b) a `core:*` outside the
    allowlist (`core:window:allow-create`) returns the named violation `core:*` outside the named
    companion-host event allowlist; (c) `windows: ["*"]` returns a violation; (d) a second capability
    matching `installed-*` returns a violation; the shipped set returns zero violations; the fixture
    copies are discarded after the run and the shipped set is green in the same run (the restore
    control).
  - FAIL IF: any of the four controls returns zero violations, the shipped set itself reddens, or a
    control's violation message differs from the named one.

- [x] **F-27 (R-3.3, ST-3) [seam]** — Every removed pin has a replacement assertion and the #3504,
  overlay and built-in pins stay green.
  Instrument: `cargo test --lib --locked` from `apps/tauri/src-tauri` via `run-exitcode.ps1`; quote
  the run output's test names.
  - EXPECTED: the single-permission exact-set pin replaced by the ordered 8-entry named-set pin; the
    no-`core:*` clause replaced by the `core:*` only within the named 3-entry event allowlist clause;
    the `WebviewUrl::External` window-build pin replaced by the host-route pin with its inverted
    reddening control (replacing the build with `WebviewUrl::External(` reddens); the byte-literal pin
    re-cut; the #3504 per-document CSP pin, the local-backend absence, spawn, capability-id-set and
    manifest pins and the overlay-class pins stay unchanged and green; no named pin is missing from
    the run output.
  - FAIL IF: a removed pin has no replacement assertion, the inverted window-build control does not
    redden, or a preserved #3504, overlay or built-in pin is absent or red.

- [x] **F-28 (R-3.4, ST-3) [seam]** — Both host CSPs carry exactly the named `frame-src` and its audit
  reddens on each widening.
  Steps: Read `apps/tauri/src-tauri/tauri.conf.json` (parse the JSON); `cargo test --lib --locked`.
  - EXPECTED: `app.security.csp` and `app.security.devCsp` each carry exactly
    `frame-src http://fredoapp.localhost fredoapp:` — no wildcard, no `'self'`, no second origin,
    exactly one `frame-src` directive per policy, every other directive unchanged from the baseline;
    `the_host_csp_frames_only_the_fredoapp_origin` green; `audit_host_frame_src` controls `frame-src *`,
    `frame-src 'self'`, a second origin (`frame-src http://fredoapp.localhost fredoapp: https://evil.example`),
    a wildcard host (`frame-src http://*.localhost fredoapp:`) and a missing `frame-src` each return a
    violation; the shipped policies return zero.
  - FAIL IF: `frame-src` is absent from either CSP, carries `*`, `'self'` or a second origin, any of
    the five controls returns zero violations, or `INSTALLED_APP_CSP` gained a `frame-src` or
    `frame-ancestors` change.

- [x] **F-29 (R-3.4, ST-3) [structural/static]** — The host CSP frames only the `fredoapp` origin: the
  committed guard and the `tauri.conf.json` read. *(RE-CUT by Fix Plan round 2 — G-408: a static-config
  AC is verified from the config + the committed gate wrapper; the live `example.com` foreign-frame
  refusal is a named limitation because the Vite dev-served document carries no CSP — Tauri applies the
  policy on the production bundle protocol.)*
  Steps: run `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --lib capability_guard"`
  (or the isolated wrapper) and quote `the_host_csp_frames_only_the_fredoapp_origin` PASS; read
  `apps/tauri/src-tauri/tauri.conf.json` (`ConvertFrom-Json`) and quote `app.security.csp` and
  `app.security.devCsp`; read `audit_host_frame_src`'s controls.
  - EXPECTED: `the_host_csp_frames_only_the_fredoapp_origin` PASS — both `app.security.csp` and
    `app.security.devCsp` carry exactly `frame-src http://fredoapp.localhost fredoapp:`
    (`INSTALLED_HOST_FRAME_SRC`: no wildcard, no `'self'`, no second origin, exactly one `frame-src`
    per policy, every other directive unchanged from the baseline); the five `audit_host_frame_src`
    reddening controls (`frame-src *`, `frame-src 'self'`, a second origin, a wildcard host, a missing
    `frame-src`) each return a violation and the shipped policies return zero; the framed
    `installed-app-frame` paints the third-party app (F-1) with no `Refused to frame` observed where a
    console is reachable.
  - FAIL IF: `frame-src` is absent from either CSP, carries `*`, `'self'` or a second origin, any of the
    five controls returns zero violations, the guard test is absent or red, or the shipped policies
    return a violation.
  - NAMED LIMITATION (live foreign-frame leg): the Vite dev-served document carries NO
    Content-Security-Policy header and no `<meta http-equiv>` (`fetch(location.href)` response headers
    show no `content-security-policy`; Tauri applies the CSP on the production bundle protocol), so
    appending `<iframe src="https://example.com/">` to the dev-served host route produces no `frame-src`
    refusal (round 1 observed exactly that). The live foreign-frame refusal is NOT drivable in the dev
    env and is recorded as a named limitation — no dev CSP / meta-tag hack is added; the policy is
    verified on the config + the committed guard (F-28) and the production bundle protocol applies it.

- [x] **F-30 (R-3.5, ST-5) [structural]** — `docs/ARCHITECTURE.md` and `docs/SECURITY.md` record the
  new boundary and retain the #3463 and #3504 statements.
  Steps: Read/Grep both docs at the spec tip (search terms case-insensitive; quote each sentence in the
  exact case found; judge polarity; tag).
  - EXPECTED: [NEW] the framed third-party document shares the `installed-<id>` window's named
    companion-host capability set including `core:event:allow-emit` and everything outside that set
    stays ACL-refused; [NEW] the host `frame-src http://fredoapp.localhost fredoapp:`; [NEW] the
    host-route window build (the window loads Fredo's bundle at `?view=installed-app` and frames the
    `fredoapp` document); [NEW] the retired `installed-*` to overlay re-address; [NEW] the overlay
    class pending #3563; [NEW] the interim eval-seam degradation pending #3564 (live theme push no-op,
    beacon read/act timeout, consent-revoke reload preserved); [RETAINED][GUARD] the #3463 warning and
    acknowledgement condition extended, and the #3504 local-backend, consent and per-document CSP
    statements unchanged.
  - FAIL IF: any [NEW] claim is absent from either doc, a wrong permission or capability is named, or
    a retained #3463 or #3504 sentence was rewritten or removed.

- [x] **F-31 (R-3.6, ST-4) [structural]** — The overlay class stays shipped and untouched and the
  stale launcher comment is re-cut.
  Steps: Read at the spec tip: `capabilities/overlay-commands.json`, `companion_overlay.rs`,
  `CompanionOverlayHost.tsx`, `command_manifest.rs`, `companion_binding/commands.rs`,
  `LauncherInstalledAppsSection.tsx`; `cargo test --lib --locked`.
  - EXPECTED: `capabilities/overlay-commands.json` present with its shipped 7-permission set;
    `companion_overlay.rs`, `CompanionOverlayHost.tsx` and the `command_manifest.rs` overlay exemption
    unchanged; the overlay-class pins (G-O1..G-O8, C1..C11) green; the retired branch is gone from
    `companion_binding/commands.rs` (F-10); the stale re-address comment is gone from
    `apps/ui/src/applications/home/components/launcher/LauncherInstalledAppsSection.tsx` (zero hits
    for the re-address sentence).
  - FAIL IF: the overlay capability is widened or removed, an overlay pin reddens, the re-address
    branch or its stale launcher comment remains.

---

## Design pin row

- [x] **F-32 (R-1.1, ST-2) [pin] [live]** — The host route and the unknown-app fallback resolve the
  pinned UI/UX design direction `Framed Guest`. *(RE-CUT by Fix Plan round 2 — the evidence producer is
  the same shipped route rendered in `main` + the committed `InstalledAppHost.test.tsx` / theme tests +
  native instruments; the host-window JS channel is a named limitation.)*
  Steps: render the fallback in `main` via the same shipped route
  (`index.html?view=installed-app&id=BAD%20ID`) and read `getComputedStyle` on the fallback card
  (`borderRadius`, `padding`, the inner stack `gap`, the heading and body `font-family`) and on the
  frame (inset, border, `transition`/`animation`) on the valid-id render
  (`index.html?view=installed-app&id=qa3147-valid`); corroborate the host-window frame's inset/border
  and the no-authored-motion clause with a native capture of `installed-qa3147-valid` and the committed
  `InstalledAppHost.test.tsx` pins.
  - EXPECTED: the fallback card's computed `borderRadius` resolves to the theme radii.lg value
    (`0.5rem`), its padding is `16px` and gap `12px`; the heading `font-family` resolves to the
    `fonts.heading` token (`var(--font-primary)`) and the body to `fonts.body` (`var(--font-base)`);
    the host route applies no CSS transition or animation to the frame or the fallback (computed
    `transition-duration 0s` / `animation-name none`); the frame renders with inset 0 and border 0; the
    committed `InstalledAppHost.test.tsx` pins the same traits (no authored motion; the fallback card
    copy and no button).
  - FAIL IF: the fallback card renders the stock 0px radius or default padding/gap, or the heading/body
    font-family does not resolve to `fonts.heading`/`fonts.body`, or the host route applies any
    transition or animation to the frame or the fallback, or the frame renders with a non-zero inset or
    border.
  - NAMED LIMITATION (child-window JS channel boundary): `getComputedStyle` inside the
    `installed-qa3147-valid` child window is unreachable (`execute_js` times out on `installed-*`), so
    the computed-trait producer is the same shipped route rendered in `main` + the committed component
    test; the host-window frame is corroborated natively (capture + `window-a11y.ps1`). A row claiming a
    computed-style read inside the host window is UNVERIFIED by the boundary, never a PASS.

---

## Perceptual a11y rows (definitions single-sourced in the QA playbook, referenced by id)

- [x] **A11Y-FOCUS F-33 (R-1.5, ST-2) [live]** — Focus visibility on the companion controls hosted
  over the frame and zero focusable controls in the unknown fallback. *(RE-CUT by Fix Plan round 2 —
  the focus leg is taken on the same controls in a reachable built-in render + the committed theme
  focus test, or re-driven with native focus input in the host window now that F-6 makes the controls
  on-screen; the fallback clause is unchanged; the host-window JS channel is a named limitation.)*
  Steps: (a) render the companion's hosted controls in the built-in `app-wireframe` window (F-20 — the
  same shipped `CompanionEntity` / `CompanionComposer` controls on the away surface, a window where
  the JS channel and the explicit focus action work) and focus `.fredo-companion-avatar`,
  `[data-testid="fredo-companion-composer-input"]` and `[data-testid="fredo-companion-composer-submit"]`
  with the explicit focus action (`tauri_webview_interact action="focus"`), reading the computed focus
  indicator in BOTH shipped presets (light + dark); OR re-drive the same controls with native focus
  input in the `installed-qa3147-valid` host window (after ST-2-FIX-1 the controls are on-screen) and
  read the visible ring from a native capture; (b) quote the committed theme focus test; (c) render the
  fallback (F-4, same-route `main` render) and count focusable controls in the card and the document.
  - EXPECTED: each focused control's computed focus indicator resolves to the theme focus token
    `var(--accent-strong)` (the recipe path `theme.recipes.button.base.focusRingColor: 'accent.focusRing'`
    at `apps/ui/src/app/theme/system.ts:197-199`, deep-merged over Chakra's button recipe and bridged to
    `var(--accent-strong)` by `system.ts:76-93` from `accent.focusRing`, `tokens.ts:165-179`) and is
    never Chakra's stock `#a1a1aa`; the committed theme focus test is green; the fallback renders ZERO
    focusable controls (no button, input, select or `a[href]`).
  - FAIL IF: a focused companion control shows no visible ring in either preset, its computed indicator
    is `#a1a1aa` instead of `var(--accent-strong)`, the ring is read only from the base-layer rule, the
    committed theme focus test is absent or red, or the fallback renders a focusable control (the defect
    world: a close button in the fallback card).
  - CONTROL: the same element focused shows a visible indicator in both presets.
  - NAMED LIMITATION (child-window JS channel boundary): the host-window computed-style read is
    unreachable (`tauri_webview_execute_js` times out on `installed-*`), so the focus leg's producer is
    the same shipped controls in a reachable built-in window (`app-wireframe`, where the JS channel
    works) + the committed theme focus test, or a native focus input + native capture in the host
    window; a row claiming a computed-style read inside `installed-qa3147-valid` is UNVERIFIED by the
    boundary, never a PASS.

- [x] **A11Y-REDUCED-MOTION F-34 (R-1.1, ST-2) [live]** — `prefers-reduced-motion` honoured on the
  host route and the companion over it.
  Steps: read the loaded CSSOM in the `installed-qa3147-valid` host window plus
  `matchMedia('(prefers-reduced-motion: reduce)').matches` (the live flip is undrivable by the driver).
  - EXPECTED: the host route's own elements — root `[data-testid="installed-app-host"]`, frame
    `[data-testid="installed-app-frame"]` and the unknown fallback
    `[data-testid="installed-app-host-unknown"]` — carry NO computed transition or animation (computed
    `transition-duration` `0s` and `animation-name` `none` on the frame and the fallback card); the
    companion's shipped `@media (prefers-reduced-motion: reduce)` suppression remains in the loaded
    CSSOM; ST-2 carries a committed unit pin asserting the host route authors no transition or
    animation.
  - FAIL IF: the host route's frame or fallback carries a running animation or transition under the
    reduce rule AND ST-2 carries no static or unit pin, or the companion's shipped suppression rule is
    gone from the loaded CSSOM.
  - CONTROL: the same surface with the suppression rule present in the loaded CSSOM and the
    product-unit pin green.

- [x] **A11Y-TARGET-SIZE F-35 (R-1.2, ST-2) [live]** — Minimum target size (>= 24x24 CSS px) on the
  interactive controls in the host window.
  Steps: measured once via `getBoundingClientRect` on the rendered interactive elements in the
  `installed-qa3147-valid` host window: `.fredo-companion-avatar` and
  `[data-testid="fredo-companion-composer-submit"]` (record actual width x height); render the
  fallback (F-4) and confirm it offers no interactive control.
  - EXPECTED: each interactive control measures >= 24x24 CSS px; the fallback offers no interactive
    control; the control is a decorative non-interactive element of the same small size (the
    fallback's warning glyph chip), which MUST NOT fail.
  - FAIL IF: an interactive control in the host window measures < 24x24 CSS px (e.g. 20x20), or the
    row scores the decorative glyph chip as a failure.

---

## Copy-contract rows (ST-5 docs)

- [x] **DOC-BOUNDARY-1 F-36 (R-3.5, ST-5) [structural]** — The true claim: both docs state the framed
  third-party document shares the named companion-host capability set including
  `core:event:allow-emit` and everything outside it stays ACL-refused.
  Steps: Read/Grep `docs/ARCHITECTURE.md` and `docs/SECURITY.md` at the spec tip (search terms
  case-insensitive; quote each sentence in the exact case found).
  - EXPECTED: each doc carries a [NEW] sentence stating that the framed third-party document shares
    the installed-app window's named companion-host capability set including `core:event:allow-emit`,
    and that every command outside that named set remains ACL-refused; the sentence's polarity affirms
    the shared set; the named set the docs list matches the shipped ordered 8-entry set
    (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`).
  - FAIL IF: either doc lacks the shared-set statement, the statement omits `core:event:allow-emit`,
    the docs claim the framed document gets only `installed_app_invoke`, or the named set differs from
    the shipped 8-entry set.

- [x] **DOC-BOUNDARY-2 F-37 (R-3.5, ST-5) [structural]** — The false claim is absent: no doc still
  claims the installed tier reaches exactly one command or the window loads no Fredo bundle.
  Steps: Read/Grep `docs/ARCHITECTURE.md` and `docs/SECURITY.md` at the spec tip for the pre-widening
  vocabulary (`exactly one command`, `exactly ONE command`, `one command (installed_app_invoke)`,
  `reaches exactly one`, `loads no Fredo bundle`, `not a Fredo bundle`, `WebviewUrl::External`) — quote
  every hit in the exact case found and judge polarity.
  - EXPECTED: ZERO hits assert the pre-widening isolation as current; any surviving hit is a
    [RETAINED][GUARD] or [NEW] sentence stating the NEW boundary (e.g. naming what was retired) —
    quote it and state its polarity; the accepted #3565 debt (`docs/FAQ.md`,
    `docs/authoring-applications.md` and the stale prose comments) is OUT of this row's scope and is
    named here as the disposition, not a hit.
  - FAIL IF: either doc still states that the installed tier reaches exactly one command or that the
    installed-app window loads no Fredo bundle (quote the sentence), or a doc still says the window is
    built with `WebviewUrl::External` as the current build.

---

## Expected outcome

All F-1..F-37 cases PASS on the spec tip. A failing F-1 blocks the whole AC-1 live group; a failing
F-24/F-26/F-27/F-28 blocks AC-3; a failing F-20/F-21/F-22/F-23 blocks AC-2. Record any unrun row
`UNVERIFIED` with its reason; never a PASS by plausible reading.

---

## Round 1 results — tester, 2026-12-21 (tested tip `aacc0155c61e8feeb8b563553cfcc0fe021da19c`)

Env: isolated `spec3502` (slot 21: vite 16200, mcp 16201, otlp 16202/16203, PG 54476). Live child-window
receipts: the MCP bridge's JS channel (`execute_js`/`dom_snapshot`/`read_logs`) times out at 2000 ms against
the healthy `installed-*` / `app-*` child windows (the documented child-window boundary — the bridge's
`script_result` invoke is not in the window's capability set), so the host-window rows use the sanctioned
native instruments: `.opencode/scripts/window-a11y.ps1` (native UIA tree + bounds), the committed native
viewport capture (`overlay-evidence.ps1 -Action Capture`), `tauri_manage_window action="list"` (label /
title / URL), the host log (`dev-env-stdout.log`), and `main`-window IPC/DOM receipts. Where a DOM-level
read of the shipped route was needed it was taken by rendering the SAME bundle route in `main`
(`index.html?view=installed-app&id=...`) — disclosed per row as a substitution, never as the host window.

| Row | Verdict | Evidence (abridged) |
|---|---|---|
| F-1 | **FAIL** | Window `installed-qa3147-valid` titled `QA3147 Valid` at `index.html?view=installed-app&id=qa3147-valid`; host log serve lines `fredoapp://localhost/qa3147-valid/` 200 + `main.js` 200; capture shows the third-party fixture UI; a11y tree shows Document `Fredo` → Document `QA3147 Valid` → Text `qa3147-valid mounted (Spec #3147 ST-2 install fixture).`; same-route main render shows root `[data-testid="installed-app-host"][data-app-id="qa3147-valid"]` + exactly one `[data-testid="installed-app-frame"]` src `http://fredoapp.localhost/qa3147-valid/` fixed inset 0 100vw×100vh border 0 covering the viewport; zero unknown nodes; folder leg `qa3504-addon-backend` opened as `installed-qa3504-addon-backend` with its framed document + serve lines; singleton control: re-open kept 5 windows and focused the existing one. **FAIL clause:** frame `title` is `qa3147-valid` (raw id), not `QA3147 Valid` — `InstalledAppHost` never calls `refreshInstalledApps` and a fresh host window has an empty store (refresh happens only via a non-null companion binding). Expected `title` `QA3147 Valid`; actual `qa3147-valid`. Repro: open `qa3147-valid` from a cold window with no companion binding, render the route in main, read `[data-testid="installed-app-frame"].title`. |
| F-2 | PASS (targeted cargo) | `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1,applications::installed_apps'` → 525 passed, 0 failed, 1 ignored: `window::tests::the_host_route_is_the_installed_app_view_and_the_id`, `the_label_is_the_installed_prefix_plus_the_id`, `the_document_url_is_the_fredoapp_origin_and_never_the_host_origin`, `the_open_target_carries_the_display_name_as_the_title`, `the_open_target_title_marks_a_development_build`, `closing_a_present_window_returns_true_and_closes_that_label`, `every_accepted_id_yields_a_label_tauri_accepts`, `the_destroyed_hook_stops_the_local_backend_on_the_built_window`, `a_stubborn_close_escalates_to_destroy_and_still_returns_true`; capability_guard `a_folder_sourced_apps_window_is_built_at_the_host_route_like_any_installed_one` (audit: one builder, zero `WebviewUrl::External`, one `WebviewUrl::App(installed_app_host_route(`, inverted control reddens). Full-suite run caveat: see S-8. |
| F-3 | PASS | `pnpm --filter @fredo/ui test:run` (368 files / 5737 tests) + targeted `InstalledAppHost.test.tsx` / `windowIdentity.test.ts` 56 tests: `readInstalledAppHostId` valid/trimmed + null for absent/blank/uppercase/underscore/leading-dash/dot/space; `installedAppOrigin`/`installedAppDocumentUrl`; cross-source pin `INSTALLED_APP_HOST_VIEW` + origin literals. |
| F-4 | UNVERIFIED | Named blocker: the fallback reload lever is `execute_js` in `installed-qa3147-valid`, and the MCP bridge's JS channel times out against the healthy child window (2000 ms; the bridge `script_result` invoke is not granted to `installed-*`). Corroboration (substitution, not the named producer): the same shipped route rendered in `main` — `index.html?view=installed-app&id=BAD%20ID` and `id=` both render `[data-testid="installed-app-host-unknown"]`, zero iframe, zero focusable controls in the whole document, heading `This app window can't be opened`, body `This window has no valid installed-app id, so there is no app to show here. Close this window and open the app again from Fredo.`; committed `InstalledAppHost.test.tsx` covers absent/blank/uppercase/underscore/leading-dash/dot-segment/space-bearing ids. Control: `installed_app_close` + `installed_app_open` restored the `installed-qa3147-valid` window with fresh serve lines. |
| F-5 | PASS | targeted vitest `InstalledAppHost.test.tsx` (root+iframe displayName title, raw-id fallback while unresolved/unlisted, empty list still renders frame, fallback exact copy, no companion element, no authored motion, cross-source pin) + `Router.test.tsx` (view=installed-app → InstalledAppHost; view=app/overlay/terminal/doom/no-view unchanged). |
| F-6 | **FAIL** | Launcher lever `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]` clicked in `main`: binding `{appId:"qa3147-valid", hostingId:"installed-qa3147-valid"}`; window list has no `companion-overlay`; main shows away state (0 `.fredo-companion-avatar`, 0 companion surface); host-window a11y tree shows the companion nodes (Group `Tell Fredo what to change`, Edit `Instruction for Fredo`, Button `Send instruction`, Button `Close instruction box`, Group `Fredo companion -- idle`). **FAIL:** the avatar is positioned OFF-SCREEN — a11y bounds `Group Fredo companion -- idle 2086,1206,80x80 offscreen=1` and composer `682,1300,400x10 offscreen=1` against the host window rect `182,182,916x639` (content 190,213,900x600); the native capture shows only the framed fixture, no avatar. Root cause: `sendFredoOver` computes `landing = { x: window.innerWidth - 24, y: window.innerHeight - 24 }` from the LAUNCHER window (1920×1017 → 1896,993) and the destination window's away overlay keeps the payload verbatim (no clamp to the destination window). Expected the screenshot to show the avatar over the third-party app; actual the avatar is unreachable off-screen. Repro: open `qa3147-valid` (900×600 host window), engage the launcher, click `launcher-installed-app-send-over`, read `window-a11y.ps1 -TitleLike "QA3147"`. |
| F-7 | PASS | targeted vitest `windowIdentity.test.ts`: `labelFromSearch` `?view=installed-app&id=<id>` → `installed-<id>` (blank → main); `isInstalledAppHostWindow` true only for `installed-*`; `isTeleportDestinationLabel("installed-<id>")` true unchanged; `isCompanionOverlayWindow` false for it. |
| F-8 | UNVERIFIED | Named blocker: blocked by the F-6 defect — the host-window companion composer is positioned at screen y=1300 (window bottom 813), so no turn can be addressed there, and the host window's JS channel/console are unreachable. Corroboration: the companion turn path is healthy in a built-in window — `overlay-evidence.ps1 -Action Turn` typed `say hi` into `app-wireframe` (`DELIVERY_MATCH=true`, RESULT=OK) and the reply settled on the window (`Fredo's reply` group; Text `Hi there! How can I help you with your wireframe today?`). |
| F-9 | PASS | `companion_binding_get` from main = `{appId:"qa3147-valid", hostingId:"installed-qa3147-valid"}`; window list contains no `companion-overlay`; host log has zero overlay create lines for the boot. |
| F-10 | PASS (structural + cargo) | `git grep run_arrival apps/tauri/src-tauri/src` → only `companion_overlay.rs` definition/comments (zero production callers); `installed-` in `companion_binding/commands.rs` → zero hits; `companion_overlay::close_overlay(app)` at `commands.rs:74`. `companion_binding` filter: 17 passed, 0 failed (incl. `the_teleport_destination_vocabulary_is_the_set_of_application_windows`, `the_companion_overlay_label_is_not_an_application_id_or_a_teleport_destination`). |
| F-11 | PASS | Voice enabled (`get_setting Fredo_companion_voice_enabled = true` + localStorage true). Host window (`installed-qa3147-valid`, voice on): companion composer nodes present, NO `Hold Space to speak` text node and no order-confirmation control node. Control (built-in `app-wireframe` window, voice on): a11y shows Text `Hold Space to speak` and the capture shows the composer placeholder `Hold Space to speak`; committed `CompanionEntity.installedAppHostGate.test.tsx` (host label voiceUsable false + OrderConfirmation null; main/app-foo/terminal/doom unchanged; overlay unchanged). |
| F-12 | PASS | targeted vitest `CompanionEntity.installedAppHostGate.test.tsx` 6 tests passed. |
| F-13 | PASS | Ack store set `{"version":1,"acknowledged":[]}` → `installed_app_open` resolves `"acknowledgement_required"`; window list has no `installed-qa3147-valid`; no new serve line; launcher tile opens `third-party-warning-dialog`; `third-party-warning-decline` → dialog closes, strip `The app was not opened — you declined the third-party app warning.`, no window; control `{acknowledge:true}` → `"opened"`, window built, serve lines 00:06:03, ack store records `qa3147-valid`. |
| F-14 | PASS (targeted cargo) | `applications::installed_apps` 525 passed: `commands_window::tests::the_open_path_gates_before_any_table_or_window_work`, `the_open_path_materializes_before_the_window_is_built`, `the_open_path_runs_the_local_backend_step_between_declaration_and_window`, `the_open_outcome_wire_strings_are_the_plans_values`, `the_module_owns_exactly_the_two_window_commands`, `an_unacknowledged_open_without_acknowledge_requires_acknowledgement`, `acknowledge_true_records_persistently_and_later_opens_proceed`, `a_damaged_store_fails_closed_at_the_open_gate`, acknowledgement store tests; `command_manifest` 2 passed (`every_registered_command_is_in_the_manifest`, `every_registered_command_is_granted_to_the_built_in_windows`). |
| F-15 | PASS | `qa3504-backend` installed, consent granted, open → window `installed-qa3504-backend` frames the fixture; a11y mirror reads `QA3504-CONFIG state=running port=55182 token=present ...`; probe `LISTENER pid=4440 local=127.0.0.1:55182`, `LISTENERS=1`; `-Action Http -Port 55182` without token → `HTTP=401`; `installed_app_close` → `LISTENERS=0`. Per-document CSP pin — see S-8. |
| F-16 | PASS (targeted cargo) | capability_guard 23 passed: `the_csp_is_the_baseline_plus_one_exact_port`, `the_local_backend_adds_no_command_no_capability_no_permission`, `the_local_backend_spawn_is_direct_and_path_free`, `the_capability_id_set_is_the_five_and_the_host_only_set_is_one`, `the_manifest_pin_is_recorded_and_verified`; `scheme::tests::the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched`, `installed_app_csp_for_none_is_the_constant_and_some_adds_only_the_exact_port`, `audit_installed_csp_with_port_passes_the_port_policy_and_reddens_on_each_departure` (in the installed_apps 525). |
| F-17 | UNVERIFIED | Named blockers: host-window JS channel unreachable (`typeof window.__FREDO_APPLY_THEME__` / host root computed background unreadable), host-window console unreadable, host canvas hidden behind the full-viewport frame. Observed: theme changed live in main (preset `light-default`: `--body-bg` rgb(17,24,39)→#ffffff, accent rgb(147,51,234)→#00d1d1); main console clean; host-window capture before/after byte-identical (6118 bytes) — the framed document kept its served dark theme; same-route main render reads `typeof window.__FREDO_APPLY_THEME__ === "undefined"`. Static: `bootstrap.js` is the only definer of `__FREDO_APPLY_THEME__` (fredoapp documents); `apps/ui/src` has zero hits; note the tension with R-1.8 "live theme push is a no-op" vs F-17 "host canvas re-tints" — the host bundle's ThemeProvider has no cross-window listener and the eval target is undefined in the host document, so the host canvas cannot re-tint live by design. |
| F-18 | UNVERIFIED | Consent-revoke leg PASS: revoke `high-risk.local-backend` on open `qa3504-backend` → new current-boot serve lines (00:06:43, bytes 7768 vs 7819) = host window reloaded/re-created the iframe; a11y mirror reads `state=consent_required` + the consent note; probe `LISTENERS=0`. Beacon read/act leg UNVERIFIED: blocked by the F-6 defect (no turn/snapshot read can be addressed in the host window) and the host-window console is unreachable. |
| F-19 | PASS (structural) | `theme_push.rs`, `beacon.rs`, `commands_consent.rs` unchanged vs `origin/main` (git diff empty); `InstalledAppHost.tsx`/`CompanionEntity.tsx` have zero `postMessage`/`eval(`/`contentWindow` hits; capability grants exactly the ordered 8 entries; host `frame-src` names only `http://fredoapp.localhost fredoapp:`. |
| F-20 | PASS | Teleport to `app-wireframe` (same `companion-teleport` event + `companion_binding_teleport`): binding `{appId:"wireframe", hostingId:"app-wireframe"}`, main away state (0 avatar/surface), a11y `app-wireframe` shows `Fredo companion -- idle` 616,539,80x80 offscreen=0 + composer + Text `Hold Space to speak` (voice on), capture shows the avatar + composer over Wireframe; a turn typed via OS input answered in that window (`Hi there! How can I help you with your wireframe today?`). Terminal: `open_app_window terminal` → window `terminal` (`view=terminal`), companion mounted (`Fredo companion -- idle` offscreen=0, composer, `Hold Space to speak`). |
| F-21 | PASS (structural + targeted cargo) | `capabilities/app-commands.json` `windows:["main","terminal","doom","app-*"]`, `permissions:["default"]`; `default.json`, `permissions/app/default.toml`, `mcp-bridge-dev.json`, `overlay-commands.json` (7 perms) unchanged (git diff empty); capability dir = 5 files; capability_guard `every_other_capability_matches_no_installed_label`, `the_built_in_capability_still_targets_the_whole_built_in_class`, `the_overlay_class_is_exactly_the_committed_third_class`, `control_c1..c9` all passed (23 passed, 0 failed). |
| F-22 | PASS | targeted vitest `Router.test.tsx`: `?view=app` → StandaloneAppWindow; `infrastructure/app_window.rs:180` builds `WebviewUrl::App(format!("index.html?view=app&id={app_id}"))` (file unchanged vs main; `infrastructure::app_window` 17 tests passed). |
| F-23 | PASS | `open_app_window {appId:"wireframe"}` → window `app-wireframe`, url `http://localhost:16200/index.html?view=app&id=wireframe`; a11y shows the Wireframe app UI (Insert, Wireframe canvas, Undo/Redo…); no installed-app-host/iframe (single Document `Fredo`). |
| F-24..F-28 | PASS (structural + targeted cargo) | Structural reads: `installed-app-commands.json` ordered 8 entries (`core:event:allow-listen`, `allow-unlisten`, `allow-emit`, `allow-companion-binding-get`, `-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`), `windows:["installed-*"]`, no `webviews`/`remote`; `gen/schemas/capabilities.json` `installed-app-commands` entry lists the same 8; `tauri.conf.json` `csp`+`devCsp` each carry exactly `frame-src http://fredoapp.localhost fredoapp:`; guard consts `INSTALLED_CAPABILITY_PERMISSIONS[8]`, `INSTALLED_CAPABILITY_CORE_PERMISSIONS[3]` (derived), `INSTALLED_HOST_FRAME_SRC`, `audit_host_frame_src`, `audit_installed_window_build`. `cargo test --lib capability_guard`: **23 passed, 0 failed**: `exactly_one_capability_reaches_the_installed_tier`, `every_other_capability_matches_no_installed_label`, `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`, `control_c9_the_installed_tier_widenings_still_redden_g_o8`, `a_folder_sourced_apps_window_is_built_at_the_host_route_like_any_installed_one` (the window-build audit + inverted External control), `the_host_csp_frames_only_the_fredoapp_origin`, `the_csp_is_the_baseline_plus_one_exact_port`, `the_local_backend_*`, `the_capability_id_set_is_the_five_and_the_host_only_set_is_one`, `the_manifest_pin_is_recorded_and_verified`. |
| F-29 | UNVERIFIED | Named blocker: the dev-served document carries NO Content-Security-Policy — `fetch(location.href)` response headers have no `content-security-policy`, and no `<meta http-equiv>` is injected (Tauri applies the CSP on the production bundle protocol; the dev server does not). Appending `<iframe src="https://example.com/">` to the host-route document produced no `frame-src` refusal and no console violation; the shipped `installed-app-frame` kept painting. Guard `the_host_csp_frames_only_the_fredoapp_origin` (F-28) covers the config. |
| F-30 | PASS | `docs/ARCHITECTURE.md` + `docs/SECURITY.md`: framed document shares the named companion-host set incl. `core:event:allow-emit` + everything outside ACL-refused; host `frame-src`; host-route window build + retired `WebviewUrl::External`; retired re-address; overlay class pending #3563; interim eval-seam degradation pending #3564; #3463 warning condition extended; #3504 statements retained. |
| F-31 | PASS (structural + targeted cargo) | overlay class files unchanged (diff empty for `companion_overlay.rs`, `CompanionOverlayHost.tsx`, `command_manifest.rs`, `overlay-commands.json`); re-address branch gone (F-10); `LauncherInstalledAppsSection.tsx` comment re-cut to the destination-window mount; overlay pins green (`the_overlay_class_is_exactly_the_committed_third_class`, `control_c1..c7` — 23 passed). |
| F-32 | UNVERIFIED | Named blocker (pre-scoped by the plan): the fallback render lever is `execute_js` in the host window (child-window JS channel times out). Corroboration (substitution, same shipped route in `main`): fallback card computed `borderRadius 8px` (=0.5rem radii.lg), padding 16px, gap 12px, heading fontFamily `Lexend…` (=`--font-primary`), body `Inter…` (=`--font-base`), `transitionDuration 0s` / `animationName none` on the card and root; valid-id frame computed inset 0, border 0, `transitionDuration 0s`, `animationName none`, `position fixed`; capture shows the centered card + warning chip, no button. Committed `InstalledAppHost.test.tsx` pins the same. |
| A11Y-FOCUS F-33 | UNVERIFIED | Named blockers: the host-window companion controls are off-screen (F-6 defect) and the host-window JS channel cannot focus/read them; fallback clause PASS (0 focusable controls in the card/document in the same-route render); committed `globalFocusVisible` theme test green in the 5737-test run. |
| A11Y-REDUCED-MOTION F-34 | PASS (substitution disclosed) | Same-route main render: frame/root/fallback computed `transition-duration 0s`, `animation-name none`; `matchMedia('(prefers-reduced-motion: reduce)').matches` false; loaded CSSOM carries 3 `prefers-reduced-motion` rules (incl. `companion.css:140`); committed `InstalledAppHost.test.tsx` pins no authored transition/animation. Host-window CSSOM read unreachable (JS channel) — same bundle/styles. |
| A11Y-TARGET-SIZE F-35 | PASS | Host-window a11y bounds: `Fredo companion -- idle` 80×80, `Button Send instruction` 28×28 (both ≥ 24×24); fallback offers no interactive control (same-route render: 0); the decorative warning glyph chip (40×40, `aria-hidden`) is not scored. |
| DOC-BOUNDARY-1 F-36 | PASS | ARCHITECTURE.md:271 + SECURITY.md:70/194/230-232/239/305 state the shared named set incl. `core:event:allow-emit` + ACL-refusal outside it; the ordered 8-entry set matches the shipped capability. |
| DOC-BOUNDARY-2 F-37 | PASS | Grep of both docs for the pre-widening vocabulary: zero hits for `exactly one command`/`one command (installed_app_invoke)`/`reaches exactly one`/`loads no Fredo bundle`/`not a Fredo bundle`; the only `WebviewUrl::External` hits (ARCHITECTURE.md:290, 1637) state the build was RETIRED and the audit asserts zero External. |

**Round 1 failing rows:** F-6 (companion off-screen in the host window via the launcher lever — blocks AC1),
F-1 (frame title raw id vs displayName). **UNVERIFIED:** F-4, F-8, F-17, F-18 (beacon leg), F-29, F-32,
A11Y-FOCUS (each with its named blocker above).

---

## Round 2 results — tester, 2026-12-21 (tip `45c477b0d0dad358141a34c70cb64b12fd5aa3a1`)

Round-2 change: `42a1be4` (UI-only: `FredoCompanion.tsx` destination-side clamp + `InstalledAppHost.tsx` mount
store refresh, + their tests); `45c477b` merges origin/main (the QA re-cut suite). Env `spec3502` re-served
(Down then Up, slot 21, `-RequireIsolation`); manifest `servedCommit` = `45c477b0…`. Liveness: app PID 29324
alive + :16201 bound (driver session connected at `"16201"` and `tauri_webview_execute_js` on `main` returned);
store answered a row (`telemetry_spans` 35 rows; PG 57758, keychain). The MCP bridge JS channel works on
`main` and on `app-*` windows (the `mcp-bridge-dev` capability covers `app-*`); it still times out on
`installed-*` (the documented child-window boundary — native instruments used there).

| Row | Verdict | Evidence (abridged) |
|---|---|---|
| F-1 | **PASS** (was FAIL r1) | Cold host window (binding null): `installed_app_open` → `"opened"`; window `installed-qa3147-valid` / `QA3147 Valid` / `index.html?view=installed-app&id=qa3147-valid`; a11y shows Document `Fredo` → Document `QA3147 Valid` → fixture Text; capture shows the fixture UI; host log serve lines 00:59:01. Same shipped route rendered in `main` (cold reload): `[data-testid="installed-app-frame"].title` = **`QA3147 Valid`** (first read and settled) — the mount refresh resolves the displayName; root `data-app-id="qa3147-valid"`, one iframe `src http://fredoapp.localhost/qa3147-valid/`, rect 0,0,1920×1017, inset 0, border 0, transition 0s / animation none, unknown absent. Committed `InstalledAppHost.test.tsx` mount-refresh describe (4 tests) green. |
| F-2 | PASS | `applications::installed_apps` 525 passed (window.rs pins) — re-run r2. |
| F-4 | **PASS** (re-cut) | Same-route `main` render: `?id=BAD%20ID` and `id=` → `installed-app-host-unknown`, zero iframe, zero focusable controls, exact heading/body copy; capture `e2e/r2-f4-fallback-mainroute.png`; committed component tests (7 malformed shapes); host-window control: `installed_app_close`/`installed_app_open` re-created the window with fresh serve lines. |
| F-6 | **PASS** (was FAIL r1) | Launcher lever `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]` clicked in `main`: binding `{appId:"qa3147-valid", hostingId:"installed-qa3147-valid"}`; main away (0 avatar/surface); window list has no `companion-overlay`; host window `installed-qa3147-valid` rect 26,26,916×639, content 34,57,900×600: a11y `Group Fredo companion -- idle` **854,577,80x80 offscreen=0** (854+80=934, 577+80=657 — flush inside the content rect), composer `Tell Fredo what to change` **526,499,400x64 offscreen=0**, `Edit Instruction for Fredo` 531,504,326x56, `Button Send instruction` 861,518,28x28, `Button Close instruction box` 893,518,28x28 — all `offscreen=0`; capture `e2e/r2-f6-companion-host.png` shows the avatar + composer over the framed fixture; a11y still shows the framed `QA3147 Valid` document; no `Hold Space to speak` node (F-11 unchanged). |
| F-8 | **PASS** (re-cut) | Companion hosted in `installed-qa3147-valid`; `overlay-evidence.ps1 -Action Turn -X 694 -Y 532 -Text "say hi"` → foreground `QA3147 Valid`, `RECEIVING_ELEMENT=Instruction for Fredo`, `DELIVERY_MATCH=true`, Enter sent, `RESULT=OK`. Reply settles on the host window's companion surface — a11y immediately after: `Group Fredo's reply` offscreen=0 + Text **`The QA3147 Valid window I was working in is gone. I won't switch to a different one - open it again and ask me again.`** (the typed screen-read outcome: the beacon read leg times out → the bound-hosting snapshot is null → `boundInstanceGone`; the composer keeps the text; no capability/ACL refusal). `main` renders no reply (reply surface 0, no "say hi" text); frame present (a11y Document `QA3147 Valid`); host log serve lines; main console clean (no ACL refusal naming `llm_chat_with_status`); built-in turn control F-20 answers a model reply; committed `CompanionEntity.installedAppHostGate` green. NOTE: the turn does not reach `llm_chat_with_status` while framed — R-1.8's accepted interim degradation (#3564; the shipped composer refuses a blind turn, R-2c). |
| F-10 | PASS | Structural (run_arrival zero production callers; zero `installed-` in `companion_binding/commands.rs`; `close_overlay` at `:74`) + `companion_binding` 17 passed. |
| F-14 | PASS | `applications::installed_apps` 525 passed (gate-order pins) + `command_manifest` 2 passed. |
| F-16 | PASS | capability_guard 23 passed (#3504 pins) + scheme tests in the 525. |
| F-17 | **PASS** (re-cut) | Same-route `main` render: `typeof window.__FREDO_APPLY_THEME__ === "undefined"`; theme preset switched to `light-default` live in `main` → main canvas re-tinted (`--body-bg` rgb(17,24,39)→#ffffff, accent rgb(147,51,234)→#00d1d1) (built-in control); host-window capture before/after byte-identical (6026 bytes) — the framed document kept its served theme; main console clean (no `__FREDO_APPLY_THEME__` exception); host canvas re-tint clause dropped per the re-cut. Restored preset `''` afterwards. |
| F-18 | **PASS** (re-cut) | Beacon leg: the turn in the host window (F-8) emitted the typed timeout outcome — telemetry_spans `installed.beacon.ingress` `{"reason":"timeout","accepted":false,"payloadBytes":0,"nonceAgeMs":2000,"appId":"qa3147-valid","kind":"agent-snapshot"}` (BEACON_TIMEOUT_MS=2000) and the reply surface sentence quoted in F-8; never a hang, no capability refusal. Consent-revoke leg: `qa3504-backend` granted+opened (mirror `state=running port=58405 token=present`, LISTENER 127.0.0.1:58405), revoke → fresh serve lines 01:11:11 bytes 7768 vs 7819 = host window reloaded/re-created iframe; a11y mirror `state=consent_required` + consent note; `LISTENERS=0`. |
| F-24..F-28 | PASS | capability_guard 23 passed (exact 8-set, four widening controls, `the_host_csp_frames_only_the_fredoapp_origin` + five controls, window-build audit, #3504 pins) — re-run r2; structural reads unchanged (capability 8 entries, schema 8, both CSPs `frame-src http://fredoapp.localhost fredoapp:`). |
| F-29 | **PASS** (re-cut static) | `capability_guard` `the_host_csp_frames_only_the_fredoapp_origin` PASS (23/23); `tauri.conf.json` `app.security.csp` + `app.security.devCsp` each carry exactly `frame-src http://fredoapp.localhost fredoapp:` (no wildcard/`'self'`/second origin); `audit_host_frame_src` five controls green. NAMED LIMITATION (live): dev-served document has no CSP (fetch headers no `content-security-policy`, no meta) → the `example.com` iframe is not refused in dev (re-confirmed r2); Tauri applies the CSP on the production bundle protocol. |
| F-32 | **PASS** (re-cut) | Same-route `main` render: fallback card borderRadius 8px (0.5rem radii.lg), padding 16px, gap 12px, heading `Lexend…` (`--font-primary`), body `Inter…` (`--font-base`), transition 0s / animation none; valid-id frame inset 0, border 0, position fixed, transition 0s, animation none; capture `e2e/r2-f4-fallback-mainroute.png`; committed `InstalledAppHost.test.tsx` pins green. |
| A11Y-FOCUS F-33 | **PASS** (re-cut) | Focus leg on the same shipped `CompanionComposer` controls in `app-wireframe` (JS channel + explicit focus action work there): `tauri_webview_interact action="focus"` on `[data-testid="fredo-companion-composer-input"]` and `[data-testid="fredo-companion-composer-submit"]` → computed `outline: 2px solid color(srgb 0.677059 0.47 0.864706)` = the resolved `--accent-strong` (`color-mix(rgb(147,51,234) 55%, #cccccc 45%)`) in the default preset, and `outline: 2px solid color(srgb 0.0211765 0.480784 0.491373)` = the resolved light-preset `--accent-strong` (`color-mix(#00d1d1 55%, #0c1117 45%)`); never `#a1a1aa`. `.fredo-companion-avatar` is a pointer-only div (no tabindex/role; the focus action falls back to a button — no ring on the div). Fallback renders 0 focusable controls (same-route render); committed `globalFocusVisible.test.ts` 24 tests green. |

**Round 2: all F-1..F-37 PASS; no FAIL, no UNVERIFIED.** Round-1 FAILs F-6 and F-1 are fixed on `45c477b0`; the
round-1 UNVERIFIED rows are re-cut and PASS on the reachable instruments (F-4/F-17/F-29/F-32/A11Y-FOCUS, the
F-8/F-18 typed outcome).

# local-backend — Functional Test Cases

> Durable functional suite for **Spec #3504** — *a third-party Fredo app declares and ships a local
> backend that Fredo runs for it* (AC1–AC5; R-1.1 … R-5.2).
>
> Every case below is the executable form of the `## QA Expert` → `### QA Plan` table in the
> implementation plan (same `F-` ids, same order). The plan declares `> Verification policy: live`;
> this feature ships **no OTLP producer of its own**, so the live receipts are rendered-webview
> receipts (main-webview DOM/screenshot, a native UIA read of the `installed-<id>` window, a native
> capture) plus the host-side probe readings — never a fabricated `telemetry_spans` leg.
>
> **Run the fixture generator ONCE before the first case** (`node
> .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs`, then `--verify`) and
> quote its `EXE` / `FIXTURE` / `ADDON_ROOT` lines. See `README.md` for the fixture set, the mirror
> grammar, the probe script and the levers. The `installed-<id>` window is unreachable by every
> `tauri_webview_*` tool: read the child with `window-a11y.ps1 -TitleLike "QA3504" -NamesOnly` and
> score the mirror lines.

---

## AC-1 (R-1.1 … R-1.4) — a consented third-party app runs its own local backend end to end

- [ ] **F-1 (R-1.1) [live]** — a declaring package with the granted consent starts its backend and
  its document carries the `running` state.
  Steps: install `qa3504-backend` (`installed_app_install { archivePath: "<out>/packages/qa3504-backend-1.0.0.zip", acknowledgement: "third-party-insecure-v1" }`); grant
  `high-risk.local-backend` (`installed_app_consent_grant { appId: "qa3504-backend", capability: "high-risk.local-backend" }`); open it
  (`installed_app_open { appId: "qa3504-backend", acknowledge: true }`); read the child's mirror; probe the listener.
  - EXPECTED: `window-a11y.ps1 -List` shows `installed-qa3504-backend` titled `QA3504 Backend`; the
    mirror reads `QA3504-CONFIG state=running port=P token=present code=absent detail=absent ... global=present`
    and `QA3504-NOTE present=false ...`; `qa3504-backend-probe.ps1 -Action Listeners` shows a listener on
    `127.0.0.1:P`; the `PASS F-1 running-no-note` line is present and no `FAIL` line.
  - FAIL IF: the config lacks `backend`, `state` is not `running`, `port`/`token` is absent, a note
    renders, no listener exists on P, or the open is refused.

- [ ] **F-2 (R-1.1) [live]** — presence rule (G-413): optional keys are ABSENT, never `null`.
  Steps: compare the `keys=` column and the state line across F-1 (running), F-4
  (`consent_required`), F-14/F-28 (`failed`) and F-3 (non-declaring).
  - EXPECTED: running keys = `port,state,token`; `consent_required` keys = `state`; failed keys =
    `code,detail,state`; the control reads `keys=none`; no key ever reads `null`.
  - FAIL IF: any optional key serialises as `null`, or appears in a state that does not own it.

- [ ] **F-3 (R-1.2) [live]** — the non-declaring controls (package `qa3504-control`, folder
  `qa3504-addon-control`) start no backend and carry no `backend` key, no note, the baseline policy.
  Steps: install `qa3504-control` + open; point `installed_apps_addon_folder_set { folderPath: "<out>/addon-root" }`,
  open `qa3504-addon-control`; read each mirror; run `-Action Processes -ExeLike 'qa3504-control'` and
  `-ExeLike 'qa3504-addon-control'`; read the host log.
  - EXPECTED: `QA3504-CONFIG state=absent ... keys=none global=absent`; `QA3504-NOTE present=false ...`;
    `PASS F-3 control-no-backend-key` and `PASS F-3 control-no-note`; `PROCESSES=0` and `LISTENERS=0`
    for both; the served document's policy is `INSTALLED_APP_CSP` byte-identical; the host log has no
    spawn line. Corroboration: `cargo test` pin `installed_app_csp_for(None) == INSTALLED_APP_CSP`.
  - FAIL IF: a `backend` key appears, a note renders, a process or listener appears, or the served
    policy differs from the 8-directive baseline.

- [ ] **F-4 (R-1.3) [live]** — a declaring app with NO consent opens in the `consent_required`
  no-backend state with the honest note.
  Steps: fresh install of `qa3504-backend` (no grant), open; read the mirror; run `-Action Processes`/`-Action Listeners`.
  - EXPECTED: `QA3504-CONFIG state=consent_required port=absent token=absent code=absent detail=absent`;
    `QA3504-NOTE present=true state=consent_required code=none codeText=none role=status aria-live=polite text=This app's local backend is not running because you have not allowed it. To use it, allow the local backend for this app in Settings → Third-party apps, then reopen this app.`;
    `PROCESSES=0 LISTENERS=0`; `PASS F-4 consent-required-no-port-token` and
    `PASS F-4 consent-note-rendered`; the window is open and the app mounts.
  - FAIL IF: a backend starts, the state is `running`/`failed`, the note is absent or carries the
    failed copy, or the open is refused.

- [ ] **F-5 (R-1.3) [live]** — a grant to one application never enables another.
  Steps: grant `high-risk.local-backend` to `qa3504-backend` only; read
  `<env-root>/data/installed-apps-consent.json`; open the ungranted declaring folder app
  `qa3504-addon-backend`; read its mirror; `-Action Processes -ExeLike 'qa3504-addon-backend'`.
  - EXPECTED: the store's `grants` has `"qa3504-backend": ["high-risk.local-backend"]` and no entry for
    `qa3504-addon-backend`; the folder app's mirror reads `state=consent_required`; `PROCESSES=0 LISTENERS=0` for its exe.
  - FAIL IF: the ungranted app starts, its document reads `running`, or the store carries a grant the
    user did not allow.

- [ ] **F-6 (R-1.4) [live]** — the app cannot start, stop or restart the backend itself.
  Steps: with `qa3504-backend` running (port P, pid PID1), read the mirror's `QA3504-CANNOT-START`
  lines; re-read the listener (`LISTENERS=1`, port P, pid PID1).
  - EXPECTED: `QA3504-CANNOT-START action=local_backend_start outcome=rejected:action_not_grantable`
    and `... action=local_backend_stop outcome=rejected:action_not_grantable`; `PASS F-6` for both; the
    backend's port and PID are unchanged; structural: `DISPATCH_TABLE` is the unchanged 8-row ordered
    set and no `installed_app_*` action was added (`cargo test` dispatch-table test).
  - FAIL IF: any candidate action resolves, the refusal names another code, the backend is stopped or
    restarted, or the dispatch table grew.

- [ ] **F-7 (R-1.4) [live]** — the app's own document reaches its backend end to end with the
  per-instance bearer token and the app origin's CORS.
  Steps: on the F-1 open, read the mirror's three `QA3504-PROBE` lines; read
  `<env-root>/data/installed-apps-backend-data/qa3504-backend/qa3504-backend-marker.txt`; run
  `-Action DataMarker -DataDir <that dir>`; run `-Action Http -Port P -Token <the token>` (optional corroboration).
  - EXPECTED: `leg=with-token status=200 marker=QA3504-OK dataWrite=true`; `leg=no-token status=401
    marker=QA3504-UNAUTHORIZED`; `leg=wrong-token status=401 marker=QA3504-UNAUTHORIZED`; the 200
    response carries `Access-Control-Allow-Origin: http://fredoapp.localhost` (Windows); the data-dir
    marker exists and names port P (`QA3504-DATA-WRITE port=P ...`); `PASS F-7` × 3 and no `FAIL`.
  - FAIL IF: the tokenised fetch fails, a no-token or wrong-token request returns 200, the CORS origin
    is absent or another value, or the data-dir marker is absent.

## AC-2 (R-2.1 … R-2.5) — the backend is contained and comes only from the package

- [ ] **F-8 (R-2.1) [live]** — loopback-only bind on a host-chosen ephemeral port.
  Steps: with `qa3504-backend` running, `-Action Listeners -ExeLike 'qa3504-backend\files\backend\server.exe'`.
  - EXPECTED: one `LISTENER pid=… local=127.0.0.1:P exe=…\installed-apps\qa3504-backend\files\backend\server.exe`
    with P equal to the document's `port`, and `LISTENERS=1`; no listener owned by that PID on `0.0.0.0`
    or `::`; no second port.
  - FAIL IF: `LocalAddress` is `0.0.0.0`, `::` or a non-loopback address, the port differs from the
    document's `port`, or the count is 0 or greater than 1.

- [ ] **F-9 (R-2.1) [live]** — direct, package-contained launch: no shell, no `PATH` lookup.
  Steps: `-Action Processes -ExeLike 'qa3504-backend'`; `cargo test` the guard pin.
  - EXPECTED: one `PROCESS` with `exe` = the resolved absolute path
    `<env-root>/data/installed-apps/qa3504-backend/files/backend/server.exe`, `ppid` = the running
    `fredo.exe` PID, `cmdline` beginning with that quoted absolute path and carrying no `cmd.exe`,
    `powershell`, `pwsh`, `sh`, `/c`, `&` or `|`; structural: `the_local_backend_spawn_is_direct_and_path_free`
    green (two `std::process::Command::new(` calls — launch on the resolved-entry expression, stop on
    the literal `"taskkill"` — with its reddening controls: `Command::new("cmd.exe")` reddens, a launch
    on a literal reddens, removing the launch call reddens).
  - FAIL IF: `exe` is outside the package, a shell or bare name appears in `cmdline`, the pin is
    absent, or a reddening control stays green.

- [ ] **F-10 (R-2.1) [live]** — ephemeral host-chosen port and a fresh 122-bit per-instance token.
  Steps: record P1/T1 from F-1; close and re-open (F-23) and record P2/T2; open
  `qa3504-addon-backend` (F-5's grant leg) at the same time and record its P3/T3.
  - EXPECTED: P1 ≠ P2 ≠ P3 and T1 ≠ T2 ≠ T3; every token is a 36-character UUID-shaped simple string
    (`Uuid::new_v4`), never a fixed literal; no port is reused across two instances of one app.
  - FAIL IF: the same port or token repeats, the token is not UUID-shaped, or a literal token or port
    is served.

- [ ] **F-11 (R-2.2) [live + structural]** — an unsafe or wrong-extension entry is refused
  `manifest_invalid_field` at `capabilities.localBackend.entry`.
  Steps: `installed_app_install { archivePath: "<out>/packages/qa3504-bad-entry-1.0.0.zip", acknowledgement: "third-party-insecure-v1" }`
  and quote the rejection; `cargo test` the `validate_backend_entry_path` matrix.
  - EXPECTED: `{code:"manifest_invalid_field", field:"capabilities.localBackend.entry"}` and no
    `<env-root>/data/installed-apps/qa3504-bad-entry/`; the unit matrix refuses absolute, drive
    prefix, UNC, backslash, `..` segment, empty segment, NUL, a shell metacharacter, a `__fredo`
    segment and a wrong or denied extension (`.bat`, `.cmd`, `.ps1`, `.sh`, `.js`, `.py`, …) and
    ACCEPTS the control `backend/server.exe`.
  - FAIL IF: any illegal entry is accepted, the refusal names another code or field, or the valid
    control is refused.

- [ ] **F-12 (R-2.2) [live]** — listing `high-risk.local-backend` in `capabilities.highRisk` is
  refused `manifest_invalid_field` at `capabilities.highRisk[i]`.
  Steps: install `qa3504-highrisk-declared`; quote the rejection.
  - EXPECTED: `{code:"manifest_invalid_field", field:"capabilities.highRisk[0]"}` and no install dir;
    the capability has ONE declaration route (`capabilities.localBackend`); the existing `highRisk`
    ids (`high-risk.database-query`, `high-risk.database-reset`, `high-risk.process-spawn`) are
    unaffected (a control install that declares one of them still installs).
  - FAIL IF: the package installs, the refusal names `capabilities.localBackend` or another code, or
    an existing `highRisk` id is refused.

- [ ] **F-13 (R-2.2) [live + structural]** — the `manifestVersion` gate and the `localBackend`
  validation ladder.
  Steps: install `qa3504-v3-localbackend`; quote the rejection; `cargo test` `read_local_backend` /
  `capability_keys_for`.
  - EXPECTED: `{code:"manifest_unknown_field", field:"capabilities.localBackend"}`; the accepted set
    is `[1, 2, 3, 4]`; a `capabilities.localBackend` that is not an object → `manifest_invalid_field`
    at `capabilities.localBackend`; an unknown key inside → `manifest_unknown_field` at
    `capabilities.localBackend.<key>`; `entry` missing or not a string → `manifest_invalid_field` at
    `capabilities.localBackend.entry`; `capabilities.version` stays `1`.
  - FAIL IF: v3 with `localBackend` installs, the ladder routes to the wrong code or field, or
    `capabilities.version` changed.

- [ ] **F-14 (R-2.3) [live]** — a missing entry is refused before launch and launches nothing.
  Steps: (a) install `qa3504-backend-noentry`, quote the rejection; (b) on a clean `qa3504-backend`
    install + grant, edit `<env-root>/data/installed-apps/qa3504-backend/record.json` to drop the
    entry's file record, then open and read the mirror; (c) copy `<out>/addon-root` to a scratch root,
    remove `qa3504-addon-backend/backend/server.exe`, point the addon folder at it, read
    `installed_apps_addon_folder_set` / the open.
  - EXPECTED: (a) `{code:"entry_missing", field:"capabilities.localBackend.entry"}` and no install dir;
    (b) the window opens in the failed state: `QA3504-CONFIG state=failed code=entry_missing
    detail=present port=absent token=absent`, `QA3504-NOTE present=true state=failed
    code=entry_missing codeText=entry_missing text=This app's local backend could not start, so the
    app is open without it.`, `PROCESSES=0 LISTENERS=0`; (c) `entry_missing` in `invalidFolders` (or
    the open refuses `entry_missing`) and no listener.
  - FAIL IF: any of the three launches a process or listener, the code or field differs, the failed
    note is absent, or the app is refused instead of opening.

- [ ] **F-15 (R-2.3) [live]** — a tampered entry is refused `integrity_mismatch` before launch.
  Steps: on a clean `qa3504-backend` install + grant, mutate one byte of
  `<env-root>/data/installed-apps/qa3504-backend/files/backend/server.exe` (for example flip a byte at
  an offset inside a trailing comment-free region — any single-byte change), then open; read the
  rejection and `window-a11y.ps1 -List`; run `-Action Listeners`; then restore the byte and open again.
  - EXPECTED: the open rejects `integrity_mismatch`; no `installed-qa3504-backend` window is created;
    `LISTENERS=0`; CONTROL: after the byte is restored the open succeeds and starts the backend on a
    fresh port.
  - FAIL IF: a window is built, the tampered entry is launched, or the restored control still fails.

- [ ] **F-16 (R-2.4) [structural]** — the per-document policy is the baseline plus ONE exact port,
  and only the declaring app's own entry document gets it.
  Steps: `cargo test` the `scheme.rs` / `capability_guard.rs` pins; quote the assertions.
  - EXPECTED: `installed_app_csp_for(None)` equals `INSTALLED_APP_CSP` byte-for-byte;
    `installed_app_csp_for(Some(54321))` equals the baseline with ONLY `connect-src` changed to
    `connect-src ipc: http://ipc.localhost http://127.0.0.1:54321` (never `:*`, never a second
    origin, no other directive touched); `audit_installed_csp_with_port(policy, 54321)` returns `[]`
    and returns a non-empty violation for each of a wildcard port, a second origin, a widened
    `default-src`, a missing exact port and a reordered directive; the serve path resolves the
    requesting app's own `running_port(&app_id)` so a non-declaring app, another app's document,
    `/__fredo/bootstrap.js` and the beacon get `installed_app_csp_for(None)`; guard test
    `the_csp_is_the_baseline_plus_one_exact_port` green; `INSTALLED_APP_CSP` unchanged.
  - FAIL IF: any reddening control returns empty, the port policy touches another directive, a
    non-declaring route gets a port-bearing policy, or the constant drifts.

- [ ] **F-17 (R-2.4) [live]** — no other document carries a loopback origin or a token.
  Steps: open `qa3504-backend` and `qa3504-addon-backend` at the same time; read both mirrors'
  `QA3504-CONFIG` lines; read the control's mirror (F-3); read `tauri.conf.json`.
  - EXPECTED: the control's document carries no `backend` key and the baseline policy; the second
    declaring app's mirror carries ITS OWN port and token, never the first app's port or token; the
    `main` document's policy is unchanged (`tauri.conf.json` unmodified); no other window's config
    carries the first app's port or token.
  - FAIL IF: any other document names the first app's port or token, a non-declaring document gets a
    port-bearing policy, or `tauri.conf.json` changes.

- [ ] **F-18 (R-2.4) [live + structural]** — the token is exposed only to the declaring app's own
  document and its own backend process.
  Steps: compare the tokens in the two declaring mirrors (F-17) and the control's mirror; grep the
  host log for the token value; `cargo test` the `spawn_backend` env-set pin.
  - EXPECTED: the token string appears only in the declaring app's own document config/global and in
    its backend's own environment (`FREDO_LOCAL_BACKEND_TOKEN`); the other app's and the control's
    configs carry no `token` key; the host log carries no token value; the env-set pin asserts exactly
    `FREDO_LOCAL_BACKEND_PORT`, `FREDO_LOCAL_BACKEND_TOKEN`, `FREDO_LOCAL_BACKEND_DATA_DIR`,
    `FREDO_LOCAL_BACKEND_PACKAGE_DIR`.
  - FAIL IF: another document's config carries `token` or the token value, the host log carries the
    token, or the env set drifts.

- [ ] **F-19 (R-2.5) [live + structural]** — the package manifest pin is recorded and verified
  before the manifest is read.
  Steps: after installing `qa3504-backend`, read `record.json` (`manifestSha256`) and recompute
  `Get-FileHash -Algorithm SHA256` over `<install-root>/qa3504-backend/manifest.json`; mutate one byte
  of `manifest.json` then open; then (separately) remove the `manifestSha256` key from `record.json`
  and open; `cargo test` the pin.
  - EXPECTED: `manifestSha256` equals the recomputed digest; the mutated manifest open is refused
    `integrity_mismatch` before any window (no window, no listener); the removed-pin record still
    lists and reads its manifest (a legacy record does not regress), and the local-backend start
    refuses `manifest_not_pinned` → `QA3504-CONFIG state=failed code=manifest_not_pinned detail=present`,
    no listener; structural: `the_manifest_pin_is_recorded_and_verified` + `verify_manifest_pin`
    refuses an absent pin.
  - FAIL IF: the record lacks the digest, a tampered manifest is served or opened, an absent pin
    still starts the backend, or a legacy record stops listing.

- [ ] **F-20 (R-2.5) [live]** — the folder declaration is pinned at consent grant and verified on
  every read.
  Steps: grant `high-risk.local-backend` to `qa3504-addon-backend`; read
  `<env-root>/data/installed-apps-declaration-pins.json` and recompute the SHA-256 of
  `<out>/addon-root/qa3504-addon-backend/fredo-app.json`; mutate one byte of that `fredo-app.json`
  then open; revoke; re-grant; open.
  - EXPECTED: the pin store exists with `{"version":1,"pins":{"qa3504-addon-backend":"<hex>"}}` and
    `<hex>` equals the recomputed digest; the mutated-declaration open is refused `integrity_mismatch`
    (no window, no listener); revoke drops the pin entry; re-grant re-pins the NEW bytes and an open
    starts the backend; CONTROL: a declaring folder app with no grant and no pin reads
    `consent_required`, never `manifest_not_pinned`.
  - FAIL IF: a grant records no pin, a mutated declaration is still read or opened, revoke leaves the
    pin, re-grant does not re-pin, or the ungranted control reads `manifest_not_pinned`.

- [ ] **F-21 (R-2.5) [live]** — a damaged or absent folder pin store fails closed at start.
  Steps: with a recorded grant, delete (or corrupt) `<env-root>/data/installed-apps-declaration-pins.json`
  then open; restore the store then open.
  - EXPECTED: the start gate refuses `manifest_not_pinned` → `state=failed code=manifest_not_pinned
    detail=present`, no listener or process; after the restore the backend starts.
  - FAIL IF: a damaged store reads as pinned and starts, the code is another, or the restored control
    still fails.

## AC-3 (R-3.1 … R-3.4) — the backend lifecycle is host-owned and leaves no orphan

- [ ] **F-22 (R-3.1) [live]** — at most one instance per app: a re-open while the window exists
  reuses it.
  Steps: with `qa3504-backend` open and running (PID1, P1), call `installed_app_open` again and
  activate the launcher entry; run `-Action Processes` / `-Action Listeners`; read the mirror.
  - EXPECTED: one `installed-qa3504-backend` window focused; `PROCESSES=1` with PID1; `LISTENERS=1`
    on P1; the document's `port` is still P1 and its token unchanged (no second spawn, no reload — the
    `mount=` id is unchanged).
  - FAIL IF: a second process or listener appears, the port or token changes, or the window is
    rebuilt.

- [ ] **F-23 (R-3.1) [live]** — a re-open after the window closed starts a single fresh instance
  with a new port and token.
  Steps: close the window (`installed_app_close` and, on a second instance, the window's own close
  button); `-Action Processes`/`-Action Listeners`; open again; read the mirror.
  - EXPECTED: after the close `PROCESSES=0 LISTENERS=0`; after the open `PROCESSES=1` with a new PID,
    the document's `port` ≠ P1 and `token` ≠ T1, `LISTENERS=1` on the new port.
  - FAIL IF: the port or token repeats, two instances appear, or no process starts.

- [ ] **F-24 (R-3.2) [live]** — closing the app's window stops its backend: no orphan.
  Steps: close `installed-qa3504-backend` by its own close button; wait up to 5 s; run `-Action
  Processes` / `-Action Listeners` / `-Action Http -Port P1`; repeat with `installed_app_close { appId }`.
  - EXPECTED: `PROCESSES=0 LISTENERS=0` for the backend exe; `HTTP=connect-failed` to the old port; no
    orphan process remains.
  - FAIL IF: any backend process or listener survives the window close.

- [ ] **F-25 (R-3.2) [live]** — disabling the app stops its backend, and enabling starts nothing.
  Steps: with the app open and running, `installed_app_disable { appId: "qa3504-backend" }`; run the
  probe; `installed_app_enable { appId: "qa3504-backend" }`; run the probe; try an open while disabled.
  - EXPECTED: disable closes the window and yields `PROCESSES=0 LISTENERS=0`; enable starts nothing
    (still 0 until an open); the disabled open refuses `id_not_installed`.
  - FAIL IF: the backend survives disable, enable starts it, or the disabled open is allowed.

- [ ] **F-26 (R-3.2) [live]** — removing the app stops its backend and removes its install dir.
  Steps: with the app open and running, `installed_app_remove { appId: "qa3504-backend" }`; run the
  probe; check the install root; try an open.
  - EXPECTED: window gone, `PROCESSES=0 LISTENERS=0`, `<install-root>/qa3504-backend/` gone, a later
    open refuses `id_not_installed`.
  - FAIL IF: a process survives, the install dir survives, or the removal is refused.

- [ ] **F-27 (R-3.2) [live]** — Fredo's exit leaves no backend process behind.
  Steps: with the backend running (`PROCESSES=1`), quit Fredo gracefully (the app's own exit path, or
  `dev-env.ps1 -Action Down`, whose first leg is a no-`/F` `taskkill /PID <fredo> /T`); after the host
  is gone, run `-Action Processes -ExeLike 'qa3504-backend'` and `-Action Listeners`.
  - EXPECTED: `PROCESSES=0 LISTENERS=0` for the backend exe; the `RunEvent::Exit` teardown
    (`stop_all_on_exit(app)`) is pinned in `lib.rs` (ST-4). HONEST READING: `/T` also kills the child,
    so a reading from a `/T` route is corroboration only; the discriminating route is a no-`/T` close
    of the host process (window close fires the `Destroyed` hook, exit fires `stop_all_on_exit`). If
    `-Action Down` logged its hard-kill fallback, record the leg UNVERIFIED with that log line.
  - FAIL IF: a backend process or listener survives the host's exit.

- [ ] **F-28 (R-3.3) [live]** — a backend that exits before ready surfaces `failed`/`start_failed`
  and does not wedge the app.
  Steps: install `qa3504-backend-badexit`, grant consent, open; read the mirror; run the probe.
  - EXPECTED: the window OPENS; `QA3504-CONFIG state=failed code=start_failed detail=present
    port=absent token=absent`; `QA3504-NOTE present=true state=failed code=start_failed
    codeText=start_failed text=This app's local backend could not start, so the app is open without
    it.`; `PASS F-28 failed-code-detail-present` and `PASS F-28 failed-note-code=start_failed`;
    `PROCESSES=0 LISTENERS=0` (the early-exited child reaped, no zombie); the app's module mounts.
  - FAIL IF: the open is refused or the window never opens, the state is `running`/`consent_required`,
    the code is another, or a zombie process remains.

- [ ] **F-29 (R-3.3) [live]** — a backend that never accepts within the readiness timeout surfaces
  `failed`/`start_failed` inside the 8 s budget.
  Steps: install `qa3504-backend-hang`, grant consent, open, and time the open invoke → failed note
  render (ms); read the mirror; run the probe.
  - EXPECTED: `QA3504-CONFIG state=failed code=start_failed detail=present`; elapsed ≤
    `LOCAL_BACKEND_READY_TIMEOUT_MS` (8 000 ms) plus slack (record ms), inside the bootstrap's 10 s
    mount watchdog; the hung child is killed and reaped (`PROCESSES=0 LISTENERS=0`); the app is open.
  - FAIL IF: the state is not `failed`/`start_failed`, the wait exceeds 8 s plus slack, the child
    survives, or the window never opens.

- [ ] **F-30 (R-3.4) [live]** — revoking consent while the app is open stops the backend and reloads
  the live window into `consent_required`.
  Steps: with `qa3504-backend` open and running (P1, PID1), call
  `installed_app_consent_revoke { appId: "qa3504-backend", capability: "high-risk.local-backend" }`;
  run the probe; re-read the same child window's mirror (a NEW `mount=` id means the reload).
  - EXPECTED: `PROCESSES=0 LISTENERS=0`; the live window reloaded (new `mount=`), its document reads
    `state=consent_required` (no port/token) with the consent-required note; a later open does NOT
    restart the backend without a fresh grant; after a fresh grant + open it starts with a NEW port
    and token.
  - FAIL IF: the backend keeps running, the window does not reload, the document still reads
    `running`, or a later open starts without a grant.

- [ ] **F-31 (R-3.4) [live]** — revoke through the Settings control is the user path and the row
  flips in place.
  Steps: Settings → Third-party apps → `installed-apps-consent-row[data-app-id="qa3504-backend"]` →
  activate `installed-apps-consent-revoke[data-capability="high-risk.local-backend"]`; snapshot the
  row before and after; run the probe.
  - EXPECTED: the same DOM slot flips to `installed-apps-consent-grant`, the chip reads `Not allowed`,
    the status line `[data-testid="installed-apps-consent-status"]` carries
    `data-status-source="capability"` and reads the capability `blockedNote` — `Fredo does not start
    this application's local backend until you allow the local backend for this application.` (not the
    shared `CONSENT_BLOCKED_LINE`), `data-consent-state` becomes `not-allowed`, F-30's host-side
    effects follow; the control's bounding box is unchanged (no layout shift) and focus is not lost
    mid-interaction.
  - FAIL IF: the control does not flip, the row disappears, the host-side stop does not follow, the
    status line still reads the shared `CONSENT_BLOCKED_LINE` (or `data-status-source` is not
    `capability`), or the box jumps.

## AC-4 (R-4.1 … R-4.4) — the new boundary is deliberate, guarded and documented

- [ ] **F-32 (R-4.1) [structural]** — the capability vocabulary is the ordered five and the
  authority refusal vocabulary stays six.
  Steps: `cargo test`; quote the ordered sets and the reddening controls.
  - EXPECTED: `CapabilityId::ALL` is the ordered exact set `[data.tables, high-risk.database-query,
    high-risk.database-reset, high-risk.process-spawn, high-risk.local-backend]`;
    `is_high_risk(HighRiskLocalBackend)` true; `CapabilityRefusalCode::ALL` the unchanged ordered six;
    `InstalledAppRefusalCode` 22; a sixth id and a seventh refusal code each redden; guard test
    `the_capability_id_set_is_the_five_and_the_host_only_set_is_one` green.
  - FAIL IF: a same-set reorder or a sixth id passes, the refusal set changes, or a reddening control
    stays green.

- [ ] **F-33 (R-4.1) [structural]** — the local backend adds no command, no capability, no
  permission; `installed-app-commands.json` byte-identical.
  Steps: `cargo test`; read and quote `capabilities/installed-app-commands.json`; list `capabilities/`.
  - EXPECTED: the file is the shipped literal (one permission `allow-installed-app-invoke`, `windows:
    ["installed-*"]`, no `core:*`, no `webviews`) and the guard asserts it byte-identical; `capabilities/`
    holds the same five files; `COMMAND_MANIFEST` carries no `local_backend` / `installed_app_backend_*`
    entry; `permissions/app/default.toml` carries no `allow-installed-app-backend*` grant; guard tests
    `the_local_backend_adds_no_command_no_capability_no_permission` and
    `exactly_one_capability_reaches_the_installed_tier` green with their reddening controls.
  - FAIL IF: the capability file gains or loses a byte, a command or grant is added, or a reddening
    control stays green.

- [ ] **F-34 (R-4.1) [structural]** — `HOST_ONLY_CAPABILITIES` is exactly the one id and every
  `ALL` arm is dispatched or host-only.
  Steps: `cargo test`; quote the assertion.
  - EXPECTED: `HOST_ONLY_CAPABILITIES == [CapabilityId::HighRiskLocalBackend]` (ordered exact set,
    one member); every `CapabilityId::ALL` arm is dispatched by a `DISPATCH_TABLE` row or listed
    host-only; `DISPATCH_TABLE` is the unchanged 8-row ordered set; the banned-action list unchanged;
    a synthetic second host-only arm reddens.
  - FAIL IF: the host-only set has 0 or 2 members, an `ALL` arm is neither dispatched nor host-only,
    or the dispatch table drifted.

- [ ] **F-35 (R-4.2) [structural]** — the guard family: the five new or amended pins run green with
  their reddening controls.
  Steps: `run-exitcode.ps1 -Command "cargo test --lib --locked"` from `apps/tauri/src-tauri`; quote
  the named tests and the executed count.
  - EXPECTED: `runtime::capability_guard::the_local_backend_adds_no_command_no_capability_no_permission`,
    `...::the_local_backend_spawn_is_direct_and_path_free`,
    `...::the_csp_is_the_baseline_plus_one_exact_port`,
    `...::the_capability_id_set_is_the_five_and_the_host_only_set_is_one`,
    `...::the_manifest_pin_is_recorded_and_verified`, plus
    `exactly_one_capability_reaches_the_installed_tier` and
    `every_other_capability_matches_no_installed_label` unchanged; each named test carries the
    reddening control(s) API Contracts §8 lists; exit 0.
  - FAIL IF: any named test is absent or fails, a pin lost a reddening control, or the exit code is
    not 0.

- [ ] **F-36 (R-4.2) [structural]** — the #3503 audits stay green.
  Steps: `cargo test`; quote the three test names.
  - EXPECTED: `audit_folder_source_boundary`, `audit_installed_window_build` and
    `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` are unchanged and green.
  - FAIL IF: any is red, re-cut, or deleted.

- [ ] **F-37 (R-4.3) [structural]** — `docs/SECURITY.md` states the new boundary.
  Steps: read `docs/SECURITY.md` § Installed Applications; quote each sentence.
  - EXPECTED: a new subsection states the declaration (`capabilities.localBackend.entry`,
    manifestVersion 4) and the `high-risk.local-backend` consent gate; loopback-only + per-instance
    bearer token + per-document exact-port CSP with `INSTALLED_APP_CSP` unchanged; package-contained
    direct-path launch (no shell, no PATH lookup, verify before launch); host-owned lifecycle (start
    on open; stop on close, disable, remove, revoke, exit; one instance); the honest disclosure (runs
    as the user with the user's own OS privileges, no OS sandbox); the manifest-integrity pin and the
    precondition met; every quoted sentence true of the shipped product.
  - FAIL IF: any clause is absent, or a sentence claims a sandbox or isolation the product does not
    implement.

- [ ] **F-38 (R-4.3) [structural]** — the falsified sentences are REWRITTEN, never annotated.
  Steps: read the re-cut paragraphs; run an executed search over the three docs for the old
  sentences; quote counts.
  - EXPECTED: each re-cut lands as a rewrite — `docs/SECURITY.md:226`(4), `:236`;
    `docs/authoring-applications.md:719`; `docs/ARCHITECTURE.md:1654` and `:1645`; `:1593` retained
    with a clause added; the old sentences are absent verbatim; CONTROL: the same search finds the
    retained sentences (`docs/SECURITY.md:245`, `:231`, `docs/ARCHITECTURE.md:1593`).
  - FAIL IF: an old sentence survives verbatim beside an annotation, a retained sentence was
    rewritten, or the search reports no counts.

- [ ] **F-39 (R-4.3) [structural]** — the authoring guide documents the declaration and its limits.
  Steps: read `docs/authoring-applications.md` §1.1, §1.6, §3, §7; quote each named literal.
  - EXPECTED: §1.1 `manifestVersion` table gains `4`; §3 adds `localBackend` and
    `high-risk.local-backend` with the `entry` rules, the four env vars, `Authorization: Bearer <token>`,
    the CORS origin, the `__fredo-config.backend` states, the `LocalBackendRefusalCode` vocabulary,
    the lifecycle and the limits (incl. the no-sandbox disclosure); §7 names the reused codes and the
    `backend` document's vocabulary; §1.6 states the folder declaration is pinned at consent grant.
  - FAIL IF: any named key or value is absent or spelled differently from the Binding Names Block (a
    wrong env var, header or origin).

- [ ] **F-40 (R-4.3) [structural]** — `docs/ARCHITECTURE.md`: five capability ids, `local_backend.rs`
  in the module map, per-document CSP, pins; FAQ retained.
  Steps: read `docs/ARCHITECTURE.md` and `docs/FAQ.md`.
  - EXPECTED: five capability ids; the local backend is host-run and adds no command; the module map
    lists `local_backend.rs`; the installed-apps paragraphs state the per-document CSP port policy,
    the manifest pin and the folder declaration pin; `docs/FAQ.md` is RETAINED (no edit; its
    one-command and no-whole-file-pin answers stay true and point at SECURITY.md).
  - FAIL IF: the module map omits `local_backend.rs`, the capability count is not five, or a FAQ
    answer is falsified or edited.

- [ ] **F-41 (R-4.4) [live]** — the Settings consent row renders `high-risk.local-backend` with the
  four-clause consequence, its capability status notes and the Allow/Revoke controls; plus the
  no-note control.
  Steps: Settings → Third-party apps; `tauri_webview_dom_snapshot` the
  `installed-apps-consent-row[data-app-id="qa3504-backend"]`; screenshot; activate Allow; snapshot
  again; switch theme preset and repeat. Then install `qa3504-note-control`
  (`installed_app_install { archivePath: "<out>/packages/qa3504-note-control-1.0.0.zip", acknowledgement: "third-party-insecure-v1" }`),
  snapshot its `installed-apps-consent-row[data-app-id="qa3504-note-control"]`, grant
  `high-risk.database-query` to it, snapshot again, revoke and snapshot once more.
  - EXPECTED: the `qa3504-backend` row carries the capability line
    `data-capability="high-risk.local-backend"` `data-capability-class="high-risk"`, the tag
    `Extra permission`, the consequence sentence VERBATIM (`Run a program from this application's own
    package — its local backend — on this computer while the app is open. That program runs as you,
    with your own OS privileges, and there is no OS sandbox. It is reachable only from this app's own
    window on loopback. Fredo starts it when you open the app and stops it when the app's window
    closes, the app is turned off or removed, you revoke this application's local-backend permission,
    or Fredo exits.`), the mono id `high-risk.local-backend`, the chip `Not allowed`, the `LuShieldOff`
    icon, the status line `[data-testid="installed-apps-consent-status"]` (`role="status"`,
    `aria-live="polite"`) with `data-status-source="capability"` rendering the capability `blockedNote`
    VERBATIM — `Fredo does not start this application's local backend until you allow the local
    backend for this application.` (NOT `CONSENT_BLOCKED_LINE`) — and the
    `installed-apps-consent-grant` control whose accessible name is `Allow QA3504 Backend to run its
    own local backend program on your computer` (visible label `Allow`); after Allow the same slot
    renders `installed-apps-consent-revoke` named `Revoke permission for QA3504 Backend to run its own
    local backend program on your computer` (visible label `Revoke`), chip `Allowed`, `LuShieldCheck`,
    the same status line with `data-status-source="capability"` rendering the capability `grantedNote`
    VERBATIM — `Fredo starts this application's local backend the next time you open the app. An
    already-open window is not connected to it until you reopen the app.` (NOT `CONSENT_ENABLED_LINE`)
    — `data-consent-state="allowed"`. NO-NOTE CONTROL (`qa3504-note-control`, declares
    `high-risk.database-query`, no `localBackend`): its row's `installed-apps-consent-status` carries
    `data-status-source="shared"` and reads `CONSENT_BLOCKED_LINE` (`The application's requests for
    this are refused until you allow it.`) before Allow and `CONSENT_ENABLED_LINE` (`The application
    can use this from its next request. No restart needed.`) after Allow, byte-identically; the three
    existing high-risk capabilities' rows are unchanged.
  - FAIL IF: the row or control is absent, the consequence omits any of the four clauses (especially
    the no-sandbox disclosure), the visible label is the verb, the accessible name differs, a positive
    sandbox claim appears, the `high-risk.local-backend` row renders the shared line instead of its
    note (or `data-status-source` reads `shared`/is absent), `installed-apps-consent-status` or
    `data-status-source` is missing on any row, or the no-note control's line drifts from the shared
    text (or its `data-status-source` reads `capability`).

- [ ] **F-42 (R-4.4) [structural]** — the copy rule is re-cut to permit ONLY the negative sandbox
  disclosure.
  Steps: read `apps/ui/src/shared/installed-apps/capabilityRefusals.ts:25-33`; search the file for
  `sandbox` and for the other banned tokens.
  - EXPECTED: rule 1 permits `sandbox` ONLY in the negative disclosure `no OS sandbox` (a positive use
    such as `sandboxed` or `runs in a sandbox` stays banned); every `sandbox` occurrence is either the
    rule's own text or the negative disclosure; the other banned tokens (`verified`, `signed`,
    `publisher`, `trusted author`, `safe`, `secure`, `read-only`) do not appear in any copy string —
    including the two new status notes (`grantedNote`, `blockedNote`); the disclosure is never
    dropped.
  - FAIL IF: a positive sandbox claim appears, the disclosure is dropped, another banned token appears
    (in `consequence`, `verb`, `grantedNote` or `blockedNote`), or the rule still bans the negative
    disclosure.

- [ ] **F-43 (R-4.4) [structural]** — the UI capability vocabulary carries the fifth id, the optional
  status-note fields and the per-capability status-line fallback; the typecheck is green.
  Steps: read `apps/ui/src/shared/installed-apps/types.ts`,
  `apps/ui/src/shared/installed-apps/capabilityRefusals.ts` (`CapabilityConsentCopy`, `CAPABILITY_CONSENT_COPY`)
  and `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx` (the status-line
  slot); run `pnpm --filter @fredo/ui build` and `pnpm --filter @fredo/ui test:run` through
  `run-exitcode.ps1`.
  - EXPECTED: `CAPABILITY_IDS` is the ordered five with `'high-risk.local-backend'` appended;
    `CAPABILITY_REFUSAL_CODES` stays six; `HIGH_RISK_CAPABILITY_IDS` derives the new id from the
    prefix; `CAPABILITY_CONSENT_COPY` is keyed `Record<HighRiskCapabilityId, …>` (compile-time
    exhaustive); `CapabilityConsentCopy` (`capabilityRefusals.ts:78-89`) gains the optional
    `grantedNote?: string` / `blockedNote?: string`; `InstalledAppsSettings.tsx` renders
    `copy.grantedNote ?? CONSENT_ENABLED_LINE` (allowed) / `copy.blockedNote ?? CONSENT_BLOCKED_LINE`
    (not allowed) in the existing status-line slot, which carries
    `data-testid="installed-apps-consent-status"` and `data-status-source` of `capability` or `shared`
    (always present); both commands exit 0.
  - FAIL IF: the id is missing, a refusal code was added, either optional note field is absent from the
    type or the key, the fallback is not the shipped `??` expression, the status line lacks the testid
    or `data-status-source`, or either command exits non-zero.

## AC-5 (R-5.1 … R-5.2) — non-declaring apps unchanged, no general execution surface

- [ ] **F-44 (R-5.1) [live]** — non-declaring apps are unchanged (behaviour).
  Steps: F-3's control opens; open an in-build app window; read the mirrors/configs; read
  `tauri.conf.json`; `cargo test` the dispatch table.
  - EXPECTED: `qa3504-control` and `qa3504-addon-control` read the baseline (F-3); the installed tier
    still reaches exactly one command (`installed_app_invoke`); `spawn_terminal_session` and
    `DISPATCH_TABLE` are the unchanged 8 rows; an in-build app window opens unaffected and its config
    carries no `backend` key; `INSTALLED_APP_CSP` byte-identical; `tauri.conf.json` unmodified.
  - FAIL IF: a non-declaring app gains a backend key, note or spawn; the dispatch table changes; an
    in-build app's config gains a backend key; or the constant or conf drifts.

- [ ] **F-45 (R-5.2) [structural + live]** — no general file-write or shell capability is added; the
  one file-writing surface is the backend and its data dir.
  Steps: `cargo test`; read the capability/permission/manifest files; read the data-dir path from the
  F-7 marker (`data_dir=…`).
  - EXPECTED: the installed tier's command set is exactly `installed_app_invoke`
    (`capabilities/installed-app-commands.json` byte-identical, no `core:*`, no shell or fs plugin
    grant); `COMMAND_MANIFEST` and `permissions/app/default.toml` gain nothing; the fixture's data
    marker lands under `<env-root>/data/installed-apps-backend-data/<id>/` and nowhere else.
  - FAIL IF: a file-write or shell command or grant is added to the installed tier, or the backend
    data dir is created outside `<app_data_dir>/installed-apps-backend-data/`.

- [ ] **F-46 (R-5.2) [live + structural]** — the manifest-integrity precondition is met in the same
  change (both arms).
  Steps: cite F-19 (package arm) and F-20 (folder arm) from the same round; read
  `docs/SECURITY.md:245` and the new subsection.
  - EXPECTED: both arms present and exercised in the same round; `docs/SECURITY.md:245`'s rule stays
    verbatim and the docs state the precondition is met.
  - FAIL IF: either arm is absent while the backend still writes files, or the docs state the
    precondition without it being met.

## Perceptual a11y rows (definitions single-sourced in the QA playbook, referenced by id)

- [ ] **A11Y-FOCUS [live]** — focus visibility on the consent Allow/Revoke controls in BOTH shipped
  theme presets (light + dark). Drive the explicit focus action (G-629, not a Tab traversal) on
  `installed-apps-consent-grant` and `installed-apps-consent-revoke` for
  `data-capability="high-risk.local-backend"` and read the computed focus indicator. Observed
  mechanism: the Button recipe layer `theme.recipes.button.base.focusRingColor: 'accent.focusRing'`
  (`apps/ui/src/app/theme/system.ts:182-199`, deep-merged over Chakra's built-in `button` recipe and
  outranking the `@layer base` `:focus-visible` rule), resolving to `var(--accent-strong)`.
  - EXPECTED: each focused control's computed focus indicator resolves to `var(--accent-strong)` in
    both presets and is NOT Chakra's framework stock gray `#a1a1aa`.
  - FAIL IF: no visible ring in either preset, the computed indicator is `#a1a1aa` rather than
    `var(--accent-strong)`, or the ring is read only from the base-layer rule.
  - CONTROL: the same control focused is visibly indicated in both presets.

- [ ] **A11Y-REDUCED-MOTION [live]** — `prefers-reduced-motion` honoured on the consent row's only
  motion (the Button loading state while a consent command is in flight). Read the loaded CSSOM plus
  `matchMedia('(prefers-reduced-motion: reduce)').matches` (the live flip is undrivable by the bridge).
  - EXPECTED: either the loaded CSSOM carries a `@media (prefers-reduced-motion: reduce)` suppression
    for the Button loading indicator, OR the owning sub-task (ST-6) carries a committed static or unit
    pin asserting the suppression (name the pin and its reading).
  - FAIL IF: the surface's `animation` or `transition` still runs under the reduce rule AND ST-6
    carries no unit pin.

- [ ] **A11Y-TARGET-SIZE [live]** — minimum target size (at least 24x24 CSS px) on the rendered
  interactive `installed-apps-consent-grant` and `installed-apps-consent-revoke`
  (`data-capability="high-risk.local-backend"`), measured once via `getBoundingClientRect` width and
  height.
  - EXPECTED: both measure at least 24x24 CSS px (the owning props `minH="24px"` / `minW="24px"` on
    the rendered control are the code anchor, expected-to-measure; record the actual width x height).
  - FAIL IF: an interactive control measures less than 24x24 CSS px (for example 20x20).
  - CONTROL: a decorative, non-interactive element of the same small size (the `Extra permission` tag
    text or the `LuShieldOff` icon) MUST NOT fail — record which element.

## Design pin row

- [ ] **[pin] Honest Reach Row [live]** — the consent row renders the pinned UI/UX design direction
  `Honest Reach Row`. Assert the direction's NAMED traits on the RENDERED row
  `installed-apps-consent-row[data-app-id="qa3504-backend"]` → capability line
  `data-capability="high-risk.local-backend"`, in both theme presets.
  - EXPECTED: row padding 12px (`py=3`) with 8px gap (`gap=2`) and a 1px `border.subtle` divider
    (computed padding-top 12px, gap 8px, border-bottom 1px); chip radius full; the Allow/Revoke
    control radius md = 8px via its own `borderRadius="md"` prop (computed `border-radius: 8px`, not
    the framework stock 4px); typography: consequence `sm` = 14px `fg.default`, class tag `xs` = 12px
    600 uppercase 0.04em, capability id `xs` mono (`fonts.mono` stack) `fg.muted`; motion-or-state:
    the state is a TEXT chip (`Allowed` / `Not allowed`) plus icon (`LuShieldCheck`
    `var(--status-success)` / `LuShieldOff` `fg.muted`), the control swapped in the same DOM slot
    (`installed-apps-consent-grant` ↔ `installed-apps-consent-revoke`), busy = `loading` + `disabled`;
    no new animation authored.
  - FAIL IF: the row omits a named trait — computed row padding is not 12px, gap is not 8px, control
    border-radius is not 8px (for example the stock 4px), the state is not a text chip, the
    consequence is not 14px, the class tag is not 12px uppercase 0.04em, the id is not mono 12px, the
    control does not swap in the same DOM slot, or a new animation is authored.

## Copy-contract rows (product docs; quote the sentence, judge polarity, tag)

- [ ] **F-51 [NEW] [structural]** — the no-sandbox disclosure is in the docs: quote the sentence(s)
  from the new `docs/SECURITY.md` subsection and `docs/authoring-applications.md` §3 stating that the
  backend runs as the user with the user's own OS privileges and there is no OS sandbox; exact
  substring `no OS sandbox` present in both; polarity TRUE.
  - FAIL IF: either doc lacks the disclosure, or it is phrased as a positive sandbox claim.

- [ ] **F-52 [NEW] [structural]** — the docs name the declared capability and its single declaration
  route: quote the sentence(s) stating `capabilities.localBackend.entry` (manifestVersion 4) declares
  `high-risk.local-backend`, and that listing it in `capabilities.highRisk` is refused; polarity TRUE.
  - FAIL IF: the docs name a different declaration route, omit the refusal, or omit the manifestVersion
    4 gate.

- [ ] **F-53 [NEW] [structural]** — the docs state the per-document CSP policy: quote the sentence(s)
  stating `INSTALLED_APP_CSP` stays byte-identical for every other document and only the declaring
  app's own document's policy adds its exact port `http://127.0.0.1:<port>` (never a wildcard port,
  never a second origin); polarity TRUE.
  - FAIL IF: the docs claim a widened baseline or a wildcard port, or omit the exact-port rule.

- [ ] **F-54 [NEW] [structural]** — the docs state the manifest-integrity pin and that the
  precondition is met in this change: quote the sentence(s) naming the package `manifestSha256` in
  the record verified before the manifest is read and the folder declaration pin at consent grant
  (`installed-apps-declaration-pins.json`); polarity TRUE.
  - FAIL IF: the docs claim the precondition without naming both arms, or claim an unpinned folder
    declaration.

- [ ] **F-55 [RETAINED] [structural]** — the retained sentences and their dispositions: quote and
  verify `docs/SECURITY.md:245` `The precondition any file-writing capability must meet.`; `:231`
  `One command, declared capabilities, per-app consent.`; `:251` `The declared surface is the
  ceiling.`; `docs/ARCHITECTURE.md:1593` `A third-party app reaches exactly one capability.` (plus a
  clause); `docs/authoring-applications.md` §1.6 folder clauses; `docs/FAQ.md` (no edit; its
  one-command and no-whole-file-pin answers stay true); polarity TRUE in each.
  - FAIL IF: a retained sentence was rewritten or removed, or the FAQ was edited or falsified.

- [ ] **F-56 [GUARD] [structural]** — the falsified sentences do not survive verbatim in the docs: an
  executed search over `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`
  (and `docs/FAQ.md` as the retained control) finds ZERO verbatim hits for `No backend action of its
  own`, `the vocabulary is the closed four ids`, `holds **no file-writing capability**`, `no field is
  interpreted as an executable path`; CONTROL: the same search finds the retained sentences; quote
  examined, excluded and hit counts with the exit; base: the three docs plus FAQ at the tested commit.
  - FAIL IF: any old sentence survives verbatim, or the search reports no counts.

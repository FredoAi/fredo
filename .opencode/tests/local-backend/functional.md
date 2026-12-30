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

- [ ] **F-16 (R-2.4) [structural] — RE-CUT by Spec #3568** — the per-document policy is the baseline
  plus ONE exact port (and, conditional on the ST-4 probe, the PO-authorized `'unsafe-eval'`
  allowance in `script-src`), and it reaches every `Route::App` response of the declaring app's own
  running document.
  Steps: `cargo test` the `scheme.rs` / `capability_guard.rs` pins; quote the assertions; read the
  posted `## Developer ST-4 — verification` comment (Spec #3568) for the probe reading that selects
  the allowance branch.
  - EXPECTED: `installed_app_csp_for(None)` equals `INSTALLED_APP_CSP` byte-for-byte (the 8-directive
    baseline unchanged); `installed_app_csp_for(Some(54321))` equals the baseline with `connect-src`
    changed to `connect-src ipc: http://ipc.localhost http://127.0.0.1:54321` (never `:*`, never a
    second origin) AND, IF the ST-4 probe proved the shipped policy refuses the editor's
    circuit-evaluation path, `script-src 'self' 'unsafe-eval'` (plus `'wasm-unsafe-eval'` ONLY if the
    probe's reading proves a core path needs it) — every OTHER directive unchanged, all 8 directives
    in order; IF the probe proved no allowance is needed, `script-src 'self'` and no allowance; the
    `Some(port)` arm reaches every `Route::App` response of the running app id (entry document,
    module, chunks, eval-worker script), not only the entry document; `audit_installed_csp_with_port(policy, 54321)`
    returns `[]` on the port policy and returns a non-empty violation for each of a wildcard port, a
    second origin, a widened `default-src`, a missing exact port, a reordered directive,
    `'unsafe-inline'` in the port policy's `script-src`, `'unsafe-eval'` in a non-script directive
    (`default-src`/`connect-src`), `'unsafe-eval'` on the BASELINE policy (`audit_installed_csp`,
    test-local, unchanged), and `'wasm-unsafe-eval'` when that arm is not enabled; the serve path
    resolves the requesting app's own `running_port(&app_id)` so a non-declaring app, another app's
    document, `/__fredo/bootstrap.js` and the beacon get `installed_app_csp_for(None)`; guard test
    `the_csp_is_the_baseline_plus_one_exact_port` green (re-cut); `INSTALLED_APP_CSP` unchanged.
  - FAIL IF: any reddening control returns empty; the port policy touches a directive other than
    `connect-src` / `script-src` (or adds `'unsafe-inline'` to `script-src`); the allowance is
    present with no probe refusal recorded (or absent with a refusal recorded); `'wasm-unsafe-eval'`
    appears without the probe proving it; a non-declaring route gets a port-bearing policy; the port
    policy reaches only the entry document while another served file of the running app keeps the
    baseline; or the constant drifts.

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

- [ ] **F-33 (R-4.1) [structural] (RE-CUT by Spec #3502; RE-CUT by Spec #3563)** — the local backend
  adds no command, no capability, no permission; `installed-app-commands.json` carries the ordered
  8-entry named companion-host set and gains nothing for the local backend.
  Steps: `cargo test`; read and quote `capabilities/installed-app-commands.json`; list `capabilities/`.
  - EXPECTED: the file is the Spec #3502 re-cut ordered 8-entry named companion-host set
    (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`; `windows: ["installed-*"]`, no
    `webviews`, no `remote`; every `core:*` entry inside the 3-entry `core:event` allowlist; bytes
    equal `INSTALLED_CAPABILITY_FILE_LITERAL`) and the guard asserts it; `capabilities/` holds
    exactly FOUR files (`app-commands.json`, `default.json`, `installed-app-commands.json`,
    `mcp-bridge-dev.json` — Spec #3563 retired the #3383 `overlay-commands.json` third-class file with
    its window class); `COMMAND_MANIFEST` carries no `local_backend` / `installed_app_backend_*` entry;
    `permissions/app/default.toml` carries no `allow-installed-app-backend*` grant; guard tests
    `the_local_backend_adds_no_command_no_capability_no_permission` and
    `exactly_one_capability_reaches_the_installed_tier` green with their reddening controls.
  - FAIL IF: a local-backend command or grant is added, a permission outside the ordered named set
    appears, or a reddening control stays green.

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
    holds the ordered 8-entry named companion-host capability set (Spec #3502 re-cut;
    `installed_app_invoke` is one of its entries); `spawn_terminal_session` and `DISPATCH_TABLE` are
    the unchanged 8 rows; an in-build app window opens unaffected and its config carries no `backend`
    key; `INSTALLED_APP_CSP` byte-identical; `tauri.conf.json` carries only the one appended
    `frame-src http://fredoapp.localhost fredoapp:` on both host policies (Spec #3502 ST-3) and
    nothing else changed.
  - FAIL IF: a non-declaring app gains a backend key, note or spawn; the dispatch table changes; an
    in-build app's config gains a backend key; the constant drifts; or `tauri.conf.json` changes
    beyond the one appended `frame-src`.

- [ ] **F-45 (R-5.2) [structural + live]** — no general file-write or shell capability is added; the
  one file-writing surface is the backend and its data dir.
  Steps: `cargo test`; read the capability/permission/manifest files; read the data-dir path from the
  F-7 marker (`data_dir=…`).
  - EXPECTED: the installed tier's capability is the ordered 8-entry named companion-host set
    (`capabilities/installed-app-commands.json` — `core:event:allow-listen`,
    `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
    `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
    `allow-installed-app-invoke`; no `core:*` outside the 3-entry `core:event` allowlist; no shell or
    fs plugin grant; no `local_backend` grant); `COMMAND_MANIFEST` and `permissions/app/default.toml`
    gain nothing; the fixture's data marker lands under
    `<env-root>/data/installed-apps-backend-data/<id>/` and nowhere else.
  - FAIL IF: a file-write or shell command or grant is added to the installed tier, a permission
    outside the ordered named set appears, or the backend data dir is created outside
    `<app_data_dir>/installed-apps-backend-data/`.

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
    control radius md via its own `borderRadius="md"` prop — computed `border-radius`: 6px =
    `var(--chakra-radii-md)` (Chakra v3 `md` = 0.375rem), not the framework stock 4px; typography:
    consequence `sm` = 14px `fg.default`, class tag `xs` = 12px 600 uppercase 0.04em, capability id
    `xs` mono (`fonts.mono` stack) `fg.muted`; motion-or-state: the state is a TEXT chip (`Allowed` /
    `Not allowed`) plus icon (`LuShieldCheck` `var(--status-success)` / `LuShieldOff` `fg.muted`), the
    control swapped in the same DOM slot (`installed-apps-consent-grant` ↔
    `installed-apps-consent-revoke`), busy = `loading` + `disabled`; no new animation authored.
  - FAIL IF: the row omits a named trait — computed row padding is not 12px, gap is not 8px, control
    border-radius is not `var(--chakra-radii-md)` / 6px (for example the framework stock 4px), or the
    `borderRadius="md"` prop is missing, the state is not a text chip, the consequence is not 14px,
    the class tag is not 12px uppercase 0.04em, the id is not mono 12px, the control does not swap in
    the same DOM slot, or a new animation is authored.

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

- [ ] **F-55 [RETAINED] [structural] (RE-CUT by Spec #3502)** — the retained sentences and their dispositions: quote and
  verify `docs/SECURITY.md` `The precondition any file-writing capability must meet.`; the Spec #3502
  re-cut `Named companion-host capability set, declared capabilities, per-app consent (re-cut by Spec
  #3502)` (the pre-widening `One command, declared capabilities, per-app consent.` is GONE, rewritten
  — G-555); `The declared surface is the ceiling.`; `docs/ARCHITECTURE.md` `A third-party app's window
  holds a named companion-host capability set, and nothing else (Spec #3146, re-cut by Spec #3502)`
  (the pre-widening `A third-party app reaches exactly one capability.` is GONE, rewritten);
  `docs/authoring-applications.md` §1.6 folder clauses; `docs/FAQ.md` (no edit by this spec — its
  one-command answer is the accepted #3565 documentation debt, NOT asserted as current here); polarity
  TRUE in each.
  - FAIL IF: a retained sentence was rewritten or removed beyond the Spec #3502 re-cut, or the FAQ was
    edited or falsified.

- [ ] **F-56 [GUARD] [structural]** — the falsified sentences do not survive verbatim in the docs: an
  executed search over `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`
  (and `docs/FAQ.md` as the retained control) finds ZERO verbatim hits for `No backend action of its
  own`, `the vocabulary is the closed four ids`, `holds **no file-writing capability**`, `no field is
  interpreted as an executable path`; CONTROL: the same search finds the retained sentences; quote
  examined, excluded and hit counts with the exit; base: the three docs plus FAQ at the tested commit.
  - FAIL IF: any old sentence survives verbatim, or the search reports no counts.

---

## Testing round 1 (spec/3504 @ f82d8ac99d82baa326b2ca84e3d245cdd0975f93) — results

> Env `spec3504` (slot 1; vite 16000 / mcp 16001 / otlp 16002-16003), served commit
> `f82d8ac99d82baa326b2ca84e3d245cdd0975f93`. Live evidence is the rendered-webview/UIA receipts
> (main-webview DOM + screenshot; native UIA text read of the `installed-<id>` window via
> `window-a11y.ps1`) plus the host-side probe readings (`qa3504-backend-probe.ps1` through
> `run-exitcode.ps1`). First-green: the fixture generator was run once via **bun** (node is not
> granted to the tester) with `--out .opencode/tmp/3504/fixtures --verify` → `RESULT: OK (9 packages,
> 2 addon folders staged …)`, 3 compiled EXEs quoted with sha256; probe `-Action SelfTest` →
> `SELFTEST=pass pid=20384 port=52871 local=127.0.0.1`, `EXITCODE=0`.
>
> **Child-window native capture limitation (disclosed):** `overlay-evidence.ps1 -Action Capture`
> on `installed-qa3504-backend` returns a blank dark viewport (3497 bytes; main captures 74513 bytes
> fine) because the QA fixture renders its mirror text in the document body above the host-injected
> `installed-app-root` (min-height:100dvh) and the bootstrap's post-mount `root.focus()` scrolls the
> page ~314px down — the UIA bounds read shows the body content at y=-127 while the root fills the
> viewport. The UIA text read (the plan's primary child transport) carries every mirror line; no
> product row depends on the blank capture.

- **F-1 PASS.** `installed_app_install` qa3504-backend (v4, `capabilities.localBackend.entry="backend/server.exe"`) → grant → `installed_app_open` → mirror `QA3504-MIRROR app=qa3504-backend declares=true mount=mxw5omj9-g1xb81 QA3504-CONFIG state=running port=53364 token=present code=absent detail=absent keys=port,state,token global=present QA3504-NOTE present=false … PASS F-1 running-no-note`. `tauri_manage_window list`: `installed-qa3504-backend` title `QA3504 Backend` url `http://fredoapp.localhost/qa3504-backend/` visible. `-Action Listeners -ExeLike 'qa3504-backend\files\backend\server.exe'` → `LISTENER pid=2428 local=127.0.0.1:53364 exe=…\installed-apps\qa3504-backend\files\backend\server.exe`, `LISTENERS=1`.
- **F-2 PASS.** Mirror `keys=` columns: running `port,state,token`; consent_required `state`; failed `code,detail,state`; controls `none`; `global=present` on declaring docs, `absent` on controls; no `null` observed.
- **F-3 PASS.** qa3504-control (package) and qa3504-addon-control (folder) mirrors: `QA3504-CONFIG state=absent port=absent token=absent code=absent detail=absent keys=none global=absent QA3504-NOTE present=false … PASS F-3 control-no-backend-key PASS F-3 control-no-note`; `PROCESSES=0` / `LISTENERS=0` for both exes; host log carries no spawn line for either; `INSTALLED_APP_CSP` byte-identical (`scheme.rs:98`) and `installed_app_csp_for(None)` pin green.
- **F-4 PASS.** Fresh install (no grant) + open: `QA3504-CONFIG state=consent_required port=absent token=absent code=absent detail=absent keys=state global=present QA3504-NOTE present=true state=consent_required code=none codeText=none role=status aria-live=polite text=This app's local backend is not running because you have not allowed it. To use it, allow the local backend for this app in Settings → Third-party apps, then reopen this app.`; `PASS F-4 consent-required-no-port-token`, `PASS F-4 consent-note-rendered`; `PROCESSES=0 LISTENERS=0`; window open. Host log `installed-app backend consent required app_id=qa3504-backend`.
- **F-5 PASS.** After granting only qa3504-backend: `installed-apps-consent.json` = `{"version":1,"grants":{"qa3504-backend":["high-risk.local-backend"]}}` (no entry for qa3504-addon-backend); opening the ungranted folder app `qa3504-addon-backend` → `state=consent_required` mirror + note, `PROCESSES=0`.
- **F-6 PASS.** Mirror `QA3504-CANNOT-START action=local_backend_start outcome=rejected:action_not_grantable` and `… local_backend_stop outcome=rejected:action_not_grantable` (`PASS F-6` ×2) in both running and consent_required states; host log `installed-application call refused code="action_not_grantable" … action=local_backend_start` / `… local_backend_stop`; listener PID/port unchanged (2428 / 53364) after the attempts; `DISPATCH_TABLE` 8 rows + amended ordered-exact-set test green.
- **F-7 PASS.** Mirror `QA3504-PROBE leg=with-token status=200 marker=QA3504-OK dataWrite=true`, `leg=no-token status=401 marker=QA3504-UNAUTHORIZED`, `leg=wrong-token status=401 marker=QA3504-UNAUTHORIZED`, `PASS F-7 tokenised-fetch-200 / no-token-401 / wrong-token-401`. The app-origin fetch crossing to `http://127.0.0.1:53364` succeeding proves the CORS allow-origin is the app document's own origin. Data-dir marker `QA3504-DATA-WRITE port=53364 package_dir=…\installed-apps\qa3504-backend\files data_dir=…\installed-apps-backend-data\qa3504-backend` (probe `DATA_MARKER=` + file read). Host-side `-Action Http -Port 53364` (no token) → `HTTP=401 BODY={"marker":"QA3504-UNAUTHORIZED","code":"unauthorized"}`.
- **F-8 PASS.** `LISTENER pid=2428 local=127.0.0.1:53364 …` equals the document port; `LISTENERS=1`; no `0.0.0.0`/`::`/second port.
- **F-9 PASS.** `PROCESS pid=2428 ppid=1768 exe=C:\Code\fredo\.opencode\tmp\envs\spec3504\data\installed-apps\qa3504-backend\files\backend\server.exe … cmdline="C:\…\installed-apps\qa3504-backend\files\backend/server.exe"` — ppid = the running `fredo.exe` PID (1768), quoted absolute path inside the package, no shell/bare name; guard test `the_local_backend_spawn_is_direct_and_path_free` green (with its cmd.exe / literal-launch / removed-launch / shell-flag reddening controls).
- **F-10 PASS (split disclosed).** Distinct ports observed live across instances: 53364, 53427, 53738, 53812 (addon), 53828 (package+addon at once), 53930, 54033, 54059, 54086, 54107, 54451 — never reused; `token=present` on every running mirror. Token SHAPE and freshness are asserted by the unit pin `the_token_is_a_fresh_uuid_v4_simple_string_with_122_random_bits` (36 chars, parses as UUID v4, RFC4122 variant, two independent generations differ); the live token string is not readable by any committed instrument (it is exposed only to the declaring document and the backend's env — F-18).
- **F-11 PASS.** Install of `qa3504-bad-entry` rejects `{"code":"manifest_invalid_field","field":"capabilities.localBackend.entry","detail":"capabilities.localBackend.entry \"backend/server.js\" must end with '.exe' on Windows"}`; no install dir; `validate_backend_entry_path` unit matrix green (control `backend/server.exe` accepted).
- **F-12 PASS.** Install of `qa3504-highrisk-declared` rejects `{"code":"manifest_invalid_field","field":"capabilities.highRisk[0]","detail":"\"high-risk.local-backend\" is declared by the capabilities.localBackend object, not by capabilities.highRisk; …"}`; no install dir; existing highRisk ids unaffected (qa3504-note-control declaring `high-risk.database-query` installs).
- **F-13 PASS.** Install of `qa3504-v3-localbackend` rejects `{"code":"manifest_unknown_field","field":"capabilities.localBackend","detail":"capabilities carries the unknown field \"localBackend\"; manifestVersion 3 defines exactly {\"data\", \"highRisk\", \"orderActions\", \"version\"}"}`; accepted set `[1,2,3,4]`, `capabilities.version` stays 1 (unit pins green).
- **F-14 PASS.** (a) install of `qa3504-backend-noentry` rejects `{"code":"entry_missing","field":"capabilities.localBackend.entry", …}` and no install dir. (b) after dropping the `backend/server.exe` file record from `record.json` and opening: window opens, mirror `QA3504-CONFIG state=failed port=absent token=absent code=entry_missing detail=present keys=code,detail,state … QA3504-NOTE present=true state=failed code=entry_missing codeText=entry_missing … text=This app's local backend could not start, so the app is open without it.`, `PROCESSES=0 LISTENERS=0`. (c) scratch addon root without the exe: `installed_apps_addon_folder_set` → `invalidFolders:[{"code":"entry_missing","detail":"\"qa3504-addon-backend\" is missing \"backend/server.exe\", which its fredo-app.json names","folder":"qa3504-addon-backend"}]`; open refuses `id_not_installed`; no listener.
- **F-15 PASS.** One byte flipped in the installed `files/backend/server.exe` (offset 100000, 0x49→0x48, sha d6d34e9f… → 4751166f…): open rejects `{"code":"integrity_mismatch","detail":"backend/server.exe changed since install: recorded d6d34e9f… (201216 bytes), found 4751166f… (201216 bytes)"}`; no `installed-qa3504-backend` window (`window-a11y.ps1 -List`); `LISTENERS=0`. CONTROL: byte restored (sha d6d34e9f…) → open succeeds, running on fresh port 53930 (pid 21928).
- **F-16 PASS (structural).** `cargo test --lib` pins green: `the_csp_is_the_baseline_plus_one_exact_port` (None == INSTALLED_APP_CSP byte-for-byte; Some(54321) = baseline with ONLY `connect-src` changed; wildcard / second-origin / widened-default / missing-port / wrong-port controls redden), `scheme.rs` per-request wiring pins, `INSTALLED_APP_CSP` literal quoted from `scheme.rs:98`.
- **F-17 PASS.** Two declaring apps open at once: package `qa3504-backend` port 53828 and folder `qa3504-addon-backend` port 53812 — each mirror carries its own port and `token=present`; the control mirrors carry `keys=none`; `tauri.conf.json` unmodified vs origin/main (`git diff origin/main HEAD --stat` empty) and its csp `connect-src 'self' ipc: http://ipc.localhost` carries no loopback origin; main DOM snapshot (S-1) carries no `__fredo-config` block.
- **F-18 PASS.** Controls' configs carry no `token` key (`keys=none`); each declaring mirror shows `token=present` only in its own document; host log: `Select-String … -Pattern 'token'` → 0 hits; env-set unit pin asserts exactly `FREDO_LOCAL_BACKEND_PORT`, `FREDO_LOCAL_BACKEND_TOKEN`, `FREDO_LOCAL_BACKEND_DATA_DIR`, `FREDO_LOCAL_BACKEND_PACKAGE_DIR`.
- **F-19 PASS.** `record.json` `manifestSha256` = `437c8b64…9ae44` equals the recomputed `Get-FileHash -Algorithm SHA256` of the installed `manifest.json`; one byte mutated in `manifest.json` → open rejects `{"code":"integrity_mismatch","detail":"…manifest.json changed since install: recorded manifestSha256 437c8b64…, found f5231d08…"}` before any window (no window, `LISTENERS=0`); with `manifestSha256` removed the app still lists (displayName `QA3504 Backend`) and reads its manifest, and the open produces `state=failed code=manifest_not_pinned detail=present` with the failed note (`codeText=manifest_not_pinned`), `PROCESSES=0 LISTENERS=0`; unit pin `the_manifest_pin_is_recorded_and_verified` green (refuses an absent pin).
- **F-20 PASS.** Grant `high-risk.local-backend` to `qa3504-addon-backend` → `installed-apps-declaration-pins.json` = `{"version":1,"pins":{"qa3504-addon-backend":"75f328dc…d2df"}}` equal to the recomputed SHA-256 of the live addon root's `fredo-app.json`; mutating one byte (Spec 3504→3505) → open rejects `{"code":"integrity_mismatch","detail":"qa3504-addon-backend's declaration changed since its pin was recorded: recorded 75f328dc…, found 18bc0119…"}`, no window/listener; revoke → `"pins": {}`; re-grant → re-pins the NEW bytes `18bc0119…`; open starts the backend on port 53812 (pid 26064). CONTROL: ungranted declaring folder app reads `consent_required`, never `manifest_not_pinned` (F-5).
- **F-21 PASS.** With the grant recorded, deleting `installed-apps-declaration-pins.json` then opening → `state=failed code=manifest_not_pinned detail=present`, failed note `codeText=manifest_not_pinned`, `PROCESSES=0 LISTENERS=0`; restoring the store then closing+reopening → `state=running port=54033`, `LISTENER pid=15212 local=127.0.0.1:54033`, `LISTENERS=1`. (A first re-open issued in parallel with the restore raced it and read the still-missing store — a drive-sequencing artifact, re-driven sequentially.)
- **F-22 PASS.** `installed_app_open` twice while the window exists: `PROCESSES=1` pid 2428, `LISTENERS=1` port 53364, mirror `mount=mxw5omj9-g1xb81` unchanged, port 53364, token present — one instance, no reload.
- **F-23 PASS.** `installed_app_close` → `PROCESSES=0 LISTENERS=0`; re-open → `PROCESSES=1` new pid 29520, mirror `mount=mxw5q9ko-8m6pfs`, `port=53427` (≠ 53364), `LISTENERS=1` on 53427.
- **F-24 PASS (close-by-command leg; title-bar button leg not drivable).** `installed_app_close { appId: 'qa3504-backend' }` → within the probe window `PROCESSES=0 LISTENERS=0`, and `-Action Http -Port 53364` → `HTTP=connect-failed detail=Unable to connect to the remote server`. No orphan. The window's own title-bar close button is not drivable with the committed tool set (no window-close lever; `tauri_manage_window` has no close action) — disclosed; the `Destroyed` hook that covers it is pinned by `the_destroyed_hook_stops_the_local_backend_on_the_built_window` (`window.rs:1402`) and its code is at `window.rs:485-487`.
- **F-25 PASS.** Disable with the app running → `PROCESSES=0 LISTENERS=0`; `installed_app_open` while disabled → rejects `{"code":"id_not_installed","field":"appId","detail":"\"qa3504-backend\" is turned off, so it cannot be opened"}`; `installed_app_enable` → `PROCESSES=0 LISTENERS=0` (starts nothing).
- **F-26 PASS.** `installed_app_remove` while running → `{"removed":true,…}`, `PROCESSES=0 LISTENERS=0`, `<install-root>/qa3504-backend/` gone (installed-apps holds only the other apps); a later open rejects `{"code":"id_not_installed","detail":"no published application with id qa3504-backend"}`.
- **F-27 PASS (discriminating route).** With the addon backend running (pid 17496, port 54451), the app's own exit path `quit_app` was invoked from `main` (the same `quit()` the tray Quit item dispatches): host log `installed-app backend stopped on exit app_id=qa3504-addon-backend`; `PROCESSES=0 LISTENERS=0` for `qa3504`; `fredo.exe` gone. Corroboration leg: `dev-env.ps1 -Action Down -EnvId spec3504` → `PROCESSES=0 LISTENERS=0` but it logged `Graceful stop left 3 process(es) after 5s -- hard-kill fallback (taskkill /PID <pid> /T /F)` — recorded as corroboration only. `stop_all_on_exit(app)` is pinned in `lib.rs:1538`.
- **F-28 PASS.** `qa3504-backend-badexit` (backend exits 1 immediately) + grant + open: the window OPENS; mirror `QA3504-CONFIG state=failed port=absent token=absent code=start_failed detail=present keys=code,detail,state … QA3504-NOTE present=true state=failed code=start_failed codeText=start_failed … text=This app's local backend could not start, so the app is open without it.`, `PASS F-28 failed-code-detail-present`, `PASS F-28 failed-note-code=start_failed`; `PROCESSES=0 LISTENERS=0`.
- **F-29 PASS.** `qa3504-backend-hang` + grant + open: the open invoke returned `opened` at **8301 ms** after invocation (t0→t1 in-page `performance.now()`, ≤ 8000 ms + 301 ms slack, inside the bootstrap's 10 s watchdog); mirror `state=failed code=start_failed detail=present` + failed note; the hung child killed and reaped (`PROCESSES=0 LISTENERS=0`); the app is open.
- **F-30 PASS.** Revoke consent while open and running (port 53427, pid 29520): `PROCESSES=0 LISTENERS=0`; the live window reloaded (mount `mxw5q9ko-8m6pfs` → `mxw5qiz0-lqyyef`) into `state=consent_required` with the consent note; a later open without a grant → `consent_required`, `PROCESSES=0`; fresh grant + close + open → `state=running port=53738` (new port, pid 23660).
- **F-31 PASS.** Settings → Third-party apps → `installed-apps-consent-revoke[data-app-id="qa3504-backend"][data-capability="high-risk.local-backend"]` activated with the app running: the same DOM slot flips to `installed-apps-consent-grant` (visible `Allow`, aria-label `Allow QA3504 Backend to run its own local backend program on your computer`), chip `Not allowed`, `data-consent-state="not-allowed"`, status line `data-status-source="capability"` reading the capability `blockedNote` verbatim (`Fredo does not start this application's local backend until you allow the local backend for this application.`); host-side stop followed (`PROCESSES=0 LISTENERS=0`) and the live window reloaded (new mount `mxw624uf-tb36oy`) into `consent_required`. Bounding box: y 1703 and height 32 unchanged, right edge 1049 unchanged, width 61.16 → 52.58 (label `Revoke`→`Allow`); no row/pane reflow observed. Focus-after-swap was not separately re-read (disclosed).
- **F-32 PASS (structural).** `CapabilityId::ALL` = ordered five `[data.tables, high-risk.database-query, high-risk.database-reset, high-risk.process-spawn, high-risk.local-backend]` (`authority.rs:106-111`); `is_high_risk(HighRiskLocalBackend)` true; `CapabilityRefusalCode::ALL` six (`authority.rs:205`, `len == 6` assertion); `InstalledAppRefusalCode` 22; guard `the_capability_id_set_is_the_five_and_the_host_only_set_is_one` green with sixth-id / second-host-only reddening controls.
- **F-33 PASS (structural).** `capabilities/installed-app-commands.json` quoted verbatim (one permission `allow-installed-app-invoke`, `windows: ["installed-*"]`, no `core:*`, no `webviews`); HISTORICAL #3504 reading — SUPERSEDED by Spec #3563: the "`capabilities/` holds the same five files" count named here was the #3504 world; the #3383 `overlay-commands.json` file and its window class are RETIRED, so `capabilities/` holds FOUR files today (read F-33's EXPECTED above); `COMMAND_MANIFEST` has 0 hits for `local_backend` / `installed_app_backend`; `permissions/app/default.toml` carries only `allow-installed-app-invoke` (0 hits for `installed-app-backend` / `local_backend`); guard `the_local_backend_adds_no_command_no_capability_no_permission` + `exactly_one_capability_reaches_the_installed_tier` green with their reddening controls.
- **F-34 PASS (structural).** `HOST_ONLY_CAPABILITIES: [CapabilityId; 1] = [CapabilityId::HighRiskLocalBackend]` (`dispatch.rs:112`); every `CapabilityId::ALL` arm dispatched or host-only; `DISPATCH_TABLE` the unchanged 8-row ordered set (`dispatch.rs:91-100`); banned-action list unchanged; a synthetic second host-only arm reddens (guard control (b)).
- **F-35 PASS (structural).** `cargo test --lib --locked` (through `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'`; the `cargo nextest --version` check is sandbox-denied and the `-Verb test` runner substitution is disclosed): the five named guard tests + `exactly_one_capability_reaches_the_installed_tier` + `every_other_capability_matches_no_installed_label` all green; each carries the reddening controls of API Contracts §8 (quoted from `capability_guard.rs:1627-1989`). Result line quoted in the verdict.
- **F-36 PASS (structural).** `audit_folder_source_boundary` (`capability_guard.rs:1191`), `audit_installed_window_build` (`:1235`) and `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` (`:713`) unchanged and green.
- **F-37 PASS.** `docs/SECURITY.md` `### The declared local backend (Spec #3504)` (lines 256-274) states each clause (declaration + manifestVersion 4 + one route; per-app start-time consent; package-contained direct launch / no shell / no PATH / verify-before-launch; loopback-only + 122-bit per-instance bearer token + exact-port CSP with `INSTALLED_APP_CSP` unchanged; host-owned lifecycle one-instance/no-orphan; the honest disclosure `runs as the user, with the user's own OS privileges, and there is no OS sandbox`; the pin + precondition met at line 247); every quoted sentence corroborated true by the live rows.
- **F-38 PASS.** Re-cuts are rewrites: `SECURITY.md:226`(4) rewritten (file-writing + integrity pin), `:236` rewritten (`The manifest is decoded as data, and one declared field names a program Fredo launches`), `ARCHITECTURE.md:1648`/`:1657` rewritten (five ids), `:1594` retained + clause added; executed search (4 files examined, 0 excluded): `No backend action of its own` 0, `the vocabulary is the closed four ids` 0, `holds **no file-writing capability**` 0, `no field is interpreted as an executable path` 0; CONTROL retained sentences found (SECURITY.md:245, :231, :253, ARCHITECTURE.md:1594).
- **F-39 PASS.** `docs/authoring-applications.md`: §1.1 `manifestVersion` table accepts `1`, `2`, `3` or `4` (line 196); §3.2 (518-639) states the `entry` rules, the four env vars `FREDO_LOCAL_BACKEND_PORT`/`_TOKEN`/`_DATA_DIR`/`_PACKAGE_DIR` (590-593), `Authorization: Bearer <token>`, the CORS origin `http://fredoapp.localhost` (597), the `__fredo-config.backend` states table (610-611), the `LocalBackendRefusalCode` closed set, the lifecycle, the limits incl. `no OS sandbox` (630); §7 names the reused codes and the backend state/refusal vocabulary (872-914); §1.6 states the folder declaration is pinned at consent grant (296).
- **F-40 PASS.** `docs/ARCHITECTURE.md`: module map lists `local_backend.rs` (294); `manifest.rs` notes manifestVersion 4 (273); `scheme.rs` per-document CSP (287); `dispatch.rs` HOST_ONLY_CAPABILITIES (293); "A third-party app reaches exactly one capability." retained at 1594 with the clause; "The manifest pin and the declared local backend (Spec #3504)" at 1640; the folder trust premise re-cut at 1648; "the vocabulary is the closed five ids" at 1657. `docs/FAQ.md` is RETAINED — `git diff origin/main HEAD --stat -- docs/FAQ.md` empty.
- **F-41 PASS.** Settings → Third-party apps `installed-apps-consent-row[data-app-id="qa3504-backend"]`: capability line `data-capability="high-risk.local-backend"` `data-capability-class="high-risk"`, tag `Extra permission`, consequence sentence VERBATIM (4 clauses incl. `there is no OS sandbox`), mono id `high-risk.local-backend`, chip `Not allowed`, `LuShieldOff` icon (`aria-hidden="true"`), status line `installed-apps-consent-status` (`role="status"` `aria-live="polite"`) `data-status-source="capability"` rendering the capability `blockedNote` VERBATIM, control `installed-apps-consent-grant` aria-label `Allow QA3504 Backend to run its own local backend program on your computer`, visible `Allow`. After Allow: same slot `installed-apps-consent-revoke` aria-label `Revoke permission for QA3504 Backend to run its own local backend program on your computer`, chip `Allowed`, `LuShieldCheck` icon (`color rgb(16,185,129)`), status `data-status-source="capability"` rendering the capability `grantedNote` VERBATIM, `data-consent-state="allowed"`. NO-NOTE CONTROL `qa3504-note-control` (`high-risk.database-query`): status `data-status-source="shared"` reading `The application's requests for this are refused until you allow it.` before Allow and `The application can use this from its next request. No restart needed.` after Allow, byte-identically; the other rows unchanged. Screenshots `e2e/f-41-before-allow.png`, `e2e/f-41-after-allow.png`.
- **F-42 PASS.** `capabilityRefusals.ts:25-33` rule 1 permits `sandbox` ONLY in `no OS sandbox`; executed search: `sandbox` 4 hits — 3 in the rule's own comment (lines 28-30) + 1 the negative disclosure in the consequence (line 140); `verified`/`signed`/`publisher`/`trusted author`/`safe`/`secure`/`read-only` each hit only the rule comment line (27-28), never a copy string; the two new notes carry none; disclosure present.
- **F-43 PASS.** `types.ts` `CAPABILITY_IDS` = ordered five with `'high-risk.local-backend'` appended (292-298); `CAPABILITY_REFUSAL_CODES` six (391-398); `HighRiskCapabilityId` derives by prefix; `CAPABILITY_CONSENT_COPY: Record<HighRiskCapabilityId, CapabilityConsentCopy>`; `CapabilityConsentCopy` has optional `grantedNote?`/`blockedNote?` (101, 108); `InstalledAppsSettings.tsx` computes `capabilityNote = allowed ? copy.grantedNote : copy.blockedNote` then `statusLine = capabilityNote ?? (allowed ? CONSENT_ENABLED_LINE : CONSENT_BLOCKED_LINE)` (1739-1748) in the status-line slot carrying `data-testid="installed-apps-consent-status"` + `data-status-source` (1810-1811). `pnpm --filter @fredo/ui build` → `EXITCODE=0`; `pnpm --filter @fredo/ui test:run` → `EXITCODE=0` (InstalledAppsSettings.test.tsx 73 tests passed).
- **F-44 PASS.** Controls read the baseline (F-3); installed tier reaches one command (`installed_app_invoke`); `DISPATCH_TABLE` 8 rows; the in-build/main document is served outside the installed-apps scheme handler (no `__fredo-config` block in the main DOM snapshot S-1; the `backend` key is inserted only by `installed_apps::scheme::config_json`); `INSTALLED_APP_CSP` byte-identical; `tauri.conf.json` unmodified.
- **F-45 PASS.** Installed tier command set = `installed_app_invoke` (`capabilities/installed-app-commands.json` quoted byte-identical, no `core:*`, no shell/fs grant); `COMMAND_MANIFEST` and `permissions/app/default.toml` gain nothing (0 hits); the data marker lands at `<env-root>/data/installed-apps-backend-data/qa3504-backend/qa3504-backend-marker.txt` and nowhere else.
- **F-46 PASS.** Both arms exercised in the same round (F-19 package `manifestSha256` verified; F-20 folder declaration pin recorded/verified); `docs/SECURITY.md:245`'s rule verbatim; docs state the precondition is met in this change (`:247`).
- **A11Y-FOCUS PASS (programmatic focus disclosed).** With `tauri_webview_interact action="focus"` on `installed-apps-consent-revoke[data-app-id="qa3504-backend"]` and on `installed-apps-consent-grant[data-app-id="qa3504-addon-backend"]`, the computed focus indicator on the control is `--focus-ring-color` = `color-mix(in srgb, #00d1d1 55%, #0c1117 45%)` in light-default (= `--accent-strong`) and `color-mix(in srgb, #00d1d1 55%, #e5e7eb 45%)` in dark (= `--accent-strong`); never `#a1a1aa`. CSSOM: the button recipe declares `--focus-ring-color: var(--chakra-colors-accent\.focus-ring)` and `.css-…:is(:focus-visible, [data-focus-visible]) { outline-color: var(--focus-ring-color); … }`; `:focus-visible` was false under the driver's programmatic focus after pointer interaction (no painted outline observed; `:focus-visible`/`[data-focus-visible]` is the paint condition). Screenshots `e2e/f-41-pin-dark.png`.
- **A11Y-REDUCED-MOTION FAIL.** EXPECTED: the loaded CSSOM carries a `@media (prefers-reduced-motion: reduce)` suppression for the Button loading indicator, OR ST-6 carries a committed static/unit pin asserting it. ACTUAL: the loaded CSSOM carries 19 `@media (prefers-reduced-motion: reduce)` rules and NONE matches the consent Button (`chakra-button css-o8949b`) or the spinner classes (`css-12cnqke` / `css-1pjn8cc`); the Button's computed `transition` is `background-color 0.2s, border-color 0.2s, color 0.2s, fill 0.2s, stroke 0.2s, opacity 0.2s, box-shadow 0.2s, translate 0.2s, transform 0.2s` (no reduce override); `InstalledAppsSettings.tsx` has `_motionReduce` only on the Skeleton (901) and two unrelated controls (949/966), not on the consent Button (1826-1851); `InstalledAppsSettings.test.tsx` and `capability_guard.rs` carry no reduced-motion assertion (searches: 0). REPRO: open Settings → Third-party apps; enumerate `document.styleSheets` rules under `@media (prefers-reduced-motion: reduce)`; inspect the consent Button's classes and computed transition.
- **A11Y-TARGET-SIZE PASS.** `installed-apps-consent-grant` measured 52.58 × 32 CSS px (minH/minW 24px); `installed-apps-consent-revoke` measured 61.16 × 32 CSS px — both ≥ 24×24. CONTROL (decorative, must not fail): the `LuShieldOff`/`LuShieldCheck` icon `svg` at `height="1em"` (~12px) with `aria-hidden="true"`, and the `Extra permission` tag text (12px) — non-interactive.
- **[pin] Honest Reach Row — PASS on the named traits, with the `md` radius literal ROUTED as a plan defect.** Measured on `installed-apps-consent-row[data-app-id="qa3504-backend"]` in light-default and dark: row padding-top/bottom 12px; inner flex stack gap 8px; divider border-bottom 1px (`rgb(69,69,69)` light / `rgb(43,52,64)` dark = `border.subtle`); chip `border-radius: 9999px` (full) + 1px `border.subtle` + `color-mix(success 12%)` tint when Allowed; consequence 14px `rgb(204,204,204)`/`rgb(229,231,235)` (`fg.default`); class tag 12px / 600 / uppercase / letter-spacing 0.48px (0.04em); capability id 12px `"JetBrains Mono", "Fira Mono"…` (`fg.muted`); state is a text chip (`Allowed`/`Not allowed`) + `aria-hidden` icon; the control swaps in the same DOM slot; no animation authored (`getComputedStyle` animationName none). Control radius: the owning prop `borderRadius="md"` is present (`InstalledAppsSettings.tsx:1830`) and the computed `border-radius` is **6px** = `var(--chakra-radii-md)` (Chakra v3 `md` = 0.375rem), NOT the framework stock 4px — the design record's `(8px)` mis-resolves Chakra's `md` token. The row's `fails if` names "not 8px"; the named trait (its own `borderRadius="md"` prop, not the stock 4px) holds, so the trait is scored PASS and the `8px` literal is routed as a plan-literal defect (G-476/G-661; re-cut the clause or own `lg`=8px).
- **F-51 PASS.** `no OS sandbox` present in both docs: `docs/SECURITY.md:274` ("The backend runs as the user, with the user's own OS privileges, and there is **no OS sandbox**") and `docs/authoring-applications.md:382`/`:630` ("runs as the user, with the user's own OS privileges, and there is no OS sandbox").
- **F-52 PASS.** `docs/SECURITY.md:260` states `capabilities.localBackend` declares `high-risk.local-backend` as its ONE declaration route and that listing it in `capabilities.highRisk` is refused `manifest_invalid_field`; manifestVersion 4 gate stated (`:260`, authoring `:543-545`).
- **F-53 PASS.** `docs/SECURITY.md:266` and `docs/ARCHITECTURE.md:1614` state `INSTALLED_APP_CSP` stays byte-identical for every other document and only the declaring app's own document adds its exact port `http://127.0.0.1:<port>`, never `:*`, never a second origin.
- **F-54 PASS.** `docs/SECURITY.md:247` names both arms — package `manifestSha256` in `record.json` verified before the manifest is read; folder declaration pinned at consent grant in `installed-apps-declaration-pins.json` — and states the precondition is met in this change.
- **F-55 PASS.** Retained sentences quoted and present: `SECURITY.md:245` `The precondition any file-writing capability must meet.`; `:231` `One command, declared capabilities, per-app consent.`; `:253` `The declared surface is the ceiling.`; `ARCHITECTURE.md:1594` `A third-party app reaches exactly one capability.` (+ clause); authoring §1.6 folder clauses present; `docs/FAQ.md` unmodified (`git diff origin/main HEAD --stat -- docs/FAQ.md` empty).
- **F-56 PASS.** Executed search over `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`, `docs/FAQ.md` (EXAMINED=4, EXCLUDED=0): all four old sentences 0 hits (TOTAL_HITS=0); CONTROL finds the retained sentences (9 hits incl. the four retained sentences).

---

## Testing round 2 (spec/3504 @ 92a563d286f98f1a6793d449bfd0ea3ef4632ca2) — rework re-test results

> Rework re-test on the round-1 FAIL (AC4 / `A11Y-REDUCED-MOTION`) plus a regression sweep of the fixed surface.
> Tree delta `git diff f82d8ac 92a563d2 --stat` = 9 files: `InstalledAppsSettings.tsx` (+3: Spinner import, `_motionReduce`, `spinner=`),
> `InstalledAppsSettings.test.tsx` (+67: the pin), and 7 suite/fixture files — **no Rust source changed** (the #3504 Rust pins
> of round 1 carry on byte-identical source; F-16, F-32..F-36 disclosed as unchanged).
> First-green: generator via `bun … --out .opencode/tmp/3504/fixtures --verify` → `RESULT: OK (9 packages, 2 addon folders staged …)`;
> `EXE mode=ok sha256=03a4d776…7e8f`, `exit_early dd4bc026…86b8`, `never_listen 4bdbcac9…80de`;
> `ADDON_ROOT app=qa3504-addon-backend … entry=…\addon-root\qa3504-addon-backend\backend\server.exe`;
> probe `-Action SelfTest` → `SELFTEST=pass pid=25028 port=56464 local=127.0.0.1`, `EXITCODE=0`.

- **A11Y-REDUCED-MOTION PASS (was the round-1 FAIL).** Both arms observed:
  - **(i) loaded CSSOM (re-drive on the reworked build).** The consent Button's own class `css-h8y5j` is matched by a `@media (prefers-reduced-motion: reduce)` rule: `.css-h8y5j { transition: none; animation: auto ease 0s 1 normal none running none; }`. The loading state was captured in ONE in-page script at 30 ms after a Settings Revoke click (the button is `disabled` while busy): the rendered spinner is `SPAN.chakra-spinner.css-c8ko0k` with base-state `computedAnimationName: spin`, `computedAnimationDuration: 0.5s`, and its class is matched by a `@media (prefers-reduced-motion: reduce)` rule: `.css-c8ko0k { transition: none; animation: auto ease 0s 1 normal none running none; }` (animation: none). Source: `InstalledAppsSettings.tsx:1848` `_motionReduce={{ transition: 'none', animation: 'none' }}` on the Button and `:1849` `spinner={<Spinner size="inherit" borderWidth="0.125em" color="inherit" _motionReduce={{ transition: 'none', animation: 'none' }} />}`; `Spinner` imported at `:118`. (`matchMedia('(prefers-reduced-motion: reduce)').matches` is `false` — OS preference off; the live flip is undrivable — the rules are in the loaded CSSOM and match the classes.)
  - **(ii) committed unit pin.** `InstalledAppsSettings.test.tsx` → `#3504 ST-6 — the consent Button and its loading Spinner carry the reduced-motion suppression` → `the consent Button and its loading Spinner carry the reduced-motion suppression (_motionReduce transition+animation none)`: **1 passed / 73 skipped, `EXITCODE=0`** (`-t reduced-motion --reporter=verbose`). The pin asserts `INSTALLED_APPS_SOURCE.match(/_motionReduce=\{\{ transition: 'none', animation: 'none' \}\}/g)` has length **2** and both live inside the consent Button block, the spinner literal string, a non-vacuity control (a synthetic unsuppressed Button yields 0), and the carrier's total `_motionReduce=` count is 5 (3 shipped + 2 new). File run: 74 tests passed.
- **[pin] Honest Reach Row PASS (re-cut literal re-measured).** On `installed-apps-consent-row[data-app-id="qa3504-backend"]` in dark and light-default: control `borderRadius="md"` present (`InstalledAppsSettings.tsx:1831`) and computed `border-radius` **6px** = `var(--chakra-radii-md)` = `0.375rem`, not the stock 4px; row padding-top/bottom 12px; inner flex gap 8px; divider 1px (`rgb(43,52,64)` dark / `rgb(213,218,221)` light); chip `border-radius: 9999px` (full) + 1px border + `color-mix(srgb 0.0627 0.7255 0.5059 / 0.12)` tint when Allowed; consequence 14px (`rgb(229,231,235)` dark / `rgb(12,17,23)` light, `fg.default`); class tag 12px / 600 / uppercase / 0.48px; capability id 12px `"JetBrains Mono", "Fira Mono"…` `fg.muted` (`rgb(156,163,175)` / `rgb(95,107,122)`); text chip `Not allowed` (icon `rgb(156,163,175)`, `aria-hidden`) / `Allowed` (icon `rgb(16,185,129)`); control swaps in the same DOM slot; no animation authored.
- **QA fixture mirror placement PASS (routed defect 2 fixed).** Child UIA read after opening `qa3504-backend`: the mirror text node is `138,161,822x210 offscreen=0` (round 1: `offscreen=1`, y=-35); the native child capture is **35034 bytes** and shows the full mirror text (round 1: 3497 bytes blank). The consent-required note sits 74px above the viewport top after the bootstrap's `root.focus()` scrolls the 100dvh fixture root to the top — the note is rendered in the DOM with its role/attributes/text (UIA carries it; disclosed).
- **Regression sweep of the fixed surface (all PASS).** S-1 main DOM snapshot (72 elements); S-2 console clean (no `Error:`/`Uncaught`/`Maximum update depth exceeded`; only INFO/DEBUG lines); S-3/S-4 Settings pane; S-5 screenshots (`e2e/r2-row-before-allow-dark.png`, `e2e/r2-row-after-allow-dark.png`, `e2e/r2-row-allowed-light.png`, `e2e/r2-child-capture.png`); S-8 close+reopen `qa3504-backend` → `QA3504-MIRROR … mount=mxw88pp2-ebyc4r QA3504-CONFIG state=running port=56650 token=present … PASS F-1 running-no-note … PASS F-6 … PASS F-7 …` (offscreen=0), `LISTENER pid=27224 local=127.0.0.1:56650`, `LISTENERS=1`; S-9 `qa3504-control` → `QA3504-CONFIG state=absent … keys=none global=absent … PASS F-3 control-no-backend-key PASS F-3 control-no-note`, `PROCESSES=0`. F-31/F-41: Settings Revoke → same slot flips to `installed-apps-consent-grant`, chip `Not allowed`, `data-status-source="capability"` + blockedNote verbatim, `data-consent-state="not-allowed"`, host-side stop (`PROCESSES=0 LISTENERS=0`) and live window reload (mount `mxw834cu-6evtsx` → `mxw84rui-9hcz1x`) into `consent_required`; Settings Allow → `installed-apps-consent-revoke`, chip `Allowed`, grantedNote verbatim, `allowed`; `qa3504-note-control`: `data-status-source="shared"`, `The application's requests for this are refused until you allow it.` → after grant `The application can use this from its next request. No restart needed.` (revoked after). A11Y-FOCUS: `--focus-ring-color` = `--accent-strong` in dark (`color-mix(in srgb, #00d1d1 55%, #e5e7eb 45%)`) and light-default (`color-mix(in srgb, #00d1d1 55%, #0c1117 45%)`), not `#a1a1aa` (`:focus-visible` false under programmatic focus, disclosed). A11Y-TARGET-SIZE: grant 52.58 × 32, revoke 61.16 × 32 (minH/minW 24px); decorative control: `aria-hidden` icon at 1em, tag text 12px. Gates: `pnpm --filter @fredo/ui build` → `EXITCODE=0`; `pnpm --filter @fredo/ui test:run` → `EXITCODE=0` (InstalledAppsSettings.test.tsx 74 tests); targeted pin run → `EXITCODE=0`. R-17: after the last close `PROCESSES=0 LISTENERS=0`.

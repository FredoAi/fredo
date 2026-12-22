# installed-apps-host — Smoke Tests

App-boots + core-path sanity for the third-party app opened as a Fredo app with the companion usable
in it (#3502). Run in the isolated DEV instance on the spec tip.

## Prerequisites

- `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3502 -EnvId <id> -EnvSlot <n>`
  reports ready (never `-Action Restart`, G-328). After `align-root`.
- `tauri_driver_session start` connected at the env's MCP port (a decimal-string `appIdentifier`).
- Screenshot dir: `.opencode/tmp/3502/e2e/`.
- `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` run once (valid package
  `qa3147-valid`; see `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json`).
- A fresh isolated boot can take 3–5 min before first paint (G-386) — wait it out; do not call it a wedge.

## Cases

- [x] **S-1 — App window renders.** `tauri_webview_dom_snapshot(type="structure")` on `main` returns a
  non-empty `<body>`.
- [x] **S-2 — No console errors.** `tauri_read_logs(source="console", lines=50)` before and after the
  core path shows no `Error:`, `Uncaught`, `Maximum update depth exceeded`.
- [x] **S-3 — Feature surface reachable.** Install + acknowledge `qa3147-valid`, then open it from the
  launcher (or `installed_app_open { appId: "qa3147-valid" }`): `tauri_manage_window action="list"`
  shows `installed-qa3147-valid`; execute_js in that webview returns a non-empty
  `[data-testid="installed-app-host"]` root containing one `<iframe data-testid="installed-app-frame">`
  whose `src` is the app's `fredoapp` URL; the host log carries a current-boot `fredoapp` serve line.
  - EXPECT: host root + one full-viewport frame + serve line; no `installed-app-host-unknown`.
- [x] **S-4 — The companion hosts in the window, ON-SCREEN.** *(RE-CUT by Fix Plan round 2 — re-driven
  after ST-2-FIX-1 with the native instruments; the host-window JS channel is a named limitation.)*
  With the companion seated in `main`, activate the launcher's
  `[data-testid="launcher-installed-app-send-over"][data-app-id="qa3147-valid"]`: read the host window
  with the native instruments — `window-a11y.ps1 -TitleLike "QA3147"` (the companion nodes and their
  bounds) and `.opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Capture` (the
  avatar painted over the framed fixture); read `main`'s DOM (away state) and
  `tauri_manage_window action="list"`.
  - EXPECT: one companion in the host window (`[data-testid="fredo-companion-surface"]` /
    `.fredo-companion-avatar` nodes present in the a11y tree) and its avatar (80×80) and composer bounds
    lie INSIDE the host window content rect with `offscreen=0` (the round-1 defect was
    `2086,1206,80x80 offscreen=1` — ST-2-FIX-1 clamps the arrival into the destination window); the
    native capture shows the avatar over the framed third-party app; none in `main`; no
    `companion-overlay` window; no console error on `main`.
  - NAMED LIMITATION: the host-window DOM/JS read (`execute_js` / `dom_snapshot`) times out against the
    healthy `installed-*` child window (child-window JS channel boundary), so the host-window leg is
    taken with the native a11y tree + capture; the `main` away-state read is a `main` DOM read.
- [x] **S-5 — The unknown-id fallback renders.** In the `installed-qa3147-valid` webview execute_js
  `location.replace("index.html?view=installed-app&id=BAD%20ID")`, wait for the reload:
  `[data-testid="installed-app-host-unknown"]` renders with the two bound sentences, no iframe and no
  button. Then close and reopen the app to restore the host root.
  - EXPECT: fallback card renders, no iframe, copy exact; no console error.
- [x] **S-6 — Screenshot captured.** `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3502/e2e/smoke.jpeg")` succeeds and shows the rendered host window (the
  third-party app framed, not blank).
- [x] **S-7 — Both build gates green.** `pnpm --filter @fredo/ui build` => `EXITCODE=0`;
  `cargo check --locked` (from `apps/tauri/src-tauri`) => `EXITCODE=0` with zero `warning:` lines. Use
  `run-exitcode.ps1`.
- [x] **S-8 — Both unit suites green.** `cargo test --lib --locked` (from `apps/tauri/src-tauri`) and
  `pnpm --filter @fredo/ui test:run` => `EXITCODE=0` (via `run-exitcode.ps1`).

## Expected outcome

S-1..S-8 all PASS on the spec tip. A failing S-3 blocks the whole AC-1 live group; a failing S-7 or
S-8 blocks the guard rows (AC-3). Record the failing step and mark the dependent rows `UNVERIFIED
(blocked by S-n)`.

---

## Round 1 results — tester, 2026-12-21 (tip `aacc0155c61e8feeb8b563553cfcc0fe021da19c`)

- S-1 PASS — `tauri_webview_dom_snapshot(type="structure")` on `main` returned a non-empty body (72 indexed elements, `ref=e0..e71`); the earlier `window.__MCP__.resolveAll` bridge defect did not reproduce this round.
- S-2 PASS with a boot-race observation — `tauri_read_logs(source="console")` on main shows one boot-time `[application-data] application_data_declare failed … engine not ready` (PostgreSQL pool not installed yet at 23:56:26; PG ready 23:56:26.59) and no `Error:`/`Uncaught`/CSP refusal after boot; the host log carries the same boot-time ERROR/WARN burst at 23:56:15–25 before the PG ready line. Not feature-caused.
- S-3 PASS — `qa3147-valid` installed + acknowledged, `installed_app_open` → `"opened"`; window list `installed-qa3147-valid` / `QA3147 Valid` / `index.html?view=installed-app&id=qa3147-valid`; a11y shows the host Document `Fredo` containing the framed Document `QA3147 Valid` and the fixture Text; host log `fredoapp://localhost/qa3147-valid/` 200; capture shows the fixture UI; zero unknown nodes. Frame `title` is the raw id `qa3147-valid` at open (see F-1 FAIL).
- S-4 FAIL — the companion mounts in the host window (a11y nodes present) and main is in the away state with no overlay window, but the avatar/composer are positioned OFF-SCREEN (F-6 FAIL: avatar bounds 2086,1206 in a 916×639 window; capture shows no avatar).
- S-5 PASS (substitution disclosed) — the fallback route rendered in `main` (`?view=installed-app&id=BAD%20ID` and `id=`) shows the exact copy, no iframe, no button; the host-window reload lever is unreachable (child-window JS channel).
- S-6 PASS — native captures saved under `.opencode/tmp/3502/e2e/` (`f1-host.png`, `f6-companion-host-2.png`, `f17-before-theme.png`, `f17-after-theme.png`, `f20-companion-app-wireframe.png`, `f4-fallback-mainroute.png`, `f29-foreign-frame.png`).
- S-7 PASS — `pnpm --filter @fredo/ui build` → `EXITCODE=0` (tsc + vite build, 2864 modules); `cargo-isolated.ps1 -Verb check` → `EXITCODE=0`, zero `warning:` lines (2m00s).
- S-8 PASS (UI + targeted cargo; full-suite caveat) — `pnpm --filter @fredo/ui test:run` → 368 files / 5737 tests passed; targeted 4 files / 56 tests passed. `cargo test --lib --locked` via `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'`: the full 2473-test run built (6m24s) and was still executing the companion-engine generation tests when the shell tool's 1800s background cap killed it (not a test failure, not a completed run). The named pins were then run with the same binary/target via cargo test filters: `capability_guard` 23 passed / 0 failed; `applications::installed_apps` 525 passed / 0 failed / 1 ignored; `companion_binding` 17 passed / 0 failed; `command_manifest` 2 passed / 0 failed; `infrastructure::app_window` 17 passed / 0 failed — 584 passed, 0 failed. Full-suite completion is a named limitation of this round.

---

## Round 2 results — tester, 2026-12-21 (tip `45c477b0d0dad358141a34c70cb64b12fd5aa3a1`)

- S-1 PASS — `tauri_webview_execute_js` on `main` returned a non-empty body (6466 chars) and the home route; `dom_snapshot` not needed.
- S-2 PASS with the boot-race observation — `tauri_read_logs(source="console")` on main clean after boot (no `Error:`/`Uncaught`/CSP refusal); the host log carries the same boot-time ERROR/WARN burst at 00:57:41 before the PostgreSQL ready line; no errors after boot.
- S-3 PASS — `qa3147-valid` opened (cold window, binding null): window `installed-qa3147-valid` / `QA3147 Valid` / `index.html?view=installed-app&id=qa3147-valid`; a11y shows the framed document; host log serve lines 00:59:01; capture shows the fixture UI. Frame `title` resolves `QA3147 Valid` (F-1 PASS).
- S-4 PASS (re-cut, was FAIL r1) — the companion hosts ON-SCREEN in `installed-qa3147-valid`: a11y avatar 854,577,80x80 offscreen=0 and composer 526,499,400x64 offscreen=0 inside the content rect 34,57,900x600; capture `e2e/r2-f6-companion-host.png` shows the avatar + composer over the fixture; none in `main`; no `companion-overlay` window; main console clean.
- S-5 PASS — same-route `main` render of the fallback (`BAD%20ID` + blank) shows the exact copy, no iframe, no button; host-window control close/open restored the host window.
- S-6 PASS — captures under `.opencode/tmp/3502/e2e/` (`r2-f1-host.png`, `r2-f6-companion-host.png`, `r2-f4-fallback-mainroute.png`, `r2-f17-before-theme.png`, `r2-f17-after-theme.png`, `r2-f20-companion-app-wireframe.png`, `r2-f20-turn-reply2.png`, `r2-f8-refusal.png`).
- S-7 PASS — `pnpm --filter @fredo/ui build` → `EXITCODE=0`; `cargo-isolated.ps1 -Verb check` → `EXITCODE=0`, zero `warning:` lines.
- S-8 PASS — `pnpm --filter @fredo/ui test:run` → 368 files / 5745 tests passed; targeted 6 files / 102 tests passed; filtered cargo pins: `capability_guard` 23, `applications::installed_apps` 525 (1 ignored), `companion_binding` 17, `command_manifest` 2, `infrastructure::app_window` 17 — 584 passed, 0 failed (the declared UI-only-round method; the full 2473-test suite was NOT attempted, per the round-2 brief/Fix Plan).

---

## Spec #3564 smoke — the host→frame eval-seam relay

Prerequisites: the round's isolated env for `spec/3564`; `tauri_driver_session start` at its MCP port;
fixture generator run once (`node .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs`);
screenshot dir `.opencode/tmp/3564/e2e/`.

- [ ] **S-9 — App window renders and frames the relay fixture.** Install + open `qa3564-relay`; a11y
  (`window-a11y.ps1 -TitleLike "QA3564" -NamesOnly`) shows the host document and the framed `QA3564 Relay`
  document with the four mirror Text nodes (`QA3564 Frame Only`, `QA3564-THEME ... events=0`, `QA3564-LOG
  steps=0 last=none source=none`, `QA3564-MARK note=none`); the host log carries a current-boot `fredoapp`
  serve line for `qa3564-relay`. EXPECT: host root + one full-viewport frame + the four mirror nodes + the
  serve line; no `installed-app-host-unknown`.

- [ ] **S-10 — No console errors on the theme change.** `tauri_read_logs(source="console", lines=50)` on
  `main` before and after a theme change with `qa3564-relay` open shows no `Error:`, `Uncaught`, or
  `__FREDO_HOST_RELAY__` / `__FREDO_APPLY_THEME__` exception.

- [ ] **S-11 — Theme change reaches the frame.** Change the theme preset in `main`; poll the a11y tree for
  the framed theme mirror: `--body-bg`/`colorScheme` take the pushed values and `events=1`; no new
  `fredoapp` serve line appears (no reload). EXPECT: the mirror updates live inside the framed document.

- [ ] **S-12 — Read leg answers.** With the companion hosted in the host window over `qa3564-relay`,
  send a REAL bound turn; the reply surface settles with a model reply (not the typed
  `beaconUnavailable`/`captureUnavailable` copy); `telemetry_spans` shows `installed.beacon.ingress`
  `reason='accepted'`, `kind='agent-snapshot'`, `payloadBytes` greater than 0, `nonceAgeMs` at least
  0, `session_id=''` and NO `appId` key (the raw accepted-ingress shape; quote the count) and
  `companion.injection` with `structuredLegSource='snapshot'`, `snapshotComponentCount=5`,
  `fellBackForAppId=''`, `screenshotBytes=0`. EXPECT: accepted ingress + injection snapshot leg.

- [ ] **S-13 — Act leg answers and the frame changes.** Install + open `qa3564-relay`; teleport the
  companion into the installed host window (the composer opens on arrival; the placement is minted
  from the window's own installed app id, ST-6); arm the lever (`qa3564-order-lever.json`), emit the
  selection on `llm-skill-call` + `llm-done` from `main`; the confirmation dialog renders in the HOST
  WINDOW — activate `[data-testid="fredo-order-confirmation-confirm"]` via
  `overlay-evidence.ps1 -Action Click -X x -Y y` at its `window-a11y.ps1 -TitleLike "QA3564"` bounds;
  after the confirm the frame mirror reads `QA3564-MARK note=alpha`, `QA3564-LOG steps=1
  last=relay.mark source=agent`; the host-window ticker settles on the Done sentence; the reply
  carries `outcomes` `[performed]` and `snapshotBound=24`; the `installed.beacon.ingress` accepted
  row reads `session_id=''`, NO `appId` key, `kind='agent-snapshot'`, `reason='accepted'`,
  `accepted=true`, `payloadBytes` greater than 0, `nonceAgeMs` at least 0. EXPECT: the step ran in
  the framed document.

- [ ] **S-14 — Build gates and pin suites green.** `pnpm --filter @fredo/ui build` -> `EXITCODE=0`;
  `cargo-isolated.ps1 -Verb check` -> `EXITCODE=0` with zero `warning:` lines;
  `pnpm --filter @fredo/ui test:run` -> `EXITCODE=0`; the targeted cargo filters
  (`applications::installed_apps`, `capability_guard`, `command_manifest`) -> 0 failed; the relay VM
  harness -> `RESULT: PASS`, `EXITCODE=0`. EXPECT: all green.

## Expected outcome (Spec #3564)

S-9..S-14 PASS on the spec tip. A failing S-9 blocks the whole AC-1/AC-2 live group; a failing S-14 blocks
the guard rows (AC-3). Record the failing step and mark the dependent rows `UNVERIFIED (blocked by S-n)`.

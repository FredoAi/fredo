# companion-overlay — smoke

> Standard boilerplate (`.opencode/tests/README.md` §Smoke boilerplate) adapted to this feature's
> surface: a Fredo-owned `companion-overlay` window drawn over an installed application's own
> `installed-<id>` window. Run these FIRST in any round touching the overlay, the companion
> binding, the window-label vocabulary or the Tauri capability set.
>
> Read base for every literal: `origin/main` tip `3aafcce` (the planning dispatch target). Anything
> this suite names that the plan has not landed yet is a sub-task DELIVERABLE, not a shipped fact —
> the owning sub-task is named in each functional row.
>
> The overlay's own DOM may be read with `tauri_webview_*` (`windowId="companion-overlay"`) because
> it loads FREDO's bundle. An `installed-<id>` window is NEVER driven that way (its document is the
> third-party origin) — that restraint is itself a row (F-21).

- [ ] **S-1: The app boots and `main` renders** — `tauri_webview_dom_snapshot(type="structure")` on
      `main` returns a non-empty `<body>`; a fresh isolated boot may take 3–5 minutes to first paint
      (a timeout on a booting webview is not a defect — wait it out and disclose).
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded` in `main` AND in every window opened for the
      round, read BEFORE and AFTER each drive.
- [ ] **S-3: The fixture exists** — an installed app is installed through the shipped path and opens
      its own window: `installed_app_open{appId}` and `tauri_manage_window action="list"` shows
      `installed-<id>`. Record the app id and the label; every functional row uses those exact
      literals.
- [ ] **S-4: The geometry instrument answers** — from `main`,
      `invoke('hosting_screen_rect', {hostingId:'installed-<id>'})` returns a rect with non-zero
      width and height, and `invoke('hosting_screen_rect', {hostingId:'no-such-window'})` returns
      `null` (the typed absence, never a guessed rectangle). **A `null` for a window that IS listed
      is a FAILED INSTRUMENT, not a product reading.**
- [ ] **S-5: The overlay window is absent before any arrival** — `tauri_manage_window action="list"`
      shows no `companion-overlay`; the capability file is not a window.
- [ ] **S-6: The binding is empty at boot** — `invoke('companion_binding_get')` → `{binding: null}`
      (an EXPLICIT null, never an absent key).
- [ ] **S-7: The transition channel is live** — after S-1..S-6, the log read works and is not empty:
      `SELECT timestamp, level, target, message FROM telemetry_logs ORDER BY id DESC LIMIT 5` via the
      `telemetry-query` skill returns rows, and `<env-root>/logs/dev-env-stdout.log`
      (`dev-env.ps1 -Action Logs`) carries matching timestamps. **If this read is empty the round
      cannot judge F-16** — record it as a failed instrument before any overlay conclusion.
- [ ] **S-8: A screenshot is captured** —
      `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")`
      succeeds, and a NATIVE capture of the target's region (`capture_native_screenshot`) succeeds —
      F-12/F-21 depend on the native channel.
- [ ] **S-9: The window-control harness resolves its subject** — run
      `powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action List`
      (exit 0, `CANDIDATES=<n>`, the target's window among the candidates) and then once with a
      deliberately wrong selector (`-Action List -TitleMatch "no-such-window-qa3383"`) which must
      exit **2** with `REASON=no-match`. **A harness that cannot resolve the target is a failed
      instrument for F-8/F-9/F-10/F-11/F-26 — find out now, not at F-8.** Record `TARGET_HWND`,
      `TARGET_TITLE` and both exit codes; `-DryRun` prints the resolved block without acting.
- [ ] **S-10: The evidence instrument's own self-test is green BEFORE any drive (#3389)** — run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File
      .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action SelfTest"` and read
      `EXITCODE=0` plus `SELFTEST: PASS (N controls passed)`. **Quote N**: 9 at the pre-#3389 tip, 11
      once BOTH new controls land — `CONTROL 10:` (judge) and `CONTROL 11:` (CR/LF/tab sanitiser);
      F-41 asserts both, and a reading of 10 means only one of them shipped. A red self-test is a failed
      INSTRUMENT, not a product reading — every F-36…F-48 leg is unrunnable until it is green. This is also the
      cheapest confirmation that the fixture parses under PowerShell 5.1 (its ASCII-only control 7 is
      part of the same run).

## #3465 extension — 80×80 / stacked box / clean composer quick paths

> Quick paths for Spec #3465's overlay geometry changes. Full matrix: `functional.md` F-50…F-52 and
> the re-cut F-1/F-3/F-5/F-7/F-27/F-33; regression R-22…R-24. Row ids **S-11…S-13 PROVISIONAL** at
> planning tip `4eaabe55` (G-549). **Verification policy: live** — the product's own report from
> `telemetry_logs` + a native Capture (the overlay's DOM is not injectable).

- [ ] **S-11: The resting overlay is the 96×96 floor with an 80×80 avatar.** Teleport to
      `installed-<id>` (the fixture, F-1); read the READY line (`width=`/`height=`/`rendered=`
      `avatar=`) in `telemetry_logs`. **Expected:** box 96×96 (not 96×116), `avatar=` 80×80 (not
      80×100), body transparent, no launcher/toast chrome in the Capture.
- [ ] **S-12: The composer opens as the clean stacked card below the avatar.** Open the composer on
      the overlay; read the RESIZED line + `regionControl=` + a Capture. **Expected:** box ≈416×174
      (stacked formula; record measured ±8 variance), `regionControl=false`, the Capture shows the
      clean input row (textarea + Send + Close) BELOW the avatar with no chip/badge/region toggle and
      no context row; the avatar's screen point did not jump.
- [ ] **S-13: `main` is not a teleport destination (overlay suite quick check).** Emit
      `companion-teleport {toWindow:'main', x, y}` while the overlay is shown/over a target; read the
      overlay window list, the binding and the captures. **Expected:** nothing moves — no arrival in
      `main`, the overlay unchanged, binding unchanged; a command-surface call
      `companion_binding_teleport {targetLabel:'main', …}` returns `{kind:'refused',
      reason:'homeDestination'}` leaving the binding intact.

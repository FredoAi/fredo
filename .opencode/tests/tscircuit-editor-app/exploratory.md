# tscircuit-editor-app — Exploratory Probes

> Unscripted edge and failure probes for the tscircuit editor app package (Spec #3505, Slice A). A
> confirmed finding **promotes** to `functional.md` as a new `F-` case (keep the origin note). Each
> probe is a prompt, not a script — record the command, the reading and the tree condition.

- [ ] **E-1: a broken `main.js` in a scratch addon root.** Copy `third-party-apps/tscircuit-editor/`
  into `.opencode/tmp/3505/scratch-addon/tscircuit-editor/` with a `main.js` that throws at import
  (or exports no `mount`), point `installed_apps_addon_folder_set` at the scratch root, and open it.
  Does the host render its own failure panel (`installed-app-failure`, `installed-app-failure-reason`)
  instead of a blank window, and does the failure stay contained to the child? Restore the addon
  folder to the repo's `third-party-apps/` afterwards. Any host crash, blank window with no failure
  panel, or leaked window is a finding.
- [ ] **E-2: a folder with no `capabilities` key vs a Slice-B-shaped manifest.** In a scratch copy,
  add `capabilities: { version: 1, localBackend: { entry: "backend/server.exe" } }` to
  `fredo-app.json` (no exe present). Does the addon scan report `entry_missing` at
  `capabilities.localBackend.entry` (the folder is invalid, not listed), rather than listing a
  declaring app that can never start? Record the refusal code and field.
- [ ] **E-3: a missing `main.js` or `index.html` in the folder.** Delete `main.js` in a scratch copy
  and re-run `installed_apps_list`. Is `tscircuit-editor` reported `entry_missing` and dropped from
  the list (never listed and then failing on open)? Record the reading.
- [ ] **E-4: the acknowledgement store across a removal + re-pointed folder.** Acknowledge
  `tscircuit-editor`, then remove the addon-folder pointer (or point it at an empty folder) and
  re-point it back; open without `acknowledge`. Does the recorded acknowledgement still hold for the
  folder-sourced id (the gate keys on the id)? Record the store and the open outcome.
- [ ] **E-5: a symlinked subfolder in the addon root.** Place a symlinked subfolder inside a scratch
  addon root pointing at the real package; `installed_apps_addon_folder_set` on the scratch root.
  Is the symlinked subfolder refused (`unsafe_path`) and never listed or served? Record.
- [ ] **E-6: the package's `editor/**` is never requested — double-check with a clean host log.** On
  a fresh boot, open the app once and grep the current-boot host log for `installed-app serve`
  lines: are there exactly the shell's lines (entry document, `main.js`, any shell asset) and zero
  `/editor/` lines? Repeat after a close + re-open; the same shape should appear (a fresh document).
- [ ] **E-7: theme switch while the shell is open — a live switch does not re-tint the open frame; a
  reopen takes the current theme.** With the shell open, switch the preset in `main` (light → dark)
  and capture the child before/after: the open frame does NOT re-tint (NAMED LIMITATION — the #3502
  framed model has no host→frame theme relay: `installed_apps_push_theme` evals
  `window.__FREDO_APPLY_THEME__(…)` into the top-level host-bundle webview, the function is defined
  only in the framed `fredoapp` document's bootstrap, and `docs/SECURITY.md:305` records "live theme
  push is a no-op" as the accepted interim degradation until **#3564**; #3502's own suite reconciles
  this). Then close and reopen the app (`installed_app_close` + `installed_app_open`): the reopened
  shell takes the current theme (the preset set in `main`), and the heading/note stay legible in
  both presets. Any hard colour that does not follow the token (structural read of `main.js`), a
  stale preset at open, or a reopen that does not take the current theme is a finding. If a live
  switch ever does re-tint the open frame, record it as an observation (the host→frame relay #3564
  landed) — the row's expected outcome is the shipped interim behaviour.
- [ ] **E-8: the no-backend note under a long window title / narrow window.** Resize the
  `installed-tscircuit-editor` window to its minimum width; capture and read the UIA tree. Does the
  note wrap without clipping or horizontal scroll, and does the panel stay centred (max-width 640px)?
  Expected-to-measure (G-659); quote the bounds.
- [ ] **E-9: the package document opened in a reachable context (if any route exists).** Probe
  whether the framed `fredoapp` document's computed styles can be read by any tester-held
  instrument (record the attempt and the timeout/refusal). If a route exists, record it as a
  candidate Toolsmith promotion; if not, the named limitation in F-18/F-19 stands.
- [ ] **E-10: a zip install of the same package.** If the built bundle is within the zip budgets,
  pack the package with the committed authoring kit (`packages/fredo-authoring/bin/fredo-app.mjs
  check` then `pack`), install it with `acknowledgement: "third-party-insecure-v1"`, and open it.
  Does the zip-installed app behave the same (shell + no-backend state, `origin: installed`)? Record
  the outcome and the budget reading.
- [ ] **E-11: double open / rapid close-reopen.** Call `installed_app_open` twice on the open app,
  then close and re-open quickly. Does the window list show exactly one `installed-tscircuit-editor`
  window, and does the re-open serve a fresh document? Record.
- [ ] **E-12: a corrupt acknowledgement store.** Write `{ not json` to
  `installed-apps-acknowledgements.json` and attempt an open without `acknowledge`. Does the store
  fail closed (`acknowledgement_required`, no window)? Control: restore the store and re-open.

## Slice B (Spec #3568) — exploratory probes

> Prompts, not scripts — record the command, the reading and the tree condition. A confirmed
> finding promotes to `functional.md` as a new `F-` case (keep the origin note). Pre-state as in
> `README.md`; the probe first-green leg (`-Action SelfTest`) before the first live probe.

- [ ] **E-13: what did the ST-4 probe actually read?** In the running editor window, read the posted
  `## Developer ST-4 — verification` comment and the shipped `installed_app_csp_for(Some(port))`
  string. Does the baseline `script-src 'self'` refuse the circuit-evaluation path? Is
  `'wasm-unsafe-eval'` needed (WASM `.wasm` assets)? Does any core path request an `/api` dynamic
  ESM module? Record the three readings and which F-36/F-37 branch they select. A reading that
  contradicts the branch the policy implements is a finding (the conditional row reddens).
- [ ] **E-14: an online-only family driven from an editor view.** Open the editor's account / AI /
  package-search view (SendInput click on the control located from the UIA bounds) and read the
  child capture + `backend-access.log`. Does the family answer 503 `offline_unavailable` (or the
  empty-list shape) with the editor staying usable, or does the editor block / show a
  working-looking result? Record the family line and the UI state.
- [ ] **E-15: rapid close-reopen orphan race.** With the backend running, `installed_app_close`
  immediately followed by `installed_app_open` (repeat 3×). Probe `-Action Processes`/`-Action
  Listeners` after each pair: is there exactly ONE `tscircuit-backend.exe` instance and one
  listener, on a fresh port? Any second instance or leaked port is a finding (F-29).
- [ ] **E-16: the `failed` state via the scratch addon stub — does the shell note read
  `backend.code`?** Build the D10 scratch copy with the exit-early stub, grant + open, read UIA +
  capture + host log. Does the host note carry `installed-app-backend-note-code = start_failed`, and
  does the package shell's own sentence name the failed start (never the consent sentence, never
  the retired absence sentence)? Record both texts.
- [ ] **E-17: a saved design survives a backend data-dir check across a fresh env.** Save a design
  (F-23), close, reopen in the SAME env: the design lists/loads (F-28/F-32). Then wipe ONLY
  `<env-root>/data/installed-apps-backend-data/tscircuit-editor/designs/` (scratch, after the row)
  and reopen: does the editor render its empty state without crashing? Record. (Do not wipe the
  consent store or the declaration pin.)
- [ ] **E-18: the fetch wrapper with a non-`/api` request.** In the child, a shipped view that
  requests a non-`/api` path (if any) — does the `window.fetch` wrapper pass it through unchanged
  and does the document `connect-src` refuse it (no external egress)? Read `backend-access.log`
  (`ACCESS_EXTERNAL` must stay 0) and the child console/UIA. Record.
- [ ] **E-19: editing `fredo-app.json` after the consent grant.** In a scratch addon copy (or the
  repo package — restore afterwards), change one byte of `fredo-app.json` after a grant and open.
  Does the open reject `integrity_mismatch` (the folder declaration pin) until revoke → grant?
  Record the code and restore the file. (G-275-style induction for the pin rule; the shipped
  behaviour is #3504's.)
- [ ] **E-20: a zip install of the Slice B package (if budgets allow).** Measure the package against
  4,096 entries / 256 MiB / 64 MiB per file (ST-1's `build-backend.ps1` size/entry count + ST-3's
  re-measure). If within budget, pack with `packages/fredo-authoring/bin/fredo-app.mjs` and install
  with `acknowledgement: "third-party-insecure-v1"`, then grant + open. Does the zip-installed app
  start its backend from the installed package and mount the editor? Record the outcome and the
  budget reading; the addon-folder route stays primary.
- [ ] **E-21: two declaring apps open at once — no cross-document leak.** Open `tscircuit-editor`
  (its backend running) and the local-backend fixture app `qa3504-backend` (committed generator
  `.opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs`). Read each child's
  state + each `backend-access.log`: does each document carry ITS OWN port/token, and does each
  access log show only its own backend's requests? Record. (The control app `qa3504-control` reads
  `keys=none` — F-35.)
- [ ] **E-22: the access log across a close + reopen.** Note the `backend-access.log` line count
  before close, close, reopen (fresh backend on a new port), read `-Action AccessLog` again. Does
  the log continue (append) or reset, and do the new lines name the new port's requests? Record the
  counts and the first/last lines (the log is the ST-1 probe receipt, never the token).

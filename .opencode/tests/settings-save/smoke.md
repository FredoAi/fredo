# settings-save — Smoke

> Short, standardized boot + core-path checks for the **Settings save/apply contract** (Spec #3487).
> Adapted from the boilerplate in `.opencode/tests/README.md`; S-6 .. S-9 are this feature's own
> quick paths. **Verification policy: live** — every row here drives the running artifact
> (rendered-webview receipts; no `telemetry_spans` leg — this feature ships no telemetry producer).
>
> **Row ids S-1 .. S-9 are PROVISIONAL (G-549):** new feature domain; ids reserved from a tail read
> at the spec tip `6ad9400`; re-read the folder tail before promoting. Full contract rows live in
> `functional.md` F-1 .. F-28.

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
      `<body>`.
  **Expected:** the document has children and the launcher surface is painted (a fresh isolated
  boot can take 3–5 minutes before first paint — `.opencode/skills/dev-environment`; an `about:blank`
  window or a `Request timeout after 2000ms` inside that window is BOOTING, not a defect).
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`, no
  `Uncaught`, no `Maximum update depth exceeded`.
  **Expected:** clean console on the launcher and after every Settings commit below.
  **Edge:** a pre-existing error unrelated to Settings is disclosed with its message — never
  attributed to this feature without a Settings-mounted repro.
- [ ] S-3: Settings surface reachable — open the launcher (`Ctrl+Space`, or the notch
      `div[role="button"][aria-label="Fredo launcher"]`), then **prove the tile before clicking**:
      `document.querySelectorAll('#fredo-launcher-grid [role="button"][aria-label="Settings"]').length`
      must be exactly **1** (`LauncherAppGrid.tsx:52-56`, `:93-104`). Click it.
  **Expected:** the Settings window `div[role="group"][aria-label="Settings"]` renders with its
  sidebar. **A tile count of 0 is a FAILED DRIVE, not a PASS.**
- [ ] S-4: Terminal and SQL Studio nav rows present —
      `settings-nav-terminal` and `settings-nav-database-client` exist under the Applications
      `Application settings` sub-list (`settings-app-settings-sublist`).
  **Expected:** both present with no click, no wait; `settings-nav-theming` is absent.
- [ ] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80,
      filePath=".opencode/tmp/3487/e2e/smoke.jpeg")` succeeds.
  **Expected:** the file is written; upload it with
  `rust-script .opencode/scripts/pipeline-state.rs --issue 3487 --agent tester --action upload-evidence --image <path>`
  and record the returned `user-attachments` URL.
- [ ] S-6: Terminal immediate-apply quick path — click `settings-nav-terminal`, activate
      `terminal-default-type-opencode` (focus first, then activate), read the feedback node and
      `terminal_default_cli`.
  **Expected:** `terminal-default-type-feedback` reads `Saved`; `terminal_default_cli` reads
  `opencode`; no Save footer or Save button in the section; console clean.
- [ ] S-7: SQL Studio immediate-apply quick path — click `settings-nav-database-client`, type
      `250` into `db-settings-default-row-limit`, blur, read the feedback node and
      `Fredo_dbclient_prefs`.
  **Expected:** `db-settings-default-row-limit-feedback` reads `Saved`; the document carries
  `defaultRowLimit: 250` with the other two fields intact; no Save footer or Save button; console
  clean.
- [ ] S-8: Failed-save quick path — on Terminal, set
      `window.__fredoForceFailSettingWrite = 'smoke failure probe'` via
      `tauri_webview_execute_js`, prove it landed with the probe call, activate a different
      session-type value; read `terminal-default-type-error`; delete the global, re-probe, commit
      again, re-read.
  **Expected:** the error node is `role="alert"` with text
  `Couldn't save this setting: smoke failure probe` and no `Saved`; after clearing the lever the
  next commit shows `Saved` and the error is gone; console clean.
  **Edge:** a probe that does not read the string is a FAILED DRIVE — `UNVERIFIED`, never PASS.
- [ ] S-9: Footer-absence quick path — on the current section (Terminal or SQL Studio) and on
      Companion, count `[data-testid*="save"], [data-testid*="footer"]` nodes and `button`s whose
      normalised text is exactly `Save`; run the probe control (append
      `<div data-testid="__probe-save-footer"><button>Save</button></div>`, require both counts to
      rise by 1, remove it).
  **Expected:** both counts 0 on each section; the probe moves both counts; console clean.

_Evidence convention: pass keeps `- [x]` + the observed value; fail leaves `- [ ]` with
expected-vs-actual; a row that cannot run is `UNVERIFIED` with a named blocker._

# Settings — Smoke

> Standardized boilerplate (from `.opencode/tests/README.md`) adapted to the shared Settings
> dialog shell (`ProfileSettingsModal`). Seeded at Issue #2864. Runs on a running Fredo desktop
> app; live policy — screenshot + console-clean at each step.

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`.
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-3: Settings surface reachable — the gear (`[aria-label="Settings"]`) opens the dialog; the sidebar nav renders the 9 surviving static sections (Companion / Appearance / Telemetry / Apps / Background capture / Database / Layout / Third-party apps / Credits) and no `Fredo Setup` item (`plugin-setup` retired by #3468).
- [ ] S-4: Companion section accessible — Settings → Companion renders the visibility toggle + auto-return input + Teleport tip (or the not-ready wizard); no orphan section.
- [ ] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/2864/e2e/smoke.jpeg")` succeeds.
- [ ] S-6: Theme re-tint quick path — switch dark↔light with the dialog open; the chrome + Companion panel re-tint with no stale color; screenshot succeeds; console clean.

### #2864 testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

- **S-1 PASS.** Non-empty DOM (125 indexed elements, `body.theme-classic` → `#root`).
- **S-2 PASS.** Console error-level empty of product errors (one tester-introduced transient-probe `TypeError` at `:77` from a timed-out async execute_js — not a product error); no `Uncaught`/`Maximum update depth exceeded`.
- **S-3 PASS (historical #2864 record — the nav set is now the 9 static sections with no `Fredo Setup`; retired by #3468).** The gear opens the dialog; sidebar nav renders (Companion / Appearance / Fredo Setup / Telemetry + `FEATURES` group).
- **S-4 PASS.** Companion renders the ready controls or the not-ready wizard — no orphan section.
- **S-5 PASS.** Screenshots captured (`tester-*.png`, uploaded).
- **S-6 PASS.** dark↔light re-tint with the dialog open; no stale color; console clean.

## #2865 extension — wizard-in-dialog smoke

- [ ] S-7: Gate quick path — with the backend not ready, open Settings → Companion; the dialog
      renders the wizard ONLY (no toggle/tip/auto-return) in dark `classic` AND light
      `light-default`; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

- [ ] S-8: Sibling quick path — with the wizard open, switch to Appearance and back; both sections
      render correctly in the same dialog with no orphan section/crash; screenshot succeeds. (The
      former `Fredo Setup` sibling was retired by #3468.)

- [ ] S-9: Visual artifacts + gates — `.opencode/tmp/2865/visual-eval-before.md` +
      `before-after-verdict.md` exist; BEFORE/AFTER frames use DISTINCT `before-*`/`after-*` names;
      `pnpm --filter @fredo/ui build` exit 0; the frozen `companion-setup-wizard` hook is present.

---

## #2868 extension — Settings-as-app-window smoke

> Issue #2868 retires the modal + floating gear; Settings opens as a `FredoFeatureClass` window
> from the launcher grid. **G-136:** S-3 ("the gear opens the dialog") is SUPERSEDED by S-10/S-11
> (launcher tile → feature window); the historical PASS is preserved. Live policy — screenshot +
> console-clean at each step; rendered-webview receipt per G-108, no fabricated `telemetry_spans`.

- [ ] S-10: Settings app reachable — press Ctrl+Space (or focus `input[role="searchbox"]`) to reveal
      `#fredo-launcher-grid[role="grid"]`, click `[role="button"][aria-label="Settings"]`; assert a
      `div[role="group"][aria-label="Settings"]` feature window with `header.fredo-window__header`
      title "Settings" renders its nav — the 9 surviving static sections (Companion / Appearance /
      Telemetry / Apps / Background capture / Database / Layout / Third-party apps / Credits),
      no `Fredo Setup` item;
      `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update
      depth exceeded`.

- [ ] S-11: The floating gear is gone — on a clean desktop scan for
      `IconButton[aria-label="Settings"]` at bottom-right and for a settings
      `chakra-dialog__content` modal; assert NEITHER exists; the launcher tile is the sole entry;
      console clean.

- [ ] S-12: Window controls quick path — click `[aria-label="Minimize Settings"]` then restore via
      the launcher tile (same single window); click `[aria-label="Close Settings"]`; assert the
      frame + its `useWindows()` entry are gone and re-open works; console clean.

- [ ] S-13: Companion gate quick path in the window — with the backend not ready, open Settings →
      Companion; assert `[data-testid="companion-setup-wizard"]` renders ONLY (no toggle/auto-return/
      tip); screenshot succeeds; console clean.

### #2868 testing round 1 (spec/2868 @ 90da8de) — results

> Verdict: **PASS**. Detail in `.opencode/tmp/2868/tests-runs.md` / `## Tests Runs (round 1)`.

- **S-10 PASS (live).** Ctrl+Space / searchbox focus reveals the grid; clicking the Settings tile opens `div[role="group"][aria-label="Settings"]` with title "Settings" + nav; screenshot succeeded; console clean.
- **S-11 PASS (live).** No floating gear (`button[aria-label="Settings"]` = 0) and no settings `chakra-dialog__content`; the launcher tile is the sole entry.
- **S-12 PASS (live).** Minimize → restore via the launcher tile (same single window) → Close (frame + `useWindows()` entry gone) → re-open works; console clean.
- **S-13 PASS (live).** On first open (probe in flight) the Companion section rendered `companion-setup-wizard` ONLY; on ready it swapped to `companion-controls`; console clean.

## #2892 extension — send-during-reply settings quick paths

> Quick paths for the two new Companion settings. The full matrix lives in `functional.md`
> F-41..F-47 / `regression.md` R-17..R-20. **Verification policy: live.**

- [ ] S-14: **Both controls render with defaults.** Open Settings -> Companion on a fresh profile;
      read `[data-testid="companion-send-during-reply"]` and
      `[data-testid="companion-reply-leave-grace"]`. **Expected:** the select reads `queue`, the
      grace number input reads `2` (seconds); screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-15: **Persistence quick path.** Set the select to `interrupt` and the grace field to `10`
      (seconds = 10000 ms); reload the webview; re-open Settings -> Companion. **Expected:** both
      values are still shown (`interrupt` / `10`), and `localStorage` holds
      `Fredo_companion_send_during_reply='interrupt'` +
      `Fredo_companion_reply_leave_grace_ms='10000'`; screenshot succeeds; console clean.
- [ ] S-16: **Theme quick path.** With the section open, switch dark↔light and a non-default accent.
      **Expected:** both controls re-tint token-native with no stale color and the select stays a
      themed control (NOT a native unstyled `<select>`); screenshot succeeds; console clean.

### #2892 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

## #3470 extension — grouped Settings shell quick paths

> Quick paths for the grouped-sidebar master–detail shell (five groups, nine static sections,
> Settings-local search, legacy app-settings discovery under Applications). The full matrix lives
> in `functional.md` F-49..F-89 / `regression.md` R-21..R-28. **Verification policy: live** —
> rendered-webview receipts, screenshots attached to the posted `## Tests Runs`; no `telemetry_spans`
> leg (no OTLP producer for this slice).

- [ ] S-17: **Grouped shell renders.** Open the Settings window from the launcher tile; DOM-snapshot
      `[data-testid="settings-sidebar"]`. **Expected:** `<nav aria-label="Settings sections">` with
      the five group containers in order (`settings-group-general`, `settings-group-companion`,
      `settings-group-agent-data`, `settings-group-applications`, `settings-group-about`), nine
      static `settings-nav-*` rows, `settings-nav-companion` carrying `aria-current="page"`, and
      `settings-section-region` inside `settings-section-shell`; screenshot succeeds; console clean
      of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-18: **Search quick path.** Type `theme` into `settings-search-input`; activate
      `settings-search-result-appearance`; type `zzzz-nothing`; activate `settings-search-clear`.
      **Expected:** `theme` renders `settings-search-result-appearance` with sub-lines
      `settings-search-setting-appearance-0` (Theme Presets) and `...-1` (Reset to theme defaults)
      and no `settings-nav-*` rows; activation opens Appearance with focus on its
      `settings-section-heading`; `zzzz-nothing` renders `settings-search-no-results` with
      `No settings match "zzzz-nothing"` and Clear search; Clear search restores the five groups and
      focus in the field; screenshot succeeds; console clean.
- [ ] S-19: **Discovered pages quick path.** Open `settings-nav-terminal` and
      `settings-nav-database-client` under the Applications `Application settings` sub-list.
      **Expected:** each renders its settings panel with a shell-owned `settings-section-heading`
      (Terminal / SQL Studio) and NO Save footer / `Save` button (the Save footer button is retired
      by #3487 — re-cut; the panels commit each control immediately with inline feedback, see
      `.opencode/tests/settings-save/`); `settings-nav-theming` is absent; back on Appearance,
      ThemingSettings still renders; console clean.
- [ ] S-20: **Theme quick path.** Switch dark classic -> light default -> custom accent with the
      Settings window open. **Expected:** the sidebar surface, active-row accent border/tint, focus
      ring and borders re-tint token-native with no stale colour; screenshot of each look attached
      to the posted `## Tests Runs`; console clean.
- [ ] S-21: **Chords quick path.** Focus `settings-search-input` and press Ctrl+Space; click a
      neutral area and press Ctrl+Space again. **Expected:** the chord does NOT toggle the launcher
      while the search field is focused; after blurring it toggles the launcher (control); console
      clean.
- [ ] S-22: **Gates quick path.** Run `pnpm --filter @fredo/ui build`, `test:run`, `contrast:gate`
      and `composition:gate`. **Expected:** all exit 0; the old shell suites and the new suites
      listed in `functional.md` F-87 are green; no colour literal in the new shell files; console
      clean.

### #3470 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

### #3471 — smoke quick paths for the shared foundation

> Rows S-23 .. S-24. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `482422fcf` (S-22 was the last row read then; re-read before promoting). Foundation detail is in
> `functional.md` F-90 .. F-104 and the About › Credits quick paths in
> `.opencode/tests/settings-credits/smoke.md` S-9 .. S-10.

- [x] S-23: **Foundation unit quick path.** Run
      `pnpm --filter @fredo/ui test:run src/applications/settings-app/components/__tests__/SettingsSectionPrimitives.test.tsx src/applications/settings-app/components/__tests__/SettingsSectionStates.test.tsx src/applications/settings/__tests__/settingsService.test.ts src/applications/settings-app/__tests__/settingsCatalog.test.ts`
      via `run-exitcode.ps1`.
  **Expected:** `EXITCODE=0`; each file is named in the output with its `Tests N passed` count
  (a "no test files found" green is a FAILED DRIVE — record it, never a PASS); the new exports are
  importable (Namespace Block check F-91 green).
- [x] S-24: **Live Settings window still opens with the foundation mounted.** Boot the isolated
  dev env, open Settings from the launcher tile (`div#fredo-launcher-grid [role="button"][aria-label="Settings"]`,
  count exactly 1), click `settings-nav-credits`, then read `tauri_webview_dom_snapshot` and
  `tauri_read_logs(source="console", lines=50)`.
  **Expected:** the Settings window renders with the grouped sidebar; `credits-settings` renders
  on the shared primitives (h2 carries `settings-section-title`, four `h3` groups, six entries);
  the console shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`; screenshot succeeds.
  An unrelated pre-existing console error is disclosed, never attributed to this slice.

### #3471 testing round 1 — result

> Env `spec3471` (slot 33, served commit `0efb2de96`). Both rows PASS; live evidence is the rendered built served tree (no `telemetry_spans` leg — this slice ships no telemetry producer).

- **S-23 PASS.** `run-exitcode.ps1` over the four files → `EXITCODE=0`, 4 files / 86 tests passed: `settingsService.test.ts` (15), `settingsCatalog.test.ts` (23), `SettingsSectionStates.test.tsx` (14), `SettingsSectionPrimitives.test.tsx` (34). Namespace exports importable (F-91).
- **S-24 PASS (live).** Launcher tile count `#fredo-launcher-grid [role="button"][aria-label="Settings"]` = 1 → Settings window `div[role="group"][aria-label="Settings"]` renders grouped sidebar (5 groups, 9 static rows); `settings-nav-credits` → `credits-settings` with `h2[data-testid="settings-section-title"]` `Credits`, four `h3` groups, six `h4` entries; screenshot `e2e/ac1-credits-classic-dark.png`; console (`tauri_read_logs source:console`) holds ONE pre-existing boot-time error at 03:20:15 (`[application-data] application_data_declare failed … mission-monitor … PostgreSQL pool is not installed yet`, ~8 min before Settings opened) and zero entries from the session — disclosed, not attributed.

### #3489 extension — declarative settings contribution contract quick paths

> Rows S-25 .. S-29. **Row ids PROVISIONAL (G-549):** reserved from the tail read at `2e481d96`
> (S-24 was the last row read then; re-read before promoting). Full matrix: `functional.md`
> F-105..F-130 / `regression.md` R-36..R-41. **Verification policy: live** — rendered-webview
> receipts, screenshots attached to the posted `## Tests Runs`; no `telemetry_spans` leg.

- [ ] **S-25: Settings opens with the grouped sidebar and the migrated contribution rows.** Open
  Settings from the launcher tile; DOM-snapshot `settings-sidebar`.
  **Expected:** nine static `settings-nav-*` rows; in `settings-group-applications` after
  `settings-nav-apps`, `settings-nav-installed-apps` and the `settings-app-settings-sublist` label
  (`Application settings`), rows `settings-nav-database-client.preferences` (`SQL Studio`) and
  `settings-nav-terminal.defaults` (`Terminal`); NO `settings-nav-theming.appearance` /
  `settings-nav-theming` row; screenshot succeeds; console clean of
  `Error:`/`Uncaught`/`Maximum update depth exceeded`.

- [ ] **S-26: Search quick path.** Type `row limit` into `settings-search-input`; activate
  `settings-search-result-database-client.preferences`; type `pty`; activate
  `settings-search-result-terminal.defaults`.
  **Expected:** `row limit` renders the result row under the Applications group with
  `settings-app-settings-sublist` and no static `settings-nav-*` rows; activating it opens
  `settings-contribution-database-client.preferences` with `settings-section-heading` text
  `SQL Studio` and the DatabaseClientSettings controls; `pty` opens
  `settings-contribution-terminal.defaults` with heading `Terminal`; screenshot succeeds; console
  clean.

- [ ] **S-27: Appearance in-section quick path.** Click `settings-nav-appearance`; DOM-snapshot the
  region.
  **Expected:** `BackgroundSettings` content renders first (`desktop-background-chooser`), then
  `settings-contribution-theming.appearance[data-placement="in-section"]` carrying the
  ThemingSettings controls; no theming nav row anywhere in the sidebar; screenshot succeeds;
  console clean.

- [ ] **S-28: Gates quick path.** Run `pnpm --filter @fredo/ui build`, `test:run`,
  `contrast:gate` and `composition:gate` via `run-exitcode.ps1`.
  **Expected:** all exit 0; the three new suites (`settingsContributions.test.ts`,
  `SettingsContributionBoundary.test.tsx`, `settingsMigrations.test.ts`) and the re-cut suites are
  green with counts quoted; `SettingsContributionBoundary.tsx` is in `AUDITED_FILES`; no colour
  literal in the new files.

- [ ] **S-29: Docs quick path.** Read `docs/ENGINEERING_RULES.md` Settings UI Hierarchy bullet 99
  and `docs/ARCHITECTURE.md` at the settings-app line, the `settings` row and the
  `FredoApplicationClass` block.
  **Expected:** the declarative `SettingsContribution` contract (fields, `<appId>.<slug>`, reserved
  ids, first-wins, ordering, error boundary message `This app's settings could not be displayed.`,
  legacy adapter) and the in-section `theming.appearance` placement are described; no
  `featureSettingsTab` live-memo claim remains; `AGENTS.md` and `opencode.json` untouched.

## #3495 extension — Companion section quick paths

> Rows S-30 .. S-33. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `e1569bf` (S-29 was the last row read then; re-read before promoting). Full matrix: `functional.md`
> F-131..F-191 / `regression.md` R-42..R-49. **Verification policy: live** — rendered-webview
> receipts, screenshots attached to the posted `## Tests Runs`; no `telemetry_spans` leg
> (this slice ships no OTLP producer).

- [ ] S-30: **Companion ready body renders on the shared header.** Open Settings → Companion on the
      ready branch. **Expected:** `[data-testid="companion-controls"]` with `[data-testid="settings-section-title"]`
      `Companion` + description; h3 groups `Behavior`, `Voice input`, `Teleport` visible; Advanced
      collapsed-by-default (`aria-expanded="false"`; `settings-advanced-content` present carrying the
      HTML `hidden` attribute, so `companion-backend-mode` is in the DOM but not visible and not
      focusable — RE-CUT by #3495 amendment 1, see F-138); zero `companion-settings-heading`
      id; screenshot succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-31: **Advanced disclosure quick path.** Activate `settings-advanced-trigger`.
      **Expected:** `aria-expanded="true"`, `settings-advanced-content` mounts inline with
      `companion-group-engine` h3 `Companion engine` and `companion-backend-mode` radiogroup
      (`companion-backend-mode-auto/-gpu/-cpu`, readout `companion-backend-readout` with
      `data-backend`/`data-mode`); collapse unmounts the content; screenshot succeeds; console clean.
- [ ] S-32: **Not-ready gate quick path (model files missing).** On the running isolated env write
      `save_setting('models_dir', '<an empty absolute dir>')` (the model-files lever — both
      `check_companion_readiness` and `check_model_files` resolve `models_dir`; restore with
      `save_setting { key:'models_dir', value:'' }` afterwards), re-check, then open
      Settings → Companion. **Expected:** `companion-setup-wizard` ONLY (`companion-controls` count 0,
      `settings-section-title` `Set up Fredo Companion`, summary `Model files needed before the
      companion can run`, `companion-step-model-files` `data-state="incomplete"` with
      `companion-step-model-files-download`, engine group absent); screenshot succeeds; console clean.
      (RE-CUT by #3495 amendment 2 — the FS-2 `FREDO_COMPANION_FORCE_NOT_INSTALLED` env lever reaches
      the readiness probe only, not the card's `check_model_files` data source, and
      `companion-step-model-files-install` is not a hook this step renders; G-466.)
- [ ] S-33: **Gates quick path.** Run `pnpm --filter @fredo/ui build`, `typecheck`, `contrast:gate`,
      `composition:gate` and the full `test:run` via `run-exitcode.ps1`. **Expected:**
      `build`/`typecheck`/`contrast:gate`/`composition:gate` all exit 0; the full `test:run` is
      recorded with its executed counts (files / tests) and its red count, which is **ZERO** (no
      `failed` file, no `failed` test); the re-cut Companion unit suites
      (`CompanionSettingsPanel*.test.tsx`, `VoiceInputSettings.test.tsx`,
      `CompanionSetupWizard.test.tsx`) and `SettingsSurface.theming.test.tsx` green with counts;
      `AUDITED_FILES` includes `VoiceInputSettings.tsx`; zero colour literals in the three carriers.
      (RE-CUT by #3495 amendment 4 — the round's ST-4 re-pin removes the inherited
      `terminalOrderSurface` AC6 red, so the full run is GREEN with a ZERO red count and the former
      inherited-red attribution clause is dropped. No bar narrowed: the red count must still be ZERO.)

## #3526 extension — Slice A reset / confirmation smoke quick paths

> Rows S-34 .. S-36. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the pinned tip
> `c83d638ca6c270ec24ef5c839d4a1c2f24d51289` (S-33 was the last row read then; re-read before
> promoting). Full matrix: `3526-slice-a-resets.md` S3526-1..S3526-21 and the QA Plan in
> `.opencode/tmp/3526/triage.md` `## QA Expert`. **Verification policy: live** —
> rendered-webview receipts, screenshots attached to the posted `## Tests Runs`; no `telemetry_spans`
> leg (this slice ships no OTLP producer).

- [ ] S-34: **Slice A reset quick path.** Open Settings → Layout, Apps, Background capture, SQL
      Studio and Terminal; read the reset controls and activate one per surface.
  **Expected:** `layout-section-reset`, `app-presentation-section-reset`,
      `settings-ingest-autostart-reset`, `db-settings-section-reset` and `terminal-section-reset`
      render (Layout/Apps/SQL Studio/Terminal as `Reset section to defaults` text resets, Background
      capture as the icon reset in the login-entry row); no reset opens a confirmation dialog;
      screenshot succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

- [ ] S-35: **Delete-layout acknowledgement quick path.** With a saved layout open Settings →
      Layout; activate `layout-delete-<id>`; read the dialog; Cancel; reopen; tick
      `layout-delete-ack`; Confirm.
  **Expected:** `layout-delete-dialog` is `role="alertdialog"` with `layout-delete-ack` and
      `layout-delete-confirm` disabled until the checkbox is ticked; initial focus is
      `layout-delete-cancel`; Cancel leaves the layout in place; Confirm removes it; screenshot
      succeeds; console clean.

- [ ] S-36: **Gates quick path.** Run `pnpm --filter @fredo/ui build`, `test:run`,
      `contrast:gate` and `composition:gate` via `run-exitcode.ps1`.
  **Expected:** all exit 0; the updated `LayoutSettings.test.tsx` / `AppPresentationSettings.test.tsx`
      / `IngestAutostartSettings` / `DatabaseClientSettings` / `TerminalSettings` suites are green
      with counts quoted; zero colour literals in the six Slice A files; no Rust change.

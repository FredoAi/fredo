# Functional — app-window-presentation

> Feature #2955. Per-app choice: an app opens **inside the main Fredo window** (`same-window`)
> or in **its own separate OS window** (`new-window`). The choice is stored per app and honored
> from every entry point. Generalizes the #2947 Terminal contract
> (`.opencode/tests/terminal-presentation-mode/`) — that suite's Terminal-only rows are inherited,
> not duplicated.
>
> **Binding names (G-187):**
> - Storage unit: AppStore control-plane KV key `app_window_presentation`, a JSON map
>   `{ "<appId>": "same-window" | "new-window" }` (raw string; empty/absent = `{}`). Legacy
>   fallback key `terminal_presentation_mode` (raw `same-window` | `new-window`).
> - Default for absent/unrecognized: `same-window` (main window) for EVERY app, including Terminal.
> - Display units: Settings nav item **"Apps"** (`settings-nav-apps`); section root
>   `app-presentation-settings`; per-app row `app-presentation-row-<appId>`; radio inputs
>   `app-presentation-mode-<appId>-same-window` (**"Main window"**) and
>   `app-presentation-mode-<appId>-new-window` (**"Own window"**); factory disabled note
>   `app-presentation-multi-window-note-<appId>`; pre-hydration skeleton `app-presentation-loading`;
>   live-session confirm/cancel `app-presentation-change-confirm` / `app-presentation-change-cancel`.
>   **#3498 re-cut (ST-1):** the retired pane-level `role="status"` region `app-presentation-status`
>   is replaced by per-row shared slots `app-presentation-feedback-<appId>` (`role="status"`, the
>   success sentence) and `app-presentation-error-<appId>` (`role="alert"`, `APP_PRESENTATION_SAVE_ERROR`);
>   the section renders through `SettingsSectionHeader` (`settings-section-title` h2 `Apps` +
>   `settings-section-description`), one `SettingsSectionGroup` `apps-group-presentation`
>   (`h3` `Window presentation`) with one `SettingsSettingRow` `app-presentation-row-<appId>` per
>   showable app, the per-row reset `app-presentation-reset-<appId>` (icon `SettingsResetButton`,
>   accessible name `Reset <name> to default`), `SettingsLoadingSkeleton` `app-presentation-loading`,
>   `SettingsEmptyState` `app-presentation-empty`, and `SettingsDestructiveConfirm` overrides
>   `app-presentation-change-dialog` / `-title` / `-consequence` / `-cancel` / `-confirm`.
> - Standalone window: generic route `index.html?view=app&id=<appId>`, labels `terminal` / `doom` /
>   `app-<appId>`, root testid `app-window-root`, unknown fallback `app-window-unknown`.
>
> **Verification policy: live** — every case is driven in the RUNNING app and a PASS must carry a
> live `telemetry_spans` receipt (non-zero + recent `max(ingested_at)`). A static-only PASS is a
> FALSE PASS. Live lever: managed `psql` (database `postgres`, URI from `pg_supervisor_status`,
> password from the OS keychain) via the allowlisted
> `run-exitcode.ps1 -Command` wrapper; fall back to the app-pool-backed `telemetry_get_stats` when
> the pool is saturated (disclose the substitution). Spans come from a live OTLP-ingested app
> action — the CLI `fredo emit` path writes rows, not spans (G-256).
>
> Each case states an observable expected outcome. On pass keep the checkbox and append evidence;
> on fail leave `- [ ]` and mark FAIL with expected-vs-actual + repro.

## Cases

- [ ] **F-1 (R-1 / AC1) — the Apps section lists every eligible app and persists a per-app choice across a full restart.**
  Open Settings and select the nav item `settings-nav-apps`. Confirm the section root
  `app-presentation-settings` and a `app-presentation-row-<appId>` for each named eligible app
  (Terminal `terminal`, Doom `doom`, Mission Monitor, Settings); confirm the factory app Query Viewer
  renders `app-presentation-multi-window-note-query-viewer` with its `-new-window` radio `disabled`.
  Select `app-presentation-mode-terminal-new-window`; read the row's feedback slot
  `app-presentation-feedback-terminal`; read the store
  via `get_control_setting{key:"app_window_presentation"}`; perform a FULL app restart; reopen Settings → Apps.
  **Expected:** the named rows are covered (assert COVERAGE of named elements, never a literal count —
  G-271); the choice writes immediately (`{"terminal":"new-window"}`, no Save footer) and shows a
  row-level `app-presentation-feedback-terminal` (`role="status"`) confirmation reading
  `Terminal now opens in its own window.` (the retired pane-level `app-presentation-status` region
  is gone — #3498 ST-1); after the restart the Terminal `-new-window` radio is
  `aria-checked="true"` and the store still holds the value. A pre-hydration `app-presentation-loading`
  skeleton renders before the stored value resolves (no flash of a wrong pre-selection).
  **Data:** `dev-env.ps1 -Action Down` then `-Action Up` with a fresh `FREDO_DATA_DIR` for a fresh profile; `tauri_webview_execute_js` `get_control_setting` read-back.
  **Edge:** keyboard-only radio operation; factory `-new-window` disabled; no re-render loop.

- [ ] **F-2 (R-2 / AC2) — default opens in the main window; a stored `new-window` app opens in its own OS window.**
  Fresh store (no map / `{}`): open Terminal from the launcher grid; inspect the main webview DOM and
  `tauri_manage_window(action="list")`. Then set `terminal`=`new-window` and re-open. Repeat for a
  generic app (Mission Monitor).
  **Expected:** the default opens INSIDE the main Fredo window (in-window kernel id `terminal`; the
  window list has NO native `terminal`). Stored `new-window` opens a separate OS window — bespoke apps
  labelled `terminal`/`doom` (`index.html?view=terminal`), generic apps labelled `app-<appId>` at
  `index.html?view=app&id=<appId>` with `app-window-root` present in the standalone webview.
  **Edge:** absent value → default (F-4); unknown generic id → `app-window-unknown`; factory app stays
  in-window even if the map holds `new-window`.

- [ ] **F-3 (R-3 / AC3) — separate windows are singletons per app; re-open focuses, never duplicates.**
  With `terminal`=`new-window`, open Terminal; list windows and count `terminal`-labelled entries;
  re-invoke the SAME entry point (launcher, then again via `fredo open-app`). Repeat with a generic
  `new-window` app (`app-<id>`).
  **Expected:** exactly ONE native window exists for the app; the second open brings the EXISTING
  window to the front (focused) and creates NO second (`tauri_manage_window list` shows one, focused).
  **Edge:** rapid double-open; two different entry points in sequence; re-open while already focused.

- [ ] **F-4 (R-4 / AC4) — absent/unrecognized values fall back to the default; a mode change leaves no orphan or duplicate.**
  (a) Seed the store with an absent map, `"not-json"`, `{}`, and `{"terminal":"bogus"}`; separately
  seed legacy `terminal_presentation_mode`=`"same-window"` / `"new-window"` with the map absent;
  restart and open the app each time. (b) With an app open in-window, change its mode to Own window
  then back.
  **Expected:** absent/unrecognized resolves to the defined default `same-window` (opens in the main
  window; no failure, no blank). A valid legacy `terminal_presentation_mode` is copied into
  `map.terminal` on first hydrate AND the backend falls back to it before the first hydrate, so
  Terminal routes by the legacy value. On mode change the superseded host is closed
  (`closeWindow(id)` and/or `close_app_window(id)`), leaving no orphaned or duplicate window.
  **Data:** `save_control_setting` seeding (canonical map + legacy key, control plane);
  `get_control_setting` read-back; restart.
  **Edge:** `"not-a-mode"` / JSON array / whitespace-only → default; legacy `"new-window"` wins until
  superseded; a live-session Terminal change shows `app-presentation-change-confirm` (Cancel via
  `app-presentation-change-cancel` leaves the host intact).

- [ ] **F-5 (R-5 / AC5) — every entry point honors the choice and the standalone window's capabilities work.**
  Set an app to `new-window`; open it from EACH entry point in turn: launcher grid tile, Open-apps row
  (`launcher-open-apps` → `launcher-open-app-entry-<windowId>`), `fredo open-app`, companion
  `open_app`/`close_app` skill, and `openSelf`. In the standalone window, inject `fredo emit` chat/tool
  events and observe live rows; then close via the entry point.
  **Expected:** every entry point honors the stored mode (opens the separate OS window with
  `app-window-root`); `close_app` closes the native host and reports honestly (`closeAppOwnWindow`
  true only when a window existed); the standalone app renders its real UI, live `useEventRows`
  subscriptions update from injected events, and `onMount`/`onUnmount` fire on open/close.
  **Edge:** `close_app` with no native window → false, no error; `fredo open-app` for a `new-window`
  app is not falsely reported as "not open"; unknown id → `app-window-unknown`.

- [ ] **F-6 (E2E, mandatory) — boots on the PG-default path, Mission Monitor renders live sessions, and the per-app choice works.**
  Cold-start the dev app on the PG-default path; confirm Mission Monitor renders live sessions
  (inject `fredo emit --event-type chat` + `--event-type tool_use` with distinct session ids; rows
  appear); set Mission Monitor to `new-window` and open it from the launcher; query `telemetry_spans`.
  **Expected:** (a) the app boots on the PG-default path (managed postgres up, app connects — no
  fallback-store error); (b) Mission Monitor still renders the injected live sessions; (c) the per-app
  window choice opens the app in its own separate OS window; `telemetry_spans` is non-zero with a
  recent `max(ingested_at)`.
  **Edge:** restart between legs; PG pool saturated → `telemetry_get_stats` fallback (disclosed); a
  cold app with no prior window state.

## #3498 — the Apps pane on the shared section language (ST-1)

> **Spec #3498 EXTENDS this suite IN PLACE** (every earlier row keeps its id and its subject; F-1
> is re-cut above). The Apps pane is rebuilt onto the landed #3471 shared section primitives. Row
> ids `F-7` … `F-13` are **PROVISIONAL** (G-549), reserved after reading this file's tail (`F-6`)
> at `c281de6b80f88be84a3e1caff99b143adf30a5d3`. Owning sub-task: **ST-1** (plus **ST-2** for the
> `AUDITED_FILES` leg). Cross-suite rows for both panes: `.opencode/tests/settings/3498-applications-sections.md`
> (`S3498-1` … `S3498-12`, `S3498-R1`).
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:` of the
> round's `## Tests Runs` verdict; seam rows on the pristine tree at the same commit in the ST-1
> harness `AppPresentationSettings.test.tsx`. This slice ships **no** OTLP producer — receipts are
> rendered-webview receipts (`tauri_webview_dom_snapshot`, `tauri_webview_execute_js`, screenshots
> attached to the posted `## Tests Runs`), never a `telemetry_spans` leg (G-256).

- [ ] **F-7 (AC1 / ST-1) — the Apps pane renders through the shared primitives with one heading.**
  Open Settings → Apps (`settings-nav-apps`); DOM-snapshot the region.
  - **EXPECT:** `app-presentation-settings` root `VStack gap={6}` (24 px); `settings-section-title`
    h2 reading `Apps` + `settings-section-description` reading `Choose where each app opens.
    Changes apply immediately.`; one `apps-group-presentation` group (`h3` `Window presentation` +
    `APPS_GROUP_DESCRIPTION`); one `SettingsSettingRow` `app-presentation-row-<appId>` per showable
    app with the retained RadioCard hooks (`app-presentation-mode-<appId>`, `-same-window`,
    `-new-window`), label span `app-presentation-row-<appId>-label` and description hook
    `app-presentation-description-<appId>`; NO carrier-local `<Heading as="h2">`, NO `app-presentation-status`.
  - **REDDENS IF:** the old bespoke header/row markup paints instead (no `settings-section-title`
    or `apps-group-presentation`), two section headings render, or a row loses a retained hook.

- [ ] **F-8 (AC2 / ST-1) — per-row reset-to-default goes through the same selection path.**
  On a fresh store read every `app-presentation-reset-<appId>`; set Mission Monitor to Own window;
  read and activate its reset; then read Terminal's reset with a live Terminal host.
  - **EXPECT:** at default every reset is disabled; after the non-default write the row's reset is
    enabled, icon-only, accessible name `Reset <name> to default`, and activation restores
    `same-window` (`aria-checked="true"` on the `-same-window` input; store read-back via
    `get_control_setting`); Terminal's reset opens `app-presentation-change-dialog` first when a
    live host exists; the multi-window row (Query Viewer) keeps its reset disabled.
  - **REDDENS IF:** the reset is absent or bare-named `Reset`, enabled at default/multi-window, or
    bypasses the Terminal confirm.

- [ ] **F-9 (AC2 / ST-1) — row feedback and error slots replace the pane-level status region.**
  (a) live: change Mission Monitor to Own window and read the row; change it back. (b) seam: the
  ST-1 harness `AppPresentationSettings.test.tsx` stubs a rejected `save_control_setting`.
  - **EXPECT (live):** `app-presentation-feedback-mission-monitor` (`role="status"`) reads
    `Mission Monitor now opens in its own window.` (then `… now opens in the main window.`), a new
    selection clears the prior row's status, and no `app-presentation-status` node exists.
  - **EXPECT (seam):** the rejected commit paints `app-presentation-error-<appId>` (`role="alert"`)
    with `APP_PRESENTATION_SAVE_ERROR` = `Couldn't save that choice. Try again.` and the row's
    controls stay live. **NAMED LIMITATION (G-300):** no live induction lever exists for a
    rejected `save_control_setting` in this slice — the seam pin is the receipt.
  - **REDDENS IF:** the pane-level status region survives, the feedback/error renders pane-level,
    the error text differs, or a failure disables the row's controls.

- [ ] **F-10 (AC2 / ST-1) — the Terminal live-host confirm uses `SettingsDestructiveConfirm`.**
  Open Terminal from the launcher (live host), open Settings → Apps, select
  `app-presentation-mode-terminal-new-window`; read the dialog; press
  `app-presentation-change-cancel`; repeat and press `app-presentation-change-confirm`.
  - **EXPECT:** `app-presentation-change-dialog` `role="alertdialog"`; title hook
    `app-presentation-change-title` = `Change where Terminal opens?`; consequence hook
    `app-presentation-change-consequence` = the shipped sentence; initial focus on
    `app-presentation-change-cancel` (label `Cancel`); confirm `app-presentation-change-confirm`
    (label `Change and end sessions`); no acknowledgement checkbox; Cancel/Escape mutates nothing
    (store read-back) and returns focus to `app-presentation-mode-terminal-new-window` (not
    `<body>`); Confirm applies the mode.
  - **REDDENS IF:** the bespoke `Dialog.Root` survives (role `dialog`), Cancel writes the store, or
    focus drops to `<body>`/`h2`.

- [ ] **F-11 (AC3 / ST-1) — Apps loading and empty states (seam — named limitation).** Run the
  ST-1 harness `AppPresentationSettings.test.tsx` via `pnpm --filter @fredo/ui test:run`.
  - **EXPECT:** unhydrated store → `app-presentation-loading` (`SettingsLoadingSkeleton`,
    `role="status"` `aria-busy="true"`, 3 rows, `APPS_LOADING_LABEL`), then rows after hydration;
    stubbed zero-showable registry → `app-presentation-empty` (`APPS_EMPTY_HEADLINE` +
    `APPS_EMPTY_NEXT_ACTION`) and no `apps-group-presentation`.
  - **NAMED LIMITATION:** the live pre-hydration window is ~ms and the live registry always ships
    showable apps — the seam pin is the receipt. **REDDENS IF:** a blank pane renders or the empty
    world renders an empty group.

- [ ] **F-12 (AC1 / AC2 / ST-1) — the multi-window row keeps its disabled state, note and reset.**
  Read the Query Viewer row on the served tree.
  - **EXPECT:** `app-presentation-multi-window-note-query-viewer` renders `MULTI_WINDOW_NOTE`
    verbatim inside the row description; the `-new-window` radio is disabled with a dashed border;
    the row's reset is disabled; the `-same-window` radio is `aria-checked="true"`.
  - **REDDENS IF:** the Own window option is selectable, the note is absent, or the reset is enabled.

- [ ] **F-13 (AC4 / AC5 / ST-1, ST-2) — catalogue, `AUDITED_FILES` and gates.** Read
  `settingsCatalog.ts:268-278`, `SettingsSurface.theming.test.tsx` `AUDITED_FILES`; run
  `pnpm --filter @fredo/ui build`, `test:run`, `contrast:gate`, `composition:gate` via
  `run-exitcode.ps1`.
  - **EXPECT:** the `apps` entry keeps id/label/order/heading/testId and its existing keywords,
    adds `reset` and `reset to default`, and its settingLabels are `Main window`, `Own window`,
    `Reset to default` (no anchors); `AppPresentationSettings.tsx` is in `AUDITED_FILES`; build
    exit 0; `test:run` green with executed counts and zero red; both gates exit 0; the carrier
    carries zero hex/rgba/hsl literals and no `var(--x)NN` alpha-append.
  - **REDDENS IF:** the label/keywords are missing, the carrier is absent from `AUDITED_FILES`, or
    any gate exits non-zero.

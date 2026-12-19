# settings — #3526 Slice A reset/confirm adoption extension

> Extension of the **settings** feature domain for pipeline feature **#3526** (Slice A of the
> reset / destructive-confirmation / per-section-status adoption sweep: Layout, Apps, Background
> capture, SQL Studio settings, Terminal settings). These rows extend `functional.md` — the
> executable checklist for the Slice A adoption. Row ids `S3526-n` / `S3526-Rn` are PROVISIONAL
> (G-549; re-read the folder tail before promoting: functional tail `F-191`, regression tail
> `R-49`, smoke tail `S-33`, exploratory tail `E-40`, read at `c83d638ca6c270ec24ef5c839d4a1c2f24d51289`).
>
> Rows map 1:1 to the `## QA Expert` QA Plan (`Q-1..Q-20` + the three perceptual a11y rows) in
> `.opencode/tmp/3526/triage.md`. Owning sub-tasks: **ST-1** (`LayoutSettings.tsx` +
> `zoneLayoutStore.ts`), **ST-2** (`AppPresentationSettings.tsx`), **ST-3**
> (`IngestAutostartSettings.tsx`), **ST-4** (`DatabaseClientSettings.tsx`), **ST-5**
> (`TerminalSettings.tsx`). The Slice B surfaces moved to #3556 are OUT OF SCOPE.
>
> **Verification policy: live** — rendered-webview receipts (`tauri_webview_dom_snapshot`,
> `tauri_webview_execute_js` DOM / computed-style / geometry reads, `tauri_webview_screenshot`
> attached to the posted `## Tests Runs`) on the built served tree at the `Tested commit:`. This
> feature ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** every live row is taken on the built served tree at the `Tested
> commit:` of the round's `## Tests Runs` verdict; seam rows in the named vitest harness on the
> pristine tree at the same commit; structural rows on the pristine tree at the same commit.
>
> **Binding names (consumed verbatim from the plan's `### Binding Names Block (binding)`):** new
> testids — Layout `layout-enabled-reset`, `layout-active-reset`, `layout-section-reset`,
> `layout-enabled-feedback`, `layout-enabled-error`, `layout-active-feedback`, `layout-active-error`,
> `layout-gap-error`, `layout-chord-error`, `layout-section-reset-feedback`,
> `layout-section-reset-error`, `layout-delete-ack`; Apps `app-presentation-section-reset`;
> Background capture `settings-ingest-autostart-reset`; SQL Studio
> `db-settings-default-row-limit-reset`, `db-settings-page-size-reset`,
> `db-settings-confirm-destructive-reset`, `db-settings-section-reset`,
> `db-settings-section-reset-feedback`, `db-settings-section-reset-error`; Terminal
> `terminal-default-type-reset`, `terminal-working-directory-reset`, `terminal-section-reset`,
> `terminal-section-reset-feedback`, `terminal-section-reset-error`. New store exports
> (`zoneLayoutStore.ts`): `ZoneLayoutWriteState`, `getZoneLayoutWriteState`,
> `subscribeZoneLayoutWriteState`, `useZoneLayoutWriteState`, `resetZoneLayoutDefaults`.
> Reused shipped names: `SETTINGS_SECTION_RESET_LABEL` (`Reset section to defaults`),
> `SETTINGS_SAVING_FEEDBACK` (`Saving…`), `SETTINGS_SAVED_FEEDBACK` (`Saved`),
> `settingsWriteErrorText` (`Couldn't save this setting: <error>`), `SETTINGS_WRITE_FAIL_GLOBAL`
> (`__fredoForceFailSettingWrite`), `SettingsWriteResult`.
>
> **Write-failure lever (G-275):** `window.__fredoForceFailSettingWrite = 'disk full'` via
> `tauri_webview_execute_js`; assert it landed with a separate probe returning `disk full`; drive;
> clear with `delete window.__fredoForceFailSettingWrite` (probe reads `undefined`); then one
> successful write as the clear control. A non-empty string short-circuits to
> `{ ok: false, error: <string verbatim> }`; absent/empty/non-string is inert.

## Layout — reset, acknowledgement and write-result surfacing (AC1 / AC2 / AC3 / ST-1)

- [ ] **S3526-1 (R-1.1 / AC1 / ST-1, live) — Layout per-control resets.** Open Settings → Layout;
      fresh profile read `layout-enabled-reset`, `layout-active-reset`, `layout-gap-reset` and
      `layout-chord-reset`; then enable layout management (`layout-enabled-toggle`), create and
      save a layout with the editor, activate it, expand `layout-advanced-trigger`, set gap `20`
      and chord `primary+alt`; re-read each reset and activate each one.
  **Expected:** each reset is a `SettingsResetButton` with no confirm dialog and the UI/UX binding
      accessible label: `layout-enabled-reset` (icon variant, label `Reset Enable layout
      management to default`; enabled at `enabled === true`, disabled at the default `false`);
      `layout-active-reset` (icon variant, label `Reset Active layout to default`; enabled while
      `activeLayoutId !== null`, disabled at `null`); `layout-gap-reset` (retained icon variant,
      label `Reset Zone gap to 8 px`; disabled at `gap === 8`); `layout-chord-reset` (retained
      icon variant, label `Reset Activation chord to Alt`; disabled at `chord === 'alt'`). Each
      activation calls the
      store action (`setZoneLayoutEnabled(false)` / `setActiveZoneLayout(null)` /
      `setZoneGap(DEFAULT_ZONE_GAP)` / `setZoneChord(DEFAULT_ZONE_CHORD)`) through the same debounced
      `settingsService.set(ZONE_LAYOUT_KEY, …)` path: the control reads the default
      (`layout-enabled-toggle` unchecked, `layout-active-select` `None`, `layout-gap-input` `8`,
      `layout-chord-select` `alt`), `Fredo_layout_zones` holds the default after the debounce
      settles, the reset then disables, and saved/error state surfaces per S3526-13 / S3526-14.
  **fails if:** a reset is absent, enabled at its default, writes a non-default, opens a
      confirmation dialog, or leaves the persisted document stale. **Mutation:** disable
      `layout-enabled-reset` while `enabled` is true (or enable it at `false`) — the disabled
      reading differs.
  - **Edge:** fresh profile all four disabled and zero writes; gap/chord resets sit inside the
    collapsed `layout-advanced` disclosure (present-but-hidden until expanded); active reset with
    no layouts defined; chord already `alt`; reset with a write in flight.

- [ ] **S3526-2 (R-1.2 / AC1 / ST-1, live) — Layout section-level reset.** With `enabled` true, an
      active layout carrying an assignment, gap `20` and chord `primary`, read `layout-section-reset`
      and activate it; repeat at the all-default state.
  **Expected:** `layout-section-reset` is a `SettingsResetButton variant="text"` with label
      `SETTINGS_SECTION_RESET_LABEL` (`Reset section to defaults`) in a new `SettingsSectionGroup
      title="Defaults"` as the LAST group of the section (after `Layouts`) — a `SettingsSettingRow
      label="Section defaults"` with row description `Restore Layout's settings to their defaults;
      saved layouts and window assignments are kept.`; disabled when all four displayed values
      already equal their defaults; one activation sets `enabled=false`, `activeLayoutId=null`,
      `gap=8`, `chord='alt'` in ONE persistent commit through the debounced
      `settingsService.set(ZONE_LAYOUT_KEY, …)`, preserves `layouts` and `assignments` (the saved
      layout and its assignment stay in the document and the Layouts list), opens no dialog, and
      surfaces the outcome in `layout-section-reset-feedback` / `layout-section-reset-error` and
      `layout-save-status`. At the all-default state activation issues no write and changes no
      status.
  **fails if:** a saved layout or window assignment is removed, a confirmation dialog opens, a
      write fires at defaults, or the persisted document keeps a non-default. **Mutation:**
      implement the reset as `deleteZoneLayout` or a full-document wipe — the layouts/assignments
      count drops.
  - **Edge:** all-default no-op; reset while `enabled` false but gap/chord non-default (still one
    write); reset with `layouts` present and none active; assignments for another layout; forced
    write failure (S3526-14).

- [ ] **S3526-3 (R-2.1 / AC2 / ST-1, live) — delete-layout acknowledgement.** With a saved layout +
      window assignment open Settings → Layout; activate `layout-delete-<id>`; read the dialog;
      press `layout-delete-cancel`; reopen; read `layout-delete-confirm`; tick `layout-delete-ack`;
      press `layout-delete-confirm`.
  **Expected:** `layout-delete-dialog` is `role="alertdialog"` with `aria-modal="true"`, title
      `Delete <layout name>` (dynamic, e.g. `Delete Layout 1`; title node
      `settings-destructive-title`), the consequence `Deleting this layout removes the saved layout
      and its window assignments with no undo. Windows assigned to it return to free float.`
      (consequence node `settings-destructive-consequence`), an acknowledgement checkbox whose
      hidden input carries `layout-delete-ack` and whose visible label is `I understand this
      deletes the saved layout and its window assignments, with no undo`, Confirm
      `layout-delete-confirm` reading `Delete` and DISABLED until the checkbox is ticked, Cancel
      `layout-delete-cancel` reading `Cancel`; initial focus is on `layout-delete-cancel`;
      Cancel/Escape/dismiss
      performs no change (layout + assignments remain in the store and `Fredo_layout_zones`) and
      returns focus to `layout-delete-<id>`; ticking `layout-delete-ack` enables Confirm; Confirm
      calls `deleteZoneLayout(layout.id)` (layout removed, `activeLayoutId` cleared if it was
      active, assignments removed) and closes the dialog.
  **fails if:** Confirm is enabled before acknowledgement, no acknowledgement checkbox renders,
      Cancel deletes, initial focus is Confirm, or focus lands on `body`. **Mutation:** omit
      `acknowledgeLabel`/`ackTestId` — Confirm is enabled and `layout-delete-ack` is absent.
  - **Edge:** Escape dismiss; backdrop dismiss; active vs inactive layout; layout with assignments;
    re-open after cancel resets the checkbox; disconnected trigger falls back to the section `h2`.

- [ ] **S3526-4 (R-3.1 / AC3 / ST-1, live) — Layout write-result surfacing (saving → saved).** Open
      Settings → Layout; toggle `layout-enabled-toggle` on, sampling `layout-save-status` and
      `layout-enabled-feedback` / `-error` with a MutationObserver (or bounded poll) from activation
      until the write settles; repeat for active layout, gap (blur), chord and the section reset.
  **Expected:** `layout-save-status` is ONE persistently mounted `SettingsStatusRegion`
      (`[data-testid="layout-save-status"]` count 1); on a scheduled write the store state is
      `saving` and the region shows `Saving…` (`SETTINGS_SAVING_FEEDBACK`), with the initiating
      control's feedback slot (`layout-enabled-feedback`, `layout-active-feedback`,
      `layout-gap-feedback`, `layout-chord-feedback`, `layout-section-reset-feedback`) showing
      `Saving…`; when `settingsService.set(ZONE_LAYOUT_KEY, …)` resolves `{ ok: true }` the store
      settles `{ status: 'saved', result: { ok: true } }` and the region + the initiating slot show
      `Saved` (`SETTINGS_SAVED_FEEDBACK`); `Saved` NEVER appears before the write settles; the
      persisted `Fredo_layout_zones` document matches; the `ZoneLayoutWriteState` exports
      (`getZoneLayoutWriteState`, `subscribeZoneLayoutWriteState`, `useZoneLayoutWriteState`) exist
      and read `idle` with `result: null` at rest.
  **fails if:** `Saved` appears synchronously before the write resolves, the region count is not 1,
      a second status region renders, or a slot shows another control's outcome. **Mutation:**
      restore the synchronous `applyStatus('…Saved')` claim — `Saved` appears while the write state
      is still `saving`.
  - **Edge:** rapid successive mutations (only the latest settles); drag-suppressed persistence
    does not move to `saving`; gap commit via blur/Enter; delete-layout/save-layout outcomes surface
    in `layout-save-status` only; theme switch while saving.

- [ ] **S3526-5 (R-3.1 / AC3 / ST-1, live) — Layout error path via `SETTINGS_WRITE_FAIL_GLOBAL`.**
      Set `window.__fredoForceFailSettingWrite = 'disk full'`, assert it landed with a separate
      probe returning `disk full`; toggle enabled, change gap, activate the section reset, delete a
      layout and save a layout; read the region and the initiating control's slot; clear the lever
      (`delete window.__fredoForceFailSettingWrite`, probe reads `undefined`) and make one
      successful write.
  **Expected:** the store settles `{ status: 'error', result: { ok: false, error: 'disk full' } }`;
      `layout-save-status` renders `Couldn't save this setting: disk full` (`settingsWriteErrorText`)
      with `tone="alert"` (`role="alert"`, `aria-live="assertive"`); the initiating control's error
      slot (`layout-enabled-error`, `layout-active-error`, `layout-gap-error`, `layout-chord-error`,
      `layout-section-reset-error`) carries the same text with `role="alert"`; `Saved` never
      renders; delete-layout/save-layout outcomes surface in `layout-save-status`; after clearing
      the lever a later successful write clears the error and reports `Saved`.
  **fails if:** the error is swallowed, `Saved` shows on failure, the error text differs from
      `Couldn't save this setting: <string>`, the lever is not honoured, or the error persists
      after a later success. **Mutation:** discard the `settingsService.set` result in
      `zoneLayoutStore.ts` — no error renders and the region keeps the prior state.
  - **Edge:** lever set but empty/`''` (inert — normal write); lever set to a non-string (inert);
    error then success; error on the section reset; error while a prior error is shown;
    delete/save-layout error.

## Apps — section reset and Terminal confirm preservation (AC1 / AC2 / AC3 / ST-2)

- [ ] **S3526-6 (R-1.3 / AC1 / ST-2, live) — Apps section-level reset.** Open Settings → Apps; set
      Mission Monitor to Own window; with a live Terminal host open set Terminal to Own window (no
      host: take the no-host arm); read `app-presentation-section-reset`; activate it.
  **Expected:** `app-presentation-section-reset` is a `SettingsResetButton variant="text"` with
      label `SETTINGS_SECTION_RESET_LABEL` (`Reset section to defaults`) as the last row inside the
      existing `Window presentation` group (`apps-group-presentation`) after the app rows — a
      `SettingsSettingRow label="Section defaults"` with row description `Set every app back to
      the main window.` and no feedback/error slots of its own (outcomes ride the per-row slots);
      disabled when no showable non-multi-window app's persisted mode differs from `same-window`;
      activation resets every
      differing showable non-multi-window app to `same-window` through `setAppPresentation` /
      `saveControlSetting(APP_PRESENTATION_KEY, …)` (the persisted `app_window_presentation` map
      reads `same-window` for them), each affected row renders its success sentence
      (`<name> now opens in the main window.`) in `app-presentation-feedback-<id>`, its per-row
      reset becomes disabled, the multi-window row is untouched (still disabled with its note), and
      no pane-level status region renders. With a live Terminal host the Terminal change opens
      `app-presentation-change-dialog` (S3526-7) and Terminal's `app_window_presentation` value is
      unchanged until Confirm; with no live host Terminal commits immediately.
  **fails if:** a differing app stays non-default, the reset writes `new-window`, a pane-level
      `app-presentation-status` region appears, or the Terminal live-host confirm is bypassed.
      **Mutation:** reset only the first differing row — the second row's mode and reset stay
      non-default.
  - **Edge:** all-default state disabled; no-host Terminal; Cancel on the Terminal confirm leaves
    Terminal non-default and the other rows' outcomes surfaced; multi-window app unaffected;
    repeated activation after the reset is a no-op (disabled).

- [ ] **S3526-7 (R-2.2 / AC2 / ST-2, live) — Terminal live-host confirmation stays without
      acknowledgement.** Open the Terminal window from the launcher (live host) → Settings → Apps;
      select `app-presentation-mode-terminal-new-window`; read the dialog; Cancel; re-select and
      Confirm; then drive the per-row reset `app-presentation-reset-terminal` and the section reset
      `app-presentation-section-reset` with Terminal non-default and a live host.
  **Expected:** `app-presentation-change-dialog` is `role="alertdialog"` with
      `app-presentation-change-title` reading `Change where Terminal opens?`,
      `app-presentation-change-consequence` reading `Changing this ends your live terminal
      sessions. They stay resumable — you can reopen them from the previous-sessions list.`, NO
      acknowledgement checkbox (zero `input[type=checkbox]` inside the dialog, no
      `settings-destructive-ack`), Confirm `app-presentation-change-confirm` enabled immediately,
      initial focus on `app-presentation-change-cancel`; Cancel/Escape/dismiss leaves
      `app_window_presentation` unchanged (no `setAppPresentation`, no teardown) and returns focus
      to `app-presentation-mode-terminal-new-window`; Confirm applies the mode. With NO live
      Terminal host the mode change commits immediately and no dialog opens.
  **fails if:** an acknowledgement checkbox appears, Confirm is disabled initially, Cancel writes
      the store, focus drops to `body`, or a dialog opens with no live host. **Mutation:** pass
      `acknowledgeLabel` to the Terminal confirm — a checkbox appears and this row reddens.
  - **Edge:** Cancel via Escape; per-row reset with live host opens the same dialog; section reset
    with live host opens it; no-host Terminal commits without a dialog; pending mode `same-window`
    (focus returns to `app-presentation-mode-terminal-same-window`).

- [ ] **S3526-8 (R-1.7 / R-2.3 / AC1+AC2 / ST-1..ST-5, live + structural) — no default-reset is
      destructive; no other Slice A destructive confirmation.** Activate every new reset on the
      five surfaces and read the DOM during activation; source-read the six Slice A files for
      `SettingsResetButton` / `SettingsDestructiveConfirm` usage and the slice diff.
  **Expected:** every reset is a `SettingsResetButton` with NO `confirmLabel` and NO
      `acknowledgeLabel`: activation applies the reset immediately with one call, renders no
      `settings-reset-dialog` and no `settings-destructive-confirm`, and shows no acknowledgement
      checkbox; the six Slice A files pass no `confirmLabel`/`acknowledgeLabel` to
      `SettingsResetButton`; per-control and section resets are disabled at their defaults where
      defined (S3526-1, S3526-2, S3526-6, S3526-10, S3526-11, S3526-12, S3526-13); the only
      `SettingsDestructiveConfirm` consumers in the
      Slice A files are the existing Layout delete dialog and the existing Apps Terminal confirm;
      SQL Studio settings, Terminal settings and Background capture add no destructive
      confirmation; the Slice B files `DestructiveConfirm.tsx` and `QueryTabs.tsx` are ABSENT from
      the diff.
  **fails if:** a reset opens a dialog or acknowledgement checkbox, a new destructive confirm
      appears on a reset surface, a Slice B file appears in the diff, or a reset is implemented as
      `SettingsDestructiveConfirm`. **Mutation:** give a reset a `confirmLabel` (or add
      `acknowledgeLabel` to a reset) — the dialog/checkbox appears and this row reddens.
  - **Edge:** Apps per-row reset on Terminal with a live host (mode-change confirm, not a reset
    confirm); disabled-at-default resets cannot open anything; reset while another write is in
    flight.

## Background capture — login-entry reset (AC1 / AC3 / ST-3)

- [ ] **S3526-9 (R-1.4 / AC1 / ST-3, live) — Background capture login-entry reset.** Open Settings →
      Background capture on a fresh profile; read `settings-ingest-autostart-reset`; toggle
      `settings-ingest-autostart-toggle` on and re-read; activate the reset.
  **Expected:** `settings-ingest-autostart-reset` is a `SettingsResetButton variant="icon"` with
      label `Reset Start background capture when I sign in to default` in the login-entry
      `SettingsSettingRow`'s reset slot, disabled while loading, unavailable, applying,
      or when `!effectiveOn` (fresh default off); after the toggle is on it is enabled; one
      activation calls `handleToggle(false)` → `setIngestAutostart(false)` → `ingest_autostart_set`
      (backend read-back off), the toggle reads unchecked, the timing line reads `The login item is
      removed. Nothing changes in this session until you quit Fredo.`, `settings-ingest-status`
      announces the off statement, and the reset returns to disabled. Background capture renders NO
      section-level reset (the login-entry reset is the only `SettingsResetButton`).
  **fails if:** the reset is absent, enabled while off/loading/unavailable/applying, writes the
      wrong state, or a second section-reset control renders. **Mutation:** leave the reset enabled
      at the off default — the disabled reading differs.
  - **Edge:** unavailable platform arm (row mounted, toggle + reset disabled,
    `settings-ingest-unavailable`); applying window (disabled); backend rejection (row error
    `settings-ingest-autostart-error` + `settings-ingest-status`, toggle reverts, reset enabled —
    seam, non-AC pin, unit harness); fresh profile off.

## SQL Studio settings — per-control and section resets (AC1 / AC3 / ST-4)

- [ ] **S3526-10 (R-1.5 / AC1 / ST-4, live) — SQL Studio per-control resets.** Open Settings → SQL
      Studio (`settings-nav-database-client.preferences`); read the three resets at fresh defaults;
      set Default row limit `250`, Page size `200` and Confirm destructive off; re-read and activate
      each reset.
  **Expected:** `db-settings-default-row-limit-reset` (label `Reset Default row limit to 100`)
      and `db-settings-page-size-reset` (label `Reset Page size to 100`) compose inside the
      `SettingsControlField` children beside the input, `db-settings-confirm-destructive-reset`
      (label `Reset Confirm destructive statements to on`) sits in the `SettingsSettingRow` reset
      slot; each is a `SettingsResetButton` disabled when the displayed value equals its default (`100` / `100` /
      `true`) and enabled otherwise; activation commits that control's `DEFAULT_DB_CLIENT_PREFS`
      value through `commitPref` / `savePrefs` / `useSettingsWrite` (the persisted
      `Fredo_dbclient_prefs` document holds the default with the other fields unchanged), surfaces
      `Saved` in `db-settings-<control>-feedback` and `db-settings-status`, and disables the reset.
  **fails if:** a reset is absent, enabled at default, commits another control's field, or leaves
      the persisted document non-default. **Mutation:** reset `defaultRowLimit` to a value other
      than 100, or leave the reset enabled at 100 — the value/disabled reading differs.
  - **Edge:** blank/invalid draft in a numeric field; value above the clamp; reset while another
    control's write is in flight; forced write failure (S3526-15 error leg); confirm-destructive
    already true.

- [ ] **S3526-11 (R-1.5 / AC1 / ST-4, live) — SQL Studio section-level reset.** With all three
      prefs non-default read `db-settings-section-reset`; activate it; repeat at the all-default
      state.
  **Expected:** `db-settings-section-reset` is a `SettingsResetButton variant="text"` with label
      `SETTINGS_SECTION_RESET_LABEL` (`Reset section to defaults`) appended after the three
      controls in the existing `VStack` — a `SettingsSettingRow label="Section defaults"` with row
      description `Restore SQL Studio preferences to their defaults; connections, history and
      saved queries are untouched.` whose feedback/error slots are
      `db-settings-section-reset-feedback` / `db-settings-section-reset-error`, disabled when the
      displayed prefs all equal `DEFAULT_DB_CLIENT_PREFS`; activation commits all
      three defaults as ONE `DbClientPrefs` document through `savePrefs` / `useSettingsWrite` under
      the widened source `'sectionReset'` (one write to `Fredo_dbclient_prefs`, all three defaults
      persisted), renders `Saved` in `db-settings-section-reset-feedback` and `db-settings-status`,
      and disables the reset; at all-defaults activation issues no write and changes no status;
      only `Fredo_dbclient_prefs` is touched (connections, history, saved queries and the layout
      document unchanged).
  **fails if:** two writes fire, a field stays non-default, the all-default activation writes, or
      another document is mutated. **Mutation:** commit only the first field or leave the reset
      enabled at defaults — the persisted document or disabled reading differs.
  - **Edge:** all-default no-op; two-of-three non-default; forced write failure (error in
    `db-settings-section-reset-error` + `db-settings-status` alert, persisted document unchanged);
    connections/history present and untouched.

## Terminal settings — per-control and section resets (AC1 / AC3 / ST-5)

- [ ] **S3526-12 (R-1.6 / AC1 / ST-5, live) — Terminal per-control resets.** Open Settings →
      Terminal (`settings-nav-terminal.defaults`); read the two resets at defaults; select
      `opencode` as Default session type; type `C:\tmp` into `terminal-working-directory-input`
      and commit (blur); re-read and activate each reset.
  **Expected:** `terminal-default-type-reset` (label `Reset Default session type to shell`) and
      `terminal-working-directory-reset` (label `Reset Working directory to blank`) compose inside
      the two `SettingsControlField` children; each is disabled when its value equals its default
      (`defaultKind === 'shell'` / the working-directory draft is blank `''`) and enabled
      otherwise; activation commits through the existing `defaultSessionType` / `workingDirectory`
      `useSettingsWrite` controllers (`settingsService.set(DEFAULT_CLI_KEY, 'shell')` /
      `settingsService.set(WORK_DIR_KEY, '')`), the control reads the default (`shell` selected /
      input blank), `terminal-default-type-feedback` or `terminal-working-directory-feedback`
      shows `Saved` and `terminal-settings-status` shows `Saved`, and the reset disables; no live
      terminal session is mutated.
  **fails if:** a reset is absent, enabled at its default, commits to the wrong key, or leaves the
      control non-default. **Mutation:** leave `terminal-working-directory-reset` enabled with a
      blank draft — the disabled reading differs.
  - **Edge:** blank working-directory draft (disabled) while the persisted dir is non-blank;
    `opencode` already selected; reset while the other control's write is in flight; forced write
    failure (error in `terminal-<control>-error` + `terminal-settings-status` alert, persisted key
    unchanged); a live Terminal window open (session untouched).

- [ ] **S3526-13 (R-1.6 / AC1 / ST-5, live) — Terminal section-level reset.** With
      `terminal_default_cli` = `opencode` and `terminal_work_dir` = `C:\tmp`, read
      `terminal-section-reset` and its disabled state; activate; repeat with only one key
      non-default and at all-defaults (read the disabled state at both-defaults).
  **Expected:** `terminal-section-reset` is a `SettingsResetButton variant="text"` with label
      `SETTINGS_SECTION_RESET_LABEL` (`Reset section to defaults`) appended after the `Working
      directory` field in the existing `VStack` — a `SettingsSettingRow label="Section defaults"`
      with row description `Restore Terminal's default session type and working directory; live
      terminal sessions are untouched.` with `terminal-section-reset-feedback` /
      `terminal-section-reset-error`; DISABLED when the displayed default session type equals
      `DEFAULT_KIND` (`'shell'`) AND the displayed working-directory draft is blank
      (`workDir === ''`) — enabled when either value differs (R-1.6); activation commits both
      defaults (`terminal_default_cli` `'shell'`, `terminal_work_dir` `''`) through a third
      `useSettingsWrite` controller attributed to `'sectionReset'` via `settingsService.set`,
      no-ops for any key already at its persisted default (one-key non-default writes only the
      other key; the all-defaults state is a disabled no-op — no write, no status change), surfaces
      `Saved` in `terminal-section-reset-feedback` and `terminal-settings-status`, and leaves every
      live terminal session untouched.
  **fails if:** the reset is enabled at the both-defaults state, a default key is rewritten, the
      non-default key stays, another key is written, or a live session is ended. **Mutation:**
      leave the reset enabled when `defaultKind === 'shell'` and `workDir === ''` (or write both
      keys unconditionally when one is already default) — the disabled/write reading differs.
  - **Edge:** one key at default (enabled, writes only the other key); both at defaults (disabled,
    no write); forced write failure (`terminal-section-reset-error` + status alert, persisted keys
    unchanged); live Terminal window open.

## Status preservation, persistence, suites, gates and live verification (AC3 / AC4)

- [ ] **S3526-14 (R-3.2 / AC3 / ST-2..ST-5, live) — adopted status preserved on Apps, Background
      capture, SQL Studio, Terminal.** Edit and reset a control on each surface; read each
      surface's existing slots/regions; count status-region nodes; drive the
      `SETTINGS_WRITE_FAIL_GLOBAL` error on SQL Studio and Terminal.
  **Expected:** Apps: outcomes render only in `app-presentation-feedback-<id>` /
      `app-presentation-error-<id>` (row slots), ZERO pane-level `app-presentation-status` region,
      section-reset outcomes on each affected row; Background capture: `settings-ingest-status` +
      `settings-ingest-autostart-error` + applying/timing lines, ONE status region; SQL Studio:
      `db-settings-status` + per-control `db-settings-<control>-feedback`/`-error` +
      `db-settings-section-reset-feedback`/`-error`, ONE region; Terminal:
      `terminal-settings-status` + per-control `terminal-<control>-feedback`/`-error` +
      `terminal-section-reset-feedback`/`-error`, ONE region; forced write failure shows
      `Couldn't save this setting: <error>` in the per-control error slot and the section region
      switches to `role="alert"`/`aria-live="assertive"`; no second status mechanism is
      introduced.
  **fails if:** a second status region/mechanism appears, the adopted feedback/error stops
      rendering, or a reset outcome renders in the wrong slot. **Mutation:** add a pane-level status
      region to Apps or render a reset outcome only in the live region — the count/slot reading
      differs.
  - **Edge:** reset while the section is loading (Background capture skeleton); error then success
    on the same control; Apps error path is seam-only (store rejection in the unit harness, non-AC
    pin G-300); Background capture backend rejection seam-only.

- [ ] **S3526-15 (R-3.3 / AC3 / ST-1..ST-5, live + structural) — persistence semantics preserved.**
      Read each persisted key before/after each reset; diff the slice; exercise the Layout
      hydration/dirty/drag/debounce paths; activate resets at defaults.
  **Expected:** no new persisted key and no schema/IPC/backend change: the six keys
      `Fredo_layout_zones`, `app_window_presentation`, `ingest.autostart`, `Fredo_dbclient_prefs`,
      `terminal_default_cli`, `terminal_work_dir` keep their names, shapes and serialization;
      `git diff --name-only origin/main...HEAD -- apps/tauri/src-tauri` is empty; Layout
      hydration/read-failure (`hydrateZoneLayout` / `getZoneLayoutHydrationFailure`), the dirty
      guard, drag suppression and the 150 ms debounce are unchanged; a reset at the default issues
      no write (no `save_setting` call); no caller of `settingsService.set` in the six Slice A
      files discards its result (`zoneLayoutStore.ts` `writePersisted` observes it); no setting is
      silently lost or left unsaved without an error surfaced.
  **fails if:** a key/schema/default changes, a reset at default writes, a result is discarded, or a
      Rust file appears in the diff. **Mutation:** write a new key on reset or leave
      `void … .catch(() => {})` — the diff/error reading differs.
  - **Edge:** fresh profile; existing persisted document with extra layouts/assignments; corrupted
    stored document heals; reload after reset; reset at defaults on all five surfaces.

- [ ] **S3526-16 (R-4.1 / AC4 / ST-1..ST-5, seam + structural) — updated suites + new functional
      tests.** Run `pnpm --filter @fredo/ui test:run` via `run-exitcode.ps1`; read the updated
      colocated suites.
  **Expected:** exit 0 with executed counts quoted; the updated colocated suites cover reset,
      confirmation focus/acknowledgement, cancel-does-nothing and status/error feedback on the
      Slice A surfaces: `LayoutSettings.test.tsx` (the single `layout-save-status` pin re-cut to the
      write-state mapping, the synchronous "Saved" assertions re-cut and owned per G-125),
      `zoneLayoutStore` write-state tests (`ZoneLayoutWriteState`/`resetZoneLayoutDefaults`),
      `AppPresentationSettings.test.tsx` (section reset, Terminal confirm no-ack),
      `IngestAutostartSettings` suite (login-entry reset), `DatabaseClientSettings` suite
      (per-control + section resets), `TerminalSettings` suite (per-control + section resets); no
      assertion weakened, disabled or deleted; any refreshed assertion owned per G-125 in the
      developer verification comment.
  **fails if:** a named suite is missing or red, an assertion is weakened/deleted, or a new
      behaviour has no test. **Mutation:** delete the reset case — the coverage reading differs.
  - **Edge:** full run's red count zero; the updated suites run inside the full run; test-local
    mocks refreshed only where the new controls require.

- [ ] **S3526-17 (R-4.2 / AC4 / ST-1..ST-5, structural) — gates and token contract.** Run
      `pnpm --filter @fredo/ui build`, `pnpm --filter @fredo/ui contrast:gate`,
      `pnpm --filter @fredo/ui composition:gate` via `run-exitcode.ps1`; literal-grep the six Slice
      A files for hex/rgb/rgba/hsl/hsla and `var(--x)NN`; read `AUDITED_FILES` in
      `SettingsSurface.theming.test.tsx`.
  **Expected:** `build` exits 0 with zero TypeScript errors; `contrast:gate` and `composition:gate`
      exit 0; zero hex/rgb/rgba/hsl/hsla colour literals and zero `var(--x)NN` alpha-appends in
      `LayoutSettings.tsx`, `zoneLayoutStore.ts`, `AppPresentationSettings.tsx`,
      `IngestAutostartSettings.tsx`, `DatabaseClientSettings.tsx`, `TerminalSettings.tsx`; no
      `NativeSelect`; no Rust/backend build change.
  **fails if:** any gate exits non-zero, a TS error appears, a colour literal/alpha-append appears
      in a Slice A file, or a `NativeSelect` is added. **Mutation:** paint a `#fff` literal on a
      reset button — the literal grep reddens.
  - **Edge:** comment issue-refs exempt; `tint()` is not a literal; narrow window composition
    bounds.

- [ ] **S3526-18 (R-4.3 / AC4 / ST-1..ST-5, live) — runtime verification.** Execute the live rows
      S3526-1..S3526-15 on the built served tree at the `Tested commit:`; keep rendered-webview
      receipts (DOM snapshots, computed-style/geometry reads, screenshots attached to the posted
      `## Tests Runs`); read back persisted document values.
  **Expected:** every live row carries a rendered-webview receipt on the served tree at the tested
      commit; the error paths are driven through the shipped `SETTINGS_WRITE_FAIL_GLOBAL` lever
      (S3526-5) and the seam-only rejection paths (Apps/Background capture, unit harness);
      persisted values are read back from `localStorage` and the AppStore (`get_setting`); NO
      `telemetry_spans` leg is bound (this feature ships no OTLP producer, G-256); the posted
      `## Tests Runs` comment is the non-draft record.
  **fails if:** a live row is claimed PASS from source reading alone, a row is omitted, or the
      tested commit is not the served tree. **Mutation:** report a live row without its rendered
      receipt — the evidence check reddens.
  - **Edge:** screenshots in dark `classic`, light `light-default` and a custom accent; re-run on
    the tested tree if the branch moved.

## Perceptual a11y rows (single-sourced definitions in `playbooks/qa-expert.md`)

- [ ] **S3526-19 (A11Y-FOCUS / AC4 / ST-1..ST-5, live) — focus visibility.** Both shipped presets
      (light `light-default`, dark `classic`) and a custom accent; drive the EXPLICIT focus action
      (`.focus()` via `tauri_webview_execute_js`, never a Tab traversal — G-629). Theme-token-scored
      drive list (recipe-mapped controls ONLY): the reset triggers `layout-enabled-reset`,
      `layout-active-reset`, `layout-section-reset`, `layout-gap-reset`, `layout-chord-reset`,
      `app-presentation-section-reset`, `app-presentation-reset-<id>`,
      `settings-ingest-autostart-reset`, `db-settings-default-row-limit-reset`,
      `db-settings-page-size-reset`, `db-settings-confirm-destructive-reset`,
      `db-settings-section-reset`, `terminal-default-type-reset`,
      `terminal-working-directory-reset`, `terminal-section-reset`; the dialog buttons
      `layout-delete-cancel`, `layout-delete-confirm`, `app-presentation-change-cancel`,
      `app-presentation-change-confirm`; the inputs `layout-gap-input`,
      `terminal-working-directory-input`, `db-settings-default-row-limit`, `db-settings-page-size`;
      the selects `layout-active-select`, `layout-chord-select`; the switches
      `layout-enabled-toggle`, `settings-ingest-autostart-toggle`,
      `db-settings-confirm-destructive`; the RadioCard items
      `app-presentation-mode-<id>-same-window` / `-new-window`, `terminal-default-type-shell` /
      `-opencode` / `-copilot`. Presence-only drive (NOT token-scored): `layout-delete-ack`.
  **Expected — recipe-mapped controls (token-scored):** each focused control shows a computed
      focus indicator (outline / box-shadow) that DIFFERS from its unfocused baseline; the
      indicator colour resolves from the theme focus token `accent.focusRing` =
      `var(--accent-strong)` (contract token `apps/ui/src/app/theme/contract/tokens.ts:171-178`),
      NEVER the framework's stock `--chakra-colors-color-palette-focus-ring` (gray `#a1a1aa`), in
      both presets and a custom accent; observed mechanism per recipe path — reset triggers and
      dialog Cancel/Confirm buttons (`theme.recipes.button.base.focusRingColor: 'accent.focusRing'`,
      `system.ts:198`); switches (`slotRecipes.switch.variants.variant.solid.control.focusRingColor:
      'accent.focusRing'`, `system.ts:399`); RadioCard items
      (`slotRecipes.radioCard.base.item['&:has(input:focus-visible)']` outline 2px solid
      `accent.focusRing`, `system.ts:417-427`); inputs (`input` recipe `--focus-color:
      'colors.accent.focusRing'`, `system.ts:245`); selects (shared `selectRecipe._focus`
      (`outline: none`, `borderColor: accent.border`, `boxShadow: 0 0 0 1px var(--accent-primary)`);
      zero component-level `_focus`/`_focusVisible` overrides in the six Slice A files.
  **Expected — `layout-delete-ack` (presence only):** the focused checkbox shows a non-empty
      computed focus indicator (outline / box-shadow) that differs from its unfocused baseline; the
      checkbox is the shared `SettingsDestructiveConfirm`'s `Checkbox.Root` (Chakra
      `checkmarkRecipe` `focusVisibleRing: "outside"`, with no `system.ts` checkbox mapping), so
      its stock `colorPalette.focusRing` ring is ACCEPTED for this row — it is the #3488-owned
      shared primitive / theme-owner gap recorded in `## Risks & Mitigations`, NOT scored as a
      failure and NOT claimed to resolve `accent.focusRing`.
  **fails if:** for a recipe-mapped control, no computed focus indicator difference appears, the
      indicator resolves to the stock gray `#a1a1aa` in any preset, the control has no ring, or a
      component-level `_focus` override suppresses the recipe ring; for `layout-delete-ack`, NO
      visible focus indicator appears at all (a stock-palette ring does NOT redden this row).
      **Mutation:** drop `focusRingColor: 'accent.focusRing'` from the button recipe (falls to the
      stock palette gray) or add `_focus={{ boxShadow: 'none' }}` on a reset — the computed ring
      differs; remove the checkbox's focus ring entirely — the presence reading reddens.
  - **Edge:** focus an icon reset whose control is disabled (no ring expected, not a failure); both
    dialog Cancel and Confirm; the ack checkbox control is judged for visible-ring presence ONLY
    (stock-palette ring accepted, the theme-owner gap is in Risks); the two selects; accent changed
    live while focused; the focus step asserted before each read.

- [ ] **S3526-20 (A11Y-REDUCED-MOTION / AC4 / ST-1..ST-5, live + structural) — reduced motion.** Read
      `matchMedia('(prefers-reduced-motion: reduce)').matches` and the loaded CSSOM (reduce rules)
      on the served tree; read the owning unit pins.
  **Expected:** the loaded CSSOM carries `@media (prefers-reduced-motion: reduce)` /
      `_motionReduce` suppression for every animated surface the Slice A controls use: the
      `SettingsResetButton`/`SettingsDestructiveConfirm` dialog Content
      (`SettingsSectionPrimitives.tsx:608,803`, `transition/animation: none`), the primitives'
      chevron transition, the switch slot recipe control + thumb (`system.ts:400,403`), the
      RadioCard `ItemControl` 150 ms transition (`AppPresentationSettings.tsx:159-160`
      `_motionReduce={{ transition: 'none' }}`), the skeleton pulse (`SettingsSectionStates.tsx`
      `_motionReduce={{ animation: 'none' }}`); the six Slice A files add NO unguarded
      animation/transition (only the existing `AppPresentationSettings.tsx` transition, suppressed);
      the owning unit pins are green: `SettingsSectionPrimitives.test.tsx` (4 `_motionReduce`),
      `SettingsSectionStates.test.tsx` (3), `globalFocusVisible.test.ts` (`motionReduce` pins),
      `SettingsSurface.theming.test.tsx`; the live OS-preference flip is undrivable (named
      limitation) — preference read + CSSOM + product-unit pins are the receipts.
  **fails if:** a named transition/animation still runs under the reduce rule and no owning unit
      pin carries the suppression, or a Slice A file adds an unguarded animation. **Mutation:**
      remove `_motionReduce` from the RadioCard `ItemControl` or the dialog Content — the CSSOM
      rule disappears and the unit pin reddens.
  - **Edge:** `matchMedia` reads `false` on the test host (preference read quoted, not flipped);
    reduced-motion suppression for the `selectRecipe` transition (none declared); dialog open/close
    under reduce.

- [ ] **S3526-21 (A11Y-TARGET-SIZE / AC4 / ST-1..ST-5, live) — minimum target size.**
      `getBoundingClientRect()` once per rendered interactive control (theme-independent) across
      the five Slice A surfaces: every `SettingsResetButton` (icon variant and text variant), the
      `layout-delete-ack` clickable target — the `Checkbox.Root` label row (label + control), NOT
      the 20×20 `Checkbox.Control` box — dialog Cancel/Confirm, the switches
      (`layout-enabled-toggle` control track, `settings-ingest-autostart-toggle` control,
      `db-settings-confirm-destructive-control`), the inputs and selects (`layout-gap-input`,
      `layout-active-select`, `layout-chord-select`, `terminal-working-directory-input`,
      `db-settings-default-row-limit`, `db-settings-page-size`), the RadioCard `ItemControl` cards
      (`app-presentation-mode-<id>` options, Terminal `CliOption` cards).
  **Expected:** each interactive control measures ≥ 24×24 CSS px in both dimensions (icon reset ≥
      24×24, text reset `minH` 32, dialog buttons `minH` 32, RadioCard cards `minH` 32, switches ≥
      24×24 on the control track, inputs/selects ≥ 24 tall, the `layout-delete-ack` `Checkbox.Root`
      label row ≥ 24×24 — the label text is the accessible name and toggles the checkbox); record
      every measured pair; the acknowledgement checkbox's visible `Checkbox.Control` (`size="md"` →
      `boxSize="5"` = 20×20 CSS px, inside the #3488-owned `SettingsDestructiveConfirm`, not edited
      in Slice A) is recorded as CONTEXT ONLY and is NEVER scored as a failure; a decorative
      element of the same size (the 14 px `LuRotateCcw` icon inside the icon reset, `aria-hidden`)
      MUST NOT fail.
  **fails if:** any interactive control measures below 24 in either dimension (e.g. a 20×20 icon
      reset or a 20 px switch track), or a decorative element is scored as a failure, or the 20×20
      `Checkbox.Control` is scored as a failure (the measured target is the `Checkbox.Root` label
      row). **Mutation:** drop the `minW`/`minH` 24 px floor on the icon reset — the measured box
      drops below 24.
  - **Edge:** measure once (theme-independent); disabled controls still measured for size; the
    `SettingsStatusRegion` is visually hidden and not an interactive control; the 20×20
    `Checkbox.Control` recorded as context only; narrow window.

- [ ] **S3526-22 ([pin] Settled Defaults / AC4 / ST-1..ST-5, live) — rendered design pin.** Read the
      resolved rendered values of each pinned trait individually (computed style +
      `getBoundingClientRect`) on the built served tree in dark `classic`, light `light-default`
      and a custom accent: the reset trigger (`layout-enabled-reset`, `layout-section-reset`,
      `settings-ingest-autostart-reset`, `db-settings-section-reset`, `terminal-section-reset`,
      plus the retained `layout-gap-reset` / `layout-chord-reset`), the `Section defaults` row
      label, the delete-layout dialog Content and its acknowledgement checkbox.
  **Expected — spacing/radius:** the control+reset `HStack gap={2}` computes `gap` = `spacing.2` =
      0.5rem = 8 px; the reset trigger `borderRadius="md"` computes `border-radius` =
      `var(--chakra-radii-md)` = `radii.md` = 0.375rem = 6 px — REJECTING the framework's stock
      `var(--chakra-radii-l2)` = `{radii.sm}` = 0.25rem = 4 px; the icon reset computes
      `min-width`/`min-height` = 24 px with `padding` = `spacing.1` = 0.25rem = 4 px (`p={1}`); the
      text reset computes `min-height` = 32 px, `size="xs"` → `height`/`min-width` = `sizes.8` =
      2rem = 32 px and horizontal `padding` = `spacing.2.5` = 0.625rem = 10 px.
  **Expected — typography:** the `Section defaults` row label (`SettingsSettingRow` `Field.Label`)
      computes `font-size` = `fontSizes.sm` = 0.875rem = 14 px at `font-weight` 500 (`fg.default`);
      the text reset label computes `textStyle.xs` = `fontSizes.xs` = 0.75rem = 12 px (line-height
      1rem = 16 px) at `font-weight` 500; the icon reset's accessible name is its `label` prop
      (`aria-label` + `title`, the binding label quoted in S3526-1..S3526-13).
  **Expected — motion-or-state:** a disabled reset computes `cursor: not-allowed`, its text colour
      resolves `fg.subtle` → `var(--text-subtle)` (live preset-resolved colour quoted) and
      `opacity` = 1 — REJECTING the framework's stock `layerStyle: disabled` 0.5 opacity wash —
      with `borderColor: border.subtle` on the icon variant; the slice adds NO transition/animation
      to any reset trigger (source pin: the six Slice A files declare no `transition`/`animation`
      prop on a `SettingsResetButton`; the trigger's computed `transition-property` is the shipped
      `button` recipe base's own `background-color, border-color, color, fill, stroke, opacity,
      box-shadow, translate, transform` at `transition-duration: 200ms`, NOT a slice-added
      transition; the disabled flip is a synchronous `disabled` attribute + `_disabled` paint on
      the same commit); the shared `SettingsDestructiveConfirm` `Dialog.Content` carries
      `_motionReduce` (`transition: none`, `animation: none` under `@media
      (prefers-reduced-motion: reduce)`); no new animation. The live receipt is the RENDERED
      computed value in each scored preset (G-644); the committed component pins
      (`SettingsSectionPrimitives.test.tsx`, `globalFocusVisible.test.ts`,
      `SettingsSectionStates.test.tsx`) are the token-reference companion.
  **fails if:** any pinned trait resolves to the framework's stock default — `border-radius` =
      `var(--chakra-radii-l2)` 4 px (or an omitted/0 px radius), `gap` 0/4 px instead of 8 px, the
      row label off `fontSizes.sm` / weight 400, a disabled reset with `opacity` 0.5 / `cursor` not
      `not-allowed` / colour off `var(--text-subtle)`, a slice-added transition on a reset trigger,
      or the dialog Content losing its `_motionReduce`. **Mutation:** omit `borderRadius="md"` on
      the reset `Button` (falls to the stock `l2` 4 px) or drop `_motionReduce` from the dialog
      Content — the computed value differs.
  - **Edge:** each scored preset dark `classic` / light `light-default` / custom accent; icon and
    text reset variants; the disabled state at default; the `Section defaults` row label; narrow
    window; the dialog open under reduce.

## Regression

- [ ] **S3526-R1 (AC1 / AC3 / ST-1..ST-5, structural + live) — the non-goals hold.** Read the slice
      diff; read `SettingsSectionPrimitives.tsx`, `SettingsSectionStates.tsx`, `useSettingsWrite.ts`,
      `applications/settings/index.tsx`, `settingsCatalog.ts`, `appPresentationStore.ts`,
      `ingestAutostartStore.ts`, `database-client/lib/storage.ts`, `terminal/sessionModel.ts`,
      `terminal/settings.ts`, `zoneLayout.ts`.
  **Expected:** the shared primitives and write plumbing are byte-unchanged (consumed verbatim);
      `settingsCatalog.ts` is byte-unchanged (existing anchors/testids retained; new testids
      additive); `appPresentationStore.ts`, `ingestAutostartStore.ts`, `storage.ts`,
      `sessionModel.ts`, `terminal/settings.ts` and `zoneLayout.ts` defaults (`DEFAULT_ZONE_GAP`
      8, `DEFAULT_ZONE_CHORD` `'alt'`, `DEFAULT_APP_PRESENTATION` `'same-window'`,
      `DEFAULT_INGEST_AUTOSTART_VIEW`, `DEFAULT_DB_CLIENT_PREFS`, `DEFAULT_KIND` `'shell'`) are
      unchanged; the six persisted keys keep their names/serialization; zero Rust files touched; no
      new chord/listener; `AGENTS.md`, `opencode.json`, `docs/**`, `research/**` and the Slice B
      files (`VoiceInputSettings.tsx`, `CompanionSettingsPanel.tsx`, `CompanionContext.tsx`,
      `BackgroundSettings.tsx`, `backgroundStore.ts`, `DestructiveConfirm.tsx`, `QueryTabs.tsx`)
      are absent from the diff.
  **fails if:** a non-goal file changes, a default/key/schema changes, a Slice B file or a
      human-owned/out-of-scope doc appears in the diff, or a retired surface reappears.
      **Mutation:** edit `SettingsSectionPrimitives.tsx` (a #3488-owned file) or a Slice B file —
      the diff reddens.
  - **Edge:** the #3496/#3497/#3498 sibling extension files remain green; no assertion weakened.

- [ ] **S3526-R2 (AC4 / ST-1..ST-5, live + structural) — no re-render loop / console clean; sibling
      suites green.** Open/close Settings, switch sections, reset a control on each Slice A
      surface, switch theme/accent; read `tauri_read_logs(source="console", lines=50)`; run the
      sibling Settings suites (`settingsCatalog.test.ts`, `settingsService.test.ts`,
      `SettingsSurface.*`, `SettingsSectionPrimitives.test.tsx`,
      `SettingsSectionStates.test.tsx`, `SettingsSectionShell.test.tsx`).
  **Expected:** no `Error:`, `Uncaught` or `Maximum update depth exceeded`; no effect/memo
      dependency on array `.length`/fresh objects; the section stays responsive; the sibling
      suites run and pass with counts quoted; no existing assertion weakened/disabled/deleted (any
      refreshed assertion owned per G-125).
  **fails if:** any console error or re-render loop appears, a sibling suite is red or deleted, or
      an assertion is weakened. **Mutation:** add a `useEffect` on an array `.length` — the console
      error appears.
  - **Edge:** rapid section churn; reset while a theme switch is in flight; the Companion not-ready
    gate in the same shell.

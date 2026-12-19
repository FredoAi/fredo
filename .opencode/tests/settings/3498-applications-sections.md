# settings — #3498 Applications group (Apps + Third-party apps) extension

> Extension of the **settings** feature domain for pipeline feature **#3498** (the Applications
> group — static Apps + Third-party apps — of the #3471 Settings section design language). These
> rows extend `functional.md` — the executable checklist for the two panes rebuilt onto the landed
> shared section primitives. Row ids `S3498-n` are PROVISIONAL (G-549; re-read the folder tail
> before promoting: functional tail `F-191`, regression tail `R-49`, smoke tail `S-33`, exploratory
> tail `E-40`, read at `c281de6b80f88be84a3e1caff99b143adf30a5d3`).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3498/triage.md`. Owning sub-tasks:
> **ST-1** (`AppPresentationSettings.tsx` + the `settingsCatalog.ts` apps entry), **ST-2**
> (`InstalledAppsSettings.tsx` + `AUDITED_FILES` + `docs/ARCHITECTURE.md:1676`), **ST-3**
> (`RemoveInstalledAppDialog.tsx` adapter). The Apps-pane rows also live in
> `.opencode/tests/app-window-presentation/functional.md` (`F-7`..`F-13`); the Third-party rows
> also live in `.opencode/tests/installable-apps/functional.md` (`F-14.1`..`F-14.10`) and
> `.opencode/tests/installable-apps/regression.md` (`R-14.1`..`R-14.2`).
>
> **Verification policy: live** — rendered-webview receipts (`tauri_webview_dom_snapshot`,
> `tauri_webview_execute_js` DOM / computed-style / geometry reads, `tauri_webview_screenshot`
> attached to the posted `## Tests Runs`) on the served tree at the `Tested commit:`. This feature
> ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** every live row is taken on the built served tree at the `Tested
> commit:` of the round's `## Tests Runs` verdict; seam rows are taken on the pristine tree at the
> same commit in the vitest harness named; structural rows name the pristine tree at the same
> commit.
>
> **Binding surfaces (landed #3471 foundation, consumed verbatim):** `SettingsSectionHeader`
> (`variant="heading"` renders the content-mode `<h2 data-testid="settings-section-title">` +
> `settings-section-description`), `SettingsSectionGroup` (a `<Box>` whose `<h3>` carries
> `headingTestId`; body stack `gap={3}` = 12 px; description hook), `SettingsSettingRow` (label
> `fontSize="sm"` / `fontWeight={500}`, description `fontSize="sm"` `fg.muted` `lineHeight="short"`,
> `error` → `Field.ErrorText role="alert"` + `errorTestId`, `feedback` → `Box role="status"` +
> `feedbackTestId`, `reset` slot, `controlTestId`, root `py={3}` + `columnGap={3}` = 12 px),
> `SettingsResetButton` (icon variant `minW="24px" minH="24px"`, text variant `minH="32px"`,
> `borderRadius="md"`; without `confirmLabel` one activation calls `onReset` once),
> `SettingsDestructiveConfirm` (`role="alertdialog"`, Content `borderRadius="md"`, initial focus
> Cancel, `finalFocusEl` = `triggerRef` when connected else the section `h2`, footer Buttons
> `minH="32px"` with NO `borderRadius` prop — #3471 foundation, not edited by this slice),
> `SettingsLoadingSkeleton` (`role="status" aria-busy="true"`, 3 rows, `_motionReduce`),
> `SettingsEmptyState` (static inset block, `borderRadius="md"`, NO `role="status"`),
> `SettingsErrorState` (`role="alert"` + `aria-live="assertive"`, `dataAttributes`, `action`,
> `borderRadius="md"`). Pane roots: `VStack gap={6}` = 24 px.

## Design pin, structure and copy (AC1 / ST-1, ST-2)

- [ ] **S3498-1 (AC1 / AC4 / ST-1, ST-2) — `[pin]` the rendered design direction
      `Applications-group shared section language` on BOTH panes.** Open Settings → Apps, then
      Settings → Third-party apps, on the built served tree; read the resolved rendered values of
      each pinned trait individually (computed style + `getBoundingClientRect`).
  **Expected — spacing:** pane roots `app-presentation-settings` and `installed-apps-pane`
      `gap={6}` = 1.5rem = 24 px; each `SettingsSectionGroup` body stack `gap={3}` = 0.75rem =
      12 px; each `SettingsSettingRow` root `py={3}` + `columnGap={3}` = 12 px; NO `gap={0}` /
      `p={0}` / `px={5}` pane wrapper survives.
  **Expected — radius:** carrier-owned controls (`RadioCard.ItemControl` `borderRadius="md"`, and
      every carrier `Button`: install, development, enable/disable, Remove, consent Allow/Revoke,
      Retry, addon Choose/Clear) and the primitive-owned blocks (`SettingsResetButton`,
      `SettingsDestructiveConfirm` Content, `SettingsEmptyState`, `SettingsErrorState`,
      `SettingsLoadingSkeleton` bars) resolve to `var(--chakra-radii-md)` = `radii.md` = 0.375rem =
      6 px — NEVER the stock `var(--chakra-radii-l2)` = 0.25rem = 4 px. The shared
      `SettingsDestructiveConfirm` footer Buttons are NOT scored (no `borderRadius` prop there —
      #3471 foundation, out of this slice).
  **Expected — typography:** one `<h2>` per pane (`SettingsSectionHeader`, `Heading as="h2"
      size="md"`), `<h3>` per group (`SettingsSectionGroup`, `Heading as="h3" size="sm"
      fontWeight={600}`), no skipped level; row label `fontSize="sm"` = `fontSizes.sm` =
      0.875rem = 14 px at `fontWeight={500}`; description `fontSize="sm"` `fg.muted`; feedback
      `fontSize="xs"`; error `fontSize="sm"`.
  **Expected — motion-or-state:** 150 ms ease background/border transitions only, each with a
      reduced-motion suppression (`_motionReduce`); skeletons static under reduced motion; state
      is word + shape + tint — row feedback `role="status"`, errors `role="alert"`,
      `SettingsErrorState` `role="alert"` + `aria-live="assertive"`, install success
      `role="status" aria-live="polite"`, decline `role="alert"`; NO pane-level
      `app-presentation-status` region.
  **fails if:** any trait resolves to the stock framework default — `gap={0}`/`px={5}` rhythm, a
      carrier control computing to `var(--chakra-radii-l2)` (4 px) instead of
      `var(--chakra-radii-md)` (6 px), a carrier-local `<Heading>` painting a second heading, a
      row label resolving off `fontSizes.sm`, an unguarded 150 ms transition, or a colour-only
      state / a surviving `app-presentation-status`.
  **Mutation that must redden it:** omit `borderRadius="md"` on a carrier `Button` (falls to stock
      `radii-l2` 4 px) or revert a row to the old `Box` `px={5}` wrapper — the measured value
      differs.
  - **Edge:** light `light-default`, dark `classic` and a custom accent; narrow window; long label.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live).** `tauri_webview_execute_js`
    computed-style/geometry reads on the served tree: `app-presentation-settings` root gap 24px; group body
    gap 12px; row py 12px + columnGap 12px; `RadioCard` ItemControl radius 6px / minH 32px; reset icon
    radius 6px; dialog Content radius 6px; `settings-section-title` h2 16px/600 Lexend; h3 14px/600; row
    label 14px/500; description 14px. ItemControl transition `background 0.15s, border-color 0.15s` with
    loaded-CSSOM `@media (prefers-reduced-motion: reduce)` rules `.css-1b7qm27/.css-gk16xh { transition: none }`;
    state roles status/alert; no `app-presentation-status`. Themes: dark `classic` (default), `light-default`
    preset (`--body-bg:#ffffff`, accent `#00d1d1`) and custom accent (`--accent-primary:#2563eb` override) —
    screenshots `e2e/apps-dark-classic.png`, `apps-light-default.png`, `apps-custom-accent.png`,
    `third-party-dark-classic.png`/`-light-default.png`/`-custom-accent.png` (draft dir `.opencode/tmp/3498/`);
    theme restored to classic base + `rgb(147,51,234)` accent.

- [ ] **S3498-2 (AC1 / ST-1, ST-2) — both panes render through the shared primitives with exactly
      ONE heading each.** DOM-snapshot each pane region.
  **Expected — Apps:** `app-presentation-settings` root; `settings-section-title` `<h2>` reading
      `Apps` + `settings-section-description` reading `Choose where each app opens. Changes apply
      immediately.`; one `apps-group-presentation` group (`h3` `Window presentation` + the group
      description); one `SettingsSettingRow` `app-presentation-row-<id>` per showable app with the
      retained radio group `app-presentation-mode-<id>` (hidden inputs
      `app-presentation-mode-<id>-same-window` / `-new-window`), label span
      `app-presentation-row-<id>-label`, description hook `app-presentation-description-<id>`,
      and the multi-window note `app-presentation-multi-window-note-<id>` for a factory row.
  **Expected — Third-party:** `installed-apps-pane` root; `settings-section-title` `<h2>` reading
      `Third-party apps` + `settings-section-description`; groups `installed-apps-group-add`
      (`h3` `Add a third-party app`), `settings-addon-folder-block` (h3 hook
      `settings-addon-folder-heading`), `installed-apps-group-installed` (`h3` `Installed
      third-party apps`), `installed-apps-consent-section` (h3 hook
      `installed-apps-consent-heading`); the verdict slot and `installed-apps-limitations` are
      direct pane children OUTSIDE every group.
  **fails if:** a group testid is absent, a carrier-local `<Heading>` paints a second section
      heading, the retired label `Installed applications` is rendered or announced, or the
      verdict/limitations nodes sit inside a group.
  **Mutation:** revert a carrier's header to its pre-change `<Heading>` block — the shared hook
      disappears and a second heading level appears.
  - **Edge:** a row's description with a block element nested in the primitive's `<Text>`.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live).** Apps pane DOM snapshot: `settings-section-title` h2
    "Apps" + `settings-section-description` "Choose where each app opens. Changes apply immediately.";
    `apps-group-presentation` h3 "Window presentation" + group description; 5 `app-presentation-row-<id>`
    (database-client, mission-monitor, settings, terminal, wireframe) with retained
    `app-presentation-mode-<id>`, `-same-window`, `-new-window`, label span id, description hook. Third-party
    pane DOM: `installed-apps-pane` root; h2 "Third-party apps" + description; groups
    `installed-apps-group-add` (h3 "Add a third-party app"), `settings-addon-folder-block` (h3 hook
    `settings-addon-folder-heading` "Addon folder"), `installed-apps-group-installed` (h3 "Installed
    third-party apps"), `installed-apps-consent-section` (h3 hook "What each application can reach");
    `installed-apps-limitations` and the verdict slot are direct pane children; retired label
    `Installed applications` absent from rendered text; no carrier-local Heading.

- [ ] **S3498-3 (AC1 / ST-1, ST-2) — content-heading mode, nav ids/labels/testids and the
      Applications-group order are unchanged.** Open each section from the sidebar; search
      `reset to default`.
  **Expected:** the shell focuses the pane's own `<h2>` (`settings-section-title`) on navigation
      (no `settings-section-heading` for either section); the sidebar keeps `settings-nav-apps`
      label `Apps` and `settings-nav-installed-apps` label `Third-party apps`, in that order in
      the Applications group; `settingsCatalog.ts` keeps `apps` (`order: 0`, `heading:
      'content'`, `testId: 'settings-nav-apps'`, keywords + `reset` / `reset to default`,
      settingLabels `Main window`, `Own window`, then the new `Reset to default`, no anchors) and
      `installed-apps` (`order: 1`, `heading: 'content'`, `testId:
      'settings-nav-installed-apps'`, keywords and the ten settingLabels with their anchors
      byte-identical to the base); activating the `Reset to default` search sub-line opens Apps.
  **fails if:** the shell heading renders for a content-mode section, a nav id/label/testid is
      renamed, `Installed applications` reappears as rendered/announced copy, the order flips, or
      the apps entry lost the new label/keywords.
  **Mutation:** rename the installed-apps `label` or drop the `reset` keyword — the nav label or
      the search drive reddens.
  - **Edge:** search `reset` returns the Apps sub-line once; anchor search for an addon-folder
      label lands on the button (see S3498-9).
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live).** After nav to Apps the active element is the pane's
    own `<h2>` (`settings-section-title` "Apps"); no `settings-section-heading` node; sidebar group order
    general → companion → agent-data → applications → about; Applications group navs `settings-nav-apps`
    "Apps" then `settings-nav-installed-apps` "Third-party apps" (then sublist `database-client.preferences`
    "SQL Studio", `terminal.defaults` "Terminal"). Search drive: typing `reset` returned
    `settings-search-result-apps` → `settings-search-setting-apps-0` "Reset to default"; activating it
    opened Apps (`app-presentation-settings` present, h2 focused). `settingsCatalog.ts` diff vs base
    `c281de6b` touches ONLY the `apps` entry (keywords `reset`/`reset to default`, `Reset to default` label);
    `installed-apps` entry byte-identical.

## Confirmation, reset, grants and states (AC2 / AC3 / ST-1, ST-2, ST-3)

- [x] **S3498-4 (AC2 / ST-3) — removal is confirmed through `SettingsDestructiveConfirm`; Cancel
      returns focus to the Remove control; success hands focus on.** Install a package fixture;
      click `installed-apps-remove`; read the dialog; press `installed-apps-remove-cancel`; repeat
      and press `installed-apps-remove-confirm`.
  **Expected:** `installed-apps-remove-dialog` is `role="alertdialog"` with `aria-modal="true"`;
      initial focus on `installed-apps-remove-cancel` (label `Cancel`); title hook
      `installed-apps-remove-title` reads `Remove <displayName>?`; disclosure hook
      `installed-apps-remove-disclosure` reads `removalDisclosureSentence(entry)` verbatim (both
      variants: `data.tables`-declaring → `… Its stored data is kept, in the tables it declared.`;
      otherwise → `… Nothing of its own is removed. Its stored data is kept.`); confirm hook
      `installed-apps-remove-confirm` label `Remove application`; nothing is removed before
      Confirm. Cancel/Escape: nothing removed, settled `document.activeElement` is the
      `installed-apps-remove` button that opened it (not `<body>`, not the section `<h2>`).
      Confirm (with ≥2 registry apps): the removed entry is gone and the settled focus (after the
      parent rAF — the settled target, not a transient frame) is the NEXT row's toggle, else
      `installed-apps-install-button`.
  **fails if:** the dialog is `role="dialog"`, Confirm holds initial focus, the disclosure renders
      only after Confirm, `installed-apps-remove-dialog-heading` / `REMOVE_DIALOG_HEADING_ID` is
      still the `aria-labelledby` target, focus lands on `<body>`/`h2`, or a cancel removes
      anything.
  **Mutation:** omit the `triggerRef` pass-through (ST-3 adapter) — the primitive falls back to the
      section `h2`.
  - **Edge:** Escape dismisses; removal refusal closes the dialog and reports in
      `installed-apps-action-refusal`; last-row removal lands on the install button.
  - **Round 1 (b60a94b, env `spec3498`) — FAIL (live) — the settled post-removal focus is the section
    `<h2>`, not the next row's toggle / the install control.** Expected: after a successful Confirm
    (with ≥2 registry apps) the settled `document.activeElement` is the NEXT row's toggle, else
    `installed-apps-install-button`. Actual: leg 1 — `qa3146-app-b` (first row, newest-first order)
    removed → focus log shows `in installed-apps-disable` (next row's toggle) at ts 1797663992041
    **then** `in BUTTON installed-apps-remove-cancel` → `in H2 settings-section-title` (settled);
    leg 2 — `qa3147-valid` (last registry row, next row is an addon row with no toggle) removed → log
    `in BUTTON installed-apps-install-button` at ts 1797664054690 **then** Cancel → `in H2
    settings-section-title` (settled; re-read seconds later still H2). Both legs: the removed entry IS
    gone from `installed-apps-list` (9 → 8 → 7 entries), the dialog closes, nothing else breaks.
    Cause (read): `handleRemoveConfirm`'s rAF focuses `toggleRefs.get(nextId) ?? installButtonRef`,
    then `SettingsDestructiveConfirm`'s close effect (`SettingsSectionPrimitives.tsx:749-762`) runs
    with `triggerRef.current` (the removed row's Remove button) disconnected → falls back to
    `document.querySelector('h2')` and focuses the section `<h2>`; the dialog's restoreFocus
    re-focuses Cancel in between. The seam test (`InstalledAppsSettings.test.tsx:1208` "confirm hands
    focus to the next row toggle after a successful removal") passes in jsdom where Ark's dialog focus
    restore does not run — it is not a live receipt for this clause. Repro: install two registry
    packages (`installed_app_install{archivePath}` from `main`), open Settings → Third-party apps,
    click `installed-apps-remove` on the first row → `installed-apps-remove-confirm`; read
    `document.activeElement` (instrument `focusin` on `document` to see the transient toggle focus).
    Everything else in S3498-4 PASSES live: `installed-apps-remove-dialog` `role="alertdialog"`
    `aria-modal="true"`, `aria-labelledby` = generated id (no `installed-apps-remove-dialog-heading`
    element, no `REMOVE_DIALOG_HEADING_ID`), initial focus `installed-apps-remove-cancel` (label
    "Cancel", 40px tall), title `installed-apps-remove-title` "Remove QA3146 App A?", disclosure
    `installed-apps-remove-disclosure` both variants verbatim ("… Its stored data is kept, in the
    tables it declared." for `data.tables`; "… Nothing of its own is removed. Its stored data is
    kept." for `qa3147-valid`), confirm label "Remove application", Content radius 6px, no checkbox;
    Cancel/Escape close the dialog, remove nothing, dir intact, and the settled focus IS the
    `installed-apps-remove` trigger that opened it (live read after Cancel: `BUTTON
    installed-apps-remove`); a removal refusal closes the dialog and reports in
    `installed-apps-action-refusal` (`data-refusal-code="id_not_installed"`).
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (live; R-2.2b both legs
    fixed, R-2.1/R-2.2a re-driven).** `installed_app_install{archivePath}` from `main` installed
    `qa3147-valid` + `qa3146-app-a`; `installed_app_install_development` installed `qa3146-app-b`; a
    `focusin` listener was installed on `document` and the settled `document.activeElement` was read
    ≥700 ms after the close and re-read 1.2 s later. **R-2.2b leg 1** (first registry row `qa3146-app-b`
    removed via `installed-apps-remove` → `installed-apps-remove-confirm`): the row left the list (10 → 9
    entries, 5 → 4 registry rows) and the settled `document.activeElement` is the NEXT row's toggle
    `installed-apps-disable` ("Turn off QA3146 App A", aria-label on `qa3146-app-a`) — never
    `settings-section-title` (`<h2>`) and never `<body>`; the focus log ends on the next toggle after a
    transient `installed-apps-remove-cancel` and a second transient toggle. **R-2.2b leg 2** (last
    registry row `qa3147-hash-tamper` removed; the next row is an addon row with no toggle): the row left
    the list (9 → 8 entries, 4 → 3 registry rows) and the settled `document.activeElement` is
    `installed-apps-install-button` ("Install application package...") — never `<h2>`; the focus log ends
    on the install button and the 1.2 s re-read still reads the install button. **R-2.1:** the dialog is
    `installed-apps-remove-dialog` `role="alertdialog"` `aria-modal="true"`, `aria-labelledby` = a
    generated id (no `installed-apps-remove-dialog-heading` element), initial focus
    `installed-apps-remove-cancel` ("Cancel"), title hook `installed-apps-remove-title` "Remove QA3146
    App B?" / "Remove QA3147 Hash Tamper?", disclosure hook `installed-apps-remove-disclosure` both
    variants verbatim ("… Its stored data is kept, in the tables it declared." for `qa3146-app-b`;
    "… Nothing of its own is removed. Its stored data is kept." for `qa3147-hash-tamper`), confirm hook
    `installed-apps-remove-confirm` "Remove application", Content radius 6px, nothing removed before
    Confirm (10 entries, install dir present). **R-2.2a:** Cancel and Escape each closed the dialog,
    removed nothing (8 entries, dir intact) and settled `document.activeElement` on the
    `installed-apps-remove` trigger of `qa3146-app-a` (focus log ends on `installed-apps-remove`,
    aria-label "Remove QA3146 App A"). Screenshots `e2e/ac2-removal-confirm-dialog.png`,
    `e2e/ac4-third-party-populated.png`.

- [ ] **S3498-5 (AC2 / ST-1) — Terminal live-host confirm through `SettingsDestructiveConfirm`,
      and per-row reset-to-default through the same selection path.** Open Terminal from the
      launcher (live host); open Settings → Apps; select `app-presentation-mode-terminal-new-window`;
      read the dialog; Cancel; re-open and Confirm. On a fresh store read every
      `app-presentation-reset-<id>`; set Mission Monitor → Own window; read and activate its reset.
  **Expected — Terminal confirm:** `app-presentation-change-dialog` `role="alertdialog"`, title
      hook `app-presentation-change-title` = `Change where Terminal opens?`, consequence hook
      `app-presentation-change-consequence` = the shipped sentence, initial focus on
      `app-presentation-change-cancel` (label `Cancel`), confirm `app-presentation-change-confirm`
      (label `Change and end sessions`), no acknowledgement checkbox; Cancel/Escape leaves the
      store unchanged (`get_control_setting` read-back) and returns focus to
      `app-presentation-mode-terminal-new-window` (not `<body>`); Confirm applies the mode.
  **Expected — reset:** at default every reset is disabled; after a non-default write the row's
      reset is enabled, icon-only, accessible name `Reset <name> to default`; activation restores
      `same-window` (store read-back + `aria-checked="true"` on the `-same-window` input); on
      Terminal with a live host the reset opens the same confirm first; the multi-window row keeps
      its reset disabled (seam pin — `factory-app` stub in `AppPresentationSettings.test.tsx`, F-12;
      no registered application sets `isMultiWindow = true`).
  **fails if:** the bespoke `Dialog.Root` (`AppPresentationSettings.tsx:404-451` at the base)
      survives, role is `dialog`, Cancel writes the store, focus drops to `<body>`/`h2`, the reset
      is absent, bare-named `Reset`, enabled at default/multi-window, or bypasses the Terminal
      confirm.
  **Mutation:** drop `triggerRef` from the Terminal confirm or leave the reset enabled at default —
      focus or the `disabled` reading differs.
  - **Edge:** reset an already-default row (disabled, no write); Terminal without a live host
      (no confirm); multi-window row (disabled; seam-pinned, no live subject).
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live), with one sub-clause ROUTED.** Terminal live-host
    confirm: opened Terminal from the launcher (in-window `window-frame-terminal`; `list_terminal_sessions`
    `running` in a second run) → `app-presentation-change-dialog` `role="alertdialog"` `aria-modal="true"`,
    title hook "Change where Terminal opens?", consequence hook verbatim, initial focus
    `app-presentation-change-cancel` ("Cancel", 40px), confirm "Change and end sessions", 0 checkboxes,
    Content radius 6px; Cancel and Escape left the store unchanged and the settled focus was
    `app-presentation-mode-terminal-new-window` (focus log INPUT → Cancel → INPUT transient → INPUT final;
    one first-ever Cancel read returned `<body>` — disclosed residual, 4 later reads settled on the input);
    Confirm applied `{"terminal":"new-window"}` (store read-back), closed the in-window host, feedback
    "Terminal now opens in its own window.". Reset: at default all 5 resets disabled; after a non-default
    write the row's reset enabled, icon-only, aria-label "Reset <name> to default"; activation restored
    `same-window` (store read-back `{"mission-monitor":"same-window"}`) + feedback "Mission Monitor now opens
    in the main window."; with a live host (native terminal window + `spawn_terminal_session` `running`) the
    Terminal reset opened `app-presentation-change-dialog` first, Confirm restored same-window. The
    multi-window row sub-clause is NOT producible live — no registered app sets `isMultiWindow = true`
    (plan defect reported in observations.md); covered by the ST-1 seam pin over the `factory-app`
    stub — "lists the factory app with a disabled 'Own window' + note, selected on Main window, and a
    disabled reset (R-2.4)" (`AppPresentationSettings.test.tsx:403-417`; green in the 5607-test run).
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (live; multi-window
    sub-clause seam-pinned over the `factory-app` stub).** Opened Terminal from the launcher (in-window
    `window-frame-terminal`; the `hasLiveTerminalHost` probe true via `getWindowSnapshot()`); Settings →
    Apps → clicked the `app-presentation-mode-terminal-new-window` card: `app-presentation-change-dialog`
    `role="alertdialog"` `aria-modal="true"`, title hook "Change where Terminal opens?", consequence
    hook verbatim, initial focus `app-presentation-change-cancel` ("Cancel"), confirm "Change and end
    sessions", 0 checkboxes. Cancel: dialog closed, store unchanged (`get_control_setting` read-back
    `{}`), settled `document.activeElement` = the `app-presentation-mode-terminal-new-window` INPUT
    (focus log INPUT → Cancel → INPUT → INPUT final). Escape: same settled INPUT, store `{}` unchanged.
    Confirm: store read-back `{"terminal":"new-window"}`, input `aria-checked="true"`, the in-window
    terminal frame removed, feedback `app-presentation-feedback-terminal` `role="status"` "Terminal now
    opens in its own window."; store restored to `{}` afterwards. Reset live arm: Mission Monitor → Own
    window gave `app-presentation-feedback-mission-monitor` `role=status` "Mission Monitor now opens in
    its own window.", reset enabled icon-only (24×40) aria-label "Reset Mission Monitor to default";
    activation restored `same-window` (`aria-checked="true"`), feedback "Mission Monitor now opens in the
    main window.", reset disabled. Multi-window sub-clause: the seam pin "lists the factory app with a
    disabled \"Own window\" + note, selected on Main window, and a disabled reset (R-2.4)" over the
    `factory-app` stub in `AppPresentationSettings.test.tsx` — passed in the 5609-test run (18/18 in
    that suite).

- [ ] **S3498-6 (AC2 / ST-1, ST-2) — no control is hidden behind a disclosure; the limitations
      block is always visible, non-dismissible and non-focusable.** Read both panes; Tab through
      the Third-party pane to the limitations block.
  **Expected:** neither pane renders `SettingsAdvancedDisclosure` or any disclosure trigger; every
      control is in the DOM at first paint; `installed-apps-limitations` (`LIMITATIONS_HEADING` +
      `LIMITATIONS_SENTENCE` verbatim) is visible with a populated list, has no dismiss control,
      and is never a tab stop (Tab from the consent group's last control does not land on it).
  **fails if:** a control is hidden behind a disclosure, the block gains a dismiss control or is
      focusable, or it is absent with a populated list.
  **Mutation:** wrap a control in a disclosure or add `tabIndex={0}` to the block — the reading
      differs.
  - **Edge:** Tab order: header → add group (install, development) → addon group (Choose/Change,
      Clear) → verdict slot (when present) → installed group (Retry when error; per row toggle
      then Remove) → consent group (Allow/Revoke per high-risk capability) → limitations.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live).** Neither pane renders
    `settings-advanced-disclosure`/`-trigger`; every control present at first paint. `installed-apps-limitations`
    is a direct pane child, DIV, no `tabindex` attribute (tabIndex -1), 0 focusable descendants, 0 dismiss
    controls; `.focus()` on it leaves activeElement unchanged; it is not in the 15-element tabbable sequence
    (install, dev, choose, clear, 4×(toggle, remove), 3× consent Allow); a populated list is present.

- [ ] **S3498-7 (AC3 / ST-1) — Apps loading and empty states (seam — named limitation).** Run the
      ST-1 unit harness `apps/ui/src/applications/settings-app/components/__tests__/AppPresentationSettings.test.tsx`
      via `pnpm --filter @fredo/ui test:run`.
  **Expected — loading:** with the presentation store unhydrated the pane renders
      `app-presentation-loading` (`SettingsLoadingSkeleton`, `role="status"` `aria-busy="true"`,
      3 rows, label `Loading app window settings`) and no rows; after hydration the rows replace
      it.
  **Expected — empty:** with a stubbed zero-showable registry the pane renders
      `app-presentation-empty` (`SettingsEmptyState`, `APPS_EMPTY_HEADLINE` `No apps can be
      configured yet.` + `APPS_EMPTY_NEXT_ACTION`) and no `apps-group-presentation`; never a blank
      pane.
  **fails if:** the pre-hydration pane is blank/null, the empty world renders an empty group
      instead of `app-presentation-empty`, or the copy differs.
  **NAMED LIMITATION:** the live pre-hydration window is ~ms (one `get_control_setting` read) and
      the live registry always ships showable apps, so neither state is reliably producible live;
      the seam pin is the receipt.
  - **Edge:** hydration read rejects → the gate settles to defaults, no blank pane.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (seam pin).** `pnpm --filter @fredo/ui test:run` green
    (1796/1796 suites, 5607/5607 tests); `AppPresentationSettings.test.tsx` (18 assertions) includes
    "shows a pre-hydration skeleton, then rows in place (R-3.1)" (`app-presentation-loading`,
    `SettingsLoadingSkeleton`, `aria-busy`) and "shows the shared empty state when no app is showable
    (R-3.1)" (`app-presentation-empty`, no `apps-group-presentation`). Named limitation stands (live
    pre-hydration window ~ms; live registry always ships showable apps).

- [ ] **S3498-8 (AC3 / ST-2) — Third-party loading (seam), empty (live) and list-load-failed
      (live) states.** (a) fresh `FREDO_DATA_DIR`, open Settings → Third-party apps; (b) with one app
      installed, back up and replace the registry root `<FREDO_DATA_DIR>/installed-apps` with a
      regular file (or make it unreadable) so the root `read_dir` errors (`io_error`) — the re-cut
      F-6.4 lever (`store.rs::list_installed_resilient:662-719`: a non-directory entry or an
      unreadable `<id>/manifest.json` does NOT fail the resilient listing; damaged installs become
      `Failing` rows — the separate fact F-9.17) — then re-open the pane; restore the root and press
      Retry; (c) the ST-2 unit harness
      `InstalledAppsSettings.test.tsx` with `loading && !settled`.
  **Expected — empty (live):** `installed-apps-empty` (`SettingsEmptyState`, `EMPTY_HEADLINE` +
      `EMPTY_NEXT_ACTION` verbatim) renders, `installed-apps-list` and
      `installed-apps-state-legend` are absent, the install row controls stay present/focusable,
      and the empty block carries NO `role="status"` (static inset block — #3498 retires it).
  **Expected — list error (live):** `installed-apps-list-error` renders `role="alert"` with
      `data-refusal-code` = the error's frozen code (`io_error`), message `Third-party apps could
      not be listed.`, next step `Your installed apps are unchanged. Retry the list to try
      again.`, the detail text, and `installed-apps-list-error-retry` (label `Retry`);
      `installed-apps-empty` does NOT render; the verdict slot carries none of it; a stale
      non-empty snapshot stays listed beside the error; restoring the root + Retry clears it.
  **Expected — loading (seam):** `installed-apps-loading` (`SettingsLoadingSkeleton`, 3 rows,
      label `Loading third-party apps`) renders and no empty state/list.
  **fails if:** the empty block still carries `role="status"`, the list renders beside the empty
      block, the failure renders as `installed-apps-refusal` or as the empty state, Retry is
      missing or does not re-run `refreshInstalledApps`, the error is mirrored into the verdict
      slot, or the stale entries disappear.
  **Mutation:** render the list beside the empty block, or map the failed read onto the empty
      state — the reading differs.
  - **Edge:** empty + error never both; a blank pane or an endless spinner is a FAIL.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live; the named lever is a plan defect — disclosed).**
    Fresh data dir: `installed-apps-empty` DIV with NO `role` attribute, text `EMPTY_HEADLINE` +
    `EMPTY_NEXT_ACTION`, `installed-apps-list`/`installed-apps-state-legend` absent, install controls
    present/focusable, radius 6px. List-load-failed: the plan's F-6.4 lever (non-dir file at the registry
    root / unreadable manifest) does NOT fail the shipped resilient listing (`store.rs::list_installed_resilient`
    skips non-dirs, damaged installs become `Failing` rows; a `zzz-not-a-dir` file at the root listed 9
    entries, no error). Drove the observable by replacing `<data>/installed-apps` with a regular file
    (registry backed up to `.opencode/tmp/3498/installed-apps-backup`, restored): `installed-apps-list-error`
    `role=alert` `aria-live=assertive` `data-refusal-code="io_error"` text "Third-party apps could not be
    listed." + "Your installed apps are unchanged. Retry the list to try again." + detail + Retry button
    (`installed-apps-list-error-retry`, minH 32px, radius 6px), `installed-apps-empty` absent, verdict slot
    empty, stale 9-entry snapshot still listed beside it, retired `installed-apps-refusal` absent; restored
    + Retry cleared the error (list re-listed 9 entries). Loading seam: `InstalledAppsSettings.test.tsx`
    "loading: renders the shared skeleton (3 rows, role=status, aria-busy), no list and no empty state" green.
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (live; re-cut
    registry-root lever).** Backed up `<data>/installed-apps` and replaced it with a regular file
    (`swap-registry.cjs break`), then remounted the pane: `installed-apps-list-error` DIV `role=alert`
    `aria-live=assertive` `data-refusal-code="io_error"`, text "Third-party apps could not be listed." +
    "Your installed apps are unchanged. Retry the list to try again." + detail ("listing
    …\\installed-apps: The directory name is invalid. (os error 267)") + `installed-apps-list-error-retry`
    "Retry" (63.7×36, radius 6px); `installed-apps-empty` absent; retired `installed-apps-refusal`
    absent; verdict slot empty; the stale 8-entry snapshot stayed listed beside the error; restored the
    root (`swap-registry.cjs restore` → 3 registry dirs) and pressed Retry → the error cleared and the
    list re-listed 8 entries. Screenshot `e2e/ac3-list-error.png`. Loading seam: the ST-2 test "loading:
    renders the shared skeleton (3 rows, role=status, aria-busy), no list and no empty state" passed in
    the 5609-test run.

- [ ] **S3498-9 (AC3 / AC2 / ST-2) — the verdict-slot state matrix and the #3503 addon-folder
      block on `SettingsSectionGroup`.** (a) decline the `third-party-warning-dialog`; (b) the ST-2
      seam pin `InstalledAppsSettings.test.tsx` `#3147 ST-6 — install verdicts (R-3.5 recovery)` test
      `success: records the entry and renders the polite success strip` (`:468, :491-504`); (c)
      refuse an install/management/consent command; (d) point
      `installed_apps_addon_folder_set{folderPath}` (from `main`) at a copy of
      `fixtures/addon/`, then at a missing path, a regular file and an empty directory.
  **Expected — verdict slot:** exactly ONE of `installed-apps-install-success` (`role="status"`
      `aria-live="polite"`, `installSuccessSentence` / `installDevelopmentSuccessSentence`),
      `installed-apps-refusal` / `installed-apps-action-refusal` (`reasonText =
      managementRefusalCopy(code)`) / `installed-apps-consent-refusal` (`data-refusal-code`), or
      `installed-apps-install-declined` (`role="alert"`, `THIRD_PARTY_INSTALL_DECLINED_SENTENCE`)
      holds content at a time; every control stays live after a refusal.
  **Expected — addon block:** `settings-addon-folder-block` is a `SettingsSectionGroup` (h3 hook
      `settings-addon-folder-heading` = `ADDON_FOLDER_HEADING`), rendered unconditionally; the
      loading skeleton `settings-addon-folder-loading` carries a reduced-motion suppression and
      no condition word/count; each settled condition renders its shipped hooks (`unset` path
      pair, `ok` path + count/`ADDON_FOLDER_ZERO_LINE` + `settings-addon-folder-apps`,
      `missing`/`unreadable`/`empty` → `settings-addon-folder-state`, shadowed/invalid/conflict
      rows with `data-refusal-code`); `settings-addon-folder-choose` (Choose/Change label) and,
      only when set, `settings-addon-folder-clear` keep `minH="44px" minW="44px"` and carry the
      catalogue anchors on the buttons; result strip `settings-addon-folder-result`
      (`role="status"` `aria-live="polite"`) and refusal `settings-addon-folder-refusal`.
  **fails if:** two verdict members hold content at once, the decline shows a refusal code, a
      #3503 hook is renamed/dropped, a condition word renders as a refusal code, the Choose/Clear
      buttons drop below 44 px, an anchor leaves the button, or the block is conditional.
  **NAMED LIMITATION (G-560, picker arm only):** the native folder picker cannot be scripted by
      the driver — `logic-verified, no discriminating run` (same limitation as #3503 F-13.1); the
      configured-folder change is driven by `installed_apps_addon_folder_set{folderPath}`.
  **NAMED LIMITATION (G-300, clause (b) — success arm only):** the pane's install/development
      buttons call `installPackage()` / `installDevelopmentPackage()` with NO `archivePath`
      (`InstalledAppsSettings.tsx:1182`), so the client opens the native OS file picker after the
      warning acknowledge (`client.ts:140-152`, `:159-180`; `commands_install.rs:126-141`) —
      undrivable by the driver, the same class as the addon-folder native picker above. Fixture
      installation for the other arms uses the shipped `installed_app_install{archivePath}` command
      from `main` (`commands_install.rs:126`, registered at `lib.rs:1349`).
  **Mutation:** make the block conditional or drop the 44 px floors — the reading differs.
  - **Edge:** a cleared folder renders the unset pair + Choose label; a file path reads
      `unreadable`; the block renders before the first settled read with no condition word.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live; success arm seam-pinned — native picker limitation).**
    Verdict slot: (a) decline — install button opened `third-party-warning-dialog` (`role=alertdialog`,
    aria-modal, title "Third-party apps are insecure", body verbatim, decline "Cancel" initial focus 44px,
    acknowledge "I understand, continue" 44px); declining painted `installed-apps-install-declined`
    `role=alert` direct pane child "Nothing was installed — you declined the third-party app warning."
    (only verdict member). (c) refusals — removed `qa3146-consent-a`'s dir out of band (backed up):
    Turn off → `installed-apps-action-refusal` `role=alert` `data-refusal-code="id_not_installed"`
    "That application is no longer in the installed list." (toggle stays live; only verdict member);
    Allow → `installed-apps-consent-refusal` `role=alert` `data-refusal-code="id_not_installed"` inside
    `installed-apps-consent-section` (taken alone after a remount: verdict slot empty). (b) success — the
    pane's install/development buttons call `installPackage()`/`installDevelopmentPackage()` with NO
    archivePath → native OS picker after acknowledge (undrivable; same class as the addon-folder picker);
    the success strip is pinned by the seam test "install verdicts (R-3.5 recovery) success: records the
    entry and renders the polite success strip" (green); `installed_app_install{archivePath}` from `main`
    installed qa3147-valid / qa3147-hash-tamper / qa3146-consent-a / qa3146-app-a and the pane re-listed
    them on remount. Addon block: `settings-addon-folder-block` is a `SettingsSectionGroup` (h3 hook
    `settings-addon-folder-heading` "Addon folder") rendered unconditionally; `installed_apps_addon_folder_set`
    over the live copy `.opencode/tmp/3498/addon-root` → `state ok`, `appCount 7`, invalidFolders SET-EQUAL to
    the five intended (bad-field `manifest_invalid_field`, broken-entry `entry_missing`, broken-no-manifest
    `no_manifest`, reserved-id `id_reserved`, reserved-path `reserved_path`), shadowed row
    `shadowed-by-installed` (`already_installed`), conflict row `qa3503-conflict` picked `conflict-a`;
    `settings-addon-folder-path` path + "7 app folders are readable here."; `settings-addon-folder-choose`
    "Change folder..." and `settings-addon-folder-clear` "Clear" both minH/minW 44px (rect 44px), radius 6px;
    `settings-addon-folder-state` for missing/unreadable/empty worlds renders the plain sentence only, no
    `data-refusal-code`; Clear → unset pair + Choose label, Clear absent; restored to addon-root. Picker arm
    stays `logic-verified, no discriminating run` (named limitation).
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (live decline +
    refusal arms; success arm seam-pinned — native picker limitation).** (a) `installed-apps-install-button`
    opened `third-party-warning-dialog` `role="alertdialog"` `aria-modal="true"`, title "Third-party apps
    are insecure", body verbatim, decline `third-party-warning-decline` "Cancel" initial focus (75.9×44),
    acknowledge `third-party-warning-acknowledge` "I understand, continue" (177.3×44); declining painted
    `installed-apps-install-declined` `role=alert` direct pane child "Nothing was installed — you
    declined the third-party app warning." (only verdict member). (c) `qa3146-consent-a`'s install dir
    moved out of band with the row still in the mounted snapshot: Turn off →
    `installed-apps-action-refusal` `role=alert` `data-refusal-code="id_not_installed"` direct pane
    child "That application is no longer in the installed list." (toggle stays live; only verdict
    member); Allow → `installed-apps-consent-refusal` `role=alert` `data-refusal-code="id_not_installed"`
    inside `installed-apps-consent-section` "That application isn't installed any more." (taken alone
    after a remount: verdict slot empty, consent state `not-allowed`, grant buttons live). (b) success
    strip seam pin "install verdicts (R-3.5 recovery) success: records the entry and renders the polite
    success strip" passed in the 5609-test run; fixtures installed through
    `installed_app_install{archivePath}` from `main`; the pane's buttons call
    `installPackage()`/`installDevelopmentPackage()` with NO archivePath → native OS picker (NAMED
    LIMITATION, undrivable). Addon block re-read on `addon-root`: `settings-addon-folder-block` group,
    path + "7 app folders are readable here.", `settings-addon-folder-choose` "Change folder..." and
    `settings-addon-folder-clear` "Clear" resolve on the BUTTON elements.

## Retention, docs, gates and a11y (AC4 / AC5 / ST-1, ST-2, ST-3)

- [ ] **S3498-10 (AC4 / ST-1, ST-2, ST-3) — retention map walk, catalogue contract and no dead
      duplicates.** Walk the Retention map in `.opencode/tmp/3498/triage.md` `## Software
      Architect` (API Contracts § Retention map) and operate each mapped control once; read
      `settingsCatalog.ts:268-308`; scan `apps/ui/src/applications/settings-app/**`.
  **Expected:** every hook in the retention map resolves at its bound new location with unchanged
      behaviour (Apps: header, row/label/description, radios, multi-window note, loading, empty,
      Terminal confirm overrides, new reset; Third-party: header, install buttons + unsigned note,
      addon hooks, verdict slot hooks, list/entry hooks + legend, loading/empty, consent hooks,
      limitations, removal dialog overrides + `installed-apps-remove-title`); anchors
      `installed-apps-install-button`, `installed-apps-install-development-button`,
      `settings-addon-folder-choose`, `settings-addon-folder-clear` resolve on the control
      elements themselves; NO dead duplicate remains — the bespoke removal `Dialog.Root`,
      `app-presentation-status`, `installed-apps-remove-dialog-heading` /
      `REMOVE_DIALOG_HEADING_ID` and the carrier-local header markup are gone; one
      component/hook per concern.
  **fails if:** a hook is absent/renamed/resolving to a non-control node, a mapped control's
      behaviour changed, a retired markup survives beside the primitive, or a second
      implementation of one concern exists.
  **Mutation:** leave the old `app-presentation-status` region beside the row slots — the scan
      reddens.
  - **Edge:** the consent heading is a `SettingsSectionGroup` `headingTestId` (h3 data-testid);
      the element id + `aria-labelledby` form is retired (the shared group exposes no heading id).
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live + structural).** Walked: install + development
    buttons (testids on the buttons; labels "Install application package..." / "Load development build..."),
    install row `installed-apps-install-row` + `installed-apps-install-controls` (label "Add from a package",
    description = UNSIGNED_PACKAGE_NOTE), addon hooks (block/heading/path/choose/clear/state/result/apps/
    shadowed/invalid/conflict), verdict slot hooks (declined + action refusal + consent refusal observed;
    install refusal/success seam-pinned), list `role=list` + `installed-apps-entry` `role=listitem` with
    `data-app-id`/`data-app-state`/`data-app-mode` + `installed-apps-entry-state` chip + `installed-apps-remove`
    (aria-label "Remove <displayName>") + ONE toggle slot swapping `installed-apps-disable`/`-enable`
    (operated: Turn off → `data-app-state="disabled"`, chip "Turned off", DISABLED_HELPER_LINE, then Turn on →
    working) + legend, empty, consent hooks (`installed-apps-consent-section`, heading hook
    "What each application can reach" as h3 data-testid, intro + scope line verbatim, 9 rows with
    `data-consent-state`, ordinary/high-risk lines with `data-capability`/`data-capability-class`, Allow/Revoke
    operated: Allow → chip "Allowed" + CONSENT_ENABLED_LINE + control swaps to `installed-apps-consent-revoke`
    "Revoke", row `data-consent-state` stays `not-allowed` until ALL high-risk pairs are consented, Revoke →
    back to Allow), limitations, removal overrides + `installed-apps-remove-title`. Apps: header/row/label/
    description/radios/multi-window note (seam)/loading/empty/Terminal confirm overrides/reset. No dead
    duplicate: `apps/ui/src` search — `app-presentation-status` only docblock + absence assertions;
    `REMOVE_DIALOG_HEADING_ID` only docblock + absence assertion; `installed-apps-remove-dialog-heading` only
    docblock + absence assertions; `installed-apps-consent-heading` only as `headingTestId`;
    `RemoveInstalledAppDialog.tsx` has no `Dialog.Root` and is imported only by `InstalledAppsSettings.tsx`
    (+ tests). Consent heading element id is empty (`id=""`) — no element id. The multi-window note hook
    (`app-presentation-multi-window-note-<id>`) has no live subject (no multi-window app registered — see
    S3498-5 / observations.md); it is seam-pinned over the `factory-app` stub in
    `AppPresentationSettings.test.tsx` (`app-presentation-multi-window-note-factory-app`,
    `:403-417`; F-12).
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (live + structural).**
    Re-walked the removal surface and the retained hooks: Remove on `qa3146-app-b`/`qa3146-app-a` opens
    the dialog; Cancel/Escape keep the list; Confirm removes the row and the post-removal list state is
    10 → 9 → 8 entries with the remaining rows intact; `installed-apps-entry` `role=listitem` carrying
    `data-app-id`/`data-app-state`/`data-app-mode`; anchors `installed-apps-install-button`,
    `installed-apps-install-development-button`, `settings-addon-folder-choose`,
    `settings-addon-folder-clear` resolve on the BUTTON elements (tabIndex 0); `installed-apps-list`
    `role=list`; consent heading h3 hook `installed-apps-consent-heading`; limitations DIV tabIndex -1;
    mode marker (re-cut F-14.3/F-14.4 wording): the 4 released registry rows carry
    `data-app-mode="released"` and paint NO `installed-apps-entry-mode` node (0 nodes), the development
    row `qa3146-app-b` carries `data-app-mode="development"` and paints the badge "Development" (1 node).
    Screenshot `e2e/ac4-third-party-populated.png`; list DOM snapshot in the round-2 verdict.

- [ ] **S3498-11 (AC5 / ST-1, ST-2, ST-3) — suites re-cut, docs truthful, gates and build green.**
      Run via `run-exitcode.ps1`: `pnpm --filter @fredo/ui build`, `pnpm --filter @fredo/ui
      test:run`, `pnpm --filter @fredo/ui contrast:gate`, `pnpm --filter @fredo/ui
      composition:gate`; read `docs/ARCHITECTURE.md:1676, 1407, 1671`, `docs/ENGINEERING_RULES.md:97`,
      `docs/FAQ.md:34, 42, 52`; read `AUDITED_FILES` in
      `SettingsSurface.theming.test.tsx`.
  **Expected:** build exit 0 (zero TS errors); `test:run` green with executed counts quoted and
      zero red (the re-cut suites assert the new structure: row feedback/error hooks,
      `installed-apps-list-error`, consent heading hook, removal `alertdialog` + title hook, empty
      without `role="status"`, `AUDITED_FILES` adds the three carriers); `contrast:gate` and
      `composition:gate` exit 0; `docs/ARCHITECTURE.md:1676` now states the failed list read
      renders the shared `SettingsErrorState` (`installed-apps-list-error`) carrying the frozen
      `data-refusal-code` and a Retry action; the other doc claims re-read remain true; no carrier
      carries a hex/rgba/hsl literal or a `var(--x)NN` alpha-append; no Rust touched.
  **fails if:** any gate exits non-zero, a retired-structure assertion survives, an assertion was
      weakened/deleted, `:1676` still says the refusal block with `io_error`, or a colour literal
      appears in a carrier.
  **Mutation:** leave `installed-apps-empty`'s old `role="status"` assertion or omit a carrier from
      `AUDITED_FILES` — the suite or the audit reddens.
  - **Edge:** the durable re-cuts in this same pass (see `.opencode/tests/app-window-presentation/functional.md`
      F-1, `.opencode/tests/installable-apps/functional.md` F-6.3/F-6.4/F-7.30/F-7.33/F-9.9/F-9.20,
      `.opencode/tests/installable-apps/regression.md` R-10.4) — a surviving old-structure
      assertion is a FAIL.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (structural + gates).** `pnpm --filter @fredo/ui build`
    EXITCODE=0; `test:run` EXITCODE=0 — 1796/1796 test files, 5607/5607 tests passed, 0 failed, 0 pending
    (JSON reporter; named suites: AppPresentationSettings.test.tsx 18, InstalledAppsSettings.test.tsx 62,
    InstalledAppsSettings.addonFolder.test.tsx 20, settingsCatalog.test.ts 25, SettingsSurface.theming.test.tsx
    29, SettingsSectionStates.test.tsx 14); `contrast:gate` EXITCODE=0 (4 files / 50 tests);
    `composition:gate` EXITCODE=0 (4 files / 54 tests; advisory reading 6 unwaived findings, build not failed).
    `AUDITED_FILES` includes AppPresentationSettings.tsx, InstalledAppsSettings.tsx and
    RemoveInstalledAppDialog.tsx (theming test "has zero color literals" ×3 passed). Docs re-read:
    ARCHITECTURE.md:1676 re-cut true ("a failed list read renders the shared SettingsErrorState
    (installed-apps-list-error) carrying the frozen data-refusal-code and a Retry action, never a blank pane
    and never the empty state"); :1407, :1671 true; ENGINEERING_RULES.md:97 names Third-party apps; FAQ.md:34,
    42, 52 true; docs search: zero hits for `app-presentation-status` / `installed-apps-remove-dialog-heading`.
    Slice diff vs `c281de6b`: 14 files, all settings-app carriers/tests + `.opencode/tests/**` +
    `docs/ARCHITECTURE.md` (2 lines) — zero Rust, zero foundation (`SettingsSectionPrimitives/States/Shell`),
    zero `SettingsSurface.tsx`.
  - **Round 2 (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`) — PASS (structural + gates).**
    `pnpm --filter @fredo/ui build` EXITCODE=0 (sdk-pin-guard OK; 2862 modules transformed; built in
    10.11s); `pnpm --filter @fredo/ui test:run` EXITCODE=0 — 1796/1796 test files, 5609/5609 tests
    passed, 0 failed, 0 pending (JSON reporter; named: InstalledAppsSettings.test.tsx 64 incl. the 2 new
    ST-3 seam pins, AppPresentationSettings.test.tsx 18, InstalledAppsSettings.addonFolder.test.tsx 20,
    settingsCatalog.test.ts 25, SettingsSurface.theming.test.tsx 29, SettingsSectionStates.test.tsx 14,
    SettingsSectionPrimitives.test.tsx 49); `contrast:gate` EXITCODE=0 (4 files / 50 tests);
    `composition:gate` EXITCODE=0 (4 files / 54 tests; day-one advisory 6 unwaived findings).
    `git show --stat HEAD` = 3 files only (InstalledAppsSettings.tsx, RemoveInstalledAppDialog.tsx
    docblock, InstalledAppsSettings.test.tsx +83); the slice vs `c281de6b` stays the same 10
    product/doc/in-repo-test files + `.opencode/tests/**`; `SettingsSectionPrimitives.tsx` byte-unchanged
    (foundation not edited); zero Rust touched. Docs re-read true: ARCHITECTURE.md:1676 ("a failed list
    read renders the shared SettingsErrorState (installed-apps-list-error) carrying the frozen
    data-refusal-code and a Retry action, never a blank pane and never the empty state"), :1407, :1671,
    ENGINEERING_RULES.md:97, FAQ.md:34, 42, 52.

- [ ] **S3498-12 (AC5) — perceptual a11y rows on both panes (single-sourced definitions).**
      Judge the three rows defined ONCE in `docs/agentic-pipeline/playbooks/qa-expert.md`
      ("### Perceptual a11y rows (single-sourced)") by id: `A11Y-FOCUS`, `A11Y-REDUCED-MOTION`,
      `A11Y-TARGET-SIZE`.
  **Expected — A11Y-FOCUS:** drive the EXPLICIT focus action (`.focus()` via
      `tauri_webview_execute_js` — programmatic focus disclosed, G-629 — NOT a Tab traversal) on a
      `button`-recipe control in each pane (install, Remove, consent Allow/Revoke, the reset icon
      control, the dialog Cancel/Confirm) and on the `radioCard` controls
      (`app-presentation-mode-<id>-same-window` / `-new-window` hidden inputs); the focused control
      shows a computed focus indicator difference from its unfocused baseline whose colour resolves
      from the theme focus token — `button` recipe `focusRingColor: 'accent.focusRing'`
      (`system.ts:183-199`), `radioCard` slot recipe `outline: 2px solid` + `outlineColor:
      'accent.focusRing'` on `item:has(input:focus-visible)` (`system.ts:417-427`); `accent.focusRing`
      resolves to `--accent-strong` (`tokens.ts:166-179`, 55/45 mix of `--accent-primary` +
      `--text-primary`, emitted as `--focus-ring-color: var(--chakra-colors-accent.focus-ring)`)
      in BOTH shipped presets (dark classic + light default) and a custom accent — never the
      stock gray `#a1a1aa` (`system.ts:187-188`); the old bespoke `_focusWithin` raw
      `var(--accent-primary)` outline (`AppPresentationSettings.tsx:114` at the base) is gone.
  **Expected — A11Y-REDUCED-MOTION:** read `matchMedia('(prefers-reduced-motion: reduce)')` and
      the loaded CSSOM; the RadioCard item transition, the addon Choose/Clear transitions, the
      loading skeletons (`SettingsSectionStates.tsx:64-71`; addon loading skeleton with ST-2's
      `_motionReduce={{ animation: 'none' }}`) and the dialog Content each carry a suppression in
      the loaded CSSOM; the owning unit pins (`SettingsSectionStates.test.tsx`, ST-1
      `AppPresentationSettings.test.tsx`, ST-2 `InstalledAppsSettings.test.tsx` /
      `InstalledAppsSettings.addonFolder.test.tsx`) are green. The live OS-preference flip is
      undrivable (named limitation — no media-emulation lever): preference read + loaded CSSOM +
      product-unit pin are the receipt.
  **Expected — A11Y-TARGET-SIZE:** `getBoundingClientRect()` once per rendered interactive
      control (theme-independent): install / development buttons, enable-disable toggle, Remove,
      consent Allow/Revoke, Retry, addon Choose/Clear (≥ 44 px floors), reset icon control (≥ 24),
      the RadioCard `ItemControl` cards (`minH="32px"`), dialog Cancel/Confirm (`minH="32px"`) —
      each ≥ 24×24 CSS px; a decorative element of the same size (the 18 px `aria-hidden` row
      icon) MUST NOT fail.
  **fails if:** no computed focus indicator difference appears; the ring resolves to the stock gray
      or raw `--accent-primary`; a control measures under 24 in either dimension; a suppression is
      absent while an animation runs; or a decorative element is scored as a failure.
  - **Edge:** measure target size once (theme-independent); the explicit focus action, not a Tab
    traversal; the a11y rows are judged in both presets.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (live; OS reduced-motion flip named limitation).**
    A11Y-FOCUS (explicit `.focus()` via `tauri_webview_execute_js`, not Tab): `radioCard` — the
    `label.chakra-radio-card__item` baseline outline `3px none` → focused `2px solid
    color(srgb 0.677059 0.47 0.864706)` offset 2px in dark classic (= 55% `rgb(147,51,234)` + 45%
    `#cccccc` = `--accent-strong` / `--chakra-colors-accent.focus-ring`), `2px solid
    color(srgb 0.0211765 0.480784 0.491373)` in light-default (55% `#00d1d1` + 45% `#0c1117`), `2px solid
    color(srgb 0.10098 0.243529 0.547451)` in custom accent (`#2563eb`) — `:focus-visible` true on the
    hidden input each time; `button` recipe — install / choose / remove / consent Allow (Third-party pane)
    and the enabled reset icon control (`app-presentation-reset-mission-monitor`, aria-label "Reset Mission
    Monitor to default") baseline `0px none` → focused `2px solid` at the same accent.focusRing colour
    (dark classic) / `color(srgb 0.0211765 0.480784 0.491373)` (light-default); dialog Cancel/Confirm
    minH 32px (rects 76×40 / 159×40 removal, 76×40 / 193×40 Terminal confirm); never the stock gray
    `#a1a1aa` (`--chakra-colors-color-palette-focus-ring` stays `#a1a1aa` and is not what the controls
    resolve); recipe source read `system.ts:183-199` (`button.base.focusRingColor: 'accent.focusRing'`) and
    `system.ts:417-427` (`radioCard` item `&:has(input:focus-visible)` outline 2px solid accent.focusRing
    offset 2px); no `_focusWithin` in `AppPresentationSettings.tsx`. A11Y-REDUCED-MOTION:
    `matchMedia('(prefers-reduced-motion: reduce)').matches` = false (live OS flip undrivable); loaded
    CSSOM: 22 `@media (prefers-reduced-motion: reduce)` rules — `transition: none` for the RadioCard
    ItemControl classes (`.css-1b7qm27`, `.css-gk16xh`), the addon Choose/Clear `.css-124c8ef`, dialog
    Content `.css-ka1k3e` (also animation none), and skeleton animation-none rules (`.css-16dehun`,
    `.css-7ptti4`, `.css-12k2lzb`); owning unit pins green (SettingsSectionStates.test.tsx
    "reduced-motion suppression pin (A11Y-REDUCED-MOTION)...", addonFolder "the loading skeleton carries
    the reduced-motion suppression", AppPresentationSettings 18/18). A11Y-TARGET-SIZE (getBoundingClientRect):
    Third-party pane — install 233×36, development 195×36, addon Choose 133×44 (minH/minW 44), Clear 66×44
    (minH/minW 44), toggle 80×36 ×4, Remove 81×36 ×4, consent Allow 53×32 ×3; Apps pane — RadioCard
    ItemControl cards 172×74 / 172×38×54 (minH 32px) ×10, reset icon 24×40 (minH/minW 24) ×5; dialogs —
    Cancel 76×40, confirm 159×40 / 193×40; 15 interactive controls in the Third-party pane, 0 under 24×24
    in either dimension. Decorative 18px `aria-hidden="true"` row icon measures 18×18 and is NOT scored
    (not interactive). Disclosure: the 10 `RadioCard.ItemHiddenInput` radios are 1×1 sr-only inputs — the
    rendered hit target is the ItemControl card (172×74/54); the reset icon is unfocusable while disabled
    at default and was focused in its enabled state.

## Regression

- [ ] **S3498-R1 (AC5 / ST-1, ST-2, ST-3) — the non-goals hold: no store/IPC/command/schema
      change; the shell, foundation and sibling modules are untouched.** Read the slice diff; read
      `apps/ui/src/shared/window-system/appPresentationStore.ts`,
      `apps/ui/src/shared/installed-apps/*`, `apps/ui/src/applications/settings-app/components/SettingsSectionPrimitives.tsx`,
      `SettingsSectionStates.tsx`, `SettingsSectionShell.tsx`, `SettingsSurface.tsx`.
  **Expected:** `appPresentationStore` (`setAppPresentation` optimistic write + host teardown),
      the Terminal `hasLiveTerminalHost` probe, the installed-apps store/client/refusal modules,
      the #3463 `ThirdPartyWarningDialog` gate, the addon-folder command/hook contract, the
      consent command path, the shell/IA/search and the shared foundation are byte-unchanged; the
      `settingsCatalog.ts` `installed-apps` entry is byte-identical; zero Rust files touched; no
      new chord/listener.
  **fails if:** a non-goal file changes, a command/schema/key changes, or a retired
      `ProfileSettingsModal` / `SettingsPanel` / `SettingsSaveContext` file reappears.
  **Mutation:** edit `SettingsSectionPrimitives.tsx` (a #3471 foundation file) — the diff reddens.
  - **Edge:** the #3496/#3497 sibling extension files remain green; no assertion weakened.
  - **Round 1 (b60a94b, env `spec3498`) — PASS (structural).** `git diff --stat c281de6b..HEAD`: 14 files —
    `AppPresentationSettings.tsx`, `InstalledAppsSettings.tsx`, `RemoveInstalledAppDialog.tsx`,
    `settingsCatalog.ts`, `docs/ARCHITECTURE.md` (+2/-1), 5 in-repo test files, and `.opencode/tests/**`.
    `appPresentationStore.ts`, `shared/installed-apps/*`, `SettingsSectionPrimitives.tsx`,
    `SettingsSectionStates.tsx`, `SettingsSectionShell.tsx`, `SettingsSurface.tsx` are NOT in the diff
    (byte-unchanged); `settingsCatalog.ts` diff touches only the `apps` entry — the `installed-apps` entry is
    byte-identical; zero Rust files touched; no new chord/listener; no retired
    `ProfileSettingsModal`/`SettingsPanel`/`SettingsSaveContext` file. Behaviour spot-check: the optimistic
    store write repainted the radio immediately (`aria-checked="true"` on selection) and tore the superseded
    in-window host down (`window-frame-terminal` removed on Confirm / reset); the Terminal live-host probe
    gated the confirm on `list_terminal_sessions` `running` and on the in-window `terminal` workspace.

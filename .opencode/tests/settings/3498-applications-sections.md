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

## Confirmation, reset, grants and states (AC2 / AC3 / ST-1, ST-2, ST-3)

- [ ] **S3498-4 (AC2 / ST-3) — removal is confirmed through `SettingsDestructiveConfirm`; Cancel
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
      its reset disabled.
  **fails if:** the bespoke `Dialog.Root` (`AppPresentationSettings.tsx:404-451` at the base)
      survives, role is `dialog`, Cancel writes the store, focus drops to `<body>`/`h2`, the reset
      is absent, bare-named `Reset`, enabled at default/multi-window, or bypasses the Terminal
      confirm.
  **Mutation:** drop `triggerRef` from the Terminal confirm or leave the reset enabled at default —
      focus or the `disabled` reading differs.
  - **Edge:** reset an already-default row (disabled, no write); Terminal without a live host
      (no confirm); multi-window row (disabled).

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

- [ ] **S3498-8 (AC3 / ST-2) — Third-party loading (seam), empty (live) and list-load-failed
      (live) states.** (a) fresh `FREDO_DATA_DIR`, open Settings → Third-party apps; (b) damage a
      listing entry (the existing F-6.4 lever: a non-directory file where an entry must be, or an
      unreadable `<FREDO_DATA_DIR>/installed-apps/<id>/manifest.json`) with one app installed and
      re-open the pane; restore and press Retry; (c) the ST-2 unit harness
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
      non-empty snapshot stays listed beside the error; restoring the entry + Retry clears it.
  **Expected — loading (seam):** `installed-apps-loading` (`SettingsLoadingSkeleton`, 3 rows,
      label `Loading third-party apps`) renders and no empty state/list.
  **fails if:** the empty block still carries `role="status"`, the list renders beside the empty
      block, the failure renders as `installed-apps-refusal` or as the empty state, Retry is
      missing or does not re-run `refreshInstalledApps`, the error is mirrored into the verdict
      slot, or the stale entries disappear.
  **Mutation:** render the list beside the empty block, or map the failed read onto the empty
      state — the reading differs.
  - **Edge:** empty + error never both; a blank pane or an endless spinner is a FAIL.

- [ ] **S3498-9 (AC3 / AC2 / ST-2) — the verdict-slot state matrix and the #3503 addon-folder
      block on `SettingsSectionGroup`.** (a) decline the `third-party-warning-dialog`; (b)
      acknowledge + install a valid package fixture; (c) refuse an install/management/consent
      command; (d) point `installed_apps_addon_folder_set{folderPath}` (from `main`) at a copy of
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
  **Mutation:** make the block conditional or drop the 44 px floors — the reading differs.
  - **Edge:** a cleared folder renders the unset pair + Choose label; a file path reads
      `unreadable`; the block renders before the first settled read with no condition word.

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

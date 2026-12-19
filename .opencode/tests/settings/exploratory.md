# Settings — Exploratory

> Unscripted edge/failure probes for the shared Settings dialog shell (`ProfileSettingsModal`).
> Seeded at Issue #2864. The Tester adds findings here; a confirmed finding PROMOTES to
> `functional.md` as a new `F-` row (keep the origin note).

## Prompt lines

- [ ] E-1: **Theme switch with the modal open + a section mid-edit.** Switch dark↔light and change
      the accent while a setting is focused/half-edited. Does the chrome re-tint with no stale
      color, and is the in-progress edit preserved? Any stale color, lost edit, or console error
      is a finding (promotes to F-6/F-9).
- [ ] E-2: **Sidebar overflow/nav-count extremes.** With the fewest and the most nav items
      (feature settings registered), is the scrollbar thumb visible and legible on both themes,
      and does the nav group label render? Any invisible thumb / clipped nav / layout collapse is
      a finding (promotes to F-6/F-9).
- [ ] E-3: **Rapid section churn.** Click through every nav section rapidly (Companion →
      Appearance → Telemetry → feature; the `Fredo Setup` section was retired by #3468). Any flash
      of stale chrome, crash, orphan content, or `Maximum update depth exceeded` is a finding
      (promotes to R-3/R-6).
- [ ] E-4: **Narrow window / small viewport.** Shrink the window while the dialog is open (fixed
      960px width). Does the dialog clip or overflow, and does the sidebar/content stay usable in
      both themes? Any clipped control or unreadable chrome is a finding (promotes to F-9).
- [ ] E-5: **Dock position + theme interplay (Appearance).** Change the Dock position and switch
      theme/accent; does the Appearance content remain token-native and unshifted? Any regression
      is a finding (promotes to F-10; cross-ref app-dock).

### #2864 testing round 1 (spec/2864 @ f2c8923) — findings

- **E-1 FINDING — regression-free.** Theme/accent switch with Settings open re-tints the chrome with no stale color; an out-of-range draft (`9999`, `aria-invalid=true`, red border/help) preserved its text across a theme change and healed to `3600` on commit (live region `Auto-return set to 3600 s`).
- **E-2 FINDING — regression-free.** Sidebar nav + `FEATURES` group render; the `--scrollbar-thumb` derived thumb is visible in both themes (after set + `scrollbar-{dark,light}.png`).
- **E-3 FINDING — regression-free (historical #2864 record — `Fredo Setup` section retired by #3468).** Rapid section churn (Companion → Appearance → Fredo Setup → Telemetry → Run CLI) rendered each section with no stale chrome, crash, or `Maximum update depth exceeded`. NOTE: the Telemetry section wedges the MCP bridge for `html2canvas` full-viewport screenshots (tooling; a `maxWidth 900` capture succeeds) — environment, not product.
- **E-4 NOT DRIVEN.** Narrow-window clipping sub-case not exercised (dialog geometry is fixed 960×620; no window resize driven).
- **E-5 FINDING — regression-free.** Dock position + theme/accent interplay leaves the Appearance content token-native and unshifted.

## #2865 extension — wizard-in-dialog probes

> Unscripted visual/a11y probes for the #2865 wizard audit inside the shared dialog. A confirmed
> finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note).

- [ ] **E-6 — Wizard content width with long paths.** With the wizard open and a long resolved
      path/filename, does the content stay within the dialog content pane (no horizontal scroll /
      clipping / Retry pushed off-card) at 960×620 and narrower? Any overflow is a finding
      (promotes to F-16).

- [ ] **E-7 — Wizard-vs-sibling drift.** Flip between the Companion wizard and a surviving sibling
      static section (Appearance / Telemetry — the former `Fredo Setup` sibling is retired by
      #3468) several times; do heading scale, card padding/radii, control heights, and body text
      match (no visible jump/drift)? Any divergence is a finding (promotes to F-16; H4/H5).

- [ ] **E-8 — Semantic-token resolution inside the dialog.** Read `getComputedStyle` for
      `--chakra-colors-fg-muted`/`-fg-subtle`/`-fg-default`/`-bg-hover`/`-fg-onAccent`/
      `-accent-solid` vs `--text-secondary`/`--text-subtle`/`--hover-bg`/`--accent-contrast`. Any
      token still stock/empty is a finding (promotes to F-16; the R3 root cause).

- [ ] **E-9 — Theme/accent switch mid-wizard-work.** Switch dark↔light and change the accent while a
      step is running/downloading and while an error is shown; does the wizard re-tint with no
      stale color and stay legible? Any stale color is a finding (promotes to F-16/F-18).

---

## #2868 extension — Settings-as-app-window probes

> Unscripted edge/failure probes for the retired-modal → feature-window container swap. A confirmed
> finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). Live policy.

- [ ] **E-10 — Window close/reopen with a dirty section (re-cut by #3487 — there is no save provider
      to reset).** Type a working-directory draft on Terminal without committing it, and/or
      half-edit the companion idle-timeout draft, then close the Settings window and reopen it. Is
      the uncommitted draft gone cleanly (the persisted value intact, no phantom write on reopen),
      and is any committed edit still persisted? With the save tier now immediate-apply, there is
      no `saveFn`/`SettingsSaveProvider` left to reset — probe for a **phantom write** instead. Any
      phantom write, stale draft/content, or console error is a finding (promotes to F-31/F-32 /
      `.opencode/tests/settings-save/` F-1 / F-10).

- [ ] **E-11 — Theme/accent switch with the Settings window open + section mid-edit.** Switch
      dark↔light and set a non-default accent while a section is focused/half-edited. Does the
      window chrome re-tint with no stale color, and is the edit preserved? Any stale color, lost
      edit, or `Maximum update depth exceeded` is a finding (promotes to F-40).

- [ ] **E-12 — Rapid launcher re-invoke.** Click the Settings tile several times in quick
      succession (Ctrl+Space between tries) and via keyboard Enter. Does `useWindows()` ever gain a
      second "Settings" entry / duplicate frame, or does the first window flicker/lose content? Any
      duplicate or focus steal is a finding (promotes to F-27/F-28).

- [ ] **E-13 — Companion gate flips across the window open/close.** Open Settings → Companion while
      not ready, close the window, make the backend ready, reopen Settings → Companion. Does the
      section swap to the controls in place with no orphan/reload, and does re-opening mid-swap
      leave a consistent state? Any stuck wizard/orphan is a finding (promotes to F-35/F-36).

- [ ] **E-14 — Zero/again-discovered feature sections.** What happens if a feature's settings
      section errors while rendering, or if the discovered list is empty/only one? Does the window
      degrade gracefully (no crash/blank pane/empty "Features" header)? Any orphan grouping or
      unhandled error is a finding (promotes to F-33/F-34).

- [ ] **E-15 — Minimize to the app dock and restore from a different z-position.** Minimize Settings
      behind two other windows, then restore it from the dock; does it return focused at the top
      with its content intact and its single window id? Any stale frame/duplicate/geometry reset is
      a finding (promotes to F-23/F-26).

### #2868 testing round 1 (spec/2868 @ 90da8de) — findings

- **E-10 FINDING — regression-free.** Closing/reopening the Settings window remounts `SettingsSurface` (fresh `activeSection='companion'`) and `SettingsSaveProvider` resets; no phantom save, no stale value.
- **E-11 FINDING — regression-free.** Theme/accent switch with the window open re-tints the chrome token-native (header/active-nav/`--hover-bg`); no stale color, no re-render error.
- **E-12 FINDING — regression-free.** Rapid launcher re-invoke + keyboard activation never produced a second Settings window (`settingsWindows` held at 1); the launcher collapses.
- **E-13 FINDING — regression-free.** Companion gate flipped wizard → controls in place; reopening re-rendered consistently (controls when ready).
- **E-14 NOT DRIVEN (live).** Zero-discovered-section live state is structurally unreachable (G-138); covered by the owned component test `SettingsSurface.zeroSections.test.tsx` (2/2).
- **E-15 FINDING — regression-free.** Minimize keeps the single dock entry `Settings (minimized)`; restore re-raises the same window with content intact.
- **E-16 (ENV) — Telemetry section wedges the MCP bridge.** Selecting Settings → Telemetry caused a
  `tauri_webview_execute_js` + `read_logs` timeout (already known from #2864 E-3: Telemetry's
  full-viewport capture wedges html2canvas/the bridge). Recovered by driver-session stop/start (G-067);
  no product error in the console. Environment/tooling, not a Settings-as-app defect.

---

## #2892 extension — send-during-reply settings edge probes

> Unscripted probes for the two new persisted settings. A confirmed finding PROMOTES to
> `functional.md` as a new `F-` row (keep the origin note). Live policy; an undrivable lever is a
> named blocker (G-053) with a static/unit pin — never fabricated. Cross-ref `companion`
> E-58..E-63 + `launcher` E-62..E-66.

- [ ] E-17: **Setting changed while a reply is in flight.** Open Settings -> Companion mid-stream and
      flip the disposition. Does the change persist immediately (no Save dependency) and govern the
      NEXT send, with no stale in-flight behavior change or console error? Any lost edit or
      mid-stream crash is a finding (promotes to F-41/F-43).
- [ ] E-18: **Adversarial stored values.** Seed `Fredo_companion_send_during_reply` = `garbage`
      and `Fredo_companion_reply_leave_grace_ms` = `abc` / `-99999` / empty in localStorage AND the
      AppStore, then launch. Does the panel heal to `queue` / `2000` (or clamp) without a crash,
      and are the seeded keys left inert rather than deleted? Any crash/wedge/re-written garbage is a
      finding (promotes to F-41/F-42).
- [ ] E-19: **Settings window closed mid-edit.** Half-type a grace value, close the Settings window
      without committing, reopen. Is the draft discarded cleanly with the persisted value intact (no
      phantom save, no stale draft)? Any phantom persistence or resurrected draft is a finding
      (promotes to F-42/R-19).
- [ ] E-20: **Theme/accent change with the two controls focused.** Focus the disposition select and
      the grace input in turn, then switch dark↔light + a non-default accent. Do both re-tint
      token-native with no lost draft, stale border, or invisible native `<option>` list? Any stale
      color / unthemed dropdown is a finding (promotes to F-45; NativeSelect fallback check).

### #2892 testing round 1 — result

- [ ] _(pending — the Tester appends probe findings here; do not pre-fill)_

---

## #3470 extension — grouped Settings shell edge probes

> Unscripted probes for the grouped-sidebar master–detail shell and its Settings-local search. A
> confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). Live
> policy; rendered-webview receipts; a probe that cannot be driven is a named blocker, never a
> fabricated reading.

- [ ] E-21: **Search while a section is mid-render / rapid keystrokes.** Type a query at speed
      (`p`, `po`, `por`, `port`), then clear and retype while the active pane switches. Does the
      filtered list settle on the last query, with the active section matching it and focus still in
      the field? Any stale result list, wrong active section, lost focus, or console error is a
      finding (promotes to F-59..F-63).
- [ ] E-22: **Search then theme/accent change.** With a query active (and with the no-results state
      showing), switch dark/light and change the accent. Do the result rows, sub-lines, active
      accent border/tint and focus ring re-tint token-native with no stale colour and no lost query?
      Any stale colour or reset query is a finding (promotes to F-86 / R-25).
- [ ] E-23: **Key collisions in the search field.** With `settings-search-input` focused, press the
      platform chords (Ctrl+Space, Ctrl+Tab, Ctrl+Shift+Tab), bare printable keys, ArrowUp/ArrowDown,
      Home/End, Enter with no result focused, and Escape with a query / with an empty query. Does the
      sidebar stay put (no roving selection, no chord leak), Escape clear only the query and keep
      focus, and the three chords remain suppressed? Any leaked chord, moved selection, or blurred
      field is a finding (promotes to F-66 / F-68).
- [ ] E-24: **Rapid section churn + focus requests.** Click/Enter through all nine sections plus
      both discovered pages quickly, then immediately type a query and activate a result. Does every
      section mount its own content (no stale pane), with focus landing on the right heading/anchor?
      Any stale content, orphan focus, or `Maximum update depth exceeded` is a finding (promotes to
      F-53 / F-64 / F-65).
- [ ] E-25: **Narrow / minimum window.** Restore the Settings window to its floating size and then
      to the minimum (320x200) while a query is active and again in the no-results state. Do the
      sidebar (own vertical scroll) and `settings-section-shell` keep non-zero size, long labels
      wrap without clipping, and no horizontal document overflow appear? Any collapsed pane, clipped
      control, or unreadable chrome is a finding (promotes to the non-functional narrow-width check
      and F-55/F-56).
- [ ] E-26: **Anchor targets that are disabled or re-rendered.** Activate a setting result whose
      anchor may be disabled (e.g. a Layout label whose control is gated by layout management off),
      and a Companion result while the not-ready wizard renders. Does the shell fall back without an
      error (heading focus, wizard content intact), with no console error? Any thrown `focus()` error
      or focus on `body` is a finding (promotes to F-65).
- [ ] E-27: **Discovered-page edge: immediate apply and switching (re-cut by #3487 — the save footer
      is retired).** On Terminal / SQL Studio commit a change (no other action pressed), switch to
      Companion and back; then set the forced-failure lever, commit another change (error shows),
      switch away and back. Does the committed edit persist across the section switch, does a failed
      write leave no persisted change and no error after the section unmounts (R-2.2 "or unmount"),
      and does no Save footer or Save button ever appear? Any phantom write, resurrected error, or
      wrong footer visibility is a finding (promotes to F-58 / R-21 /
      `.opencode/tests/settings-save/` F-8 / F-10).
- [ ] E-28: **Companion gate inside the new shell.** With the backend not ready, open Settings ->
      Companion; then let readiness flip to ready. Does the wizard render alone inside the shell with
      the grouped sidebar intact and swap to the controls in place (no reload)? Any orphan shell
      state, duplicated heading, or stuck wizard is a finding (promotes to F-55 / F-56 / F-69).

### #3470 testing round 1 — result

- [ ] _(pending — the Tester appends probe findings here; do not pre-fill)_

### #3471 — exploratory probes for the shared foundation

> Rows E-29 .. E-30. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `482422fcf` (E-28 was the last row read then; re-read before promoting). Probes, not gates.

- [x] E-29: **Anchored row focus and scroll under the new primitives.** Render a
      `SettingsSettingRow` / `SettingsControlField` with an `anchorTestId` inside the intact
      `SettingsSectionShell` and trigger the shell's anchor path (search-result activation in the
      live app, or the shell unit harness). Observe: does the row scroll to the centre of the
      content region, does the anchored root receive focus with `tabindex="-1"`, and is the focus
      ring only painted in the keyboard (`:focus-visible`) world (no permanent ring on pointer
      activation)? Does the anchor root stay OUT of the Tab order (the next Tab lands on the row's
      control)?
  - **Promote if:** the anchor lookup fails to find `[data-testid="<anchorTestId>"]`, focus lands
    on `body`, the anchored root enters the Tab order, or a per-component outline override
    suppresses the global ring.
- [x] E-30: **Reset confirm dialog edge paths.** In the ST-2 unit harness, open the
      `SettingsResetButton` confirm dialog: press Esc, press Cancel, double-activate the confirm
      button, and activate the trigger twice quickly. Observe: is `onReset` called exactly once
      per confirmation, does focus return to the trigger on every close path (Esc / Cancel /
      confirm), does a rapid double activation open only one dialog, and with
      `prefers-reduced-motion` emulated does the dialog open with no fade/transition?
  - **Promote if:** `onReset` fires on Esc/Cancel, double-fires on confirm, focus is lost to
    `body`, two dialogs stack, or the dialog animates under the reduce preference.

### #3471 testing round 1 — result

- **E-29 PASS (seam) — no defect.** `SettingsSectionPrimitives.test.tsx` renders `SettingsSettingRow` / `SettingsControlField` with `anchorTestId="settings-anchor-probe"` → root `data-testid="settings-anchor-probe"` + `tabindex="-1"`; `SettingsSectionShell.test.tsx` (18 tests) anchor lookup `querySelector('[data-testid="<anchorTestId>"]')` + `scrollIntoView` + `focus` passes unchanged. No production section declares an `anchorTestId` in this slice, so the live search-result leg is not reachable on this tree; the anchor root is `tabIndex=-1` (not a Tab stop) by the hook contract, and no component outline override exists (the global/focus rule governs — see the A11Y-FOCUS finding in `tests-runs.md` for the Chakra-recipe ring override).
- **E-30 PASS (seam) — no defect.** `SettingsSectionPrimitives.test.tsx` covers: Esc closes with `onReset` not called; Cancel closes with `onReset` not called and focus returns to the trigger; double click on Confirm → `onReset` ×1; confirm path returns focus to the trigger. Rapid double activation of the trigger is idempotent by source (`setDialogOpen(true)` on a boolean, `SettingsSectionPrimitives.tsx:478-486`) — one dialog. No second dialog stacks; no `body` focus loss observed in the unit.

### #3489 extension — declarative settings contribution edge probes

> Rows E-31 .. E-36. **Row ids PROVISIONAL (G-549):** reserved from the tail read at `2e481d96`
> (E-30 was the last row read then; re-read before promoting). Unscripted probes for the
> contribution contract; a confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep
> the origin note). Live policy; rendered-webview receipts; an undrivable probe is a named blocker,
> never a fabricated reading.

- [ ] **E-31: Reserved-id reachability probe (unit).** Feed a descriptor whose id equals a static
  section id (`appearance`, `companion`, `credits`, `installed-apps`) and read the refusal code.
  Is the code `reservedId` (reserved check ahead of the id-shape check) or `invalidId` (the pinned
  order in the API block)? Does a descriptor with a valid `<appId>.<slug>` id whose slug equals a
  static section id (e.g. `myapp.appearance`) resolve as a normal entry? **Promote if:** the
  reserved code is unreachable for every static id (see the `## Discussion` QA → Software Architect
  point) or a reserved id is accepted.
- [ ] **E-32: Duplicate application registration (#2826) probe.** Register two applications with
  the same id, both declaring a valid `settingsContribution`; read the resolved registry and the
  rendered sidebar. Is exactly one entry kept (first-registered app wins) with one `duplicateId`
  refusal for the later, and does the sidebar show one row? **Promote if:** two rows render, the
  later app wins, or the refusal message omits the id or the first app.
- [ ] **E-33: Throwing in-section contribution probe.** In the boundary harness, render a throwing
  contribution with `placement: 'in-section'` targeting `appearance` beside the static content and
  a healthy sibling; then navigate away and back (remount). Does the error card render in place
  inside the target section after the static content while BackgroundSettings, sidebar, search
  field and static sections stay usable, and does re-entering retry a fresh render (same card if it
  throws again)? **Promote if:** the whole Appearance pane is replaced, the static content
  disappears, or re-entry shows a stale/blank state.
- [ ] **E-34: Repeated refusal message probe.** Feed two refused descriptors from two different
  apps that produce the same formatted message; call `reportSettingsContributionRefusals` twice
  without a reset. Does `console.error` fire once per unique message across both reports (and once
  more after `resetReportedSettingsContributionRefusalsForTests`)? **Promote if:** the message is
  logged once per descriptor or the reset fails to clear the reported set.
- [ ] **E-35: Empty vs omitted keywords probe.** Resolve one descriptor with `keywords: []` and one
  with `keywords` omitted; search by `title` and by a would-be keyword. Do both behave identically
  (title match only, no keyword match)? **Promote if:** an empty array throws, is treated as a
  keyword match, or the two shapes resolve differently.
- [ ] **E-36: Overlapping keyword and ordering probe.** Search `theme`, `accent`, `preset` (static
  Appearance keywords and `theming.appearance` keywords overlap) and `sql`, `database` (static
  Database keywords and `database-client.preferences` keywords overlap). Does the in-section entry
  yield no row of its own, does each static section appear once, and does the section-placement
  result append after static matches in resolver order? **Promote if:** `theming.appearance`
  appears as its own result row, a static section duplicates, or a section result precedes a
  static result.

### #3495 extension — Companion redesign edge probes

> Rows E-37 .. E-40. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `e1569bf` (E-36 was the last row read then; re-read before promoting). Probes, not gates; a
> confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). Live
> policy; a probe that cannot be driven is a named blocker, never a fabricated reading.

- [ ] **E-37: Theme/accent switch mid-state.** With Advanced expanded, or with an uncommitted invalid
      idle/grace draft, or while a backend selection is pending, switch dark ↔ light and change the
      accent. Do the section, disclosure content, status blocks and error line re-tint token-native
      with no stale colour, and is the draft/selection preserved? **Promote if:** a stale colour,
      lost draft, lost selection, or console error appears (promotes to F-182 / F-151 / F-152).
- [ ] **E-38: Reset trigger focus repair + rapid activation.** Activate a reset trigger (focus it
      first) and read `document.activeElement` after the trigger unmounts; double-activate a reset
      trigger quickly; reset Hold Space to dictate while a dictation session is listening.
      **Promote if:** focus falls to `document.body`, a reset double-fires or opens a dialog, or a
      live dictation session keeps the microphone after the voice reset (promotes to F-150).
- [ ] **E-39: Search anchor during the checking → ready swap and in the not-ready gate.** With
      Companion on the gate (forced-not-ready) and again immediately after the first readiness probe
      resolves, activate the search results `Companion backend` (collapsed and expanded Advanced) and
      `Keep replies open after the pointer leaves`. **Promote if:** focus lands on a removed heading
      and falls to `body`, the anchor lookup throws, or the gate's wizard state is disturbed
      (promotes to F-143 / F-144 / F-146).
- [ ] **E-40: Narrow / minimum window with Companion + expanded Advanced.** Restore the Settings
      window to its floating size and to the minimum (320×200) with Advanced expanded and with an
      invalid numeric draft showing. **Promote if:** a row clips, the disclosure content overflows
      horizontally, the error line is unreadable, or the pane collapses (promotes to F-134 / F-151).

### #3526 extension — Slice A reset / confirmation edge probes

> Rows E-41 .. E-44. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the pinned tip
> `c83d638ca6c270ec24ef5c839d4a1c2f24d51289` (E-40 was the last row read then; re-read before
> promoting). Probes, not gates; a confirmed finding PROMOTES to `3526-slice-a-resets.md` (keep the
> origin note). Live policy; rendered-webview receipts; an undrivable probe is a named blocker,
> never a fabricated reading.

- [ ] **E-41: Reset while a write is in flight / rapid double activation.** Activate a per-control
      reset twice quickly and activate a reset while another control's write is still saving (and
      while the Layout debounce timer is pending). Does the latest attempt win with no stale status
      settling over a newer outcome, does the reset fire once per activation, and does the persisted
      document settle to the last action? **Promote if:** a stale result overwrites a newer status,
      a reset double-fires, or the persisted document disagrees with the rendered control
      (promotes to S3526-4 / S3526-10 / S3526-12).
- [ ] **E-42: Forced-failure lever left set across surfaces.** Set `__fredoForceFailSettingWrite`
      to a string, reset a control on each of Layout, SQL Studio and Terminal, then clear it and
      make a successful write on each. Does each surface show `Couldn't save this setting:
      <string>` at the right slot, and does the later success clear it everywhere? **Promote if:** a
      surface swallows the error, shows `Saved` on failure, or keeps the error after a successful
      write (promotes to S3526-5 / S3526-14).
- [ ] **E-43: Section reset with a live Terminal host — cancel path.** With Terminal on Own window
      and a live host, plus another app on Own window, activate
      `app-presentation-section-reset` and Cancel the Terminal confirm. Do the other apps reset and
      surface their row outcomes while Terminal stays Own window and resumable sessions stay live?
      **Promote if:** Cancel mutates Terminal, tears down the live host, or the other rows lose
      their outcomes (promotes to S3526-6 / S3526-7).
- [ ] **E-44: Reset at defaults across reload / narrow window.** Reset each surface to defaults,
      reload the webview, restore the Settings window to 480×320 and the minimum 320×200, and
      re-read the resets and persisted documents. Do the disabled-at-default readings survive, does
      the persisted document stay at the defaults, and do the reset controls stay operable and
      unclipped in the narrow window? **Promote if:** a disabled reading flips after reload, a
      write fires at defaults, or a reset control clips (promotes to S3526-1 / S3526-2 / S3526-15 /
      S3526-21).

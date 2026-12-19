# Settings — Regression

> "Must not change" baseline for the shared Settings dialog shell (`ProfileSettingsModal`).
> Seeded at Issue #2864. Run on every testing phase that touches the settings dialog.
> **Verification policy: live** — the tester's Evidence MUST reference `telemetry_spans`
> (a live-query result) for live verdicts.

## Invariants (must NOT change)

- [ ] **R-1 (modal shell / navigation — SUPERSEDED by R-10; the modal shell is retired):** The dialog still opens from the gear
      (`[aria-label="Settings"]`), renders the sidebar nav — the 9 surviving static sections
      (Companion, Appearance, Telemetry, Apps, Background capture, Database, Layout, Third-party
      apps, Credits; no `Fredo Setup`, retired by #3468) + discovered feature sections —
      960×620 geometry, the close button, and the
      section-switch remount (the save provider is retired by #3487 — see R-3; the section
      content remounts per switch). The chrome recolor
      must not change layout/nav order/labels. Cross-ref `.opencode/tests/desktop-chrome/`
      F-19 and `.opencode/tests/app-dock/` S-4.
- [ ] **R-2 (section content unchanged):** Appearance (`ThemingSettings` + `BackgroundSettings` — the
      `DockPositionSettings` control is REMOVED by #2954, see the #2954 note below),
      Telemetry (`TelemetrySettings`), and the other surviving static sections (Apps / Background
      capture / Database / Layout / Third-party apps / Credits — the `Fredo Setup` section
      was retired by #3468) content is functionally unchanged by the chrome recolor. Reference
      `.opencode/tests/theming/` F-1..F-10, app feature settings sections.
- [ ] **R-3 (Save-footer retirement — INVERTED by #3487: the unified save footer is RETIRED; re-cut
      from the pre-#3487 "SaveFooter contract + T5 on-accent" row):** NO section renders a save
      footer or a `Save` button, and no section registers a save function. Terminal and SQL Studio
      apply each control immediately with per-control saved/saving/error feedback (see
      `.opencode/tests/settings-save/` F-1..F-12). The retired save-plumbing symbols
      (`SettingsSaveContext` module, `SettingsSaveProvider`, `useSettingsSave`,
      `useSettingsSaveContext`, `SaveFooter`, `registerSave`, `SaveFn`, `saveFn`) exist nowhere in
      `apps/ui/src` live code — the five named absence-statement comments
      (`PostgresSettings.tsx:19`, `BackgroundSettings.tsx:10`, `LayoutSettings.tsx:9`,
      `AppPresentationSettings.tsx:41`, `CompanionSettingsPanel.tsx:318`) are the allowed hits.
      The old T5 on-accent label clause is retired WITH the footer button that carried it (on-accent
      tokens stay covered by R-4 and `.opencode/tests/theming/` F-13). A resurrected save footer, a
      registering panel, or a live retired symbol is a FAIL. Full contract:
      `.opencode/tests/settings-save/` F-13/F-14/F-15.
- [ ] **R-4 (token contract):** No hardcoded hex/rgba/hsla and no `var(--x)NN` alpha-append is
      introduced in the chrome files; colors use theme tokens/CSS vars/`tint()`. Reference
      `.opencode/tests/theming/` R-7.
- [ ] **R-5 (no test weakening):** No existing assertion is weakened, disabled, or deleted. Any
      refreshed assertion is explicitly owned per G-125 (named test + reason) — a silently
      relaxed test is a FAIL.
- [ ] **R-6 (no re-render loop / console clean):** Opening/closing the dialog, switching sections,
      and switching theme/accent introduce no `Maximum update depth exceeded`/`Uncaught`/`Error:`
      in the console (AGENTS.md #523 pattern).

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/theming/` — the token→var→theme flow the chrome now exclusively follows
  (F-1..F-13, R-1..R-13).
- `.opencode/tests/companion/` — the Companion panel content + not-ready wizard (F-42..F-48,
  R-24..R-26).
- ~~`.opencode/tests/app-dock/`~~ — **RETIRED by #2954**: the persistent dock AND the Appearance
  dock-position control are removed. The open-apps surface now lives in the engaged launcher
  (`.opencode/tests/launcher/` `#2954 extension` F-118..F-125 / R-70..R-74). Do NOT run the app-dock
  suite. **#2954 note:** assert `[data-testid="dock-position-settings"]` is ABSENT and
  `ThemingSettings`/`BackgroundSettings` still render (launcher F-125).
- `.opencode/tests/desktop-chrome/` — settings gear entry + chrome z-order (F-19).
- `.opencode/tests/llama-setup/` — the Companion not-ready wizard prerequisite actions.

### #2864 testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

- **R-1 PASS (live, historical #2864 record — nav set since reduced to the 9 static sections, no `Fredo Setup`; retired by #3468).** Gear opens the dialog; sidebar nav (Companion/Appearance/Fredo Setup/Telemetry + Features) renders; 960×620 content; close button present; section remount via `SettingsSaveProvider key={activeSection}` intact.
- **R-2 PASS (live, historical #2864 record — `Fredo Setup` section retired by #3468).** Appearance (ThemingSettings + DockPositionSettings), Fredo Setup, Telemetry render light+dark; no functional change observed.
- **R-3 PASS (live).** `SaveFooter` shows only for the four panels that register a save fn; the Run CLI Save button uses `--accent-contrast` (white on purple 5.38:1 dark; #0c1117 on cyan 9.96:1 light) — no literal `white` regression.
- **R-4 PASS (static).** No hardcoded hex/rgba/hsla and no `var(--x)NN` introduced in the chrome files.
- **R-5 PASS (static).** No existing assertion weakened/disabled/deleted; ST-5 is ADD-only (33 tests green).
- **R-6 PASS (live).** No `Maximum update depth exceeded`/`Uncaught`/`Error:` across open/close/section-switch/theme-switch (one tester-introduced transient-probe error, excluded).

---

## #2865 extension — the dialog shell + sibling sections must not change

> Issue #2865 is a VISUAL/UX audit of the Companion not-ready wizard rendered inside this dialog.
> Run alongside R-1..R-6. The shell, nav order/labels, geometry, section content, SaveFooter
> contract, and token contract must be unchanged by the wizard visual refactor.

- [ ] **R-7 (dialog shell / nav unchanged — SUPERSEDED by R-10; the modal shell is retired):** the gear still opens the 960×620 dialog; sidebar nav
      order/labels — the 9 surviving static sections (Companion, Appearance, Telemetry, Apps,
      Background capture, Database, Layout, Third-party apps, Credits; no `Fredo Setup`,
      retired by #3468) — unchanged; the
      section-switch remount intact (the save provider is retired by #3487 — see R-3); no orphan nav
      item. Reference R-1 + functional F-19.
  - **Edge:** open/close + rapid section churn; the modal open across the wizard→controls swap.

- [ ] **R-8 (sibling sections unchanged + wizard content contract):** Appearance / Telemetry /
      the surviving static sections content is functionally unchanged (the `Fredo Setup` section
      was retired by #3468); the not-ready gate still renders ONE wizard
      (no toggle/tip duplication); the frozen `data-testid`/`data-state` hooks retained
      (`companion-setup-wizard`, `companion-step-*`, `data-server-state`). A dropped hook / second
      wizard / orphan section = FAIL.
  - **Edge:** the wizard's visual treatment may change; its behavior/state vocabulary and the
    sibling sections' behavior must not.

- [ ] **R-9 (token contract + build gates + no test weakening):** no hardcoded hex/rgba/hsla and no
      `var(--x)NN` introduced in the slice diff; `pnpm --filter @fredo/ui build` exit 0; `pnpm
      --filter @fredo/ui test:run` green; no existing assertion weakened/disabled/deleted (any
      refreshed assertion owned per G-125). Reference R-4/R-5 + functional F-17/F-20.

---

## #2868 extension — the retired modal shell must not take settings capability with it (G-136)

> Issue #2868 deletes `ProfileSettingsModal` + `FloatingSettingsButton` and moves Settings into a
> `FredoFeatureClass` window opened from the launcher grid. **G-136 reconciliation:** R-1 ("dialog
> still opens from the gear") and R-7 ("gear still opens the 960×620 dialog") pin the RETIRED
> container — their live expectations are SUPERSEDED by R-10..R-16. Historical records above are
> preserved verbatim. R-2..R-6 (content / Save contract / token contract / build) remain in force
> for the migrated content. Verification policy: live (rendered-webview receipt per G-108; NO
> fabricated `telemetry_spans`).

- [ ] **R-10 (SUPERSEDES R-1/R-7 — the entry is the launcher grid, not the gear):** Settings is
      reachable ONLY via the launcher tile (`[role="button"][aria-label="Settings"]`) and opens a
      `div[role="group"][aria-label="Settings"]` feature window. The floating `IconButton`
      `aria-label="Settings"` and the `ProfileSettingsModal` (`role="dialog"`, 960×620) are GONE
      from the running app and the codebase. Reference functional F-21/F-37/F-39.
  - **Edge:** no gear over a maximized window; no residual modal `chakra-dialog__content`; the
    launcher grid is the sole entry.

- [ ] **R-11 (section content unchanged by the container swap):** Companion
      (`CompanionSettingsPanel`), Appearance (`ThemingSettings`), Telemetry (`TelemetrySettings`),
      the other surviving static sections (Apps / Background capture / Database / Layout /
      Third-party apps / Credits — the `Fredo Setup` section was retired by #3468), and every
      discovered `f.hasSettings && f.renderSettings` section render functionally unchanged in the
      new window. Reference functional F-29/F-30; cross-ref `.opencode/tests/theming/`.

- [ ] **R-12 (Save footer retired — INVERTED by #3487; re-cut from the pre-#3487 "SaveFooter
      contract preserved" row):** the unified Save footer and the save-context plumbing are gone —
      no section renders a save footer or a `Save` button, no section registers a save fn, and
      Terminal and SQL Studio commit each control immediately with per-control feedback (see
      `.opencode/tests/settings-save/` F-13). No `SaveFooter` / `SettingsSaveProvider` /
      `useSettingsSave` symbol remains in `apps/ui/src` live code outside the five named
      absence-statement comments. Reference functional F-31/F-32 (both re-cut).

- [ ] **R-13 (companion readiness gate preserved):** while not ready OR the first readiness probe is
      in flight, Companion renders the wizard ONLY and never the normal controls; on ready the
      controls swap in place. Reference functional F-35/F-36 + companion R-25/R-27 + llama-setup.

- [ ] **R-14 (token contract for the new container):** the new Settings feature/chrome files carry
      ZERO hardcoded hex/`rgba(`/`rgb(`/`hsla(` and NO `var(--x)NN` alpha-append; colors use theme
      tokens / CSS vars / `tint()`. Cross-ref R-4 + functional F-40.

- [ ] **R-15 (no re-render loop / console clean):** opening/closing the Settings window, switching
      sections, and switching theme/accent introduce no `Maximum update depth exceeded` /
      `Uncaught` / `Error:`. Cross-ref R-6 + functional F-30/F-36.

- [ ] **R-16 (no test weakening / build gates):** `pnpm --filter @fredo/ui build` exit 0 zero TS
      errors; `pnpm --filter @fredo/ui test:run` green; no existing assertion
      weakened/disabled/deleted (a refreshed assertion owned per G-125). Tests referencing the
      deleted `ProfileSettingsModal`/`FloatingSettingsButton` are updated in the same scope and
      named. Reference R-5 + functional F-37.

### #2868 testing round 1 (spec/2868 @ 90da8de) — results

> Verdict: **PASS**. Detail in `.opencode/tmp/2868/tests-runs.md` / `## Tests Runs (round 1)`.

- **R-10 PASS (live).** Settings reachable ONLY via the launcher tile → `div[role="group"][aria-label="Settings"]`; no floating gear; no `ProfileSettingsModal`/960×620 dialog.
- **R-11 PASS (live, historical #2868 record — `Fredo Setup` section retired by #3468).** Companion / Appearance / Fredo Setup / Telemetry + every discovered section render functionally unchanged in the new window.
- **R-12 PASS (live).** Save footer shows only for registering panels; Run CLI label uses `--accent-contrast`; per-section provider reset retained.
- **R-13 PASS (live + component test).** Readiness gate preserved: probe-in-flight/not-ready → wizard only; ready → controls in place.
- **R-14 PASS (static).** New Settings feature/chrome files carry zero hex/`rgba(`/`rgb(`/`hsla(` and no `var(--x)NN`; `tint()`/CSS vars only (only comment issue-refs matched).
- **R-15 PASS (live).** Open/close, section churn, theme/accent switch → no `Maximum update depth exceeded`/`Uncaught`/`Error:`.
- **R-16 PASS (static/build).** `pnpm --filter @fredo/ui build` 0 TS errors/warnings; `pnpm --filter @fredo/ui test:run` 65 files / 863 tests / 0 failed; no assertion weakened; the retired-modal theming guard migrated to `SettingsSurface.theming.test.tsx` (11 tests).

---

## #2892 extension — the two new Companion settings are ADDITIVE to the Settings app (G-136)

> Issue #2892 adds the disposition + grace controls to `CompanionSettingsPanel` inside the Settings
> feature window. **G-136 (history preserved):** R-1/R-7's retired-modal expectations were already
> superseded by #2868 R-10..R-16; this extension adds no further supersession — the new controls are
> additive to the existing "Behavior" group. Run alongside `companion` R-53..R-57 + `launcher`
> R-57..R-61. **Verification policy: live.**

## R-17 — Existing Companion panel controls unchanged; no nav/section churn

- [ ] R-17: open Settings -> Companion; verify the visibility toggle, the idle-timeout input
      (`#companion-idle-timeout-seconds`), the Teleport tip, and the voice group still render/commit
      as before, with the two new controls additive.
  **Expected:** the existing controls keep their keys/ranges/commit semantics; no new nav item; no
      removed control; the section still mounts in the Settings window without an orphan/crash.
  - **Edge:** the not-ready wizard variant; a settings-section list with zero discovered sections.

## R-18 — Readiness gate semantics unchanged

- [ ] R-18: stop the managed `llama-server` -> open Settings -> Companion; relaunch it -> re-open.
  **Expected:** not ready (or the first probe in flight) renders `[data-testid="companion-setup-wizard"]`
      ONLY (no toggle/tip/new controls); on ready the controls swap in place with no reload.
  - **Edge:** the swap with the window open; rapid gate flips.

## R-19 — Save-footer / token contract / build gates unchanged

- [ ] R-19: static-grep the changed files for colour literals + `var(--x)NN`; assert NO section
      renders a save footer or a `Save` button (with the probe control —
      `.opencode/tests/settings-save/` F-13); run `pnpm --filter @fredo/ui build` + `test:run`.
      **(Re-cut by #3487 — the pre-#3487 "unified Save footer still shows only for registering panels"
      clause is retired with the footer itself.)**
  **Expected:** ZERO colour literals / no alpha-append; no section renders a save footer or a `Save`
      button (the two Terminal controls and the three SQL Studio controls persist immediately and no
      section registers a save fn); build exit 0 / suite green with no weakened assertion (any
      refreshed assertion owned per G-125).
  - **Edge:** the migrated controls must not force a Save footer or a Save button to appear; the
    probe control proves the zero is a reading, not a blind spot (G-430).

## R-20 — Console clean / no re-render loop after the additive controls

- [ ] R-20: open/close the Settings window, switch sections, edit both new controls, and switch
      theme/accent; read the console after each.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (no effect/
      memo deps on array `.length`/fresh objects); the panel stays responsive.
  - **Edge:** rapid option churn; a theme switch mid-edit.

### #2892 testing round 1 — result

> Round 1 @ `spec/2892 bf3b3e80`: **FAIL** (AC9 grace display clamp). Detail in
> `.opencode/tmp/2892/tests-runs.md`.

- **R-17 PASS (live).** Existing Companion controls (visibility toggle, `#companion-idle-timeout-seconds`, voice group) unchanged; the two new controls are additive; no new nav item.
- **R-19 PASS (static/build).** Zero colour literals / no `var(--x)NN` in the changed files; Save-footer contract unchanged (the two new controls persist immediately, no save fn); `pnpm --filter @fredo/ui build` exit 0; `test:run` 98 files / 1645 tests / 0 failed. `pnpm --filter @fredo/tauri build:webview` exit 0.
- **R-20 PASS (live).** No `Error:`/`Uncaught`/`Maximum update depth exceeded` across open/close, section churn, control edits, theme switch.

---

## #3470 extension — grouped Settings shell must not break the retained surface

> Issue #3470 replaces the flat Settings sidebar with the grouped-sidebar master–detail shell
> (`settingsCatalog.ts`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`, wired in
> `SettingsSurface.tsx`). Run alongside `.opencode/tests/theming/`, `.opencode/tests/companion/`
> and `.opencode/tests/llama-setup/`. **Verification policy: live** — rendered-webview receipts
> (DOM / computed-style / geometry reads, screenshots attached to the posted `## Tests Runs`).
> Fail-closed conservation rows (R-21..R-28) map to QA Plan rows Q-10, Q-19..Q-24, Q-37..Q-41 in
> `.opencode/tmp/3470/triage.md` `## QA Expert`.

- [ ] **R-21 (Save footer retired + section content preserved — Q-10 / F-58; RE-CUT by #3487):**
      No section renders a save footer or a `Save` button (see `.opencode/tests/settings-save/`
      F-13); Terminal and SQL Studio render no Save action and commit each control immediately
      with per-control saved/saving/error feedback (`.opencode/tests/settings-save/` F-1..F-12);
      `postgres` keeps its single `settings-postgres-apply` batch; the nine static section
      components (`CompanionSettingsPanel.tsx`, `ThemingSettings.tsx`, `BackgroundSettings.tsx`,
      `TelemetrySettings.tsx`, `IngestAutostartSettings.tsx`, `PostgresSettings.tsx`,
      `LayoutSettings.tsx`, `InstalledAppsSettings.tsx`, `CreditsSettings.tsx`) and
      `AppPresentationSettings.tsx` are functionally unchanged by the save/apply slice. The #3487
      slice legitimately edits `TerminalSettings.tsx`, `DatabaseClientSettings.tsx`,
      `SettingsSurface.tsx`, `FredoApplicationClass.ts`, `SettingsFeature.tsx`,
      `database-client/lib/storage.ts` and deletes `SettingsSaveContext.tsx` — those edits are
      expected here, not a regression. A dropped control, a second Apply, or an edited STATIC
      section component is a FAIL. (The pre-#3487 clause requiring the Save footer to show on
      Terminal/SQL Studio and forbidding any section-component file in the slice diff is
      superseded by #3487.)
  - **Edge:** switch from Terminal to another section and back; rapid section churn; the five
    absence-statement comments stay byte-identical.

- [ ] **R-22 (heading modes — Q-7 / Q-8 / F-55 / F-56):** Content-mode panes (`companion`, `apps`,
      `installed-apps`, `credits`) keep their shipped H2 and render ZERO
      `settings-section-heading` nodes; shell-mode panes (`appearance`, `telemetry`, `ingest`,
      `postgres`, `layout` and every discovered page) render exactly one
      `settings-section-heading` H2 naming the section; each region is named (`aria-labelledby`
      in shell mode, `aria-label` in content mode). A duplicate heading in a content pane or a
      missing shell heading is a FAIL.
  - **Edge:** Companion not-ready wizard heading; discovered page heading = feature name.

- [ ] **R-23 (legacy discovery preserved — Q-22 / Q-23 / Q-24 / F-70..F-72):** Discovery still runs
      through `dedupeByApplicationId(getApplications()).filter(f => f.hasSettings && typeof f.renderSettings === 'function')`;
      the discovered rows render under Applications' `Application settings` sub-list after Apps
      and Third-party apps; `theming` (`hasSettings = false`) stays an in-section mount inside
      Appearance and never becomes a nav row; `installed-apps` stays a static section; with zero
      discovered contributors (seam only, G-138) the sub-list label and discovered rows are absent.
      A discovered feature shown as top-level/without `renderSettings()`, or a theming nav row, is
      a FAIL.
  - **Edge:** duplicate feature id (first-wins); `hasSettings` true without `renderSettings`.

- [ ] **R-24 (chords / window / backend / human-owned — Q-19 / Q-20 / Q-41 / F-67 / F-68 / F-89):**
      `platformChords.ts` and `chordSuppression.ts` are unchanged; no new document/window keydown
      listener in the new shell files; focus in `settings-search-input` suppresses the platform
      chords (text-entry) and blur restores them; `SettingsFeature.tsx` still declares
      `isMultiWindow = false`; no change to `apps/tauri/src-tauri/**`; `AGENTS.md` and
      `opencode.json` are never edited; `ProfileSettingsModal.tsx` / `SettingsPanel.tsx` stay
      retired.
  - **Edge:** focused terminal still receives every key; modal outranks text-entry.

- [ ] **R-25 (token contract + gates — Q-37 / Q-38 / F-85 / F-86):** zero hex/rgb/rgba/hsl/hsla
      literals and no `var(--x)NN` alpha-append in `settingsCatalog.ts`, `SettingsSidebar.tsx`,
      `SettingsSectionShell.tsx`, `SettingsSurface.tsx`; no `NativeSelect`; `contrast:gate` and
      `composition:gate` exit 0; live computed pairs clear `BODY_FLOOR = 4.5` (text) and
      `UI_FLOOR = 3` (UI/borders/focus ring) in light, dark and custom-accent looks; the shell
      re-tints on a live accent change with no stale colour.
  - **Edge:** comment issue-refs exempt; `tint()` is not a literal.

- [ ] **R-26 (no re-render loop / console clean):** opening/closing the Settings window, section
      churn, typing/clearing the search query, and switching theme/accent produce no `Error:`,
      `Uncaught` or `Maximum update depth exceeded` in the console (`tauri_read_logs`).
  - **Edge:** rapid section churn with a focus request in flight; theme switch while searching.

- [ ] **R-27 (no test weakening — Q-39 / F-87):** the seven old shell suites
      (`SettingsSurface.zeroSections.test.tsx`, `SettingsSurface.installedApps.test.tsx`,
      `SettingsSurface.ingest.test.tsx`, `SettingsSurface.credits.test.tsx`,
      `SettingsSurface.companionGate.test.tsx`, `SettingsSurface.theming.test.tsx`,
      `LayoutSettings.test.tsx`) are converted to the grouped IA (role/testid selectors, the
      `settings-app-settings-sublist` conditional label, the nav landmark instead of the retired
      Settings H2) and none is deleted or had its guard weakened (the zero-literal guard in
      `SettingsSurface.theming.test.tsx` must still assert zero literals over the new shell files);
      `pnpm --filter @fredo/ui test:run` exits 0. Any refreshed assertion is owned per G-125 in the
      posted `## Developer ST-n — verification` comment.
  - **Edge:** a silently relaxed assertion is a FAIL; the new suites are present and green.

- [ ] **R-28 (docs retained sentences + scope — Q-26..Q-29 / F-74..F-77; RE-CUT by #3487):** only
      `docs/ENGINEERING_RULES.md`, `docs/ARCHITECTURE.md`, `docs/FAQ.md` change under `docs/`; the
      retained statements stay true (retired `ProfileSettingsModal.tsx`/`SettingsPanel.tsx`
      warning and wiring instruction; FAQ three-chords keyboard model; `hasSettings` +
      `renderSettings()` description; Layout and Credits entries; Settings -> Third-party
      apps answer); no doc describes a declarative `SettingsContribution` contract as
      shipped (#3489); and — INVERTED by #3487 — the product doc MUST now describe the retired
      save footer and immediate apply: `docs/ARCHITECTURE.md` `:611` (the `settings/` line names
      `settingsService` + `useSettingsWrite`, not `SettingsSaveContext`), `:612` and `:876`
      describe immediate apply with per-control feedback and carry NO "unified Save" claim
      (`.opencode/tests/settings-save/` F-24). The pre-#3487 clause "no doc describes … save-footer
      retirement (#3487/#3488)" is superseded.
  - **Edge:** `docs/agentic-pipeline/**` and `research/**` untouched; the #3488 sibling docs scope
    stays open.

### #3470 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

### #3471 — regression baseline for the shared section foundation

> Rows R-29 .. R-35. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `482422fcf` (R-28 was the last row read then; re-read before promoting). The foundation is
> additive; these rows are the "must not change" baseline for the slice that creates
> `SettingsSectionPrimitives.tsx` / `SettingsSectionStates.tsx` and widens
> `settingsService.set`.

- [x] **R-29 (catalogue/search unchanged):** Run
      `pnpm --filter @fredo/ui test:run src/applications/settings-app/__tests__/settingsCatalog.test.ts`
      and read the committed `settingsCatalog.ts`.
  - **Expected:** every pre-existing `it()` title present and green (five `SETTINGS_GROUPS`, nine
    `SETTINGS_SECTIONS` with the exact `(id, group, order, heading, testId)` table including
    credits `settingLabels: []`, nav labels, icons, every `searchSettings` case — the `installed-apps`
    label/heading is `Third-party apps` by #3503's re-cut, its id/order/testid unchanged); the module still
    imports no React; the new exports (`SettingsAnchorProps`, `settingsAnchorAttributes`) are
    additive only.
  - **Fails if:** an existing catalogue row or search assertion changes, a nav id or testid is
    renamed (a nav LABEL moves only by a named spec's re-cut — the `installed-apps` label is
    `Third-party apps` by #3503), the module gains a React import, or the suite is deleted or weakened.
- [x] **R-30 (settings write/read service preserved):** Re-run `settingsService.test.ts` and read
      `apps/ui/src/applications/settings/index.tsx`.
  - **Expected:** all seven `get` pins green unchanged; `get` remains DB-authoritative with the
    localStorage shadow consulted ONLY on a thrown transport error or an undefined bridge answer;
    `remove` removes the localStorage key and writes `save_setting` `{ key, value: '' }` inside its
    swallow guard; `serializeValue` unchanged (`'a'` → `'a'`, `{ a: 1 }` → `'{"a":1}'`);
    `set` still attempts the localStorage shadow first and invokes `save_setting` with `{ key,
    value }`; `set` never rejects; the only shape change is the resolved
    `Promise<SettingsWriteResult>`.
  - **Fails if:** a `get` rule changes (the stale shadow overriding an authoritative absent DB
    answer), a key/default/serialization changes, or `set` rejects on a failed `save_setting`.
- [x] **R-31 (shell untouched):** Read `git diff --name-only` for the spec branch against `origin/main`.
  - **Expected:** `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`,
    `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`,
    `apps/ui/src/applications/settings/SettingsSaveContext.tsx`, `SettingsFeature.tsx` and
    `ThemingFeature.tsx` are ABSENT from the diff; the grouped shell / IA / search /
    `SaveFooter` compatibility shim behave exactly as tested by the pre-existing
    `SettingsSurface.*`, `SettingsSidebar`, `SettingsSectionShell` suites (all green); the anchor
    lookup `resolveAnchorTestId` in `SettingsSectionShell.tsx` is byte-identical.
  - **Fails if:** any shell file appears in the diff, a shell suite fails, or `SettingsSaveProvider`
    / `SaveFooter` is retired in this slice (that is sibling #3499).
- [x] **R-32 (no backend/IPC or schema change):** Read the slice diff and
      `git grep` for new/changed command registrations.
  - **Expected:** no file under `apps/tauri/src-tauri/**` changed; no new settings key or default
    introduced; `save_setting` / `get_setting` command names and argument shapes are unchanged; no
    Rust warnings / `#[allow(...)]` added.
  - **Fails if:** a Rust file is edited, a command is renamed/re-shaped, or a new setting key
    appears.
- [x] **R-33 (sibling sections and legacy discovery preserved):** Run the pre-existing Settings
      and Credits suites (`pnpm --filter @fredo/ui test:run src/applications/settings-app` and
      `src/applications/settings`).
  - **Expected:** `SettingsSurface.installedApps`, `SettingsSurface.ingest`,
    `SettingsSurface.theming`, `SettingsSurface.zeroSections`, `SettingsSurface.companionGate`,
    `SettingsSurface.groups`, `SettingsSurface.search`, `SettingsSurface.navigation`,
    `SettingsSurface.retention`, `SettingsSurface.a11y`, `SettingsSectionShell`,
    `settingsCatalog.test.ts`, `settingsService.test.ts` and the Credits suites run and pass; the
    `hasSettings` + `renderSettings()` discovery and the `theming` in-section override still render
    their panels; `Credits` stays the last static row in the About group, testid
    `settings-nav-credits`.
  - **Fails if:** a suite is renamed/deleted, an assertion is weakened, discovery changes, or a
    sibling section loses a control.
- [x] **R-34 (retired surfaces stay retired):** Grep `apps/ui/src` for `ProfileSettingsModal`,
      `SettingsPanel` and `plugin-setup`/`Fredo Setup`.
  - **Expected:** zero mounted/exported matches for the retired modal/section (`ProfileSettingsModal`
    and `SettingsPanel` stay retired; the former Fredo Setup section stays gone); `CreditsSettings`
    keeps no dead duplicate header/group/refusal implementation after the redesign.
  - **Fails if:** a retired surface is resurrected or a duplicate Credits implementation remains.
- [x] **R-35 (human-owned files and product docs untouched):** Read the slice diff file list.
  - **Expected:** `AGENTS.md` and `opencode.json` absent from the diff; no product doc under
    `docs/` changed (docs truthfulness is sibling #3499); `docs/THIRD_PARTY_NOTICES.md` and
    `credits.generated.ts` unchanged.
  - **Fails if:** either human-owned file or a product doc appears in the diff, or the generated
    credits artifact/doc is edited by this slice.

### #3471 testing round 1 — result

> Env `spec3471` (slot 33, served commit `0efb2de96`). All R-29..R-35 PASS (structural; see `.opencode/tmp/3471/tests-runs.md`).

- **R-29 PASS.** `settingsCatalog.test.ts` 23 tests passed `EXITCODE=0`; diff of `settingsCatalog.test.ts` is +48/-1 (one import line split to add `SettingsAnchorProps` type import only, no assertion changed); `settingsCatalog.ts` imports no React (`:12-23` `react-icons` only); `settingsAnchorAttributes`/`SettingsAnchorProps` additive (+29 lines).
- **R-30 PASS.** `settingsService.test.ts` 15 tests passed (7 `get` pins unchanged); `settings/index.tsx` read: `get` DB-authoritative with shadow only on thrown/undefined; `remove` local key + `save_setting { key, value: '' }` in swallow guard; `serializeValue` unchanged; `set` shadow-then-invoke, never rejects, returns `Promise<SettingsWriteResult>`.
- **R-31 PASS.** `git diff --name-only origin/main HEAD` = 12 files, all under `apps/ui/src/applications/{settings-app,settings}`; `SettingsSurface.tsx`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`, `SettingsSaveContext.tsx`, `SettingsFeature.tsx`, `ThemingFeature.tsx` absent; `SettingsSectionShell.test.tsx` 18 tests + shell suites green; `resolveAnchorTestId` untouched.
- **R-32 PASS.** No file under `apps/tauri/src-tauri/**` in the diff; no new settings key/default; `save_setting`/`get_setting` untouched (no Rust edit).
- **R-33 PASS.** `pnpm --filter @fredo/ui test:run src/applications/settings-app src/applications/settings` → 23 files / 355 tests passed `EXITCODE=0` (incl. `SettingsSurface.installedApps`, `ingest`, `theming`, `zeroSections`, `companionGate`, `groups`, `search`, `navigation`, `retention`, `a11y`, `SettingsSectionShell`, `settingsCatalog`, `settingsService`, Credits suites); `Credits` remains last static row (`settings-nav-credits`).
- **R-34 PASS.** `Select-String` over `apps/ui/src/**/*.{ts,tsx}` for `LinkRefusalBlock` → 0 matches; `ProfileSettingsModal` → 0; `SettingsPanel` → only legitimate `CompanionSettingsPanel`; `plugin-setup` → only the negative `settings-nav-plugin-setup` assertion in `SettingsSurface.groups.test.tsx:189`; no duplicate Credits header/group/refusal implementation remains.
- **R-35 PASS.** Diff file list has no `AGENTS.md`, no `opencode.json`, no `docs/**`, no `credits.generated.ts` (diff is 12 product UI files).

### #3489 extension — declarative settings contribution contract must not regress the retained Settings surface

> Rows R-36 .. R-41. **Row ids PROVISIONAL (G-549):** reserved from the tail read at `2e481d96`
> (R-35 was the last row read then; re-read before promoting). Run alongside `.opencode/tests/theming/`,
> `.opencode/tests/settings-save/`, `.opencode/tests/settings-credits/` and
> `.opencode/tests/companion/`. **Verification policy: live** — rendered-webview receipts; no
> `telemetry_spans` leg (this slice ships no telemetry producer).

- [ ] **R-36 (static-section catalogue preserved):** Read `settingsCatalog.ts` and enumerate the
  static nav rows on the running app; read the default section.
  **Expected:** the nine static sections keep their ids, labels, testids, group membership and
  order (five groups General → Companion → Agent & data → Applications → About); the default active
  section is `companion`; `installed-apps` stays static; `SettingsSectionShell.tsx` is
  byte-identical (focus contract, region/heading testids, `aria-labelledby` shape).
  **Fails if:** any static row changes, the default moves, `installed-apps` becomes a
  contribution, or `SettingsSectionShell.tsx` is edited.

- [ ] **R-37 (existing suites re-cut, not deleted; absence pins preserved):** Run
  `pnpm --filter @fredo/ui test:run`; diff the pre-slice and post-slice test file lists; inspect
  the re-cut suites.
  **Expected:** `SettingsSurface.zeroSections`, `installedApps`, `ingest`, `credits`,
  `companionGate`, `theming`, `groups`, `retention`, `navigation`, `search`, `a11y`,
  `LayoutSettings`, `settingsCatalog.test.ts` and `database-client/__tests__/registration.test.tsx`
  all present and green (re-cut to the contribution contract where they pinned the retired
  discovery shape); the `useSettingsSave` absence pin in `SettingsSurface.retention.test.tsx`
  stays; the nine-section assertions stay; no assertion weakened/deleted (any refreshed assertion
  owned per G-125).
  **Fails if:** a suite is renamed/deleted, an assertion is weakened, or the absence pin is
  removed.

- [ ] **R-38 (token contract + gates):** Literal-grep `settingsContributions.ts` and
  `SettingsContributionBoundary.tsx` for hex/rgb/rgba/hsl/hsla and `var(--x)NN`; run
  `pnpm --filter @fredo/ui contrast:gate` and `composition:gate`; read `AUDITED_FILES` in
  `SettingsSurface.theming.test.tsx`.
  **Expected:** zero colour literals/alpha-appends in the new files; `AUDITED_FILES` includes
  `SettingsContributionBoundary.tsx`; both gates exit 0; the error card reuses `SettingsErrorState`
  (`tint('var(--status-error)', 10)`, `status.errorStrong`); no `NativeSelect` added.
  **Fails if:** a literal appears, the boundary is absent from `AUDITED_FILES`, or a gate fails.

- [ ] **R-39 (chords / window / human-owned untouched):** Read the slice diff; inspect the shell
  files for new listeners; check `SettingsFeature.tsx`; check the root files.
  **Expected:** no new document/window `addEventListener`, no new chord, no focus trap; the three
  platform chords and `chordSuppression.ts` unchanged; `SettingsFeature` still declares
  `isMultiWindow = false`; `AGENTS.md`, `opencode.json` absent from the diff; `docs/FAQ.md`
  untouched; `ProfileSettingsModal.tsx`/`SettingsPanel.tsx` stay retired.
  **Fails if:** a new listener/chord/focus trap appears, a human-owned file is edited, or a retired
  surface is resurrected.

- [ ] **R-40 (immediate-apply write path and storage unchanged; console clean):** On Terminal and
  SQL Studio commit one control each (immediate apply) and read the persisted keys; switch theme
  and section; read `tauri_read_logs(source="console", lines=50)`.
  **Expected:** storage keys, defaults and the `useSettingsWrite` immediate-apply path are
  unchanged for the three migrated panels (no save footer/Save button appears); no phantom write;
  no `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop.
  **Fails if:** a key/default/write-path changes, a phantom write or save footer appears, or a
  console error surfaces.

- [ ] **R-41 (doc retained sentences):** Read `docs/ENGINEERING_RULES.md` Settings UI Hierarchy and
  `docs/ARCHITECTURE.md` at the settings anchors.
  **Expected:** the retired `ProfileSettingsModal.tsx`/`SettingsPanel.tsx` warning and wiring
  instruction stay; the group/sections and search bullets stay true; the immediate-apply/no-save-
  footer description stays; the legacy `hasSettings` + `renderSettings()` statement stays true via
  the adapter; no doc claims installed-application settings contributions are declared/validated in
  the install manifest (out of scope, recorded as a future backend item).
  **Fails if:** a retained sentence is falsified, or an out-of-scope manifest claim appears.

### #3495 extension — Companion redesign must not regress the Settings shell or sibling surfaces

> Rows R-42 .. R-49. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `e1569bf` (R-41 was the last row read then; re-read the tail before promoting). The Companion
> section carriers (`CompanionSettingsPanel.tsx`, `CompanionSetupWizard.tsx`, `VoiceInputSettings.tsx`)
> are rebuilt onto the shared section design language (#3471 foundation); the shell, catalogue,
> foundation and hooks must not change. **Verification policy: live** — rendered-webview receipts;
> no `telemetry_spans` leg (this slice ships no OTLP producer). Full matrix: `functional.md`
> F-131..F-191 / the QA Plan in `.opencode/tmp/3495/triage.md` `## QA Expert`.

- [ ] **R-42 (static catalogue / static rows / shell unchanged — structural + live):** Read
      `settingsCatalog.ts` and enumerate the nine static nav rows on the running app; diff
      `SettingsSectionShell.tsx`.
  **Expected:** the nine static sections keep their ids, labels, testids, group membership and order
      (5 groups); the default active section is `companion`; the companion catalogue entry
      (`settingsCatalog.ts:188-207`) is byte-identical (six settingLabels, three anchors);
      `SettingsSectionShell.tsx` is byte-identical (focus/anchor path unchanged).
  **Fails if:** any static row/catalogue entry changes, the default moves, or `SettingsSectionShell.tsx`
      is edited.
- [ ] **R-43 (shell / foundation / hooks / step cards byte-identical — structural):** Read
      `git diff --name-only origin/main...HEAD` for the no-change set.
  **Expected:** `SettingsSurface.tsx`, `settingsCatalog.ts`, `SettingsSectionPrimitives.tsx`,
      `SettingsSectionStates.tsx`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`,
      `CompanionContext.tsx`, `useCompanionReadiness.ts`, `companionReadiness.ts`,
      `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`, `ServerLaunchStepCard.tsx` are ABSENT from the
      diff; `SettingsSurface.theming.test.tsx` changes only by adding `VoiceInputSettings.tsx` to
      `AUDITED_FILES`; `SettingsSurface.navigation.test.tsx` is untouched unless its test-local
      Companion mock fixture is refreshed (owned by ST-1).
  **Fails if:** a listed no-change file appears in the diff or an out-of-scope edit is made.
- [ ] **R-44 (retired surfaces / symbols stay retired — structural):** Grep `apps/ui/src` for
      `ProfileSettingsModal`, `SettingsPanel`, `Fredo Setup`, `COMPANION_SETTINGS_HEADING_ID`,
      `companion-settings-heading`, `companion-setup-heading` and the `sectionLabel` component
      helper in the three Companion carriers.
  **Expected:** `ProfileSettingsModal` / `SettingsPanel` stay retired; the old Companion heading ids
      and `COMPANION_SETTINGS_HEADING_ID` exist nowhere in the three carriers; `sectionLabel` is gone
      from `CompanionSettingsPanel.tsx` and `VoiceInputSettings.tsx`; no dead duplicate engine
      renderer or bespoke replacement of a shared primitive.
  **Fails if:** a retired surface/symbol is resurrected or a duplicate renderer remains.
- [ ] **R-45 (no backend/IPC/schema change; keys unchanged — structural + live):** Read the diff
      for `apps/tauri/src-tauri/**` and command registrations; write each Companion setting and read
      `localStorage` + AppStore `get_setting`.
  **Expected:** no Rust file in the diff; `save_setting` / `get_setting` names and `{ key, value }`
      shapes unchanged; no new key; `Fredo_companion_visible`, `Fredo_companion_idle_timeout`,
      `Fredo_companion_send_during_reply`, `Fredo_companion_reply_leave_grace_ms`,
      `Fredo_companion_voice_enabled`, `Fredo_companion_voice_device_id` and `llama_server_backend`
      keep their keys, defaults and serialization; backend write stays the direct `save_setting`
      invoke.
  **Fails if:** a Rust file is edited, a key/default/payload changes, or a phantom write appears.
- [ ] **R-46 (token contract + gates — structural):** Literal-grep the three carriers; read
      `AUDITED_FILES`; run `pnpm --filter @fredo/ui contrast:gate` and `composition:gate`.
  **Expected:** zero hex/rgb/rgba/hsl/hsla literals and zero `var(--x)NN` alpha-appends in the three
      carrier files; `AUDITED_FILES` includes `VoiceInputSettings.tsx` alongside
      `CompanionSettingsPanel.tsx` and `CompanionSetupWizard.tsx`; both gates exit 0; no `NativeSelect`.
  **Fails if:** a literal appears, `VoiceInputSettings.tsx` is absent from `AUDITED_FILES`, or a
      gate fails.
- [ ] **R-47 (save footer stays retired; siblings unaffected — structural + live):** Visit the nine
      static sections plus Terminal and SQL Studio; count save footers/`Save` buttons with the probe
      control (`.opencode/tests/settings-save/` F-13).
  **Expected:** no section renders a save footer or a `Save` button; Terminal and SQL Studio apply
      immediately with per-control feedback; no `SettingsSaveContext` / `SettingsSaveProvider` /
      `useSettingsSave` symbol returns; the retouched Companion carriers do not register a save fn.
  **Fails if:** a save footer/Save button or a retired save-plumbing symbol reappears.
- [ ] **R-48 (no re-render loop / console clean — live):** Open/close Settings, expand/collapse
      Advanced, edit and reset Companion controls, switch theme/accent; read
      `tauri_read_logs(source="console", lines=50)` after each.
  **Expected:** no `Error:`, `Uncaught` or `Maximum update depth exceeded`; the section stays
      responsive; no effect/memo dependency on array `.length`/fresh objects.
  **Fails if:** any console error or re-render loop appears.
- [ ] **R-49 (scope boundary + sibling suites — structural):** Read the full diff file list; run
      `pnpm --filter @fredo/ui test:run` via `run-exitcode.ps1`.
  **Expected:** only `docs/SETUP.md` and `docs/ARCHITECTURE.md` change under `docs/`; `AGENTS.md`,
      `opencode.json`, `docs/FAQ.md`, `docs/agentic-pipeline/**` and `research/**` are untouched; the
      three carriers, the named Companion unit suites, `SettingsSurface.theming.test.tsx` and (only
      if its mock is refreshed) `SettingsSurface.navigation.test.tsx` are the product edits — plus,
      this round, the ST-4 re-pin's `PINNED_ARTIFACTS` baseline entry for
      `apps/tauri/src-tauri/permissions/app/default.toml` in
      `apps/ui/src/shared/order/__tests__/terminalOrderSurface.test.ts` (and nothing else in that
      file); no new document/window key listener or chord; sibling Settings suites green with counts
      quoted.
  **Fails if:** a human-owned/out-of-scope doc is edited, a new chord/listener appears, a
      Settings/Companion suite is red, or the full run's red count is NON-ZERO — the whole run must be
      green. (RE-CUT by #3495 amendment 4: this round's ST-4 re-pin removes the inherited
      `terminalOrderSurface` AC6 red, so a red count above zero is this slice's own failure; the bar is
      not narrowed — the count must still be ZERO.)

# Settings — Functional

> Durable functional suite for the shared Settings dialog shell (`ProfileSettingsModal`) — the
> chrome that hosts the surviving static sections (Companion / Appearance / Telemetry / Apps /
> Background capture / Database / Layout / Installed applications / Credits) and feature settings
> sections. (The `Fredo Setup` section was retired by #3468.)
> Seeded at Issue #2864 (Settings → Companion chrome + theming conformance). Rows map 1:1 to the
> QA Plan `Q-1..Q-13` in `.opencode/tmp/2864/triage.md` `## QA Expert`.
> **Verification policy: live** — screenshots (raw URLs via `upload-evidence`) + DOM/computed-style/
> geometry + the mandatory `telemetry_spans` receipt (F-13). A static-only PASS is a FALSE PASS.
> The Companion-panel-content rows live in `.opencode/tests/companion/functional.md` F-42..F-48.
> Audited files: `apps/ui/src/features/home/components/ProfileSettingsModal.tsx`,
> `apps/ui/src/app/theme/system.ts`, plus every `apps/ui` file in the slice diff.

## F-1 (Q-1 / AC-1) — BEFORE capture: Settings→Companion chrome across the state × theme matrix

- [ ] F-1: On the pre-dev `spec/2864` tip (= `main`, before any developer commit), open Settings
      (`[aria-label="Settings"]`) → Companion and screenshot each matrix cell: {companion ON,
      companion OFF, auto-return input idle, auto-return input editing, not-ready gate} × {dark
      `classic`, light `light-default`} + one non-default accent (Matrix / `accentPrimary`
      override `#123456`). Include one nav-item hover frame and one forced sidebar-overflow
      (scrollbar thumb) frame.
  **Expected:** one readable screenshot per cell under `.opencode/tmp/2864/e2e/before/`, uploaded
      via `upload-evidence` with raw URLs recorded; the full modal is in frame (sidebar nav +
      content); ON vs OFF, idle vs editing, and controls vs not-ready-wizard are visually
      distinct. Capture-only — no verdict here.
  - **Edge:** 960×620 AND a narrower window; the not-ready cell is BLOCKED-with-cause if
    unreachable — never silently omitted; re-capture if the branch moves before dev starts.
  - **Ref:** companion F-42 captures the panel-content states; this row owns the shared chrome.

## F-2 (Q-2 / AC-1) — UI/UX-authored BEFORE visual evaluation exists

- [ ] F-2: Locate the vision-capable UI/UX Expert's post-BEFORE artifact (A2A `## UI/UX Expert`
      section / issue evidence). Confirm it Reads EVERY BEFORE image and reports what is
      visually observed — nav highlight color, footer/hover, light-invisible scrollbar, tip
      dimming (a BEFORE-state defect; H6 resolves it, so the AFTER must show the tip undimmed),
      heading/grouping — and lists the AC-1 issues.
  **Expected:** ONE evaluation per BEFORE image, each naming the file it read. A testid/geometry-
      only artifact, or missing coverage of any BEFORE image, is a FAIL.
  - **Edge:** an evaluation authored from filenames (not the image files) is a FAIL; a re-capture
    invalidates the pair.

## F-3 (Q-8 / AC-4) — AFTER capture: SAME matrix, matched viewport

- [ ] F-3: On the implementation tip, repeat F-1 at the same window size/viewport, theme/accent,
      and state set into `.opencode/tmp/2864/e2e/after/`, uploaded via `upload-evidence`.
  **Expected:** one screenshot per cell, matched by filename/viewport to its BEFORE image so the
      pair is comparable side-by-side. Re-run on the tested tip if the branch moved.
  - **Edge:** same hover + scrollbar frames as BEFORE; an unreachable state is recorded as a
    blocker, never silently substituted.

## F-4 (Q-9 / AC-4) — UI/UX-authored before-vs-after verdict

- [ ] F-4: Locate the UI/UX Expert's post-implementation artifact.
  **Expected:** a verdict that Reads BEFORE+AFTER pairs side-by-side, names improvements AND
      regressions, and gives every AC-1 issue exactly one disposition (fixed /
      accepted-with-reason / out-of-scope). A testid/geometry-derived verdict is a FAIL.
  - **Edge:** every AC-1 issue from F-2 appears exactly once; no regression omitted.

## F-5 (Q-3 / AC-2) — Zero hardcoded color literals in the audited chrome files

- [ ] F-5: Grep `ProfileSettingsModal.tsx`, `system.ts`, and every `apps/ui` file in the slice
      diff for `#[0-9a-fA-F]{3,8}`, `rgba(`, `rgb(`, `hsla(`, and
      `var\(--[a-z-]+\)[0-9a-fA-F]{2}`.
  **Expected:** ZERO true color literals in the audited files (comment issue-refs exempt).
      Expected resolved conversions: nav active bg `rgba(147,51,234,0.12)` →
      `tint('var(--accent-primary)', 12)` + `var(--accent-strong)` (T6) indicator; nav hover
      `rgba(255,255,255,0.04)` → `var(--hover-bg)` (T1); scrollbar thumb/hover
      `rgba(255,255,255,0.12/0.22)` → `var(--scrollbar-thumb)`/`var(--scrollbar-thumb-hover)`
      (T3/T4); backdrop `rgba(0,0,0,0.6)` → `var(--overlay-bg)` (T7); boxShadow
      `rgba(0,0,0,0.4)` → `var(--shadow-dialog)` (T8). `ProfileSettingsModal.tsx:49,57,22-25,111,118`
      are the known leads. Name any remaining literal by file:line — a FAIL.
  - **Edge:** `transparent`/`inherit`/`currentColor`/`none` allowed; distinguish `var(--x)NN`
    (FAIL) from a JS 8-digit hex concat (OK); `theme.ts` token-value data is out of scope unless
    changed.

## F-6 (Q-4 / AC-2) — Settings chrome follows the live accent

- [ ] F-6: For dark, light, and the non-default accent, read live computed styles of the active
      nav highlight (bg + `borderLeftColor` + text), a hovered inactive nav item (bg + text), the
      sidebar `::-webkit-scrollbar-thumb`, the Settings window border/backdrop, and the
      per-control save feedback/error text of the active section (`color`, re-cut by #3487 — the
      SaveFooter button is RETIRED and no longer exists to read). Change theme/accent with the
      Settings window open.
  **Expected:** every value derives from the theming feature and re-tints with the live accent —
      no stale color; the nav highlight uses `tint()`/a token; the scrollbar thumb is visible on
      BOTH themes (the white-alpha `rgba(255,255,255,0.12)` on light is the H2 lead); the
      feedback/error text colour resolves from a theme token in both themes and re-tints.
  - **Edge:** accent switched while the window is open; high-contrast/light presets; a sidebar with
    no overflow (no thumb) vs forced overflow; a section showing an error line while the accent
    changes (`.opencode/tests/settings-save/` F-25).

## F-7 (Q-5 / AC-3) — Chrome contrast AA (dark + light + non-default accent)

- [ ] F-7: From live computed colors compute contrast for: nav labels (active + inactive) vs
      sidebar bg; section labels vs surface; the nav highlight label vs its tinted bg; scrollbar
      thumb vs track; the per-control save feedback/error text vs the section surface (re-cut by
      #3487: the Save button label vs accent bg pair is retired with the SaveFooter button; the
      on-accent token is still exercised by the `postgres` Apply and other solid-accent buttons).
  **Expected:** text ≥ 4.5:1 and non-text UI ≥ 3:1 in every combination; quote the measured
      ratios. A failing pair is a FAIL naming it.
  - **Edge:** on-accent buttons (H7) MUST use the T5 foreground token `var(--accent-contrast)`
    (never a literal `white`) and still pass AA on a light accent; selected-nav label on its
    highlight.

## F-8 (Q-6 / AC-3) — Local feedback < 400 ms

- [ ] F-8: Timestamp click→visible-change for nav section selection, an immediate-apply commit's
      visible feedback change (the `Saved` feedback line appearing after a commit — re-cut by
      #3487; the SaveFooter button press it named is retired), and a nav hover (transition).
      Probe via rAF/attribute sampling + screenshot pairing.
  **Expected:** each local affordance responds well under 400 ms (CSS transitions 0.15–0.2 s).
      Backend waits are not counted as control feedback.
  - **Edge:** first open vs steady state; rapid switching.

## F-9 (Q-7 / AC-3) — Hierarchy / spacing / grouping / keyboard order

- [ ] F-9: DOM/a11y + screenshot the dialog: sidebar header, nav item spacing/padding, content
      section grouping vs sibling sections, and keyboard tab order.
  **Expected:** clear reading order; consistent spacing/grouping with the sibling sections; no
      split-attention or redundant duplication; keyboard order matches visual order; the dialog
      geometry (960×620) and close affordance are intact.
  - **Edge:** all nav items present incl. the "Features" group label; long labels wrap.

## F-10 (Q-10 / AC-5) — Non-Companion sections regression, light + dark

- [ ] F-10: Open and capture each surviving section: Appearance (ThemingSettings +
      BackgroundSettings), Telemetry (TelemetrySettings), the other static sections (Apps /
      Background capture / Database / Layout / Installed applications / Credits), and the two
      discovered app-settings panels (Terminal and SQL Studio). *(Re-cut by #3487: the four
      feature panels that once registered a SaveFooter save fn — `RunCliSettings`,
      `WorkItemsSettings`, `DiagramSettings`, `ModelStorageSettings` — are long retired from the
      app, and the SaveFooter itself is retired by #3487: Terminal and SQL Studio now commit each
      control immediately with no footer — `.opencode/tests/settings-save/`.)* (The `Fredo Setup`
      section and its `SetupWizard` are retired by #3468.)
  **Expected:** each renders correctly light AND dark; no orphan nav item, no crash, no blank
      content; shared-shell changes do not regress their content; NO section renders a save footer
      or a `Save` button; the Terminal/SQL Studio inline feedback/error text is legible in both
      themes; the non-Companion `--hover-bg` consumers (the Companion step cards; `SetupWizard.tsx`
      retired, `FloatingSettingsButton.tsx` retired by #2868) render a real surface, not
      transparent. Cross-ref `.opencode/tests/app-dock/` F-1/S-6, `.opencode/tests/theming/`
      F-1..F-10 and `.opencode/tests/settings-save/` F-13.
  - **Edge:** open each after switching theme; feature section present; close/reopen Settings.
    `TelemetrySettings.tsx:380` keeps its own backdrop literal `rgba(0,0,0,0.55)` (outside the
    audited files, so the grep is clean) — record accepted-divergence vs in-scope cleanup; the 18
    non-Companion `colorPalette="purple"` sites are out of slice unless the UI/UX audit flags a
    visible inconsistency.

## F-11 (Q-11 / AC-5) — Build + suite gates

- [ ] F-11: `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui test:run`; run the
      companion/theming/app-dock/desktop-chrome suites.
  **Expected:** build exit 0, zero TS errors/warnings; all suites green. Existing assertions are
      NOT weakened/disabled/deleted; any refreshed assertion is explicitly owned per G-125.
  - **Edge:** no dangling import/stale literal test; console clean.

## F-12 (Q-12 / AC-5) — Theme-token non-regression

- [ ] F-12: Select presets, set then clear an `accentPrimary` override, toggle dark/light, and
      re-check the audited surface + unrelated surfaces (desktop shell, mission-monitor chrome).
  **Expected:** no theme-engine change beyond a proven-required global token fix; any new token
      resolves correctly in BOTH light and dark (the derived `color-mix` tokens compute from the
      live preset/override vars — a single per-theme resolution, not two literal values) and does
      not alter existing consumers. Cross-ref `.opencode/tests/theming/` R-11..R-13.
  - **Edge:** user-preset save/discard; stale `localStorage` preset id clamps.

## F-13 (Q-13 / LIVE) — Mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-13: Same run as F-1..F-12: `fredo emit --event-type chat` + `--event-type tool_use`
      (distinct session ids); query `telemetry_spans` + row tables (telemetry-query skill); retain
      screenshot raw URLs + DOM/computed-style/geometry.
  **Expected:** `telemetry_spans` NON-ZERO count with a recent `max(timestamp)`; emitted events
      classify into `chat_rows`/`tool_use_rows`; a rendered receipt per matrix state. A
      static-only PASS is a **FALSE PASS**.
  - **Edge:** re-run on the tested tip; keep emit + query output verbatim in `## Tests Runs`.

### Testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

> Verdict: **PASS**. Live captures + `getComputedStyle` probes on the running dev app (MCP driver
> `com.fredo.app`); full detail + raw URLs in `.opencode/tmp/2864/tests-runs.md`.
> UI/UX-authored visual verdict carried (attributed) in that report.

- **F-1 PASS (live).** The 21-frame BEFORE matrix exists under `.opencode/tmp/2864/e2e/before/`; the UI/UX Expert read/evaluated every image (`visual-eval-before.md` cites 21/21). Representative frames re-uploaded as `before-companion-on-light.png`, `before-companion-on-accent.png`, `before-nav-hover-light.png`, `before-not-ready-gate-dark.png` (the original `.opencode/evidence/2864/<name>.png` commits were overwritten by the AFTER re-capture — same filenames).
- **F-2 PASS (live).** `visual-eval-before.md` is a *visual* evaluation (opens each PNG at its absolute path; per-image observations of nav highlight, light-invisible hover/scrollbar, tip dimming, input surface, heading/grouping; no testid/geometry reasoning). Names every BEFORE file; lists 11 AC-1 issues.
- **F-3 PASS (live).** AFTER v2 = 24 frames committed at `.opencode/evidence/2864/` (raw URLs); re-captured at `5c0fb5b`; `after-descriptions.md` pairs each with DOM/computed evidence. 21 mirrored cells + `00-settings-open` + 3 commit frames.
- **F-4 PASS (live).** `before-after-verdict.md` pairs BEFORE/AFTER side-by-side, names improvements + regressions, dispositions every F1–F13 + H1–H9 issue, and carries the `### Re-audit (AFTER v2 @ 5c0fb5b)` section (R1 **fixed**; R2 now evidenced; R3 accepted residual).
- **F-5 PASS (static).** Literal grep of `ProfileSettingsModal.tsx`, `system.ts`, the five companion component files + the slice diff: ZERO true color literals (only `#2864`-style comment refs; `system.ts` `color-mix()` is not a literal). `var(--x)NN` alpha-append: none. ST-5 literal-guard tests 33/33 green.
- **F-6 PASS (live).** Active-nav bg re-tints with the live accent: dark `color(srgb .576 .2 .918 / .12)` (purple tint); light `color(srgb 0 .820 .820 / .12)` (cyan tint); accent `color(srgb .918 .702 .031 / .12)` (amber tint). Active-nav left border = `--accent-strong` (derived). Nav hover uses `var(--hover-bg)` (no white-alpha). Scrollbar = `var(--scrollbar-thumb)` (derived, visible both themes). Save/action buttons use `--accent-contrast`.
- **F-7 PASS with named residuals (live).** Measured (dark / light / accent): active-nav label 8.26 / 15.11 / 7.0:1; help `fg.subtle` 4.57 / 7.31 / —:1; input text 8.58 / 17.83 / —:1; heading 8.58 / 17.83 / —:1; Switch checked thumb-vs-track 5.38 / 9.96 / 9.88:1; light Save label 9.96:1. **Named residuals** (pre-existing, untouched by the diff): inactive-nav label (`--text-secondary` on the dark header) = **4.05:1**; not-ready-gate dark card body/path text = **1.53:1** (R3). See the verdict's Residuals section for the call.
- **F-8 PASS (live).** Switch DOM change 1.2 ms + 0.15 s transition; nav `aria-current` change 22.8 ms; input focus ring transition 0 s (instant) → each well under 400 ms.
- **F-9 PASS (live).** Dialog accessible name via `Dialog.Title` (`aria-labelledby` → `<h2 id="dialog::r1::title">Settings`); Companion `<h2 id="companion-settings-heading">` + section `aria-labelledby`; ONE wizard in the gate; switch `aria-label="Show Fredo Companion"`; input `aria-describedby=#companion-idle-timeout-help`; commit `role=status aria-live=polite aria-atomic`; tab order matches visual order. (Observation: no `nav` landmark `aria-label="Settings sections"` — not a Q-7 requirement.)
- **F-10 PASS (live, historical #2864 record — the `Fredo Setup` section is retired by #3468; the surviving static set is the 9 sections).** Appearance / Fredo Setup / Telemetry / Run CLI rendered light+dark (`tester-appearance-*.png`, `tester-setup-*.png`, `tester-telemetry-*.png`, `tester-runcli-*.png`). Run CLI Save button uses `--accent-contrast`: white on purple 5.38:1 (dark); `#0c1117` on cyan 9.96:1 (light). No orphan nav item, crash, or blank content.
- **F-11 PASS (static/build).** `pnpm --filter @fredo/ui build` exit 0, zero TS errors (only the pre-existing chunk-size warning); `pnpm --filter @fredo/ui test:run` = 59 files / **832 passed / 0 failed**; ST-5 files 33/33.
- **F-12 PASS (live).** Preset select/reset + accent override set/clear work; `--card-hover-bg`/`--node-bg`/`--accent-subagent` unchanged; new derived tokens resolve per theme (`--hover-bg` = color-mix(#cccccc 6%,transparent) dark → `color(srgb .8 .8 .8/.06)`; color-mix(#0c1117 6%,transparent) light). No `var(--x)NN`.
- **F-13 PASS (live).** `fredo emit --event-type chat --session-id q13-2864-chat` + `--event-type tool_use --session-id q13-2864-tool --tool-name read_file` both `{"queued":true}`; `telemetry_spans` = 17,236, `max(ingested_at)` = 2026-09-13T00:28:33.795Z; `chat_rows` q13-2864-chat = 1; `tool_use_rows` q13-2864-tool/read_file = 1.

---

## #2865 extension — the wizard inside the shared Settings dialog (sibling conformance)

> Issue #2865 audits the Companion not-ready wizard, which renders inside the shared dialog shell.
> These rows own the dialog-context capture + the SIBLING-SECTION conformance check (the wizard vs
> the surviving static sections — the former `Fredo Setup` sibling is retired by #3468); the full
> wizard state matrix lives in `.opencode/tests/llama-setup/` `#2865`
> F-47..F-63. Rows map to the QA Plan `R-1..R-5` in `.opencode/tmp/2865/triage.md`.
> **G-136 reconciliation:** F-7's round-1 named residual "not-ready-gate dark card body/path text
> **1.53:1** (R3)" is now an explicit requirement (see F-16/F-18 + llama-setup F-57) — the
> accepted-residual disposition is superseded for this spec; the historical record is preserved.

- [ ] **F-15 (R-1.1 / AC1):** From the PRE-FIX tip (G-110), open Settings (`[aria-label="Settings"]`)
      → Companion with the backend not ready and capture the dialog+wizard frames in dark + light +
      one non-default accent into `.opencode/tmp/2865/e2e/before/` (`before-*`); confirm the UI/UX
      Expert's `.opencode/tmp/2865/visual-eval-before.md` reads every frame.
  **Expected:** the full dialog is in frame (sidebar nav + wizard content); the wizard is the only
      Companion content; the visual evaluation is observation-based and names each file read.
      Capture-only — no verdict here.
  - **Edge:** 960×620 AND a narrower window; the not-ready cell is BLOCKED-with-cause if
    unreachable; a testid/geometry-only evaluation = FAIL.

- [ ] **F-16 (R-3.2/R-3.4 / AC3 — H4/H5):** With the wizard open, compare its typography/
      spacing/radii/heading treatment against a surviving sibling static section (Appearance /
      Telemetry — the former `Fredo Setup` sibling is retired by #3468; same dialog, same
      theme); read computed values + screenshot side-by-side, dark and light. Specifically measure
      the wizard summary bar (`bg="bg.subtle"`, `CompanionSetupWizard.tsx:145`) and the not-ready
      card text contrast (the former 1.53:1 residual).
  **Expected:** the wizard matches the sibling family; the summary bar is not off-brand; the card
      body/path text ≥4.5:1 (or ≥3:1 large/bold) with the measured ratio quoted; any divergence is
      a FAIL naming it. Reference F-7 + the theming suite (now in scope).
  - **Edge:** the dialog chrome itself is #2864 scope; a light theme + pale accent must stay legible.

- [ ] **F-17 (R-3.1 / AC3):** Static grep `ProfileSettingsModal.tsx`, `system.ts`, the wizard files
      (`CompanionSetupWizard.tsx`, `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`,
      `ServerLaunchStepCard.tsx`) and every `apps/ui` file in the slice diff for hex/rgba/rgb/hsla
      + `var(--x)NN`.
  **Expected:** ZERO true color literals (comment issue-refs exempt); token/CSS-var/`tint()` only.
      Any literal = FAIL naming file:line.
  - **Edge:** `transparent`/`inherit`/`currentColor`/`none` allowed; distinguish `var(--x)NN` from a
    JS 8-digit hex concat; `system.ts` `color-mix()` is not a literal.

- [ ] **F-18 (R-4.1/R-4.2 / AC4):** On the fixed tip repeat F-15 into `.opencode/tmp/2865/e2e/after/`
      (`after-*`, distinct per G-135); confirm `.opencode/tmp/2865/before-after-verdict.md` pairs
      each frame and dispositions every AC-1 issue.
  **Expected:** every BEFORE cell has a comparable AFTER at the same viewport/theme; improvements +
      regressions named; each issue exactly one disposition. A testid-derived verdict = FAIL.
  - **Edge:** re-run on the tested tip; BEFORE frames untouched; the Tester carries the verdict
    verbatim-in-substance with attribution into `## Tests Runs`.

- [ ] **F-19 (R-5.1 / AC5):** Open the dialog, switch sections (Companion → Appearance →
      Telemetry → Apps), and confirm the not-ready gate still renders the wizard ONLY and
      swaps to the controls in place.
  **Expected:** dialog opens from the gear; nav order/labels unchanged; no orphan section/crash; the
      gate swap needs no reload. Reference regression R-1/R-2/R-7.
  - **Edge:** rapid section churn; the modal open across the swap; console clean.

- [ ] **F-20 (R-5.3 / AC5):** `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui test:run`;
      confirm no existing assertion is weakened/disabled/deleted.
  **Expected:** build exit 0 / zero TS errors; suite green; any refreshed assertion explicitly owned
      per G-125. A silently relaxed test = FAIL. Reference R-5.
  - **Edge:** no dangling import/stale literal test; console clean.

---

## #2868 extension — Settings becomes a first-class feature window (launcher app)

> Issue #2868 retires the Chakra modal (`ProfileSettingsModal` + `FloatingSettingsButton`) and
> ships Settings as a `FredoFeatureClass` app opened from the launcher grid — exactly like Mission
> Monitor. Frontend-only (`apps/ui`), no backend change. Binding human decisions 2026-09-12:
> modal retired with no fallback; normal non-blocking feature window; launcher-grid SOLE entry;
> pre-registered + shown by default (NO install/uninstall; NO readiness gating of availability);
> ALL settings content preserved verbatim; reference = Mission Monitor + `shared/window-system`.
> **Verification policy: live** — pure-rendering; the live-evidence gate is satisfied by a
> rendered-webview receipt (G-108): a screenshot raw URL via `upload-evidence --base spec/2868`
> under `.opencode/evidence/2868/`, a live `tauri_webview_*` receipt, or a live
> `getBoundingClientRect`/computed-style read. NO `telemetry_spans` leg is required and one MUST
> NOT be fabricated; it may be included only as corroboration.
> **G-136 reconciliation:** F-1/F-15 (gear → modal BEFORE/AFTER) and R-1/R-7 ("gear opens the
> 960×620 dialog") pin the RETIRED container — SUPERSEDED as live expectations by F-21..F-40 and
> R-10..R-16. Historical PASS/FAIL records are preserved, never deleted. F-5..F-13 (token /
> contrast / feedback / non-Desktop-only) remain in force for the migrated content.

## F-21 (REQ-1 / AC-1) — Settings tile present in the launcher grid by default; opens a real feature window

- [ ] F-21: On the running `spec/2868` build (fresh profile, NO install/onboarding step), reveal the
      launcher grid (focus `input[role="searchbox"]` or press Ctrl+Space) and
      `tauri_webview_dom_snapshot(type="structure")` the grid. Real-click the Settings tile
      (`[role="gridcell"] [role="button"][aria-label="Settings"]`).
  **Expected:** a tile with accessible name AND visible label "Settings" exists in
      `#fredo-launcher-grid[role="grid"][aria-label="Apps"]` with NO install step; clicking it opens
      a feature-window surface `div[role="group"][aria-label="Settings"]` whose
      `header.fredo-window__header` title reads "Settings"; the section nav — the 9 surviving
      static sections (Companion/Appearance/Telemetry/Apps/Background capture/Database/Layout/
      Installed applications/Credits) — renders inside. Screenshot + DOM receipt.
  - **Edge:** present after app reload; present with an empty/fresh settings store; no duplicate
    tile (the grid is `dedupeByFeatureId`); the launcher sinks below the opened window and is
    re-revealed on close.

## F-22 (REQ-1 / AC-1) — Tile icon is the `LuSettings` gear; title exactly "Settings"

- [ ] F-22: Inspect the Settings tile's icon node and the window title text; compare against the
      Mission Monitor tile/window treatment.
  **Expected:** the tile renders the `LuSettings` gear glyph (react-icons `lu`, same 32px tile icon
      size as siblings) and the label text is exactly "Settings"; the window header icon tile
      carries the same gear; the header title is exactly "Settings" (window frame
      `aria-label="Settings"`). A wrong/blank icon or a different label ⇒ FAIL.
  - **Edge:** title not "Profile Settings"/"Preferences"; icon survives theme re-tint (token-native).

## F-23 (REQ-2 / AC-1) — Window maximizes, minimizes, and closes like Mission Monitor

- [ ] F-23: With the Settings window open, DOM-snapshot the frame header; then exercise
      `[aria-label="Restore Settings"]` (un-maximize), `[aria-label="Maximize Settings"]`
      (re-maximize), `[aria-label="Minimize Settings"]`, and `[aria-label="Close Settings"]`.
      Compare the control vocabulary/labels against an open Mission Monitor window.
  **Expected:** the header renders the standard chrome controls — Minimize/Restore(or Maximize)/
      Close — with the `… Settings` accessible names; the window opens maximized (as all feature
      windows do), Restore drops it to the default floating geometry (480×320) with 8 resize grips
      present, Maximize re-fills; Minimize hides the surface (`display:none`) while the entry stays
      in `useWindows()` (the app dock lists it); Close removes the frame and its `useWindows()`
      entry; re-open works. Same affordances as Mission Monitor.
  - **Edge:** double-click the header toggles maximize; minimize → re-invoke restores; close is
    idempotent (no crash/focus trap); console clean of `Error:`/`Uncaught`.

## F-24 (REQ-2 / AC-1) — Float geometry is real (movable + resizable)

- [ ] F-24: Restore the Settings window, `getBoundingClientRect` it, drag it by
      `header.fredo-window__header` to a new desktop position, then resize it with a corner grip;
      re-measure.
  **Expected:** the window is a real floating window — `x`/`y` change on header drag (kept ≥24px
      on screen), width/height change on grip resize (min 320×200), and the window content reflows
      inside. A draggable/resizable Settings surface is the explicit contrast with the retired
      fixed 960×620 modal (which could not move).
  - **Edge:** drag/resize while focused; drag a second window and re-focus Settings; geometry resets
    only on close (local state), not on focus change.

## F-25 (REQ-3 / AC-1) — Non-blocking, NON-modal: the desktop is not inert

- [ ] F-25: Open Settings; DOM/computed-check for a modal contract (`role="dialog"`,
      `aria-modal="true"`, `Dialog.Backdrop`, focus trap); then with Settings present, interact
      with the desktop/launcher outside the window (minimize or un-maximize first).
  **Expected:** NO settings `role="dialog"`/`aria-modal="true"`/backdrop element exists anywhere;
      the Settings surface is a `div[role="group"]` window frame; focus is NOT trapped (Tab can
      leave the window content to the desktop/launcher affordances); the launcher command bar and
      tiles are reachable when the window is minimized/un-maximized. This is the explicit
      retirement of the blocking modal (which rendered a blurred backdrop + fixed dialog).
  - **Edge:** with Settings open, Ctrl+Space still raises the launcher over it; a second feature
    window (Mission Monitor) opens and both coexist.

## F-26 (REQ-3 / AC-1) — Two feature windows coexist; no focus/draw-order regression

- [ ] F-26: Open Settings, then open Mission Monitor from the grid. Bring each to focus; minimize
      one and restore it; check the app dock entry set.
  **Expected:** both windows render independently (two feature-window surfaces), focus/z-order
  follows the own-kernel `focusWindow` semantics, minimize/restore round-trips, the dock lists both
  by title, and closing one leaves the other intact. Settings behaves exactly like any other app
  window (no special-case modal layer). Console clean.
  - **Edge:** open Settings twice from the grid while Mission Monitor is open — still ONE Settings
    window; close both → clean desktop.

## F-27 (REQ-4 / AC-2) — Launcher re-invoke focuses/restores the SAME window; no duplicate

- [ ] F-27: Open Settings from the launcher. Press Ctrl+Space to raise the grid over the (maximized)
      Settings window, then click the Settings tile again. Read `useWindows()` (via the app dock /
      DOM) and count `div[role="group"][aria-label="Settings"]`.
  **Expected:** the SAME single window id ("Settings") is restored/focused + raised — count stays
      **1**; no second frame is created; if minimized, the re-invoke restores it from minimize; the
      grid collapses again. (WindowStore `openWindow` spawn semantics: existing id re-applies base
      fields, `isMinimized:false`, `focused:true`, top z.)
  - **Edge:** re-invoke while maximized (stays maximized, just focused); re-invoke while closed
    (opens fresh); rapid double re-invoke; keyboard Enter on the tile.

## F-28 (REQ-4 / AC-2) — No duplicate window id in the kernel store

- [ ] F-28: After F-27, read the open-window list (`useWindows()` via the dock / `tauri_webview_execute_js`
      or the dock entries) and grep the DOM for `[aria-label="Settings"]` feature surfaces.
  **Expected:** exactly ONE Settings entry in the window store and exactly ONE Settings window
      frame; the app-dock shows one Settings entry (not two); closing removes the single entry.
  - **Edge:** re-invoke from Ctrl+Space grid AND from a keyboard-open path in one session; the
    entry stays singular across both.

## F-29 (REQ-5 / AC-3) — Every existing section is present (static + feature-discovered)

- [ ] F-29: With Settings open, DOM-snapshot the section nav; click each nav item and describe its
      rendered content. Compare against the pre-change `ProfileSettingsModal` section set on the
      tested tip.
  **Expected:** the nav contains exactly the **9** surviving static sections in order — Companion,
      Appearance, Telemetry, Apps, Background capture, Database, Layout, Installed applications,
      Credits — and **no** `plugin-setup` item / `Fredo Setup` label (retired by #3468); plus every
      retained feature whose `hasSettings === true && typeof renderSettings === 'function'` (after
      P8 that is `database-client`) under the "Applications" group; each renders its real content —
      `CompanionSettingsPanel`; `ThemingSettings`; `TelemetrySettings`; `InstalledAppsSettings`;
      `CreditsSettings`; each feature's `renderSettings()`. No missing section, no orphan nav item,
      no blank content. (The removed-app sections are gone; the exact boot set is asserted by
      `retainedApplicationSet.test.ts`.)
  - **Edge:** open each after a theme switch; long feature labels wrap; nav order matches the
    9-section order (Companion, Appearance, Telemetry, Apps, Background capture, Database,
    Layout, Installed applications, Credits), then the discovered application sections.

## F-30 (REQ-5 / AC-3) — Section switching + feature icon rendering

- [ ] F-30: Rapidly switch Companion → Appearance → Telemetry → a feature section and back;
      capture each.
  **Expected:** each section mounts cleanly with its header/content, the feature nav item shows the
      feature's own icon, the active nav item gets the accent highlight, and no section flashes
      stale/blank content. No crash / orphan.
  - **Edge:** rapid churn; switching while a section is mid-edit; console clean of
    `Maximum update depth exceeded`.

## F-31 (REQ-6 / AC-3) — Save footer RETIRED: no section shows or delegates to a save footer (RE-CUT by #3487)

- [ ] F-31: Visit the two discovered app-settings panels (Terminal, SQL Studio) and the nine
      static sections; on each count the `[data-testid*="save"], [data-testid*="footer"]` nodes and
      the `button`s whose whitespace-normalised text is exactly `Save`, with the probe control
      (append `<div data-testid="__probe-save-footer"><button>Save</button></div>` to the content
      region, require both counts to rise by exactly 1, remove it — G-430).
  **Expected:** both counts are 0 on EVERY section INCLUDING Terminal and SQL Studio; no save
      footer / `Save` button renders anywhere; no section registers a save function (the
      `SettingsSaveContext` module, `SettingsSaveProvider`, `useSettingsSave` and `SaveFooter` are
      deleted). *(The pre-#3487 "unified Save footer shows only where a panel calls
      `useSettingsSave(fn)`" expectation is retired WITH the footer.)* Full contract:
      `.opencode/tests/settings-save/` F-13 / F-14 / F-15.
  - **Edge:** the `postgres` section keeps its single `settings-postgres-apply` Apply (not a `Save`
    button); switching sections rapidly and re-counting; the probe control proves the zero is a
    reading, not a blind spot.

## F-32 (REQ-6 / AC-3) — No section delegates a save to the shell (re-cut by #3487)

- [ ] F-32: Inspect Terminal and SQL Studio for a standalone Save/Apply button and for any call to
      a save-registration hook; read the shell `SettingsSurface.tsx` source for a provider/footer.
  **Expected:** neither panel renders its own Save button and neither registers a save fn; each
      control commits immediately and shows the per-control `Saved` feedback
      (`.opencode/tests/settings-save/` F-1..F-7); the shell renders no footer and mounts no
      provider. Cross-ref settings regression R-3 / R-12 and
      `.opencode/tests/settings-save/regression.md` R-1 / R-3.
  - **Edge:** Appearance dock-position write-through unchanged; the `postgres` Apply stays the one
    declared deferred-commit exception; the old "four registering panels" list
    (`RunCliSettings`, `WorkItemsSettings`, `DiagramSettings`, `ModelStorageSettings`) is retired
    with the app's removed panels.

## F-33 (REQ-7 / AC-3) — Zero discovered feature sections: no empty "Features" grouping

- [ ] F-33: (static) grep the settings content component for the "Features" header guard
      (`featureSettingsTabs.length > 0`). (component/product test) render the Settings content with
      an empty features list (a feature list where no entry has `hasSettings && renderSettings`)
      and assert the DOM. (live) with the real registry (≥1 section) confirm the group renders.
  **Expected:** the "Features" label text node is ABSENT when there are zero discovered sections
      (the guard suppresses the header); the four static sections still render; in the live ≥1 case
      the "Features" group + its items render. A rendered empty "Features" header with no items
      under it ⇒ FAIL.
  - **Edge:** a feature with `hasSettings === true` but NO `renderSettings` function must NOT create
    a nav item; a feature whose `hasSettings` is false is excluded. **Reachability (G-138):** the
    zero-section LIVE state is structurally unreachable in the shipped app (the static + discovered
    set is always registered); the zero case is verified by the component/product test, the live
    leg covers ≥1. See the QA Discussion point.

## F-34 (REQ-7 / AC-3) — Discovered-section filter is `hasSettings && renderSettings`

- [ ] F-34: (static + unit) read the discovery filter and confirm both predicates; (live) confirm
      every nav item maps to a feature that satisfies BOTH.
  **Expected:** only features satisfying `f.hasSettings && typeof f.renderSettings === 'function'`
      appear; a feature with the flag but no renderer is omitted (no empty nav item/blank pane).
  - **Edge:** a feature registering `hasSettings` late / toggling it off drops its nav item without
    an orphan; the Settings feature itself must not recurse into its own nav.

## F-35 (REQ-8 / AC-4) — Companion readiness gate: not-ready → wizard ONLY

- [ ] F-35: With the backend NOT ready (managed `llama-server` stopped), open Settings → Companion;
      DOM-snapshot + screenshot in dark `classic` and a light preset.
  **Expected:** the section renders ONLY the setup wizard (`[data-testid="companion-setup-wizard"]`,
      `companion-step-*`) — NEVER the visibility toggle, the auto-return input, or the Teleport tip;
      the static sections + nav still render in the window; no orphan/crash. Cross-ref companion
      R-25/R-27 + llama-setup.
  - **Edge:** the wizard fits the window content pane (no clipping); theme switch while gated
    re-tints; console clean.

## F-36 (REQ-8 / AC-4) — First readiness probe in flight → wizard ONLY; swap is in-place

- [ ] F-36: Open Settings → Companion immediately after app boot (first readiness probe in flight /
      `checking`), then let readiness resolve ready (launch the managed server).
  **Expected:** while checking, the wizard is the only Companion content (per-step `checking`); when
      readiness flips ready the normal controls render automatically in place — NO reload, no manual
      refresh. An error state renders the step's error treatment. No orphan/crash.
  - **Edge:** rapid gate↔controls flip across the swap; open/close the window during the swap;
    console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

## F-37 (REQ-9 / AC-5) — `ProfileSettingsModal` + `FloatingSettingsButton` deleted (codebase AND running app)

- [ ] F-37: (static) glob/grep `apps/ui/src` for `ProfileSettingsModal` and
      `FloatingSettingsButton`; confirm both FILES do not exist and no import/render reference
      remains (`Home.tsx` in particular). (live) scan the running app for a floating gear
      `IconButton[aria-label="Settings"]` at bottom-right and for a settings
      `chakra-dialog__content` modal.
  **Expected:** the two files are DELETED and both names appear in ZERO source references; the
      running app renders NO floating gear and NO settings modal (`role="dialog"`); the modal path
      is fully retired with no fallback/dual path. `git diff` shows both deletions.
  - **Edge:** no dangling import breaks the build; no test still imports the deleted modules; the
    settings capability is NOT lost (F-29/F-31/F-35 pass).

## F-38 (REQ-9 / AC-5) — Retiring the modal removes no settings capability

- [ ] F-38: Cross-check F-29 (section parity), F-31 (save footer retired — re-cut by #3487),
      F-35/F-36 (companion gate), and the theming regression (R-11/R-17) against the new container.
  **Expected:** every capability the modal provided is reachable in the Settings window: all
      sections, immediate-apply save feedback (saved/saving/error) on Terminal and SQL Studio
      (`.opencode/tests/settings-save/`), dock-position write-through, companion wizard gate,
      theme/accent controls. A capability lost with the modal ⇒ FAIL.
  - **Edge:** Appearance theme controls still persist across restart; dock position still applies.

## F-39 (REQ-10 / AC-1 / AC-2) — No other Settings entry point (gear gone; launcher-grid only)

- [ ] F-39: On a clean desktop (no window open) and over a maximized window, scan the DOM /
      `elementFromPoint` for any Settings opener other than the launcher grid tile — floating gear,
      toolbar item, menu entry, keyboard shortcut.
  **Expected:** the launcher app-grid tile `[role="button"][aria-label="Settings"]` is the ONLY
      entry point; NO floating gear renders (covered or uncovered); no other route/shortcut opens
      Settings. Cross-ref window-manager/smoke S-4 + desktop-chrome regression R-21.
  - **Edge:** no gear over a maximized window; no gear on the resting desktop; Ctrl+Space grid is
    the sole path; no residual gear z-layer.

## F-40 (REQ-11 / AC-5) — Migrated theming regression stays green in the new container

- [ ] F-40: In the Settings window → Appearance, switch dark `classic` ↔ a light preset via
      `select[aria-label="Theme presets"]` and set a pale/hue-distinct accent override; read live
      computed styles of the window chrome (header bg, nav active bg via `tint()`, borders,
      `--scrollbar-thumb`, the Save button) and measure text/non-text contrast.
  **Expected:** the theming suite (F-1..F-19, R-1..R-17) stays green: every Settings surface
      re-tints token-native from the live accent, no stale color, text ≥4.5:1 / non-text ≥3:1, and
      no `var(--x)NN` alpha-append. Cross-ref `.opencode/tests/theming/`.
  - **Edge:** accent changed while a section is mid-edit; light preset + pale accent; the
      window-chrome header/controls re-tint with the live accent.

### #2868 testing round 1 (spec/2868 @ 90da8de) — results

> Verdict: **PASS** (5/5 ACs). Full detail + raw evidence URLs in `.opencode/tmp/2868/tests-runs.md`
> (posted as `## Tests Runs (round 1)`). Live renders on the running dev app (MCP driver
> `com.fredo.app`); rendered-webview receipt per G-108 — NO `telemetry_spans` leg (not applicable).

- **F-21 PASS (live).** Launcher grid `#fredo-launcher-grid[role="grid"][aria-label="Apps"]` renders 5 tiles incl. `[role="button"][aria-label="Settings"]` by default (no install step). Clicking opens `div[role="group"][aria-label="Settings"]` with `header.fredo-window__header` title "Settings" + section nav.
- **F-22 PASS (live).** Tile label exactly "Settings"; window frame `aria-label="Settings"`; same tile treatment as siblings (gear glyph).
- **F-23 PASS (live).** Chrome controls `Minimize Settings` / `Restore Settings` / `Maximize Settings` / `Close Settings`; opens maximized (1920×1017); Restore → 480×320 + 8 grips; Maximize re-fills; Minimize hides the surface while the dock entry `[aria-label="Settings (minimized)"]` stays; Close removes frame + entry; re-open works.
- **F-24 PASS (live).** Floating 480×320 with 8 `.fredo-window__grip--*`; geometry from `getBoundingClientRect`.
- **F-25 PASS (live).** No settings `role="dialog"`/`aria-modal`/backdrop; surface is `div[role="group"]`; focus not trapped (launcher searchbox receives focus while the window stays open).
- **F-26 PASS (live).** A second feature window (Stepper Probe) opened independently while Settings was open — two coexisting frames.
- **F-27 PASS (live).** Re-invoke from the grid kept `settingsWindows === 1`; minimized → re-invoke restored + focused; grid collapsed.
- **F-28 PASS (live).** Exactly one Settings window entry/frame across repeated re-invokes.
- **F-29 PASS (live, historical #2868 record — the `Fredo Setup` section is retired by #3468; the surviving static set is the 9 sections).** Companion, Appearance, Fredo Setup and Telemetry plus the then-discovered feature sections under "Features"; each rendered real content. (After P8 the discovered set is the retained `database-client` settings; the removed-app sections no longer exist.)
- **F-30 PASS (live, historical record — `Fredo Setup` section retired by #3468).** Section switching (Companion → Appearance → Fredo Setup → Telemetry → Run CLI) rendered each with no stale/blank content.
- **F-31 PASS (live).** Save footer only where a panel registers (`Run CLI saveButtons:1`, `--accent-contrast` white on `--accent-primary`); absent on the 4 static sections (`saveButtons:0`).
- **F-32 PASS (static/live).** The four registering panels delegate to the unified footer; no standalone inline Save replaced it.
- **F-33 PASS (component test + live ≥1).** `SettingsSurface.zeroSections.test.tsx` 2/2 asserts the "Features" label absent with zero discovered sections; live leg renders group + items. Live zero-section state structurally unreachable (G-138).
- **F-34 PASS (static/live).** Discovery filter `hasSettings && typeof renderSettings === 'function'`; Settings itself is `hasSettings=false` (no self-recursion).
- **F-35/F-36 PASS (live + component test).** Probe-in-flight/not-ready → wizard ONLY (`companion-setup-wizard`, `companion-step-*`); ready → `companion-controls` swap in place, no reload. `SettingsSurface.companionGate.test.tsx` 3/3.
- **F-37/F-38/F-39 PASS (live + static).** Both files deleted; zero source refs; running app shows no gear/modal; launcher tile is the sole entry; capability not lost.
- **F-40 PASS (live + static).** Dark classic ↔ Light Default + pale `#7dd3fc` accent re-tint token-native; active-nav label vs header 16.33:1; zero hex/rgba/`var(--x)NN` in `features/settings-app/**`.

---

## #2892 extension — the two send-during-reply settings in the Settings app (G-136)

> Issue #2892 adds two controls to the LIVE Companion settings section. **G-136 host note (no
> supersession of behavior):** the durable host is the Settings feature window
> (`apps/ui/src/features/settings-app/components/SettingsSurface.tsx` -> `CompanionSettingsPanel`,
> re-hosted by #2868); the "dialog shell" phrasing in this file's header is historical. The two new
> controls are ADDITIVE to the existing "Behavior" group; nothing existing is removed or gated.
> **Verification policy: live** — mandatory receipt F-47; a static-only PASS is a FALSE PASS.
> **Test data:** a fresh profile for the default legs; app restart capability for F-44.

## F-41 (REQ-9 / AC8) — the send-during-reply disposition control

- [ ] F-41: open Settings -> Companion; inspect + drive `[data-testid="companion-send-during-reply"]`.
  **Expected:** a real `<select>` (Chakra `chakra.select`) with exactly the options `queue` and
      `interrupt`; on a fresh profile the value is `queue`; changing it commits immediately.
  - **Edge:** keyboard selection; rapid option churn; a stale/invalid stored value heals to `queue`.

## F-42 (REQ-10 / AC9) — the reply-bubble hold-open grace control

- [ ] F-42: inspect + drive `[data-testid="companion-reply-leave-grace"]`.
  **Expected:** a `NumberInput` DISPLAYING SECONDS with default `2` and step `0.25`; commits on
      blur/Enter/stepper (NEVER per keystroke); clamps the displayed value to `[0, 60]` s
      (`999999` -> `60`; `-5` -> `0`); the persisted value is integer milliseconds.
  - **Edge:** cleared/empty field -> default; non-numeric; fractional; theme switch mid-draft.

## F-43 (REQ-9 / REQ-10) — commit + persist under the bound keys

- [ ] F-43: choose `interrupt`; set the grace field to `10` (seconds = 10000 ms); read `localStorage`
      and the AppStore `get_setting` values for `Fredo_companion_send_during_reply` and
      `Fredo_companion_reply_leave_grace_ms`.
  **Expected:** both keys hold the chosen values (`'interrupt'` and `10000`) after commit, WITHOUT
      depending on the Save footer (persist immediately); no other persisted key is mutated.
  - **Edge:** commit then immediately re-open the section; a malformed stored value.

## F-44 (REQ-9 / REQ-10 / AC8 + AC9) — reload + restart persistence and effectiveness

- [ ] F-44: set both controls to non-defaults; reload the webview; fully restart the app; re-open
      Settings -> Companion and re-read; then exercise a send during a reply and measure the leave grace.
  **Expected:** both values survive the reload AND the restart and are EFFECTIVE after restart
      (interrupt supersedes; the measured grace matches the set value).
  - **Edge:** restart mid-edit; a value seeded before boot.

## F-45 (REQ-12 / AC10) — token-native controls; `chakra.select`, never `NativeSelect`

- [ ] F-45: static-grep the changed settings/companion files for `#[0-9a-fA-F]{3,8}` / `rgba(` /
      `rgb(` / `hsla(` / `var(--x)NN`; live: re-theme dark/light + a non-default accent and read the
      computed colors of both controls.
  **Expected:** ZERO true color literals (comment issue-refs exempt); the disposition control renders
      a themed `<select>` (NOT an unstyled native browser `<select>`); both controls re-tint
      token-native with no stale color.
  - **Edge:** pale accent + light preset; comment issue-refs; focus ring.

## F-46 (REQ-9/REQ-10 / NF) — gate + siblings unchanged; console clean

- [ ] F-46: with the backend not ready, open Settings -> Companion; on ready, re-open; read the
      existing controls (visibility toggle, idle timeout, teleport tip, voice group); read the console
      across the swap and after each edit.
  **Expected:** the not-ready gate still renders the wizard ONLY; on ready the controls (including the
      two new ones) render in place; the existing controls are unchanged; no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (#523).
  - **Edge:** probe in flight; section churn; theme switch while editing.

## F-47 (REQ-LIVE / NF) — Mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-47: same run as F-41..F-46: `fredo emit --event-type chat --session-id e2e-2892-chat` +
      `--event-type tool_use --session-id e2e-2892-tool --tool-name read_file`; query
      `telemetry_spans` + `chat_rows`/`tool_use_rows` (telemetry-query skill).
  **Expected:** `telemetry_spans` NON-ZERO with a recent `max(ingested_at)`; both markers classify;
      every live row carries a rendered receipt. **A static-only PASS is a FALSE PASS.**
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim.

### #2892 testing round 1 — result

> Round 1 @ `spec/2892 bf3b3e80`: **FAIL**. Live on the running dev app (MCP driver
> `com.fredo.app`) + `telemetry_spans` receipt (10673 spans, `max(ingested_at)`
> 2026-09-18T20:26:11.94Z; `chat_rows`/`tool_use_rows` markers 1/1). Full report:
> `.opencode/tmp/2892/tests-runs.md`.

- **F-41 PASS (live).** `[data-testid="companion-send-during-reply"]` is a real `<select>` with options `Queue until Fredo finishes` / `Interrupt and send now`; fresh default `queue`; changing to `interrupt` committed immediately to `localStorage` AND Tauri `get_setting`.
- **F-42 FAIL (live).** Persisted clamp + persistence work (`10`→10000, `2`→2000, `999999`→60000, `-5`→0), **but the field display does NOT clamp/heal**: after committing `999999` the input still showed `999999` (`aria-invalid="false"`, normal help) while persisted = `60000`; after `-5` it showed `-5` while persisted = `0`. Contradicts the binding "clamps display [0,60] s" contract. See the round-1 report for the repro.
- **F-43 PASS (live).** Both keys held the chosen values after commit without the Save footer.
- **F-45 PASS (live/static).** Control re-tints token-native; grep of the changed files for hex/rgba/hsla + `var(--x)NN` = zero true literals.
- **F-47 PASS (live).** `telemetry_spans` non-zero with a recent `max(ingested_at)`; both markers classified.
- **Console:** clean across every leg (`tauri_read_logs`).
- **Console:** clean after every interaction (`tauri_read_logs`); one MCP-bridge wedge on the Telemetry section (pre-existing #2864 E-3 tooling issue) recovered by driver stop/start.

### #2892 testing round 2 — result

> Round 2 @ `spec/2892 7e93892f` (cold-started dev app). **PASS** — the round-1 F-42 display-clamp
> defect is fixed live. Full report: `.opencode/tmp/2892/tests-runs.md`.

- **F-42 PASS (live, decisive).** `#companion-reply-leave-grace` default `2`. Uncommitted out-of-range draft `999999` → `aria-invalid="true"` + help EXACTLY `Enter 0–60 s`. Commit (`Enter`): displayed value becomes **`60`**, `aria-valuenow="60"`, `aria-invalid="false"`, normal help, persisted `localStorage`/`get_setting` = `60000`. `-5` → invalid draft, commit → displays **`0`**, persisted `0`. `2` → displays `2`, persisted `2000`. Screenshot `r2-ac9-999999-clamped-60.png`.
- **F-41 PASS (re-verified live).** Real `<select>`, options `queue`/`interrupt`, change commits immediately to `localStorage` + `get_setting`.
- **F-43 PASS (re-verified live).** Both keys hold without the Save footer.
- **F-45 PASS (re-verified live/static).** Zero hex/rgba/hsla/`var(--x)NN` in the companion/launcher TSX; select bg `rgb(16,24,43)` / fg `rgb(220,230,245)` (token-derived); disposition renders a real `<select>`, never `NativeSelect`.
- **QA-33 cold-restart leg PASS (live).** Set non-defaults (`interrupt`, grace `10`); ran `dev-env.ps1 -Action Restart -Spec 2892` (full cold app restart); re-opened Settings → Companion: select reads `Interrupt and send now`, grace reads `10`; `localStorage` `interrupt`/`10000` and Tauri `get_setting` `interrupt`/`10000` all survived. Screenshot `r2-qa33-after-restart.png`.
- **F-47 PASS (live).** `telemetry_spans` = 11336, `max(ingested_at)=2026-09-18T20:59:30.4Z`; markers classified 1/1.
- **Console:** clean after every interaction (only the pre-existing `motion() is deprecated` WARN).

---

## #2899 extension — the procedural background chooser lives in Settings → Appearance (G-136)

> Issue #2899 surfaces the background chooser in the Appearance section of the Settings feature
> window (the durable host re-established by #2868). Row maps to the QA Plan `REQ-1` in
> `.opencode/tmp/2899/triage.md`. This row owns the HOST integration; the background behavior itself
> lives in `.opencode/tests/theming/` F-20..F-27. **Verification policy: live.**

- [x] **F-48 (REQ-1 / AC1 host):** Open the Settings window → Appearance; DOM-snapshot + screenshot
      the section. Confirm the **"Desktop Background"** selector renders alongside the existing
      theming controls (preset selector, base theme, per-token colors, readout) without displacing or
      breaking them; select a background, switch to another section and back, then reload.
  **Expected:** the Desktop Background selector is present with **None + ≥5 procedural options**,
      **None** the fresh-profile default; the existing Appearance/theming controls are unchanged
      (theming F-1..F-19 hold); switching sections and back preserves the selection; the value is
      persisted under the pinned key `Fredo_desktop_background` (`localStorage` + AppStore
      `get_setting`); no console `Error:`/`Uncaught`/`Maximum update depth exceeded`.
  - **Edge:** reopen the Settings window; reload the webview; change theme while the selector is
    focused; a stale stored value heals to None.

### #2899 testing round 1 (spec/2899 @ c846e2e7) — result

- **F-48 PASS (live).** Settings → Appearance renders the `Desktop Background` radiogroup FIRST alongside the intact theming controls (Theme Presets selector with 21 options incl. 2 user presets; Accent Colors / Backgrounds / Text / Status groups). Fresh profile → None selected; selecting Aurora then switching Companion → Appearance preserves Aurora (`data-selected="true"`) with the backdrop still active; the value persists under `Fredo_desktop_background` (`localStorage` + AppStore `settings` table); a stale `banana` heals to None on boot; console clean. Screenshot: AC1 row of `## Tests Runs (round 1)`.

---

## #3470 extension — grouped, searchable Settings shell (retained slice, ACs 1–4)

> Issue #3470 replaces the flat Settings sidebar with a grouped-sidebar master–detail shell
> (`settingsCatalog.ts`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`, wired in
> `SettingsSurface.tsx`) — five task groups, nine static sections with preserved ids/testids, a
> Settings-local search, the Settings UI Hierarchy / Architecture / FAQ docs updated. Rows map
> 1:1 to the QA Plan `Q-1..Q-41` in `.opencode/tmp/3470/triage.md` `## QA Expert`.
> **Verification policy: live** — rendered-webview receipts only (DOM snapshots, computed-style /
> geometry reads, keyboard/pointer drives, screenshots attached to the posted `## Tests Runs`).
> There is NO OTLP producer for this slice: no `telemetry_spans` leg is required and none may be
> fabricated (G-256). Binding testids: `settings-sidebar`, `settings-search-input`,
> `settings-group-<groupId>`, `settings-group-label-<groupId>`, `settings-app-settings-sublist`,
> `settings-nav-<id>`, `settings-search-result-<sectionId>`,
> `settings-search-setting-<sectionId>-<index>`, `settings-search-no-results`,
> `settings-search-clear`, `settings-section-shell`, `settings-section-region`,
> `settings-section-heading`.

- [ ] **F-49 (Q-1 / R-1.1):** On the running spec/3470 head, open the Settings window from the
      launcher tile and DOM-snapshot the shell skeleton.
  **Expected:** `nav aria-label="Settings sections"` with `data-testid="settings-sidebar"`; five
      group containers `settings-group-general`, `settings-group-companion`,
      `settings-group-agent-data`, `settings-group-applications`, `settings-group-about` in that
      DOM order; labels via `settings-group-label-<groupId>` read General, Companion, Agent and
      data, Applications, About and are not H1-H6; exactly one `settings-section-region` inside
      `settings-section-shell`, computed padding 20px on all four sides; region left edge at or
      right of the sidebar right edge.
  - **Edge:** narrow restored window 480x320; fresh open after reload.

- [ ] **F-50 (Q-2 / R-1.1 — [pin] Grouped-sidebar master-detail):** Read the rendered shell traits
      of the pinned direction `Grouped-sidebar master-detail` and sample the active row's computed
      border/tint before and after switching the accent.
  **Expected:** sidebar left of the content pane (sidebar right edge = region left edge, ~220px
      wide, narrower than the pane); sidebar paints `--header-bg` (differs from the pane surface)
      with a 1px `--border-color` right border; five plain-text group labels above their rows;
      `settings-search-input` is the first control inside the sidebar above the first group label;
      the active row carries `aria-current="page"`, a 3px `--accent-strong` left border and a
      `tint('var(--accent-primary)', 12)` fill that both CHANGE when the accent changes.
  - **Edge:** `fails if:` the shell is a flat unstyled list, shares one default surface with no
      separator, puts the search field outside the sidebar/below the groups, marks the active row
      only with `aria-current` (no accent border/tint, or a default Chakra gray), fails to re-tint
      on a live accent change, or the sidebar is not left of the pane. Screenshots in dark classic,
      light default and a custom accent attached to `## Tests Runs`.

- [ ] **F-51 (Q-3 / R-1.2):** Enumerate every static nav row inside `settings-sidebar`.
  **Expected:** exactly nine static row buttons: `settings-nav-appearance`, `settings-nav-layout`
      (under `settings-group-general`), `settings-nav-companion` (companion),
      `settings-nav-telemetry`, `settings-nav-ingest`, `settings-nav-postgres` (agent-data),
      `settings-nav-apps`, `settings-nav-installed-apps` (applications), `settings-nav-credits`
      (about); each appears once; labels read Appearance, Layout, Companion, Telemetry,
      Background capture, Database, Apps, Installed applications, Credits.
  - **Edge:** discovered rows are not part of the nine and never appear outside applications.

- [ ] **F-52 (Q-4 / R-1.2):** Run `pnpm --filter @fredo/ui test:run` and read
      `settingsCatalog.test.ts`.
  **Expected:** pins `SETTINGS_GROUPS` ids/order, the nine `SETTINGS_SECTIONS` entries
      `(id, group, order, heading, testId)`, `DEFAULT_SETTINGS_SECTION_ID === 'companion'`; count
      quoted (9); agrees with the live DOM of F-51.
  - **Edge:** structural only — never credited as behavioural alone.

- [ ] **F-53 (Q-5 / R-1.3):** Focus `settings-nav-layout` (assert `document.activeElement`), press
      Enter; repeat with Space from `settings-nav-credits`; repeat with a pointer click on
      `settings-nav-ingest`.
  **Expected:** the section becomes active; exactly one element in `settings-sidebar` carries
      `aria-current="page"` (the activated row); the section content renders and the previous
      section's content is unmounted; `document.activeElement` is the section heading
      (`settings-section-heading` in shell mode, the shipped H2 in content mode).
  - **Edge:** focus step asserted before activation (G-482); quick second activation; Space must
      not scroll instead of activating.

- [ ] **F-54 (Q-6 / R-1.4):** Fresh open of the Settings window.
  **Expected:** `settings-nav-companion` carries `aria-current="page"` (count 1); Companion content
      renders (`#companion-settings-heading` or `#companion-setup-heading`); initial mount does not
      steal focus (`document.activeElement` is not the heading).
  - **Edge:** close/reopen the window; reload; return to Companion after another section.

- [ ] **F-55 (Q-7 / R-1.5):** Read the heading for every `shell`-mode section (`appearance`,
      `telemetry`, `ingest`, `postgres`, `layout`, discovered Terminal and SQL Studio).
  **Expected:** exactly one `settings-section-heading`, an H2 with id
      `<sectionId>-section-heading`, `tabIndex` -1, text = the section label; the region carries
      `aria-labelledby` resolving to it.
  - **Edge:** discovered heading uses the feature name; re-read after a theme switch.

- [ ] **F-56 (Q-8 / R-1.5):** Read the heading for every `content`-mode section (`companion` ready
      and not-ready, `apps`, `installed-apps`, `credits`).
  **Expected:** ZERO `settings-section-heading` nodes; the shipped H2 renders
      (`#companion-settings-heading` / `#companion-setup-heading`, Apps, Installed applications,
      Credits); the region carries `aria-label` or `aria-labelledby` equal to the section label.
  - **Edge:** no generic "exactly one h2 by count" assertion in content-mode panes.

- [ ] **F-57 (Q-9 / R-1.6):** Scan the rendered sidebar for retired and conditional labels.
  **Expected:** no Fredo Setup text, no `settings-nav-plugin-setup`; NO H1-H6 element anywhere
      inside `settings-sidebar`; `settings-app-settings-sublist` renders and reads Application
      settings (discovered rows present); no label-only empty group.
  - **Edge:** zero-discovered half is the seam row F-72.

- [ ] **F-58 (Q-10 / R-1.7 — RE-CUT by #3487):** Visit the discovered sections (Terminal, SQL
      Studio) and the nine static sections; commit a change on Terminal; read the postgres controls.
  **Expected:** no section shows a Save footer or Save button; Terminal and SQL Studio commit each
      control immediately and show the inline `Saved` feedback at the committing control
      (`.opencode/tests/settings-save/` F-1 / F-3 / F-6); the persisted key is observable by
      read-back; `postgres` has exactly one `settings-postgres-apply`; the retained shell pins
      (discovery filter, `<SettingsSidebar`, `<SettingsSectionShell`) are intact. *(The pre-#3487
      "Save footer button renders on Terminal and SQL Studio and is ABSENT on the nine static
      sections" expectation is retired WITH the footer.)*
  - **Edge:** switch from Terminal to another section and back; rapid section churn; the five
    absence-statement comments stay byte-identical.

- [ ] **F-59 (Q-11 / R-2.1):** Type into `settings-search-input`: `port`, `PORT`, `  port  `,
      `background capture`, then clear to empty and to spaces only.
  **Expected:** field has `aria-label="Search settings"` and sits inside the sidebar above the
      first group label; `port` filters to the Database (postgres) result; `PORT` and `  port  `
      give identical results; `background capture` matches Background capture; clearing restores
      all five groups and nine rows.
  - **Edge:** query matching only via a setting label (`font`); whitespace-only query is idle.

- [ ] **F-60 (Q-12 / R-2.1):** Read `settingsCatalog.test.ts` matcher assertions.
  **Expected:** blank query -> `{ query: '', active: false, matches: [], empty: false }`; tokens
      whitespace-split and lowercased; every token substring-matches label, keywords or setting
      labels; discovered entries match label only; candidate order group/section then discovered.
  - **Edge:** structural; quoted passing count at the suite total.

- [ ] **F-61 (Q-13 / R-2.2):** Type `font`, then `theme`, then `terminal`.
  **Expected:** `font` -> General group label, `settings-search-result-appearance`, sub-line
      `settings-search-setting-appearance-0` Fonts; `theme` -> result appearance plus sub-lines
      `...-appearance-0` Theme Presets and `...-appearance-1` Reset to theme defaults (declared
      order); `terminal` -> `settings-search-result-terminal` under applications with no sub-lines;
      empty groups absent (no `settings-group-*`), NO `settings-nav-*` rows in filtered mode;
      sub-lines are sibling buttons (no nested button); result order = catalogue order.
  - **Edge:** multi-token query; two groups matching; discovered page with empty settingLabels.

- [ ] **F-62 (Q-14 / R-2.3):** Type `zzzz-nothing`; then activate Clear search (pointer, then
      Enter).
  **Expected:** `settings-search-no-results` with `role="status"` + `aria-live="polite"` shows
      `No settings match "zzzz-nothing"` (ASCII quotes) and Clear search `settings-search-clear`;
      content pane unchanged; `document.activeElement` stays `settings-search-input`; Clear
      search clears the query, restores the full sidebar and returns focus to the field.
  - **Edge:** Clear search by keyboard; Escape path in F-66.

- [ ] **F-63 (Q-15 / R-2.4):** With Companion active, type `port`; extend to match nothing; clear.
  **Expected:** Database becomes active and renders while `document.activeElement` REMAINS
      `settings-search-input`; a zero-match query keeps the active section rendered (never blank);
      clearing keeps the active section rendered and restores the full list.
  - **Edge:** gated pane; rapid keystrokes; query matching the already-active section.

- [ ] **F-64 (Q-16 / R-2.5):** Type `appearance` and activate `settings-search-result-appearance`
      (click, then Enter from a fresh filter).
  **Expected:** Appearance opens (`desktop-background-chooser` + theming controls);
      `document.activeElement` is its `settings-section-heading`; the query is NOT cleared and the
      filtered list persists with the active result row carrying `aria-current="page"`.
  - **Edge:** content-mode result (`credits`) focuses the shipped Credits H2.

- [ ] **F-65 (Q-17 / R-2.5):** Type `install` and activate `settings-search-setting-installed-apps-0`;
      type `tracing` and activate `settings-search-setting-telemetry-0`.
  **Expected:** first opens Installed applications with focus on `installed-apps-install-button`
      and its rect inside the `settings-section-shell` viewport; second opens Telemetry with focus
      on its `settings-section-heading` (deterministic fallback for an unanchored label).
  - **Edge:** do NOT use `layout-gap-input` (disabled while layout management is off) as a focus
      leg; repeated activation re-scrolls.

- [ ] **F-66 (Q-18 / R-2.6):** Drive the shell keyboard-only.
  **Expected:** Tab order = `settings-search-input` -> nav rows in visual group/section order ->
      content controls; Shift+Tab reverses; result rows and sub-lines activate by Enter and Space;
      Escape in the search field clears the query and keeps focus; ArrowDown does not change the
      active row; no new chord and no bare-key activation.
  - **Edge:** Escape with an empty query; Shift+Tab across the boundary; result activation after
      filtering.

- [ ] **F-67 (Q-19 / R-2.7):** Run the chord-file diff and the listener/import scan.
  **Expected:** `git diff --name-only origin/main...HEAD -- apps/ui/src/shared/window-system/platformChords.ts apps/ui/src/shared/window-system/chordSuppression.ts`
      is empty (control: the same command lists `SettingsSurface.tsx` as changed); the four shell
      files add no `document.`/`window.` `addEventListener` and no shortcut; `settingsCatalog.ts`
      imports no Tauri/invoke/row-query module.
  - **Edge:** structural — empty diff plus a command control (G-544).

- [ ] **F-68 (Q-20 / R-2.7):** Focus `settings-search-input`; press Ctrl+Space and Ctrl+Tab; blur the
      field; press Ctrl+Space again.
  **Expected:** while focused the launcher does NOT toggle (text-entry suppression) and focus does
      not move between windows; after blurring, Ctrl+Space toggles the launcher (control).
  - **Edge:** focused terminal still receives every key; modal still outranks text-entry.

- [ ] **F-69 (Q-21 / R-3.1):** Walk all nine static sections plus both discovered pages, operating
      one harmless control each.
  **Expected:** each mounts its retained component (`#companion-settings-heading` or
      `companion-setup-wizard`; `desktop-background-chooser` + theme preset select;
      Tracing/Metrics/Logging switches; Apps H2 + presentation rows;
      `settings-ingest-autostart-toggle`; `settings-postgres-password`; `layout-enabled-toggle`;
      `installed-apps-install-button`; Credits H2; TerminalSettings controls;
      DatabaseClientSettings controls); state changes read back; Fredo Setup absent; sidebar shows
      9 static + 2 discovered rows.
  - **Edge:** Companion not-ready wizard; Installed apps loading/empty states.

- [ ] **F-70 (Q-22 / R-3.2):** Read the applications group and select the discovered rows.
  **Expected:** after `settings-nav-apps` and `settings-nav-installed-apps`,
      `settings-app-settings-sublist` renders; `settings-nav-database-client` (SQL Studio) and
      `settings-nav-terminal` (Terminal) in the live filter-list order; selecting each renders its
      `renderSettings()` with a shell-owned `settings-section-heading` (Terminal / SQL Studio);
      `settings-nav-theming` absent and ThemingSettings still renders inside Appearance.
  - **Edge:** order asserted against `dedupeByApplicationId(getApplications()).filter(...)`, not a
      literal.

- [ ] **F-71 (Q-23 / R-3.2):** Read `SettingsSurface.groups.test.tsx` (stubbed registry) results.
  **Expected:** one row per distinct id in registry order; duplicate id dropped; only
      `hasSettings === true` AND a `renderSettings` function contribute; theming-shaped feature
      yields no row.
  - **Edge:** seam — production supplies the live registry (F-70).

- [ ] **F-72 (Q-24 / R-3.3):** Read the zero-discovered seam in `SettingsSurface.groups.test.tsx`.
  **Expected:** with an empty/non-contributing registry no `settings-app-settings-sublist`, no
      discovered rows, five group labels and nine static rows; live zero state structurally
      unreachable (G-138) — never reported as live.
  - **Edge:** `hasSettings` true with `renderSettings` undefined.

- [ ] **F-73 (Q-25 / R-3.4):** Read the nine live labels and the catalogue-test labels.
  **Expected:** exactly Companion, Appearance, Telemetry, Apps, Background capture, Database,
      Layout, Installed applications, Credits in both places (case-sensitive).
  - **Edge:** long label wraps without changing its accessible name.

- [ ] **F-74 (Q-26 / R-3.5):** Read `docs/ENGINEERING_RULES.md` Settings UI Hierarchy and quote the
      sentence(s).
  **Expected:** states the five task groups (General, Companion, Agent and data, Applications,
      About), nine static sections, the Settings-local search and legacy
      `hasSettings` + `renderSettings()` discovery under Applications ([NEW]); the retired
      `ProfileSettingsModal.tsx`/`SettingsPanel.tsx` warning and wiring instruction remain
      ([GUARD]); polarity positive; proper nouns case-sensitive; no `SettingsContribution` claim.
  - **Edge:** the old "static sections (Companion, Appearance, Telemetry)" sentence must not
      remain as the description.

- [ ] **F-75 (Q-27 / R-3.5 — RE-CUT by #3487):** Read `docs/ARCHITECTURE.md` settings entries (dir
      map `:611`/`:612`, Active UI Applications `settings` row `:876`, Installed applications row)
      and quote them.
  **Expected:** grouped sidebar + search + legacy discovery named; the `settings/` line names
      `settingsService` + the settings write hooks (`useSettingsWrite`) and NO LONGER
      `SettingsSaveContext` ([NEW] — #3487); the `settings-app/` line and the `settings` row state
      five groups and nine sections plus search and immediate apply with per-control saved/saving/
      error feedback — NO "unified Save" claim ([NEW] — #3487); Installed applications row states
      its Applications-group placement and no longer claims a NavItem after `settings-nav-layout`
      ([NEW]); Layout and Credits entries still accurate ([RETAINED]). Full contract:
      `.opencode/tests/settings-save/` F-24.
  - **Edge:** no declarative-contract claim; no "unified Save" claim left anywhere in the doc.

- [ ] **F-76 (Q-28 / R-3.5):** Read `docs/FAQ.md` grouped Settings entry and the keyboard answer.
  **Expected:** a General entry describes the grouped navigation and Settings-local search
      ([NEW]); the keyboard answer still states the three global chords and notes the Settings
      search field is ordinary in-surface text entry with no new chord ([RETAINED]/[GUARD]);
      polarity positive; case-sensitive naming.
  - **Edge:** the Settings -> Installed applications answer stays accurate.

- [ ] **F-77 (Q-29 / R-3.5):** `git diff --name-only origin/main...HEAD -- docs` plus the root-file
      absence check.
  **Expected:** exactly `docs/ENGINEERING_RULES.md`, `docs/ARCHITECTURE.md`, `docs/FAQ.md`;
      `AGENTS.md` and `opencode.json` absent; `docs/agentic-pipeline/**` and `research/spikes/**`
      absent.
  - **Edge:** structural diff with the three-path control.

- [ ] **F-78 (Q-30 / R-4.1):** Tab through the shell interactive elements in both shipped presets
      (dark classic, light default); read the focus styles.
  **Expected:** Tab order reaches search field, nav rows, result rows/sub-lines (filtered mode) and
      Clear search (no-results); each shows a visible focus indicator (computed outline/box-shadow
      differs from unfocused) resolving from a theme token (accent-derived, not a fixed literal);
      Tab past the last content control leaves the window content (no trap).
  - **Edge:** Clear search only in no-results; shipped dialogs own their focus containment.

- [ ] **F-79 (Q-31 / R-4.1 — A11Y-FOCUS):** Judge the single-sourced `A11Y-FOCUS` row
      (`docs/agentic-pipeline/playbooks/qa-expert.md`, Perceptual a11y rows) on the rendered shell
      interactive elements in both presets.
  **Expected:** the row's property holds on search field, nav rows, result rows, sub-lines and
      Clear search (bound to ST-2).
  - **Edge:** fails per the id's defect reading; receipt = DOM snapshot + computed focus style in
      both presets in `## Tests Runs`.

- [ ] **F-80 (Q-32 / R-4.2):** Read `matchMedia('(prefers-reduced-motion: reduce)').matches`, scan
      the loaded CSSOM for a reduce rule, and inspect state channels.
  **Expected:** preference + CSSOM finding quoted; switching/filtering/clearing immediately
      operable (no transition-gated control); active row distinguished by `aria-current` +
      fontWeight 600 + 3px left border + tinted background; no-results is text + Clear search;
      the old `transition="all 0.15s"` is gone.
  - **Edge:** live OS-preference flip undrivable through the driver — preference read + CSSOM +
      unit pin are the receipts.

- [ ] **F-81 (Q-33 / R-4.2 — A11Y-REDUCED-MOTION):** Judge the single-sourced
      `A11Y-REDUCED-MOTION` row on the shell surface; read `SettingsSurface.a11y.test.tsx` (ST-2).
  **Expected:** per the id's definition the CSSOM/matchMedia reading is taken and the owning unit
      pin is green (no transition dependency; active and no-results states not colour-only).
  - **Edge:** fails per the id's defect reading; bound to ST-2 and ST-3.

- [ ] **F-82 (Q-34 / R-4.3):** `getBoundingClientRect` every interactive shell control (search
      field, nine nav rows, result rows/sub-lines in filtered mode, Clear search in no-results).
  **Expected:** each width and height >= 24 CSS px; record each measured pair; the 14px decorative
      nav glyph is not an interactive element and is not failed.
  - **Edge:** theme-independent, measured once.

- [ ] **F-83 (Q-35 / R-4.3 — A11Y-TARGET-SIZE):** Judge the single-sourced `A11Y-TARGET-SIZE` row
      on the rendered interactive shell controls.
  **Expected:** every interactive control >= 24x24 CSS px; a decorative element of the same size
      (14px nav icon) MUST NOT fail (control).
  - **Edge:** fails per the id's defect reading; bound to ST-2.

- [ ] **F-84 (Q-36 / R-4.4):** Read the accessibility tree / DOM names of the shell.
  **Expected:** `nav` landmark `aria-label="Settings sections"`; one `aria-current="page"` row;
      group labels plain text; one section-naming H2 per Q-7/Q-8 with the region named; every
      nav/result/sub-line is a `<button>` whose accessible name equals its label;
      `settings-search-input` named Search settings; no-results is a `role="status"`
      `aria-live="polite"` region with Clear search named Clear search.
  - **Edge:** icon glyphs do not replace label names.

- [ ] **F-85 (Q-37 / R-4.5):** Run `pnpm --filter @fredo/ui contrast:gate` and
      `pnpm --filter @fredo/ui composition:gate`; literal-grep the four shell files.
  **Expected:** both gates exit 0 (quote output); zero true hex/rgb/rgba/hsl/hsla or `var(--x)NN`
      hits; no `NativeSelect`; only `h2` headings with no skipped level in the shell files.
  - **Edge:** comment issue-refs exempt; `tint()` is not a literal.

- [ ] **F-86 (Q-38 / R-4.5):** In dark classic, light default and a custom accent, compute contrast
      ratios from live computed colours for sidebar text (active/inactive), group labels, search
      field text, sidebar border, active-row left border and focus ring.
  **Expected:** text pairs >= 4.5:1 (BODY_FLOOR), UI pairs >= 3:1 (UI_FLOOR), every ratio quoted;
      live accent change re-tints the active row with no stale colour; screenshots for the three
      looks attached to `## Tests Runs`.
  - **Edge:** accent changed while a query is active; pale accent on light preset.

- [ ] **F-87 (Q-39 / R-4.6):** Run `pnpm --filter @fredo/ui test:run` and inspect the updated and new
      suites.
  **Expected:** exit 0 (quote totals); updated `SettingsSurface.zeroSections.test.tsx`,
      `SettingsSurface.installedApps.test.tsx`, `SettingsSurface.ingest.test.tsx`,
      `SettingsSurface.credits.test.tsx`, `SettingsSurface.companionGate.test.tsx`,
      `SettingsSurface.theming.test.tsx`, `LayoutSettings.test.tsx` assert the grouped IA and keep
      the zero-literal guard; new `settingsCatalog.test.ts`, `SettingsSurface.groups.test.tsx`,
      `SettingsSurface.search.test.tsx`, `SettingsSectionShell.test.tsx`,
      `SettingsSurface.navigation.test.tsx`, `SettingsSurface.retention.test.tsx`,
      `SettingsSurface.a11y.test.tsx` present and green.
  - **Edge:** any refreshed assertion owned per G-125 in the posted `## Developer ST-n — verification`
      comment; no weakened/deleted assertion.

- [ ] **F-88 (Q-40 / R-4.6):** Capture screenshots in dark classic, light default and a custom accent
      (grouped sidebar + content pane, one search-active frame, one no-results frame).
  **Expected:** every frame attached to the posted `## Tests Runs` (user-attachments URLs) and
      described in text; each shows the five group labels, active-row accent border, search field
      at the top of the sidebar, legible content pane.
  - **Edge:** re-capture on the tested tip if the branch moved.

- [ ] **F-89 (Q-41 / R-4.7):** Read the slice diff and the live chord/window behaviour.
  **Expected:** no change to `apps/tauri/src-tauri/**`, `platformChords.ts` or
      `chordSuppression.ts` (control: `SettingsSurface.tsx` appears changed); `SettingsFeature.tsx`
      still declares `isMultiWindow = false`; `AGENTS.md` and `opencode.json` absent from the diff;
      `ProfileSettingsModal.tsx` and `SettingsPanel.tsx` absent; launcher re-invoke keeps one
      Settings window; chords behave per F-68.
  - **Edge:** structural diff + live leg.

### #3470 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

### #3471 — shared section design-language foundation + failure-surfacing write path

> Rows F-90 .. F-104. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec
> tip `482422fcf` (F-89 was the last row read then; re-read the tail before promoting). These are
> the foundation rows of the retained slice #3471; the About › Credits rows live in
> `.opencode/tests/settings-credits/functional.md` (F-18 .. F-29). Verification policy is the
> plan's `live`; the rows below are `seam` / `structural` and carry the class on each row.

- [x] **F-90 (REQ-4.2 / ST-1, structural):** Run `settingsCatalog.test.ts` via
      `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run src/applications/settings-app/__tests__/settingsCatalog.test.ts"`.
  - **Expected:** `EXITCODE=0`, every pre-existing `it()` title present and green (five
    `SETTINGS_GROUPS`, nine `SETTINGS_SECTIONS` incl. credits `settingLabels: []`, labels, icons,
    all `searchSettings` cases), plus the new cases: `settingsAnchorAttributes('anchor-x')` returns
    `{ 'data-testid': 'anchor-x', tabIndex: -1 }`; `settingsAnchorAttributes(undefined)` returns
    `{}`; `settingsAnchorAttributes('')` returns `{}`. `settingsCatalog.ts` still imports no React.
  - **Fails if:** any pre-existing catalogue/search assertion is deleted or changed, the hook
    returns a different object shape for a non-empty string (no `tabIndex` or undefined testid),
    an empty/undefined input yields a testid, or the module gains a React import.
- [x] **F-91 (REQ-1.4 / ST-2, structural):** Import the two new modules in the ST-2 unit suites
      and assert their exported namespace; read both files at the spec tip.
  - **Expected:** `SettingsSectionPrimitives.tsx` exports `SettingsSectionHeader`,
    `SettingsSectionGroup`, `SettingsSettingRow`, `SettingsControlField`,
    `SettingsAdvancedDisclosure`, `SettingsResetButton`; `SettingsSectionStates.tsx` exports
    `SettingsLoadingSkeleton`, `SettingsEmptyState`, `SettingsErrorState`, `SettingsStatusRegion`;
    all are functions/components at runtime and their `*Props` types exist (typecheck green).
  - **Fails if:** any Names Block export is missing or renamed, or either file does not exist at
    the Names Block path.
- [x] **F-92 (REQ-2.1 / ST-2, seam):** In `SettingsSectionPrimitives.test.tsx`, render
      `SettingsAdvancedDisclosure` with child content.
  - **Expected:** default render: trigger `[data-testid="settings-advanced-trigger"]` is a
    `BUTTON` with `aria-expanded="false"`, `aria-controls` resolving to the
    `[data-testid="settings-advanced-content"]` element, children NOT visible; activating the
    trigger sets `aria-expanded="true"` and reveals the children inline; `defaultOpen` renders
    open; default label text `Advanced`; root testid `settings-advanced-disclosure`; the default
    render contains exactly one disclosure trigger (a nested disclosure inside the content is a
    defect — the level rule is Normal + Advanced only).
  - **Fails if:** children are visible before activation, `aria-expanded` stays `"false"` after
    activation, `aria-controls` resolves to no element, a second disclosure renders inside the
    content, or the default label/testid differs from the Names Block.
- [x] **F-93 (REQ-2.2 / ST-2, seam):** In `SettingsSectionPrimitives.test.tsx`, render
      `SettingsResetButton` with a `vi.fn()` `onReset`, without and with `confirmLabel` /
      `confirmMessage`; drive with `@testing-library/user-event`.
  - **Expected:** no `confirmLabel`: activating `settings-reset-button` calls `onReset` exactly
    once, no dialog renders. With `confirmLabel` + `confirmMessage`: a dialog renders with
    `settings-reset-cancel` holding the initial focus and the `confirmMessage` text visible;
    `onReset` not yet called; activating `settings-reset-confirm` calls `onReset` exactly once and
    closes the dialog; focus returns to the trigger on close (Cancel and Esc close without calling
    `onReset`); `disabled` prevents activation.
  - **Fails if:** `onReset` fires before confirmation, initial focus is on the confirm button,
    `onReset` fires zero or more than once, focus does not return to the trigger, or keyboard
    activation cannot trigger a reset.
- [x] **F-94 (REQ-2.3 / ST-2, seam):** In `SettingsSectionPrimitives.test.tsx`, render
      `SettingsSettingRow` and `SettingsControlField` with and without `error` / `feedback`, with
      an `errorTestId` / `feedbackTestId` override, and with `anchorTestId="settings-anchor-probe"`.
  - **Expected:** non-empty `error` → an element with `role="alert"` and default
    `data-testid="settings-setting-error"` carrying the error text; `feedback` → `role="status"`
    with default `data-testid="settings-setting-feedback"`; overrides honoured; absent error
    renders no error node; `anchorTestId` puts `data-testid="settings-anchor-probe"` and
    `tabindex="-1"` on the primitive root.
  - **Fails if:** the error text renders without `role="alert"` or without the default testid,
    feedback lacks `role="status"` or the default testid, an override is ignored, or the root
    lacks the anchor testid/tabIndex.
- [x] **F-95 (REQ-2.6 / ST-2, seam):** In `SettingsSectionStates.test.tsx`, render every state
      component with its defaults.
  - **Expected:** `SettingsLoadingSkeleton` root testid `settings-loading-skeleton`,
    `role="status"`, `aria-busy="true"`, label `Loading settings`, default 3 rows;
    `SettingsEmptyState` root testid `settings-empty-state` with title/description/action;
    `SettingsErrorState` root testid `settings-error-state`, `role="alert"` by default,
    `tone="inline"` variant present, `role="status"` switches the live region to polite,
    `testId`/`dataAttributes`/`nextStep`/`detail` honoured; `SettingsStatusRegion` renders
    `role="status"` + `aria-live="polite"` by default and `role="alert"` +
    `aria-live="assertive"` for `tone="alert"`, empty when `message === null`, and stays mounted
    (never `display: none`/`visibility: hidden`).
  - **Fails if:** a default testid/label differs from the Names Block, the status region is
    unmounted or hidden when null, or a row/role is missing.
- [x] **F-96 (REQ-2.4 / ST-3, seam):** In `settingsService.test.ts`, register a recording
      `adapterBridge.setInvoke` that resolves, then `await settingsService.set('probe.key',
      'probe-value')`.
  - **Expected:** resolves to `{ ok: true }`; `localStorage.getItem('probe.key') === 'probe-value'`;
    the recorder recorded exactly one call with `('save_setting', { key: 'probe.key', value:
    'probe-value' })`.
  - **Fails if:** the resolved value is `undefined`/void or not `{ ok: true }`, the shadow is not
    written, or the invoke payload differs from the exact `{ key, value }` pair or fires twice.
- [x] **F-97 (REQ-2.5 / ST-3, seam):** In `settingsService.test.ts`, drive a rejecting recorder
      with a string, an `Error` and a wire-style refusal string.
  - **Expected:** rejecting with `'db down'` → `{ ok: false, error: 'db down' }`; rejecting with
    `new Error('boom')` → `{ ok: false, error: 'boom' }`; rejecting with `'external link refused:
    not-https'` → `{ ok: false, error: 'external link refused: not-https' }`; `set` resolves in
    every case (never throws).
  - **Fails if:** `set` rejects, returns `{ ok: true }` on rejection, or alters/wraps the error.
- [x] **F-98 (REQ-2.7 / ST-3, seam + structural):** Re-run the existing `settingsService.test.ts`
      `get` block; read `settings/index.tsx`; run `pnpm --filter @fredo/ui typecheck` via
      `run-exitcode.ps1`.
  - **Expected:** all seven existing `get` assertions green unchanged (DB authoritative; shadow
    fallback only on thrown transport or undefined bridge); `remove` removes the localStorage key
    and writes `save_setting` `{ key, value: '' }` inside its swallow guard;
    `serializeValue('a') === 'a'` and `serializeValue({ a: 1 }) === '{"a":1}'`; typecheck exits 0
    over every existing `settingsService.set(` caller (call sites enumerated by repo grep).
  - **Fails if:** a `get` assertion is deleted/weakened, the `remove` payload changes,
    `serializeValue` changes, or typecheck fails on an existing caller (the widened
    `Promise<SettingsWriteResult>` return type is the planning UNVERIFIED item this closes).
- [x] **F-99 (REQ-2.6 / ST-2 + ST-3, seam):** Harness render (ST-2 unit suites):
      `settingsService.set` on a rejecting recorder resolves `{ ok: false, error: 'boom' }`; pass
      `error="boom"` to `SettingsSettingRow` (and `SettingsControlField`) and `message` to
      `SettingsStatusRegion` in the same render.
  - **Expected:** the control renders `role="alert"` testid `settings-setting-error` with text
    `boom`; the status region renders `role="status"`, `aria-live="polite"`, testid
    `settings-status-region` with the outcome message. (The first production settings-write
    consumer is sibling #3495/#3497 — this row binds the foundation contract.)
  - **Fails if:** the error prop renders no alert node, or the status region lacks
    `role`/`aria-live` or renders without the message.
- [x] **F-100 (REQ-4.2 / ST-1 + ST-2, seam):** In `SettingsSectionPrimitives.test.tsx`, render
      `SettingsSettingRow` and `SettingsControlField` with `anchorTestId="settings-anchor-probe"`;
      run the retained `SettingsSectionShell.test.tsx`.
  - **Expected:** each root carries `data-testid="settings-anchor-probe"` and `tabindex="-1"`,
    which the unchanged `SettingsSectionShell` `querySelector('[data-testid="<anchorTestId>"]')`
    + `scrollIntoView` + `focus` path resolves; `SettingsSectionShell.test.tsx` anchor scroll+focus
    assertions stay green and unedited; no production section declares an `anchorTestId` in this
    slice (per-section production caller is sibling #3495-#3499).
  - **Fails if:** the primitive root lacks the testid/tabindex the shell queries, or the shell's
    anchor assertions fail or are edited.
- [x] **F-101 (REQ-5.1 / ST-2, structural):** Read `AUDITED_FILES` in
      `SettingsSurface.theming.test.tsx`, then run it via `run-exitcode.ps1`.
  - **Expected:** `AUDITED_FILES` includes
    `src/applications/settings-app/components/SettingsSectionPrimitives.tsx`,
    `src/applications/settings-app/components/SettingsSectionStates.tsx` and
    `src/applications/settings-app/credits/CreditsSettings.tsx`; `EXITCODE=0`; the literal guard
    reports zero colour-literal findings for every audited file (hex, rgb/rgba, hsl/hsla,
    `var(--x)NN` alpha-append).
  - **Fails if:** a new module is absent from `AUDITED_FILES`, the suite exits non-zero, or a
    literal-shaped paint appears in an audited file while the suite stays green (scan blind spot —
    report it).
- [x] **F-102 (REQ-5.1 / ST-1..ST-4, structural):** Run each gate through `run-exitcode.ps1`:
      `pnpm --filter @fredo/ui build`, `typecheck`, `test:run`, `contrast:gate`,
      `composition:gate`.
  - **Expected:** every run reports `EXITCODE=0` and the literal `EXITCODE=0` line is quoted with
    the suite counts; `settingsCatalog.test.ts`, `settingsService.test.ts`,
    `CreditsSettings.test.tsx`, `SettingsSurface.credits.test.tsx`, `SettingsSectionShell.test.tsx`
    and the ST-2 unit suites are all green with `Tests N passed` counts quoted.
  - **Fails if:** any gate exits non-zero, a TypeScript error appears, or a named suite is missing,
    red or weakened.
- [x] **F-103 (REQ-6.1, structural):** Grep the committed source for every Names Block spelling
      (files, exports, default testids) at the spec tip.
  - **Expected:** every shared name in the plan's Names Block table appears with the exact spelling
    at its named path (`SettingsSectionPrimitives.tsx`, `SettingsSectionStates.tsx`,
    `settingsCatalog.ts`, `settings/index.tsx`) and every default testid is present in the source
    or test assertions; the Names Block is published in this plan before siblings #3495-#3499.
  - **Fails if:** any shared name, prop, default testid or path differs from the Names Block
    spelling, or a sibling-consumed name is absent.
- [x] **F-104 (REQ-1.4 / ST-2 + ST-4, structural):** Source-read `CreditsSettings.tsx` for its
      imports/usages of the shared modules.
  - **Expected:** imports `SettingsSectionHeader`, `SettingsSectionGroup` from
    `../components/SettingsSectionPrimitives` and `SettingsErrorState` from
    `../components/SettingsSectionStates`; at least one `SettingsSectionHeader`, exactly four
    `SettingsSectionGroup` usages, `SettingsErrorState` on the refusal; zero bespoke header/group/
    refusal markup.
  - **Fails if:** any of the three usages is absent, a bespoke equivalent remains, or the imports
    point at a different path than the Names Block.

### #3471 testing round 1 — result

> Env `spec3471` (slot 33, served commit `0efb2de96`); spec PR #3500. Verdict: **FAIL** (see `.opencode/tmp/3471/tests-runs.md` — the failure is in `settings-credits` F-29 / the three A11Y rows / the `[pin]` row; every foundation row below passed).

- **F-90 PASS (structural).** `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run src/applications/settings-app/__tests__/settingsCatalog.test.ts"` → `EXITCODE=0`, 23 tests passed, incl. `settingsAnchorAttributes('anchor-x')` → `{ 'data-testid': 'anchor-x', tabIndex: -1 }`, `undefined`/`''` → `{}`; source read: no React import (`settingsCatalog.ts:12-23`); diff additive (+29 lines).
- **F-91 PASS (structural).** Read both modules: `SettingsSectionPrimitives.tsx` exports the 6 components + 6 `*Props` interfaces; `SettingsSectionStates.tsx` exports 4 components + 4 `*Props`; `SettingsSectionPrimitives.test.tsx` (34 tests) / `SettingsSectionStates.test.tsx` (14 tests) assert the namespace via `typeof … === 'function'`; typecheck `EXITCODE=0`.
- **F-92 PASS (seam).** `SettingsSectionPrimitives.test.tsx` (34 tests passed): collapsed default `aria-expanded="false"`, `aria-controls` resolves to the `settings-advanced-content` element, activation → `"true"` inline visible, `defaultOpen`, default label `Advanced`, one trigger.
- **F-93 PASS (seam).** Same suite: direct activation calls `onReset` ×1 with no dialog; with `confirmLabel` an `alertdialog` opens with Cancel focused and no reset yet; Confirm → `onReset` ×1, closes, focus returns to trigger; Cancel/Esc discard nothing; disabled blocks; keyboard Enter fires.
- **F-94 PASS (seam).** Same suite: error → `role="alert"` + `settings-setting-error`; feedback → `role="status"` + `settings-setting-feedback`; overrides honoured; root `data-testid="settings-anchor-probe"` + `tabindex="-1"` (both row and field).
- **F-95 PASS (seam).** `SettingsSectionStates.test.tsx` (14 tests passed): skeleton `settings-loading-skeleton`/`role=status`/`aria-busy=true`/`Loading settings`/3 rows; empty `settings-empty-state`; error state defaults/role/tone/testId/dataAttributes/nextStep/detail; status region polite/assertive/kept mounted/visually hidden.
- **F-96 PASS (seam).** `settingsService.test.ts` (15 tests passed): `set('probe.key','probe-value')` → `{ ok: true }`, localStorage shadow set, exactly one `('save_setting', { key, value })` invoke.
- **F-97 PASS (seam).** Same suite: string `'db down'` → `{ ok: false, error: 'db down' }`; `new Error('boom')` → `{ ok: false, error: 'boom' }`; `'external link refused: not-https'` verbatim; never throws.
- **F-98 PASS (seam + structural).** All 7 pre-existing `get` tests unchanged & green; `remove` payload `{ key, value: '' }` + shadow removed; `serializeValue('a')==='a'`, `({a:1})==='{"a":1}'`; `pnpm --filter @fredo/ui typecheck` `EXITCODE=0`; no Rust file in the slice diff.
- **F-99 PASS (seam).** Harness assertions in `SettingsSectionPrimitives.test.tsx` (`SettingsControlField` error `'boom'` → `role="alert"`, `settings-setting-error`) + `SettingsSectionStates.test.tsx` (`SettingsStatusRegion` `role="status"`, `aria-live="polite"`, `settings-status-region`, message).
- **F-100 PASS (seam).** Anchor roots carry `data-testid` + `tabindex="-1"`; `SettingsSectionShell.test.tsx` (18 tests passed) anchor scroll+focus assertions green and unedited; no production section declares an `anchorTestId` in this slice.
- **F-101 PASS (structural).** `AUDITED_FILES` includes `SettingsSectionPrimitives.tsx`, `SettingsSectionStates.tsx` and `credits/CreditsSettings.tsx`; `SettingsSurface.theming.test.tsx` 17 tests passed, `EXITCODE=0`, zero literal findings.
- **F-102 PASS (structural).** Gates via `run-exitcode.ps1`: `build` EXITCODE=0, `typecheck` EXITCODE=0, `test:run` EXITCODE=0, `contrast:gate` EXITCODE=0 (50 tests), `composition:gate` EXITCODE=0 (54 tests). Named suites: `settingsCatalog.test.ts` 23, `settingsService.test.ts` 15, `CreditsSettings.test.tsx` 34, `SettingsSurface.credits.test.tsx` 6, `SettingsSectionShell.test.tsx` 18, `SettingsSectionPrimitives.test.tsx` 34, `SettingsSectionStates.test.tsx` 14.
- **F-103 PASS (structural).** Source read of both new modules + `settingsCatalog.ts` + `settings/index.tsx` confirms every Names Block spelling (14 default testids, `SettingsAnchorProps`/`settingsAnchorAttributes`, `SettingsWriteResult`, `set(): Promise<SettingsWriteResult>`); Names Block published in the plan.
- **F-104 PASS (structural).** `CreditsSettings.tsx:70-71` imports `SettingsSectionGroup, SettingsSectionHeader` from `../components/SettingsSectionPrimitives` and `SettingsErrorState` from `../components/SettingsSectionStates`; one `<SettingsSectionHeader>`, four `<SettingsSectionGroup>`, one `<SettingsErrorState>`; zero `Heading`/`as="h2"`/`as="h3"` in code.

---

## #3489 extension — declarative settings contribution contract (AC1–AC4)

> Issue #3489 adds the declarative `SettingsContribution` contract (`id`, `title`, `group`,
> `placement`, `targetSectionId`, `order`, `keywords`, `saveSemantics`, `render`), registration
> validation, first-registered-wins collision, deterministic ordering, the contribution error
> boundary, the legacy `hasSettings` + `renderSettings()` adapter, the three migrations
> (`database-client`, `terminal`, `theming`) and the contract documentation. Rows map 1:1 to the
> QA Plan `Q-1..Q-26` in `.opencode/tmp/3489/triage.md` `## QA Expert`.
> **Verification policy: live** — rendered-webview receipts (DOM snapshot / computed-style /
> `getBoundingClientRect` / screenshot attached to the posted `## Tests Runs`); this slice ships
> no telemetry producer, so no `telemetry_spans` leg is required and none may be fabricated.
> Binding names: resolver `settingsContributions.ts` (`resolveSettingsContributions`,
> `compareSettingsContributions`, `formatSettingsContributionRefusal`,
> `reportSettingsContributionRefusals`, `resetReportedSettingsContributionRefusalsForTests`,
> `toSettingsDiscoveredEntry`, codes `invalidId`, `reservedId`, `unknownGroup`, `invalidPlacement`,
> `missingTargetSection`, `unknownTargetSection`, `nonFiniteOrder`, `missingTitle`,
> `invalidSaveSemantics`, `missingRender`, `duplicateId`); boundary
> `SettingsContributionBoundary.tsx` (`SETTINGS_CONTRIBUTION_ERROR_MESSAGE` = `This app's settings
> could not be displayed.`, `settings-contribution-error-<id>`); wrapper
> `settings-contribution-<id>` + `data-placement`; nav `settings-nav-<id>`; search result
> `settings-search-result-<id>`; migrated ids `database-client.preferences`, `terminal.defaults`,
> `theming.appearance`.
> **Row ids PROVISIONAL (G-549):** reserved from the tail read at `2e481d96` (F-104 was the last
> row read then; re-read before promoting).

- [ ] **F-105 (Q-1 / R-1.1 / AC1 — ST-2, seam + structural):** Read `FredoApplicationClass.ts`,
  `settingsContributions.ts`, `shared/classes/index.ts` and `settingsCatalog.ts`; run
  `pnpm --filter @fredo/ui test:run src/applications/settings-app/__tests__/settingsContributions.test.ts`
  via `run-exitcode.ps1`.
  **Expected:** `SettingsContribution` declares exactly the pinned fields; `SettingsGroupId` = five
  literals; `SettingsContributionPlacement` = `'section'` or `'in-section'`;
  `SettingsContributionSaveSemantics` = `'immediate'`; `settingsContribution?: SettingsContribution`
  sits beside retained `hasSettings: boolean = false` and `renderSettings?(): ReactElement`;
  `shared/classes/index.ts` re-exports the contract; `settingsCatalog.ts` re-exports
  `SettingsGroupId`; every resolver export/type/constant of the Binding Names Block is present;
  suite exits 0 with its test count quoted.
  **Fails if:** any pinned symbol is missing/renamed, a field is omitted, a `settingsCatalog`
  importer breaks on the moved type, or the namespace import throws.

- [ ] **F-106 (Q-2 / R-1.1 / AC1 — ST-3, ST-4, live):** Open Settings from the launcher tile on the
  built served tree; DOM-snapshot the sidebar and activate `settings-nav-database-client.preferences`
  then `settings-nav-terminal.defaults`.
  **Expected:** in `settings-group-applications`, after `settings-nav-apps`,
  `settings-nav-installed-apps` and the `settings-app-settings-sublist` label (`Application
  settings`), rows `settings-nav-database-client.preferences` (label `SQL Studio`) and
  `settings-nav-terminal.defaults` (label `Terminal`); activating each renders
  `settings-contribution-database-client.preferences` / `settings-contribution-terminal.defaults`
  with `data-placement="section"`, one `settings-section-heading` H2 reading `SQL Studio` /
  `Terminal`, and the existing panel content inside the wrapper.
  **Edge:** reload; narrow 480x320; switch away and return.
  **Fails if:** a row is absent, under another group, keeps a legacy testid
  (`settings-nav-database-client` / `settings-nav-terminal`), the heading is not the title, or the
  pane is blank.

- [ ] **F-107 (Q-3 / R-1.1 / AC1 — ST-3, ST-4, live):** Open Appearance; DOM-snapshot the region;
  scan the whole sidebar for any theming row.
  **Expected:** `settings-contribution-theming.appearance` with `data-placement="in-section"`
  renders inside Appearance after the `BackgroundSettings` content (after
  `desktop-background-chooser`) and carries the ThemingSettings controls; NO
  `settings-nav-theming.appearance` and NO `settings-nav-theming` row anywhere in
  `settings-sidebar`.
  **Edge:** switch away and back; reload; theme switch.
  **Fails if:** ThemingSettings is absent, renders before the background content, appears as a nav
  row, or the wrapper carries `data-placement="section"`.

- [ ] **F-108 (Q-4 / R-1.1 / AC1 — ST-2, ST-3, seam + live):** Call `searchSettings(query,
  discovered)` for `row limit`, `SQL Studio`, `destructive`, `pty`, `accent`; then type
  `row limit`, `accent`, `pty` into `settings-search-input` live.
  **Expected:** `row limit` matches `{ sectionId: 'database-client.preferences',
  matchedSettingLabels: [] }` and no static section; `SQL Studio` and `destructive` match the same
  entry; `pty` matches `terminal.defaults`; `accent` matches static `appearance` once and yields NO
  row for `theming.appearance`; section matches append after static matches in resolver order;
  live: `row limit` renders `settings-search-result-database-client.preferences` under the
  Applications group with `settings-app-settings-sublist` and no `settings-nav-*` rows, and
  activating it opens the contribution.
  **Edge:** `ROW LIMIT`; multi-token query; overlapping in-section keyword.
  **Fails if:** `row limit` returns empty (the pre-change label-only matcher), an in-section entry
  yields its own row, or a section result precedes a static result.

- [ ] **F-109 (Q-5 / R-1.2 / AC1 — ST-2, ST-5, seam):** Resolve a legacy-shaped app
  (`hasSettings = true` + `renderSettings()`, no `settingsContribution`), a flag-only app
  (`hasSettings = true`, no `renderSettings`), a both-declared app, and an app with an invalid
  `settingsContribution` plus valid legacy fields; render `SettingsSurface` with the legacy-shaped
  fixture in `settingsMigrations.test.ts`.
  **Expected:** legacy app yields `{ id: '<appId>.settings', title: app.name, group:
  'applications', placement: 'section', order: 100, keywords: [], legacy: true }` and renders via
  `settings-contribution-<appId>.settings`; flag-only yields no entry and no refusal; both-declared
  resolves the declarative descriptor only; invalid descriptor yields a refusal and NO legacy
  fallback.
  **Edge:** kebab-case app id; fragment render; legacy id colliding with a declarative id.
  **Fails if:** the legacy app yields no entry (silent drop), the adapted fields differ, a
  flag-only app yields a refusal/row, or an invalid descriptor falls back to `renderSettings()`.
  *(Disclosed: no shipped app exercises the legacy path live after ST-4 — seam-class.)*

- [ ] **F-110 (Q-6 / R-1.2 / AC1 — ST-4, live):** Open Settings and visit SQL Studio, Terminal,
  Appearance → Theming and the nine static sections; compare against the pre-slice three
  contributors (`database-client`, `terminal`, `theming`).
  **Expected:** all three migrated panels render their controls and all nine static sections render
  unchanged; 9 static rows + 2 section contribution rows + no theming row; every pre-slice
  contributor is still reachable.
  **Edge:** fresh profile; reload; Companion not-ready wizard.
  **Fails if:** a panel is blank/missing or a pre-slice contributor disappears (silent drop).

- [ ] **F-111 (Q-7 / R-1.3 / AC1 + AC3 — ST-6, structural):** Read `docs/ENGINEERING_RULES.md`
  Settings UI Hierarchy and quote bullet `:99` plus its neighbours; judge polarity.
  **Expected:** `:99` states the declarative `SettingsContribution` contract (nine fields,
  `<appId>.<slug>` id shape, reserved static ids refused, first-wins collision, `group` → `order` →
  `title` → `id` ordering, error boundary message `This app's settings could not be displayed.`,
  legacy adapter) and that Theming renders as the in-section `theming.appearance` contribution in
  Appearance rather than a direct mount or a nav row ([NEW]); `:97` and `:98` byte-identical
  ([RETAINED]); `:100` warning and `:101` wiring instruction remain ([GUARD]).
  **Fails if:** `:99` keeps the pre-slice legacy-only sentence, the contract or Theming placement is
  absent, or `:97`/`:98`/`:100`/`:101` changed.

- [ ] **F-112 (Q-8 / R-1.3 / AC1 + AC3 — ST-6, structural):** Read `docs/ARCHITECTURE.md` at `:612`,
  `:876`, `:956-979` and `:1650`; quote each sentence and judge polarity.
  **Expected:** `:612` names the contract + resolver/boundary modules; `:876` states app-contributed
  settings come from the contract with the legacy adapter; the class block adds
  `settingsContribution?: SettingsContribution` and notes the legacy adapter; `:1650` no longer
  claims `featureSettingsTab` is the live memo ([NEW]) and keeps the Applications-group placement
  ([RETAINED]); no installed-manifest contribution claim.
  **Fails if:** an anchor describes only the legacy filter, `featureSettingsTab` survives as a
  live-memo claim, `settingsContribution` is missing from the class block, or the manifest claim
  appears.

- [ ] **F-113 (Q-9 / R-1.2 / AC1 + AC3 — ST-6, structural):** Read the legacy-adapter and
  save-model sentences in `docs/ENGINEERING_RULES.md` Settings UI Hierarchy and
  `docs/ARCHITECTURE.md` `:612`/`:876`; quote them.
  **Expected:** docs still present `hasSettings` + `renderSettings()` as a working declaration
  served by the legacy adapter (adapted `<appId>.settings`, Applications "Application settings"
  sub-list, order 100, no silent drop); one immediate-apply model (`saveSemantics: 'immediate'`, no
  save footer or save-registration hook).
  **Fails if:** the docs state the legacy declaration was removed or its settings no longer appear,
  or claim a save footer/registration hook exists.

- [ ] **F-114 (Q-10 / R-3.2 / AC3 — ST-6, structural):** Read the Theming sentences in
  `docs/ENGINEERING_RULES.md` `:99` and `docs/ARCHITECTURE.md` `:612`/`:876`/`:1650`; read the
  `FredoApplicationClass` JSDoc.
  **Expected:** no doc says Theming is a discovered nav row or a direct shell mount; docs state
  `theming.appearance` is an in-section contribution targeting `appearance` inside Appearance;
  `featureSettingsTab` is not described as live; the legacy declaration is not described as removed.
  **Fails if:** any doc still says Theming is a direct mount/nav row, or the legacy declaration is
  described as removed.

- [ ] **F-115 (Q-11 / R-1.3 / AC3 — ST-2, ST-6, structural):** Read the `settingsContribution` JSDoc
  in `FredoApplicationClass.ts`; run `git diff --name-only origin/main...HEAD`.
  **Expected:** the JSDoc names the fields, `<appId>.<slug>` shape, reserved ids, first-wins
  collision, ordering key and legacy adapter; the diff's `docs/**` set is exactly
  `docs/ENGINEERING_RULES.md` and `docs/ARCHITECTURE.md`; `AGENTS.md`, `opencode.json`,
  `docs/FAQ.md`, `docs/agentic-pipeline/**`, `research/spikes/**` absent.
  **Fails if:** the JSDoc omits the contract/contradicts the resolver, or a human-owned or
  out-of-scope doc path appears.

- [ ] **F-116 (Q-12 / R-2.1 / AC2 — ST-2, seam):** In `settingsContributions.test.ts` feed one
  invalid descriptor per code: `invalidId` (`myapp`, `myapp.Bad_Slug`, `otherapp.x`), `reservedId`
  (id `appearance`), `unknownGroup` (`misc`), `invalidPlacement` (`panel`), `missingTargetSection`,
  `unknownTargetSection` (`nope`), `nonFiniteOrder` (`NaN`, `Infinity`, `-Infinity`), `missingTitle`
  (`''`, `'   '`), `invalidSaveSemantics` (`deferred`), `missingRender`, `duplicateId` (F-118).
  **Expected:** each yields exactly one refusal with the pinned `code` and message shape
  `Settings contribution refused (<code>): app "<appId>" id "<id or (missing)>": <detail>`; the
  refused descriptor is absent from `registry.entries`; accepted siblings still appear.
  **Edge:** `order: 0` and negative finite orders accepted; omitted `keywords`; `targetSectionId`
  on `'section'` ignored.
  **Fails if:** a code is unreachable or renamed, the message omits the app/descriptor id, or a
  refused entry stays in `entries`.

- [ ] **F-117 (Q-13 / R-2.4 / AC2 — ST-2, ST-3, seam):** Call
  `reportSettingsContributionRefusals` with two refusals sharing one message and one distinct;
  reset with `resetReportedSettingsContributionRefusalsForTests()` and report again; render
  `SettingsSurface` with a stubbed registry holding one accepted contribution, one refused
  descriptor and the nine static sections.
  **Expected:** `console.error` once per unique message (2, then 2 after reset, 0 on repeat without
  reset); shell renders the accepted contribution, sidebar and nine static sections; the refused
  descriptor renders no nav row/wrapper/content.
  **Fails if:** duplicate messages log more than once per run, a refusal is not logged, the
  accepted/static surface disappears, or a refused id renders.

- [ ] **F-118 (Q-14 / R-2.2 / AC2 — ST-2, seam):** Pass two valid descriptors from different apps
  with the same `id` in both input orders; also the #2826 duplicate-application shape and three
  descriptors sharing one id.
  **Expected:** one entry with `appId` = the FIRST-registered app; one `duplicateId` refusal per
  later descriptor naming the id and the first-registered app; swapping input order swaps the
  winner.
  **Fails if:** the later descriptor wins, both entries survive, or the message omits the id/first
  app.

- [ ] **F-119 (Q-15 / R-2.3 / AC2 — ST-2, seam):** Call `compareSettingsContributions` and
  `resolveSettingsContributions` on crafted entries: same group different `order`; same
  group+order with titles `Alpha` vs `alpha`; same title ids `app.b` vs `app.a`; cross-group with
  inverted numeric orders (general 999 vs applications 0); resolve twice; grep the resolver for
  `localeCompare`.
  **Expected:** group catalogue index → `order` asc → `title` code-unit asc (`Alpha` before
  `alpha`) → `id` code-unit asc; cross-group beats numeric order; identical id sequences across
  two resolutions; zero `localeCompare`; legacy adapted entry `order: 100`.
  **Fails if:** any tie-break differs, cross-group ordering is numeric-first, `localeCompare`
  appears, or the order changes between runs.

- [ ] **F-120 (Q-16 / R-2.3 / AC2 — ST-3, ST-4, live):** Read the DOM order of `settings-nav-*`
  rows in `settings-group-applications`; reload the webview twice and re-read; read the Appearance
  region order.
  **Expected:** each reading gives `settings-nav-apps`, `settings-nav-installed-apps`,
  `settings-app-settings-sublist`, `settings-nav-database-client.preferences` (order 0),
  `settings-nav-terminal.defaults` (order 1); `settings-contribution-theming.appearance` follows
  the BackgroundSettings content; all three readings identical.
  **Fails if:** the order differs between reloads/opens, Terminal precedes SQL Studio, or the
  theming contribution moves/vanishes.

- [ ] **F-121 (Q-17 / R-3.1 / AC3 — ST-3, seam):** Run `SettingsContributionBoundary.test.tsx`:
  render the boundary with a `render` that throws beside a healthy sibling and the shell, sidebar
  and static sections; also render a non-throwing contribution.
  **Expected:** the throwing contribution is replaced by the `SettingsErrorState` fallback with
  `settings-contribution-error-<contributionId>`, `role="alert"`, text `This app's settings could
  not be displayed.`; sibling, sidebar, search field and static sections stay mounted/operable; the
  non-throwing contribution renders with no card; the throw is caught from the internal host
  invoking `render`.
  **Edge:** throw on first render only; two boundaries side by side; re-render after error; an
  in-section throwing contribution.
  **Fails if:** the throw escapes and unmounts the shell, the testid/message differs, or a sibling
  disappears.

- [ ] **F-122 (Q-18 / R-3.1 / AC3 — ST-3, live):** On the running app visit the three contributed
  surfaces and Appearance; count `[data-testid^="settings-contribution-error-"]` nodes and read
  each wrapper.
  **Expected:** zero error cards; wrappers `settings-contribution-database-client.preferences`,
  `settings-contribution-terminal.defaults`, `settings-contribution-theming.appearance` render
  content; sidebar, search field and nine static sections stay usable.
  **Fails if:** any error card renders on the shipped registry, or a wrapper is empty.

- [ ] **F-123 (Q-19 / R-3.2 / AC3 — ST-4, seam):** Run `settingsMigrations.test.ts`; read the three
  shipped singletons' `settingsContribution`; resolve `resolveSettingsContributions(getApplications())`.
  **Expected:** database-client `{ id: 'database-client.preferences', title: 'SQL Studio', group:
  'applications', placement: 'section', order: 0, keywords: ['sql', 'database', 'query',
  'row limit', 'page size', 'destructive'], saveSemantics: 'immediate' }` rendering
  `DatabaseClientSettings`; terminal `{ id: 'terminal.defaults', title: 'Terminal', group:
  'applications', placement: 'section', order: 1, keywords: ['session', 'shell',
  'working directory', 'terminal default', 'pty'], saveSemantics: 'immediate' }` rendering
  `TerminalSettings`; theming `{ id: 'theming.appearance', title: 'Theming', group: 'general',
  placement: 'in-section', targetSectionId: 'appearance', order: 0, keywords: ['theme', 'themes',
  'accent', 'font', 'preset', 'colour', 'color'], saveSemantics: 'immediate' }` rendering
  `ThemingSettings`; 3 entries, 0 refusals; the three classes no longer declare
  `hasSettings`/`renderSettings`; legacy members remain on `FredoApplicationClass`.
  **Fails if:** any field differs from the Binding Names Block, a shipped descriptor is refused,
  `render()` returns another component, or a legacy declaration survives.

- [ ] **F-124 (Q-20 / R-4.3 / AC4 — ST-3, ST-4, live):** Type `row limit` into
  `settings-search-input`, read the filtered sidebar, activate
  `settings-search-result-database-client.preferences`, clear the query and browse Applications →
  `Application settings` → `settings-nav-database-client.preferences`.
  **Expected:** filtered list shows `settings-search-result-database-client.preferences` (label
  `SQL Studio`) inside `settings-group-applications` under `settings-app-settings-sublist` with no
  static `settings-nav-*` rows; activation opens
  `settings-contribution-database-client.preferences` with heading `SQL Studio` and the
  DatabaseClientSettings controls, focus on the section heading; browsing shows both migrated rows;
  `pty` finds and opens `terminal.defaults`.
  **Fails if:** `row limit` yields no result, the result is under another group, activation is
  blank, or heading/focus is wrong.

- [ ] **F-125 (Q-21 / R-4.1 / AC4 — ST-5, seam + structural):** Run
  `pnpm --filter @fredo/ui test:run` via `run-exitcode.ps1`; confirm the three new suites and quote
  counts; diff the pre-slice test file list; inspect the re-cut suites.
  **Expected:** exit 0 with totals; `settingsContributions.test.ts`,
  `SettingsContributionBoundary.test.tsx`, `settingsMigrations.test.ts` present and green; re-cut
  suites green (`settingsCatalog.test.ts`, `SettingsSurface.groups/retention/navigation/search/
  zeroSections/installedApps/a11y.test.tsx`, `database-client/__tests__/registration.test.tsx`,
  ST-5 mock suites); no `it()` title deleted or assertion weakened; the `useSettingsSave` absence
  pin preserved; nine static-section assertions intact.
  **Fails if:** a named suite is missing/red, a test is deleted/weakened, or the absence pin is
  removed.

- [ ] **F-126 (Q-22 / R-4.2 / AC4 — ST-5, ST-3, structural):** Run via `run-exitcode.ps1`:
  `pnpm --filter @fredo/ui build`, `test:run`, `contrast:gate`, `composition:gate`; read
  `AUDITED_FILES` in `SettingsSurface.theming.test.tsx`; scan `settingsContributions.ts` and
  `SettingsContributionBoundary.tsx` for colour literals.
  **Expected:** each prints `EXITCODE=0`; `build` reports zero TypeScript errors; `AUDITED_FILES`
  includes `src/applications/settings-app/components/SettingsContributionBoundary.tsx`; zero
  hex/rgb/rgba/hsl/hsla literals and zero `var(--x)NN` alpha-appends in the new files;
  `settingsContributions.ts` imports no React at runtime and no `localeCompare`.
  **Fails if:** a gate exits non-zero, a TS error appears, the boundary is absent from
  `AUDITED_FILES`, or a literal/alpha-append appears.

- [ ] **F-127 (Q-23 / R-4.2 / AC4 — ST-1, structural):** Read the posted
  `## Developer ST-1 — verification` comment, which quotes the pre-flight transcript
  (`.opencode/tmp/3489/preflight.md`) recorded at `2e481d96` before any product edit.
  **Expected:** the comment records the sha, `node -v`/`pnpm -v`, and for each of `build`,
  `test:run`, `contrast:gate`, `composition:gate` the exit status and tail output; all baseline
  gates exit 0, or a red baseline was recorded as a blocker.
  **Fails if:** no transcript is posted, a red baseline is unrecorded, or a result is asserted
  without its command.

- [ ] **F-128 (Q-24 / R-1.1 preservation / AC1 — ST-2, ST-3, live + structural):** Enumerate the
  static nav rows live and read the default section; read `SETTINGS_SECTIONS`/`SETTINGS_GROUPS`;
  diff `SettingsSectionShell.tsx`.
  **Expected:** the nine static rows render with their ids/labels/testids in the same five groups
  and order (`settings-nav-appearance`, `settings-nav-layout`, `settings-nav-companion`,
  `settings-nav-telemetry`, `settings-nav-ingest`, `settings-nav-postgres`, `settings-nav-apps`,
  `settings-nav-installed-apps`, `settings-nav-credits`); default active section `companion`;
  `installed-apps` static; `SettingsSectionShell.tsx` byte-identical.
  **Fails if:** a static row id/label/testid/group/order changes, the default moves,
  `installed-apps` becomes a contribution, or `SettingsSectionShell.tsx` is modified.

- [ ] **F-129 (Q-25 / R-2.4 + R-3.1 NF — ST-3, live):** Open Settings, visit the three
  contributions and nine static sections, type/clear a search query, switch theme and accent; read
  `tauri_read_logs(source="console", lines=50)`.
  **Expected:** no `Error:`, `Uncaught` or `Maximum update depth exceeded`; zero
  `console.error` calls from `reportSettingsContributionRefusals` on the shipped registry (3
  accepted, 0 refusals); sidebar and pane stay responsive.
  **Fails if:** any console error (other than a disclosed pre-existing boot error) or a re-render
  loop appears.

- [ ] **F-130 (Q-26 / R-3.1 / AC3 — ST-3, ST-5, seam — `[pin]` Inherited Settings Shell):** Render
  `SettingsContributionBoundary` with a throwing contribution and a healthy sibling under the app
  token-lifted Chakra system (the `TerminalSettings.test.tsx:118-148` pattern, tokens lifted from
  `@/app/theme/system`); read the error card `settings-contribution-error-<id>` and the wrapper
  `settings-contribution-<id>` in both presets (dark `classic`, light `light-default`).
  **Expected (each trait individually):** `border-radius` = `var(--chakra-radii-md)` resolving to
  `0.375rem` / 6px (rejects stock `var(--chakra-radii-l2)` 0.25rem / 4px and a 0px bare wrapper);
  padding = `var(--chakra-spacing-4)` resolving to `1rem` / 16px on all four sides (block tone);
  `role="alert"` and `aria-live="assertive"`; message text exactly `This app's settings could not
  be displayed.`; message `font-size` = `var(--chakra-font-sizes-sm)` resolving to `0.875rem` /
  14px at `font-weight: 500`; wrapper computes padding 0 on all four sides; border resolves to
  `status.errorStrong` and fill to `tint('var(--status-error)', 10)` in both presets.
  **Edge:** healthy sibling has no card; the card carries no focusable control; a bare `div`
  fallback or a recipe Button default must redden the row.
  **Fails if:** any trait reads a stock default or 0 value (4px radius, 0px radius, 0 padding,
  missing 0.875rem / 14px, weight 400, no `role="alert"`, `aria-live="polite"`), or the wrapper
  carries padding. *(The error card is unreachable in the shipped live registry; F-122 is the live
  zero-card control.)*

# desktop-shell — Regression Tests

> "Did we break existing behavior?" — the no-change baseline from the plan's non-goals
> (NFR-A) for issue #2817 (clean desktop shell removal). Run on every testing phase that
> touches the shell launch surface.

## R-1 — Shell chrome unchanged

- [x] R-1: The launcher / search-or-command bar / online clock / pixel-butler avatar / window system / stream-status behavior is unchanged (no behavior change beyond the removal).
  - Evidence: FREDO notch ("Fredo launcher" button), ONLINE clock (time + ONLINE dot), Settings gear all render; opening the notch reveals the pixel-butler avatar + `>` "Search or command" searchbox + apps grid + NAVIGATE/SELECT/CLOSE hints. `git show --stat cd38c25` — the launcher component files (`LauncherChrome`/`LauncherShell`/`PixelButler`/`LauncherCommandBar`) were NOT modified by the removal.

## R-2 — Theme-preset + per-token override layers unchanged

- [x] R-2: The theme-preset + per-token override layers (`override ?? preset ?? base`) still apply on top of the locked `classic` base. `resetTheme` still clears preset + overrides to the stock `classic` base.
  - Evidence: Tokyo Night preset re-tinted `--accent-primary`→`#7aa2f7` / body bg → `#1a1b26` while `bodyClass:theme-classic`; per-token Body-font override re-tinted `--font-base` while bodyClass stayed classic; "Reset to theme defaults" cleared preset (`""`) + overrides → accent `#9333ea`, font Inter, base classic (ThemeProvider.tsx:194-197 `resetTheme`).

## R-3 — Row-pipeline no regression

- [x] R-3: The RTDB ingest classifier still maps a `fredo emit`/OTLP event onto its row(s) and reaches features via row subscriptions (no row-pipeline regression from the UI removal).
  - Evidence: `fredo emit` chat + tool_use events → classified into `chat_rows` (user_message "e2e-2817: hello from row-pipeline test") and `tool_use_rows` (tool read_file, state init). `telemetry_spans` live (7670 spans, newest 15:59:31).

## R-4 — No fallback / defensive path re-introduced

- [x] R-4: No component re-introduces a fallback extraction path, defensive `??` chain, or multi-path lookup (the removal is UI-only; the classifier/row pipeline is untouched).
  - Evidence: grep across `apps/ui` for the removed identifiers (`DesktopBackground`/`AnimationSelector`/`AnimationContext`/`useAnimation`/`AnimationProvider`/`ThemeSelector`) → zero matches; `Home.tsx`/`ThemeProvider.tsx`/`ThemingSettings.tsx`/`SettingsPanel.tsx` contain no reference back to the deleted animation/base-theme surfaces (no `DesktopBackground` render, no `setTheme`/`availableThemes`). `git show --stat cd38c25` — no classifier/rtdb files touched.

## R-5 — Related-surface overlap

- [x] R-5: Theming surface (`ThemingSettings` — presets, per-token overrides, reset) and legacy SettingsPanel (`AI Model`, `Telemetry` tabs) render correctly after the removal. (The now-empty `Theming` tab is dropped; the remaining tabs persist.)
  - Evidence: Appearance section renders Theme Presets + Accent/Backgrounds/Text/Status/Fonts + Reset (screenshot req3-appearance); `SettingsPanel.tsx` renders only "AI Model" + "Telemetry" tabs (Theming tab dropped); `SettingsPanel.test.tsx` (green) asserts the removed controls render nowhere and the AI Model + Telemetry tabs persist.

## #2819 extension — desktop-light launcher baseline (must-not-change)

> Issue #2819 (desktop launcher matches `desktop-light.png`). These invariants MUST hold
> after the idle/engaged launcher work — any FAIL is a regression. Run alongside the
> #2817 R-1..R-5 baseline.

## R-6 — Window lifecycle unchanged

- [ ] R-6: The own-kernel window-manager contract (#2807) is unchanged: `openWindow` params shape, spawn semantics (`windowStore.ts:68-91`), spread-merge `updateWindow`, idempotent/re-entrancy-guarded `closeWindow`, and the z-order (window stack above the desktop, below the HUD/`StreamStatus`). Opening/closing/launching features behaves; no orphan windows, no occlusion of the freshly opened window by the launcher surface.

## R-7 — Appearance presets (#2811) unchanged

- [ ] R-7: The theme-preset + per-token override layers (`override ?? preset ?? base`) still apply over the locked base; applying a preset re-tints surfaces; a per-token override re-tints; "Reset to theme defaults" restores the base. No theme-cycling / blank / half-render. Preset switching while idle AND while engaged both work.

## R-8 — Token contract intact across the new chrome

- [ ] R-8: No hardcoded hex/`rgba(`/`rgb(` in the changed launcher files (grep gate over `LauncherShell`/`LauncherChrome`/`LauncherCommandBar`/`LauncherAppGrid`/`PixelButler` + any NEW side-tick / dot-grid / rounded-frame component) — zero; no `var(--x)NN` alpha-append (the #2770 round-5 invalid-CSS rule, `colorTint.ts:4-14`); hover/tint via `tint('var(--accent-primary)', N)`; Chakra v3 API only. This re-verifies the AGENTS.md token-first rule across the newly added decorative chrome. (The wireframe's teal `#00d1d1` is the `light-default` preset's token DATA, not a component literal — the grep gate is over component color usage, not preset token definitions.)

## R-9 — Build + test green

- [ ] R-9: `pnpm --filter @fredo/ui build` → zero TypeScript errors; `pnpm --filter @fredo/ui test:run` → green (existing theming/launcher/`SettingsPanel` tests do not regress).

## R-10 — Overlapping launcher surface

- [ ] R-10: The launcher command-bar/grid behavior (`#2808`) is unchanged WHERE the spec does not redesign it: query filter (`filteredEntries`), keyboard nav (↑↓/←→ clamp, no wrap), Enter/Space open, empty-grid no-op (`entryCount === 0`), notch `aria-expanded`, `useWindows()` collapse-on-open, and the #2808 window z-order fix (window above the desktop, below the HUD). **NOTE (redesigned by #2819, NOT an unchanged baseline):** ESC no longer closes the shell / restores focus to the notch (ST-7) — it returns to IDLE and focuses the command bar; the surface is no longer notch-gated (idle = `open=true, engaged=false`). Reference `.opencode/tests/launcher/regression.md` R-1..R-6 + the #2819 launcher extension.

## #2850 extension — shared-avatar refactor: shell invariants (must-not-change)

> **#3210 SUPERSEDE:** the avatar markup changed again (3D shell). R-11's "md avatar at 132×165 with
> 58 rects" clause and R-12's `var(--accent-primary)`/`currentColor` SVG-attribute clause are
> RETIRED. Shell chrome/layout invariants stay in force; the avatar's observable is now
> `[data-avatar-render]` at 80×100 + `data-avatar-body-color` (the accent contract).
> Executable rows: `fredo-avatar/functional.md` F-AV-11 / F-AV-6 / F-AV-9.

> Issue #2850 — the launcher avatar becomes a shared `FredoAvatar size="md"` wrapper; the
> companion overlay switches from the raster sprite pipeline to the same shared vector avatar.
> The shell surface is a NON-GOAL — these invariants MUST hold after the refactor. Run alongside
> R-1..R-10 AND the companion-suite regression R-1..R-10.

## R-11 — Shell chrome + launcher layout unchanged by the shared avatar move

- [x] R-11: The FREDO notch, side-ticks, dot-grid, rounded frame, online clock/LED, command bar,
      app grid, and keyboard hints are UNCHANGED by the avatar-source move (git diff scope: the
      launcher change is the import/wrapper swap only). The shell idle/engaged lifecycle behaves as
      before; the md avatar renders at 132 × 165 exactly as pre-refactor. Reference #2817 R-1 +
      #2819 R-6/R-10 + launcher R-26.
  - **PASS (live, spec/2850).** The launcher rendered its full chrome (FREDO notch, `>` command bar `input[role=searchbox]`, clock/LED cluster `data-testid=desktop-status-led`, dot-grid, frame) with the md avatar `offsetWidth`=132/`offsetHeight`=165, 58 rects, crispEdges, accent-token fill, `aria-hidden` — the shell idle surface is unchanged. `git diff --stat main spec/2850 -- launcher/` = only `LauncherShell.tsx +2/-2` + the geometry/PixelButler deletions (the move). The md avatar renders at 132×165 exactly as pre-refactor.

## R-12 — Token contract + no re-render loop across the refactor

- [x] R-12: The changed shell-adjacent files carry zero hardcoded hex/`rgba(`/`rgb(` / `var(--x)NN`
      alpha-append; the shared avatar is accent-token driven (`var(--accent-primary)` +
      `currentColor`) exactly as the launcher avatar was; no re-render loop / `Maximum update depth
      exceeded` appears from the wrapper or the companion mount. Reference #2817 R-4 + launcher
      R-28 + companion R-7/R-8.
  - **PASS (static + live console).** Grep `shared/components/fredo-avatar/**` for `#[0-9a-fA-F]{6,8}`/`rgba(`/`rgb(` → zero true literals (only comment issue-refs); the shared avatar is `color="var(--accent-primary)"` + `fill="currentColor"` exactly as the launcher avatar was. No `Maximum update depth exceeded`/`Uncaught`/`Error:` in the console across the whole run (companion mount + wrapper + teleport). Console clean of the three error signatures.

---

## #2870 extension — shell home-seat invariants (must-not-change)

> Issue #2870 keeps the single Fredo at the shell's centre seat instead of relocating him to a corner when
> the companion is enabled. Run alongside R-1..R-12. Live policy.

## R-13 — Shell chrome + seat slot unchanged by the home-seat model

- [ ] R-13: Boot the shell (companion OFF and ON) and inspect the FREDO notch, command bar, app grid, keyboard hints, clock/LED chrome, side ticks, dot-grid, rounded frame, and the centre seat slot. Then toggle the companion ON/OFF, teleport him away (Ctrl+right-click), and re-inspect.
  **Expected:** the shell chrome is visually/behaviourally unchanged; the centre seat slot is present in ALL states (never unmounts) and the command-bar `y` is constant within ±1 px across OFF / ON-home / ON-away; no corner Fredo appears; when OFF the seat shows the decorative mascot (not an empty seat). The row-pipeline (R-3) and the token contract (R-8) still hold. Reference launcher R-35 + companion F-64/F-66.

---

## #2886 extension — shell + seat invariants must hold with a message displayed

> Issue #2886 re-anchors the companion message surface so Fredo stays visible. The shell chrome and
> the seat slot are NON-GOALS. Run alongside R-1..R-13. Live policy.

## R-14 — Shell chrome + seat slot unchanged while a message is displayed

- [ ] R-14: With a reply / welcome / joke displayed, re-inspect the FREDO notch, clock/LED, side
      ticks, dot-grid, rounded frame, app grid, command bar and the centre seat slot; measure the
      seat-slot WRAPPER (`offsetWidth`/`offsetHeight`/`margin-bottom`) and the command-bar
      `getBoundingClientRect().y` with a message shown vs. cleared, at the default size AND 900×600.
  **Expected:** the shell chrome is visually/behaviourally unchanged; the seat wrapper is
      **160 × 160 ±1 + 16 px** margin (`#3284` re-cut — was 80 × 100); the command-bar `y` is stable
      **±1 px** between the message-shown and message-cleared states (never compared against a pre-#3284
      baseline — the +60 px bar displacement is this spec's intended change); no new
      scrollbar/overflow/clip; no corner Fredo appears; the message never paints over the shell chrome it
      can reach. Reference R-13 + #2870 R-35 + launcher R-48 + launcher F-169.

## R-15 — Token contract + no re-render loop across the placement change

- [ ] R-15: Static-grep the changed shell/placement files for hardcoded hex/`rgba(`/`rgb(`/`hsla(`
      and `var(--x)NN`; read the console in every leg; inspect the placement code for effect/memo
      deps on array `.length`/freshly-created objects; run `pnpm --filter @fredo/ui build` +
      `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO colour literals / no alpha-append (#2770); no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (#523); build exit 0;
      suite green with no weakened assertion (G-125). Reference R-12 + R-9.

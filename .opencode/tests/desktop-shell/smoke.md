# desktop-shell — Smoke Tests

> Standardized app-boots + core-path sanity for the clean desktop shell.

- [x] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`
- [x] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`
- [x] S-3: Shell surface reachable — the launch surface renders the FREDO notch, pixel-butler avatar, `>` search-or-command bar, side ticks, and online clock (no full-screen animation, no centered "Fredo" title card)
- [x] S-4: Settings accessible — gear/nav opens the settings dialog with the theming appearance sections visible (no "Animation Style" or "Base Theme" control)
- [x] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/2817/e2e/smoke.jpeg")` succeeds
  - S-1: structure snapshot returned non-empty body (`theme-classic`).
  - S-2: console `Error`/`Uncaught`/`Maximum update depth` filter → 0 matches; broad read → only non-error framer-motion `motion() is deprecated` WARN.
  - S-3: notch + ONLINE clock render; launcher-open reveals avatar + "Search or command" searchbox + grid; `canvasCount:0`, no title card. NOTE: the wireframe's decorative "side ticks" are NOT implemented in code (pre-existing divergence, not a #2817 change) — see F-1 finding.
  - S-4: settings dialog opens → Appearance section = Theme Presets + Accent/Backgrounds/Text/Status/Fonts + Reset, NO "Animation Style" / "Base Theme" control.
  - S-5: screenshots saved (req1-launch, req1-launcher-open, req1-light, req3-appearance, req5d-dev-mode).

## #2819 extension — desktop-light launcher idle smoke

> Issue #2819: the desktop-light idle/engaged launcher match. Re-run S-1..S-5 plus the
> new idle-chrome + engaged-grid quick paths.

- [ ] S-6: Idle chrome renders — on a fresh launch, the FREDO notch, PERSISTENT pixel-butler avatar, `>` search-or-command bar, LEFT side-tick ruler, RIGHT dot-grid, online clock, and thin rounded frame are present; `#fredo-launcher-grid` is ABSENT.
- [ ] S-7: Engage → idle quick path — focusing the command bar reveals the grid + keyboard hints; pressing ESC hides them and restores the idle chrome (no console error, focus back on the notch).

## #2850 extension — shared-avatar smoke

> Issue #2850 — the launcher avatar renders from the shared `FredoAvatar size="md"`; the
> companion overlay renders the same shared avatar at sm.

- [ ] S-8: The shell boots with the shared avatar — on a fresh launch **the companion is visible by
      default (#3287, no toggle)** so the seat paints the interactive entity; ONE `[data-avatar-render]`
      (a painted figure) renders above the command bar at **160 × 160 ±1** (`#3284` re-cut — was
      80 × 100) with no `<svg>` inside the avatar root; `tauri_read_logs(source="console")` shows no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; a screenshot succeeds.
      (**#3210:** the SVG viewBox/58-rect clause and the historical 132×165 `md` size are DELETED —
      the shell mascot is `sm`, per the #2852 note below. **#3284:** the seat is `home` 160 × 160 at
      1:1; the 80 × 100 box now belongs to the away overlay only. **#3287:** the decorative
      `.fredo-avatar-idle` mascot at the same seat now requires an explicit toggle OFF — see
      `companion/smoke.md` S-21.)

> **#2852 note:** S-8's `132 × 165 md` expectation is SUPERSEDED — the shell mascot now renders at the
> shared `sm` size (80×100) with idle bob+glow; the historical record is preserved. Reference
> `.opencode/tests/launcher/smoke.md` S-12.

## #2870 extension — home-seat shell smoke

> Issue #2870 keeps Fredo at the shell's centre seat when the companion is enabled; the launcher bar never
> shifts. Live policy — screenshot + console-clean.

- [ ] S-9: The shell boots with the companion visible by default (#3287 — a fresh profile shows it with NO toggle) — the centre seat renders the interactive Fredo (not a corner Fredo, not the decorative mascot), the command-bar `getBoundingClientRect().y` is within ±1 px of the OFF baseline, and `tauri_read_logs(source="console")` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`; a screenshot succeeds.

## #2886 extension — never-cover quick path

> Issue #2886 keeps Fredo fully visible while he speaks. Quick path only — the full matrix lives in
> `functional.md` F-19/F-20 / `regression.md` R-14/R-15. Live policy — screenshot + console-clean.

- [ ] S-10: With the companion ON at the seat, send `Reply with exactly: Hi there!`; a DOM/geometry
      probe shows `intersectionArea(.fredo-companion-avatar, [data-testid="fredo-reply-surface"])
      === 0` (both rects read in the SAME `execute_js` task) and the seat-slot wrapper still
      **160 × 160** (`#3284` re-cut — was 80 × 100) with the command-bar `y` within ±1 px of the
      no-reply baseline (same seat size, no cross-spec comparison); `tauri_webview_screenshot`
      succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

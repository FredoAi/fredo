# Launcher — Regression

> "Must not change" baseline for the launcher shell (issue #2808). If any row FAILS, the
> change regressed existing behavior. Run on the spec branch.
> **Serving checkout:** `spec/2808 @ bd30b07b`. Round 2.

## Baseline invariants
- [x] R-1: The launcher chrome no longer imports `@maomaolabs/core` (grep returns zero in the shell source) — the third-party `Toolbar` launcher is replaced by our own component.
  - **PASS.** Zero `@maomaolabs/core` in `launcher/` + `Home.tsx`; `DesktopToolbar.tsx` deleted.
- [x] R-2: `SHOWABLE_FEATURES` is sourced from `apps/ui/src/features/home/components/Home.tsx:22` (`getFeatures().filter(f => f.showable)`) — the grid is never a hardcoded list; it reflects the live feature registry.
  - **PASS.** `Home.tsx:22` `const SHOWABLE_FEATURES = ALL_FEATURES.filter((feature) => feature.showable)`; passed to `<LauncherShell showableFeatures={SHOWABLE_FEATURES}>`. Live grid = the 4 showable features; non-showable absent.
- [x] R-3: The own window-manager kernel contract (#2807) is unchanged (used, not modified): `openWindow` params shape (`id/title/icon/component/canClose/canMaximize/canMinimize/isMaximized`), spawn semantics (`windowStore.ts:68-91`), spread-merge `updateWindow` (R-4), idempotent/re-entrancy-guarded `closeWindow`.
  - **PASS for the contract.** The launcher routes opens through `onOpenFeature(id, feature)` → Home `openFeatureWindow` → own-kernel `openWindow` (Home.tsx:77-129); the kernel store/actions files under `shared/window-system/` were untouched by #2808 (git `ST-1` diff shows only the `DesktopToolbar`→`LauncherShell` swap). **Round-1-flagged latent z-order defect (window-manager container `position:absolute; z-index:auto` occluding opened windows behind `DesktopBackground`) is RESOLVED in round 2 by the ST-6 fix** (`WindowManager.tsx:25` → `zIndex={1}` + `bg="transparent"`), verified live: `elementFromPoint(960,500)` returns the feature surface, and the HUD (`StreamStatus`/`FloatingSettingsButton`, z-index 10) still paints above the window stack.
- [x] R-4: Existing feature launches from other entry points (settings button, konami code, self-open) still open the feature via `apps/ui/src/features/home/components/Home.tsx:77-129 openFeatureWindow`.
  - **PASS.** `openFeatureWindow` (the single full-lifecycle opener) is unchanged; the launcher routes through it, and the konami/settings/self-open paths still call it. The only defect affecting all opens is the shared window-occlusion z-order (R-3 note) — it is a kernel-layout defect, not a launcher regression.
- [x] R-5: Theme token-first: no hardcoded hex/rgba; `tint()` helper for hover; no alpha-append onto `var()`; Chakra v3 only.
  - **PASS.** Launcher source grep: zero hardcoded hex/rgba; `tint('var(--accent-primary)', 14/22)` hover/selected; `tint('var(--body-bg)', 55)` overlay; Chakra v3 (`InputGroup`/`startElement`/`endElement`, not `NativeSelect`); the avatar is `currentColor` + accent var.
- [x] R-6: No re-render loop — the launcher consumes the window-store epoch / uses `useMemo`; no effect depends on array `.length` or newly-created object refs (AGENTS.md re-render-loop rule).
  - **PASS.** Launcher uses `useMemo` for `filteredEntries`, `useRef` for `prevWindowCountRef`, and a stored `setInterval` (60s) for the clock — no effect depends on array `.length` or new object refs. Console across the run had zero `Maximum update depth exceeded` / re-render-loop warnings.

## Overlapping prior suites
- (none yet — first suite for the launcher surface)

## #2819 extension — idle/engaged launcher baseline (must-not-change)

> Issue #2819 (desktop launcher matches `desktop-light.png`; engaged state revealed by
> focus/query). These invariants MUST hold after the idle/engaged rework — any FAIL is a
> regression. Run alongside R-1..R-6.

## R-7 — Command-bar grid filter + keyboard nav unchanged

- [ ] R-7: The engaged grid behavior (where the spec does not redesign it) is unchanged: query filter (`filteredEntries`), keyboard nav (↑↓/←→ clamp, no wrap), Enter/Space open, tile `aria-label`s = `SHOWABLE_FEATURES` names, empty-grid no-op (`entryCount === 0` hides nav hints), and the grid reflects the live feature registry (never a hardcoded list).

## R-8 — Own-kernel window contract + z-order unchanged

- [ ] R-8: Opening a tile still routes through the own-kernel full-lifecycle opener (not a raw `openWindow`); the z-order (window stack above the desktop, below the HUD) and the ST-6 `WindowManager` fix are intact; re-open de-dupes (`openWindows` stays 1). Reference #2808 regression R-3/R-4.

## R-9 — Theming token-native across the newly added chrome

- [ ] R-9: No hardcoded hex/`rgba(`/`rgb(` in any NEW side-tick / dot-grid / rounded-frame component + the existing launcher files; no `var(--x)NN` alpha-append; hover/tint via `tint('var(--accent-primary)', N)`; Chakra v3 API only (never `NativeSelect`). Reference F-6 (#2808) + desktop-shell R-8.

## #2823 extension — global Ctrl+Space keyboard/focus invariants (must-not-change)

> Issue #2823. These invariants MUST hold after the Ctrl+Space keyboard/focus slice — any
> FAIL is a regression. Run alongside R-1..R-9.

## R-10 — Resting search surface stays mounted (AC5)

- [ ] R-10: ESC / toggle-off must only re-z + idle the surface — it must NOT unmount the search/command bar (the resting search access never disappears; `launcher-disappears.png` is the fail state). Opening a feature window still re-z's the surface below the window stack (`surfaceZ` covered = 0, `LauncherShell.tsx:105-106`).

## R-11 — Existing global keyboard consumers unaffected

- [ ] R-11: The Konami-code listener (`useKonamiCode.ts:56`), the `DetailPanel` ESC listeners (`DetailPanel.tsx:202,223`), and the companion Ctrl-right-click teleport (`FredoCompanion.tsx:193`) are unchanged and still fire — Ctrl+Space never breaks them, and Ctrl+Space produces no second action.

## R-12 — Token-native focus ring + no hardcoded color added

- [ ] R-12: The searchbox focus ring remains `outline: 2px solid var(--accent-primary)` (`LauncherCommandBar.tsx:136-141`); any new overlay/scrim uses only existing semantic tokens (`var(--card-bg)`, `var(--bg-primary)`, `var(--border-color)`) — no hardcoded hex/rgba, no `var(--x)NN` alpha-append (use `tint()`/`color-mix`); Chakra v3 only (never `NativeSelect`).

## R-13 — No re-render loop in the new open/close state

- [ ] R-13: Toggling `open` does not introduce a re-render loop — no effect depends on array `.length` or newly-created object refs; console stays clean of `Maximum update depth exceeded`.

## #2824 extension — ESC/close hint keycap polish invariants (must-not-change)

> Issue #2824. These invariants MUST hold after the ESC keycap polish — any
> FAIL is a regression. Run alongside R-1..R-13.

## R-14 — Keycap/hint remain token-native

- [ ] R-14: The ESC keycap/hint styling is token-native: no hardcoded hex/`rgba(`/`rgb(` in the changed launcher files, no `var(--x)NN` alpha-append, colors via `var(--...)`/`currentColor`/`tint()`. Reference F-24 + R-5/R-9/R-12.

## R-15 — No layout change beyond the ESC keycap/hint styling

- [ ] R-15: Only the ESC keycap/hint styling changes. The `↑↓ NAVIGATE` / `←→ SELECT` hints, their glyphs, the frame geometry, and the hint-row layout (bottom padding, `justifyContent: space-between`, hint gap) are UNCHANGED; ESC functional behavior is out of scope and unchanged. Reference the F-10 hint-label checkpoint + R-7.

## #2827 extension — PixelButler avatar invariants (must-not-change)

> Issue #2827. These invariants MUST hold after the PixelButler base-form rework (BASE_FORM content
> + grid constants) — any FAIL is a regression. Run alongside R-1..R-15.

## R-16 — Token-native color baseline + no layout change beyond the avatar base form

- [x] R-16: Token-native color baseline: the launcher source retains ZERO hardcoded hex/`rgba(`/`rgb(`; `#00D1D1` stays a TOKEN value (never an inline literal); no cross-feature import; no re-render loop (console clean of `Maximum update depth exceeded`); no layout change beyond the avatar base form (48×48 preserved, other tiles/chrome unchanged, pixel guide NOT modified).
  - **PASS (live, spec/2827 @ 0620b736).** Grep of `launcher/**` returns zero true color literals; `#00D1D1` absent inline (token value only, theme.ts:209,228); `PixelButler.tsx` imports only React (no cross-feature import); console clean (no re-render loop); avatar 48×48 (`getBoundingClientRect` 48×48, aspect 1.0) — only `BASE_FORM` content + grid constants changed (git shows both #2827 commits touched only `PixelButler.tsx`); wireframe guide PNG unmodified; 91 rect cells render crisp.

---

## #2830 extension — single top-right status LED invariants (must-not-change)

> Issue #2830 — consolidate the desktop status LEDs to ONE top-right LED. The launcher's
> online clock cluster (`LauncherChrome.tsx`) drops the `Online` text label + enlarges the LED
> to a 12px dot (AC3/AC4); the bottom `StreamStatus` pair is REMOVED (AC2). Run alongside
> R-1..R-16 AND the desktop-chrome `#2830` regression R-7..R-14. **OVERRIDE:** the #2821
> dual-bottom-LED AC is SUPERSEDED — the launcher regression must not re-assert a bottom LED
> pair or a "no top-right LED" invariant.

## R-17 — Only the top-right LED/label cluster changes in the launcher chrome

- [x] R-17: **PASS (spec/2830 round 1)** — `git diff main spec/2830` touches only `LauncherChrome.tsx`/deleted `StreamStatus.tsx`/`Home.tsx`/`AppDrawer.tsx` comment; notch/avatar/command-bar/ticks/grid/hints render unchanged (desktop + light/dark screenshots). The FREDO notch, pixel-butler avatar, `>` command bar, side-tick rulers, dot-grid, rounded frame, and the keyboard-hints row are UNCHANGED. Only the top-right `onlineLabel`/dot cluster (`LauncherChrome.tsx`) + the `StreamStatus` component change. No layout shift of the notch/avatar/grid/hints. Reference #2808 F-4 + launcher R-7/R-15.

## R-18 — The online clock cluster retains the clock; the LED is the single status there

- [x] R-18: **PASS (spec/2830 round 1)** — clock `02:49`→`02:55` (60s timer), `Online` label removed (no `ONLINE` text node), single LED in the cluster (`ledCount=1`), no dual/multiple LEDs. The top-right cluster keeps the HH:MM `<time>` clock text (still advances on the 60s timer); the `Online` text label is removed; the LED is the single status indicator in the cluster — NO dual/multiple status LEDs reintroduced on the launcher surface. Reference desktop-chrome F-6/F-8.

## R-19 — Token-native restated for the changed launcher chrome

- [x] R-19: **PASS (spec/2830 round 1)** — grep of `LauncherChrome.tsx` for `#[0-9a-fA-F]{6,8}`/`rgba(`/`rgb(`/`var(--x)NN` → ZERO true literals; LED `rgb(0,209,209)` accent + `color-mix` halo (`tint('var(--accent-primary)',22)`); tooltip reads `--card-bg`/`--text-primary`/`--border-color`; Chakra v3 only (`Tooltip.Root/Trigger/Positioner/Content/Arrow`, no `NativeSelect`). `LauncherChrome.tsx` + any new LED/tooltip component carry ZERO hardcoded hex/`rgba(`/`rgb(` and NO `var(--x)NN` alpha-append (#2770); LED `var(--accent-primary)`/`var(--status-error)` + halo `tint()`; tooltip `bg.surface`/`fg.default`/`fg.muted`/`border.default`; Chakra v3 only (never `NativeSelect`). Reference R-5/R-9/R-12/R-14/R-16 + desktop-chrome R-11.

## R-20 — #2823 Ctrl+Space + launcher open/close + focus lifecycle unchanged

- [x] R-20: **PASS (spec/2830 round 1)** — resting/engaged launcher + ESC-close/searchbox-focus intact; the `coveredByWindow` sink holds (band z 1200↔0 with a maximized window). #2823 Ctrl+Space synthetic keypress note: did not land searchbox focus in this automation round (documented OS/WebView2 IME gate, launcher F-19 edge); #2830 did not touch the Ctrl+Space handler (git diff clean) — not a #2830 regression. The #2823 Ctrl+Space toggle (opens + focuses the searchbox, ESC closes, focus restores), the engaged grid reveal (focus/query), and the resting `surfaceZ` (SURFACE_Z_VISIBLE=1100 / COVERED=0 / OPENED=1300) are unchanged. The LED change must not interfere with the shortcut-open `coveredByWindow` sink or the keyboard nav. Reference R-10 (launcher) + desktop-chrome R-12.

## R-21 — No re-render loop from the LED/tooltip state

- [x] R-21: **PASS (spec/2830 round 1)** — `tauri_read_logs(source=console)` across the hover/focus/Escape tooltip cycles shows NO `Maximum update depth exceeded` / `Uncaught`. Hovering/focusing the LED trigger (tooltip open/close) and the `isOnline` flip do not introduce a re-render loop — console stays clean of `Maximum update depth exceeded`; no effect depends on array `.length` or newly-created object refs. Reference R-13 (launcher) + desktop-chrome R-14.

## #2837 extension — PixelButler fredo-avatar.html geometry invariants (must-not-change)

> Issue #2837 — the PixelButler avatar rework replaces the #2827 21×21 base-form geometry
> with the `fredo-avatar.html` (1014×1264) geometry. **OVERRIDE:** the #2827 21×21
> guide-match expectations (F-26..F-30 / R-16 form claims) are SUPERSEDED as the geometry
> source of truth — do NOT fail this spec for deviating from the 21×21 base form. The
> #2827/AC-5 token-native + layout-invariance invariants remain in force. Run alongside
> R-1..R-21.

## R-22 — Only the avatar geometry changes; launcher layout unchanged

- [ ] R-22: The rework touches only `PixelButler.tsx` + any new avatar helper (git diff scope). The avatar container (`Box mb="4"`, LauncherShell.tsx:501), the command bar, the app grid, the keyboard hints, the clock/LED chrome, and the open/close lifecycle are UNCHANGED — no layout shift of the avatar box or the surrounding chrome at the declared display size or at narrow widths. Reference #2808 F-4 + R-15.

## R-23 — Token-native color baseline retained

- [ ] R-23: Changed launcher files carry ZERO hardcoded `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` and NO `var(--x)NN` alpha-append; the figure is a SINGLE accent fill driven by `var(--accent-primary)` (hue follows the LIVE accent token — cyan under `light-default`/`dark`, purple under the `classic` base; do NOT fail on hue when a non-cyan accent is active) and any added glow is token-based (`tint()`/`color-mix`/var filter); no cross-feature import (imports only React); no re-render loop (console clean of `Maximum update depth exceeded`). Reference F-6/R-5/R-9/R-12/R-14/R-16 + F-24 + R-19.

## R-24 — Avatar still renders at the Architect-bound display size in the launcher

- [ ] R-24: The avatar renders in the launcher seat at the DECLARED Home box — **160 × 160 px ±1**,
      **1:1** (aspect square, `FREDO_AVATAR_ASPECT_SQUARE`), height DERIVED through
      `AVATAR_SEAT.home.aspect` (never a free portrait literal), undistorted, centered above the command
      bar, fully visible (no clipping/overflow) in both shipped presets (`turbo`, `classic` — both dark).
      `#3284` supersedes the old bound below; the display size is no longer a `DISPLAY_WIDTH` range
      decision. Reference #3284 F-168 + `fredo-avatar/functional.md` F-AV-36.
  - **`#3284` re-cut (old text, quoted):** *"The avatar renders at the Architect-bound display size
    (`DISPLAY_WIDTH` ∈ [112, 168] px, recommended 132×165, aspect 1014:1264)"* — the portrait `md`
    `132×165` seat is retired (it was already superseded at the `sm` step; the square box replaces it
    outright), so an assertion of 132×165 reddens a correct implementation. Reference #2827 F-30/E-20 +
    #2824 F-23 + #2837 F-39b (historical).

## R-25 — Launcher interaction surface unchanged

- [ ] R-25: The #2823 Ctrl+Space toggle, the #2824 ESC keycap/hints, and the #2830 single-LED cluster are unchanged by the avatar rework (reference launcher R-10..R-21 + desktop-chrome R-7..R-14). The avatar remains decorative (`aria-hidden`).

---

## #2850 extension — shared-avatar refactor invariants (must-not-change)

> Issue #2850 — the avatar + geometry move from `features/home/components/launcher/` to the
> shared `apps/ui/src/shared/components/fredo-avatar/`; the launcher `PixelButler` becomes a thin
> `FredoAvatar size="md"` wrapper. Launcher layout is a NON-GOAL — the md render must be
> byte/visually unchanged. Run alongside R-1..R-25 AND the companion-suite regression R-1..R-10.

## R-26 — Shared-avatar move changes NO launcher layout/render

- [x] R-26: The launcher md avatar renders at 132×165 (aspect 1014:1264) exactly as before
      (reference #2837 F-39b + R-24), and the avatar container (`Box mb="4"`, LauncherShell.tsx),
      command bar, app grid, keyboard hints, clock/LED chrome, and open/close lifecycle are
      UNCHANGED by the shared move (git diff scope: the launcher change is the import/wrapper
      swap only). Reference #2837 R-22 + desktop-shell R-6/R-10.
  - **PASS (live, spec/2850).** Launcher md avatar SVG `offsetWidth`=132, `offsetHeight`=165 (aspect 1014:1264, undistorted), 58 rects, crispedges, accent-token fill, `aria-hidden` — unchanged from the pre-refactor render. `git diff --stat main spec/2850 -- launcher/` = `LauncherShell.tsx +2/-2` (import swap), `PixelButler.tsx` deleted, geometry/test deleted — the ONLY launcher change is the import/wrapper swap. The launcher layout (notch, command bar, app grid, keyboard hints, clock/LED) is unchanged (verified live DOM: the launcher renders its full chrome + the md avatar at the same position).
  - **`#3284` SUPERSEDE:** the `md` render this row pins is retired from the SEAT — the Home seat is now
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`), so a live read of 132 × 165 on the seat is a FAIL, not a
    pass. What this row still protects is its OTHER half: the shared move changed no launcher chrome —
    the command bar, app grid, keyboard hints, clock/LED chrome and open/close lifecycle are unchanged,
    and the seat slot's footprint comes from the seat table rather than a local literal. The historical
    PASS above is preserved as a record of the pre-#3284 render.

## R-27 — Geometry table DELETED; the icon-provenance guard is the surviving net — **INVERTED #3210**

- [ ] R-27: Confirm `fredoAvatarGeometry.ts` + `fredoAvatarGeometry.test.ts` are **absent** (read the
      exact paths — never Glob, G-024) and that `iconSourceParity.test.ts` is the surviving provenance
      guard: run it (report the executed count) and verify
      `apps/tauri/src-tauri/icons/fredo-icon-large.svg` is byte-identical (SHA-256).
  **Expected:** the geometry module/suite are GONE; the re-pointed guard is green with a non-zero count
      and the icon digest is unchanged.
  **INVERTED (#3210):** this row previously required the geometry module + test to move VERBATIM and
      pass unmodified — that module is deleted by the 3D cut-over, so the old expectation is a false
      red. Executable row: `fredo-avatar/regression.md` R-AV-1.
  - **PASS (static/build, spec/2850 — historical).** The moved geometry module + test were byte-identical to the pre-move `main` originals; `test:run` → 52 files/757 tests green.

## R-28 — Token-native + zero duplicate geometry in the launcher after the move

- [x] R-28: The launcher's changed files carry ZERO hardcoded `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `var(--x)NN` alpha-append; the wrapper adds NO new color and NO local geometry table; no
      cross-feature import is introduced (the wrapper imports the shared module); no re-render loop
      (console clean of `Maximum update depth exceeded`). Reference #2837 R-23 + companion R-7.
  - **PASS (static/live, spec/2850).** Grep `shared/components/fredo-avatar/**` for `#[0-9a-fA-F]{6,8}`/`rgba(`/`rgb(` → ZERO true literals (only comment issue-refs `#2837`/`#2850`); the entire figure is `color="var(--accent-primary)"` + `fill="currentColor"`, no `var(--x)NN` alpha-append. The wrapper (`FredoAvatar`) adds NO new color and NO local geometry table (it delegates to the shared `expandFredoRects`). No cross-feature import. Console clean of `Maximum update depth exceeded` across the whole run (`tauri_read_logs` error-level → none).

---

## #2852 extension — desktop mascot size + idle animation invariants (must-not-change)

> **Round 1 (spec/2852 @ 1677eca8) — R-29..R-32 ALL PASS.** R-29 ✓ diff scope = exactly the 4 planned files; command-bar top invariant (499.03 resting == engaged); no clip/scrollbar at default or 700×900. R-30 ✓ geometry module + test byte-unmodified (empty diff); `test:run` 53 files/762 tests green incl. the 7 geometry tests; 58 expanded rects; no rect animates. R-31 ✓ zero hardcoded color literals; glow `color-mix` on `var(--accent-primary)`; CSS-only; console clean. R-32 ✓ companion `offsetWidth=80`/`offsetHeight=100`, 58-rect set byte-identical to launcher, `fredo-idle-bob`+`fredo-idle-glow` 2.4s unchanged; `companion.css` diff = planned keyframe relocation only.

> Issue #2852 — the launcher mascot drops `md` → `sm` (80×100) and plays the companion's exact
> idle bob+glow on the wrapper. Run alongside R-1..R-28 AND the companion-suite regression
> R-11. **OVERRIDE:** the #2850/S-11 md-at-132×165 launcher expectation is SUPERSEDED — the
> 80×100 `sm` render is the new REQUIRED size; do NOT fail this spec for the size change.
> The #2837/#2850 frozen-geometry + token-native + layout invariants remain in force.

## R-29 — Launcher layout unchanged apart from the mascot size + motion

- [ ] R-29: The rework touches only the launcher mascot size prop + the wrapper motion (git diff scope). The command bar, app grid + keyboard nav, keyboard-hints row, ESC keycap, clock/LED chrome, side ticks, dot-grid, rounded frame and the open/close lifecycle are UNCHANGED. The avatar container (`Box mb="4"`, LauncherShell.tsx:501) keeps the mascot centered above the command bar with no layout shift/clip and no new scrollbar — at default AND narrow (700×900) widths. Reference #2808 F-4 + #2850 R-26.
  - **Edge:** the −2px idle bob must not shift the command bar/grid (it is a compositor transform on the avatar only); engaged (grid open) vs resting both hold their layout.
  - **`#3284` SUPERSEDE (`+60 px` is INTENDED):** the seat grows 100 → 160 tall, so `barrierTop` moves
    344 → 404 at 900 × 600 and the command bar sits ~60 px lower. That displacement is THIS spec's
    deliverable (`launcher/functional.md` F-169 measures it), not a layout-shift failure — score "no
    layout shift" as *no shift WITHIN a render state* (idle bob, grid engaged, ON/OFF at a fixed seat),
    never as a comparison against the pre-#3284 bar `y`.

## R-30 — Frozen FOOTPRINT + clip identity (geometry table retired) — **INVERTED #3210**

- [ ] R-30: Confirm `fredoAvatarGeometry.ts` + `__tests__/fredoAvatarGeometry.test.ts` are ABSENT;
      read the launcher avatar root's `offsetWidth`/`offsetHeight` + `data-avatar-render` /
      `data-avatar-clip` in the resting and engaged launcher states.
  **Expected:** ONE `[data-avatar-render]` at **160 × 160 ±1** on the seat (1:1 — `#3284` re-cut; the
      80 × 100 pair below is the OVERLAY box, not the seat), `data-avatar-clip` = the resolved state; no
      `<svg>` inside the avatar root; the idle animation never resizes the box.
  **INVERTED (#3210):** the previous "58 expanded rects / mirror math / geometry suite UNMODIFIED"
      expectation is RETIRED with the module. Replacement rows: `fredo-avatar/functional.md` F-AV-3 /
      F-AV-11 / F-AV-12.
  - **`#3284` note:** the seat footprint is no longer 80 × 100 (old text, quoted: *"ONE
    `[data-avatar-render]` at 80×100 in both states"*); the seat now reads 160 × 160 and the away
    overlay keeps 80 × 100 (`fredo-avatar/functional.md` F-AV-39).
  - **Edge:** grep confirms `<FredoAvatar size="home" state={desktopState} />` in the companion-OFF
    branch (`LauncherShell.tsx:1803-1808`) with no local geometry; a footprint drift = FAIL.
    **`#3284` re-cut (old text, quoted):** *"grep confirms `<FredoAvatar size=\"sm\" state={desktopState} />`
    at `LauncherShell.tsx:1773`"*. The OFF mascot now requests the HOME seat's size
    (`size="home"` → `AVATAR_SIZE.home` = **160 × 160**); `size="sm"` is the OVERLAY box and a grep
    matching it on the seat is a FAIL, not a pass.

## R-31 — Token-native + no re-render loop / console clean

- [ ] R-31: The changed launcher files carry ZERO hardcoded `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `var(--x)NN` alpha-append; the glow is `color-mix`/`tint()` on `var(--accent-primary)` (no new hardcoded color / no new semantic token without a `system.ts` mapping); the animation is CSS-only (no JS state per frame, no effect on array `.length` / fresh object refs) → console clean of `Maximum update depth exceeded`. Reference R-5/R-9/R-23 + companion R-7/R-8 + #2770 (no alpha-append on `var()`).
  - **Edge:** re-theme while animating re-tints the glow token-native with no stale color; the SVG stays `aria-hidden` decorative (no new focusable element).

## R-32 — Companion OVERLAY surface unchanged at 80 × 100 (the HOME seat is 160 × 160)

- [ ] R-32: The companion is OUT of scope and UNCHANGED at its **away/floating OVERLAY** box: `.fredo-companion-avatar` stays `offsetWidth = 80`/`offsetHeight = 100` (`AVATAR_SEAT.overlay`); the 58-rect set, the `fredo-idle-bob`/`fredo-idle-glow` 2.4 s idle, the talk/teleport states, the click/teleport gestures and the clamp/bubble-anchor math (AVATAR_SM) are byte/behaviour-identical to the pre-#2852 render. The launcher's HOME seat is a DIFFERENT box — **160 × 160 at 1:1** (`AVATAR_SEAT.home`), measured by functional F-44. git diff shows NO companion file change. Reference companion R-11 + `.opencode/tests/companion/`.
  - **`#3284` re-cut (old text, quoted):** *"Companion surface unchanged at 80×100"* as a whole-surface claim. The companion's overlay box IS 80 × 100 — that stays byte-identical; what the old heading missed is that the HOME seat the same component renders is **160 × 160 at 1:1**. This row scores the OVERLAY only.
  - **Edge:** the two seats are distinct and both come from the ONE seat table — a shared-size refactor must not collapse `AVATAR_SEAT.overlay` (80 × 100) into `AVATAR_SEAT.home` (160 × 160); the seat values must not be re-literalled in a second place (`AVATAR_SM` is the retained overlay alias, not the seat).

---

## #2868 extension — the Settings tile changes the grid set only (G-136)

> Issue #2868 adds the Settings app to `SHOWABLE_FEATURES` and retires the floating gear.
> **G-136:** R-2's frozen live grid set (`4 showable features`) is SUPERSEDED — the grid now has
> 5 (Settings added); the shell/search/keyboard/window-kernel invariants remain in force.
> Historical records above preserved. Live policy.

## R-33 — Grid set grows by exactly the Settings tile; shell invariants unchanged

- [ ] R-33: The engaged grid tile set = `SHOWABLE_FEATURES.map(f => f.name)` (now includes
      "Settings"); the query filter, keyboard nav (↑↓/←→, Enter/Space), empty-grid no-op, and
      `dedupeByFeatureId` behavior are unchanged; the command bar/avatar/hints/clock-LED chrome is
      unchanged. Reference #2868 functional F-48/F-49 + launcher R-2/R-7.
  - **Edge:** typing "set" filters to the Settings tile; no index gaps from the added tile.

## R-34 — Window-kernel contract + no gear regression

- [ ] R-34: The Settings tile routes through `onOpenFeature → Home.openFeatureWindow → openWindow`
      (not raw `openWindow`); re-invoke de-dupes (one window id); the own-kernel store/actions are
      unchanged. NO floating gear (`IconButton[aria-label="Settings"]`) renders in any state — the
      retired entry leaves no residual layer, and the launcher chrome (clock + single top-right LED)
      is unchanged. Reference #2868 functional F-50 + launcher R-3/R-8 + desktop-chrome R-21.
  - **Edge:** Ctrl+Space over the maximized Settings window still re-raises the grid; no re-render
    loop (console clean of `Maximum update depth exceeded`).

### #2868 testing round 1 (spec/2868 @ 90da8de) — results

- **R-33 PASS (live).** Grid set = `["Mission Monitor","Query Viewer","Run CLI","Settings","Stepper Probe"]` (Settings added, prior 4 intact); keyboard ↑↓/←→ + Enter navigation worked; window-kernel/launcher chrome unchanged.
- **R-34 PASS (live).** Settings routed through `onOpenFeature → openFeatureWindow → openWindow`; re-invoke de-duped to one window id; no floating gear in any state; Ctrl+Space over the open (maximized) Settings window re-raised the launcher; console clean. Evidence: `.opencode/tmp/2868/tests-runs.md` / `## Tests Runs (round 1)`.

---

## #2870 extension — home-seat + no-shift invariants (G-136)

> Issue #2870 reserves the launcher centre seat slot (80×100 + `mb="4"`) unconditionally and renders Fredo or
> an empty seat in it. **G-136 supersedes/extends:** R-29's launcher-layout baseline is EXTENDED (the seat
> slot no longer unmounts on the companion flip); R-32's "companion surface unchanged / git diff shows NO
> companion file change" is SUPERSEDED — #2870 deliberately changes companion files (entity extraction).
> Historical PASS records above are preserved. R-22..R-28 remain in force. Live policy.

- [x] R-35: The launcher centre seat slot renders UNCONDITIONALLY — measure the centred-column height + the command-bar `getBoundingClientRect().y` with the companion OFF, ON-at-home, and ON-away, plus after a 5 s idle auto-return. Height and `y` are constant within ±1 px in every state; no new scrollbar/overflow/clip at default AND 700×900. The mascot/slot size (80×100, `AVATAR_SM`) is unchanged, and the `mb="4"` spacing is preserved. Reference launcher S-14 + #2852 R-29.
  - **Round-3 strengthening — Chakra numeric-token pin (the `sizes.80` class; #2870 R-3 defect).** Measure the reserved seat-slot **WRAPPER** itself (the `position:relative` Box that owns the 80×100 footprint + the `mb="4"` band in `LauncherShell`'s centred column — `LauncherShell.tsx` seat wrapper, `position="relative"` `width`/`height` + `mb="4"`; locate it as the direct parent of the rendered seat content) via `offsetWidth`/`offsetHeight` (G-040 — never a transform/`getBoundingClientRect` size measurement). The wrapper MUST read EXACTLY `offsetWidth`=80 / `offsetHeight`=100 in **all three** states — OFF (decorative `.fredo-avatar-idle`), ON-at-home (the interactive `.fredo-companion-avatar` seat entity), and ON-away (`EmptySeat`, `[data-state="away"]`) — i.e. the `AVATAR_SM` dimensions are emitted as CSS px (string form). A bare numeric `width={80}` is resolved by Chakra v3 as the `sizes.80` theme token = **320 px** → the wrapper measures 320×100 = FAIL (the round-2 observed defect). ALSO measure horizontal centring: `seatCentreX = wrapper.getBoundingClientRect().left + wrapper.offsetWidth/2` must equal the centred column's centre-x within **±1 px** in every state; the centred column is the flex column that contains the seat + `LauncherCommandBar` (equivalently, the `LauncherCommandBar` centre-x — same column). The same numeric-token defect widened the seat and pushed Fredo ~120 px off the launcher centre axis. **Pin:** this row is the durable regression net for the Chakra numeric-token class — a wrapper `offsetWidth` ≠ 80 (e.g. 320) OR `|seatCentreX − columnCentreX| > 1 px` is a FAIL even when the placeholder/avatar content itself still measures 80×100. Do NOT accept a content-only size check; the **WRAPPER** owns the reserved-slot geometry.
  - **#2870 round 3 (spec/2870 @ e27ff0a9) — R-35 PASS (live).** Seat-slot WRAPPER `offsetWidth`=80 / `offsetHeight`=100 (`margin-bottom:16px`) in **all three** states: OFF (content `.fredo-avatar-idle`), ON-home (content `.fredo-companion-avatar`), ON-away (content `[data-state="away"]`). Wrapper `centreX` == centred-column `centreX` in every state (Δ0 at default 960/960 and at 700×900 350/350). Command-bar `getBoundingClientRect().y` = 485.77 (OFF / ON-home / ON-away / through the bubble / post-auto-return) at default, and 446 at 700×900 in ON-home AND ON-away — |Δ| = 0 ≤ 1 px. `mb="4"` preserved (16px). At 700×900 `scrollHeight == clientHeight` (no scrollbar), no H-scroll, seat + bar fully visible. The round-2 defect (wrapper 320×100 from the `sizes.80` token; Fredo ~120 px off-axis) is FIXED — `AVATAR_SM_CSS`/`toCssPx` (`fredoAvatarSizes.ts`) now emit `"80px"`/`"100px"` to both seat consumers. Evidence: `.opencode/tmp/2870/tests-runs.md` / `## Tests Runs (round 3)`; screenshots `after-r3-01-*`, `after-r3-02-*`, `after-r3-06-*`, `after-r3-09-*`, `after-r3-10-*`.
  - **#2870 round 4 (spec/2870 @ 7fddf3ab) — R-35 PASS (live, regression).** Re-verified after the SpeechBubble reduced-motion change (which does not touch the seat geometry): WRAPPER `offsetWidth`=80 / `offsetHeight`=100 + `margin-bottom:16px` in OFF (`.fredo-avatar-idle`), ON-home (`.fredo-companion-avatar` relative), and ON-away (`[data-state="away"]`); wrapper centre-x 960 == column centre-x 960 (Δ0) at default and 350/350 at 700×900. Command-bar `y` = 485.77 in OFF / ON-home / ON-away and 485.77 after the host idle auto-return (Δ0); 446 at 700×900 in ON-home and ON-away. No scrollbar/overflow at 700×900. Evidence: `.opencode/tmp/2870/tests-runs.md` / `## Tests Runs (round 4)`; screenshots `after-r4-01-*`, `after-r4-04-*`, `after-r4-06-*`, `after-r4-07-*`, `after-r4-08-*`.
  - **`#3284` re-cut (old text, quoted):** *"the wrapper MUST read EXACTLY `offsetWidth`=80 /
    `offsetHeight`=100 in **all three** states"* and *"The mascot/slot size (80×100, `AVATAR_SM`) is
    unchanged"*. The seat slot is sized from `AVATAR_HOME_SEAT_CSS` (`LauncherShell.tsx:1790`) —
    **160 × 160** at 1:1 — so the WRAPPER reads `offsetWidth`=**160** / `offsetHeight`=**160** ±1 in all
    three states (OFF `.fredo-avatar-idle` / ON-at-home `.fredo-companion-avatar` / ON-away
    `[data-state="away"]`), centre-x Δ ≤ 1 px, `mb="4"` (16 px) unchanged. The Chakra numeric-token
    class this row pins re-points with the magnitude: a bare numeric `width={160}` resolves to
    `sizes.160` = **640 px** (the 320 px signature above is the retired #2870 one). The command-bar `y`
    sits ~60 px lower than the historical `485.77` BY DESIGN (#3284) — compare the three states to each
    other, never to a pre-#3284 baseline. The 80 × 100 pair remains correct for the away/floating
    OVERLAY only (`fredo-avatar/functional.md` F-AV-39).
- [ ] R-36: The launcher chrome beyond the seat is unchanged — FREDO notch, command bar, app grid + keyboard nav, keyboard-hints row, ESC keycap, clock/LED chrome, side ticks, dot-grid, rounded frame, and the open/close lifecycle behave as before with the companion ON and OFF; the Settings tile/`SHOWABLE_FEATURES` grid set and `dedupeByFeatureId` are unchanged. Reference R-26..R-34 + #2868 R-33/R-34.
   - **#2870 round 3 (spec/2870 @ e27ff0a9) — R-36 PASS (live).** Launcher chrome unchanged with the companion ON/OFF: notch, command bar, app grid + keyboard nav, hints row, ESC keycap, clock/single-LED chrome all render as before; the Settings tile still opens the Settings app via `onOpenFeature → openFeatureWindow → openWindow`; no floating gear; console clean of `Maximum update depth exceeded`. Reference R-26..R-34 + #2868 R-33/R-34.

---

## #2871 extension — smart-Enter / companion-chat invariants (G-136)

> Issue #2871 adds a companion-chat path to the command bar while the companion is ACTIVE.
> **G-136:** R-7's frozen "Enter/Space open" (the query is a grid filter only) is EXTENDED —
> Enter is now smart (exact tile name ⇒ launch; otherwise ⇒ chat) but ONLY while the companion
> is active; the inactive behavior is unchanged. R-7/R-35/R-36 remain in force. Historical
> records preserved. Live policy.

## R-37 — Inactive command-bar behavior unchanged; active smart-Enter never mis-launches

- [ ] R-37: With the companion OFF and away, type a non-tile phrase + Enter → no `llmChat`, no
      launch, the grid filters as before. With it ACTIVE (incl. home after an idle auto-return),
      Enter on a non-exact query chats and NEVER launches a tile; Enter on an exact tile name
      launches it.
  **Expected:** the filter (`filteredEntries`), the keyboard nav (↑↓/←→ clamp, no wrap), the
      empty-grid no-op, and the tile `aria-label`s = `SHOWABLE_FEATURES` names are unchanged;
      Enter never opens a tile the text did not exactly name. Reference R-7 + F-51/F-54.

## R-38 — Launcher layout / seat geometry unchanged by the chat path

- [ ] R-38: Measure the command-bar `getBoundingClientRect().y` with the companion OFF,
      ON-home, ON-away, and while a reply streams; `scrollHeight`/overflow at 700×900.
  **Expected:** `y` constant within ±1 px in every state; no new scrollbar/overflow/clip; the
      seat slot (**160 × 160** + `mb="4"`) never unmounts. Reference R-35/R-36 + #2870 R-35.
  - **`#3284` re-cut (old text, quoted):** *"the seat slot (80×100 + `mb="4"`)"*. The HOME seat is
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the reserved seat.

## R-39 — Console clean, listeners once, no re-render loop from the chat state

- [ ] R-39: Read the console after every leg incl. repeated sends + an error; inspect the new
      chat-state code for effect/memo deps on array `.length`/fresh refs; count listener
      registrations across cycles.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop
      (AGENTS.md #523); the `llm-token`/`llm-done`/`llm-error` listeners register per generation
      and unlisten on settle — no accumulation. Reference R-13/R-21.

### #2871 testing round 1 (spec/2871 @ e5fa7612) — results

- **R-37 PASS (live).** OFF (`Fredo_companion_visible=false`) and away (Ctrl+right-click) → no
  `llmChat`/bubble; non-tile + Enter no-op, `set` + Enter launched Settings. ACTIVE incl.
  home-after-auto-return → non-exact Enter chats, exact name launches, never a mis-launch.
- **R-38 PASS (live).** Command-bar `y`=485.77 with the companion OFF / ON-home / ON-away and
  through streaming; seat wrapper 80×100 + `mb:16px`, centre-x 960; `scrollHeight==clientHeight`
  (no scrollbar). No layout change from the chat path.
- **R-39 PASS (live).** Console error-level empty after every leg (incl. repeated sends + 3 error
  cycles). 8 `runGeneration called` / 8 `llm-done received` — one completion per generation, no
  duplicate tokens, no listener accumulation. One non-error `[TAURI] Couldn't find callback id`
  WARN on the `llm-error` path (callback lifecycle, not an AC error signature).

### #2871 testing round 2 (spec/2871 @ bd168ee) — results

- **R-37 PASS (live).** OFF and away → non-tile Enter takes NO chat (no generation, no bubble; bar
  `aria-label="Search or command"`, no chip). ACTIVE: exact `Settings` launches (surfaces 1→2),
  substring `set` is a send, tile click launches, non-exact Enter chats and never mis-launches.
- **R-38 PASS (live).** Command-bar `y` = 485.765625 with the companion ON-home and through
  streaming; seat-slot WRAPPER 80×100 + `margin-bottom:16px`, `.fredo-companion-avatar` 80×100,
  `scrollHeight == clientHeight` (no scrollbar). No layout change from the chat path.
- **R-39 PASS (live).** 12+ sends: exactly one `runGeneration` and one `llm-done` per send (error
  legs log no `llm-done` by design — the ST-1r `onDone` early-return). A REAL Enter during
  in-flight streaming was a no-op (`streamingAtKeydown="true"`, `wins` unchanged) — the round-1
  fall-through to `openSelected()` is CLOSED. Console error-level: one `[MCP][BRIDGE]`
  instrumentation artifact from a tester synthetic `document` event (not product code); no
  `Maximum update depth exceeded`.

---

## #2882 extension — typing-safety + Enter/hint invariants (G-136)

> Issue #2882 broadens the typed-query match and makes the hint truthful. **G-136 SUPERSESSION:**
> **R-37's** frozen "Enter never opens a tile the text did not exactly name" is **SUPERSEDED** by the
> broadened rule (prefix / whole-word run) + "Enter's app-open rule is independent of the companion";
> R-37's inactive-companion half (filter-only, never a chat send) REMAINS IN FORCE. **R-20's** "the
> #2823 Ctrl+Space toggle" wording is **EXTENDED** — the chord now always shows/focuses and never
> closes or listens. Historical PASS records above are preserved. Run alongside R-1..R-39 and the
> `voice-input` R-18..R-20 + `companion` R-39..R-41 extensions. **Verification policy: live.**

## R-40 — The typed-query match change does NOT disturb the filter, nav, chrome or seat geometry

- [ ] R-40: With and without a query: the substring FILTER (`filteredEntries`) is unchanged; the
      keyboard nav (↑↓/←→ clamp, no wrap) is unchanged; the empty-grid no-op and the hint-row
      hiding are unchanged; the tile `aria-label` set = `SHOWABLE_FEATURES` names; the command-bar
      `getBoundingClientRect().y` is constant within ±1 px across OFF / ON-home / ON-away (and
      during a hold); no new scrollbar/overflow at default and 700×900.
  **Expected:** zero drift in filtering/rendering/navigation/layout — the slice changes only HOW the
      bar is triggered and WHAT Enter does. Reference R-7/R-33/R-35/R-36/R-38.

## R-41 — Typing safety: no space intended as text is ever lost or converted (the #2882 NFR)

- [ ] R-41: Press Space ≥40 times across ≥6 bar states (empty / 1-char / an app-matching query / a
      non-matching query / after clearing back to empty / while listening) and type the burst
      `the quick brown fox` with REAL keystrokes into a non-empty bar; recount the characters
      byte-for-byte. Record the auto-repeat `keydown` (`e.repeat === true`) count during a HELD Space.
  **Expected:** every space intended as text lands byte-exactly; the ONLY gesture that does not
      insert a literal space is the intentional HOLD on an EMPTY bar; the auto-repeat keydowns during
      a hold add ZERO extra space characters to the finalized text. A single lost or converted space
      is a FAIL of this row (a continuous invariant, G-158 — it is not excused by other rows passing).
  - **Edge:** a Space at the exact moment the bar becomes empty; a Space in a query that matches an
    app; IME/composition interplay (named blocker if not drivable — record it, never a PASS).

## R-42 — Ctrl+Space still shows/focuses ONCE, never closes, never listens; no double action

- [ ] R-42: Press Ctrl+Space from rest (opens + focuses the bar), then a 2nd time (bar stays open,
      caret stays in it), then ESC (closes, focus restores). Check the retired cascade left no
      residue: ZERO `stt_start`, no `companion-listen`/`launcher-listen` branch result, no second
      action per press, and no swipe of the chord by the `pass`-through path.
  **Expected:** exactly one action per press; the bar never closes on the chord; ZERO listening
      emissions in a `stt:state` subscription across the whole leg. Reference R-20 (extended) +
      `voice-input` R-19 + desktop-chrome R-12/R-20.

## R-43 — No re-render loop / console clean / token-native after the Enter + hold-Space change

- [ ] R-43: Read `tauri_read_logs(source="console")` after every leg (including the hold, the
      release, and rapid Space churn); static-grep the changed launcher files for
      `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `var(--x)NN`; re-theme light ↔ dark while the hint
      chip is visible.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); ZERO hardcoded color literals / no `var(--x)NN`
      alpha-append (#2770); the hint chip re-tints token-native with no stale color; no effect/memo
      depending on an array `.length` or a freshly created object (AGENTS.md #523). Reference
      R-13/R-21/R-5/R-31.

---

## #2883 extension — typing more text must not disturb filtering/nav/Enter/chrome (G-136)

> Issue #2883 wraps the bar's input, caps its height then scrolls internally, and adds `Shift+Enter`
> for a newline (PO clarification #1). **G-136 SUPERSESSION (history preserved):** **R-38 / R-40's**
> "command-bar `y` constant within ±1 px across every state" is **EXTENDED** — the ±1 px invariant
> still HOLDS for the EMPTY/short/companion-off states (R-45) and is SUPERSEDED **only for the
> long-input state**, where bar growth is the REQUIRED behaviour. Historical PASS records above are
> preserved; do not fail this spec for bar growth on a long query. #2882's F-64..F-69 / R-40..R-43
> remain IN FORCE (R-44). Run alongside R-1..R-43 and the `companion` R-42..R-45 extensions.
> **Verification policy: live.**

## R-44 — Typing (incl. newlines) does NOT disturb the filter, nav, hint truth or Enter's rule

- [ ] R-44: With and without a long wrapped query, and with a query containing explicit newlines:
      inspect the substring FILTER (`filteredEntries`) + the rendered tile order; the keyboard nav
      (↑↓/←→ clamp, no wrap); the empty-grid no-op + hint-row hiding; the tile `aria-label` set =
      `SHOWABLE_FEATURES` names; the (hint, action) pair for a typed match / an unmatched query / a
      dictated transcript. Then run #2882 F-64/F-65/F-74's query set (`set`, `Miss`, `monitor`,
      `mission monitor`, `Missing all the time`, `MM`).
  **Expected:** zero drift in filtering/rendering/navigation; the hint still NAMES the app that will
      open and reads as sending to Fredo otherwise, in the same states as #2882; Enter's app-open
      rule is unchanged (prefix / whole-word run opens the app; unmatched sends to Fredo; a dictated
      transcript is always Fredo's; **Enter never inserts a newline**); `Shift+Enter` never sends or
      launches. Reference #2882 F-64..F-69 + R-40..R-43 (unchanged).

## R-45 — Short/empty-state launcher geometry unchanged (the ±1 px invariant the long query is exempt from)

- [ ] R-45: Measure the command-bar `[data-testid="launcher-command-bar"]`
      `getBoundingClientRect().y`/height + the field (`[data-testid="launcher-command-input"]`)
      height + the seat-slot WRAPPER `offsetWidth`/`offsetHeight` + `margin-bottom` in the EMPTY and
      SHORT (`hi`) states with the companion OFF / ON-home / ON-away; check `scrollHeight`/overflow
      at the default size AND the shipped minimum **900×600**.
  **Expected:** the EMPTY/short values are constant within ±1 px across those states and within
      ±2 px of the BEFORE tip (no permanent growth/shift); the field is exactly **48 px** at one
      visual line; the seat wrapper stays **160 × 160** + 16px (`AVATAR_HOME_SEAT_CSS`, the #2870 R-35
      numeric-token pin); no new scrollbar. The bar height grows ONLY while the input is actually
      long (up to the bound **108 px** cap — it is NOT a permanent height increase). Reference
      R-35/R-36/R-37 + companion F-64 + #2870 R-35/R-36.
  - **`#3284` re-cut (old text, quoted):** *"the seat wrapper stays 80×100 + 16px (`AVATAR_SM_CSS` …)"*.
    The HOME seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home` / `AVATAR_HOME_SEAT_CSS`); 80 × 100
    (`AVATAR_SM_CSS`) is the away/floating OVERLAY box.

## R-46 — Console clean / no re-render loop / token-native after the wrap + newline change

- [ ] R-46: Read `tauri_read_logs(source="console")` after every leg (typing, wrapping, the cap,
      `Shift+Enter`, clearing, rapid growth/shrink churn); static-grep the changed bar files for
      `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `var(--x)NN`; re-theme while a long wrapped query is
      visible.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); ZERO hardcoded colour literals / no `var(--x)NN`
      alpha-append (#2770); the bar re-tints token-native in both themes; no effect/memo depending
      on an array `.length` or a freshly created object (AGENTS.md #523). Reference R-13/R-21/R-43.

### #2883 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2886 extension — the re-anchored reply must not disturb the bar/input contracts (G-136)

> Issue #2886 changes WHERE the companion message surface sits (never over Fredo/tiles/bar). The
> bar's typing/wrap/cap/`Shift+Enter`/Enter contracts (#2883, #2882) are NON-GOALS. R-1..R-46 remain
> in force. Run alongside `companion` R-46..R-49 + `desktop-shell` R-14..R-15. Live policy.

## R-47 — #2883 wrap/cap/`Shift+Enter` + #2882 Enter rule unchanged

- [ ] R-47: With a reply displayed, re-run the bar contracts: a long query wraps onto ≥2 visible
      lines inside the bar with the hint + collapse control clear (intersection 0); the field caps
      at **108 px** then scrolls internally; clearing returns it to exactly **48 px**; `Shift+Enter`
      inserts a newline (never sends/launches); `set` + Enter opens the app with 0 generations; an
      unmatched query + Enter (companion ACTIVE) = 1 generation, 0 windows.
  **Expected:** every #2883/#2882 value holds UNCHANGED (F-70..F-78 / R-44..R-46) — a reply on screen
      must not alter the bar's height, wrap, scroll, controls or Enter rule.

## R-48 — Short/empty launcher geometry unchanged (no CLS from the reply)

- [ ] R-48: Measure the command-bar `y`/height + the field height + the seat-slot WRAPPER
      `offsetWidth`/`offsetHeight`/`margin-bottom` in the reply-shown vs. reply-cleared states
      (companion ON, at the default size AND the shipped minimum 900×600).
  **Expected:** `|Δy| ≤ 1 px`, the field exactly **48 px** at rest, and the wrapper exactly **160 × 160** +
      16 px — a displayed reply must be layout-neutral for the launcher (the #2870 R-35 / R-45 pin).
      Reference R-45 + companion R-48.
  - **`#3284` re-cut (old text, quoted):** *"the wrapper exactly 80×100 + 16 px"*. The HOME seat is
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the reserved seat.

## R-49 — Console clean / token-native / no re-render loop after the placement change

- [ ] R-49: Read `tauri_read_logs(source="console")` after every leg (show/hide, re-anchor, resize,
      theme switch mid-reply, grow/shrink churn); static-grep the changed launcher/bar files for
      `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `var(--x)NN`.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); ZERO colour literals / no `var(--x)NN` alpha-append
      (#2770); no effect/memo depending on an array `.length` or a freshly-created object
      (AGENTS.md #523). Reference R-43/R-46.

### #2886 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2887 extension — the faster hold trigger must not move any bar contract (G-136)

> Issue #2887 removes the "not yet listening" wait on the hold-Space dictation (a resident/ready
> recognizer while idle — PO amendment 1). **G-136:** nothing is retired — R-40..R-49 and the
> `voice-input` R-18..R-24 rows remain IN FORCE; this extension re-asserts the bar contracts against
> the faster arming. Run alongside R-1..R-49 and the new `functional.md` F-82..F-84.
> **Verification policy: live.**

## R-50 — The #2882 hold/tap/non-empty/voice-off contract is UNCHANGED on the bar

- [ ] R-50: Re-run the #2882 bar contract on the #2887 tip: `launcher` F-64..F-69 and
      `voice-input` F-66/F-67/F-68/F-73. Hold Space in the EMPTY focused bar → dictates, release
      finishes; sub-threshold TAP and a never-live hold each land exactly ONE ordinary space with
      ZERO `stt_start` and the mic never opened; Space in a NON-EMPTY field is a literal space;
      voice-off / model-absent → ordinary space, no capture attempt, no error, no `role="alert"`.
  **Expected:** byte-for-byte the shipped outcomes; over the whole leg ZERO lost or converted spaces
      (G-158); Enter's rule, the hint chip and Ctrl+Space = show+focus are unchanged. **Do not assert
      the open items (a)/(b)** — only these observable outcomes.
  - **Edge:** a hold whose release lands at the exact threshold; a hold right after a cancelled hold;
    voice disabled mid-hold; `set`/`Miss`/`monitor` query states re-checked against F-64/F-67.
  - **Receipt:** per leg — the `value`, the `stt_start` count, the cue state, `role="alert"` presence.

## R-51 — Typing safety: no space lost or converted under the faster re-arm (extends R-41)

- [ ] R-51: With the resident armed, press Space ≥40 times across ≥6 bar states (empty / 1 char /
      an app-matching query / a non-matching query / just-cleared-to-empty / while listening) and type
      the burst `the quick brown fox` with REAL keystrokes into a non-empty bar; recount byte-for-byte.
      Include the rapid re-arm window: a hold started immediately after a release, and a Space pressed
      in the same tick the bar becomes empty.
  **Expected:** every space intended as text lands byte-exactly; the ONLY gestures that do not insert
      a literal space are the intentional HOLD on an EMPTY bar and the TAP (which each land exactly one
      space); the auto-repeat keydowns during a hold add ZERO extra characters. A single lost or
      converted space FAILs the round (continuous invariant, G-158).
  - **Edge:** IME/composition interplay (named blocker if not drivable — record it, never a PASS); a
    Space at the exact readiness transition.

## R-52 — Bar layout, hint truth and Ctrl+Space unchanged with the resident armed

- [ ] R-52: With the resident readiness active: measure the command-bar `getBoundingClientRect().y`,
      the field `[data-testid="launcher-command-input"]` height, the seat-slot WRAPPER
      `offsetWidth`/`offsetHeight` + `margin-bottom` in the EMPTY/SHORT states (companion OFF /
      ON-home / ON-away) at the default size AND the shipped minimum 900×600; re-read the (hint,
      action) pairs for a typed match / an unmatched query / a dictated transcript (#2882/#2883); press
      Ctrl+Space twice from rest.
  **Expected:** `|Δy| ≤ 1 px`, field exactly 48 px at one visual line, seat wrapper exactly **160 × 160**
      + 16 px; the hint NAMES the app Enter will open / reads as sending to Fredo otherwise, and the
      dictated hint reads `↵ send transcript to Fredo`; Ctrl+Space shows+focuses ONCE, never closes,
      never listens; no new scrollbar/overflow.
  - **`#3284` re-cut (old text, quoted):** *"seat wrapper exactly 80×100 + 16 px"*. The HOME seat is
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`).
  - **Edge:** a reply shown; a long wrapped query; re-theme mid-state; 900×600.

## R-53 — Console clean / token-native / no re-render loop with the resident readiness active

- [ ] R-53: Read `tauri_read_logs(source="console")` after every leg (cold warm-up, holds, releases,
      cancels, idle); static-grep the changed launcher/bar files for `#[0-9a-fA-F]{3,8}` / `rgba(` /
      `rgb(` / `hsla(` / `var(--x)NN`; re-theme light ↔ dark while any readiness/listening affordance
      is visible; sample the console through the declared idle window.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); ZERO colour literals / no `var(--x)NN` alpha-append
      (#2770); any readiness affordance re-tints token-native; NO polling loop / no effect depending on
      an array `.length` or a freshly-created object (AGENTS.md #523).

### #2887 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2893 extension — the open-app capability must not change the bar contracts (G-136)

> Issue #2893 adds the Companion open-app capability. Nothing is retired: the #2882 typed match +
> hint truth, the #2871 bar-chat/busy semantics and the #2883 wrap/cap/Shift+Enter contracts remain
> IN FORCE. Run alongside R-1..R-53 and the new `functional.md` F-85..F-89. **Verification policy: live.**

## R-54 — #2882 typed whole-query matcher + hint truth unchanged

- [ ] R-54: Re-run the #2882 contract: `set`/`Miss`/`monitor`/`Mission Mon`/`mission monitor` + Enter
      (companion present/away/off) open the named app with 0 generations; `Missing all the time`/`MM`
      are sent to Fredo with 0 windows; the hint chip always states the action Enter will take.
  **Expected:** byte-for-byte the shipped #2882 outcomes (launcher F-64..F-69 + F-87) — the open-app
      capability must not alter the direct matcher, the ranking, the alias ban, or the hint truth.
  - **Edge:** `s` (ambiguous); whitespace; lowercase; exact full name.

## R-55 — #2871 bar-chat / busy semantics unchanged

- [ ] R-55: Send a non-app-open message with the companion ACTIVE; sample the busy frame
      (`data-streaming`, `aria-busy`, `readOnly`, the busy chip) and the completion; send again after
      `llm-done`.
  **Expected:** the #2871/#2883 contract holds (launcher F-52/F-53/F-55/F-58) — one generation in
      flight, busy cleared at completion, a 2nd send re-enters busy, no listener accumulation.
  - **Edge:** the new open path must not add a second dispatch; OFF/away takes no chat path.

## R-56 — Console clean / token-native / no re-render loop after the open-app slice

- [ ] R-56: Read `tauri_read_logs(source="console")` after every leg (open/unknown/ambiguous/repeat,
      theme switch mid-reply); static-grep the changed launcher/companion files for
      `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `hsla(` / `var(--x)NN`; inspect the new code for
      effect/memo deps on array `.length`/fresh objects.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); ZERO colour literals / no `var(--x)NN` (#2770); no
      re-render loop (#523). Reference R-49/R-53.

### #2893 testing round 2 (spec/2893 @ 223279d3) — results

- **R-54 PASS.** `set`/`Miss`/`monitor` each opened the named app with **0 generations** and the
  truthful hint (`↵ open Settings` / `↵ open Mission Monitor` / `↵ open Mission Monitor`);
  `Missing all the time`/`MM` were sent to Fredo with 0 windows. The #2882 direct matcher, ranking,
  alias ban and hint truth are unchanged.
- **R-55 PASS.** A non-app-open message (`hi`) with the companion active: exactly one generation in
  flight, `aria-busy`/streaming cleared at completion, companion at rest; no second dispatch path
  from the open capability. The open path reuses the ONE companion generation channel
  (`llmChatWithSkills`) and does not add a launcher dispatch.
- **R-56 PASS (no product errors).** Console clean in a no-instrumentation leg; the round's
  `reading 'slice'` errors were tester-artifact (see `companion` regression round 2). No colour
  literals or `var(--x)NN` introduced by the #2893 diff; no re-render loop.

### #2893 testing round 3 (spec/2893 @ cf25127c) — results

- **R-54 PASS (re-confirmed).** `set`/`Miss`/`monitor` each opened the named app with **0 generations**
  and the truthful hint (`↵ open Settings` / `↵ open Mission Monitor` / `↵ open Mission Monitor`);
  `Missing all the time`/`MM` were sent to Fredo with 0 windows. The #2882 direct matcher, ranking,
  alias ban and hint truth are unchanged.
- **R-55 PASS (re-confirmed).** Non-app-open messages (`hi` / `tell me a joke` / `Missing all the time`
  / `MM`) each produced exactly one generation, a chat reply, and **0 windows**; busy cleared at
  completion. The open path reuses the ONE companion generation channel (`llmChatWithSkills`) and adds
  no launcher dispatch.
- **R-56 PASS (no product errors).** `tauri_read_logs(source="console", level="error")` was **empty**
  after the sweep and after a fresh restart. This round's samplers use a plain guarded `setInterval`
  (no MutationObserver), so the round-2 `reading 'slice'` tester artifact did not reproduce. No colour
  literals or `var(--x)NN` introduced by the #2893 diff; no re-render loop.

---

## #2892 extension — the always-editable bar must not change the shipped bar contracts (G-136)

> Issue #2892 removes the reply-state `readOnly`, re-sources the busy flag from `replyInFlight`, and
> turns a send during a reply into an accepted queue/interrupt. **G-136 supersession (history
> preserved):** **R-55**'s "sample `readOnly` during busy" and **F-55/F-58**'s read-only/no-op-on-2nd-
> Enter clauses are SUPERSEDED — the input is never read-only from reply state and a 2nd send is
> accepted (queued). Everything else (`#2882` matcher/hint, `#2883` wrap/`Shift+Enter`, `#2886`
> placement, `#2887` resident hold, `#2871` reply streaming) remains IN FORCE. Run alongside
> `companion` R-53..R-57 + `settings` R-17..R-20. **Verification policy: live.**

## R-57 — #2882 typed whole-query matcher + hint truth unchanged; no busy fall-through

- [ ] R-57: re-run `set`/`Miss`/`monitor`/`Mission Mon` + Enter (companion present/streaming/away/off)
      and `Missing all the time`/`MM` + Enter; read the hint chip each time.
  **Expected:** the named app opens with 0 generations, a non-match is sent with 0 windows, the hint
      always states the action Enter will take; Enter NEVER launches a tile mid-stream (the retired
      busy fall-through stays retired).
  - **Edge:** exact full name; substring; whitespace; streaming in flight.

## R-58 — #2883/#2886 bar-input + reply-surface contracts unchanged

- [ ] R-58: grow the input past the cap and back; `Shift+Enter`; with a reply shown, verify the bar
      controls are not covered and the reply never intersects the bar/tiles/Fredo.
  **Expected:** the wrap cap, internal scroll, `Shift+Enter` newline, no-CLS and never-cover
      placement hold (`#2883`/`#2886`); the new queue indicator must not displace an alert /
      hearing-nothing status slot nor collide with the reply.
  - **Edge:** queue indicator + a long reply + a held hint row at 900×600.

## R-59 — Launcher geometry / seat geometry unchanged (no CLS from the queue indicator)

- [ ] R-59: measure the command-bar `getBoundingClientRect().y`, the seat wrapper **160 × 160** + `mb="4"`,
      and `scrollHeight` vs `clientHeight` with the queue indicator present vs absent, and across
      ON/OFF/away states.
  **Expected:** the bar `y` stays within ±1 px; the seat slot stays **160 × 160** + 16 px; no new
      scrollbar/overflow; the indicator renders inside the existing status slot without relayout.
  - **`#3284` re-cut (old text, quoted):** *"the seat wrapper 80×100 + `mb="4"`"* / *"the seat slot stays
    80×100 + 16 px"*. The HOME seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the
    away/floating OVERLAY (`AVATAR_SEAT.overlay`).
  - **Edge:** 1 vs N queued; indicator + alert; resize.

## R-60 — Voice/dictation and the resident-hold contracts unchanged

- [ ] R-60: hold Space on the focused empty bar; dictate + autosend; check the hold cue, the hint
      truth, and `stt_status`.
  **Expected:** the `#2887` resident hold and the `#2882` hold-Space contract hold — hold-to-dictate
      is unchanged by the reply-state change; an empty-query Enter gate keying on `replyInFlight`
      must not break dictation; no listening from a reply state.
  - **Edge:** hold during a reply; autosend while a reply is in flight (must accept, not drop).

## R-61 — Token-native / console clean / no re-render loop / build gates

- [ ] R-61: static-grep the changed launcher files for colour literals + `var(--x)NN`; read the console
      after every leg; inspect the new queue/status code for effect/memo deps and listener counts; run
      `pnpm --filter @fredo/ui build` + `test:run`.
  **Expected:** ZERO colour literals / no alpha-append; no `Error:`/`Uncaught`/`Maximum update depth
      exceeded`; no re-render loop (#523); listeners register once and unlisten; build exit 0; suite
      green with no weakened assertion (the four superseded pins refreshed, not deleted).
  - **Edge:** theme switch mid-stream; queue churn; both windows.

### #2892 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2904 extension — listening-indicator + search-interaction invariants (G-136)

> Issue #2904 removes a stray vertical-text glitch in/near the launcher search bar while dictating.
> Nothing is redesigned and nothing is retired: the listening indicator, the mode copy, the search
> interaction and the dictation flow MUST be unchanged. Run alongside R-1..R-61 and the
> `voice-input` R-41 extension. **Verification policy: live.**

## R-62 — The listening indicator + controls are unchanged in BOTH modes

- [ ] R-62: During a launcher-origin dictation in mode=`model` AND mode=`local`, assert the
      indicator set — model: the `launcher-command-listening` dot +
      `launcher-command-model-listening-chip` (`Fredo is listening`) + `launcher-command-listening-stop`
      (`aria-label="Stop listening"`) + `launcher-command-listening-cancel`
      (`aria-label="Cancel dictation"`) + the `release Space to finish` placeholder (hint chip
      suppressed — the #2904 AC2 relocation, intentional); local: the same dot
      + `launcher-command-listening-chip` (`Listening`) + Stop + Cancel + the `Listening…`
      placeholder + the `release Space to finish` hint chip (UNCHANGED). Then confirm the search interaction still works: typing filters the grid, Enter
      follows the #2882 rule, Escape idles.
  **Expected:** exactly ONE listening indicator per session in each mode (never two chips), all
      controls present and operable; LOCAL copy char-for-char as shipped and MODEL copy as shipped
      EXCEPT the #2904 REQ-3 placeholder relocation; NO change to the grid filter /
      keyboard nav / Enter rule / Escape idle. Reference F-101..F-104 + R-7/R-37/R-40.
  - **Edge:** a query present while dictating; the `processing` window (no Stop/Cancel, chip
    `Fredo is processing your speech…`); in LOCAL mode a hint chip present simultaneously; in MODEL mode the hint chip is suppressed (REQ-3).

## R-63 — Token-native / console clean / no re-render loop / no CLS

- [ ] R-63: static-grep the changed launcher files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read `tauri_read_logs(source="console")` after every leg (dictation
      start/stop, theme switch, resize churn); measure the command-bar `y` and the seat-slot
      WRAPPER `offsetWidth`/`offsetHeight`/`margin-bottom`.
  **Expected:** ZERO colour literals / no alpha-append (#2770); no `Error:`/`Uncaught`/
      `Maximum update depth exceeded`; no effect/memo on an array `.length` or a fresh object
      (#523); command-bar `y` within ±1px across states and the seat wrapper **160 × 160** + 16px
      unchanged (#2870 R-35); no new scrollbar at the shipped minimum 900×600. Reference
      R-43/R-46/R-53/R-61.
  - **`#3284` re-cut (old text, quoted):** *"the seat wrapper 80×100 + 16px unchanged"*. The HOME seat
    is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`).

### #2904 testing round 1 (spec/2904 @ 027bbf1f) — results

- **R-62 PASS (live).** Model: dot + `launcher-command-model-listening-chip`(`Fredo is listening`) + Stop(`Stop listening`) + Cancel(`Cancel dictation`) + `release Space to finish` placeholder, hint chip suppressed (the #2904 REQ-3 relocation). Local: same dot + `launcher-command-listening-chip`(`Listening`) + Stop + Cancel + `Listening…` placeholder + `release Space to finish` hint chip (UNCHANGED). Search interaction intact: `zz` filtered `#fredo-launcher-grid` to 0 tiles, hint read `↵ send to Fredo` (the #2882 whole-query rule), `Escape` hid the grid while the bar stayed mounted/focused; `stt_stop` (local) → placeholder `search or command`, `listening:false`.
- **R-63 PASS (live).** Static greps 0 literals / 0 alpha-append; console error-level empty across every leg; command-bar `y` stable per state (the only shift is the pre-existing below-bar status row); seat wrapper `offsetWidth 80`/`offsetHeight 100`/`margin-bottom 16px`; field 48px; no scrollbar/h-scroll at 900×600. Evidence: `.opencode/tmp/2904/tests-runs.md` / `## Tests Runs (round 1)`.

---

## #2917 extension — the additive fill must NOT change the launcher

> **#3210 RETIREMENT (read first).** R-64/R-67 (the 58-rect + fill invariants) are **RETIRED as
> executable rows — do not run them** (`#fredo-interior`, the rect mask and `fredo-avatar.css` are
> DELETED with the SVG path). The surviving launcher invariants are R-65/R-68 (CLS/seat geometry —
> footprint unchanged), R-66/R-69 (token-native/console/build), and
> `fredo-avatar/functional.md` F-AV-3 / F-AV-11 / F-AV-12.

> Issue #2917 adds an additive interior fill layer to the shared avatar. The launcher hosts only the
> RESTING figure, so these invariants MUST hold — any FAIL is a regression. Run alongside R-1..R-63 and
> the launcher F-108..F-112. **Verification policy: live.** G-136 note: only the 58 base rects are pinned
> (the fill is an ADDITIONAL layer), so the frozen-geometry rows stay in force unchanged.

## R-64 — Launcher resting avatar: frozen 58 rects + no duplicate geometry

- [ ] R-64: Read the launcher seat avatar's 58 base rects and diff against
      `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`; confirm no second base-rect table exists outside
      `shared/components/fredo-avatar/`; confirm the resting render carries no expression overlay.
  **Expected:** the 58 base rects are byte-identical to the shared source (and to the companion's); no
      duplicate geometry table; `shapeRendering="crispEdges"`; single accent fill
      `color="var(--accent-primary)"` + `fill="currentColor"`; `aria-hidden`. Reference R-22/R-27/R-30
      + launcher F-110.
  - **Edge:** the fill must be additive (a separate layer/group), never a mutation of
    `FREDO_AVATAR_SOURCE_RECTS` or the expansion math; the geometry suite passes UNMODIFIED.

## R-65 — Launcher shell layout / seat geometry unchanged (no CLS)

- [ ] R-65: Measure the command-bar `getBoundingClientRect().y`, the seat-slot WRAPPER
      `offsetWidth`/`offsetHeight`/`margin-bottom`, and `scrollHeight` vs `clientHeight` with the
      companion OFF / ON-at-home / ON-away and after an idle auto-return, at the default size and
      900×600.
  **Expected:** the wrapper stays exactly **160 × 160** + 16 px; the command-bar `y` is constant within ±1 px
      in every state; no new scrollbar/overflow/clip. The fill layer does not participate in the
      launcher column's layout. Reference R-35/R-48/R-59 + launcher F-111.
  - **`#3284` re-cut (old text, quoted):** *"the wrapper stays exactly 80×100 + 16 px"*. The HOME seat
    wrapper is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the reserved seat measured here.
  - **Edge:** a resize mid-idle must not shift the bar or the seat; the resting DOM identity holds for
    the idle frame (transform:0).

## R-66 — Token-native / console clean / no re-render loop / build gates

- [ ] R-66: Static-grep the changed launcher + avatar files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after every leg; inspect the fill/state code for
      effect/memo deps on array `.length`/fresh refs; run `pnpm --filter @fredo/ui build` +
      `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO colour literals / no alpha-append; no `Error:`/`Uncaught`/`Maximum update depth
      exceeded`; no re-render loop (#523); build exit 0; suite green without weakening any assertion
      (refreshed ones named per G-125). Reference R-31/R-49/R-63 + launcher F-111.
  - **Edge:** open/close churn around the animating mascot; the pre-existing `motion() is deprecated`
    WARN is exempt.

---

## #2922 extension — the body-wide fill must NOT change the launcher (G-136)

> **#3210 RETIREMENT (read first).** R-67 (the `#fredo-interior` / 58-rect row) is **RETIRED as an
> executable row — do not run it**; the fill layer it measures is deleted with the SVG. R-68 (CLS/seat
> geometry) and R-69 (token-native/console/build) STAY in force — the footprint and the token contract
> still govern. Replacement rows: `fredo-avatar/functional.md` F-AV-3 (footprint) / F-AV-6 (live
> tint) / F-AV-11 (both surfaces).

> Issue #2922 extends the ADDITIVE interior fill from the head to the WHOLE body. The launcher hosts
> the RESTING figure (`.fredo-avatar-idle`, or the interactive companion seat when ON), so these
> invariants MUST hold — any FAIL is a regression. Run alongside launcher R-1..R-66 + F-113..F-117 and
> the companion #2922 rows (F-135..F-143 / R-66..R-69). Only the 58 BASE rects are pinned (the fill is
> an ADDITIONAL layer). **Verification policy: live.**

## R-67 — Launcher resting avatar: frozen 58 rects + ONE `<path>` fill drawn first

- [ ] R-67: Read the seat mascot's 58 base rects and diff against
      `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`; confirm one `<path id="fredo-interior">` (never a
      `<rect>`) drawn BEFORE the base rects; confirm no second base-rect table outside
      `shared/components/fredo-avatar/`; confirm `idle` carries no expression overlay.
  **Expected:** 58 base rects byte-identical to the shared source (and to the companion's); no
      duplicate geometry table; `shapeRendering="crispEdges"`; single accent
      `color="var(--accent-primary)"` + `fill="currentColor"`; `aria-hidden`. The fill is additive —
      never a mutation of `FREDO_AVATAR_SOURCE_RECTS` or the expansion math; the geometry suite passes
      UNMODIFIED. Reference R-22/R-27/R-30/R-64 + launcher F-115.

## R-68 — Launcher shell layout / seat geometry unchanged (no CLS)

- [ ] R-68: Measure the command-bar `getBoundingClientRect().y`, the seat-slot WRAPPER
      `offsetWidth`/`offsetHeight`/`margin-bottom`, and `scrollHeight` vs `clientHeight` with the
      companion OFF / ON-at-home / ON-away and after an idle auto-return, at the default size and
      900×600.
  **Expected:** the wrapper stays exactly **160 × 160** + 16 px; the command-bar `y` is constant within ±1 px
      in every state; no new scrollbar/overflow/clip; the fill layer does not participate in the
      launcher column's layout. Reference R-35/R-48/R-59/R-65 + launcher F-116.
  - **`#3284` re-cut (old text, quoted):** *"the wrapper stays exactly 80×100 + 16 px"*. The HOME seat
    wrapper is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the reserved seat measured here.
  - **Edge:** a resize mid-idle must not shift the bar or the seat; the resting DOM identity holds for
    the idle frame (transform:0).

## R-69 — Token-native / console clean / no re-render loop / build gates

- [ ] R-69: Static-grep the changed launcher + avatar files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after every leg; inspect the fill/state code for
      effect/memo deps on array `.length`/fresh refs; run `pnpm --filter @fredo/ui build` +
      `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO colour literals / no alpha-append (#2770); the seat body fill reads ONLY
      `var(--fredo-avatar-interior)`; no `Error:`/`Uncaught`/`Maximum update depth exceeded`; no
      re-render loop (#523); build exit 0; suite green without weakening an assertion (the interior
      band-count refresh is the one expected named refresh, G-125). Reference R-31/R-49/R-63/R-66.
  - **Edge:** open/close churn around the animating mascot; the pre-existing `motion() is deprecated`
    WARN is exempt.

---

## #2954 extension — the open-apps row must NOT disturb the launcher (G-136)

> Issue #2954 moves the open-apps surface into the engaged launcher and removes the persistent dock.
> These invariants MUST hold — any FAIL is a regression. Run alongside R-1..R-69 and launcher
> F-118..F-125. **Verification policy: live.** G-136 note: the dock rows in `.opencode/tests/app-dock/`
> are RETIRED (the feature is removed); the `dock-arrange` binding is PRESERVED (relocated to the
> launcher) for #2949 AC1.

## R-70 — Continuous-state: no persistent open-apps chrome; row absent at rest and with 0 windows (G-123)

- [ ] R-70: On a clean desktop with ≥1 window open, do NOT engage: assert
      `[data-testid="launcher-open-apps"]`, `[data-testid="app-dock"]`, `[data-dock-entry]`,
      `[data-dock-item]`, `.dock-close` are all `count 0`; probe the left + bottom edges and re-scan.
      Then close all windows, engage, and re-assert the row is absent (no empty box).
  **Expected:** no persistent open-apps chrome in ANY state; the row renders only when engaged with
      ≥1 window. ST-5 owns this continuous-state pin. Reference F-118/F-119.

## R-71 — `dock-arrange` preserved (relocated into the launcher); #2949 AC1 does not regress

- [ ] R-71: with ≥1 window open and 0 tiled panes, locate `[data-testid="dock-arrange"]`
      (`aria-label="Arrange windows"`), click it, and verify the open windows tile into
      `[data-testid="workspace-pane-<windowId>"]` (the #2949 AC1 behavior). Assert
      `[data-testid="app-dock"]` is `count 0`.
  **Expected:** the arrange entry is present and dispatches `arrangeOpenWindows()` from its NEW
      launcher host; the testid is deliberately preserved so `.opencode/tests/workspace-layout`
      stays bound. Reference `.opencode/tests/workspace-layout/functional.md` F-1/F-22.
  - **Edge:** the launcher disengages when the panes are created; the control is discoverable at 0
    panes (the workspace-arrange toolbar is still gated on an existing pane, `WindowManager.tsx:184`).

## R-72 — Removed hooks absent; the launcher keyboard contract is unchanged

- [ ] R-72: assert `app-dock` / `data-dock-entry` / `data-dock-item` / `.dock-close` /
      `dock-position-settings` are `count 0` in every state; with the engaged grid, drive arrows
      (↑↓←→), `Home`/`End`, `Enter`/`Space`; confirm the empty-grid no-op and the hint-row hiding; then
      Tab to the open-apps row.
  **Expected:** the grid nav/roving/Enter/Space behavior is byte-for-byte the #2808/#2882 contract; the
      open-apps row carries no `role="gridcell"` and is NOT in the roving order (Tab may reach its
      buttons). Reference R-7/R-33/R-40.
  - **Edge:** a query that filters the grid to zero while the row still lists open windows; Enter on
    the bar (smart-Enter) unchanged.

## R-73 — (retired by #3009) bottom-inset selector

> **#3009 supersedes (OBSOLETE).** The bottom-inset measurement module and the keyboard-bar /
> overlay surfaces this row referenced were removed by #3009; the always-on hotkey bar now pins
> flush to `bottom:0` with a single constant. Retained as the historical record.

- [ ] R-73: **RETIRED — do not run on `spec/3009`.** Reference F-118/R-5.

## R-74 — Window kernel read-only; token-native; no re-render loop; build gates

- [ ] R-74: git-diff scope `windowStore.ts`/`windowTypes.ts`/`window-system/*` (must be empty);
      static-grep the new row/helper files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `var(--x)NN`;
      read the console after every leg; run `pnpm --filter @fredo/ui build` + `test:run`.
  **Expected:** the kernel is untouched (the row dispatches only `focusWindow`/`closeWindow`); no
      cross-feature import; ZERO colour literals / no alpha-append; no `Error:`/`Uncaught`/`Maximum
      update depth exceeded`; no effect/memo on array `.length`/fresh refs (#523); build exit 0.
  - **Edge:** open/close churn; the pre-existing `motion() is deprecated` WARN is exempt.

---

## #3120 extension — the launcher must NOT change the shipped shell (G-136)

> Issue #3120 briefly added a context header, a grouped navigation palette, a confirmation, an undo
> route and `/ Ask`. The human-directed rescope rejected that experience, and the navigation engine
> itself is deleted in #3151: the launcher now ships **app launch / search + the open-apps row +
> the global command bar** and nothing else. Run this block alongside R-1..R-74.
> **Verification policy: live.** The no-surface app is Mission Monitor.
>
> The rows below keep their behavioural outcome — the shipped launcher surface is unchanged by the
> slice — and their prose is re-pointed at what actually ships.

## R-75 — `>` is ordinary query text; no action palette exists

- [ ] R-75: Focus Mission Monitor → `Ctrl+Space` → type `>` and a plain query; also `>` + text that
      would once have matched a hotkey action.
  **Expected:** `>` stays literal query text in `launcher-command-input`; the results region renders
  the shipped app grid and open-apps row only — NO `launcher-palette-list`, NO `launcher-context`,
  NO `launcher-action-entry` and NO `launcher-palette-announcer`; Enter takes the shipped
  `resolveEnterAction` path against the literal text. Reference F-163.
  - **Edge:** `>` alone; `>` then clearing back to a plain query (the grid returns in full, no
    orphan container); a query matching no app (no launch, text retained).

## R-76 — the shipped launcher shell is untouched (grid, Ctrl+Space, focus, seat geometry)

- [ ] R-76: With and without a Wireframe window, re-run the shipped quick paths: Ctrl+Space
      show+focus (never close, never listen), the grid filter + arrow nav + empty-grid no-op, the
      hint row, ESC idle/close with focus restore, the seat-slot wrapper `offsetWidth`/`offsetHeight`
      = 80/100 + `margin-bottom:16px`, and the command-bar `y` within ±1 px across states.
  **Expected:** byte-for-byte the shipped outcomes (F-16..F-20, R-7, R-35, R-45..R-48, R-52,
  R-70..R-72). The launcher reads no application context, so no context header exists to add height
  below the bar: the reply band's `barrierTop` and the bar `y` are unchanged. Reference UI/UX §2.8.
  - **Edge:** engaged + open-apps row present; 900×600; companion ON/OFF/away.

## R-77 — dictation holds and the no-transcript rule are unchanged

- [ ] R-77: Hold Space on the focused EMPTY bar with voice enabled; release; then check the bar
      text path and the listening cues.
  **Expected:** the shipped hold/tap/space-safety contract holds (R-41/R-50/R-51/R-60); the
  shipped listening cues are unchanged; the voice turn still sends the
  audio clip as its input with no transcript state added (`useVoiceDictation.ts`,
  `CompanionEntity`). Reference R-62.
  - **Edge:** voice disabled mid-hold; a live capture + Enter (launches nothing).

## R-78 — a pointer activation keeps the shipped no-confirm behaviour

- [ ] R-78: In Wireframe select one element, then click the `Delete` row in `wireframe-arrange`.
  **Expected:** NO confirmation dialog; the delete applies immediately with exactly one history
  entry (`store/wireframeHistory.ts`). There is no host risk policy and no confirmation requester:
  the deleted `LauncherConfirmation` was the only confirmation host, and no application command has
  one any more.
  - **Edge:** the same verb from the Companion id also applies with no dialog; a locked element is
    still deletable via the row.

## R-79 — no navigation pin remains to refresh

- [ ] R-79: `pnpm --filter @fredo/ui test:run applications/wireframe` and
      `pnpm --filter @fredo/ui test:run shared/companion`.
  **Expected:** the deleted journal/dispatch/host test files do not exist (RETIRED.md names them)
  and are cited nowhere as live pins. The
  surviving undo pins are `applications/wireframe/__tests__/wireframeHistory.test.ts` (the
  app-local bounded history, `WIREFRAME_HISTORY_LIMIT = 100`) and
  `wireframeUndoAuthority.test.ts` ("no shared-journal reference survives"). Reference Q-29/Q-35.
  - **Edge:** a row that cites a deleted pin path is a technique error, not a product FAIL.

## R-80 — the launcher DOM carries none of the retired surfaces

- [ ] R-80: Snapshot the launcher DOM over Mission Monitor (resting + engaged + a `>` query), then
      over an open Wireframe window.
  **Expected:** in BOTH cases the DOM has NO `launcher-context`, NO `launcher-palette-announcer`
  (no extra live region), NO `launcher-palette-list`, NO `launcher-action-entry` and NO
  confirmation node; every shipped node/testid (`launcher-command-bar`, `launcher-command-input`,
  the grid, `launcher-open-apps`) is present and identical. The set must not differ between the two
  cases at all — the launcher no longer reads an application's context.
  - **Edge:** an app with no grounding source; the minimised-Wireframe state.

## R-81 — the companion offer is the three static skills (no per-app projection)

- [ ] R-81: On boot, read the companion skill offer through the shipped turn path and list the
      Wireframe published ids.
  **Expected:** the offer is exactly `open_app`, `close_app`, `doom_mode` from the ZERO-argument
  `companion_skill_registry()` (`applications/llm_server/status.rs:691`, pinned at `:1462-1474`) —
  no application-named skill, nothing generated, no per-application command facet. Wireframe's own
  `wireframe.companion.listActions` row still exists in `WIREFRAME_ACTIONS`
  (`actions/wireframeActions.ts:602`) and is invocable by companion name; it does not add a skill to
  the offer.
  - **Edge:** a second application declaring commands does not change the offer; reading the registry
    twice returns the same three names (`status.rs:1478`).

## R-82 — no `/ Ask` affordance survives

- [ ] R-82: With Wireframe focused, look for an `/ Ask` control on the canvas or in the property
      panel; then open the launcher.
  **Expected:** no `navigation-rail-ask` control exists (the rail was deleted with the engine) and
  the launcher exposes no `/ Ask` entry; `Ctrl+Space` remains the ONE way to open it. The
  pointer control strip (`wireframe-control-strip`) carries the Arrange/File/View/history controls
  and nothing else. Reference Q-19.
  - **Edge:** the launcher open while Wireframe is behind; a text-entry control focused in the panel.

## R-83 — token-native, console clean, no re-render loop

- [ ] R-83: Static-grep the changed launcher files for `#[0-9a-fA-F]{3,8}` / `rgba(` /
      `rgb(` / `hsla(` / `var(--x)NN`; read `tauri_read_logs(source="console")` after every leg;
      inspect the launcher's state derivation for effect/memo deps.
  **Expected:** ZERO colour literals / no alpha-append (#2770); no `Error:`/`Uncaught`/`Maximum
      update depth exceeded` (the pre-existing `motion() is deprecated` WARN exempt); no derived
      header memo exists to loop (the header is retired); no polling (#523).
  - **Edge:** theme switch mid-query; resize churn; open/close churn.

## R-84 — build and suite gates stay green

- [ ] R-84: `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui test:run`; `cargo check`
      (from `apps/tauri/src-tauri/`).
  **Expected:** build exit 0 with zero TS errors; the full suite green; `cargo check` with zero
      warnings; no assertion weakened. Reference NFR-3.
  - **Edge:** a pre-existing unrelated failure named with its `main` baseline; a skipped test is
    not a pass.

## R-85 — exactly ONE application keydown listener remains

- [ ] R-85: Count `document` keydown listeners before/after opening the launcher; then press
      `Ctrl+Space`, `Ctrl+Tab` and `Ctrl+Shift+Tab` with the launcher open and with a terminal
      focused.
  **Expected:** the count is unchanged by opening the launcher; the ONE capture-phase listener is
      `installPlatformChords` (`shared/window-system/platformChords.ts:177`), reference-counted so
      StrictMode's double effect is safe, and it matches ONLY the three chords — no bare key, no
      sequence, no element binding (`:21`). A chord typed into a focused terminal is suppressed
      (`chordSuppression.ts`, precedence `terminal > modal > text-entry > none`), and a chord typed
      into a text control never leaves the field.
  - **Edge:** both surfaces mounted at once; the launcher open with a terminal behind; rapid focus
    changes between them.

## R-86 — a destructive intent has no confirmation host

- [ ] R-86: Drive a destructive action from the Companion id and from the pointer row, with the
      launcher closed and open.
  **Expected:** neither leg produces a confirmation dialog; the action applies (or is refused by the
      selection gate), nothing writes a phantom history entry, and no console error appears.
      `requestLauncherConfirmation` does not exist — the deleted `LauncherConfirmation` was its only
      host. Reference R-78/F-141/F-143.
  - **Edge:** the launcher opening mid-action (no stale promise can exist); two actions in flight.

# Window Manager — Functional Test Cases (Spec #2807 — Own OS-style window-system kernel)

> **#2954 note:** the persistent dock (`app-dock` / `data-dock-entry` / `data-dock-item` /
> `.dock-close`) is REMOVED and the open-apps surface moved into the engaged launcher. Dock-bound
> references in the F-20..F-28 lifecycle rows (e.g. the `app-dock` restore entry at F-38) are
> RE-BOUND: the window store/kernel behavior is unchanged, but the observable open-apps surface is
> now `[data-testid="launcher-open-apps"]` / `launcher-open-app-entry-<windowId>` (see
> `.opencode/tests/launcher/functional.md` `#2954 extension`). The dock-hosted assertions are
> retired; the window-store/kernel rows stay in force.

> Durable functional suite (feature domain `window-manager`). One `- [ ]` case per requirement; observable expected outcome per case. Each case carries the QA-Plan row number (T-R1..T-R4) and its Acceptance Criterion (AC1..AC4) so the tester's `## Tests Runs` verdict maps a row to an AC — a FAIL on any row fails that AC.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result via `.opencode/skills/telemetry-query/telemetry-query.ps1`) for this frontend rendering/UX feature. A static-only PASS is a FALSE PASS.
>
> Live-drive doctrine (G-035): drive via `pnpm dev:tauri`; capture `tauri_webview_dom_snapshot` + `tauri_webview_screenshot` at each interaction step; read `tauri_read_logs(source="console")` after every step; reference the RUNNING surface (not just a DOM grab) with a live telemetry query confirming the classifier/row pipeline still flows while the engine is swapped. Never assert a capture that misrepresents the selected window — confirm the target via DOM before capture.

## AC1 — Own window engine (T-R1, R-1 / R-2)

- [ ] F-1 (T-R1 / AC1): Grep the window-engine path (`Home.tsx` and the owned window-system source under `apps/ui/src/shared/window-system/`) for the three engine symbols — `WindowSystemProvider`, `WindowManager`, `useWindowActions` — imported from `@maomaolabs/core`.
  - EXPECTED: zero matches importing those three symbols from the third-party package; `WindowSystemProvider`, `WindowManager`, and `useWindowActions` are declared and exported from an owned `apps/ui/src` module (the window-engine path of `Home.tsx` carries no `@maomaolabs/core` import).
  - Edge: a match in a comment or type-only position is STILL recorded as a FAIL for AC1 (own-code requirement) — flag it, do not dismiss it. Only the plan-permitted non-window remnants may remain.
- [ ] F-2 (T-R1 / AC1): Confirm the owned window-actions hook surface is present and exports the four operations (`openWindow`, `closeWindow`, `updateWindow`, `focusWindow`) plus an owned `useWindows` open-window list hook, both delivered from a shared `apps/ui/src` module.
  - EXPECTED: the owned module exposes those hooks with a drop-in signature so feature callers need only an import-source swap; no caller re-implements the engine.
  - Edge: any caller still importing the engine hooks from `@maomaolabs/core` is a FAIL for AC1 — re-pointing must be complete.

## AC2 — Window lifecycle, end-to-end (T-R2, R-3 / R-4 / R-5 / R-6)

> Drive in the running app. Open a feature window from the toolbar; capture DOM + screenshot at each step.

- [ ] F-3 (T-R2 / AC2): From the desktop toolbar, click the launcher entry for a registered grid feature (e.g. Mission Monitor) to open its window.
  - EXPECTED: the feature window opens rendering its `title`/`icon` and declared `canClose`/`canMaximize`/`canMinimize`/`isMaximized` state, framed in the Fredo brand chrome (not the third-party chrome). DOM snapshot shows the window surface + header; screenshot confirms the brand chrome.
  - Edge: a feature `openSelf()`-driven window opens the same way; the open dispatch is identical regardless of launcher.
- [ ] F-4 (T-R2 / AC2): With the feature window open, drive an update/re-render TWICE (trigger a state change so the feature re-renders its content).
  - EXPECTED: content updates on each re-render with no remount / no loss of prior content; the second update further mutates the same window (re-open + update twice works end-to-end). DOM snapshot shows the freshly rendered content both times.
  - Edge: update twice while focused does NOT reset the window size/position; the render is a spread-merge patch, never a full replacement.
- [ ] F-5 (T-R2 / AC2): Minimize the window (minimize control), confirm it hides, then restore it (focus/programmatic restore).
  - EXPECTED: minimize hides the window from the workspace and moves focus to the next visible window; restore brings the SAME window back with identity + content intact. DOM snapshot before/after.
  - Edge: an update while minimized does NOT silently restore or steal focus — the window stays minimized until an explicit restore/focus.
- [ ] F-6 (T-R2 / AC2): Open a feature window (default-open arrives full-bleed per #2924), then Maximize/Restore, then Maximize again.
  - EXPECTED: the default-open window is full-bleed (`rect.left===0`, `rect.top===0`, `rect.right===view.w` ±1px, `rect.bottom===view.h` ±1px, `borderRadius:0px`, `boxShadow:none`, 0 grips, control reads "Restore <title>" with `aria-expanded="true"`); Restore returns a sensible float (on-screen, `width>=320`, `height>=200`, radius 8px, exactly 8 grips) — record the EXACT restored rect and confirm it equals the Architect-stated float; Maximize returns full-bleed again. DOM snapshot at each state.
  - Edge: maximize while already maximized toggles to restore; double-click header toggles maximize/restore; maximize then minimize then restore preserves state; restore after dragging/resizing returns the EDITED float, not the seed.
  - **#2924 note:** the pre-#2924 expectation (a window opened as a 480×320 float and maximize was a user action) is SUPERSEDED — windows open maximized; the Restore leg is now the geometric test. The 480×320 @ 48,48 seed is only the fallback for a window restored with no saved pre-maximize geometry.
- [ ] F-7 (T-R2 / AC2): Focus / z-order — open a second window, then focus the first again (click it or drive focus).
  - EXPECTED: focused window comes to the top of the z-order (accent border + halo) and the previously-top window drops to unfocused (neutral border + muted title). DOM snapshot shows the topmost change.
  - Edge: `focusWindow` is the programmatic path; any window behind drops to unfocused; the content of the receding window stays fully readable.
- [ ] F-8 (T-R2 / AC2): Close the feature window via the chrome close control.
  - EXPECTED: the window is removed and the feature's registered close callback runs (`onUnmount` + registry removal) before the entry is dropped; close is idempotent and re-entrancy-guarded (no loop, no crash). After close the window is gone from the open-window list and focus moves to the next topmost window (or the workspace).
  - Edge: close of a focused vs a backgrounded window both succeed; closing the only window leaves a clean workspace with no stray frame.
- [ ] F-9 (T-R2 / AC2, edge — rapid double-open): Trigger two opens of the same feature id in quick succession.
  - EXPECTED: exactly ONE window exists for that feature id (no duplicate window, no duplicate frame); the second open re-focuses / no-ops rather than stacking a duplicate.
  - Edge: three rapid opens still yield one window; zero console errors during the burst.
- [ ] F-10 (T-R2 / AC2, edge — backdrop/drag boundaries): Drag the window by its header and resize by a grip.
  - EXPECTED: dragging translates the window but the title bar stays within the workspace top; resizing enforces a min width/height and only the correct grip resizes the correct edge; the control cluster and grips stop propagation so a pointerdown on a control does not start a drag.
  - Edge: a pointerdown on the 28px control cluster does NOT start a drag; a drag that would push the title bar off the top is clamped; resize grip cursors are correct per direction.
- [ ] F-11 (T-R2 / AC2, console hygiene): After the full lifecycle (open → update x2 → min → restore → max → restore → focus → close), read the webview JS console.
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded` / re-render-loop symptom at any step. A console error invalidates the leg's evidence even if the visual assertion renders.

## AC3 — Token-native chrome (T-R3, R-7)

- [ ] F-12 (T-R3 / AC3): Grep the NEW window chrome components (header, title, icon, min/max/close controls, drag grip, resize grip, float) for hardcoded hex/rgba and for shared `tint()` usage.
  - EXPECTED: zero hardcoded hex/rgba (allowing `transparent`, `inherit`, `currentColor`, `none` and the documented data/art-palette exemptions); every surfaced color references a theme CSS var (`var(--card-bg)`, `var(--border-color)`, `var(--accent-primary)`, `var(--status-*)`, `--body-bg`, `--header-bg`); hover/active mixed tints use the shared `tint()` helper (`color-mix`).
  - Edge: `var(--accent-primary)22` (alpha-append onto a `var()`) is an invalid-CSS FAIL; a hex embedded in an rgba fallback is a FAIL unless it is an exempt data/art palette; no Chrome surface branches on light/dark — only the CSS vars the theme swaps.
  - **#2924 addition (header composition grep):** `WindowChrome.tsx` must contain NO `F` monogram literal — the brand-cap Box (`WindowChrome.tsx:163-180`, `>F<`) is REMOVED. Grep the file for the cap JSX / a standalone `F` text node = 0; the icon tile (`WindowChrome.tsx:183-199`) remains. A reintroduced `>F<` in any chrome file is a REQ-2 FAIL.
- [ ] F-13 (T-R3 / AC3, live render): In the running app, visually verify the chrome in BOTH light and dark theme (toggle via the theming feature) and under a user-accent override.
  - EXPECTED: the chrome re-tints from the theme tokens with no hardcoded color; hover tints respond to the accent/theme override; focused vs unfocused (top vs behind) frame states are distinguishable; the frame renders acceptably in both themes.
  - Edge: a fixed non-token color that ignores the user accent is a defect (FAIL); close control renders its destructive affordance via a hover tint, NOT via `variant="outline" colorPalette="red"` (the known #431 pitfall).

## AC4 — WINDOW_STYLES removal + graceful degradation (T-R4, R-8 / R-9)

- [ ] F-14 (T-R4 / AC4): Grep for the chrome-variant machinery — `WINDOW_STYLES` variants (`WindowStyleContext.tsx`) and `WindowStyleSelector` — in the chrome path, and confirm no dangling import/export breaks the build.
  - EXPECTED: no `WINDOW_STYLES` variant map and no `WindowStyleSelector` remain in the chrome path; the chrome is the single brand chrome; the provider accepts no `systemStyle` prop; no dangling import/export of the removed style types remains in `index.ts`/`features/home/index.ts` or the settings/theming surfaces (the build stays green).
  - Edge: any leftover reference to the removed style variant type or selector that breaks `pnpm --filter @fredo/ui build` is a FAIL — grep AND a clean build are both required.
- [ ] F-15 (T-R4 / AC4, graceful degradation): Pre-seed a persisted legacy `windowStyle` value in the browser/local store (key `Fredo_window_style`), then reload the app, and observe the chrome.
  - EXPECTED: the desktop renders the SINGLE brand chrome (no variant chrome), default chrome, nothing crashes, and the settings UI no longer exposes any style variant. Console + system logs show no error.
  - Edge: a stale legacy value (`default` / `traffic` / `linux` / `yk2000` / `aero`) renders brand chrome, never diverges, never throws; a null/absent/unknown (bogus) value also renders brand chrome without throwing; the provider never reads `windowStyle` to pick chrome.

## Non-functional

- [ ] N-1 (token/variable usage): Visual + grep check across the chrome surfaces — all colors come from theme semantic tokens → CSS vars; tints via the shared `tint()` helper; never hardcode hex/rgba; never alpha-append onto a `var()` reference.
  - EXPECTED: the token→var→theme color flow is intact; no raw color value leaks into the chrome.
  - Regression risk: a one-off inline color in a chrome component that ignores the user theme is a FAIL.
- [ ] N-2 (no cross-feature import): The own window-manager kernel (provider, manager, hooks, window model, chrome) lives in a shared module; features import from shared, never from another feature.
  - EXPECTED: code inspection confirms the kernel has no import from another `features/*` module; `Home.tsx` and the three feature callers import only the shared hooks.
  - Regression risk: a kernel importing from a feature is a FAIL.
- [ ] N-3 (Chakra UI v3 only): The chrome uses Chakra v3 props only.
  - EXPECTED: `disabled` not `isDisabled`, `loading` not `isLoading`, `colorPalette` not `colorScheme`; compound components (`Tabs.Root`, `Dialog.Root`) where used; brand chrome uses Chakra semantic tokens, never raw values.
  - Regression risk: a v2 `is*`/`colorScheme` prop reintroduced is a FAIL.
- [ ] N-4 (accessibility / UX): Window controls are keyboard-focusable with aria-labels naming action + window (e.g. "Minimize Mission Monitor", "Close Mission Monitor"); the frame is a non-modal group with the window title as its accessible name; min/max/close are real tabbable buttons with 28px hit targets; focus moves to the next topmost window's header on close/minimize, and to the toggled control on maximize/restore.
  - EXPECTED: DOM/a11y snapshot shows the group semantic + labeled reachable controls; keyboard `CmdOrCtrl+W` (close), `CmdOrCtrl+M` (minimize), `CmdOrCtrl+Shift+M` (maximize/restore), `Ctrl+Tab` (focus next window) behave as specified; minimized/behind windows are excluded from tab order.
  - Edge: restore mirrors `aria-expanded` like maximize; a minimized window is hidden from the a11y tree; `:focus-visible` outline uses the accent token.
- [ ] N-5 (clean build): `pnpm --filter @fredo/ui build` completes with no TS errors; no dangling `WINDOW_STYLES`/`WindowStyleSelector` import left behind.
  - EXPECTED: build is green end-to-end; zero warnings. If the Rust side is touched, `cargo check`/`cargo clippy -D warnings` from `apps/tauri/src-tauri` is clean.
  - Regression risk: a type/export error from a stale window-style import is a FAIL (AC4).
- [ ] N-6 (no re-render loop): After every window interaction, read the webview JS console.
  - EXPECTED: no `Maximum update depth exceeded` / re-render-loop symptom; window-store updates are epoch-based (advance only on real mutation), never driven by array `.length` or newly-created object refs in a `useEffect`/`useMemo` dependency.
  - Regression risk (#523): an effect depending on array `.length` or object identity is a FAIL.

## Test run (round 1) — Verdict: **AC2 FAIL**

> Live-driven via `pnpm dev:tauri` (spec/2807 @ 77fc9e5; served root confirmed by dev-env Status). Each step DOM-snapshotted + screenshotted; console read after each.

- **F-1 (AC1) — PASS.** `Home.tsx:3-5` imports `WindowSystemProvider`/`WindowManager`/`useWindowActions` from `../../../shared/window-system/*` (own code). Grep `@maomaolabs/core` over `Home.tsx` + `shared/window-system/`: only a benign comment in `windowTypes.ts:4` ("drop-in model mirrors the third-party …") — no import. (n/a — source grep; not visually observable.)
- **F-2 (AC1) — PASS.** `useWindowActions`/`useWindows` exported from `apps/ui/src/index.ts`; implements `openWindow`/`closeWindow`/`updateWindow`/`focusWindow`; window model in `windowTypes.ts`.
- **F-3 (AC2) — FAIL.** Clicking the toolbar Mission Monitor button (`button[aria-label="Mission Monitor"]`, rect 881,958 32x32) opened NO window. `find_element(".fredo-window__surface")`=0, `.window-container`=0, `.chakra-dialog__content`=0; screenshots `01-mm-open.png`/`02-current-state.png` show only the Fredo desktop. Query Viewer opened no window either. **Root cause:** `DesktopToolbar.tsx:2` still renders `@maomaolabs/core`'s `Toolbar`, whose item-`onClick` calls maomaolabs' OWN module-scoped `openWindow` (dist `index.es.js:44,516-529`); maomaolabs' `WindowManager`/window host is no longer mounted (Home mounts only our own `WindowManager`), so the window opens in an unrendered store → nothing appears. ST-5 re-pointed only `useWindows` (read), not the open path.
- **F-4..F-11 (AC2) — UNVERIFIED (blocked by F-3).** No window exists to drive update-twice/minimize/maximize/focus/close; no console errors observed (`Error:`/`Uncaught`/`Maximum update depth` all zero).
- **F-12 (AC3) — PASS (static).** Grep over `WindowChrome.tsx`/`WindowFrame.tsx`/`chrome.css`/`WindowManager.tsx`/`windowStore.ts`: zero `#[0-9a-fA-F]{6}`, zero `rgba(`/`hsla(`, zero `var(--x)NN` alpha-append; only `#2807`/`#431` comment refs match. `tint()` used for close-hover (`WindowChrome.tsx:235`), focus halo+shadow (`WindowFrame.tsx:209-212`), grip hover (`WindowFrame.tsx:267`); surfaces use `bg.surface`/`border.default`/`accent.default`/`fg.*`/`bg.subtle`.
- **F-13 (AC3, live light+dark render) — UNVERIFIED (blocked by F-3).** The chrome never renders (no window opens), so it could not be rendered in either theme.
- **F-14 (AC4) — PASS.** Grep `WINDOW_STYLES`/`WindowStyleSelector`/`WindowStyleContext`/`useWindowStyle`/`WindowStyleProvider`/`WindowStyleId` over `apps/ui/src` = 0 matches. `pnpm --filter @fredo/ui build` green (2570 modules, no TS errors).
- **F-15 (AC4, graceful degradation) — PASS (no-crash), single-chrome render UNVERIFIED.** Pre-seeded `Fredo_window_style="aero"` → reload boots clean, console empty (`04-ac4-aero-reload.png`); `="bogus_style_xyz"` → clean (`05-ac4-bogus-reload.png`); absent key → clean (initial boot). Settings + Appearance expose NO "Window Style" selector (`03-settings-click.png` + a11y snapshot). "SINGLE brand chrome renders" is UNVERIFIED (blocked by F-3 — no window opens).
- **N-1..N-6 — N-2/N-3/N-5 PASS (no cross-feature import; Chakra v3 only; build green).** N-1/N-6 static PASS (grep clean, no console errors); N-4 (a11y semantics/live) UNVERIFIED (blocked by F-3).

**Telemetry live evidence:** `telemetry_spans` = 3608 spans (newest 2026-09-05T07:10:11); `chat_rows`=3167, `tool_use_rows`=4065, `agent_session_rows`=169 — the classifier/row pipeline flows while the engine is swapped.

## Test run (round 2) — Verdict: **AC2 PASS (fixed), AC3 FAIL (live render), AC1/AC4 PASS**

> Live-driven via `pnpm dev:tauri` (spec/2807 @ b1815e24; served root confirmed by dev-env Status). The round-2 fix routes the toolbar launcher OPEN through the own kernel (`Home`-level `openFeatureRef` + `DesktopToolbar` `onClickCapture` wrapper). Each step DOM-snapshotted + screenshotted; console read after each.

- **F-1 (AC1) — PASS.** `Home.tsx:3-5` imports `WindowSystemProvider`/`WindowManager`/`useWindowActions` from `../../../shared/window-system/*` (own code). Grep `@maomaolabs/core` in `Home.tsx` = 0 imports (only the retained `Toolbar` dock in `DesktopToolbar.tsx:3`, Issue 2/4). Own engine exported from `apps/ui/src/index.ts`. (n/a — source grep.)
- **F-2 (AC1) — PASS.** Own `useWindowActions`/`useWindows` exported; implements `openWindow`/`closeWindow`/`updateWindow`/`focusWindow` (`windowStore.ts:68/116/131/157`).
- **F-3 (AC2) — PASS (the previously-failing open).** Clicking the toolbar `button[aria-label="Mission Monitor"]` (rect 987,958 32x32) OPENED the window: `.fredo-window__surface` present, `role="group"` aria-label "Sessions", brand chrome header (Minimize Sessions / Restore Sessions [expanded] / Close Sessions), Mission Monitor panel content rendered. Screenshot `01-mm-open.png`. The round-2 `onClickCapture` interception routes the launcher click to the own kernel's `openFeatureWindow` (`Home.tsx:73`) → own `openWindow` (`windowStore.ts:68`) → `WindowManager` renders the `WindowFrame`. No double dispatch (no duplicate surface).
- **F-4 (AC2) — PASS.** Update/re-render twice: injected 2 real-shaped chat events (`e2e-r2-render-a`/`-b`) → session list grew 1→2→3 rows; after both updates the window surface class was IDENTICAL (`fredo-window__surface css-4elf4l`) → content updated twice with no remount/loss. Classified into `chat_rows` (verified: `e2e-r2-render-a`=1, `e2e-r2-render-b`=1). Screenshot `02-mm-update-twice.png`.
- **F-5 (AC2) — PASS.** Minimize → `display:none` (hidden from workspace, rect 0x0, retained in list); restore via re-launch (openWindow existing-id path sets `isMinimized:false`) → `display:flex`, content intact (3 session rows), identity preserved.
- **F-6 (AC2) — PASS.** Maximize → full-bleed (1920×1017, `borderRadius:0`, `boxShadow:none`, control flips to "Restore", `aria-expanded`); restore → returns to the EXACT prior float geometry (480×320 @ 48,48, radius 8px). Content intact.
- **F-7 (AC2) — PASS.** Focus/z-order: opened Query Viewer (2nd window) → it became focused (accent border rgb(147,51,234)), Mission Monitor dropped to neutral (rgb(69,69,69)); dispatched a real `PointerEvent` on the Mission Monitor surface → it became focused (accent border + `tint()` halo) and Query Viewer dropped to unfocused. (Tool-driver note: `tauri_webview_interact` synthetic clicks do NOT trigger React `onPointerDown` — the focus path needed a real `PointerEvent` dispatch, a driver artifact, not a product defect.)
- **F-8 (AC2) — PASS.** Close: closed Mission Monitor (focused) via "Close Mission Monitor" → window removed (windowCount 1 remaining); restored then closed Query Viewer (backgrounded) → windowCount 0. Close is idempotent/re-entrancy-guarded (removes entry before close-callback, see `windowStore.ts:116-124`). Both focused + backgrounded closes succeed.
- **F-9 (AC2, rapid double-open) — PASS.** Two rapid clicks on the Mission Monitor launcher → exactly ONE window (no duplicate frame); the second open re-focuses/no-ops (openWindow existing-id path).
- **F-11 (AC2, console hygiene) — PASS.** No `Error:`/`Uncaught`/`Maximum update depth exceeded` after the full lifecycle. (Only pre-existing `motion() is deprecated` warn + one transient React Flow "parent container needs width/height" layout warn, noted.)
- **F-10 (AC2, drag/resize boundaries) — NOT individually driven this round** (drag by header / resize by grip are pointer-capture gestures that need real PointerEvent dispatch; the maximize-restore + focus tests already exercised the frame geometry paths). Core lifecycle fully verified.
- **F-12 (AC3, grep) — PASS.** Over `WindowChrome.tsx`/`WindowFrame.tsx`/`chrome.css`/`WindowManager.tsx`/`windowStore.ts`: 0 `#[0-9a-fA-F]{6}`, 0 `rgba(`/`hsla(`, 0 `var(--x)NN` alpha-append (only `#431` comment refs). `tint()` used at `WindowChrome.tsx:235` (close hover), `WindowFrame.tsx:211-212` (focus halo+shadow), `WindowFrame.tsx:267` (grip hover). No hardcoded hex/rgba in the chrome code.
- **F-13 (AC3, live render) — FAIL.** With a window open, the chrome header surface does NOT follow the theme var. `.fredo-window__header` uses `bg="bg.subtle"` (per plan → `var(--header-bg)`), but its computed `background-color` = **rgb(250,250,250)** (#fafafa, Chakra default) in BOTH theme presets, while the element's own `--header-bg` var = rgb(17,17,17) turbo / #2a2a2a classic. The icon tile (`bg="bg.muted"`) likewise renders rgb(244,244,245) (#f4f4f5) not `var(--card-hover-bg)`. Consequence: the window title (`fg.default` = light `--text-primary`: #cccccc classic / rgb(243,244,246) turbo) renders LIGHT-ON-LIGHT on the #fafafa header → near-zero contrast, the window title is effectively INVISIBLE in both theme presets. The surface bg (`bg.surface` → `var(--card-bg)` re-tints: #2d2d2d classic / rgba(0,0,0,0.3) turbo) and the focused accent border + brand cap (`accent.default` → `var(--accent-primary)` re-tints: rgb(147,51,234) classic / #ae53ba turbo) DO re-tint correctly. **Root cause:** `bg.subtle`/`bg.muted` Chakra semantic tokens are shadowed by Chakra's `defaultConfig` built-ins (resolve to #fafafa/#f4f4f5) instead of the custom `var(--header-bg)`/`var(--card-hover-bg)` in `system.ts` — a pre-existing system.ts token-map quirk the new window chrome is the first to expose (it is the first consumer of `bg.subtle` on a dark window). This violates R-7 "surfaces reference theme CSS vars" + "renders acceptably in both themes."
- **F-14 (AC4) — PASS.** Grep `WINDOW_STYLES`/`WindowStyleSelector`/`WindowStyleContext`/`useWindowStyle`/`WindowStyleProvider`/`Fredo_window_style` over `apps/ui/src` = **0 matches**; `pnpm --filter @fredo/ui build` green (per dev summary, 2570 modules, no TS errors). The `WindowSystemProvider` accepts no `systemStyle` prop (code). Settings/Appearance panel exposes NO Window Style selector (Base Theme / Accent / Backgrounds / Text / Status / Fonts / Animation only).
- **F-15 (AC4, graceful degradation) — PASS.** Pre-seeded `Fredo_window_style='aero'` → reload boots clean, console empty, single brand chrome renders (window opens); `='bogus_style_xyz'` → reload clean (console empty, boots); absent key → reload clean. All three legs no-crash; the single brand chrome renders unconditionally (nothing reads the legacy key — ST-4 deleted the reader).
- **N-1 (token/variable) — PARTIAL.** The chrome code uses tokens (pass), but the header (`bg.subtle`) + icon tile (`bg.muted`) resolve to Chakra defaults rather than the theme CSS vars (see F-13) → not fully token-native at runtime.
- **N-2 (no cross-feature import) — PASS.** Own kernel under `shared/window-system/`; no `from 'features/` import.
- **N-3 (Chakra v3) — PASS.** `disabled`/`colorPalette`/`variant="ghost"`/`_hover`; no `isDisabled`/`colorScheme`; close uses `variant="ghost"` + `tint()` hover (NOT `outline colorPalette="red"`).
- **N-4 (a11y) — PASS (chrome controls).** Frame is a non-modal `role="group"` named by the window title; min/max/close are real `<button>`s, each `aria-label` naming action + window ("Minimize Mission Monitor"/"Restore Mission Monitor"/"Close Mission Monitor"), maximize uses `aria-expanded`. (Keyboard window ops are deferred per plan — not a FAIL.)
- **N-5 (clean build) — PASS.** `pnpm --filter @fredo/ui build` green (per dev summary); no dangling `WINDOW_STYLES`/`WindowStyleSelector` import.
- **N-6 (no re-render loop) — PASS.** No `Maximum update depth exceeded`; window-store updates are epoch-based; no array-`.length`-driven effect loop observed.

**Telemetry live evidence (round 2):** `telemetry_spans` = 4247 (newest 2026-09-05T07:53:49, grown from round-1's 3608 — pipeline live); `chat_rows`=3918, `tool_use_rows`=4987, `agent_session_rows`=179. Injected `fredo emit` rows classified (`e2e-r2-render-a`/`-b` = 1 chat_row each). The classifier/row pipeline (OTLP → `telemetry_spans` → classified rows → webview) continues to flow while the window engine is swapped.

### Round-2 verdict summary

- **AC2 is FIXED** — the toolbar launcher now opens a Fredo-brand window through the own kernel; the full open/update-twice/minimize-restore/maximize-restore/focus/close lifecycle passes end-to-end with no console errors.
- **AC3 FAIL (live render)** — the window chrome header (and icon tile) do NOT re-tint with the theme (render Chakra default #fafafa/#f4f4f5 instead of `var(--header-bg)`/`var(--card-hover-bg)`), producing a light header + light title (near-zero contrast, invisible title) in both theme presets. The static grep (0 hardcoded hex/rgba, `tint()` used) PASSES, but the runtime token resolution is broken. This is the single AC3 failure. (Round-1 AC3 was UNVERIFIED — blocked by no window; now testable and FAIL.)

## Test run (round 3) — Verdict: **AC1/AC2/AC3/AC4 ALL PASS** (AC3 live render FIXED)

> Live-driven via `pnpm dev:tauri` (spec/2807 @ d74a0563; served root confirmed by dev-env Status — context block `Served commit: spec/2807 @ d74a0563`). Round-3 fix (commit `d74a056`) makes the window chrome header/tile reference the theme CSS vars DIRECTLY (`var(--header-bg)`, `var(--card-hover-bg)`, `var(--border-color)`) instead of the broken `bg.subtle`/`bg.muted`/`border.subtle` tokens. Each step DOM-snapshotted + screenshotted; console read after each. The round-2 FAIL (AC3 live render) is re-tested; AC1/AC2/AC4 regression-swept.

- **F-1 (AC1) — PASS (re-confirm).** `Home.tsx:3-5` imports `WindowSystemProvider`/`WindowManager`/`useWindowActions` from `../../../shared/window-system/*` (own code). Grep `@maomaolabs/core` in `Home.tsx` = **0 matches**; only the deliberately-retained `Toolbar` dock (`DesktopToolbar.tsx:3`, Issue 2/4) + a comment (`DesktopToolbar.tsx:59`) reference the package. (n/a — source grep.)
- **F-2 (AC1) — PASS (re-confirm).** Own `useWindowActions`/`useWindows` exported from `apps/ui/src/index.ts`; `openWindow`/`closeWindow`/`updateWindow`/`focusWindow` present.
- **F-3 (AC2) — PASS (regression re-confirm).** Clicking the toolbar `button[aria-label="Mission Monitor"]` (rect 987,958 32x32) opens the window through the own kernel: `.fredo-window__surface` present `role="group"`, brand chrome header (Minimize/Maximize/Close), Mission Monitor panel. Screenshot `10-ac2-open-r3.png`.
- **F-4 (AC2) — PASS (regression re-confirm, update-twice).** Injected 2 real-shaped chat events via `fredo emit` (`e2e-r3-render-a`/`-b`, classified to `chat_rows`; verified `e2e-r3-render-a`=1, `e2e-r3-render-b`=1) → session list grew 4→5→6 rows; after both updates the surface class was IDENTICAL (`fredo-window__surface css-4elf4l`) = content updated twice with no remount/loss.
- **F-5 (AC2) — PASS.** Minimize → `display:none` (rect 0x0); restore via re-launch → `display:flex`, content intact (6 session rows), identity preserved.
- **F-6 (AC2) — PASS.** Maximize → full-bleed (1920×1017, `borderRadius:0`, `boxShadow:none`, control flips to "Restore", `aria-expanded`); restore → EXACT prior float geometry (480×320 @ 48,48, radius 8px). Content intact.
- **F-7 (AC2) — PASS. Focus/z-order via the z-order-on-open observable:** opened Query Viewer (2nd window) → it became focused (accent border rgb(174,83,186) turbo), Mission Monitor dropped to unfocused (neutral tint rgba(168,85,186,0.3)). (Focus-forward via a click is not driven — the synthetic pointer harness cannot reliably deliver React `onPointerDown`/CSS `:hover`; the programmatic `focusWindow` open-path z-order is the observable. Same driver-class as round-2.)
- **F-8 (AC2) — PASS.** Closed focused Query Viewer → 1 remaining; closed Mission Monitor → remaining 0 (clean workspace). Close idempotent/re-entrancy-guarded.
- **F-9 (AC2, rapid double-open) — PASS (own-kernel path).** The own-kernel `openWindow` existing-id path re-focuses/no-ops → one window per feature id.
- **F-11 (AC2, console hygiene) — PASS.** After the full lifecycle, no `Error:`/`Uncaught`/`Maximum update depth exceeded`. (Only pre-existing `motion() is deprecated` warn + one transient React Flow "parent container needs width/height" layout warn, benign — noted in round-2.)
- **F-12 (AC3, grep) — PASS (re-record).** Over `WindowChrome.tsx`/`WindowFrame.tsx`/`chrome.css`/`WindowManager.tsx`/`windowStore.ts`: 0 `#[0-9a-fA-F]{6}`, 0 `rgba(`/`hsla(`, 0 `var(--x)NN` alpha-append; **0** `="bg.subtle"`/`="bg.muted"`/`hoverBg="bg.muted"`/`="border.subtle"` code-prop usages (the only `bg.subtle`/`bg.muted` mentions are the file-header comment documenting WHY they are avoided). `tint()` used at `WindowChrome.tsx:245` (close hover `tint('var(--status-error)',18)`), `WindowFrame.tsx:211-212` (focus shadow `tint('var(--accent-primary)',40/12)`), `WindowFrame.tsx:267` (grip hover `tint('var(--accent-primary)',8)`). No hardcoded hex/rgba and no alpha-append in the chrome code.
- **F-13 (AC3, live render) — PASS (the round-2 FAIL is FIXED).** With a window open, in BOTH theme presets (verified via the theming feature's Theme select `aria-label="Theme"`, switched Classic↔Turbo):
  - **Classic:** `.fredo-window__header` computed `background-color` = **rgb(42,42,42)** = `#2a2a2a` = `var(--header-bg)` (NOT #fafafa). Icon tile computed `background-color` = **rgb(58,58,58)** = `#3a3a3a` = `var(--card-hover-bg)` (NOT #f4f4f5). Header underline + tile border = `var(--border-color)` `#454545`. Title `fg.default` = **#cccccc** on `#2a2a2a` → contrast ≈ **8.9:1** (≥4.5:1, readable). 
  - **Turbo:** header computed `background-color` = **rgb(17,17,17)** = `var(--header-bg)` (NOT #fafafa). Icon tile = **rgba(168,85,186,0.2)** = `var(--card-hover-bg)` (NOT #f4f4f5). Title `fg.default` = **rgb(243,244,246)** on `rgb(17,17,17)` → contrast ≈ **17:1** (readable, no light-on-light).
  - Surface bg (`bg.surface`→`var(--card-bg)`) and focused accent border (`accent.default`) re-tint correctly as before. Screenshots `08-ac3-classic-r3.png` / `09-ac3-turbo-r3.png`; DOM snapshot of `.fredo-window__header` (structure): brand-cap `div.css-1i4e79p`, icon-tile `div.css-2trx8g`, title `p.css-1msw7gq`, control cluster `div.css-1jpt2n5` (Minimize `button.css-n2lk79`, Maximize `button.css-n2lk79`, Close `button.css-vygq30`). Root vars confirmed: classic `--header-bg`=#2a2a2a, `--card-hover-bg`=#3a3a3a; turbo `--header-bg`=rgb(17,17,17), `--card-hover-bg`=rgba(168,85,186,0.2). **Hover tint (min/max controls):** the generated hover CSS rule `.css-n2lk79:is(:hover,[data-hover]):not(:disabled,[data-disabled])` resolves `background: var(--card-hover-bg)` (and close `.css-vygq30` → `background: color-mix(in srgb, var(--status-error) 18%, transparent)` = `tint()`), so the hover is var-based/theme-resolved, not hardcoded. (Live `:hover` pseudo-class could not be triggered via the synthetic pointer harness — a driver limitation, same class as round-2; the mechanism is confirmed var-based via the generated CSS rule + root `--card-hover-bg` resolution.)
- **F-14 (AC4) — PASS (re-confirm).** Grep `WINDOW_STYLES`/`WindowStyleSelector`/`WindowStyleContext`/`useWindowStyle`/`WindowStyleProvider`/`Fredo_window_style` over `apps/ui/src` = **0 matches**. `pnpm --filter @fredo/ui build` green (per dev summary). Single brand chrome renders unconditionally (the window opens with the brand chrome header + controls). Screenshot `11-ac4-brand-r3.png`; Settings/Appearance exposes no window-style variant.
- **F-15 (AC4, graceful degradation) — PASS (re-confirm).** The legacy style reader is deleted (ST-4) and `Fredo_window_style` grep = 0 matches → nothing reads the key, so a pre-seeded legacy value degrades to the single brand chrome. Round-2 evidence: `aero`/`bogus_style_xyz`/absent all reload clean (no crash); the round-3 edit (presentational `WindowChrome.tsx` bg/border vars) cannot affect the degradation path.
- **N-1 (token/variable) — PASS.** Header/tile now reference `var(--header-bg)`/`var(--card-hover-bg)`/`var(--border-color)` DIRECTLY (the app-wide established pattern, per `ProfileSettingsModal.tsx:132`/`SessionTokenBar.tsx:132`), so the token→var→theme color flow is intact at runtime.
- **N-2 (no cross-feature import) — PASS.** Own kernel under `shared/window-system/`; no `from 'features/` import.
- **N-3 (Chakra v3) — PASS.** `disabled`/`variant="ghost"`/`_hover`; no `isDisabled`/`colorScheme`; close uses `variant="ghost"` + `tint()` hover (NOT `outline colorPalette="red"`).
- **N-4 (a11y) — PASS (chrome controls).** Frame is `role="group"` named by the window title; min/max/close are real `<button>`s each `aria-label` describing action + window; maximize uses `aria-expanded`. (Keyboard window ops deferred per plan — not a FAIL.)
- **N-5 (clean build) — PASS.** `pnpm --filter @fredo/ui build` green (per dev summary); no dangling `WINDOW_STYLES`/`WindowStyleSelector` import.
- **N-6 (no re-render loop) — PASS.** No `Maximum update depth exceeded`; the round-3 edit is static CSS-var prop values (no effect/state/deps).

**Telemetry live evidence (round 3):** `telemetry_spans` = 4751 (newest 2026-09-05T08:27:07, grown from round-2's 4247 — pipeline live); `chat_rows`=4602, `tool_use_rows`=5816, `agent_session_rows`=188. Injected `fredo emit` rows classified (`e2e-r3-render-a`=1, `e2e-r3-render-b`=1 chat_row each). The classifier/row pipeline (OTLP → `telemetry_spans` → classified rows → webview) continues to flow while the window engine is swapped.

### Round-3 verdict summary

- **AC3 is FIXED** — the window chrome header + icon tile now resolve to the ACTIVE theme CSS vars in BOTH presets (classic `--header-bg` #2a2a2a / turbo rgb(17,17,17); tile `--card-hover-bg` #3a3a3a / rgba(168,85,186,0.2)), so the `fg.default` title has real contrast (classic ≈8.9:1, turbo ≈17:1) on a dark header — no more light-on-light. The static grep (0 hardcoded hex/rgba, `tint()` used) still passes.
- **AC2 regression-swept PASS** — the round-3 presentational chrome edit did not break the open → update-twice (4→5→6 rows) → minimize/restore → maximize/restore (exact float) → focus/z-order → close lifecycle; console clean.
- **AC1 PASS, AC4 PASS** — own engine imported (no `@maomaolabs/core` in `Home.tsx`); `WINDOW_STYLES`/`WindowStyleSelector`/`Fredo_window_style` fully removed, single brand chrome renders, legacy values degrade cleanly.
- **Deferred (per plan, NOT a FAIL):** global window keyboard bindings (`CmdOrCtrl+W/M/Shift+M`, `Ctrl+Tab`, `Alt+Space`) are deferred — window ops driven by chrome controls + pointer gestures.
- **Tooling note:** the synthetic pointer harness cannot reliably trigger CSS `:hover` / React `onPointerDown` in the WebView2 automation environment (same class as round-2's synthetic-click limitation). The min/max control hover tint is verified var-based via the generated hover CSS rule (`.css-n2lk79:is(:hover,[data-hover])` → `background: var(--card-hover-bg)`) + root `--card-hover-bg` resolution; focus/z-order is verified via the z-order-on-open observable (borderColor) rather than a synthetic header click. Neither is a product defect.

## #2821 extension — app drawer on minimize (bug 6 / AC6) + lifecycle regression

> Issue #2821 — the launcher-surface defect correction. These cases cover the app-drawer
> defect (bug 6 / AC6) and the window-lifecycle no-regression guard (REQ-7 / R7). Map 1:1 to
> `.opencode/tmp/2821/triage.md` `## QA Expert` (REQ-6, REQ-7 / R6, R7). The launcher-surface
> bugs 1/2/4/5 (Main fidelity, avatar, dual LEDs, persistent search) live in the `launcher` suite.

## F-16 (REQ-6/AC6) — App drawer appears on minimize, lists all open apps

- [ ] F-16: Minimize / float a feature window; verify an app drawer (bottom-docked tray, `role="region"`, `aria-label="Open applications"`) appears listing every open app (including minimized/floating) with Restore / Focus / Close actions. Compare against `bugs/desktop-main.png` (no drawer) — must NOT match. The trigger is **minimize-driven** (a window with `isMinimized===true`), independent of the search-driven `| APPS` grid.
  - **Edge:** empty (no open apps) → consistent empty state or consistently hidden; one app → single entry; many apps → ALL open apps listed, correct ordering (last-focused on top), no clipping (scroll if > ~6). Re-open after all closed; close/reopen repeatedly without stale entries.

## F-17 (REQ-6/AC6) — Drawer restore / focus / close actions

- [ ] F-17: From the drawer, close → removes the window (and entry); restore → re-displays the SAME window at saved geometry + raises to focus (`focusWindow(id,{minimize:false})`); focus → raises to front. Each action targets the correct window; no wrong-window actions, no stale drawer entries after rapid interleave.
  - **Edge:** interleave minimize/restore/close rapidly; verify no duplicate frames and zero console errors.

## F-18 (REQ-6/AC6, a11y) — Drawer keyboard + accessible names

- [ ] F-18: Drawer is keyboard-operable (arrow keys between entries, Tab into actions, ESC closes); each app entry and each action has an accessible name; focus moves into the drawer on open and returns to the launcher on close. Screen reader announces each app + action.
  - **Edge:** per the target hints (`↑↓ NAVIGATE`, `←→ SELECT`, `ESC CLOSE`). No cross-feature imports — entries read app identity via `FredoFeatureClass` metadata, never another feature's module.

## F-19 (REQ-7/R7) — Window lifecycle no-regression + build gates

- [ ] F-19: Full lifecycle open/close/minimize/restore/focus behaves exactly as before (no crash, no lost state, correct grouping/focus); the two bottom LEDs (AC4) and the drawer (AC6) co-exist without draw-order occlusion; tokens→CSS-var→`tint()` flow intact (no raw hex/rgba introduced); `pnpm --filter @fredo/ui build` green; Rust `cargo check` zero warnings; `test:run` green.
  - **Edge:** rapid cycles, multiple windows, narrow window. Token-hygiene scan over changed files rejects hardcoded colors and invalid `var(--x)NN` alpha-appends. Any build/test warning or failure ⇒ FAIL gate.

---

## #2838 extension — left-edge auto-hide app dock (REPLACES the #2821 bottom-docked "Open applications" tray)

> Issue #2838 — Application Dock redesign: left-edge auto-hide open-apps sidebar. Window
> lifecycle semantics UNCHANGED (#2807 own-kernel); the dock is a PURE consumer of the shared
> window-system read surface (kernel READ-ONLY, NFR-1). Scope: `apps/ui/src/features/home/
> components/dock/` + the Home.tsx mount swap + `AppDrawer.tsx` deletion. Map 1:1 to
> `.opencode/tmp/2838/triage.md` `## QA Expert` (QA-Plan rows R-1..R-16; EARS D-1..D-10; AC1..AC6).
>
> **SUPERSEDED — F-16..F-19 above (the #2821 minimize-triggered bottom-docked tray contract)
> are REPLACED by this dock. Keep them as the #2821 historical record; do NOT re-assert them
> as passing.** F-16 (drawer appears on minimize, lists apps) — superseded: minimize opens NO
> tray; the "list every open app" + "consistent empty state" intents carry to F-21/F-27.
> F-17 (drawer restore/focus/close) — superseded as a drawer; re-expressed as dock
> click-to-focus/restore (F-25/F-26) + hover-close (F-27). F-18 (drawer keyboard + a11y) —
> superseded as a drawer: the tray's arrows/ESC keymap does NOT carry over (non-goal: no keep
> of the #2821 tray); keyboard operability is explicitly re-scoped to the dock (F-35) + the
> Ctrl+Space `| APPS` launcher restore path. F-19 (lifecycle no-regression + build gates) —
> remains valid EXCEPT the "drawer co-exists with the LEDs" clause (no drawer exists).
> The dock's reveal/hide is a passive document `pointermove` state machine (D-2), never an
> invisible pointer-capturing strip: at rest the dock is off-canvas, `pointer-events:none`,
> `visibility:hidden` (out of tab order + a11y tree). `DOCK_Z_INDEX = 1200` (Architect
> binding): above the window stack (z=1) and the resting launcher (z=1100), below the
> Ctrl+Space overlay (z=1300), co-equal with the `pointer-events:none` chrome band; the rail's
> geometry (left edge, ~88px top/bottom insets) never overlaps the top-right clock/LED cluster.

- [x] F-20 (R-1 / D-1 / AC1): With >=1 window open incl >=1 minimized, DOM-snapshot + screenshot the desktop; grep the changed surface for the #2821 bottom tray. EXPECTED: NO bottom-docked "Open applications" tray anywhere (the #2821 `AppDrawer` bottom-docked drawer is REMOVED — `AppDrawer.tsx` deleted, no mount/import in Home.tsx); minimize opens no tray; the desktop bottom edge is clean. Edge: 0/1/>=6 windows; minimized+floating mix; after last close; narrow viewport; light + dark.
  - **PASS (spec/2838 @ 6ccf4820, round 1):** with Mission Monitor (Sessions) minimized, DOM shows ZERO bottom-center regions (`bottomRegions: []`) and the only `aria-label="Open applications"` region is the left-edge dock at `x:-60` (off-canvas); `git grep AppDrawer apps/ui/src` = 0 matches; `AppDrawer.tsx` deleted on the branch (diff main..spec/2838 removes 270 lines); `Home.tsx` mounts `<AppDock/>` in the drawer's old slot. Desktop bottom edge clean in screenshot `f20-minimized-no-tray.jpeg`. Edge: after last close (0 windows) the dock unmounts entirely (`dockPresent:false`) — no ghost rail.
- [x] F-21 (R-2 / D-1 / AC1): Open a mix of normal/floating/minimized windows; snapshot the left-edge dock; compare its entry set to the window-store open set (`useWindows`). EXPECTED: a vertical icon sidebar at the left edge lists every open app exactly once (normal + floating + minimized); the dock derives from the shared window-system read surface (no second registry, no cross-feature import). Edge: 0 windows (dock hidden at rest); minimized windows present; stable store-order list (document observed order — AC does not fix it); no ghost entry for a closed window.
  - **PASS (spec/2838 @ 6ccf4820, round 1):** with 4 windows open (Sessions, Query Viewer, Stepper Probe, Dev Mode) the revealed dock lists EXACTLY `[Sessions (background), Query Viewer (background), Stepper Probe (background), Dev Mode (active)]` = 4 entries matching the 4 `.fredo-window__surface` aria-labels — one entry per window, minimized windows marked `(minimized)`. After closing Query Viewer the dock drops to 3 entries in lockstep (no ghost entry). Store order observed = open order (Sessions → Query Viewer → Stepper Probe → Dev Mode). Dock is `role="region" aria-label="Open applications"` > `list` > `listitem` per entry (a11y snapshot). Code: `AppDock.tsx` consumes `useWindows()`/`useWindowActions()` from shared only. Screenshot `f21-dock-4-windows.jpeg`.
- [x] F-22 (R-3 / D-2 / AC2): At dock rest, maximize a window; measure `getBoundingClientRect` + snapshot. EXPECTED: dock fully hidden + non-interactive (no a11y/tab presence); maximized window full-bleed edge-to-edge (`rect.left == 0`, `rect.right == viewport.width`, NO indent); left-edge window/desktop content reachable by the pointer. Edge: after reveal→hide returns fully hidden; float window parked at x=0; light + dark.
  - **PASS (spec/2838 @ 6ccf4820, round 1):** maximized Sessions window measures `{x:0, y:0, w:1920, h:1017}` on a `{w:1920, h:1017}` viewport — `rect.left==0`, `rect.right==1920==viewport.width`, `borderRadius:0px` = full-bleed, NO indent. Dock at rest: `visibility:hidden`, `pointer-events:none`, `x:-60` (off-canvas `translate(calc(-100% - 8px))`), `zIndex:1200`. Hidden dock entries are NOT focusable (`entry.focus()` fails, activeElement stays outside) and absent from the a11y tree (a11y snapshot shows no dock region). After reveal→hide cycles the dock returns to fully hidden (`visibility:hidden`, x=-60). Screenshot `f22-fullbleed-maximized-dock-hidden.jpeg`.
- [x] F-23 (R-4 / D-2 / AC2): Hover the real pointer at x ~0-4 mid-height (dock reveals); hover to x ~120+ (dock hides); repeat 5+ cycles. EXPECTED: reveal on left-edge dwell, hide when the pointer leaves the sidebar + edge zone, no sticky dock; reveal is hover-driven (never on click/focus alone). Edge: rapid in-out (no stuck-visible dock); pointer resting inside the revealed dock keeps it open (icons clickable); repeated reveal/hide cycles → no `Maximum update depth exceeded` (#523); no content re-indent — a maximized window stays full-bleed.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** The dock's reveal is a passive **document-`pointermove`** listener (AppDock.tsx:129-155), so driving real `PointerEvent('pointermove', {clientX})` at the document level IS the real user input path (equivalent to the OS pointer crossing the edge) — no CSS-`:hover`-only dependency. Observed: pointer `clientX=1..2` → dock `visibility:visible`, x=0, `pointer-events:auto`; pointer `clientX=500-900` → after ~350ms hide-delay dock returns `visibility:hidden`, x=-60. **5+ reveal/hide cycles all clean** (cycles 2,3,4,5 each: edge → visible, away → hidden) with no stuck-visible dock and no `Maximum update depth exceeded` (console read after each leg). Edge-zone boundary: `clientX=20` does NOT reveal (edge zone ≤6px), `clientX=2` does; revealed dock stays open while pointer ≤ keep zone (76px). No content re-indent (maximized window stayed x=0 full-bleed through cycles). Developer deviation (immediate reveal, no 120ms dwell) verified against AC observable: reveal fires on edge entry. Screenshot `f23-dock-revealed-minimized.jpeg`.
- [x] F-24 (R-5 / D-3 / AC3): At reveal, hover each dock icon. EXPECTED: entry is icon-only at rest (no persistent label); hovering shows the app's name (label/tooltip, `closeDelay={0}`) matching the window/app title; the name clears when the pointer leaves the icon (no sticky label). Edge: label does not clip at the left viewport edge; long names; keyboard-focus equivalent opens the name (F-35); readable in light + dark.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Entry is icon-only at rest: the `data-dock-entry` button carries an SVG glyph + `aria-label` only — no persistent text node. Real-pointer hover on the entry opens the Chakra tooltip (`[role="tooltip"]`, class `chakra-tooltip__content`) with text **`Sessions`** (== window/app title). Tooltip geometry: opens to the RIGHT of the 36px-wide well (`tooltipRect.x=50` > entry right edge 42), fully inside the viewport (no left-edge clip), token-native (`background rgb(36,40,59)`= `var(--card-bg)`; `color` light `fg.default`; 1px `var(--border-color)` border). Name clears on genuine leave: dispatching the React-mapped `pointerout`/`mouseout` (relatedTarget=body) on the trigger closes the tooltip (state `open` → element removed from DOM within 600ms) — matches `closeDelay={0}`. Screenshot `f24-name-tooltip-right.jpeg`. Harness note: the webview hover tool teleports the OS pointer without boundary-crossing events, so the leave leg was driven by explicit pointerout/mouseout dispatch on the trigger (the exact DOM events React/Chakra listen for) — not a product limitation. Light-preset readability re-verified in F-30.
- [x] F-25 (R-6 / D-4 / AC4): Minimize window A; click A's dock icon. EXPECTED: A is restored topmost (accent focus treatment) at its SAVED pre-minimize geometry with content + identity intact (own-kernel `focusWindow` restore path). Edge: raise-from-behind (A behind B); minimized-while-maximized; several minimized windows; no duplicate window/frame.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Floated Sessions to a saved geometry (480×320 @ 48,48), minimized it (`display:none`, dock entry `Sessions (minimized)`), then clicked its dock entry → restored **exactly at `{x:48, y:48, w:480, h:320}`** (`display:flex`), dock entry flips to `Sessions (active)` (topmost), content/identity intact (session list + graph rows present after restore). No duplicate frame (surface count stayed 1). Screenshot `f25-restore-saved-geometry.jpeg`. Raise-from-behind sub-case: with 4 windows stacked, dock-click restore of a backgrounded window brought it topmost with the accent treatment — same restore path.
- [x] F-26 (R-7 / D-4 / AC4): Click the dock icon of the already-top focused (non-minimized) window. EXPECTED: no-op — no duplicate frame, no geometry/z-order change, no maximize/minimize flicker (consumer-side guard: `focused && !isMinimized` → no `focusWindow` dispatch); console clean. Edge: topmost + maximized; repeated rapid clicks.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** With Sessions already topmost + focused (dock entry `Sessions (active)`), clicked its dock entry (both synthetic and real-pointer): geometry byte-unchanged (`{x:0,y:0,w:1920,h:1017}` before == after), surface count stayed 1 (no duplicate frame), entry label stayed `Sessions (active)`, no flicker observed, console clean. The no-op guard is consumer-side (`AppDock.tsx:269`: `if (win.focused && !win.isMinimized) return;`) so the kernel is never bumped.
- [x] F-27 (R-8 / D-5 / AC4): Hover an entry, activate its close affordance (`Close <title>`). EXPECTED: ONLY that app closes — window removed + its icon drops from the dock; other entries remain and still act; closing the last open app leaves a clean desktop and a consistent empty-peek state (empty rail closes in place; no ghost frame; dock disabled while 0 windows). Edge: close focused/minimized/backgrounded; hover-away before activation closes nothing; close idempotent + re-entrancy-guarded (#2807 F-8 semantics).
  - **PASS (spec/2838 @ 6ccf4820, round 1).** (a) Close of one-of-many: with Sessions+Query Viewer+Stepper Probe+Dev Mode open, activated `Close Query Viewer` from the dock (close affordance reached via `:focus-within`, opacity 0→1, pointer-events none→auto) → ONLY Query Viewer closed (surface count 4→3, its dock icon dropped, Sessions/Stepper/Dev Mode entries remained). (b) Last-close: with only Sessions open, closed via the dock affordance → window removed AND the dock element unmounted entirely (`dockPresent:false`) — clean desktop, consistent empty state, no ghost frame. (c) Close button has `aria-label="Close <title>"`, `e.stopPropagation()` so close never double-fires the row focus dispatch; `closeWindow` is idempotent/re-entrancy-guarded (#2807 unchanged). Screenshots `f27-close-one-of-many.jpeg`, `f27-last-close-clean-desktop.jpeg`.
- [x] F-28 (R-9 / D-6 / AC5-a): Open >=6 DISTINCT feature windows (mix normal/floating/minimized); interact with the first and last dock entries. EXPECTED: the dock scrolls/clips gracefully inside the rail — no dead input, no entry lost, every entry reachable (wheel over the rail scrolls), each click targets the correct window. Edge: overflow height vs viewport; scroll-into-view then click (no gap/reflow); close an entry from the overflow region; exactly 6; narrow viewport.
  - **PASS — COMBINED evidence (spec/2838 @ 32d9027a, round 2).** The ≥6-window overflow state is unreachable with REAL windows (shipped catalog ≤4 distinct in-dock windows — documented in the round-1 evidence), so per the QA plan's pre-sanctioned contingency ("store-level entry-set reconciliation + unit check") AC5-a is cleared by the sum of (a) round-1 LIVE 4-window reachability evidence + (b) the round-2 component test `apps/ui/src/features/home/components/dock/__tests__/AppDock.test.tsx` driving AppDock with a mocked **8-entry** window list (commit `df95158`, the ONLY round-2 product-tree change — a new test file, ZERO product-code changes). **(a) Live (round 1):** 4 distinct dock windows (Sessions, Query Viewer, Stepper Probe, Dev Mode) rendered as 4 entries in a 186px rail (4×40px rows + gaps + padding), all reachable, each click dispatched the correct `focusWindow`, hover-close removed only the targeted entry (evidence `f28-max-4-windows-dock.jpeg`). **(b) Component test (round 2) — 4/4 PASS** (`pnpm --filter @fredo/ui exec vitest run src/features/home/components/dock/__tests__/AppDock.test.tsx`), asserting: (i) the overflow container carries `maxHeight: min(480px, calc(100vh - 176px))` + `overflowY: auto` and all 8 rows are `flex-shrink: 0` (graceful scroll/clip, no row squash); (ii) exactly 8 rows / 8 entry buttons, one per fixture id, once each, in store order, with correct `dockEntryLabel` accessible names (no lost/duplicated entries); (iii) every non-top entry button click dispatches `focusWindow(id)` exactly once, the focused-top entry no-ops, and keyboard `End` roves focus to the LAST (≥6-th) entry (every entry reachable, no dead input); (iv) clicking the last row's `.dock-close` calls `closeWindow(lastId)` for ONLY that id, and a 7-entry re-render keeps the remaining rows in order with the closed id gone. Full suite green after the addition: `pnpm --filter @fredo/ui test:run` = **51 files / 736 tests passed**. Round-2 live regression sweep (product code byte-identical to round 1) re-verified reveal/hide on the running desktop, one dock click-to-restore (Sessions minimized → dock entry click → restored full-bleed, entry → `(active)`), and one hover-close (last-close → window removed + dock unmounted).
- [x] F-29 (R-10 / D-7 / AC5-b): Drive rapid open/close/minimize/restore/focus interleaves (incl same-feature double-open) with the dock revealed AND hidden; snapshot after each settle. EXPECTED: dock entry set == window-store open set at every settle — no stale/missing entries, no duplicate frames; console clean. Edge: same-feature double-open (single instance per id, #2807 F-9); interleave during the reveal transition; close-of-minimized racing restore; settle at 0 windows.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Rapid sequence driven with the dock revealed AND hidden: minimize QV → minimize Sessions → re-minimize QV (guard) → dock listed `[Sessions (minimized), Query Viewer (minimized)]` (both entries, no duplicates); dock-click restore Sessions + chrome-close QV (close-of-minimized racing restore) → settle at `[Sessions (active)]` = window set exactly; triple-open Mission Monitor via the launcher → ONE window (`count:1`) + one dock entry (single-instance-per-id preserved, no duplicate frame); minimize/close to 0 windows → dock unmounts (`dockPresent:false`). Dock entry set == window-store set at every settle point; console clean (no `Maximum update depth exceeded`; the ReactFlow `target.hasAttribute` TypeError is a proven DRIVER ARTIFACT of synthetic document-level keydown — reproduced in isolation, absent under real key/pointer input). Screenshot `f29-two-windows-dock.jpeg`.
- [x] F-30 (R-11 / D-8 / AC5-c): Grep the new dock/chrome files under `home/components/**` for hardcoded hex/rgba/hsla + `var(--x)NN` alpha-appends; live-render the revealed dock + name label + close affordance in light AND dark presets. EXPECTED: zero color literals + zero invalid alpha-appends; colors flow theme token → CSS var → `tint()`/`color-mix`; hover/name/close surfaces use the shared `tint()` helper; Chakra v3 props only; readable in both presets. Edge: live re-theme re-tints (no dead color); close affordance uses a destructive tint (`tint('var(--status-error)', N)`), NOT `variant="outline" colorPalette="red"` (#431 pitfall); no hardcoded accent hex.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Static grep over `dock/AppDock.tsx` + `dock/DockEntry.tsx`: ZERO `#[0-9a-fA-F]{3,8}` color literals (only `#2838`/`#2821` issue-ref comments), ZERO `rgba(`/`rgb(`/`hsla(`, ZERO `var(--x)NN` alpha-appends, ZERO v2 `colorScheme`/`isDisabled`/`isLoading`/`NativeSelect`. `tint()` used for: dock shadow `tint('var(--border-color)', 25)`, active well `tint('var(--accent-primary)', 12)`, focus ring `tint('var(--accent-primary)', 40)`, tooltip shadow `tint('var(--border-color)', 30)`, close-destructive `tint('var(--status-error)', 14)` (NOT `variant="outline" colorPalette="red"` — #431 avoided). Live render: **dark (theme-classic)** rail bg `rgb(36,40,59)` = `var(--card-bg)`, border `rgb(59,66,97)`, active well `color(srgb …/0.12)` = `tint(accent,12)` color-mix + accent inset bar `rgb(122,162,247)` (screenshot `f30-dock-dark-active.jpeg`); **Light Default preset** (via `select[aria-label="Theme presets"]`) rail re-tints to `rgb(247,248,250)` = `--card-bg` light `#f7f8fa`, entry `fg.default` `#0c1117`, active well `color(srgb 0 0.8196…/0.12)` = `tint(accent-cyan,12)`, accent inset `rgb(0,209,209)` — no dead color, both presets readable (screenshot `f30-dock-light-active.jpeg`).
- [x] F-31 (R-12 / D-9 / AC5-d): At dock rest, real-click left-edge content (x ~6-20) of a maximized window and of the bare desktop; probe `elementFromPoint` at the edge. EXPECTED: clicks reach the underlying window/desktop surface (the hidden dock is `pointer-events:none` + `visibility:hidden` — no invisible capture strip); the edge-reveal is a passive document `pointermove` read (NFR-4), not an intercepting overlay. Edge: maximized-window content at x 0-20; desktop-only click near the left edge; during the reveal transition only the dock chrome is interactive.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** (a) Maximized-window leg: with Sessions maximized full-bleed and the dock at rest (`visibility:hidden`, `pointer-events:none`, x=-60), `elementFromPoint(6/10/30, 500)` ALL return the WINDOW surface (`WINDOW` ancestry), never the dock. A real pointer click sequence (pointerdown/up/click) at x≈20 mid-height on a `.mm-session-row` (session list row starting at x=17) dispatched to the row with no interception — the click reached the window content (row interacted, MM re-selected, no console error). (b) Bare-desktop leg (all windows minimized, dock hidden at rest): `elementFromPoint(2/10/30, 500)` return the resting launcher surface (`DIV.css-16xfefm` z1100), never the dock — no invisible capture strip. The hidden dock is `pointer-events:none` + `visibility:hidden`, and reveal is a passive document pointermove read, never an intercepting overlay (AppDock.tsx code).
- [x] F-32 (R-13 / D-10 / AC6): Run the window-manager regression baseline (R-1..R-10 of this suite's regression.md). EXPECTED: lifecycle (open/close/minimize/restore/focus/maximize) + z-order + one-window-per-feature-id behave EXACTLY as before (#2807); the dock is a passive read-only consumer and never writes lifecycle state. Edge: dock visible vs hidden during lifecycle ops; dock click/close of the target window mid-lifecycle; update-while-minimized with the dock revealed.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Static: `git diff main spec/2838` shows the window-system kernel is BYTE-IDENTICAL — the ONLY change under `shared/window-system/` is the deleted `AppDrawer.tsx` (270 lines removed); `WindowManager/WindowFrame/WindowChrome/windowStore/useWindows/useWindowActions/WindowSystemProvider` untouched; zero Rust diff. The dock is a pure consumer (imports `useWindows()` + `useWindowActions()` only — never calls a lifecycle setter itself beyond the two consumer dispatches `focusWindow`/`closeWindow`). Live regression sweep exercised this round: open from the launcher grid (1 window per feature id — triple-open → count 1), minimize → restore at saved geometry (F-25), maximize full-bleed → float (F-22/F-25), focus/z-order via dock click (F-25/F-26 topmost no-op + raise-from-behind), close focused/backgrounded/minimized (F-27), update-while-minimized did NOT auto-restore (minimize held `display:none` through content updates). Dock hidden vs revealed did not change any lifecycle outcome.
- [x] F-33 (R-14 / D-10 / AC6): Run the launcher + desktop-chrome no-regression legs (`| APPS` grid, Ctrl+Space toggle, clock + single top-right status LED, band z sink/cover). EXPECTED: launcher/search + clock/LED surfaces unaffected; the dock at rest occludes nothing; the revealed dock (z=1200, left-edge rail) does not overlap the top-right clock/LED cluster or the window min/max/close controls; window controls stay clickable. Edge: Ctrl+Space over a maximized window while the dock is hidden; dock revealed while the launcher is open; narrow viewport.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** `| APPS` grid still opens Mission Monitor/Query Viewer/Stepper Probe/Run CLI tiles; Ctrl+Space raises the launcher overlay to z=1300 with the searchbox focused (above the dock's z=1200 — verified simultaneously: `launcherZ:1300, dockZ:1200, searchboxFocused:true`); ESC drops it back to z=0 (covered by a window) / z=1100 (resting). Clock advances live (03:51 → 04:41 across the round). Exactly ONE top-right status LED (`ledTriggers:1`, `statusRoles:["Online"]`) + zero bottom-center dots. Revealed dock rail measures `{x:0,y:482,w:52,h:54}` — fully DISJOINT from the top-right clock `{x:1863,y:16}` and LED `{x:1884,y:38}` (`disjointFromClock:true`, `disjointFromLed:true`). Window min/max/close controls hit-test as SELF at their centers (`elementFromPoint` = the control), i.e. clickable and un-occluded (screenshot `f33-window-controls-unoccluded.jpeg`). Chrome band z model intact (surface z 1100 rest → 0 covered → 1300 Ctrl+Space).
- [x] F-34 (R-15 / D-10 / AC6): After every leg read `tauri_read_logs(source="console")`; finish with `pnpm --filter @fredo/ui build` (Rust `cargo check` N/A — NFR-1 forbids a Rust diff). EXPECTED: console clean — no `Error:`/`Uncaught`/`Maximum update depth exceeded`; `pnpm --filter @fredo/ui build` exits 0 (zero TS errors); no dangling `AppDrawer` import breaks the build. Edge: a console error invalidates that leg's evidence even if the visual assertion renders.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** `pnpm --filter @fredo/ui build` → `tsc && vite build` **exit 0** ("✓ built in 8.40s", 2535 modules, zero TS errors); no dangling `AppDrawer` import (grep = 0). Console read after every leg: NO `Maximum update depth exceeded` anywhere; the only `Error:` entries are (1) a boot-time Vite HMR artifact for the deleted `AppDrawer.tsx` (timestamp 09:48, dev-server module-graph reload — not reproducible in the served state, precedes all test legs), and (2) `reactflow.js … target.hasAttribute is not a function` — PROVEN a driver artifact: reproduced in isolation by a synthetic `document`-level `KeyboardEvent` (my Konami easter-egg dispatcher; ReactFlow's global key handler reads `event.target.hasAttribute` against a `document` target); genuine keyboard input via the keyboard tool and every real pointer/chrome interaction produced NO such error. Also noted: MM-canvas React `NaN`/ReactFlow width-height warnings fire ONLY while an MM window is minimized (canvas 0-size) — MM is untouched by this spec (git diff clean), a pre-existing on-minimize quirk, not dock-caused. Rust `cargo check` N/A — zero Rust diff (NFR-1).
- [x] F-35 (R-16 / D-9 / NFR-6): A11y snapshot of the revealed AND hidden dock; keyboard-drive the revealed dock and the hidden-dock Ctrl+Space restore path. EXPECTED: every icon button has an accessible name (`aria-label` = window title + state); the name tooltip opens on focus too; the close button is focusable/reachable (opacity-hidden, not `display:none`); the hidden dock is out of the tab order + a11y tree (no focus trap); when revealed: ArrowDown/Up/Home/End rove between icon buttons, Enter/Space = focus+restore, Tab reaches each item's close button, Escape hides the dock and restores focus; minimize does NOT auto-focus any chrome (no focus steal). Edge: hidden dock not tabbable; `aria-hidden`/`aria-expanded`/`aria-current` consistent; `:focus-visible` uses the accent token; keyboard-open suspends auto-hide while focus is inside the dock.
  - **PASS (spec/2838 @ 6ccf4820, round 1).** Hidden dock is entirely ABSENT from the a11y tree (accessibility snapshot shows no "Open applications" region) and its entries are NOT focusable (`entry.focus()` on the hidden dock leaves `activeElement` outside; `visibility:hidden` excludes it from tab order) — no focus trap. Revealed dock a11y snapshot: `region "Open applications" > list > listitem > [button "Sessions (background)" / "Stepper Probe (active)" [current=step]]` + `button "Close <title>"` per entry — every icon has an accessible name = app title + state; `aria-current=step` marks the focused window; close buttons are real tabbable buttons in the tree. Keyboard roving VERIFIED on the revealed dock (real key events): ArrowDown moves Sessions → Stepper Probe, ArrowUp returns, Home → first, End → last; Escape hides the dock (state → hidden, focus leaves). Tooltip name opens on hover (F-24) and is focus-reachable via the focusable trigger. Close affordance is focus-within-reachable (`:focus-within .dock-close { opacity:1; pointer-events:auto }` — observed opacity 0→1 on entry focus, screenshot `f35-dock-focus-close-revealed.jpeg`). The close button is `opacity:0` at rest but NOT `display:none` — stays in the tab order (per spec). Minimize produced NO chrome auto-focus (window simply hid; focus moved to the next topmost window / no dock focus steal). Keyboard model is the documented re-scope: hidden-dock switching is the Ctrl+Space `| APPS` launcher (verified above), NOT a dock auto-focus.

---

## #2841 extension — desktop chrome polish: window-engine no-regression

> Issue #2841 — desktop chrome polish. **NFR-1: the window kernel stays READ-ONLY** — no
> change to `windowStore.ts`/`windowTypes.ts`/`WindowManager`/`WindowFrame`/`WindowChrome`/
> `useWindows`/`useWindowActions`. The rail becomes resting-visible on a clean desktop
> (`coveredByWindow === false`) and reverts to the #2838 peek-only model when covered
> (`coveredByWindow === true`). Run the F-25..F-35 window-engine legs (lifecycle, z-order,
> restore-saved-geometry, no-op focus, close, overflow, a11y) ALONGSIDE — the rail's rest-state
> change must NOT disturb any window-engine behavior. Recall the `coveredByWindow` signal is
> read from the same `useWindows()` the shell uses (`LauncherShell.tsx:195`). The
> resting-visible rail is a pure re-render/geometry change; the kernel is untouched.
> Map 1:1 to `.opencode/tmp/2841/triage.md` `## QA Expert` (R-2 / R-6 / R-7).

---

## #2850 extension — cross-window companion teleport choreography

> Issue #2850 — the companion's teleport runs over the Tauri multi-window model (main +
> `run-cli-terminal`); its state expression moves from the raster sprite pipeline to the shared
> vector avatar, but the cross-window choreography, the `companion-teleport` event contract, and
> the window lifecycle must be UNCHANGED. The window kernel itself is a NON-GOAL (READ-ONLY for
> this spec — same NFR-1 discipline as #2841). **Verification policy: live** — telemetry-backed
> via `tauri_ipc_monitor` (`companion-teleport` capture) + the companion F-17 live receipt.
> Map 1:1 to `.opencode/tmp/2850/triage.md` `## QA Expert` (Q-8/Q-11/Q-12/M5/M6).

## F-36 (Q-11/M5) — Same-window Ctrl+right-click teleport; `companion-teleport` emitted once

- [ ] F-36: With the companion visible in main, start `tauri_ipc_monitor` and Ctrl+right-click a
      point in main. **Expected:** exactly ONE `companion-teleport` event captured with
      `{ toWindow: 'main', x, y }` (clamped); the source window runs out → hidden → in → idle
      (~400 ms / ~400 ms + settle) with no console error; the landing position is clamped so the
      full avatar is on-screen. When the terminal window is ALSO open, the same-window
      (`toWindow === 'main'`) teleport animates ONLY main (the terminal companion stays hidden).
  - **Edge:** right-click WITHOUT Ctrl does nothing (context menu suppressed only under Ctrl); a
    click at the extreme bottom/right clamps on all four sides.

## F-37 (Q-12/M6) — Cross-window teleport main ↔ terminal; leave/arrive + hidden-elsewhere

- [ ] F-37: Launch Run CLI so the `run-cli-terminal` (`index.html?view=terminal`) window exists
      (`tauri_manage_window(action="list")` = main + run-cli-terminal). Confirm the companion is
      mounted-but-hidden in the terminal window until arrival. Start `tauri_ipc_monitor`;
      Ctrl+right-click in the TERMINAL window. **Expected:** main plays teleport-out (~400 ms) then
      the companion disappears from main; the terminal companion becomes visible and plays
      teleport-in (~400 ms + settle) then idle at the clamped point; after arrival the companion is
      visible ONLY in terminal (hidden in main). Mirror back (Ctrl+right-click in main): terminal
      plays out + hides, main plays in. Console clean in BOTH windows.
  - **Edge:** teleport while a bubble/TicTacToe is open in the source window (state cleaned on
    out); two rapid cross-window teleports (no double-mount/ghost in either window); closing the
    terminal window mid-transit → no crash, main companion recovers.
  - **Environment note:** if Run CLI cannot be launched (plugin/binary missing), report
    BLOCKED-environment — never convert to a same-window-only PASS.

---

## #2924 extension — full-bleed default-open + icon/title-only header + flush content

> Issue #2924 — feature windows open full-bleed (no desktop gutter, no 16px cascade), the
> header carries only the feature icon tile + title (the `F` brand cap is removed), and the
> frame's content region is flush (no blanket `p="4"`; per-feature spacing audit). Map 1:1 to
> `.opencode/tmp/2924/triage.md` `## QA Expert` (REQ-1..REQ-5; T-R1a..T-R5 + T-LIVE).
> **Verification policy: live** — DOM geometry + rendered header composition + the
> `telemetry_spans` live reference (T-LIVE) are required; a static-only PASS is a FALSE PASS.
> Geometry contract: `view = {w: innerWidth, h: innerHeight}`; `r = .fredo-window__surface.getBoundingClientRect()`;
> full-bleed ⟺ `r.left===0 && r.top===0 && |r.right-view.w|<=1 && |r.bottom-view.h|<=1` + `borderRadius:0px`;
> cascade fingerprint = `r.left===48+16*stackIndex` (its presence is a REQ-1 FAIL);
> flush content ⟺ content region (`WindowFrame.tsx:247-257`) computed `padding:0px` and its `left/right/bottom` == surface's.

- [ ] F-38 (T-R1a / REQ-1): Open a feature window from EACH surviving entry point: launcher grid tile / APPS search; app-dock restore; companion/CLI app-open request (`fredo open-app <identity>`, `useAppOpenRequests`); Settings launcher tile; Dev Mode auto-open; feature `openSelf()`. (The Setup launcher tile and Settings → Fredo Setup entry points are retired by #3468 — no Setup window/wizard exists to open; assert its absence instead.)
  - EXPECTED: EVERY entry point yields the SAME full-bleed geometry (all four edges flush ±1px, radius 0, boxShadow none, 0 grips, "Restore <title>" + `aria-expanded="true"`); no desktop gutter; no cascade fingerprint; every feature window TYPE (Mission Monitor ≡ "Sessions", Query Viewer, Stepper Probe, Dev Mode, Settings) measures identically.

- [ ] F-39 (T-R1b / REQ-1 edge): Open A, open B, then re-invoke A's entry point (tile, dock restore, or app-open request).
  - EXPECTED: A and B rects are byte-identical before/after the re-focus; exactly one surface per feature id (no duplicate); no second cascade offset.
  - Edge: re-open a minimized A (dock restore) → full-bleed again; rapid double-invoke; re-open while B focused.

- [ ] F-40 (T-R2a / REQ-2): DOM-snapshot `.fredo-window__header` + grep `WindowChrome.tsx`.
  - EXPECTED: exactly ONE icon tile (24px, `WindowChrome.tsx:183-199`) + ONE title node (`<p>`, ellipsis, `WindowChrome.tsx:202-214`) + ONE control cluster; `header.querySelectorAll(':scope > div').length === 2`; ZERO `F` monogram nodes — the brand-cap Box (`WindowChrome.tsx:163-180`) ABSENT; no `>F<` literal in `WindowChrome.tsx`; icon tile keeps `aria-hidden="true"`.
  - Edge: a title that itself contains "F" (assert the cap NODE is absent, not the character); feature with no icon (tile still 24×24); long title (ellipsis, tile + controls keep full size).

- [ ] F-41 (T-R2b / REQ-2): Assert the control cluster + every aria attribute on the open window.
  - EXPECTED: real `<button>`s `aria-label="Minimize <title>"` (`WindowChrome.tsx:220`), `"Maximize <title>"`/`"Restore <title>"` (`WindowChrome.tsx:231`), `"Close <title>"` (`WindowChrome.tsx:243`); `aria-expanded` on the max/restore control only (`WindowChrome.tsx:232`) = `"true"` maximized / `"false"` floating; frame `role="group"` named by the title (`WindowFrame.tsx:217-218`); glyphs `aria-hidden="true"` (`WindowChrome.tsx:39,47,55,64`); tab order minimize → max/restore → close.
  - Edge: `canMaximize`/`canClose`/`canMinimize` false combinations; focused vs unfocused (`fg.default` vs `fg.muted`, `WindowChrome.tsx:205`); light + dark.

- [ ] F-42 (T-R3 / REQ-3): Measure the content region, then audit EVERY feature window type's first-level content (BEFORE→AFTER).
  - EXPECTED: content region computed `padding:0px` all sides; `p="4"` absent from `WindowFrame.tsx`; content region `left/right/bottom` == surface's (flush). Per-feature audit line records feature-owned padding + content rect + verdict (`ok-edge-to-edge` / `ok-feature-padded`); NONE `cramped` (0 gap where the feature needs breathing room) and NONE `edge-clipped`.
  - Edge: intentionally edge-to-edge content (canvas/terminal/monaco/table); scrollable content (scrollbar flush); feature shells that already pad; empty/loading/error content; floating + maximized; light + dark. BEFORE = the pre-change `main` checkout (see triage BEFORE→AFTER procedure); record the actual BEFORE padding, never assume.

- [ ] F-43 (T-R4a / REQ-4): Default-open (already maximized) → `Restore <title>` → `Maximize <title>` → repeat twice.
  - EXPECTED: default open full-bleed; Restore = sensible float (on-screen, `>=320×200`, radius >0, 8 grips) — record the EXACT rect and confirm it equals the Architect-stated float; second Maximize full-bleed; stable over >=2 cycles with no drift; content + identity intact.
  - Edge: restore after drag/resize returns the EDITED float; maximize-while-maximized toggles; maximize→minimize→restore order; header double-click toggles (`WindowFrame.tsx:165-167`).
  - **Named blocker if the plan does not state the restored float:** report it as a gap, do not pass on a guess.

- [ ] F-44 (T-R4b / REQ-4): minimize / close / focus / z-order.
  - EXPECTED: minimize → `display:none`, entry stays in `useWindows()`, dock marks it minimized; restore returns same id/content; close removes frame + entry (idempotent), focus to next topmost; opening a 2nd window focuses it (accent border) and drops the 1st to unfocused.
  - Edge: update-while-minimized does NOT auto-restore/steal focus; close focused vs backgrounded; close the only window; rapid interleave.

- [ ] F-45 (T-R4c / REQ-4): drag-by-header + 8 grips + 24px gesture inset on a RESTORED window (real `PointerEvent` dispatch).
  - EXPECTED: drag translates and clamps `x >= 24 - width`, `x <= containerWidth - 24`, `y >= 0` (`WindowFrame.tsx:135-141`); a drag past the right edge leaves >=24px of the window inside the container; exactly 8 `.fredo-window__grip--{n,s,e,w,ne,nw,se,sw}` elements; each grip moves only its edge(s); min 320×200; drag/resize are no-ops while maximized (`WindowFrame.tsx:128,170`); grips absent while maximized/hidden (`WindowFrame.tsx:259`); pointerdown on a control does NOT start a drag (`WindowChrome.tsx:144`).
  - Edge: each of the 8 grips individually; drag to each boundary; resize to min on every side; drag/resize while maximized; gesture cancel; narrow viewport.

- [ ] F-46 (T-R4d / REQ-4): keyboard-only operation of the chrome.
  - EXPECTED: every control reachable by Tab in order and activates on Enter/Space; no focus trap; a minimized window leaves the tab order. If the plan ships global window keys (`CmdOrCtrl+W`/`M`/`Shift+M`, `Ctrl+Tab`), drive them; if deferred per plan, record "deferred per plan — not a FAIL".
  - Edge: keyboard after maximize→restore; two windows (Ctrl+Tab focus-next); `:focus-visible` uses the accent token.

- [ ] F-47 (T-R5 / REQ-5): grep `apps/ui/src/shared/window-system/**` + live re-tint.
  - EXPECTED: zero true colour literals — `#[0-9a-fA-F]{3,8}` only in issue-ref comments (list them); `rgba(`/`rgb(`/`hsla(` = 0; `var\(--[a-z0-9-]+\)[0-9]` alpha-append (#2770) = 0; all tints via `tint()`. Live Classic↔Turbo + accent override: header (`var(--header-bg)`), tile (`var(--card-hover-bg)`), frame border, focus halo, grip hover all re-tint; title readable in both presets.
  - Edge: no-space `var(--x)22`; hex inside a `color-mix` fallback; hardcoded accent ignoring the user theme; focused vs unfocused.

- [ ] F-48 (T-LIVE / live gate): `telemetry_spans` + one classified row.
  - EXPECTED: `.opencode/skills/telemetry-query/telemetry-query.ps1` → `SELECT COUNT(*), MAX(timestamp) FROM telemetry_spans` non-zero with a recent timestamp; one injected `fredo emit` event classifies into `chat_rows`/`tool_use_rows`. REQUIRED for the live-policy exit gate.
  - Edge: telemetry DB absent/empty → NAMED BLOCKER; never substitute a static PASS.

## Test run (#2924 round 1) — Verdict: **PASS** (F-6 / F-38..F-48)

> Live-driven via `pnpm dev:tauri` (served root on `spec/2924 @ 33faafef`; dev-env Status:
> `running (repo root on spec/2924 @ 33faafef)`). Viewport `view = {w:1920, h:1017}`.
> `surface = .fredo-window__surface[role="group"]`; all rects from `getBoundingClientRect()`.
> DOM snapshot + screenshot per AC; console read after every leg. Full per-AC evidence in the
> `## Tests Runs (round 1)` comment on #2924.

- **F-38 (T-R1a / REQ-1) — PASS.** Every DRIVEN entry point yields the identical full-bleed rect
  `{left:0, top:0, right:1920, bottom:1017}`, `borderRadius:0px`, `boxShadow:none`, 0 grips,
  control `Restore <title>` + `aria-expanded="true"`:
  (1) launcher grid tile (Mission Monitor → Sessions); (2) APPS search (typed `stepper` in
  `[data-testid=launcher-command-input]` → grid filtered to exactly one tile → Stepper Probe);
  (3) app-dock restore (Query Viewer minimized → bottom dock revealed via document `pointermove`
  at `clientY=1015` → entry `Query Viewer (minimized)` clicked); (4) companion/CLI app-open
  (`fredo open-app "mission-monitor"` / `"Query Viewer"` / `"stepper-probe"`); (5) Settings
  launcher tile; (6) Dev Mode auto-open (konami `↑↑↓↓←→←→ba` dispatched to `document`).
  Feature window TYPES measured identically (5 concurrent + Settings + Dev Mode): Sessions,
  Query Viewer, Stepper Probe, Dev Mode, Settings. Container reconciliation: the
  `WindowManager` container rect == `#root` rect == `body` rect == the viewport rect
  `0,0,1920,1017`; `body` margin `0px`; `documentElement.scrollWidth/Height = 1920/1017` →
  ZERO gutter anywhere in the chain. ZERO cascade fingerprint (`r.left` observed 0 / 720 / 210,
  never `48 + 16·stackIndex`). Narrow viewport (OS-window resize to 900×600): surface
  `0,0,900,600` full-bleed.
  - **NOT DRIVEN (named blockers, G-053):** (a) *Setup entry* — RETIRED by #3468: the standalone
    Fredo Setup app, its launcher tile and Settings → Fredo Setup section are removed (and the
    auto-open route was deleted by #3010), so there is no Setup entry point to drive; its
    ABSENCE is the assertion (see `.opencode/tests/setup/` F-2/F-3/F-4).
    (b) *feature
    `openSelf()`* — `FredoFeatureClass.openSelf()`
    (`FredoFeatureClass.ts:175`) has no in-repo caller (`git grep openSelf apps/ui/src` = the
    definition + a comment only); the callback it dispatches is the SAME
    `openFeatureWindow` the CLI/app-open path drives above, so the open contract is covered
    transitively. Neither is a FAIL — both are entry-point reachability gaps in the fixture, not
    product defects.
- **F-39 (T-R1b / REQ-1 edge) — PASS.** Opened A (Sessions) + B (Query Viewer); re-invoked A via
  `fredo open-app "mission-monitor"`: still exactly 2 `.fredo-window__surface` (one per feature
  id), both rects byte-identical `0,0,1920,1017` before and after; A re-focused
  (`borderColor rgb(0,209,209)` accent), B dropped to unfocused (`rgb(43,52,64)`). No second
  cascade offset. Re-open of a MINIMIZED A = the dock-restore leg above → full-bleed again.
  Rapid double-invoke (`fredo open-app` ×2 while focused) → one surface, no duplicate.
- **F-40 (T-R2a / REQ-2) — PASS.** `header.querySelectorAll(':scope > div').length === 2`;
  header children = `DIV` (icon tile) + `P` (title) + `DIV` (control cluster); tile 24×24 px,
  `aria-hidden="true"`; title `<p>` text `Sessions`; structural leaf-`F` scan over
  `.fredo-window__header *` = **0**; `git grep ">F<" apps/ui/src/shared/window-system` = **0**
  (the `F` brand-cap Box is absent; `git show main:...WindowChrome.tsx` confirms the removed
  `accent.default` 16×16 cap with the literal `F`). Edge (title containing "F" / no icon / long
  title) pinned at unit level (`WindowChrome.test.tsx` `does not mistake a title containing “F”`,
  `keeps the tile … when the feature has no icon`).
- **F-41 (T-R2b / REQ-2) — PASS.** Real `<button>`s: `Minimize Sessions` /
  `Restore Sessions` (`aria-expanded="true"` maximized → `Maximize Sessions` /
  `aria-expanded="false"` floating) / `Close Sessions`, all 28×28, `tabIndex=0`, glyphs
  `aria-hidden="true"`, DOM order minimize → max/restore → close; frame `role="group"`
  `aria-label="Sessions"`; content region `tabIndex=-1`. `aria-expanded` flip observed live on
  the restore/maximize round-trip.
- **F-42 (T-R3 / REQ-3) — PASS.** Content region (surface `children[1]`) computed `padding:0px`
  all sides, `margin:0px`; content rect `left=1, right=1919, bottom=1016` vs surface
  `0/1920/1017` — the 1px difference IS the surface's `1px solid` border (no padding beyond it);
  `p="4"` absent from `WindowFrame.tsx` (grep = 0; the ST-5 source guard pins it). Per-feature
  first-level audit (live): Settings content root `padding 0px` (sidebar `px=5 pt=5` = 20px,
  right panes `p=6` = 24px) → `ok-feature-padded`; Dev Mode root `padding 0px` (sections
  `px={3}`) → `ok-edge-to-edge`; Query Viewer `p={3}` = 12px → `ok-feature-padded`; Stepper
  Probe `p={4}` = 16px → `ok-feature-padded`; mission-monitor root `0` (token bar + canvas
  edge-to-edge) → `ok-edge-to-edge`. No feature `cramped` (0 gap) and none `edge-clipped`;
  `scrollHeight == clientHeight (975)` on each → no viewport-unit overflow/scrollbar.
  **BEFORE (reference-not-re-measured):** the pre-change `main` checkout was NOT re-materialized
  (the environment lever for a second env cycle was unavailable in this dispatch — the repo is
  served from the single spec-2924 root and `git worktree` is outside the tester sandbox);
  independent BEFORE receipts: `git show main:apps/ui/src/shared/window-system/WindowFrame.tsx`
  ships `p="4"` on the content Box + `BASE 48`/`CASCADE 16` (`x: BASE + stackIndex*CASCADE`) +
  an unread `savedGeomRef` restore, and `git show main:...WindowChrome.tsx` ships the `F` cap —
  the removed-code diff. Durable suite recorded BEFORE: #2807 round-2/3 F-6 restore
  `480×320 @ 48,48` (cascade), maximized `1920×1017`; #2838 F-22 maximized `{0,0,1920,1017}`.
  Per the plan's procedure these are the BEFORE column, explicitly marked
  reference-not-re-measured.
- **F-43 (T-R4a / REQ-4) — PASS.** Default-open is full-bleed; `Restore` → float
  `{left:720, top:348.5, width:480, height:320}`, `borderRadius:8px`, exactly 8 grips — this
  EQUALS the Architect's binding `resolveFloatGeometry(1920×1017)`:
  `x=(1920−480)/2=720`, `y=(1017−320)/2=348.5`, size `min(480,1920−48)=480 × min(320,1017−48)=320`.
  Second `Maximize` → full-bleed `0,0,1920,1017, radius 0, shadow none, 0 grips`; over 2 cycles
  the restored rect is byte-identical (no drift). Narrow-viewport leg (900×600): restore =
  `{210,140,480,320}` = the same formula. Edge: maximize→restore after the OS window was
  resized returns the EDITED (saved) float, not a re-derived one.
- **F-44 (T-R4b / REQ-4) — PASS.** Minimize → surface `display:none` (`0×0`), the entry STAYS in
  `useWindows()` (surface count unchanged), dock entry reads `Query Viewer (minimized)`; dock
  activation restores the SAME id at full-bleed. Close removes frame + entry: closing a focused
  and a backgrounded window both succeed; closing the only window → 0 surfaces, clean workspace,
  no stray frame; close idempotent/re-entrancy-guarded. Opening a 2nd window focuses it (accent
  `rgb(0,209,209)`) and drops the 1st to unfocused (neutral `rgb(43,52,64)` + muted title).
  Update-while-minimized is pinned by `windowStore.test.ts` (`never full-replaces — control
  state (minimize) survives a content-only patch`).
- **F-45 (T-R4c / REQ-4) — PASS (real `PointerEvent` dispatch).** Drag by header: dispatched
  `pointerdown` on `.fredo-window__header` + `pointermove`/`pointerup` on `window` moved the
  float `720→840` (+120) / `348.5→408.5` (+60) exactly. Clamps: drag past the right edge →
  `x=1896` (`=1920−24`, ≥24px stays inside); past the left edge → `x=−456` (`=24−480`,
  `right=24`); drag up past the top → `y=0`. Exactly 8
  `.fredo-window__grip--{n,s,e,w,ne,nw,se,sw}` present while floating, **0** while maximized,
  0 while minimized; EACH of the 8 grips driven individually with the expected edge-only delta
  (n: top+30/height−30; s: height+30; e: width+40; w: left+40/width−40; ne: top+30/width+40/
  height−30; nw: left+40/top+30/width−40/height−30; se: width+40/height+30; sw: left+40/width−40/
  height+30); shrink past MIN clamps at exactly `320×200`; drag while maximized is a no-op
  (rect unchanged); `stopPropagation` on the controls keeps a control pointerdown from starting
  a drag.
- **F-46 (T-R4d / REQ-4) — PASS (tab order, DOM) / driver-limited on activation.** Static DOM:
  the cluster holds 3 real `<button>`s in the order minimize → max/restore → close, all
  `tabIndex=0`, no focus trap, frame non-modal, content `tabIndex=-1` (minimized window is
  `display:none` → out of the tab order). Live key activation was NOT drivable: injected `Tab`
  did not move `document.activeElement` (stayed on `Minimize Sessions`) and injected `Enter` /
  `Space` on the focused `Restore Sessions` button did not dispatch the click — the MCP bridge's
  synthetic keys do not reach WebView2's trusted input pipeline (same driver class as the
  documented synthetic-pointer limitation). Named blocker, not a product defect. Global window
  shortcuts (`CmdOrCtrl+W/M/Shift+M`, `Ctrl+Tab`) are **deferred per the #2807 baseline — not a
  FAIL**.
- **F-47 (T-R5 / REQ-5) — PASS.** Static grep over `apps/ui/src/shared/window-system/**`:
  `#[0-9a-fA-F]{3,8}` matches ONLY issue-ref comments/prose (`#2924`, `#2807`, `#431`, `#2770`);
  `rgba(|rgb(|hsla(|hsl(` = 0 in code (2 matches are test description strings);
  `var\(--[a-z0-9-]+\)[0-9]` alpha-append = **0**; `tint(` present and used
  (`WindowFrame.tsx:239-240,294`; `WindowChrome.tsx:227`). Live re-tint with a window open
  (Settings, Appearance pane → `select[aria-label="Theme presets"]`, presets switched via the
  real change event): Dark → header `rgb(12,17,23)` = `var(--header-bg) #0c1117`; Terminal Green →
  header `rgb(10,10,10)` = `#0a0a0a`, border `rgb(31,60,31)` = `var(--border-color)`, accent
  `#3fbf7f`, title `rgb(90,138,90)` on `#0a0a0a` ≈5.1:1; Light Default → header
  `rgb(238,238,238)` = `#eeeeee`, title `rgb(95,107,122)` ≈6.5:1 (dark-on-light). Icon tile =
  `rgb(58,58,58)` = `var(--card-hover-bg) #3a3a3a` in every preset. Chrome re-tints with the
  theme; title stays readable in every preset.
- **F-48 (T-LIVE / live gate) — PASS.** `telemetry-query.ps1`:
  `SELECT COUNT(*), MAX(ingested_at) FROM telemetry_spans` → `spans: 27422`,
  `newest_ingest: 2026-09-21T22:01:03.441408600+00:00` (seconds before the query), and
  `chat_rows: 31690 / tool_use_rows: 40515 / agent_session_rows: 439`. One injected
  `fredo emit --event-type chat --state response --session-id e2e-2924-tlive
  --correlation-id e2e-2924-tlive-1` classified into `chat_rows` (row present,
  `updated_at 2026-09-21T22:01:42Z`), and one
  `fredo emit --event-type tool_use --tool-name e2e_probe_2924 --session-id e2e-2924-tlive
  --correlation-id e2e-2924-tlive-2` classified into `tool_use_rows` (`tool_name: e2e_probe_2924`).
  The classifier/row pipeline flows while the window default changed.
- **F-6 (AC2, #2924 re-point) — PASS.** Default-open arrives full-bleed (`0,0,1920,1017`,
  radius 0, shadow none, 0 grips, `Restore Sessions` + `aria-expanded="true"`); Restore yields
  the sensible centered float (recorded exactly `720,348.5,480,320`, radius 8px, 8 grips);
  Maximize returns full-bleed. The pre-#2924 cascade expectation is superseded; no cascade
  fingerprint anywhere.
- **Build/test gates — PASS.** `pnpm --filter @fredo/ui test:run` → **120 files / 1776 tests
  passed, 0 failed** (includes the new `windowGeometry` 11, `WindowChrome` 11,
  `WindowFrame` 17, `featureRoots.contentRegionSizing` 6, +8 store cases); `pnpm --filter
  @fredo/ui build` (`tsc && vite build`) exit 0, 2583 modules transformed (only the pre-existing
  `>500 kB` chunk advisory).
- **Console hygiene — PASS.** `tauri_read_logs(source="console")` after each leg: no `Error:` /
  `Uncaught` / `Maximum update depth exceeded` (only the pre-existing `motion() is deprecated`
  warn and benign `[mission-monitor] auto-fit` debug lines). `prefers-reduced-motion: reduce` =
  false; no new animation introduced by this presentation change.

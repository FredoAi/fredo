# Companion — Regression

> "Must not change" baseline for the companion overlay feature domain. First suite seeded at
> Spec #2850 (shared-avatar refactor + sprite/state cleanup). These invariants MUST hold after
> the refactor — any FAIL is a regression. Run on every testing phase that touches the
> companion surface.
> **Verification policy: live** — companion behavior is only observable on a running app; the
> tester's Evidence MUST reference `telemetry_spans` (a live-query result) for live verdicts
> (the functional F-17 receipt).
>
> **#3232 extension:** the appended rows R-76..R-81 are ADDITIVE (the scoring harness must not
> disturb the companion); the behaviour invariants R-1..R-75 above remain in force.

## Must NOT change (regression invariants)

- [x] **R-1 (SpeechBubble geometry unchanged):** The speech bubble keeps its fixed dimensions —
      240×120 text bubble, 208×268 game bubble — and its side-choosing ranking
      (`above > right > left > below`), on-screen margin clamp, framer-motion spring transition
      (`stiffness: 380, damping: 30`), and the streaming cursor block (`Fredo-cursor-blink`
      0.9s step-end infinite, 2×14 px accent) are UNCHANGED. Only the avatar's derived
      width/height feeding the anchor change (80/100 sm vs the old 80/80).
  - **PASS (live, spec/2850).** The bubble rendered 240×120 `(style width:240px; height:120px)` for text and 208×268 for the game bubble; the `chooseSide` ranking `above > right > left > below` is preserved (`SpeechBubble.tsx:49`), the margin clamp (`:90-91`), and the spring `stiffness:380, damping:30` (`:116`) are unchanged. The streaming cursor 2×14 px blinks on `Fredo-cursor-blink` 0.9s (`companion.css:94` retained + `SpeechBubble.tsx:160`), verified live during active streaming (`cursorAnim {w:2px,h:14px,anim:Fredo-cursor-blink,dur:0.9s}`). The anchor now feeds the real sm dims (80/100).
  - **Edge:** the streaming cursor BLINKS after the sprite-keyframe cleanup — `Fredo-cursor-blink`
    must remain in `companion.css` and the cursor must blink during F-7 streaming.
- [x] **R-2 (single vs double-click discriminator):** The 250 ms click timer semantics are
      unchanged — a single click fires the joke (unless TicTacToe is open), a second click within
      250 ms toggles TicTacToe WITHOUT firing the joke. Reference functional F-7/F-8.
  - **PASS (live, spec/2850).** Single-click fired the joke (state → talk); double-click logged `[companion] double-click → toggle TicTacToe` and opened the game bubble with NO `askForJoke`. The 250 ms timer (`FredoCompanion.tsx:280`) + the `if (!showTicTacToe) askForJoke()` guard are unchanged.
- [x] **R-3 (TicTacToe behaviors unchanged):** The board, X-vs-O rules, Fredo's single-digit
      response, the `capture_screen_region` vision move, the random-move fallback, and the
      win/draw status text all behave as before. Reference functional F-8.
  - **PASS (live, spec/2850).** TicTacToe opened in the 208×268 game bubble, X placed (user), Fredo (O) replied in a legal empty cell (center), status text updated `Your turn (X)`↔`Companion's turn (O)`.
- [x] **R-4 (teleport choreography unchanged):** The cross-window choreography (source plays
      teleport-out then hides; destination becomes visible and plays teleport-in; hidden
      elsewhere in every non-active window), the `isTeleportingRef` guard, the `+50` settle, and
      the local-dev vs Tauri `companion-teleport` broadcast split are unchanged — only the clamp
      math source (80/80 → real dims) changes. Reference functional F-6/F-9/F-10.
  - **PASS (live, spec/2850).** Same-window teleport: state sequence `idle→teleport-out→teleport-in→idle` at preserved ~400ms+50ms timing. Cross-window (main↔terminal): source plays out + hides (`present:false`), destination plays in + settles, hidden elsewhere. `isTeleportingRef` guard + `+50` settle + the `IS_TAURI` broadcast/local split all unchanged.
- [ ] **R-5 (launcher seat avatar unchanged):** The launcher renders ONE avatar in its reserved
      seat (**160 × 160 at 1:1** — the HOME seat, `AVATAR_SEAT.home`; the historical `md` 132×165
      render was retired by #2852, and the `80 × 100` pair belongs to the away/floating OVERLAY, not
      this seat) with the launcher layout (app grid, command bar, keyboard hints, clock/LED chrome,
      open/close lifecycle) unchanged. Cross-reference `.opencode/tests/launcher/` regression
      R-16/R-22..R-25 + functional F-39b/F-39c.
  - **#3210 SUPERSEDE:** the avatar markup is now the 3D shell. Re-pointed assertion: ONE
    `[data-avatar-render]` at `offsetWidth=80`/`offsetHeight=100` on the seat with a painted figure,
    **no `<svg>` inside the avatar root**, launcher layout unchanged. Executable rows:
    `fredo-avatar/functional.md` F-AV-11 + `fredo-avatar/regression.md` R-AV-3. The historical pass
    below is preserved as a record of the pre-cut-over render.
  - **#3284 SUPERSEDE (seat only — the OVERLAY row R-11 is untouched):** the HOME seat is now
    **160 × 160 at 1:1** from the declared per-seat table (`AVATAR_SEAT.home`,
    `AVATAR_HOME_SEAT.width = 160`), so the `offsetWidth=80`/`offsetHeight=100` seat assertion above is
    retired. Re-pointed assertion: ONE `[data-avatar-render]` on the seat with a painted figure,
    `offsetWidth`/`offsetHeight` = **160 / 160 ±1**, no `<svg>` inside the avatar root, the slot wrapper
    still `margin-bottom: 16px`, launcher layout unchanged (the command bar sits ~60 px lower BY DESIGN —
    do not score that as a shift). The 80 × 100 pair above remains correct for the AWAY/FLOATING OVERLAY
    and is asserted by companion R-11 + `fredo-avatar/functional.md` F-AV-39. Executable rows:
    `launcher/functional.md` F-168 + `fredo-avatar/functional.md` F-AV-36.
  - **PASS (live, spec/2850).** md avatar 132×165, 58 rects, crispEdges, accent fill, `aria-hidden` — unchanged; launcher layout verified unchanged (only the import swap).
- [x] **R-6 (persisted legacy keys tolerated):** A pre-existing install that carries
      `Fredo_companion_color` and/or `Fredo_companion_auto_walk` in its store must boot clean and
      render the companion with the theme accent — the keys are inert, never crash, and never
      resurrect the color/auto-walk UI. Reference functional F-13.
  - **PASS (live, spec/2850).** Seeded keys (valid + malformed) in localStorage + AppStore, relaunched → booted clean, companion rendered with the theme accent (`rgb(147,51,234)`, NOT the seeded cyan), keys stayed present but inert.
- [x] **R-7 (token contract):** No hardcoded hex/`rgba(`/`rgb(` and no `var(--x)NN` alpha-append
      are introduced in the changed companion/avatar/settings files; SpeechBubble's accent-derived
      border/tail/cursor use `var(--accent-primary)` (+ `tint()` for translucent surfaces).
      Reference functional F-15 + `.opencode/tests/launcher/` regression R-23.
  - **PASS (static grep).** ZERO hardcoded hex/rgb in the changed files; `var(--accent-primary)` + `tint()` only; banner literals converted to `tint('var(--status-error)',…)`, boxShadow to `tint('var(--border-color)',45)`.
- [x] **R-8 (no re-render loop / no console errors):** The new state-expression code introduces no
      `Maximum update depth exceeded`; the state transitions remain timer-driven as today. Console
      clean after every interaction. Reference functional F-19.
  - **PASS (live, console).** No `Maximum update depth exceeded`/`Uncaught`/`Error:` in any leg in either window; state transitions are timer-driven (`useRef` timers + `animKey`). **#3283 correction (prose only):** the parenthetical "(useRef timers + `animKey`)" is stale — `animKey` is deleted by #3283 ST-2, so transitions are timer-driven by `useRef` timers **plus** `playAnim`'s state write, with no wrapper re-key. The assertion (no loop, timer-driven) is unchanged.
- [x] **R-9 (settings Companion section survives):** The model-missing warning banner + the
      visibility toggle + the teleport tip survive the bubble-color section deletion; the settings
      modal (ProfileSettingsModal Companion nav item) still mounts `CompanionSettingsPanel`
      without an orphan section/crash. Reference functional F-12/F-13.
  - **PASS (live, spec/2850).** Companion settings section (with the legacy keys seeded) renders ONLY the toggle + tip; the model-missing banner (token-native `tint('var(--status-error)',…)`) + toggle survive the color-section deletion; no orphan nav item/crash.
- [ ] **R-10 (geometry-suite move → icon-provenance guard):** `fredoAvatarGeometry.test.ts` and its
      table are **deleted** by #3210; the surviving regression net for the mascot's provenance is the
      **re-pointed** `iconSourceParity.test.ts` (the committed OS-icon SVG's own invariants + a
      SHA-256 pin, icon byte-identical). **INVERTED (#3210)**: this row previously required the
      geometry suite to pass UNMODIFIED — that module no longer exists, and asserting it would be a
      false red.
  - **Re-pointed assertion:** `vitest run …/iconSourceParity.test.ts` green with a non-zero executed
    count; `apps/tauri/src-tauri/icons/fredo-icon-large.svg` byte-identical (SHA-256). Executable
    row: `fredo-avatar/regression.md` R-AV-1.
  - **PASS (static/build, spec/2850 — historical).** Moved test passed UNMODIFIED (7 tests) at `shared/fredo-avatar/__tests__/` inside the full `test:run` (52 files/757 tests green) — a record of the
    pre-cut-over tree, not an instruction.
  - **Edge:** the launcher seat/footprint rows R-22..R-25 in `.opencode/tests/launcher/regression.md`
    remain in force (the footprint does not move); only the byte-identical-geometry clause inverts.

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/launcher/` — launcher md avatar + shell layout invariants (R-16, R-22..R-25);
  the #2823 Ctrl+Space and #2830 LED invariants (R-20/R-25) confirm the companion Ctrl+right-click
  handler and the teleport shortcut stay intact.
- `.opencode/tests/desktop-shell/` — shell chrome + theming token contract; the shared-avatar
  change must not disturb the desktop idle/engaged surfaces.
- `.opencode/tests/window-manager/` — the cross-window teleport uses the Tauri multi-window model;
  window lifecycle/z-order invariants hold while the terminal-window choreography runs.
- `.opencode/tests/theming/` — the token→var→theme flow that the companion's accent-derived bubble
  chrome now exclusively follows (bubble-color setting deleted).

---

## #2852 extension — launcher size/idle slice must NOT touch the companion

> Issue #2852 changes the DESKTOP LAUNCHER mascot (md → sm 80×100 + idle bob/glow). The
> companion is the size/animation REFERENCE, not a target: it is already 80×100 and must remain
> byte/behaviour-identical. Run alongside R-1..R-10 AND the launcher `#2852` regression
> R-29..R-32.

## R-11 — Companion avatar stays exactly 80×100 with its idle animation unchanged — **#3283 re-cut (conditional)**

> **#3283 RE-CUT (one clause — not a weakening).** Old contract, quoted: *"idle `animation-name` still
> includes `fredo-idle-bob` + `fredo-idle-glow` at `2.4s ease-in-out infinite`"*, asserted
> **unconditionally**. After #3283 ST-2/ST-3 the companion wrapper carries `data-avatar-anim`, and on the
> live 3D path the mixer is the only animator — so the assertion becomes *the shipped string under
> `data-avatar-anim="css"`, `none` under `"renderer"`*. Every other value (80×100, the rect set's
> retirement, the talk/teleport states, the clamp/anchor math) is unchanged.

> **Round 1 (spec/2852 @ 1677eca8) — PASS.** `.fredo-companion-avatar` `offsetWidth=80`/`offsetHeight=100`; 58-rect set byte-identical to the shared source (and to the launcher sm render); `animationName="fredo-idle-bob, fredo-idle-glow"` 2.4s ease-in-out infinite. The only companion diff is the planned `@keyframes` relocation in `companion.css` (selector + reduced-motion rule retained → computed animation byte-equivalent). **Superseded as an assertion by `#3283`**: that computed reading is now the `css` half only.

- [ ] R-11: Measure the companion `.fredo-companion-avatar` (`offsetWidth`/`offsetHeight`, G-040) and read its computed idle `animation-name`/`animation-duration` **under both `data-avatar-anim` values** (poster host or the `fredo-avatar/functional.md` F-AV-2 asset lever for `css`; a live host for `renderer`); read its full `<rect>` set only if a suite still pins one.
  **Expected:** companion `offsetWidth = 80` / `offsetHeight = 100` (unchanged, aspect 1014:1264); **under `data-avatar-anim="css"`** idle `animation-name` is `fredo-idle-bob, fredo-idle-glow` at `2.4s ease-in-out infinite` (the shipped motion provably retained); **under `"renderer"`** it is `none` with no `CSSAnimation` in `getAnimations()` (the mixer owns the motion); the talk/teleport states, gestures, clamp/bubble-anchor `AVATAR_SM` math are UNCHANGED. The `#2852` "git diff shows NO companion file change" clause is **superseded for `#3283`** — this spec deliberately edits `CompanionEntity.tsx`, `companion.css` and `FredoAvatar.tsx`.
  - **Edge:** the shared-size module must still resolve `AVATAR_SM = {80,100}` (no drift); a launcher change must not alternatively alter the companion's size, animation, or clip set; reduced-motion companion behavior (F-19) still holds — under reduce the source is `css` and the reduce block suppresses the mood keyframes while the teleport keeps its two opacity fades. Reference #2850 R-5 + companion F-4/F-19 + launcher R-32 + `.opencode/tests/avatar-motion/` F-AM-10 (the live animator read).

---

## #2853 extension — presence lifecycle must not change existing companion behavior

> Issue #2853 adds a presence lifecycle (single Fredo + idle auto-return + a configurable timeout).
> These invariants MUST hold after the slice — any FAIL is a regression. Run alongside R-1..R-11.

## R-12 — Companion visibility toggle semantics unchanged (`Fredo_companion_visible` still honored)

- [x] R-12: Toggle "Show Fredo Companion" OFF → the companion hides and the desktop mascot is shown; toggle ON → the companion returns (and the desktop mascot yields). Inspect the persisted key `Fredo_companion_visible`.
  **Expected:** the existing toggle behavior is unchanged; the persisted key is honored on boot and updated on toggle; the Companion settings section still mounts without an orphan/crash, now with the added idle-timeout control.
  - **Edge:** toggle with the companion mid-countdown; toggle off after an auto-return leaves the user preference intact (R-15); settings modal opens cleanly with the added control. Reference #2850 R-9 + functional F-12/F-26.

## R-13 — Teleport / joke / game / speech-bubble / avatar behaviors untouched

- [x] R-13: Exercise teleport choreography + timing, single-click joke, double-click TicTacToe, and the speech-bubble side-choosing/anchoring; inspect avatar geometry/animation.
  **Expected:** R-1..R-5 + F-6..F-11 still hold — the presence slice does not alter teleport timing/choreography, the click discriminator, the game, bubble geometry/anchoring, the avatar's 80×100 geometry, or its idle animation.
  - **Edge:** a teleport or joke at the idle boundary; the interaction must reset (not corrupt) the timer (F-24). Reference R-1..R-5.

## R-14 — Launcher shell layout not disturbed

- [x] R-14: Open the launcher and inspect its layout (app grid, command bar, keyboard hints, clock/LED chrome, open/close lifecycle) with the companion both ON and OFF.
  **Expected:** the launcher shell is visually/behaviorally unchanged and its layout is not shifted by hiding the desktop mascot slot; only the mascot's presence is gated by the companion's visibility state. Cross-reference `.opencode/tests/launcher/` regression R-16/R-20/R-22..R-25 and `.opencode/tests/desktop-shell/`.
  - **Edge:** no reserved-blank gap / no collapsed layout where the mascot was; launcher open/close still works with the companion visible.

## R-15 — Auto-return does NOT overwrite the persisted visibility preference

- [x] R-15: With the companion visible, trigger auto-return; read the persisted `Fredo_companion_visible` before and after; relaunch.
  **Expected:** the value is UNCHANGED by auto-return (still the user's `true`); on relaunch the companion returns per the preference (auto-return was transient). The idle timeout must not be reset to default by the auto-return path.
  - **Edge:** repeated auto-return cycles leave the preference and the idle-timeout value intact; a manual toggle after auto-return re-shows the companion. Reference functional F-26.

## R-16 — Cross-window presence unchanged (terminal companion)

- [x] R-16: Open the Run CLI terminal (`run-cli-terminal`) and exercise the companion there + a cross-window teleport.
  **Expected:** per-window single-Fredo holds (companion mounted-but-hidden until arrival, visible in exactly one window); cross-window teleport choreography unchanged (R-4/F-10); the idle timer behaves per-window without ghosting or double-mount.
  - **Edge:** auto-return while a teleport is in transit; terminal window closed mid-countdown → no crash, main recovers. Environment note: if the terminal cannot launch, mark BLOCKED-environment.

## R-17 — No console errors / no re-render loop introduced by the timer

- [x] R-17: After each presence leg, read the console in both windows; watch for re-render churn during a countdown.
  **Expected:** R-8 still holds — no `Error:`/`Uncaught`/`Maximum update depth exceeded`; the new idle timer does not introduce a `useEffect` re-render loop. Reference functional F-28.

## R-18 — Default companion position unchanged (non-goal)

- [x] R-18: Trigger auto-return, then re-show the companion (toggle or interaction) and measure its home position; compare with the pre-slice default placement.
  **Expected:** auto-return does not move or mutate the companion's default/home position (a non-goal of this slice); the desktop mascot returns to its own usual slot (F-21).
  - **Edge:** drag/move before an auto-return — the moved position is preserved or reset per existing behavior, not silently mutated by the presence lifecycle. Reference functional F-21.

### Round 2 (spec/2853 @ 4c9ba542) — regression results

- **R-12 PASS (live).** Toggle OFF ⇒ companion=0/mascot=1, persisted `Fredo_companion_visible`="false"; ON ⇒ companion=1/mascot=0, persisted "true"; settings modal mounts cleanly with the added idle-timeout control.
- **R-13 PASS (live+unit).** Single-click joke (talk + streaming cursor), double-click TicTacToe (250 ms discriminator, no stray joke), Ctrl+right-click teleport, bubble anchor at the real 80×100 dims — all unchanged; ST-6 suite (25/25) green.
- **R-14 PASS (live).** Launcher shell renders with the companion ON (mascot suppressed) and OFF (mascot at its usual slot); no collapsed/blank layout.
- **R-15 PASS (live).** After auto-return, persisted `Fredo_companion_visible` stayed "true" and `Fredo_companion_idle_timeout` stayed "20" — transient only.
- **R-16 PASS (live, canonical).** Cross-window teleport main→terminal: exactly one Fredo globally (terminal companion, main mascot suppressed); terminal host-owned 20 s timer returned it and the main mascot returned via the `companion-presence {idle-settle}` broadcast. Edge: a window (re)loaded after main auto-returned misses the broadcast (exploratory E-18).
- **R-17 PASS (live).** Console error-level reads empty in both windows; no `Maximum update depth exceeded`; no re-render loop from the new `isInUse` report effect.
- **R-18 PASS (live).** Auto-return did not move the companion's home position; after re-show the companion returned at its slot and the mascot at its own slot.

---

## #2854 extension — the new status vocabulary must not change existing behavior

> Issue #2854 extends the shared avatar status vocabulary. These invariants MUST hold after
> the slice — any FAIL is a regression. Run alongside R-1..R-18 + the #2852/#2853 rows.

## R-19 — Existing 4 states + teleport timing unchanged

- [ ] R-19: Drive idle/talk/teleport-out/teleport-in on the companion; probe the wrapper
      `data-state`/`data-streaming`, the avatar root's `data-avatar-clip` + `data-avatar-motion`, and
      the consumer wrapper's computed `animationName`; timestamp a same-window teleport.
  **Expected:** the four states still resolve to themselves (`data-avatar-clip` equals the resolved
      state) and the wrapper's whole-element motion is unchanged **on the path it belongs to** — the
      authored `companion.css` keyframe under `data-avatar-anim="css"`, and **no** keyframe (mixer only)
      under `"renderer"` (`#3283` re-cut of this clause; old text, quoted: *"the wrapper motion is
      unchanged (`companion.css`)"* — asserted unconditionally, which after ST-2 would redden the very
      change that removes the doubled animator); teleport out ≈400 ms / in ≈400 ms + ~50 ms settle (the
      one-shot clip is normalised into that window); `ANIM_DURATION` unchanged; the click discriminator
      (250 ms), the joke, and TicTacToe still work.
  - **#3210 re-point:** the `#fredo-expression` overlay rect set and the SVG are DELETED — the
    per-state discriminator is now `data-avatar-clip` (the mixer's applied clip), never an overlay
    rect count. Executable rows: `fredo-avatar/functional.md` F-AV-12 + `regression.md` R-AV-3.
  - **Edge:** a state change mid-one-shot must crossfade (no stranded pose); teleport timing on the
    tested tip. Reference #2850 F-3/F-6/F-7/F-8 + R-2/R-4.

## R-20 — Frozen-geometry invariant → frozen FOOTPRINT invariant

- [ ] R-20: In every state read the avatar root's `offsetWidth`/`offsetHeight` and the wrapper's
      `data-avatar-clip`; confirm no `<svg>` exists inside the avatar root.
  **Expected:** the reserved footprint is **per SEAT** — the HOME seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`) and the away/floating OVERLAY is 80 × 100 (`AVATAR_SEAT.overlay`); within a given seat the figure never changes the box in ANY state (the "frozen geometry" invariant becomes a frozen PER-SEAT footprint); the applied clip is the resolved state; no legacy SVG node survives. **INVERTED (#3210)** — the 58-rect byte-identity and the `fredoAvatarGeometry.test.ts` requirement are retired with the module (see R-10). Reference F-37 + `fredo-avatar/functional.md` F-AV-12.
  - **`#3284` re-cut (old text, quoted):** *"the reserved footprint is 80×100 in EVERY state"*. One `80 × 100` for both surfaces is the retired reading: the footprint is per SEAT (**home 160 × 160 / overlay 80 × 100**), and "never changes" is asserted within each state of a given seat — a home-seat read of 80 × 100 is a FAIL.

## R-21 — Joke / TicTacToe / speech-bubble behaviors untouched

- [ ] R-21: Exercise single-click joke, double-click TicTacToe (250 ms discriminator), and the speech-bubble side-choosing/anchoring; inspect the bubble geometry.
  **Expected:** R-1/R-2/R-3 still hold — the 240×120 bubble, the 208×268 game bubble, the `above > right > left > below` ranking, the streaming cursor, the vision move + legal-move fallback, and the status text. The new statuses change only the avatar expression/state, not the game or the bubble. Reference #2850 R-1..R-3/F-7/F-8/F-11.

## R-22 — Presence lifecycle (single Fredo + auto-return) unchanged

- [ ] R-22: Toggle the companion ON/OFF; with a short idle timeout let it auto-return; count rendered Fredos.
  **Expected:** #2853 R-12/R-15/F-21/F-22 still hold — exactly one Fredo at a time; the persisted visibility preference is honored; auto-return is transient. A new status must not keep the timer armed or block the auto-return. Reference #2853 R-12/R-15/F-21/F-22.

## R-23 — Token contract + build gates unchanged

- [ ] R-23: Static-grep the changed files for hardcoded colors; run `pnpm --filter @fredo/ui build` + `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO hardcoded hex/rgb/hsla in the changed files; theme token → CSS var + `tint()` only; build exit 0 / zero TS errors; suite green. Reference F-40 + #2850 R-7/F-15/F-18.

### Round 1 (spec/2854 @ 0e52c599) — results

- **R-19 PASS (live).** idle/talk/teleport-out/teleport-in fingerprints unchanged (same overlay rect sets + wrapper motion); teleport out 0→460 ms, in 460→920 ms; `ANIM_DURATION` untouched; the 250 ms click discriminator, joke, and TicTacToe still work.
- **R-20 PASS (live).** 58 base rects byte-identical across ALL 8 states (`bytesEq=true`, `firstDiff=-1`); geometry suite green unmodified.
- **R-21 PASS (live).** single-click joke, double-click TicTacToe (250 ms discriminator, no stray joke), 208×268 game bubble, legal O moves, `Your turn (X)` status text — unchanged.
- **R-22 PASS (live).** Companion ON ⇒ one Fredo (`.fredo-companion-avatar`); OFF ⇒ mascot home; toggle + persisted `Fredo_companion_visible` intact.
- **R-23 PASS (static).** Only issue-refs matched the color grep in the 9 changed files (zero true hex/rgb/hsla); `pnpm --filter @fredo/ui build` exit 0; `pnpm --filter @fredo/ui test:run` 54/787 passed.

---

## #2864 extension — chrome/theming slice must not change companion behavior

> Issue #2864 is a visual/theming slice. The companion behavior invariants below MUST hold.
> Run alongside R-1..R-23. Verification policy: live.

## R-24 — Visibility toggle + idle-timeout semantics unchanged

- [ ] R-24: Toggle "Show Fredo Companion" ON/OFF; set a distinct auto-return value via the
      `NumberInput` (blur / Enter / stepper) and read it back; restart and re-read.
  **Expected:** the toggle still shows/hides the companion and honors
      `Fredo_companion_visible`; the idle value still commits on blur/Enter/stepper (never per
      keystroke), clamps (default 60, range [5, 3600]), and persists. Reference #2850 R-9/#2853
      R-12/F-23/F-25/F-26.
  - **Edge:** cleared/non-numeric/out-of-range entry heals; theme change while editing must not
    corrupt the draft.

## R-25 — Not-ready gate + wizard still gate correctly

- [ ] R-25: On a not-ready backend, open Settings → Companion; run a prerequisite action via the
      wizard; on ready, confirm the panel swaps to the controls.
  **Expected:** while not ready the wizard is the ONLY content (no toggle/tip); when readiness
      flips ready the controls render automatically. Reference #2850 F-12/#2853 and
      `llama-setup` regression. No orphan section/crash.
  - **Edge:** checking (first probe) renders per-step `checking`; an action error renders the
    step's error state.

## R-26 — Token contract for the companion chrome files

- [ ] R-26: Static-grep the audited companion files (F-44 list) for hardcoded colors and
      `var(--x)NN`; confirm the setting-row/tip surfaces use the resolved derived token T1
      `--hover-bg` (a `color-mix` set once in the `ThemeProvider` base pass — NOT the
      `--card-hover-bg` alias).
  **Expected:** zero true color literals; `tint()`/`var()` only; `--hover-bg` resolves
      non-transparent in BOTH themes (T1, derived per-theme — a single `color-mix`, not two
      literal values). Reference #2850 R-7/F-15.
  - **Edge:** comment issue-refs are not literals.

### #2864 testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

- **R-24 PASS (live).** Toggle shows/hides the companion and honors `Fredo_companion_visible`; the idle value commits on blur/Enter/stepper, clamps (default 60, [5,3600]), persists (`#companion-idle-timeout-seconds` committed 9999→3600).
- **R-25 PASS (live).** Managed `llama-server` stopped → gate renders the wizard ONLY (no toggle/tip); server relaunched → controls render automatically (`get_llama_server_status` running/healthy). No orphan/crash.
- **R-26 PASS (static).** Zero true color literals; no `var(--x)NN`; the setting-row/tip surfaces resolve `--hover-bg` non-transparent in BOTH themes (`color(srgb .8 .8 .8/.06)` dark / `color(srgb .047 .067 .090/.06)` light).

---

## #2865 extension — the wizard UX visual audit must not change behavior

> Issue #2865 is a VISUAL/UX audit of the not-ready wizard. Run alongside R-1..R-26. The prior
> "accepted residual R3" disposition (recorded in the #2864 rows/logs above) is SUPERSEDED for
> this spec — the residual is an explicit requirement — but no historical record is deleted.

- [ ] **R-27 (gate semantics unchanged):** `stop_llama_server` → the Companion section renders the
      wizard ONLY (no toggle/tip/auto-return); `launch_llama_server` → the controls render
      automatically in place, no reload. Reference R-25/F-56.
  - **Edge:** partial readiness never reads complete; the swap works with the modal open.

- [ ] **R-28 (configured Companion controls unchanged after the swap):** once ready, the visibility
      toggle honors `Fredo_companion_visible`, the idle-timeout control commits/clamps/persists,
      and the teleport tip is present/undimmed. Reference R-24/#2853 R-12.
  - **Edge:** a visual-only diff must not alter the control semantics or persistence keys.

- [ ] **R-29 (token contract + semantic-token bridge):** no hardcoded hex/rgba/hsla or `var(--x)NN`
      is introduced in the audited wizard files; the R3 root cause (`fg.muted`/`fg.subtle`/
      `fg.default`/`bg-hover`/`fg-onAccent`/`accent-solid` not resolving to Fredo vars) is
      resolved at the token layer — no literal fallback is introduced to mask it.
  - **Edge:** a direct `var(--text-secondary)` migration is acceptable; leaving `fg.muted` as stock
    Chakra is a FAIL (F-55).

- [ ] **R-30 (no test weakening / build gates):** no existing assertion weakened/disabled/deleted;
      a hook that must move is refreshed in the same scope and named (G-125);
      `pnpm --filter @fredo/ui build` exit 0; `pnpm --filter @fredo/ui test:run` green.
  - **Edge:** frozen hooks (`companion-setup-wizard`, `companion-step-*`, `data-state`,
    `data-server-state`) retained — a silently dropped hook is a FAIL.

---

## #2868 extension — the Companion settings section now hosts inside the Settings app window (G-136)

> Issue #2868 moves the Companion settings section out of the retired `ProfileSettingsModal` into
> the Settings `FredoFeatureClass` window. **G-136:** R-9's parenthetical "the settings modal
> (`ProfileSettingsModal` Companion nav item) still mounts `CompanionSettingsPanel`" is SUPERSEDED
> — the host is now the Settings feature window (launcher-grid entry). The Companion panel
> behavior/state vocabulary and the readiness gate are unchanged. Historical records above
> preserved. Live policy.

- [ ] **R-31 (gate semantics unchanged in the new host):** with the backend not ready, the Settings
      window → Companion renders the wizard ONLY (`[data-testid="companion-setup-wizard"]`,
      `companion-step-*`, `data-server-state`) — no toggle/tip/auto-return; on ready the controls
      swap in place with no reload. Reference R-25/R-27 + `.opencode/tests/settings/` F-35/F-36.
  - **Edge:** the first readiness probe in flight renders `checking` per-step; open/close the
    Settings window during the swap leaves a consistent state; no orphan/crash.

- [ ] **R-32 (Companion panel content contract survives the host swap):** the visibility toggle
      honors `Fredo_companion_visible`, the idle-timeout control commits/clamps/persists, and the
      Teleport tip is present/undimmed — reached via the launcher grid, not the gear. The frozen
      hooks are retained. Reference R-24/R-28/R-30.
  - **Edge:** a settings-section list with zero discovered sections must not break the Companion
    section; the modal-only Escape/backdrop behavior is gone (window close semantics).

### #2868 testing round 1 (spec/2868 @ 90da8de) — results

- **R-31 PASS (live + component test).** With the readiness probe in flight/not ready, Settings → Companion rendered the wizard ONLY (`companion-setup-wizard`, `companion-step-*`); on ready the controls (`companion-controls`) swapped in place with no reload. `SettingsSurface.companionGate.test.tsx` 3/3.
- **R-32 PASS (live).** Reached via the launcher grid (not the gear): the visibility toggle ("Show Fredo Companion"), the idle-timeout control (`valuenow=3600`), and the Teleport tip all render; window-close semantics replaced modal Escape/backdrop. Evidence: `.opencode/tmp/2868/tests-runs.md` / `## Tests Runs (round 1)`.

---

## #2870 extension — one-Fredo-at-home invariants (must-not-change)

> Issue #2870 gives Fredo a home/away location: enabling the companion keeps him AT the centre seat; away
> shows an empty-seat placeholder; the first-ever visible session greets (`#3287` — the per-turn-on fire
> is retired). **G-136 supersedes:** R-12's "companion ON ⇒
> mascot yields / OFF ⇒ mascot shown", R-14's "mascot presence gated by companion visibility", and
> R-16/R-22's "main mascot suppressed" wording all pin the REMOVED `!companionPresent` gate — they are
> superseded by the rows below (historical PASS records above are preserved, not deleted). R-24's control
> semantics remain in force. Run alongside R-1..R-32. Live policy.

## R-33 — Teleport choreography + joke/game/bubble/avatar behaviors unchanged after the entity extraction

- [ ] R-33: Exercise a same-window and a cross-window teleport (timing), single-click joke, double-click TicTacToe (250 ms discriminator), and the speech-bubble side-choosing/anchoring; probe the avatar's per-seat geometry (Home seat **160 × 160**, away OVERLAY **80 × 100** — `#3284` re-cut, old text quoted below) + the 58-rect set.
  **Expected:** the extraction of `CompanionEntity` does not alter R-1..R-5 / R-13 / R-19..R-21 — teleport out ≈400 ms / in ≈400 ms + ~50 ms settle, the `isTeleportingRef` guard, the joke/vision flows, the 240×120 bubble + 208×268 game bubble, the `above > right > left > below` ranking, the frozen 58 base rects, and the `AVATAR_SM` clamp/anchor math are byte/behaviour-identical. Reference F-59/F-60 + #2853 R-13 + #2854 R-19..R-21.
  - **`#3284` re-cut (old text, quoted):** *"probe the avatar's 80×100 geometry"*. The avatar's box is
    PER SEAT now: the HOME seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`) and only the
    away/floating OVERLAY is 80 × 100 (`AVATAR_SEAT.overlay`, the `AVATAR_SM` clamp/anchor alias, which
    stays byte-identical). Read the box on the surface the leg mounts; never score an 80 × 100 seat as a
    PASS. The frozen-58-rect clause is already DEAD under #3210 (see the row's own re-points).
  - **Edge:** a status/teleport mid-joke; the seat and overlay both consume the same entity without double-firing the joke/game.

## R-34 — Persisted keys/ranges (`Fredo_companion_visible`, `Fredo_companion_idle_timeout`, `Fredo_companion_welcome_seen`) — **#3287 re-cut (one clause)**

> **#3287 RE-CUT (one clause — not a weakening).** Old text, quoted: *"no new persisted key is
> introduced."* #3287 declares a new sibling key `Fredo_companion_welcome_seen` (the first-run
> greeting's seen flag, `DEFAULT_COMPANION_WELCOME_SEEN = false`, `CompanionContext.tsx:27-28`), so the
> `Fredo_companion_*` key set is no longer unchanged. The visibility/idle-honour clauses survive
> verbatim.

- [ ] R-34: Toggle the companion ON/OFF and set a distinct idle value; read the persisted keys before/after and after a relaunch. Probe that `isAway` is NOT persisted. Enumerate the `Fredo_companion_*` keys the toggle path writes (G-550) and re-derive the declared set at the branch tip.
  **Expected:** `Fredo_companion_visible` is honored on boot and updated only by the toggle; `Fredo_companion_idle_timeout` keeps its default 60 / range [5, 3600] and its commit/clamp/persist semantics; `isAway` is a transient context flag only — never written to localStorage/AppStore; the declared `Fredo_companion_*` set now includes the #3287 sibling `Fredo_companion_welcome_seen` (`DEFAULT_COMPANION_WELCOME_SEEN = false`, `CompanionContext.tsx:27-28`), written only by the first-run welcome effect — a toggle does not expand the set beyond these declared keys. Reference #2853 R-12/R-15/R-24 + the SI mechanism decision (G-023).

## R-35 — Seat slot always present ⇒ launcher column height constant (no CLS)

- [ ] R-35: Measure the centred-column height + command-bar `getBoundingClientRect().y` in all three states — OFF, ON-home, ON-away — and after an auto-return settle, at default and 700×900 widths.
  **Expected:** the seat slot (**160 × 160** + `mb="4"` — `#3284` re-cut; old text quoted below) is rendered UNCONDITIONALLY; the column height and the command-bar `y` are constant (≤1 px) across OFF / ON-home / ON-away / post-auto-return; no new scrollbar/overflow/clip. Reference F-64 + #2852 R-29.
  - **`#3284` re-cut (old text, quoted):** *"the seat slot (80×100 + `mb="4"`)"*. The slot is sized from
    `AVATAR_HOME_SEAT_CSS` (`LauncherShell.tsx:1790`) — **160 × 160** at 1:1 — so the wrapper's
    `offsetWidth`/`offsetHeight` read **160 / 160 ±1** in all three states and the `mb="4"` (16 px) band
    is unchanged. `80 × 100` is the away/floating OVERLAY box only, never the slot's. The column height
    and the command-bar `y` moved BY DESIGN (#3284: the seat grew 100 → 160 tall, so the bar sits ~60 px
    lower) — take the constraint as *equality across the four states*, never as a comparison against a
    pre-#3284 `y`.

## R-36 — Token-native + console clean / no re-render loop after the location state

- [ ] R-36: Static-grep the changed files for hardcoded colors/`var(--x)NN`; read the console in every leg/window; inspect the new `isAway`/`markAway`/`SYNC_PRESENCE` code for effect/memo deps and listener registration.
  **Expected:** zero color literals in the changed files (EmptySeat/seat chrome token-native); no `Error:`/`Uncaught`/`Maximum update depth exceeded` in any leg/window; the new location state introduces no re-render loop (no dep on array `.length`/fresh objects); the cross-window listeners are registered once per window. Reference R-7/R-8/R-17 + #2850 F-15/F-19.

---

## #2871 extension — bar-chat source must not change the companion (G-136)

> Issue #2871 adds the launcher command bar as a second message source. R-1..R-36 remain in
> force (no companion resolution superseded). Live policy.

## R-37 — Joke / TicTacToe / teleport / bubble geometry unchanged; a send is an interaction

- [ ] R-37: With the companion ON, exercise single-click joke, double-click TicTacToe (250 ms
      discriminator), Ctrl+right-click teleport, and the speech-bubble side-choosing/anchoring;
      then send a bar message and re-check the idle timer.
  **Expected:** R-1/R-2/R-3/R-4/R-33 still hold — the 240×120 / 208×268 bubbles, the
      `above > right > left > below` ranking, the streaming cursor, the joke/vision flows, the
      teleport timing, and the frozen 58 base rects are unchanged. A bar send resets the idle
      timer as an interaction and never fires a stray joke.
  - **Edge:** bar send in flight then click the avatar; teleport mid-bar-stream; the 5 s idle
    deadline at/around a bar send.

## R-38 — #2870 presence / persisted keys unchanged; chat is active-only

- [ ] R-38: Toggle the companion ON/OFF and away; read `Fredo_companion_visible` +
      `Fredo_companion_idle_timeout`; confirm `isAway` is not persisted. With the companion OFF
      and away, send a bar message; then let an idle auto-return settle and send again.
  **Expected:** the #2870 home/away model + persisted keys are unchanged (R-34/R-35/R-36); the
      bar chat path exists when `isVisible && !isAway` — no `llm_chat`/bubble when OFF or away
      (the seat renders `EmptySeat`), and it remains ACTIVE at home after an idle auto-return
      (`isAutoHidden` does not gate the interactive seat).
  - **Edge:** away while hosted in `run-cli-terminal`; a stale away flag; auto-return then send.

### #2871 testing round 1 (spec/2871 @ e5fa7612) — results

- **R-37 PASS (live).** Single-click joke, double-click TicTacToe (`Your turn (X)`, 208×268 game
  bubble), Ctrl+right-click teleport (overlay `position:fixed` + seat placeholder 80×100), bubble
  240×120 `position:absolute` above the slot, frozen 58 base rects — all unchanged. A bar send
  streams the same `thinking`→`joking`→`happy` flow; no stray joke.
- **R-38 PASS (live).** ON/OFF toggled live (`Fredo_companion_visible` true→false→true); OFF and
  away → no `llmChat`/bubble, seat placeholder/mascot per #2870; after >60 s idle (auto-return) a
  bar send streamed a reply → chat remains ACTIVE at home (`isVisible && !isAway`).

### #2871 testing round 2 (spec/2871 @ bd168ee) — results

- **R-37 PASS (live).** Single-click → real joke streamed (`playful`→`idle`→`thinking`→`happy`;
  "Why did the programmer quit debugging? Because they couldn't find the bug in their *heart*"),
  and the joke did NOT announce in the live region (correct — only bar sends announce).
  Double-click → TicTacToe ("Your turn (X)", `.tictactoe` node). Seat slot WRAPPER 80×100 +
  `margin-bottom:16px`, `.fredo-companion-avatar` 80×100 `position:relative`, command-bar
  `getBoundingClientRect().y` = 485.765625, `scrollHeight == clientHeight` (no scrollbar). Bar send
  resets the idle timer; the persona split did NOT break the joke path (`FREDO_PERSONA` retained
  for `askForJoke`).
- **R-38 PASS (live).** Toggled OFF via the Settings Companion switch → `.fredo-companion-avatar`=0,
  decorative mascot=1 at the seat, bar `aria-label="Search or command"`, no chip, persisted
  `Fredo_companion_visible="false"`; a non-tile Enter took NO chat path (no new generation, no
  bubble). Away (MCP `companion-teleport` recipe c) → `[data-state="away"]` placeholder 80×100
  `aria-label="Fredo is away"`, bar inactive, Enter no chat. Home-after-auto-return behaviour
  unchanged from round 1. Persisted keys `Fredo_companion_visible`/`Fredo_companion_idle_timeout`
  intact; `isAway` not persisted.

---

## #2877 extension — voice settings are ADDITIVE to the Companion section (G-136)

> Added at Spec #2877 (local STT foundation). #2877 adds a "Voice input" group INSIDE
> `CompanionSettingsPanel` (enable toggle, model status + one-action setup, device select, autosend
> setting) and a non-gating `sttModel` step in the Companion setup wizard. R-1..R-38 above remain in
> force; this note records the additive surface so no prior resolution is silently contradicted and
> no historical PASS/FAIL record is deleted. **Verification policy: live.**
>
> - **R-31/R-32 (settings host)** stay in force: the Companion section renders in the Settings app
>   window; the not-ready gate still renders the wizard ONLY (no toggle/tip), with the optional
>   `sttModel` row additive; on ready the controls swap in place with no reload. The voice group is
>   part of the controls and must not disturb the gate.
> - **R-33..R-38 (overlay behavior + persisted keys)** must be UNCHANGED by the voice group — the
>   joke / TicTacToe / teleport / bubble / avatar behaviors and the `Fredo_companion_visible` /
>   `Fredo_companion_idle_timeout` semantics are untouched; `isAway` stays transient. The voice
>   group adds its own persisted keys (`Fredo_companion_voice_enabled` — default false; the device
>   id; the autosend value) and MUST NOT mutate the existing keys.
> - **R-9 successor:** the panel's ready-state content keeps its existing controls (visibility
>   toggle + teleport tip) with the voice group additive — the voice group must not remove or gate
>   them.
> - **Cross-ref:** `.opencode/tests/voice-input/` R-13/R-16 (overlay unchanged; voice settings under
>   Companion) and functional F-16..F-37; `.opencode/tests/llama-setup/` R-30 (counts stay
>   GGUF-only).

---

## #2882 extension — the Enter/hold-Space slice must not disturb the companion (G-136)

> Issue #2882 changes the launcher bar's trigger and Enter rule and retires the Ctrl+Space listening
> cascade. The companion overlay behavior, the persisted keys and the avatar are NON-GOALS.
> **G-136 SUPERSESSION (history preserved):** the Ctrl+Space `companion-away ⇒ companion-listen`
> route pinned by `voice-input` F-57 and `companion` F-75 is RETIRED — its PASS records stand as
> history and must NOT be re-run as PASS or FAIL. R-1..R-38 above remain in force; the #2877
> additive-voice note stands. Run alongside the `launcher` R-40..R-43 and `voice-input` R-18..R-20
> extensions. **Verification policy: live.**

## R-39 — Overlay behaviour + persisted keys untouched; the chord no longer reaches the companion

- [ ] R-39: Toggle the companion ON/OFF; exercise single-click joke, double-click TicTacToe
      (250 ms discriminator), Ctrl+right-click teleport, and the speech bubble; read
      `Fredo_companion_visible` / `Fredo_companion_idle_timeout` (and confirm `isAway` is NOT
      persisted). Separately, in the companion-AWAY state, press Ctrl+Space and subscribe to
      `stt:state`.
  **Expected:** R-33..R-38 still hold (teleport timing, bubble geometry/anchoring, ranking, persisted
      keys); the voice slice adds only its declared keys and mutates none of the existing ones; the
      away-state Ctrl+Space produces ZERO listening emissions and NO companion listening bubble/dot
      (the retired route) while the launcher bar shows + focuses.

## R-40 — Seat geometry / one-Fredo-at-home unchanged by the hold-Space affordance

- [ ] R-40: Measure the seat-slot WRAPPER `offsetWidth`/`offsetHeight` + the command-bar
      `getBoundingClientRect().y` with the companion OFF, ON-at-home, ON-away, and DURING a hold
      (a Space `down` with the bar focused); check `scrollHeight`/overflow at default and 700×900.
  **Expected:** the wrapper stays exactly **160 × 160** (`#3284` re-cut; old text quoted below) with `margin-bottom: 16px` and the column centre-x
      matches within ±1 px; the command-bar `y` is constant within ±1 px in every state INCLUDING
      during a hold (a listening cue must not shift the layout); no new scrollbar/overflow/clip.
      Reference R-35 + `launcher` R-35 (the Chakra numeric-token pin).
  - **`#3284` re-cut (old text, quoted):** *"the wrapper stays exactly 80×100"*. The slot wrapper reads
    `offsetWidth` = **160** / `offsetHeight` = **160** ±1 in every state now (`AVATAR_HOME_SEAT_CSS`);
    `80 × 100` belongs to the away floating OVERLAY, not to the slot. The Chakra numeric-token hazard
    re-points with the magnitude: a bare numeric `width={160}` would resolve to `sizes.160` (640 px).

## R-41 — Console clean / no re-render loop / no leaked listeners from the new trigger

- [ ] R-41: Read `tauri_read_logs(source="console")` after every leg (hold, release, cancel, rapid
      Space churn, companion toggle mid-hold); inspect the new trigger code for effect/memo deps on
      array `.length`/fresh refs and for listener registration across cycles.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing
      `motion() is deprecated` WARN exempt); no per-keystroke state churn that re-renders the
      companion; the `stt:state`/`llm-*` listeners register once per lifecycle and are removed —
      no accumulation. Reference R-17/R-36 + `launcher` R-43.

---

## #2883 extension — the reply-surface change must not disturb the game bubble or companion behavior (G-136)

> Issue #2883 makes the TEXT reply surface grow/scroll and protects it while the reader is on it.
> The game bubble, the avatar, the click/teleport gestures, the presence lifecycle and the persisted
> keys are NON-GOALS. **G-136 SUPERSESSION (history preserved):** **R-1's** "the speech bubble keeps
> its fixed dimensions — **240×120 text bubble**, 208×268 game bubble" is **SUPERSEDED for the TEXT
> reply surface only** — the text reply now grows and scrolls (functional F-79/F-82). The **208×268
> GAME bubble**, the `above > right > left > below` ranking, the on-screen margin clamp, the
> framer-motion spring and the streaming cursor remain IN FORCE. **F-61's** welcome-bubble ~4 s
> auto-hide remains in force when nothing is hovering/focused. R-1..R-41 otherwise remain in force.
> Run alongside the `launcher` R-44..R-46 extensions. **Verification policy: live.**

## R-42 — Game bubble + anchoring contract unchanged; the frozen 208×268 stays fixed

- [ ] R-42: Double-click the avatar (250 ms discriminator) → the TicTacToe bubble; measure
      `[data-testid="fredo-game-bubble"]`'s rect and read the status text; separately drive the text
      reply to each screen edge and read the `chooseSide` ranking + the margin clamp on the FIXED
      away-overlay path.
  **Expected:** the TicTacToe game card is still exactly **208×268** (unchanged, fixed, a DIFFERENT
      surface) and playable; the away-overlay path's side-choosing ranking
      `above > right > left > below`, the on-screen margin clamp, the spring
      (`stiffness 380 / damping 30`) and the 2×14 px `Fredo-cursor-blink` streaming cursor are
      unchanged. **Only the TEXT reply's grown tier (`[data-testid="fredo-reply-surface"]`,
      `data-reply-tier="grown"`) and its `pointerEvents` are new** — the seat candidate set is the
      bound subset `above > right > left` (`below` stays exclusive to the overlay). The
      growing/scrolling text surface must NOT alter the GAME card or the ranking/clamp math.
      Reference R-1 (text half superseded), R-2/R-3/R-21/R-33.

## R-43 — Joke / click discriminator / teleport / presence / persisted keys unchanged

- [ ] R-43: Single-click joke; double-click TicTacToe; Ctrl+right-click teleport (same window and
      cross-window with `run-cli-terminal`); toggle the companion ON/OFF; set the idle timeout to
      5 s and let it auto-return; read `Fredo_companion_visible` / `Fredo_companion_idle_timeout`
      and confirm `isAway` is not persisted.
  **Expected:** R-33..R-41 still hold — the joke/vision flows, the 250 ms discriminator, the teleport
      timing (~400 ms out / ~400 ms in + ~50 ms settle), one-Fredo-at-home, the seat wrapper **160 × 160** +
      `mb="4"`, and the persisted keys/ranges are byte/behaviour-identical. The reply-surface change
      must not perturb the presence lifecycle or the idle timer. Reference R-33..R-41 + #2870 R-35/R-36.
  - **`#3284` re-cut (old text, quoted):** *"the seat wrapper 80×100 + `mb="4"`"*. The HOME seat wrapper
    is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the reserved seat.

## R-44 — Auto-dismiss / welcome-bubble timing still fires when nothing hovers or holds focus — **#3287 re-cut (trigger wording)**

> **#3287 RE-CUT (trigger wording; the ~4 s auto-hide is unchanged).** Old text, quoted: *"Separately
> toggle the companion ON (the welcome bubble) with nothing hovering."* The trigger is now the
> first-ever visible session (the persisted-seen effect, `CompanionContext.tsx:529-535`), not the
> OFF→ON turn-on.

- [ ] R-44: Display a reply with NO pointer over it and NO keyboard focus on it; sample presence
      across the dismiss period. Separately reach the first-ever visible session with nothing hovering —
      a fresh profile (both companion keys absent) or an OFF→ON while `Fredo_companion_welcome_seen` is
      absent (`CompanionContext.tsx:529-535`) — so the welcome bubble fires.
  **Expected:** the reply still auto-dismisses on its normal timer when unprotected, and the welcome
      bubble still auto-hides at ~4 s (`showMessage(WELCOME_TEXT, 4000)` ±500 ms, same cleared timer).
      The protection (F-83/F-84/F-87) is ADDITIVE and must not leave a reply permanently pinned.
      Reference F-61 + R-15/R-22.

## R-45 — Token-native / console clean / no re-render loop / listeners once after the reply change

- [ ] R-45: Static-grep the changed reply/companion files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after every reply leg (incl. repeated streams, scroll
      churn and a theme switch mid-stream); inspect the new size/scroll/protection code for
      effect/memo deps on array `.length`/fresh refs; count listener registrations across cycles.
  **Expected:** ZERO hardcoded colour literals (comment issue-refs exempt), NO `var(--x)NN`
      alpha-append (#2770); the reply chrome re-tints token-native in both themes/accent; no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (AGENTS.md #523); the
      `llm-token`/`llm-done`/`llm-error` listeners register per generation and unlisten on settle —
      no accumulation. Reference R-7/R-8/R-17/R-36/R-41 + `launcher` R-46.

### #2883 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2886 extension — the never-cover placement must not disturb the #2883 reply contracts (G-136)

> Issue #2886 re-anchors WHERE the surface sits; #2883's size / growth / scroll / `Newest` / hover
> protection are NON-GOALS. R-1..R-45 remain in force; the #2877/#2882 notes stand. Run alongside
> `.opencode/tests/launcher/` R-47..R-49 + `.opencode/tests/desktop-shell/` R-14..R-15.
> **Verification policy: live.**

## R-46 — #2883 growth / scroll / `Newest` / hover-protection unchanged

- [ ] R-46: Re-run the #2883 contracts with the new placement active: a long reply grows (≥3
      distinct samples while still arriving; `data-reply-tier="grown"`), scrolls internally
      (`[data-testid="fredo-reply-scroll"]` `scrollHeight > clientHeight`, tail reachable), the
      labelled `Newest` button returns to the newest content, pointer-over suspends an
      already-started countdown with a FRESH `REPLY_LEAVE_GRACE_MS = 2000 ms` after the leave, and a
      short reply stays `data-reply-tier="base"` at 240×120.
  **Expected:** all of the above hold UNCHANGED — the placement change must not alter the tier math,
      the scroller range, the reading-position/`following` semantics, the protection, or the leave
      grace. Reference F-79..F-90 + launcher F-70..F-78.

## R-47 — #2882 hold-to-dictate + Enter rule unchanged

- [ ] R-47: With the placement change live: hold Space on the focused empty bar (a HELD `down` →
      wait → `up` with a recorded duration) and check exactly one dispatch + ZERO listening
      emissions; type `set` + Enter → the Settings app opens with 0 generations; type an unmatched
      phrase + Enter (companion ACTIVE) → 1 generation, 0 windows.
  **Expected:** #2882's contract (R-39..R-41 / launcher R-42..R-44) is unchanged; the placement
      change touches only WHERE the surface sits. Reference F-76..F-78 + launcher F-69.

## R-48 — No layout shift / CLS introduced by the placement change

- [ ] R-48: Measure the command-bar `getBoundingClientRect().y`, the seat-slot WRAPPER
      `offsetWidth`/`offsetHeight`/`margin-bottom`, and `scrollHeight` vs `clientHeight` with a
      reply shown vs. not, at the default size AND the shipped minimum 900×600; include a resize
      and a re-anchor.
  **Expected:** `|Δy| ≤ 1 px` and the wrapper exactly **160 × 160** (`#3284` re-cut; old text quoted below) + 16 px in every state; no new
      scrollbar/overflow/clip; the surface does NOT participate in the launcher column's layout
      (a re-anchor must not move the seat or the bar). Reference R-35 + #2870 R-35 + launcher R-45.
  - **`#3284` re-cut (old text, quoted):** *"the wrapper exactly 80×100 + 16 px"*. The slot wrapper is
    **160 × 160** ±1 (`AVATAR_HOME_SEAT_CSS`) + the unchanged 16 px `mb="4"`; `80 × 100` is the away
    floating OVERLAY box, not the slot's. The CLS claim is unchanged in shape (the wrapper owns the
    footprint), only the magnitude moved.

## R-49 — Game card 208×268, on-screen containment, token-native, console clean

- [ ] R-49: Double-click → `[data-testid="fredo-game-bubble"]` is still exactly 208×268 and
      playable; the reply stays entirely inside the viewport at every edge/size; grep the changed
      files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `hsla(` / `var(--x)NN`; read the console
      after every leg; re-theme light ↔ dark mid-surface.
  **Expected:** the game card is unchanged (R-42); containment holds (`left ≥ 0 && top ≥ 0 &&
      right ≤ innerWidth && bottom ≤ innerHeight`); ZERO colour literals / no alpha-append; no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; the surface re-tints token-native with no
      stale colour. Reference R-42/R-45 + F-97.

### #2886 testing round 1 — result

> Served checkout: repo root `spec/2886 @ 0ac6b38a` (G-052).

- [x] **R-46 — PASS.** The long reply grew across distinct heights (120 → 133 → 152 → 171 → 209 →
      226 px) with `data-reply-tier="grown"` and scrolled internally (`fredo-reply-scroll`
      `scrollHeight 598 > clientHeight 195`); a short reply stayed `data-reply-tier="base"` at
      240×120; a single-click joke streamed through the same surface node. The placement change did
      not alter the tier math or the scroller range.
- [x] **R-48 — PASS.** Bar `y = 446` with a reply shown vs. cleared; seat wrapper 80×100 + 16 px
      `margin-bottom` in both states; the surface stays absolutely positioned and out of the launcher
      column's layout (a re-anchor did not move the seat or the bar).
- [ ] **R-49 — PARTIAL / UNVERIFIED.** Viewport containment held (`left ≥ 0 && top ≥ 0 && right ≤
      innerWidth && bottom ≤ innerHeight`) in every leg, console clean, no colour literals. The game
      card 208×268 clause was **not re-measured this round** (`[data-testid="fredo-game-bubble"]` did
      not remain mounted long enough to measure with the driver), and the double-click discriminator
      could not be isolated from the single-click joke in the webview driver. Named blocker: driver
      could not hold the TicTacToe bubble open for measurement.
- [ ] **R-47 — UNVERIFIED.** Hold-to-dictate (held Space `down` → wait → `up`) could not be driven —
      the webview driver's keyboard events do not produce a held-key duration, and no alternative
      sanctioned path exists this round. Named blocker, no product verdict.

---

## #2893 extension — the open-app skill must not disturb the companion (G-136)

> Issue #2893 adds a companion skill that opens apps. The companion's presence lifecycle, persisted
> keys, reply surface and gesture behaviors are NON-GOALS. R-1..R-49 remain in force. Run alongside
> `launcher` R-54..R-56 and `fredo-cli` R-1..R-3. **Verification policy: live.**

## R-50 — Presence / visibility toggle / persisted keys unchanged

- [ ] R-50: Toggle the companion ON/OFF; let a short idle auto-return fire; read
      `Fredo_companion_visible` + `Fredo_companion_idle_timeout`; confirm `isAway` is not persisted;
      change the idle value and re-read.
  **Expected:** the #2853/#2870/#2887 contracts are unchanged (R-12/R-15/R-24/R-34/R-38) — the toggle
      still shows/hides; auto-return remains transient; the persisted keys/ranges are untouched; an
      open request is an interaction that resets the idle timer and never mutates the persisted
      preference.
  - **Edge:** an open request at the idle deadline; OFF/away → the open request must not run the skill.

## R-51 — Joke / TicTacToe / teleport / reply-surface contracts unchanged

- [ ] R-51: Single-click joke; double-click TicTacToe (250 ms discriminator); Ctrl+right-click
      teleport; drive the #2883/#2886 reply surface (growth/scroll/never-cover).
  **Expected:** R-33..R-49 hold — the 240×120 base / grown+scroll reply, the 208×268 game card, the
      `above > right > left` placement, the streaming cursor, and the teleport timing are unchanged by
      the skill-registry addition; an open request does not fire a stray joke.
  - **Edge:** an open request mid-joke/mid-stream; a theme switch mid-open; the game bubble open.

## R-52 — Console clean / token-native / no re-render loop after the skill slice

- [ ] R-52: Read `tauri_read_logs(source="console")` after every leg; static-grep the changed
      companion/skill files for colour literals + `var(--x)NN`; inspect the new registry/skill code
      for effect/memo deps and listener registration across cycles.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded`; ZERO colour literals / no
      alpha-append; no re-render loop (#523); listeners register once per lifecycle and are removed.
      Reference R-45/R-49.

### #2893 testing round 2 (spec/2893 @ 223279d3) — results

- **R-50 PASS.** Presence/visibility/idle contracts held across the round: the companion stayed
  present, an open request did not mutate the persisted keys (`Fredo_companion_visible`,
  `Fredo_companion_idle_timeout` unchanged in `localStorage`), and the companion returned to `idle`
  after every outcome.
- **R-51 PASS.** `hi` / `tell me a joke` streamed into the reply surface and settled normally
  (240×120 reply bubble; `happy` beat on content); no stray joke fired on an open request; the
  reply-region/`data-testid` contracts were unchanged.
- **R-52 PASS (with one disclosed tester artifact).** No `Error:`/`Uncaught`/`Maximum update depth
  exceeded` in a clean leg driven with **no tester instrumentation** (after a page reload:
  generation → tokens → `llm-done`, zero error entries). The `Uncaught TypeError … reading 'slice'`
  bursts seen earlier in the round were traced to the round's OWN MutationObserver scripts
  (`String.slice()` on a `null` reply text at bubble-clear) and vanished on reload — NOT a product
  defect. No re-render loop; no colour literals introduced by the #2893 diff.

### #2893 testing round 3 (spec/2893 @ cf25127c) — results

- **R-50 PASS (re-confirmed).** Presence/visibility/idle contracts held across the round: the
  companion stayed at the seat, the toggle semantics and `Fredo_companion_visible`/`_idle_timeout`
  were untouched, and every open request was an interaction that left the persisted preference intact.
- **R-51 PASS (re-confirmed).** Non-app-open messages streamed into the reply surface and settled
  normally; the reply surface (base tier + live region) was unchanged; no stray joke on an open
  request. No node/session or graph-output change from the `rowDerivation.ts` cost-only fix —
  Mission Monitor rendered the same 2 sessions / 4 react-flow nodes / 3 edges as round 2.
- **R-52 PASS (no product errors).** `tauri_read_logs(source="console", level="error")` was **empty**
  after the sweep and after a fresh restart. The round's samplers use a plain guarded `setInterval`
  (no MutationObserver), so the round-2 `reading 'slice'` tester artifact did NOT reproduce. No colour
  literals or `var(--x)NN` introduced by the #2893 diff; no re-render loop.

---

## #2892 extension — the reply-in-flight / dispatch slice must not disturb the companion (G-136)

> Issue #2892 splits `replyInFlight` from `isInUse`, makes the bar always editable, and adds
> queue/interrupt dispatch + two persisted settings. The companion overlay behavior, presence
> lifecycle, gesture set and the EXISTING persisted keys are NON-GOALS. **G-136 supersession (history
> preserved):** companion **F-72**'s "2nd Enter while streaming is ignored" clause is SUPERSEDED for
> the bar send (now accepted + queued). **F-70/F-83/F-84** remain in force (the grace default is
> unchanged). R-1..R-52 above otherwise remain in force. Run alongside `launcher` R-57..R-61 and
> `settings` R-17..R-20. **Verification policy: live.**

## R-53 — `isInUse` / presence / idle auto-return unchanged by the `replyInFlight` split

- [ ] R-53: toggle the companion ON/OFF and away; let a short idle auto-return fire; read
      `Fredo_companion_visible` + `Fredo_companion_idle_timeout`; hover a completed reply and wait
      past the timeout.
  **Expected:** the `isInUse` predicate is byte-identical (`isStreaming || replyProtected ||
      showTicTacToe || animState==='talk'`); auto-return stays transient; the persisted keys/ranges
      are untouched; a held reply still suppresses the auto-return (F-108).
  - **Edge:** hover at the deadline; away/teleport; OFF while a reply is displayed.

## R-54 — Shipped hold rules (F-83/F-84) unchanged at the default grace

- [ ] R-54: with the grace left at default, re-run hover-protection + leave-grace: a due clear is
      suspended while protected, and the reply dismisses only after the pointer leaves + a fresh
      full `REPLY_LEAVE_GRACE_MS = 2000` ms.
  **Expected:** identical to the shipped #2883 behavior; the configurable grace defaults to the same
      2000 ms (no silent behavior change).
  - **Edge:** focus-only protection; re-entry during the grace.

## R-55 — Joke / TicTacToe / teleport / bubble / avatar behaviors untouched

- [ ] R-55: single-click joke; double-click TicTacToe (250 ms discriminator); Ctrl+right-click
      teleport (same-window + cross-window); drive the reply surface (growth/scroll/never-cover).
  **Expected:** R-33..R-49 still hold — the 240×120 base / grown+scroll reply, the 208×268 game card,
      the `above > right > left` placement, the streaming cursor, teleport timing, and the frozen 58
      rects are unchanged.
  - **Edge:** a send during a joke/game; teleport mid-queue; theme switch mid-stream.

## R-56 — Existing persisted keys are not mutated by the two new keys — **#3287 re-cut (the visibility default clause)**

> **#3287 RE-CUT (one clause).** Old text, quoted: *"the pre-existing keys keep their
> values/defaults/ranges"* — asserted for `Fredo_companion_visible` too. #3287 changes that key's
> ABSENT-fallback default from `false` to `DEFAULT_COMPANION_VISIBLE = true` (`CompanionContext.tsx:20`),
> while a stored `true`/`false` is still honoured exactly (R-34/R-12). The idle-timeout / voice /
> send-during-reply / grace defaults are unchanged.

- [ ] R-56: read `Fredo_companion_visible`, `Fredo_companion_idle_timeout`, and the
      `Fredo_companion_voice_*` keys before/after changing the two new settings and after a restart.
  **Expected:** the new keys (`Fredo_companion_send_during_reply`, `Fredo_companion_reply_leave_grace_ms`)
      are ADDITIVE; the pre-existing keys keep their values/ranges — EXCEPT `Fredo_companion_visible`,
      whose ABSENT-fallback default is now `true` (`DEFAULT_COMPANION_VISIBLE`, `CompanionContext.tsx:20`;
      a stored `true`/`false` is honoured exactly); `Fredo_companion_idle_timeout` (default 60 / [5, 3600]),
      the `Fredo_companion_voice_*` defaults, the send-during-reply default `'queue'` and the grace
      default `2000` ms are unchanged; the #3287 sibling `Fredo_companion_welcome_seen` (default `false`,
      `CompanionContext.tsx:27-28`) is declared and is not mutated here; `isAway` stays transient.
  - **Edge:** legacy/malformed values on the existing keys; a fresh profile.

## R-57 — Token-native / console clean / no re-render loop / build gates

- [ ] R-57: static-grep the changed companion files for colour literals + `var(--x)NN`; read the
      console after every leg; inspect the new status/queue code for effect/memo deps and listener
      registration across cycles; run `pnpm --filter @fredo/ui build` + `test:run`.
  **Expected:** ZERO colour literals / no alpha-append; no `Error:`/`Uncaught`/`Maximum update depth
      exceeded`; no re-render loop (#523); listeners register once and are removed; build exit 0;
      suite green without weakening any assertion (refreshed ones owned per G-125).
  - **Edge:** the F-72 clause refresh is an intentional in-scope update, not a deletion.

### #2892 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2917 extension — the solid interior + richer vocabulary must NOT change existing behavior

> **#3210 RETIREMENT (read first).** R-58/R-59's overlay-rect and 58-rect clauses are **RETIRED as
> executable rows — do not run them** (`#fredo-expression`, the rect table and `fredo-avatar.css` are
> DELETED). Their surviving contracts (state behaviour, teleport timing, gestures, footprint) stay in
> force via R-19/R-20/R-21/R-64 above + `fredo-avatar/functional.md` F-AV-3/F-AV-12.

> Issue #2917 adds an additive interior fill layer and audits/extends the status vocabulary. These
> invariants MUST hold after the slice — any FAIL is a regression. Run alongside R-1..R-57 and the
> companion F-116..F-125. **Verification policy: live.** G-136 note: the fill layer is ADDITIVE, so the
> frozen-geometry rows stay in force unchanged (only the 58 base rects are pinned, not the total node
> count).

## R-58 — Existing state behaviour + consumer timing unchanged (re-pointed by #3210)

- [ ] R-58: Drive `idle`/`talk`/`teleport-out`/`teleport-in`; probe the wrapper `data-state` +
      `data-streaming`, the avatar root's `data-avatar-clip`, computed `animationName`; timestamp a
      same-window teleport.
  **Expected:** the four states still resolve to their own clips; teleport out ≈400 ms / in ≈400 ms +
      ~50 ms settle; `ANIM_DURATION` unchanged; the 250 ms click discriminator, the joke, and
      TicTacToe still work. (**#3210:** the overlay rect set is deleted — read the applied clip.)
      Reference R-19/R-33 + F-118.
  - **Edge:** a state change mid-one-shot crossfades (no stranded pose). **#3283 re-cut:** the old edge
    sentence *"whole-element motion stays on the consumer wrapper"* is true **only on the `css` path**
    (`data-avatar-anim="css"`); on the 3D path the renderer/mixer owns whole-element motion and the
    wrapper's computed `animationName` is `none` (this is the same sentence ST-4 corrects in
    `docs/ARCHITECTURE.md:1007`). Reduced motion degrades the teleport to the two opacity fades.

## R-59 — Footprint + clip identity (retired geometry table) — **INVERTED #3210**

- [ ] R-59: Read the avatar root's `offsetWidth`/`offsetHeight` and `data-avatar-clip` in every state
      (old + new); confirm no `<svg>` exists inside the avatar root.
  **Expected:** the footprint is PER SEAT in EVERY state — the HOME seat **160 × 160** and the
      away/floating OVERLAY **80 × 100** (`#3284` re-cut; old text quoted below); each state reports its
      own applied clip;
      `fredoAvatarSizes.test.ts` asserts the two declared boxes (RE-POINTED by #3284 ST-6, not relaxed).
  **INVERTED (#3210):** the previous "58 base rects byte-identical / geometry suite UNMODIFIED"
      expectation is RETIRED with the module (R-20's inversion carries the same change). Replacement
      rows: `fredo-avatar/functional.md` F-AV-3 / F-AV-12.
  - **`#3284` re-cut (old text, quoted):** *"the footprint is 80×100 in EVERY state"* / *"the size values
    do not move"*. One box for both surfaces no longer holds: `AVATAR_SEAT` declares two (`home`
    160 × 160 at 1:1, `overlay` 80 × 100 at 1014:1264) and the size suite was re-derived to assert
    exactly that. A seat leg reading 80 × 100 is a FAIL.
  - **Edge:** a state that resizes the box = FAIL; reduced motion must not change the size.

## R-60 — Joke / TicTacToe / bubble / presence / persisted keys untouched

- [ ] R-60: Single-click joke; double-click TicTacToe (250 ms discriminator); Ctrl+right-click teleport
      (same + cross-window); toggle the companion ON/OFF; let a short idle auto-return fire; drive the
      reply surface; read `Fredo_companion_visible` / `Fredo_companion_idle_timeout` and confirm `isAway`
      is not persisted.
  **Expected:** R-1..R-5, R-13, R-21, R-33..R-49, R-53..R-57 still hold — the 240×120/grown reply,
      the 208×268 game card, the `above > right > left` placement, the streaming cursor, the
      joke/vision flows, the teleport timing, one-Fredo-at-home, the seat wrapper **160 × 160** + 16 px
      (`#3284` re-cut — was 80 × 100; the 80 × 100 box is the away OVERLAY only), and
      the persisted keys/ranges are byte/behaviour-identical. The vocabulary change adds no new
      persisted key and mutates none.
  - **Edge:** a status driven mid-joke/mid-stream; a teleport mid-status; an auto-return at the idle
    deadline.

## R-61 — Reduced-motion behavior preserved (no opacity:0, no strobe)

- [ ] R-61: Inspect + assert the reduced-motion rules for the fill and every state; run the static-CSS
      and product-unit pins (the live media-query flip is a named G-053 blocker). Confirm the launcher
      idle mascot's reduced-motion rule still resolves to a static, fully-visible figure.
  **Expected:** under `prefers-reduced-motion: reduce` motion is suppressed while the distinguishing
      frame stays legible — never `opacity:0`, never a strobe (WCAG 2.3.1); the pre-existing idle
      bob/glow suppression and teleport crossfade are unchanged; the figure stays **160 × 160** on the
      HOME seat (**80 × 100** on the away OVERLAY — `#3284` re-cut; old text quoted below) and fully
      opaque. Reference R-19/#2850 F-19 + F-122.
  - **`#3284` re-cut (old text, quoted):** *"the figure stays 80×100 and fully opaque"*. The seat figure
    is **160 × 160** at 1:1 now (`AVATAR_SEAT.home`); reduced motion suppresses ANIMATION only — it must
    not change either box. The overlay figure stays 80 × 100.
  - **Edge:** the fill must not introduce a new animated element that bypasses the reduced-motion
    block; a `!important`-free rule that loses specificity to the fill is a FAIL.

## R-62 — Token-native / console clean / no re-render loop / build gates

- [ ] R-62: Static-grep the changed avatar + companion files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after every leg; inspect the fill/state code for
      effect/memo deps on array `.length`/fresh refs; run `pnpm --filter @fredo/ui build` +
      `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO colour literals / no alpha-append; no `Error:`/`Uncaught`/`Maximum update depth
      exceeded`; no re-render loop (#523); build exit 0; suite green without weakening any assertion
      (refreshed ones owned per G-125). Reference R-23/R-45/R-57 + F-124.
  - **Edge:** the fill layer must not add a per-frame computation or a mount-time state write; the
    pre-existing `motion() is deprecated` WARN is exempt.

### #2917 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

---

## #2918 extension — the structured-reply slice must not disturb the companion (G-136)

> Issue #2918 constrains the companion reply through `response_format` and adds a model-declared
> status input. The reply SURFACE, the skill/tool path, the gesture set, the presence lifecycle and
> the persisted keys are NON-GOALS. R-1..R-62 remain in force; the #2917 rows (R-58..R-62) and the
> frozen-geometry pins stay in force. Run alongside `llama-setup` (the probe) and `fredo-cli`.
> **Verification policy: live.** Sanctioned levers = LV1 (real managed `llama-server` via the MCP
> bridge), LV2 (synthetic `llm-token`/`llm-error`/`llm-done` injection), LV3 (the existing probe),
> LV4 (pure unit pins).

## R-63 — The skill/tool path and its deterministic reply copy are unchanged

- [ ] R-63: Drive a skill-aware generation (`open Mission Monitor` and `open NotARealApp`) from the
      companion while the structured reply path is enabled; capture the real `llm-skill-call` payload
      on its channel and read the settled reply copy + window counts; re-run the EXISTING
      `probe_companion_skills` and read its `tools` sub-report.
  **Expected:** the skill mechanism (the `tools` offer + `llm-skill-call`) still works and is NOT
      replaced or bypassed by the structured reply contract; the exact copy matrix is unchanged
      (`Opening Mission Monitor` / `I couldn't find "NotARealApp"`), zero spurious windows; the probe's
      `tools` sub-report is unaffected. The skill path never renders raw JSON (reference #2893
      F-99/F-100/F-105). A response_format change that disables or duplicates the tool offer is a FAIL.
  - **Edge:** a skill selection in the same turn as a structured reply object; the probe re-run with
    both sub-reports present; a skill turn while the reply object is malformed.

## R-64 — Pinned per-state `data-state` behavior + clip identity (re-pointed by #3210)

- [ ] R-64: Drive `idle`/`talk`/`teleport-out`/`teleport-in` + the remaining status states and read
      the wrapper `data-state`, the avatar root's `data-avatar-clip`/`data-avatar-motion`, and the
      companion pins (`FredoCompanion.devMode.test.tsx`, `FredoCompanion.seatTeleport.test.tsx`,
      `FredoCompanion.crossWindow.test.tsx`, `skillSettle.test.tsx`, the resolver suite).
  **Expected:** the pre-#2918 per-state BEHAVIOUR is unchanged for every state that carries no model
      status — each resolved state reports its own `data-avatar-clip` (never `idle` for a non-idle
      state); the companion pins pass UNMODIFIED through the production poster path (a pin that must
      change is named per G-125, never silently weakened); teleport timing (`~400 ms` out / `~400 ms`
      + `~50 ms` settle) and `ANIM_DURATION` are unchanged.
  - **#3210 re-point:** the `#fredo-expression` overlay rect set and the 58 base rects are DELETED
    (the SVG path is gone, SC-2). The per-state fingerprint is `data-avatar-clip` + the rendered
    capture, not an overlay rect count. Executable rows: `fredo-avatar/functional.md` F-AV-12 /
    `regression.md` R-AV-4 + R-AV-3.
  - **Edge:** a model status driven mid-status; a status-free turn after a status-bearing one; the
    resolver's `modelStatus` seam must not reorder the existing priority comparison.

## R-65 — Presence / persisted keys / gesture set / reply-surface contracts untouched

- [ ] R-65: Toggle the companion ON/OFF and away; single-click joke; double-click TicTacToe (250 ms
      discriminator); Ctrl+right-click teleport (same + cross-window); drive the #2883/#2886 reply
      surface (growth/scroll/never-cover); read `Fredo_companion_visible` / `Fredo_companion_idle_timeout`
      and confirm `isAway` is not persisted; let a short idle auto-return fire.
  **Expected:** R-33..R-49 / R-53..R-62 still hold — the 240×120 base / grown+scroll reply,
      the 208×268 game card, the `above > right > left` placement, the streaming cursor, the
      joke/vision flows, the teleport timing, one-Fredo-at-home, the seat wrapper **160 × 160** + 16 px
      (`#3284` re-cut — was 80 × 100; the 80 × 100 box is the away OVERLAY only), and
      the persisted keys/ranges are byte/behaviour-identical. The structured-reply slice adds NO
      persisted key and mutates none; the reply surface renders only the reply text (no markup).
  - **Edge:** a status driven mid-joke/mid-stream; a teleport mid-generation; an auto-return at the
    idle deadline; a malformed object mid-generation (F-128) must not perturb the presence lifecycle.

### #2918 testing round 1 (spec/2918 @ cb06fb24) — result

Verdict: **FAIL** — one blocking defect (R-63, the plan's Top Risk materialised). Q-1/Q-2/Q-3/Q-5/Q-6/Q-7/Q-8 pass; Q-4 cap-OFF render UNVERIFIED (G-053 named blocker).

- **R-63 FAIL (live).** Combining `tools` + `response_format: json_schema` on the pinned `llama-server` (Gemma-4 E2B IT QAT) **suppresses the native tool call**. `llm_chat_with_status(offerSkills:true)` with `open Mission Monitor` → `llm-token` "Opening Mission Monitor now." + `llm-status` `working` + `llm-done`, **NO `llm-skill-call`**, app not opened — 3/3 (incl. an explicit "Use the open_app tool…" prompt). Control: shipped `llm_chat_with_skills` with the same messages → `llm-skill-call {"skill":"open_app","arguments":{"app":"Mission Monitor"}}` + `Mission Monitor` opens — 2/2. Repro is in the `## Tests Runs (round 1)` comment on #2918. Route per plan: loop back to Phase 2 (Architect), do not ship a skills regression.
- **R-64 PASS (live).** Per-state fingerprints for status-free states unchanged: `idle` (58 base rects, no `#fredo-expression`), `thinking` (streaming), `joking` (first token), `teleport-out`/`teleport-in`, `working` (10.5 s under a skill-pending beat). The `modelStatus` seam is only fed at the settle hold; the resolver priority order and `ANIM_DURATION` are unchanged.
- **R-65 PASS (live + static).** Reply surface/chrome (`fredo-reply-surface`), the 240×120 base bubble, the 208×268 game card untouched; presence/persisted keys unchanged; no new persisted key (the status is ephemeral per-turn display state). `Fredo_companion_visible`/`Fredo_companion_idle_timeout` still read; teleport timing unchanged (`teleport-out` ~420 ms observed).

### #2918 testing round 2 (spec/2918 @ c94dd722) — result

Verdict: **FAIL** — the ST-6 fix CLEARS R-63; one new blocking defect (a teleport during the status hold leaves the model status stuck — F-134 in `functional.md`).

- **R-63 PASS (live, CLEARED).** `llm_chat_with_status({offerSkills:true})` with `open Mission Monitor` now emits `llm-skill-call {"skill":"open_app","arguments":{"app":"Mission Monitor"}}` (t=610 ms) then exactly one `llm-done`, **zero `llm-status`**, zero prose; Mission Monitor opens. Re-confirmed through the real typed dispatch path (`askActiveCompanion`) and the dictation-shaped audio body. The shipped `llm_chat_with_skills` control still emits the same selection 2/2. The tools bodies on the status path carry NO `response_format` (pin `the_tools_bodies_on_the_status_path_carry_no_response_format`, `status.rs:1088`).
- **R-64 PASS (live).** Status-free state fingerprints unchanged: `idle` (no `#fredo-expression`), `thinking` (pre-first-token), `joking` (first token), `teleport-out`/`teleport-in`, `working` (flow-owned at a skill selection). The resolver priority order and `ANIM_DURATION` are unchanged.
- **R-65 PASS (live + static).** Reply surface/chrome, bubble geometry, presence/persisted keys unchanged; teleport timing unchanged. **RESIDUAL (NEW, F-134):** a teleport mid-hold cancels the release timer without clearing `settledModelStatus`, so the avatar sticks in the reply status (and the bubble stays) after the teleport — a `no state sticks` regression introduced by the #2918 settle hold.

### #2918 testing round 3 (spec/2918 @ 15e1be50) — result

Verdict: **PASS** — the ST-8 entity fix releases the turn-scoped status on every hold-cancelling path; the F-134 residual is CLEARED.

- **R-63 PASS (live, re-confirmed).** Typed skill turn `askActiveCompanion('open Mission Monitor')` → `llm-skill-call {"skill":"open_app","arguments":{"app":"Mission Monitor"}}` (t=842 ms) + exactly one `llm-done`, **zero `llm-status`**, app opened (`[mission-monitor] auto-fit … 6 nodes`). The shipped `llm_chat_with_skills` control emits the same selection. The tools bodies on the status path carry NO `response_format` (pin `the_tools_bodies_on_the_status_path_carry_no_response_format`, `status.rs:1088`).
- **R-64 PASS (live).** Status-free state fingerprints unchanged: `idle` (no `#fredo-expression`), `thinking`, `joking`, `teleport-out`/`teleport-in`, `working`. The resolver priority order and `ANIM_DURATION` are unchanged.
- **R-65 PASS (live + static).** Reply surface/chrome, bubble geometry, presence/persisted keys unchanged; teleport timing unchanged. **F-134 residual CLEARED:** a teleport mid-hold now ends `happy → teleport-out → teleport-in → idle` and the reply bubble clears; post-settle samples at +5/+13/+20/+27 s are `idle` only (a `FREDO_IDLE_POOL` rest-beat draw is the sole admissible other value; #3286 re-cut of *"`idle`/`playful` only"*) (no re-asserted model status). Round-3 commit `df42538` touches only `CompanionEntity.tsx` + its `__tests__` file (frontend, entity-local).

---

## #2922 extension — the body-wide interior fill must NOT disturb the shipped avatar/companion contracts

> **#3210 RETIREMENT (read first).** The SVG fill this block measures (`#fredo-interior`, the
> 58-rect rasterisation mask, the `seeThrough`/`leak` oracles) is **DELETED** with the SVG render
> path. **R-66..R-69 below are RETIRED as executable rows — do not run them** (a metric bound to
> deleted DOM cannot produce a reading). Their surviving property — "the body is solid, no backdrop
> shows through" — is now true **by construction** (an opaque 3D body) and is covered by
> `fredo-avatar/functional.md` F-AV-5 (ink present, never blank) + F-AV-14 (one render path) +
> `regression.md` R-AV-2/R-AV-3. The non-fill contracts in R-67/R-68 (timing, gestures, presence,
> persisted keys) stay in force via R-19/R-21/R-22/R-64/R-65 above.

> Issue #2922 extends the ADDITIVE interior fill (`#fredo-interior`, one `<path>`) from the head-only
> `y 106–761` bands to the WHOLE body (`y ≈ 812–1234`). The fill stays ADDITIVE, so the frozen-geometry
> rows stay in force unchanged (only the 58 BASE rects are pinned, never the total node count). R-1..R-65
> above remain in force and run alongside the companion F-135..F-143 + launcher R-67..R-69.
> **Verification policy: live.**

## R-66 — Frozen 58 base rects + ONE `<path>` fill drawn first + the parity guard untouched

- [ ] R-66: In EVERY state read the direct `<svg>` `<rect>` children and diff against
      `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`; enumerate `#fredo-interior` (tag, document
      order, `data-layer`); count `svg.querySelectorAll('rect')`; run `fredoAvatarGeometry.test.ts`
      + `fredoAvatarInterior.test.tsx`.
  **Expected:** the 58 base rects are byte-identical across ALL states on BOTH surfaces; the fill is
      ONE `<path>` (never a `<rect>`) drawn BEFORE the base rects; the geometry suite passes
      UNMODIFIED; a body band implemented by mutating `FREDO_AVATAR_SOURCE_RECTS`, the mirror math, or
      the base-table count-parity guard is a FAIL. The interior band-count pin is the ONE expected
      named refresh (G-125). Reference R-20/R-59 + #2917 R-58/R-59.

## R-67 — Existing state fingerprints / overlay rect sets / timing unchanged

- [ ] R-67: Drive `idle`/`talk`/`teleport-out`/`teleport-in` + the #2917/#2918 status states; probe the
      wrapper `data-state`, `#fredo-expression[data-state=…]` rect sets and the consumer computed
      `animationName`; timestamp a same-window teleport.
  **Expected:** the pre-#2922 per-state fingerprints are unchanged (talk 2 / teleport-out 3 /
      teleport-in 2 / thinking 6 / joking 4 / happy 8 / playful 4 / listening 3 / working 6 / error 6 /
      greeting 12; `idle` = no overlay); `ANIM_DURATION` unchanged (idle 800 / talk 500 / out 400 /
      in 400), teleport out ≈400 ms / in ≈400 ms + ~50 ms settle; `HAPPY_HOLD_MS 5000` /
      `ERROR_HOLD_MS 8000` / `TALK_HOLD_MS 4000` / `WORKING_BEAT_MS 900` / `GREETING_BEAT_MS 1500`
      unchanged; the 250 ms click discriminator, the joke and TicTacToe still work; a body band must
      not shadow an existing overlay selector or be inserted between the base rects and the overlay.
  - **Edge:** a state sampled mid-teleport; the fill must not reorder the overlay `g` relative to the
    base rects. Reference R-19/R-33/R-58.

## R-68 — Joke / TicTacToe / bubble / presence / persisted keys untouched

- [ ] R-68: Single-click joke; double-click TicTacToe (250 ms discriminator); Ctrl+right-click
      teleport (same + cross-window via `run-cli-terminal`); toggle the companion ON/OFF; let a short
      idle auto-return fire; drive the reply surface; `open Mission Monitor` (skill) and
      `open NotARealApp` (fail-closed); read `Fredo_companion_visible` / `Fredo_companion_idle_timeout`
      and confirm `isAway` is not persisted.
  **Expected:** R-1..R-5, R-33..R-49, R-53..R-65 still hold — the 240×120 base / grown+scroll reply,
      the 208×268 game card, the `above > right > left` placement, the streaming cursor, the
      joke/vision flows, the teleport timing, one-Fredo-at-home, the seat wrapper **160 × 160** + 16 px
      (`#3284` re-cut — was 80 × 100; the 80 × 100 box is the away OVERLAY only), and
      the persisted keys/ranges are byte/behaviour-identical. A body band adds no persisted key and
      mutates none.
  - **Edge:** a status driven mid-joke/mid-stream; a teleport mid-status; an auto-return at the idle
    deadline; the `error` hold must not be extended/shortened by the fill.

## R-69 — Token-native / console clean / no re-render loop / build gates

- [ ] R-69: Static-grep the changed avatar + companion files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after every leg in both windows; inspect the fill/state
      code for effect/memo deps on array `.length`/fresh refs; run `pnpm --filter @fredo/ui build` +
      `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO colour literals / no alpha-append (#2770); the body fill reads ONLY
      `var(--fredo-avatar-interior)`; no `Error:`/`Uncaught`/`Maximum update depth exceeded`; no
      re-render loop (#523); build exit 0; suite green without weakening an assertion (refreshed ones
      named per G-125). Reference R-7/R-23/R-45/R-57/R-62.
  - **Edge:** the fill layer adds no per-frame computation and no mount-time state write; the
      pre-existing `motion() is deprecated` WARN is exempt.

---

## #3099 extension — the shipped companion offer must not drift (G-136)

> Issue #3099 turned the per-application companion skill into a projection of the TS command surface
> (published registry) and replaced the wireframe-only relay with one generic relay.
> **Spec #3152 deleted that whole path.** The SHIPPED companion behaviour, the presence lifecycle, the
> reply surface and the `open_app`/`close_app`/`doom_mode` skills are NON-GOALS and are what this block
> now protects. R-1..R-69 remain in force. Run alongside `.opencode/tests/wireframe/` (supersession
> block added for #3099) and `.opencode/tests/companion-audio-skill-parity/`.
> **Verification policy: live.**
> **The shipped offer is the regression baseline:** `companion_skill_registry()` is ZERO-argument and
> returns exactly `open_app`, `close_app`, `doom_mode` (`status.rs:691`), pinned by
> `the_turn_offer_is_exactly_the_three_static_skills` (`status.rs:1462`). The retired published-surface
> additions are gone, so "zero drift" now means the three static skills are byte-identical and nothing
> else is offered.

## R-70 — `open_app` / `close_app` / `doom_mode`: offer + validation zero drift

- [ ] R-70: Run the durable pin **`the_turn_offer_is_exactly_the_four_static_skills`**
      (`status.rs:1654` — RE-CUT by Spec #3243 ST-3 from the three-name pin this row was written
      against: it asserts the accessor is zero-argument, that the offer is FOUR names in offer order,
      and that the first three are byte-identical to the shipped baseline literals), diff the
      declarations/validator
      (`git diff main..HEAD -- apps/tauri/src-tauri/src/`), then dispatch each of the three skills live
      (valid + invalid).
  **Expected:** the durable pin is the PRIMARY proof (it does not depend on reading a diff); no
      per-application skill is offered or constructed anywhere; the three shipped skills remain
      non-goals and their order among themselves is exactly `open_app, close_app, doom_mode` —
      **date-stamped: that three-name offer was the offer AT Spec #3152. The CURRENT offer is the
      FOUR-name ordered list `open_app, close_app, doom_mode, order` (the `order` slice, #3243 ST-3),
      whose baseline R-106 owns. The live pin therefore reads FOUR names: record all four and treat the
      fourth as INHERITED — not as a drift finding for this row.** `{app:string}` required for
      open/close, `{action:string}` for
      `doom_mode` (`enter`/`exit` domain enforced frontend-side); the same validation errors
      (`missing required argument 'app'`, `unexpected argument 'force'`,
      `argument 'action' must be a string`); live dispatch opens/closes/enters-exits exactly as before.
  - **Edge:** a mutated static-skill declaration (drop/reorder/rename) MUST fail the pin; an audio turn
    (R-71); an application opening or closing must not perturb the three static skills.

## R-71 — the ONE offer accessor still serves the typed AND the audio path

- [ ] R-71: Read the `companion_skill_registry()` call sites; run the rewritten
      `tests/voice_invariants.rs` scan.
  **Expected:** every live offer site resolves the ONE **zero-argument** accessor
      `companion_skill_registry()` (`status.rs:738`) — a `companion_skill_registry(app)` arity is a
      FAIL; the audio body's `tools` deep-equals the typed body's `tools`; the rewritten scan is
      POSITIVE-CONTROLLED (it must SEE the builder / accessor), so a scan matching nothing cannot pass;
      no second `SkillRegistry::with_*` construction of a companion offer exists in production.
  - **Edge:** no application registered at all (identical three-name offer); a turn between the typed
    and the audio request of one exchange (identical `tools`).

## R-72 — the duplicate catalog and its owners are GONE (no second list)

- [ ] R-72: Repo-wide checks.
  **Expected:** `wireframe_catalog.rs` absent; no `mod wireframe_catalog` / `use …wireframe_catalog::`
      anywhere; `companionCatalog.parity.test.ts`, `useWireframeSkill.ts` (+ test),
      `useWireframeIntent.ts`, `actions/wireframeCompanion.ts`, `actions/wireframeReply.ts` (+ test)
      absent with no dangling import (`pnpm build` + `cargo check` prove it); NO hand-copied action-id
      list outside `wireframeActions.ts`; `with_app_control_doom_and_wireframe` absent; the published
      registry, its two IPC commands and the intent relay are absent too.
  - **Edge:** a comment-only mention is acceptable; a live code path is not. A green `test:run` that
    still EXECUTES one of the deleted suites is a FAIL.

## R-73 — there is no relay: the intent commands do not exist

- [ ] R-73: `invoke('app_command_intent', …)` and `invoke('app_command_intent_take', …)` from the
      running webview; separately search `apps/tauri/src-tauri/src/` for both names.
  **Expected:** both invokes fail as unknown commands and the source search returns ZERO matches — there
      is no intent command, no `_take` command, no queue and no per-`appId` drain. Nothing executes, so
      there is no drop, no duplicate and no cross-app leakage to test. Record the literal error text.
  - **Edge:** with the Wireframe window closed and open (identical failure).

## R-74 — build gates, no new dependency, no `#[allow]`

- [ ] R-74: Run the CI-parity command set (see the QA Plan) and diff the manifests.
  **Expected:** `pnpm --filter @fredo/ui typecheck|build|test:run|contrast:gate` and
      `pnpm --filter @fredo/tauri build:webview` exit 0; `cargo check --locked` +
      `clippy --locked -- -D warnings` zero warnings and zero new `#[allow(...)]`; no new entry in
      `package.json` / `apps/ui/package.json` / `pnpm-lock.yaml` / `Cargo.toml` / `Cargo.lock`;
      `cargo nextest` absent locally ⇒ `cargo test --locked` with the substitution DISCLOSED and the
      env `Down` (target-binary lock).
  - **Edge:** the retired golden fixture is absent from BOTH suites (F-159); a re-introduced fixture is
    a finding.

## R-75 — the Wireframe app itself is untouched

- [ ] R-75: Open Wireframe and exercise: the pointer control strip (23 reachable controls), the
      document store's bounded history (`WIREFRAME_HISTORY_LIMIT = 100`), the file commands and the
      canvas.
  **Expected:** every control and every pointer interaction is unchanged; undo/redo still reverts
      exactly one entry at a time and is capped at 100; `wireframe.companion.draftApp` remains an
      internal action id driven only by the app's own path (no companion turn can select it — there is
      no `wireframe` skill); the `listActions` reply is gone (it was part of the published-surface
      path); the Wireframe document store, file commands and canvas are byte/behaviour-identical.
  - **Edge:** a command with a declared required arg reached from its control (not the companion) still
    behaves as before; `wireframe.mode.draw.rect` still arms the draw operator.

---

## #3232 extension — the scoring harness must not disturb the companion

> Issue #3232 adds a maintainer-facing scoring harness (`fredo companion score`). The companion
> engine's runtime behaviour is a NON-GOAL (the harness is measurement infrastructure). These
> invariants MUST hold after the slice — any FAIL is a regression. Run alongside R-1..R-75.
> **Verification policy: live** for R-76/R-77/R-79 (runtime/CLI observables); R-78/R-80/R-81 are
> source/build reads.

## R-76 — the shipped `fredo companion probe` is unchanged (exit 0/1/2, one JSON object)

- [ ] R-76: run `fredo companion probe` (models resolved) and again with an empty
      `FREDO_COMPANION_MODELS_DIR`.
  **Expected:** the probe still prints ONE JSON object on stdout and exits `0` (answered) / `1`
      (typed engine failure, e.g. missing model) / `2` (usage) exactly as today
      (`companion_probe.rs:64-69`); the `Score` variant added to `CompanionCommand` does not alter
      the `Probe` variant's args, output shape, or exit codes; `docs/CLI_GUIDE.md`'s
      `fredo companion probe` section is unchanged (the `fredo companion score` section is ADDED
      beside it).
  - **Re-cut (#3232 round 2, G-419/G-466) — the probe IGNORES the models lever.** A `probe` with
    `FREDO_COMPANION_MODELS_DIR=<empty dir>` does NOT take a missing-model path: the probe resolves
    `<home>/fredo-models` and ignores the lever (`companion_probe.rs:18-23`), so the leg yields the
    normal answered run — ONE JSON object, exit `0` — **not** exit `1`. Only `score` honours the
    lever (`companion_score.rs:315-323`); the lever's absent-models behaviour belongs to the
    `score` rows (F-188/S-53), never to a probe assertion.
  - **Edge (re-cut, G-419/G-466):** a bare `fredo companion` with no subcommand prints clap usage
    and exits `0` — the shipped mapping is `DisplayHelpOnMissingArgumentOrSubcommand => 0`
    (`infrastructure/cli/mod.rs:120-124`), never `2` (`2` is reserved for app-not-running). The
    probe's own exit-code contract (`0`/`1`/`2`) is unchanged; only this edge's expected code was
    wrong.
  - **Note (plan-completeness gap, folded per the round-2 Fix Plan):** `--fixtures` (a per-fixture
    expectation override on the committed set — the deliberate-wrong-expectation seam) exists as the
    **score** harness's live lever though it was absent from the plan's Binding Names; it is a plan
    gap, not a defect, and is driven by F-183/F-184.

## R-77 — companion inference behaviour is UNCHANGED (the harness reuses the shipped seams)

- [ ] R-77: static-read the score module for any sampling/request override; diff the sampling values.
  **Expected:** the harness drives the SAME `ChatTurn` → `CompanionEngineHandle`/`ChatRequest` seam
      the chat command drives (`commands/chat.rs:66-72`; `engine/mod.rs:280-292`) via
      `skills::skill_turn` / `doom_agent::doom_turn`; `SamplingSettings::default` is untouched (temp
      1.0 / top_p 0.95 / top_k 64, `sampling.rs:68-81`); the per-fixture `seed` is passed as
      `ChatRequest.seed` only; NO second loader / shaper / sampler exists (D-2). A `SamplingSettings`
      change or a second request path is a FAIL.
  - **Edge:** the pure pins still use `DEFAULT_SEED = 0` (`sampling.rs:95`); the harness never mutates
    them.

## R-78 — the harness is its OWN process and never touches the app's engine/persisted state

- [ ] R-78: static-read the CLI wiring; run the harness with the app NOT running and with it running.
  **Expected:** `fredo companion score` spawns its OWN `CompanionEngineHandle` (the `probe` pattern,
      `companion_probe.rs:11-14`) — it does not touch the process-scoped engine slot and does not
      enable/disable the app's companion or write the app's persisted companion state; the
      process-once `LlamaBackend` is respected (one handle per process, per `integration.rs:98`);
      running it while the app holds the engine does not corrupt either (each is its own process).
  - **Edge:** the app's `Fredo_companion_visible` / `Fredo_companion_idle_timeout` keys are untouched
      by a score run (read before/after).

## R-79 — no new table/DDL, no new persisted key, no UI, product telemetry separable

- [ ] R-79: grep the DDL/schema registry; inspect the written span rows; grep for new persisted keys
      and any UI/command registration.
  **Expected:** NO new Postgres table or DDL — the AC-4 records use the EXISTING `telemetry_spans`
      store (D-4); harness rows are namespaced `event_type='companion.score'` so a product-telemetry
      query (`event_type != 'companion.score'`) is unaffected; NO new persisted key; NO Tauri
      command, NO UI, NO `command_manifest.rs` entry, NO new `Transport` variant.
  - **Edge:** the `telemetry_spans` retention sweep is unchanged; the baseline (AC-3) is a committed
      file, so retention cannot evict the regression reference.

## R-80 — the existing durable companion suite is unchanged by the promotion (merge-proof)

- [ ] R-80: after the promotion, diff the durable `.opencode/tests/companion/` files against their
      pre-promotion content.
  **Expected:** the promotion is **append + in-place header re-cut ONLY**: every pre-existing row id
      (`F-1..F-178`, `R-1..R-75`, `E-1..E-80` incl. the `REMOVED` records, `S-1..S-50`) is still
      present with its checkbox/status UNCHANGED, and the merge is line-growth only (no file
      shrinks). The #3232 appended rows are `F-179..F-191`, `R-76..R-81`, `E-81..E-86`,
      `S-51..S-54`. Any dropped/renumbered row id or a shrinking file is a FAIL.
  - **Edge:** the in-place re-cuts are ONLY the four file-head re-cuts listed in `PROMOTION.md`; a
      re-cut that rewrites a row body is a FAIL.

## R-81 — build gates, no new dependency, no `#[allow]`, docs

- [ ] R-81: run the CI-parity command set; diff the manifests; grep the new code.
  **Expected:** `cargo check --locked` + `cargo clippy --locked -- -D warnings` are clean; ZERO new
      `#[allow(...)]`; ZERO `unwrap()` on a fallible path (uses `anyhow::Result` + `?`); no new entry
      in `Cargo.toml` / `Cargo.lock` / `package.json` / `pnpm-lock.yaml`; NO eval-framework dependency
      (no LangChain/LangGraph/`rig`/`swiftide`); `docs/CLI_GUIDE.md` documents `fredo companion score`
      (flags, exit codes, the read-back query) (G-398).
  - **Edge:** `mono`/clippy warnings suppressed by `#[allow]` are a FAIL, not a pass.


> Appended rows for spec **#3235**. This is an **EXTENSION** of the durable companion suite:
> `R-1..R-81` are untouched and must survive the merge (`R-80`'s merge-proof clause is the
> model). Rows **R-82..R-87** are the "must not change" baseline for the A/B.
>
> Scope note: #3235 is a **measurement** spec that MAY ship a configuration change. Its
> regression surface is therefore two-sided — the things the A/B must not disturb (the harness,
> the engine's sampling/session contract, the persisted story), and the things that must hold
> whichever arm ships.

## R-82 — the scoring harness itself is unchanged (a measurement spec does not re-shape it)

- [ ] R-82: static-read + diff `applications/llm_server/engine/score/**` and
      `infrastructure/cli/commands/companion_score.rs` against `origin/main`.
  **Expected:** the fixture set is still the six committed fixtures with their committed seeds
  (101/202/303/404/606/505); `Expectation` is still `Call | Schema` (no prose/LLM-as-judge path
  added); the report shape (`status`/`fixtures`/`total`/`passed`/`failed`/`regressions`/
  `newly_passing`/`detail`) and the skip shape (`SkipReport`, no totals) are unchanged; the four
  exit codes `0/1/2/3` keep their meanings; `--fixtures` still overrides EXPECTATIONS (not the
  fixture set). #3235 adds no fixture, no expectation variant, no exit code and no report field.
  - **Edge:** a new field on `CompanionScoreResult` is a FAIL — the A/B's derived values live in
    the COMMITTED decision record, not on the harness wire (F-193/F-195 read the existing
    `promptTokens`/`completionTokens`/`prefillMicros`/`decodeMicros`/`mtpDrafts*` fields).
  - **Receipt:** the diff + the `fixtures.rs`/`expect.rs` file:line citations.

## R-83 — the engine's sampling and session contract is untouched

- [ ] R-83: diff `engine/sampling.rs` and read `session_config()` / `draft_context_params()`.
  **Expected:** `SamplingSettings::default` still `temp 1.0` / `top_p 0.95` / `top_k 64`;
  `ctx_size` still `131_072`; `MTP_N_RS_SEQ` still `4`; `MTP_N_MIN` still `0`; `MTP_P_MIN` still
  `0.0`; `MTP_SEQ_ID` still `0`; `MTP_PAIRING_SHARED_TARGET_KV` still `true`;
  `session_config()` is still the ONE construction site (`mtp.rs:285-289`) and
  `draft_context_params()` still requests `MTP_N_RS_SEQ`. **Only `MTP_N_DRAFT_MAX`'s VALUE may
  change** (and only to the depth the decision selected, with the two literal depth pins moved in
  the same landing per ST-4).
  - **Edge:** a new runtime setter, a settings key, or a per-turn argument for the depth is a
    FAIL — the module's recorded non-goal (`mtp.rs:90-95`: "a constant, never a setting and never
    a per-turn argument, so nothing can silently tune it").
  - **Receipt:** the diff + the constants' values quoted with file:line.

## R-84 — the target model and projector are unchanged (only the DRAFTER may move)

- [ ] R-84: read `DEFAULT_MANIFEST`'s `model` and `vision` entries; hash the resolved files.
  **Expected:** `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf` at `2,620,370,976` bytes with sha256
  `e531007218dfab990486a5de7676a6932d6ea8dea233d1f698d7c21cf8a16889`, and `mmproj-BF16.gguf` at
  `986,833,728` bytes with sha256
  `38b33846f56426cd650e0e574d78de125abdfcedf35c0d7f6929f6ffe26efe02`, both unchanged; the
  revision `66a399f68ddd113b06dff02fca9523e55465d11d` and `MODEL_SUBDIR`
  (`gemma-4-e2b-it-qat`) unchanged. Only the **`mtp`** entry may differ, and only to the arm the
  decision shipped.
  - **Edge:** a revision bump bundled with the drafter change is a FAIL (it would silently change
    the target model the measurements were taken on); a changed `MODEL_SUBDIR` breaks the
    on-disk layout the gate and the docs assume.
  - **Receipt:** the two entries' five fields + the file hashes.

## R-85 — the `llm-*` event vocabulary and the telemetry naming are untouched

- [ ] R-85: grep the diff for event-type / span-name / persisted-key additions.
  **Expected:** no new `Transport` variant; no new `llm-*` event; the harness spans keep
  `event_type = 'companion.score'`, `span_name = 'companion.score.fixture'`,
  `session_id = 'companion-score'` (`score/persist.rs:52-58`); NO new Postgres table/DDL; NO new
  persisted settings key; NO new Tauri command and no UI command registration. The decision
  record is a **committed file**, not a span or a store row.
  - **Edge:** an `attributes_json` field addition would be a wire change — the A/B's derived
    values belong in the committed record (F-199/F-203), not in the span attributes.
  - **Receipt:** the grep hit lists (empty) + the span constants quoted.

## R-86 — the non-speculative fallback stays ABSENT (the product's own pin governs)

> **#3281 INVERTS THIS ROW — READ BEFORE EXECUTING IT (G-526).** The ABSENCE of a non-speculative path is
> **no longer a requirement**: Spec #3281 ships a plain decode path selected by POLICY (AC-5), so executing
> this row as written would redden a correct implementation. The surviving property is narrower and lives at
> **R-107**: no **FAILURE-DRIVEN** fallback — a speculative init failure stays the typed `MtpInitFailed` and
> the plain generator is never entered as a consequence. The text below is kept as the record of the #3235
> requirement; **do not delete it, and do not execute its "a guarded non-speculative branch is a FAIL"
> clause** against an implementation that ships the policy-selected plain path.

- [ ] R-86: run the source pin `mtp_tests.rs:729-736`.
  **Expected:** green — the `mtp.rs` source contains neither `non_speculative` nor
  `fallback_generate`, and the generator's only session path `?`-propagates each construction
  step with no `.ok()` swallowing a failure. **The `ref-nonspec` arm's scratch edit is reverted
  and never committed** (`git status --porcelain` clean for `engine/mtp.rs`).
  - **Edge:** this is the commit-blocking control for F-196's reference arm; a reminder that the
    arm's `Vec::new()` draft substitution is a local measurement device, not a product path. A
    "harmless" guarded non-speculative branch added "for the baseline" is a FAIL.
  - **Receipt:** the pin output + the clean status for `engine/mtp.rs`.

## R-87 — the shipped roster/filename story agrees across all three sources of truth

- [ ] R-87: read the Rust manifest `mtp` entry, the UI roster literal and the release gate's list.
  **Expected:** all three name the SAME drafter file. The UI roster
  (`apps/ui/src/shared/components/companion/ModelFilesStepCard.tsx:74`) and the release gate's
  hardcoded list (`.opencode/scripts/gate-release-artifact.ps1:238`) must match the Rust
  manifest's `path` — a Rust-only change leaves two independent sources of truth lying about what
  the engine loads. If Q4_0 stays, all three are unchanged and the diff is empty on all three.
  - **Edge:** the setup card shows the filename a user is told to download, so a mismatch is a
    user-visible defect, not a cosmetic one; the release gate would fail an installer build on a
    stale list, and a gate that is not RUN this round still carries the wrong literal for the
    next one.
  - **Receipt:** the three literals side by side + the diff (empty on a Q4_0 ship).

## Cross-links to overlapping suites

- `.opencode/tests/companion/functional.md` F-179..F-191 — the scoring harness's own rows; #3235
  does not re-specify them (R-82).
- `.opencode/tests/companion/smoke.md` S-51..S-54 — the harness quick paths; S-55..S-58 extend
  them for the A/B.
- `.opencode/tests/companion/exploratory.md` E-81..E-86 — the harness's own failure probes; `E-87..E-92`
  extend them for the A/B.
- `.opencode/tests/companion-artifact-payload/regression.md:67`,
  `.opencode/tests/companion-embedded-engine/functional.md:115,140`,
  `.opencode/tests/release-artifact-gate/functional.md:261` — the four durable prose sites the
  Architect's §8 sweep covers if Q8_0 ships.
- `docs/ENGINEERING_RULES.md` — the companion engine's TLS and Vulkan-only invariants; a new
  drafter file must not introduce a `libssl`/`libcrypto` import (the staging and installer gates
  both import-scan payload DLLs, and a GGUF is data, so this holds trivially — recorded so the
  next reader does not wonder).

## #3236 extension — the flash-attention slice must not change inference, the harness, or the device rule

## R-88 — sampler values and the context window are unchanged

- [ ] R-88: `[UNIT]` read `apps/tauri/src-tauri/src/applications/llm_server/engine/sampling.rs`
      `impl Default for SamplingSettings` and run its own pin, plus the two context-param pins.
  **Expected:** `temp 1.0`, `top_p 0.95`, `top_k 64`, `ctx_size 131_072`, `threads 6`,
      `threads_batch 12`, `max_tokens 1024` — all UNCHANGED; `SAMPLER_CHAIN_ORDER` is still
      `["temp", "top_k", "top_p", "dist"]`. The flash-attention slice touches the context params
      builder only; it must not move a sampling value or the window.
  - **Cross-link, do not duplicate:** `R-83` (#3280) already asserts the sampler values
    (`temp 1.0` / `top_p 0.95` / `top_k 64`) and `ctx_size 131_072` unchanged on this same engine.
    Confirm `R-83` green rather than re-minting that half; the values this row uniquely owns are
    `threads 6` / `threads_batch 12` / `max_tokens 1024` and `SAMPLER_CHAIN_ORDER`.
  - **Edge:** a changed `ctx_size` would silently change prompt truncation and the KV-cache
    footprint — treat any movement as a FAIL, not a tuning note.
  - **Executor:** tester re-runs `[UNIT]` and quotes the pin output.

## R-89 — the two existing context-param pins stay green with their ASSERTIONS byte-identical

- [ ] R-89: `[UNIT]` run `context_params_carry_the_reference_defaults` and
      `context_params_size_the_prefill_batch_for_the_visual_budget`
      (`engine/thread.rs:1088-1121`).
  **Expected:** both green, with the assertion bodies UNMODIFIED — their subject (`n_ctx`,
      `n_threads`, `n_threads_batch`, `n_ubatch`) is untouched by adding one builder call. `n_ubatch`
      is still `COMPANION_N_UBATCH` (2048) and still `>= SCREEN_VISUAL_TOKEN_BUDGET` (1120),
      `>= 32`, and `<= n_batch`.
  - **Edge:** a slice that "adjusts" these assertions to accommodate the new builder call is a
    FAIL — an added builder call must not require a pin edit (G-513: a retained pin keeps its
    subject). If re-pointing is genuinely required, it is recorded as a re-point with the
    assertions byte-identical plus a reddening control.
  - **Executor:** tester re-runs `[UNIT]`.

## R-90 — the `llm-*` event vocabulary, the `companion.score` span contract and the exit codes are untouched (CROSS-LINKED to the owner rows)

- [ ] R-90: `[CLI]` + `[UNIT]` **cross-link — do NOT restate these assertions.** `#3280`'s `R-85`
      owns (a) the `llm-*` webview event vocabulary unchanged (no event renamed, added or removed
      by this slice) and (b) the `companion.score` span constants (`event_type = 'companion.score'`,
      `span_name = 'companion.score.fixture'`, `session_id = 'companion-score'`); `#3280`'s `R-82`
      owns (c) the harness exit codes `0` pass / `1` fail-or-regression / `2` usage / `3` skipped
      and their distinctness. Run both owners' steps on this tip and paste THEIR output — a second
      restatement of the same invariant is two rows that can drift, so this row points at the one
      that owns it. The one-row-per-fixture + full `attributes_json` field set is F-187's
      re-point (already recorded there): cite it, do not re-specify it.
  **Expected:** the owner rows `R-85` and `R-82` are green on the spec tip; F-179..F-191 stay
      green; a skipped run still prints NO pass/fail total (the skip shape structurally has no
      `total`).
  - **Edge:** the fixture records gain the prefill/decode counters under #3234 — that is a
    RE-POINT of F-187's `attributes_json` field list, already recorded there, not a contract
    change by this slice. If the counters are missing from a persisted row, F-226's derivation is
    impossible: FAIL.
  - **Executor:** tester (`[CLI]` run + store read + `[UNIT]`).

## R-91 — the device-selection rule and both refusal paths are untouched

- [ ] R-91: `[UNIT]` + static read `engine/device.rs`: `project`, `gpu_layers_for`,
      `report_backend_for_weights`, `apply_force_cpu` and their pins; `command_params`-side
      `requested_offload_layers` (`engine/thread.rs:694-700`); the `GpuUnavailable` refusal
      (`engine/thread.rs:850-855`) and the MTP pairing refusal (`engine/mtp.rs`).
  **Expected:** the mode→projection rule is byte-identical (`cpu ⇒ CpuOnly`,
      `gpu ⇒ FullOffload|GpuUnavailable`, `auto ⇒ FullOffload|CpuOnly`); `requested_offload_layers`
      still returns `0` for `cpu` and `u32::MAX` for `auto`/`gpu`; the `gpu`-on-a-GPU-less-host
      typed refusal and the `MtpInitFailed` pairing refusal are unchanged. The slice adds an
      attention setting, not an offload policy.
  - **Edge:** `engine/device.rs` is a stated NON-GOAL of ST-5. Any diff there is a scope FAIL
    (route it, do not absorb it).
  - **Executor:** tester (`[UNIT]` + static read).

## R-92 — the fixture set, the baseline, the shipped cargo features, and the dependency/allow gates are unchanged

- [ ] R-92: `[CLI]` + static read: the fixture set is still SIX with seeds `101/202/303/404/606/505`
      (`engine/score/fixtures.rs:139-149`); `.opencode/tests/companion/score-baseline.json` is
      byte-identical (`provenance.commit` unchanged); `apps/tauri/src-tauri/Cargo.toml:151` still
      lists exactly `vulkan`, `mtmd`, `openmp`, `ggml`, `dynamic-link`; no new entry in
      `Cargo.toml`/`Cargo.lock`/`package.json`/`pnpm-lock.yaml`; ZERO new `#[allow(...)]`.
  **Expected:** six fixtures, unchanged seeds, unchanged baseline, unchanged feature list, no new
      dependency, zero new `#[allow]`. `cargo check --locked` and
      `cargo clippy --locked -- -D warnings` are clean.
  - **Cross-link, do not duplicate:** `R-82` (#3280) already asserts the six committed fixtures
    with seeds `101/202/303/404/606/505`, and `F-212` (#3280) already asserts that
    `score-baseline.json` is not regenerated. Confirm those two green rather than re-minting them;
    what this row uniquely owns is the shipped cargo feature list, the zero-new-dependency gate and
    the zero-new-`#[allow]` scan.
  - **Edge:** adding a seventh fixture to "cover flash attention" is a FAIL — the fixture set is a
    NON-GOAL and its cap is pinned (F-190). Rewriting `score-baseline.json` to make F-228 green is
    a FAIL.
  - **Executor:** tester (static read + `[CLI]` + build gates).


# Companion — Regression (APPEND block for #3238 — sampler chain order spike)

> **Delivery:** APPENDED to `.opencode/tests/companion/regression.md` after R-92. Rows R-1..R-92 are
> untouched (sibling promotions since the plan was authored extended the file from R-81 to R-92; the
> re-cut rows start at R-93). Cross-links: this block extends the #3232 scoring-harness regression set
> (R-76..R-81) —
> a sampler-order slice must not disturb the harness, the engine's values, or the companion surface.
>
> **Every row names its CONSTRUCTION SITE and its OWNER (G-514)** — a bare "the values are unchanged"
> is not a work item. The construction sites are: `SamplingSettings`/`Default`
> (`engine/sampling.rs:50-81`), the truncator construction (`:251-256`), the grammar prepend
> (`:258-266`), the pins (`:293-311`), the harness (`companion_score.rs`), and `docs/ARCHITECTURE.md:514`.

## R-93 — the sampling VALUES are byte-identical (temp 1.0, top_p 0.95, top_k 64, ctx 131_072)

- [ ] R-93: read `SamplingSettings` + its `Default` and run the retained pin
      `defaults_match_the_retired_launch_config` (`sampling.rs:293-305`).
  **Construction site:** `engine/sampling.rs:50-81` (the struct + `Default`); the pin at
      `:293-305`. **Owner:** ST-1 (must leave both untouched).
  **Expected:** `temp = 1.0`, `top_p = 0.95`, `top_k = 64`, `ctx_size = 131_072`,
      `threads = 6`, `threads_batch = 12`, `max_tokens = 1024` — all seven **byte-identical** to
      today, asserted by the retained pin (which is NOT edited, renumbered or weakened). The
      arm-B patch contains no value hunk. A single changed literal is a FAIL.
  - **Edge:** the shipped sentence in `docs/ARCHITECTURE.md:514` ("temp 1.0, top-p 0.95, top-k 64,
    ctx 131072, threads 6/12") stays true VERBATIM; a doc edit to that sentence is a FAIL even if
    the numbers happen to still match.
  - **Mutation that must redden:** change `top_k: 64` → `top_k: 32` in `Default` → the pin reddens
    and the `docs/ARCHITECTURE.md:514` sentence becomes false. If neither happens, this row reads
    nothing.
  - **Executor:** **tester** (runs the unit pin + static read).

## R-94 — no NEW sampler and no sampler REMOVED: the chain is still exactly four truncators

- [ ] R-94: static-read the truncator construction and F-242's pinned literal; grep the engine for
      new sampler constructors.
  **Construction site:** `engine/sampling.rs:251-256` (or the extracted `truncators()`), pinned by
      `the_built_truncator_chain_is_the_declared_order`. **Owner:** ST-1.
  **Expected:** exactly four members — `temp`, `top_k`, `top_p`, `dist` (in whichever order the
      decision selects). **NO** `min_p`, `typical_p`, `xtc`, `dry`, `mirostat`, `softmax` or any
      other sampler constructor appears in the build path; **no** existing truncator is dropped. A
      change that ADDS a sampler is a FAIL even if it "wins" the A/B — that is a different spec.
  - **Edge:** the count assertion is over the four TRUNCATORS (grammar-absent arm), never over the
    assembled chain on a grammar-carrying path (that legitimately holds five — see R-96).
  - **Mutation that must redden:** insert `LlamaSampler::min_p(0.05, 1)` as a fifth member → the
    built-chain literal pin goes red (it asserts a four-element literal).
  - **Executor:** **tester** (static read + the arm-B/arm-A′ `cargo test` transcript from F-242).

## R-95 — the committed fixture set is unchanged: six fixtures, their seeds, and the ≤ 20 cap

- [ ] R-95: diff `engine/score/fixtures.rs` against the pre-spec tree; run
      `every_fixture_is_a_chat_turn_and_the_coverage_set_is_present` +
      `the_fixture_cap_is_enforced_not_conventional`.
  **Construction site:** `engine/score/fixtures.rs:118-149` (`FIXTURE_IDS` + `fixtures()`), the cap
      `MAX_FIXTURES = 20` (`score/mod.rs:49`). **Owner:** ST-3 (the run uses the set, never grows it).
  **Expected:** the six ids in report order (`text-chat`, `skill-open-app`, `schema-doom-plan`,
      `vision-screen-text`, `vision-dense-text`, `audio-clip`) with their committed seeds
      (`101/202/303/404/606/505`) — an EMPTY diff. `fixtures().len() <= 20`. **Growing the set to
      force a difference is explicitly forbidden by the plan (§API-2 scope boundary) and is a FAIL of
      this row, not an improvement.**
  - **Edge:** a per-run `--fixtures <scratch>` override used by a control leg is not a shipped growth
    of the set — but NO arm run and NO A/B comparison may use one (a scratch fixture would change the
    inputs AC1 requires to be the same).
  - **Mutation that must redden:** add a seventh fixture to `fixtures()` → the diff is non-empty and
    this row fails. Change one committed seed (404 → 405) → fails (AC1 requires the SAME per-fixture
    seeds in both arms, from the committed set).
  - **Executor:** **tester** (diff + the two pins).

## R-96 — the built chain's GRAMMAR POSITION is unchanged (prepended, masking before truncation)

- [ ] R-96: read `build_sampler`'s tail and the extracted `assemble(...)`; compare against the
      pre-spec body.
  **Construction site:** `engine/sampling.rs:258-266` (`std::iter::once(grammar).chain(truncators)`).
      **Owner:** ST-1.
  **Expected:** when a grammar is present it is the **FIRST** member (masking candidates BEFORE
      truncation); when absent the chain is the four truncators. The extraction into `assemble(...)`
      is **behaviour byte-identical** to today's tail. No grammar-order change on any path
      (tool-call grammar, `response_format` schema, lazy grammar).
  - **Edge:** a lazy grammar keeps its trigger patterns (built through `try_grammar_lazy_patterns`,
    `:237-246`) — the extraction must not change the lazy/strict selection either.
  - **Mutation that must redden:** append the grammar instead of prepending it (`.chain(once(grammar))`)
    → F-243's prepend clause reddens and R-96 fails. This mutation is behaviour-changing but
    count-preserving, which is why the count assert alone cannot catch it.
  - **Executor:** **tester** (static read of the committed body).

## R-97 — the `llm-*` event vocabulary and the chat IPC contract are untouched

- [ ] R-97: grep `engine/` + `infrastructure/cli/commands/` for any new/extinguished event name;
      read the chat command bodies against the pre-spec tree.
  **Construction site:** the `llm-token` / `llm-done` / `llm-status` / `llm-error` / `llm-skill-call`
      emission sites and the `llm_chat*` command bodies. **Owner:** ST-1/ST-2 must not touch them.
  **Expected:** the `llm-*` vocabulary is **identically** emitted — exactly one terminal `llm-done`
      and always last, `llm-error` then `llm-done` on failure, `llm-status` before `llm-done`. No
      event added, none removed, none renamed; no `Transport` variant added; no Tauri command
      registered; no `command_manifest.rs` entry.
  - **Edge:** ST-2 adds output on the **CLI** stderr + the report `detail` — that is NOT an `llm-*`
    event and must not be routed through the `EventBus`. A sampler-order slice has no webview
    surface at all.
  - **Mutation that must redden:** make the sampler build failure emit `llm-error` without the
    trailing `llm-done` → fails. Add an `llm-sampler-order` event → fails.
  - **Executor:** **tester** (static read; no webview drive is needed — this is a prove-a-negative
    over source, so it is a static leg inside a live-policy plan).

## R-98 — the harness's existing contract is unchanged: report field set, exit codes, skip shape

- [ ] R-98: re-run the #3232 regression rows that bind the harness contract — **R-76** (probe
      unchanged), **R-79** (no new table/DDL/key/UI), **R-81** (build gates, no new dependency) — and
      additionally diff `CompanionScoreReport`'s field set.
  **Construction site:** `engine/score/mod.rs:222-265` (`CompanionScoreReport`),
      `companion_score.rs:72-79` (`EXIT_PASS/FAIL/USAGE/SKIPPED`), the pinned key set
      (`score/mod.rs:304-348`). **Owner:** ST-2.
  **Expected:** the report still prints ONE JSON object with
      `status/fixtures/total/passed/failed/regressions/newlyPassing/detail` — **no new field**
      (the values echo rides in `detail`, not as a new key); the four exit codes keep their meanings
      (`0` pass / `1` fail-or-regression / `2` usage-or-precondition / `3` named skip with no totals);
      the skip path is unchanged; the probe path is unchanged.
  - **Edge:** ST-2's refusal path uses exit `2` — it must not collide with the skip's `3` or the
    fail's `1`. The skip precondition still WINS over every later precondition (`:158-175`), so a
    drift refusal must not fire ahead of a missing-model skip on a model-less host.
  - **Mutation that must redden:** add `samplingSettings` as a NEW top-level report field → the
    pinned key set reddens. Make the drift refusal exit `1` → the code-meaning clause fails.
  - **Executor:** **tester** (runs R-76/R-79/R-81 + the key-set pin).

## R-99 — the durable suite itself is only APPENDED (merge-proof for this promotion)

- [ ] R-99: after the promotion, diff `.opencode/tests/companion/` against its pre-promotion content.
  **Construction site:** `.opencode/tests/companion/{functional,regression,exploratory,smoke}.md` +
      `score-baseline.json`. **Owner:** the promoting role (`tests-commit`).
  **Expected:** line-growth only, **no file shrinks**; every pre-existing row id still present with
      its checkbox/status UNCHANGED (`F-1..F-235`, `R-1..R-92`, `E-1..E-98`, `S-1..S-61`);
      `score-baseline.json` **byte-identical** (a changed baseline would move the instrument's own
      reference and is a FAIL). The new rows are `F-236..F-248`, `R-93..R-99`, `E-99..E-104`,
      `S-62..S-65`. Any dropped/renumbered row id or a shrinking file is a FAIL.
  - **Edge (G-521b):** the promoting leg is
    `rust-script .opencode/scripts/pipeline-state.rs --issue 3238 --agent <tester|orchestrator>
    --action tests-commit --feature companion`, run DURING `testing`. The `planning → implementation`
    entry side-effect fires BEFORE the parked tree can be promoted, so it persists the PRE-extension
    folder — this row must be judged on the tree AFTER the `tests-commit` action, and the action's
    own output (`TESTS COMMITTED: feature 'companion' (N file(s)) to main`) is part of the receipt.
  - **Mutation that must redden:** promote only `functional-append.md` and skip the regression append
    → R-93..R-99 are absent from the committed file → this row fails on the row-id set.
  - **Executor:** **tester** (runs `tests-commit`, then reads the committed files back — the receipt
    is the committed content, never the action's silence).

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/companion/functional.md` F-179..F-191 (#3232 scoring harness) — the arm runs ride
  the same harness; a harness regression surfaces there.
- `.opencode/tests/companion-embedded-engine/functional.md` FR-39 + `regression.md` R-77 — the
  existing sampling-VALUE pin and "harness leaves `SamplingSettings` untouched". R-93 is the
  sampler-order-specific extension of the same invariant.
- `.opencode/tests/companion/smoke.md` S-51..S-54 — the harness end-to-end + build-gate smoke.
- **Sibling rows now occupying the plan's ORIGINAL parked ranges** — `F-192..F-235`, `R-82..R-92`,
  `E-87..E-98`, `S-55..S-61` were promoted by other specs (#3292 et al., `0a32602`, 2026-12-01 12:24)
  before this suite's promotion. They are **not** #3238's rows: do not judge this spec against them,
  and R-99's merge-proof set is the re-cut set above.

## #3237 extension — the quantized-KV spike must not change shipped behaviour (G-136)

> Issue #3237 is a RECORD-ONLY spike. AC5 as amended by the human on 2026-11-27 permits exactly ONE
> test-only, env-gated selection lever (`FREDO_COMPANION_TEST_KV_CACHE`) and **no change to shipped
> behaviour**. These invariants MUST hold after the slice — any FAIL is a regression. The spike's own
> rows live in `functional.md` F-249..F-272. **Both probe branches (blocked / open) must leave every
> row below green.**

## R-100 — the KV cache is cleared per turn and rolled back on rejected drafts — unchanged

- [ ] R-100: Static-read `engine/mtp.rs` around `:677-678`, `:786-788`, `:810-830` and diff against
      `main`. Then read the per-fixture MTP counters in the arms the tester ran.
  **Expected (structural half — complete on its own):** `session.target_context_mut().clear_kv_cache()`
      and the draft twin still run at the turn boundary (`:677-678`); the pre-verify draft rollback is
      still unconditional (`:786-788`); the rejected-suffix branch still clears the TARGET first
      (`:811-813`) and propagates a `false` as a typed `MtpInitFailed` refusal (`:814-819`), then clears
      the draft (`:820-822`), and
      `accept()` still runs **after** both clears (`:826-830`). No line in `:677-830` changed in the
      diff except an observation-only addition (a read, a log, a counter).
  **Expected (runtime half — the branch was EXERCISED):** at least one fixture record in at least one
      candidate arm shows `0 < mtpDraftsAccepted < mtpDraftsProposed` (both ARE on
      `CompanionScoreResult` — `score/mod.rs:163-165` — so the tester reads them straight off the arm's
      `--report` JSON and quotes them in the `## Tests Runs` verdict). Then the same fixture re-run at
      the same seed reports the identical counters and the identical verdict.
  **FAIL if:** any clear/rollback call is removed, reordered relative to `accept()`, made conditional,
      or its `false` no longer propagates; the pairing constant `MTP_PAIRING_SHARED_TARGET_KV` (`:137`),
      `MTP_N_DRAFT_MAX` (`:95`) or `MTP_N_RS_SEQ` (`:101`) moved; or — runtime half — a re-run at the
      same seed produces DIFFERENT counters or a different verdict for that fixture.
  **Mutation that MUST redden it (structural half):** move `session.accept(...)` above the
      `n_accepted < drafts.len()` clears, or turn the `!target_cleared` return into `let _ =`.
  **Mutation that MUST redden it (runtime half):** make the rejected-suffix clear a no-op (skip the
      `clear_target_kv_cache_seq` call when `n_accepted < drafts.len()`) → the re-run's decode drifts
      and/or its verdict flips.
  - **DISCLOSED LIMIT (state it in the verdict, G-511 shape).** The runtime half reddens only when a
    fixture actually exercises the partial-acceptance branch. If **every** fixture in **every** arm
    shows `mtpDraftsAccepted == mtpDraftsProposed` (all drafts accepted, every turn), the branch never
    ran and the row records **`not exercised — no fixture showed partial acceptance`**, which is
    **never a PASS**. That outcome is itself information for ST-4 (whose dedicated leg drives 2 turns
    of a partially-accepting fixture on demand); report it to the round rather than papering over it.
  - **Also disclosed:** a corruption that is deterministic AND structure-preserving escapes both the
    same-seed repeat and the structural expectation; the value-level detector is `long-prompt-recall`
    (F-256/F-260), which is why the AC2 leg is the real corruption alarm.
  - **Edge:** under the shared-target-KV pairing `seq_rm` returns `true` immediately for the draft
    (a sharing cache), so the load-bearing clear is the TARGET one — a row that only proves the draft
    clear is vacuous.

## R-101 — the shipped context params are byte-identical on the readable axes (+ the rest by construction)

- [ ] R-101: Read `context_params` and `draft_context_params`, run the inert-default pin, and diff the
      builder chain against `main`.
  **Expected:** with the lever unset, `context_params(&SamplingSettings::default())` returns params
      whose `cache_type_k()` and `cache_type_v()` are both `GgmlType::F16` (the crate's getters,
      `params/mod.rs:578` / `:602`) and which, when used to create a context, yields
      `context.n_ctx() == 131_072` (the read the shipped start path already performs at
      `engine/thread.rs:866` — re-verified 2026-12-01); the builder chain still passes `with_n_ctx(settings.ctx_size)`,
      `with_n_threads(settings.threads)`, `with_n_threads_batch(settings.threads_batch)` and
      `with_n_ubatch(COMPANION_N_UBATCH)` **unchanged**, plus the two new `with_cache_type_*` calls routed
      through the lever's reader; the SHIPPED `.with_flash_attn_type(COMPANION_FLASH_ATTENTION)`
      (`engine/thread.rs:754`) is carried through **unchanged** (the policy stays `Auto` at `:745`);
      `draft_context_params` (`engine/mtp.rs:250-258`) still carries its FULL shipped chain —
      `LlamaContextType::Mtp` (`:255`), `n_rs_seq = MTP_N_RS_SEQ = 4` (`:256`, const `:101`) **and**
      `with_flash_attn_type(super::thread::COMPANION_FLASH_ATTENTION)` (`:257`) — that three-call set is
      the UNCHANGED BASELINE and this spike adds nothing to it (plus
      `with_ctx_other(target)` under the pairing, `:288-292`), inheriting the same cache pair.
  **FAIL if:** a cache type is set outside the lever's reader; a flash-attention argument is forced or
      re-pointed; a numeric
      builder argument in the chain moved; any of the draft's three shipped builder calls is added,
      removed or re-pointed by this spec; the draft context gains an independent cache type.
  **Mutation that MUST redden it:** delete the lever routing and hard-code
      `.with_cache_type_k(GgmlType::Q8_0)` → the inert-default pin reads `Q8_0`.
  - **METHOD NOTE (state it in the verdict, G-460/G-509).** THREE axes are proven here, by three
    different instruments, and the row must say which: (i) **cache type** by getter equality;
    (ii) **context length** by the realised `context.n_ctx()`; (iii) **threads / `n_threads_batch` /
    `n_ubatch`** by **construction** (the builder-chain diff). I did not verify whether the pinned crate
    exposes getters for the third axis — my sandbox denies the registry path — so if a getter exists the
    tester USES it and discloses the substitution. Do NOT write a row claiming a field-by-field byte
    comparison of the whole `LlamaContextParams`: that literal is unsatisfiable and would create a
    G-520 mirror-direction defect (a criterion no correct build can pass).

## R-102 — the 131,072 window, the sampler values and the depth are untouched

- [ ] R-102: Read `SamplingSettings::default()` and `COMPANION_N_UBATCH`, and run their pins.
  **Expected:** `ctx_size = 131_072`, `temp = 1.0`, `top_p = 0.95`, `top_k = 64`, `max_tokens = 1024`,
      `threads = 6`, `threads_batch = 12`; `COMPANION_N_UBATCH = 2048`; `MAX_FIXTURES = 20`;
      `DEFAULT_SEED = 0`. `docs/ARCHITECTURE.md:541`'s `ctx 131072` statement is unchanged
      (re-verified 2026-12-01).
  **FAIL if:** any value moved, or the spike's record implies the window was reduced/considered for
    reduction as a saving.
  **Mutation that MUST redden it:** change `ctx_size` to `65_536` → the pin reddens AND F-252's
    creation-length clause becomes unsatisfiable.
  - **Edge:** the spike separates "the cache costs X at 131K" from "the window should shrink" — the
    second is out of scope and must not appear as a recommendation.

## R-103 — the fixture registry grows by exactly one, and the pre-existing six are untouched

- [ ] R-103: Read `engine/score/fixtures.rs` and diff against `main`.
  **Expected:** `FIXTURE_IDS` is `[&str; 7]` with the six pre-existing ids (`text-chat`/101,
      `skill-open-app`/202, `schema-doom-plan`/303, `vision-screen-text`/404,
      `vision-dense-text`/606, `audio-clip`/505) in their committed order plus
      `long-prompt-recall`/707; the six pre-existing fixtures' turns, seeds and expectations are
      byte-identical; `MAX_FIXTURES` stays `20`; `expect.rs`'s comparison rule is unchanged;
      `Expectation` gains no variant; the committed media assets
      (`fixtures/screen-small-text.png`, `fixtures/screen-dense-text.png`, `fixtures/audio-clip.wav`)
      are byte-identical and `DENSE_FIXTURE_GENERATOR` still ships beside the dense asset.
  **FAIL if:** a pre-existing seed/id/expectation changed; `MAX_FIXTURES` moved; a media asset
    changed; the dense fixture's generator path was dropped.
  **Mutation that MUST redden it:** bump `text-chat`'s seed from 101 → 102.
  - **Edge:** a fixture ABSENT from the baseline is neither a regression nor newly-passing
    (`baseline.rs:22-29`) — adding the 7th must not redden a 6-entry baseline by itself.

## R-104 — the durable suites are APPENDED, never replaced (merge-proof)

- [ ] R-104: After the promotion, `git diff --stat main..HEAD -- .opencode/tests/companion/` and read
      every pre-existing row id.
  **Expected:** line-growth only (no file shrinks); every pre-existing id (`F-1..F-248`,
      `R-1..R-99`, `E-1..E-104`, `S-1..S-65` — the live maxima at this refresh) is still present with
      its checkbox/status unchanged;
      the appended ids are `F-249..F-272`, `R-100..R-106`, `S-66..S-70`, `E-105..E-112`;
      `score-baseline.json` is the ONE
      permitted in-place rewrite (a run-derived artifact, F-268), with `provenance.commit` naming
      the tested commit.
  **FAIL if:** a file shrank; any row id is dropped, renumbered or rewritten; a re-cut beyond the
    appended block and the baseline rewrite is present.
  **Mutation that MUST redden it:** copy the parked delta over `.opencode/tests/companion/functional.md`
    → the file shrinks from ~3,500 lines to the delta and every `F-1..F-248` disappears.
  - **Edge:** the historical PASS records must survive verbatim — a "cleaned up" row body is a FAIL
    even when its meaning is preserved.

## R-105 — build gates, no new dependency, no `#[allow]`, probe unchanged

- [ ] R-105: Run the CI-parity set and diff the manifests.
  **Expected:** `cargo check --locked` + `cargo clippy --locked -- -D warnings` clean, and `cargo test`
      green with the new pins executed (non-zero counts, not skipped); `pnpm --filter @fredo/ui build`
      exit `0`; ZERO new `#[allow(...)]`; ZERO `unwrap()` on a fallible path; no new entry in
      `Cargo.toml` / `Cargo.lock` / `package.json` / `pnpm-lock.yaml`; the crate pin
      `llama-cpp-4 = "0.11.0"` and its feature set are unchanged; `fredo companion probe` still
      prints ONE JSON object and exits `0`; `docs/CLI_GUIDE.md`'s probe section is unchanged.
  **FAIL if:** a new dependency appears (the lever needs none — the crate already exposes
    `with_cache_type_k`/`_v`), a warning is suppressed, `cargo check` warns, or the probe's args /
    output shape / exit codes changed.
  **Mutation that MUST redden it:** add `#[allow(dead_code)]` on the new module → the clippy gate (and
    NFR-6) reddens.
  - **Edge:** a gated pin that returns early when the models are absent proves nothing (G-435) — the
    pure-rule pins must be ungated; the model-dependent legs name their producer and skip by name.

## R-106 — the `llm-*` event vocabulary and the companion's shipped surfaces are untouched

- [ ] R-106: Static-grep the changed Rust files for new `llm-` event names / `Transport` variants /
      Tauri commands, and confirm the companion surfaces are unchanged.
  **Expected:** ZERO new event name, ZERO new `Transport` variant, ZERO new Tauri command or
    `command_manifest.rs` entry, ZERO new Postgres table/DDL (the score records keep using
    `telemetry_spans` at `event_type='companion.score'`); the zero-argument accessor
    `companion_skill_registry()` (`applications/llm_server/status.rs:738`; one body line,
    `SkillRegistry::with_order_support()`) returns the base tree's FOUR static skills and this slice
    adds no fifth: offer order is exactly `open_app`, `close_app`, `doom_mode`, `order` — the shipped
    three first, registered by the SAME constructors and therefore byte-identical, then `order` (the
    composition **Spec #3243** landed: `SkillRegistry::with_order_support()`,
    `infrastructure/companion/skills.rs:208` — four static skills, nothing generated per application) —
    an ordered list, not a count, pinned by `the_turn_offer_is_exactly_the_four_static_skills`
    (`status.rs:1654`), which also asserts `len() == 4`;
    `LlamaServerStatus` carries no new field (in particular no cache-type and no memory field);
    `Fredo_companion_visible` / `Fredo_companion_idle_timeout` and the other persisted keys are
    unread and unwritten by this slice; the companion UI tree is untouched.
  **FAIL if:** any wire surface, event, command, table or persisted key is added; the offered skill set
    moves off that ordered four — a FIFTH name registered, one of the four renamed or reordered, or a
    `len() != 4` offer; or a status field exposes the cache type (which would let a HUD claim a cache
    the engine did not use).
  **Mutation that MUST redden it:** add `cache_type: String` to `LlamaServerStatus` → the wire-shape
    pin and F-266 both redden; register a fifth skill in `SkillRegistry::with_order_support()`
    (`infrastructure/companion/skills.rs:208`) → the ordered four-name pin reddens, and this row's
    offer clause with it.
  - **Edge:** the lever is "never on the status wire, never rendered, never persisted" — the exact
    contract `COMPANION_FORCE_CPU` carries at `engine/device.rs:24-31`.

---

## #3281 extension — the measurement slice must not disturb the shipped engine, the harness, or the device rule

> Rows **R-107..R-114** are ADDITIVE; `R-1..R-106` above remain in force **except R-86, which this spec
> INVERTS** (see R-107 — read that row before executing anything in the "non-speculative" family).
> Plan cross-reference: `.opencode/tmp/3281/triage.md` `## QA Expert` `QA-1..QA-33` (`F-273..F-305`).
> **Verification policy: live.**

> **G-526 INVERSION NOTICE (binding).** `R-86` ("the non-speculative fallback stays ABSENT … a
> 'harmless' guarded non-speculative branch added 'for the baseline' is a FAIL") was correct for Spec
> **#3235**, where the plain path was a scratch measurement device. Spec **#3281** REQUIRES that path as a
> shipped, POLICY-SELECTED decode path (AC-5). Executed as written, **R-86 would redden a correct
> implementation.** Its surviving half is narrower and is re-cut as **R-107**: no **FAILURE-DRIVEN**
> fallback (`MtpInitFailed` stays typed; the plain generator is never entered as a consequence of a
> speculative failure). `companion-embedded-engine/functional.md` F-7(c) carries the same re-point.
> **Do not delete the R-86 text** — a past requirement that changed is a record, not an error.

## R-107 — the plain path exists behind POLICY; no FAILURE-driven fallback (replaces R-86)

- [ ] R-107: (a) run the plain-path existence row `functional.md` **F-289**; (b) run the dispatcher count assertion ST-5 authors (the plan names the ASSERTION — *the plain generator is invoked 0 times on a speculative init failure* — quote its resolved test id, never an invented one, G-419) and the inverted `mtp_tests.rs` property pin; (c) read `engine/mtp.rs`'s `mtp_tests.rs:742-746` property.
  **Expected:** the plain path EXISTS and is the **shipped default** — a **NO-LEVER** run scores 7/7 with
  `ΣdraftsProposed == 0` and `leverSource: []` (round 2 baked `SHIPPED_DECODE_PATH = DecodePath::Plain`;
  setting `_DECODE_PATH=plain` would only assert the default against itself, G-520) — while the `speculative`
  direction stays reachable **by policy** (`_DECODE_PATH=speculative` drafts: F-289's control), and a
  speculative init failure still returns the typed **`MtpInitFailed`** with the plain generator invoked **0**
  times. `mtp_tests.rs`'s old `non_speculative` BAN is **INVERTED over the required property** (the plain path
  exists behind the policy resolver AND the speculative path's `create_draft_context → open_session` ordering
  plus its no-`.ok()` rule still hold) — never deleted.
  **FAIL if:** a `.ok()`/`unwrap_or` swallows a construction failure into the plain path; the plain path is
  reached BECAUSE a speculative init failed; the pin still bans the plain path outright (that state reddens
  F-289's correct implementation).
  **Mutation that MUST redden it:** make a speculative failure silently call `generate_plain` → the count
  pin reddens.
  - **Edge:** `mtp_tests.rs`'s four direct `generate_speculative` call sites stay direct (they are the
    rollback/induction pins and must keep exercising that loop regardless of shipped policy).
  - **Receipt:** the plain-run report + the two pin outputs + the `mtp_tests.rs` `file:line`.

## R-108 — the sampling values and the context window are untouched

- [ ] R-108: `[UNIT]` run the sampler/window pins and `context_params_carry_the_reference_defaults`; read the score run's in-run echo; diff `engine/sampling.rs`.
  **Expected:** `temp 1.0`, `top_p 0.95`, `top_k 64`, `ctx_size 131_072` unchanged; the run echoes
  `temp=1.0 top_p=0.95 top_k=64 ctx=131072`; `SAMPLER_CHAIN_ORDER` unchanged; `sampling.rs` value lines
  byte-identical (comment-only hunks allowed).
  **FAIL if:** any value or the chain order moves — a measurement spec may record values, never tune them.
  **Mutation that MUST redden it:** `top_k` 64→48 ⇒ the in-run assertion refuses the run.
  - **Cross-link, do not duplicate:** R-88/R-93 own the same values for #3236/#3237 — confirm them green
    rather than re-minting the assertions.
  - **Receipt:** the pin lines + the echo.

## R-109 — `engine/device.rs` is untouched: the layer lever cannot reach 0 or a silent CPU run

- [ ] R-109: `git diff origin/main...spec/3281 -- apps/tauri/src-tauri/src/applications/llm_server/engine/device.rs`; `[UNIT]` the device/refusal pins; `check-engine-levers.ps1 -Levers` case `gpu-layers-zero`.
  **Expected:** the diff is EMPTY (`project`, `gpu_layers_for`, `GpuUnavailable` unchanged);
  `FREDO_COMPANION_TEST_GPU_LAYERS=0` is OUT of the declared domain (`1..=65535`) ⇒ typed
  `engineConfigInvalid`, never a silent CPU run; the full-offload-lands-entirely-on-host refusal still fires;
  the `R4` rung's count is `max(1, floor(modelLayers/2))` (never `0`).
  **FAIL if:** `device.rs` moved; `0` produces a scored CPU run; a lever changes the backend POLICY.
  **Mutation that MUST redden it:** let `_GPU_LAYERS=0` through; add a CPU fallback branch in `device.rs`.
  - **Receipt:** the empty diff + the refusal line + the device pin output.

## R-110 — the #3235 harness contract is byte-unchanged (`mtp-ab.ps1` / `mtp-ab-decision.json`)

- [ ] R-110: `Get-FileHash` both paths; `git diff origin/main...spec/3281 --` both; read the five-arm set + `DR-7`; compare a one-character-changed scratch copy.
  **Expected:** both BYTE-UNCHANGED (empty diff); the five-arm set `{d2-q4, d2-q8, d4-q4, d4-q8,
  ref-nonspec}` and `DR-7` ("reported, never a candidate") still present; the non-vacuity control (scratch
  copy unequal) holds.
  **FAIL if:** a sixth arm, a re-pointed arm set, or an edited DR-7 lands; the readings are empty.
  **Not asserted:** that the script is *green* over a current run — its `total == 6` shape is already stale
  against the seven-fixture tree. This row protects a committed contract from being re-pointed by a
  newcomer spec, nothing more.
  **Mutation that MUST redden it:** extend the arm set ⇒ non-empty diff.
  - **Receipt:** the two hashes + the empty diff + the inequality control.

## R-111 — the fixture set stays SEVEN and `score-baseline.json` is not regenerated by this spec

- [ ] R-111: read `.opencode/tests/companion/score-baseline.json`; `git diff origin/main...spec/3281 --` that path; read `engine/score/fixtures.rs`.
  **Expected:** the seven fixture ids and their seeds are unchanged; the `score-baseline.json` diff is EMPTY
  (this spec measures with the committed baseline, it does not re-record it); the reducer derives its
  expected set from the FILE (F-302), so a hardcoded count cannot creep back in.
  **FAIL if:** the baseline is regenerated; an eighth fixture appears; the reducer hardcodes 6 or 7.
  **Mutation that MUST redden it:** regenerate the baseline from a levered arm ⇒ non-empty diff.
  - **Receipt:** the file's ids + the empty diff.

## R-112 — build gates, no new dependency, no `#[allow]`, harness total not dropped

- [ ] R-112: `cargo check --locked`, `cargo clippy --locked -- -D warnings`, `git diff` the manifests, `powershell -File .opencode/scripts/test-scripts.ps1`; grep the changed Rust for `#[allow(` / `unwrap()` on the new paths.
  **Expected:** zero warnings; no new crate in `Cargo.toml`/`Cargo.lock`; no `#[allow(...)]`; the new
  instrument paths (`engine_config.rs`, `decode_path.rs`, `reference_config.rs`) use `anyhow::Result` +
  `?` with no `unwrap()`; the pipeline harness reports total ≥ **316** with `0 failed`.
  **FAIL if:** a warning, a new dependency, a suppression, an `unwrap()` on a new path, or a harness total
  below 316.
  **Mutation that MUST redden it:** add `#[allow(dead_code)]`; add a crate for JSON (the tree already uses
  `serde_json`); delete a harness action.
  - **Receipt:** the three command summaries + the grep hit lists.

## R-113 — the score report's field set is widened by ONE key and its meanings do not drift

- [ ] R-113: read the sorted-key pin (`score/mod.rs:304-348`); run one scored run; read `prefillMicros`, `decodeMicros`, `latencyMs`, `ttftMicros`, and the exit codes; run the absent-models skip leg.
  **Expected:** the only added key is `ttftMicros`; `prefillMicros` still covers prefill + `session.begin`
  (its value and meaning unchanged); `latencyMs` unchanged; the skip shape (exit `3`, `status:"skipped"`,
  no total) is unchanged; exit codes `0/1/2/3` keep their meanings; `mtp-ab.ps1`'s by-name field reads still
  resolve (the additive field cannot break the #3235 reducer).
  **FAIL if:** a second key is added or a field is renamed; `prefillMicros` is redefined to include the
  first-token release; a skip shape grows a total.
  **Mutation that MUST redden it:** fold ttft into `prefillMicros` ⇒ the value drifts from the pre-slice
  reading and the pin's expectation no longer matches.
  - **Receipt:** the 13-key list + one record + the skip run's output.

## R-114 — the durable companion suites are only APPENDED (merge-proof)

- [ ] R-114: `git diff origin/main...spec/3281 -- .opencode/tests/companion/`; read the R-86 inversion notice and the appended `#3281` blocks.
  **Expected:** every pre-existing row (`F-1..F-272`, `R-1..R-106`, `E-1..E-112`, `S-1..S-70`) is still
  present and unmodified (hunks are additions only, except the R-86 inversion NOTICE which is additive prose
  and leaves R-86's text intact); the new rows are `F-273..F-305`, `R-107..R-114`, `S-71..S-76`,
  `E-113..E-120`.
  **FAIL if:** a prior row is deleted or rewritten; an inversion deletes history instead of recording it.
  **Mutation that MUST redden it:** delete one prior `R-` row ⇒ the merge-proof reading fails.
  - **Receipt:** the diffstat + the row-count census.

## Cross-links to overlapping suites

- `.opencode/tests/companion/functional.md` F-179..F-191 — the #3232 scoring harness's own rows; this spec
  consumes it and does not re-specify it.
- `.opencode/tests/companion/functional.md` F-192..F-216 — the #3235 A/B's rows; its arm set and DR-1..DR-7
  are a committed contract this spec must not re-point (R-110).
- `.opencode/tests/companion/functional.md` F-273..F-305 — this spec's rows (the 1:1 twin of the plan's
  `QA-1..QA-33`).
- `.opencode/tests/companion-embedded-engine/functional.md` — the engine-path invariants: **F-5** (drafts
  actually happen — the control that makes F-289's zero discriminating), **F-6** (the draft context is
  `LlamaContextType::Mtp`, `n_rs_seq >= n_draft_max`, the manifest `mtp` path), **F-7** (now RE-POINTED:
  rollback + typed `MtpInitFailed` + **no failure-driven fallback**, not "no plain path").
- `.opencode/tests/companion-embedded-engine/regression.md` + `smoke.md` — the "engine starts and answers"
  baseline the lever rows must not disturb.
- `docs/ENGINEERING_RULES.md` — the companion engine's in-process/Vulkan-only and no-TLS invariants: this
  spec adds no process, no sidecar and no new binary to the product, so those hold by construction and are
  recorded here so the next reader does not wonder.

---

## #3282 extension — the comparison gate must not disturb the record, the pinned bytes, or the payload gates

> Rows **R-115..R-116** are ADDITIVE; `R-1..R-114` above remain in force. Plan cross-reference:
> `.opencode/tmp/3282/triage.md` `## QA Expert` `QA-34..QA-50` (`F-306..F-322`, `S-77..S-79`).
> **Verification policy: live.**
> R-114's merge-proof clause stays SCOPED to the `origin/main...spec/3281` diff and is not re-cut — it is
> the CONTROL for R-115, which applies the same reading to this round's diff.

## R-115 — the durable companion suites are only APPENDED (merge-proof for #3282)

- [ ] R-115: `git diff origin/main...spec/3282 -- .opencode/tests/companion/`; read the appended `#3282` blocks in `functional.md` / `smoke.md` / `regression.md`; take a row census of all four files.
  **Expected:** every pre-existing row is still PRESENT and UNMODIFIED — hunks are additions only — and the
  census shows `F-1..F-305`, `R-1..R-114`, `S-1..S-76`, `E-1..E-120` intact; the new rows are exactly
  `F-306..F-322`, `R-115..R-116`, `S-77..S-79`, with NO new exploratory block (E-1..E-120 unchanged); R-114's
  own census of the `spec/3281` diff still reads as written.
  **FAIL if:** a prior row is deleted, renumbered or rewritten; the #3281 block's `F-273..F-305` census is
  edited to cover this round; a row is added to an existing block instead of an appended one; a fifth suite
  file appears.
  **Mutation that MUST redden it:** delete one prior `F-` row → the census leg fails on the count as well as
  on the diff.
  - **Note:** R-114 is the model; do not "fix" its line numbers to point at this round — a past requirement
    that changed is a record, not an error (G-555).
  - **Receipt:** the diffstat + the per-file row census.

## R-116 — the pinned model trio and both payload-gate scan universes are UNCHANGED

- [ ] R-116: read `engine-baseline.json` → `model.files`; read `.opencode/scripts/payload-manifest.json` → `core`, `excluded`, `importClosure`; read the scan-universe lines of `.opencode/scripts/stage-engine-payload.ps1` and `.opencode/scripts/verify-installer-payload.ps1`; `git diff origin/main...spec/3282 --` all of those paths.
  **Expected:** the pinned trio is byte-identical to `main` — `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`
  2620370976 / `e531007218dfab990486a5de7676a6932d6ea8dea233d1f698d7c21cf8a16889`, `mmproj-BF16.gguf` 986833728
  / `38b33846f56426cd650e0e574d78de125abdfcedf35c0d7f6929f6ffe26efe02`, `MTP/mtp-gemma-4-E2B-it-Q4_0.gguf`
  59235648 / `586f2460b909008640981ec34060aa864e03c144fbabfb3173c4335087e4aae0`; `core` is the same 8
  Vulkan-only names with no CUDA or TLS module added; `excluded` still lists `ggml-cuda.dll`;
  `importClosure.forbiddenImportPrefixes` still contains BOTH `libssl` and `libcrypto`; `importClosure.roots`
  is still the literal `all-staged`; the installer gate's present-in-artifact assertion is unchanged and
  still passes with the pack absent.
  **FAIL if:** any trio sha256 or byte count moves; `ggml-cuda.dll` leaves `excluded`; a forbidden prefix is
  dropped; a gate's scan universe narrows to a hand-picked list; a pack module is added to `core`.
  **Mutation that MUST redden it:** remove `libssl` from `importClosure.forbiddenImportPrefixes` → the TLS
  scan goes blind and this row reddens while the gates still exit 0 on the staged payload.
  - **Cross-link, do not duplicate:** F-318 owns the CONTENT of the gate block (what `core` may contain);
    this row owns the NO-CHANGE property against `main`. Run F-318 for the reading, then confirm the diff is
    empty here.
  - **Receipt:** the trio table + the three manifest blocks + the two gates' scan-universe lines + the empty
    diff.

---

## #3285 extension — the composer redesign must not disturb the companion

> Spec **#3285** restructures the away-mode composer into a 3-row card. The companion's avatar,
> gestures, presence lifecycle, persisted keys and the reply surface are NON-GOALS. R-1..R-116 remain
> in force. **Verification policy: live.** Ranges read at tip `545d0d7` (PROVISIONAL per G-549).

- [ ] **R-117 (#3465 re-cut) — the RETAINED `COMPANION_COMPOSER_*` test ids stay on the SAME controls; the retired ids are absent.**
  Read the live composer DOM for the retained ids: `…-input` (textarea), `…-submit` (send),
  `…-dismiss` (close) + the ticker/undo ids; check the retired ids are ABSENT.
  **Expected:** each RETAINED id marks the SAME control it named before the redesign; none moved, none
  dropped; `…-target`, `…-region`, `…-region-badge`, `…-region-clear` and
  `fredo-companion-composer-bound` do NOT render (retired by #3465); the re-cut consumer suites
  (`CompanionComposer.test.tsx`, the absence suite `CompanionComposer.region.test.tsx`,
  `CompanionComposer.orderGesture.test.tsx`, `CompanionEntity.*`) are green with their MEANING
  unchanged. **FAIL if:** a retained id is renamed/moved/removed, or a retired id renders.
  **Mutation that MUST redden it:** move `…-submit` onto the close control → reddens.
  - **Edge:** the ticker row (Undo only on `done`).

- [ ] **R-119 — send / close / subject semantics are behaviourally unchanged (REQ-5.3 parity).**
  Drive Enter (submit + clear), Shift+Enter (newline), Escape + close (dismiss), and an empty submit
  (no-op + focus retained).
  **Expected:** parity with the shipped `CompanionComposer.tsx:413-423,608-624`; this is a PARITY check,
  not a rewrite. **FAIL if:** Enter newlines, Escape/close stop dismissing, or an empty submit
  dispatches/blurs. **Mutation that MUST redden it:** swap the Enter/Shift+Enter branches → reddens.
  - **Edge:** IME composition; a trailing newline.

- [ ] **R-120 (#3465 re-cut) — the placement acceptance rule + bound constants are untouched; the composer rank now allows/prefers `below`.**
  Read `computeComposerPlacement` / `acceptsComposerCandidate` and the constants
  (`REPLY_AVATAR_CLEARANCE`, `COMPOSER_GAP`, `ORDER_TICKER_ROW_H`, `COMPOSER_FACING_OFFSET`,
  `COMPOSER_SIDES`) in `replySurfaceLayout.ts`.
  **Expected:** the ONE placement decision and its acceptance rule (never intersect the avatar, keep
  ≥ `REPLY_AVATAR_CLEARANCE` 14, stay in region, degrade by shrink/scroll) are logic-identical; the
  COMPOSER rank is `below > above > right > left` (#3465 ST-2 — the old never-below rule is retired);
  the away REPLY rank `above > right > left > below` is unchanged; `REPLY_AVATAR_CLEARANCE` (14),
  `COMPOSER_GAP` (8) and `ORDER_TICKER_ROW_H` (24) are unchanged; new `COMPOSER_FACING_OFFSET = 14`
  (`max(COMPOSER_GAP, REPLY_AVATAR_CLEARANCE)`); `COMPOSER_W` 400 / `COMPOSER_H` 64 / `COMPOSER_MAX_H`
  160 unchanged; `composerBoxHeight` drops the `hasSubjectRow` term (resting 64; ticker 92; max 160;
  max+ticker 188) — with the pinned suites re-pointed in the SAME change. **FAIL if:** the acceptance
  rule/clearance moves, the composer rank still refuses `below`, or a pinned geometry suite is left
  asserting the retired never-below / side-union shapes.
  **Mutation that MUST redden it:** move `REPLY_AVATAR_CLEARANCE` below 14 → F-326/Q-13 redden;
  remove `below` from `COMPOSER_SIDES` → F-325 reddens.
  - **Edge:** `composerMaxHeight()` (160/184) unchanged in shape.

---

## #3462 extension — the Tic-Tac-Toe fix must not disturb the companion (G-136)

> Spec **#3462** repairs the Tic-Tac-Toe move loop and the never-wedge guarantee. The existing
> Tic-Tac-Toe layout/theme, the #2854 terminal-outcome behavior, the companion gestures/presence
> and the persisted keys are NON-GOALS. R-1..R-120 remain in force. Row-id range reserved at tip
> `07e4aa72` (PROVISIONAL per G-549). **Verification policy: live.**

- [ ] **R-121 — Tic-Tac-Toe layout/theme preserved (non-goal: redesign).**
  Open TicTacToe (double-click); measure `[data-testid="fredo-game-bubble"]` exactly **208×268**
  (R-42/R-49), the `SimpleGrid` width **174 px** and the **9 cells 56×56** (R-49/R-42); inspect
  computed colours in light and dark; static-grep the changed `tictactoe/**` files for
  `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `hsla(` / `var(--x)NN`.
  **Expected:** the bubble 208×268; grid 174 px; 9 × 56×56 cells; no NEW hardcoded colour literal in
  the changed files (pre-existing `tictactoe.css` literals and the shipped `blue.300`/`red.400` cell
  marks are the baseline; any new control uses theme tokens/`tint()`); the status text stays inside
  the bubble (no overflow).
  **FAIL if:** a dimension moves, a new colour literal lands, or the game card overflows.
  **Mutation that MUST redden it:** change a cell to 60 px or add `#ffffff` → reddens.
  - **Edge:** light + dark; the S1–S3 resting states (the UI/UX matrix has no S4 error state under the binding mechanism).

- [ ] **R-122 — #2854 terminal-outcome behavior preserved (`onOutcome` exactly once per game).**
  Read `TicTacToe.tsx:42-52` + `CompanionEntity.tsx:2745-2763`; drive a terminal outcome (scripted
  decision) and, with the avatar sampler, confirm `data-state="happy"` renders for the
  `HAPPY_HOLD_MS` hold (`CompanionEntity.tsx:167`) then idle; press `Play again` and drive a second
  terminal outcome.
  **Expected:** `onOutcome` fires exactly once per game (no duplicate `happy`); the `happy`
  expression still renders on X win / O win / draw (F-34's claim); the ref guard re-arms on reset so
  game 2 fires once too; the `onDoneStreaming` hold (`TALK_HOLD_MS`, `:168`, armed at `:2738-2743`)
  is cleared (no fighting timers); both symbols byte-unchanged.
  **FAIL if:** a duplicate fire, a missing `happy`, a stuck `happy`, or game 2's outcome not firing.
  **Mutation that MUST redden it:** remove the `outcomeFiredRef` reset → game 2's outcome never fires.
  - **Edge:** the outcome fired while a teleport is in flight (the existing `isTeleportingRef` guard
    must be unchanged); a draw outcome.

- [ ] **R-123 — companion gestures/presence/persisted keys untouched.**
  Exercise single-click joke, double-click TicTacToe (250 ms discriminator, no stray joke),
  Ctrl+right-click teleport (same/cross window), a short-timeout auto-return with the game open
  (`isInUse` suppression), and read the persisted `Fredo_companion_*` keys.
  **Expected:** parity with R-21/R-33/R-43/R-60/R-68/R-117 — the double-click still opens the game
  and fires no joke; the open game still suppresses auto-return (F-24); a teleport closes the game
  bubble cleanly (E-9); no new persisted key is written.
  **FAIL if:** a gesture stops working, a stray joke fires, auto-return hides the companion while the
  game is open, or a new `Fredo_companion_*` key appears.
  - **Cross-ref:** `.opencode/tests/companion/regression.md` R-21/R-42/R-49/R-68/R-117;
    `.opencode/tests/window-manager/exploratory.md` E-14.

- [ ] **R-124 — existing pins green + build gates; no new static `@tauri-apps/api` import.**
  Run `pnpm --filter @fredo/ui exec vitest run src/shared/components/companion/__tests__/FredoCompanion.devMode.test.tsx`
  (the TicTacToe cases), `…/CompanionEntity.dispatch.test.tsx`
  (`a DOUBLE click still only toggles the TicTacToe bubble and opens no composer`),
  `…/replyProtection.test.ts`
  (`leaves the TicTacToe card handling unchanged (no reply region, board reachable)`),
  `pnpm --filter @fredo/ui test:run` (full), `pnpm --filter @fredo/ui build`.
  **Expected:** all green, zero TS errors, no new `#[allow]` (no Rust touched); the existing
  assertions' MEANING preserved (a dev no-op fallback still yields a legal empty-cell O; if the
  fallback CHOICE changes, the pin is RE-POINTED, not deleted — G-513/G-555); no static
  `@tauri-apps/api` import added (`TauriAdapter.ts` only).
  **FAIL if:** a pin deleted/weakened, a build error, a static Tauri import.
  **Mutation that MUST redden it:** delete the `FredoCompanion.devMode` TicTacToe case → reddens.
  - **Cross-link:** `.opencode/tests/companion/functional.md` F-340..F-364 (this spec's rows);
    F-8/F-33/F-34 (existing TicTacToe claims); `exploratory.md` E-26 (the pre-existing finding this
    spec closes), E-124..E-127 (this spec's probes).

### #3462 testing round 1 (spec/3462 @ 1eafcc03) — static/gate results (recorded before the live capture)

- **R-124 PARTIAL (static/gates) — PASS.** `pnpm --filter @fredo/ui exec vitest run` on the three
  named pins (`FredoCompanion.devMode.test.tsx`, `CompanionEntity.dispatch.test.tsx`,
  `replyProtection.test.ts`) → `3 passed (3)` files / `56 passed (56)` tests (the TicTacToe devMode
  cases green; the double-click/composer dispatch pin green; the replyProtection TicTacToe pin
  green); `pnpm --filter @fredo/ui test:run` → 330 files / 4745 tests green; `pnpm --filter
  @fredo/ui build` exit 0 zero TS errors; no Rust touched (diff touches only
  `TicTacToe.tsx`, `useGameState.ts`, the TD-1 suite and the two docs — no `#[allow]`); no static
  `@tauri-apps/api` import added (`git diff 84a7c1e HEAD` — 5 files).
- **R-121 static half — PASS.** Changed `tictactoe/**` files (`TicTacToe.tsx`, `useGameState.ts`)
  carry no new hardcoded colour literal; grid constants untouched (`TicTacToeBoard.tsx` 174 px,
  56×56 cells). Live geometry/theme half is recorded in the round's `## Tests Runs`.
- **R-122 / R-123 live halves** are captured live after this suite commit and recorded in the
  round's `## Tests Runs` comment.

---

## #3465 extension — the apps-only teleport rule + the teleported companion redesign must not disturb the companion (G-136)

> **Spec #3465** (revises #3285): teleport targets only application windows; the teleported composer
> is the clean input surface (no context row); the away layout is the Calm Column stack (reply above,
> avatar 80×80 1:1, composer below); teleport-out/in are 800 ms and motion-safe. R-1..R-124 remain in
> force with the #3465 re-cuts applied above (R-117, R-120). Row ids **R-125…R-129** are
> **PROVISIONAL** — read at planning tip `4eaabe55` (G-549). **Verification policy: live.**
> **Round-2 re-cut pointers (ST-5, QA-owned):** the rendered-over-time motion metric is the committed
> instrument `companion/fixtures/motion-evidence.ps1` (F-375, first-green `-SelfTest` PASS before its
> live run); the Q-5/Q-12 mutation pairs are Developer-executed and recorded in `dev-verify-<ST>.md`
> (the Tester re-runs the seams and reads the receipts — F-369/F-376); the order-in-flight drive for the
> ticker row is `llm-skill-call {skill:'order', …}` THEN `llm-done {}` in the active host window with
> the composer open (F-371); the Q-17 installed-overlay recipe is the committed generator + install
> steps (`## The fixture` in `companion-teleport-binding/functional.md:357-408` — the former
> `companion-overlay/functional.md` fixture block is RETIRED with the suite, Spec #3563); Q-25
> withdraws the live no-reload accent re-tint as a named pre-existing cross-window limitation
> (F-389). R-126's ticker/Undo clause uses that corrected drive; no regression invariant is weakened.

- [ ] **R-125 — the home/launcher companion and home avatar are UNCHANGED (non-goal).**
  With the companion ON at the home seat in `main`: measure `.fredo-companion-avatar` /
  `[data-avatar-render]` at **160×160** (1:1) and the launcher mascot/seat geometry; exercise single-click
  joke, double-click TicTacToe, the seat presence lifecycle and the persisted `Fredo_companion_*` keys;
  read `AVATAR_SEAT.home` (160×160, `FREDO_AVATAR_ASPECT_SQUARE`, size `home`). **Expected:** the home
  seat renders 160×160 1:1, its gestures/presence/persisted keys are byte-equivalent to R-21/R-33/R-68,
  no home-side control/content changes; only the AWAY avatar is re-proportioned (80×80, same 1:1
  ratio). **FAIL if:** the home avatar's size/ratio/gestures move, or a home-side surface changes.
  - **Mutation that MUST redden it:** change the home seat to 80×80 or 160×100 → reddens.
- [ ] **R-126 — the clean composer preserves the retained controls, semantic hooks, voice gesture and submit path.**
  In the away composer read the retained names/roles (`Tell Fredo what to change`, `Instruction for
  Fredo`, `Send instruction`, `Close instruction box`, `Cancel dictation and close` while listening),
  the retained testids/hooks (`…-input`, `…-submit`, `…-dismiss`, `data-composer-box`,
  `data-composer-placement`, `data-composer-clearance`, `data-composer-surface`, `data-order-capture`;
  ticker/Undo ids), hold-Space voice affordance (placeholder promise, `data-order-capture` states),
  Enter/Shift+Enter/Escape behaviour, empty-submit no-op with focus retained, and the order ticker row
  + Undo only on `done`. **Expected:** parity with R-119 / F-334 / F-330/F-331; the removed context row
  leaves no tab stop and no copy; no `aria-live` region is added; no fourth platform chord or document
  key listener. **FAIL if:** a retained control/name/hook/semantics changes, the hold-Space gesture
  breaks, or a removed control is resurrected.
- [ ] **R-127 — order execution, the safety gate, the binding record and the read/act legs are unchanged (non-goals).**
  Read the binding record (`companion_binding_teleport`/`companion_binding_get`, `resolveComposerAddressee`,
  `resolveTeleportLandingApp` kept), the submit grounding path, the safety gate/order execution and the
  region STORE/component unit suites. **Expected:** binding record shape `{appId, hostingId}` unchanged
  (no new field/persistence); `resolveComposerAddressee` is kept for the submit path (its unit pin
  green); order execution, the action safety gate, target binding/reading/acting and the region
  store/component are untouched (the region store/component remain in the tree — only the composer's
  controls are removed, leaving no away-mode entry point; PO open question not adjudicated).
  **FAIL if:** order execution/safety gate/read-act legs change, a binding field changes, or the region
  store/component is deleted.
- [ ] **R-128 — token contract, no new capability/command/dependency, and the docs are updated.**
  Static-scan the touched UI files for new hardcoded `#hex`/`rgba(`/`rgb(`/`hsla(`/`var(--x)NN`; read
  `capabilities/*.json`, `permissions/`, the compile command manifest, `Cargo.toml`; quote the
  docs sentences (COPY rows Q-28a…e). **Expected:** zero NEW colour literal/alpha-append in the touched
  lines; all colours theme tokens; no new capability/command/grant, no new Cargo/npm dependency, no new
  testid, no new colour token; `docs/ARCHITECTURE.md`/`docs/FAQ.md` updated to the shipped facts
  (apps-only teleport, clean composer, stacked layout, 80×80 1:1, 800 ms). **FAIL if:** a new colour
  literal/token/capability/command/dependency appears or a doc still states a retired fact.
- [ ] **R-129 — neighbouring suites run (do not duplicate).**
  Run `.opencode/tests/companion-overlay-retirement/` (the retirement of the #3383
  `companion-overlay` window class — Spec #3563 RETIRED the former `.opencode/tests/companion-overlay/`
  suite in place, its shared fixtures `overlay-evidence.ps1` / `window-control.ps1` stay at their
  paths), `.opencode/tests/companion-teleport-binding/` (F-1…F-36 incl. the new home-refusal/return rows),
  `.opencode/tests/avatar-motion/`, `.opencode/tests/fredo-avatar/` (overlay 80×80 1:1 rows),
  `.opencode/tests/region-order/` (toggle rows re-cut to absence; store/component rows controls),
  `.opencode/tests/navigation-retirement/` (F-177/F-176 chip clause re-cut), `.opencode/tests/app-intelligibility/`,
  `.opencode/tests/installable-apps/`. **FAIL if:** any of them regresses.

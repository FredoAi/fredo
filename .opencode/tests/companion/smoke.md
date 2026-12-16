# Companion — Smoke

> Standardized boilerplate (from `.opencode/tests/README.md`) adapted to the companion surface.
> Runs on a running Fredo desktop app with the spec branch (`spec/2850`), MCP driver
> `com.fredo.app`. Live policy — capture + console-clean at each step.
>
> **#3232 extension:** the appended rows S-51..S-54 run the CLI scoring harness
> (`fredo companion score`) — no app, webview or MCP driver; the smoke rows above are unchanged.

- [x] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`.
  - **PASS.** `body.theme-classic` → `div#root` with the WindowManager/DesktopBackground/LauncherChrome surfaces (125+ indexed elements).
- [x] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`.
  - **PASS.** Console across the run: only INFO/DEBUG + the pre-existing `motion() is deprecated` WARN (exempt); zero error-level entries in main AND run-cli-terminal.
- [ ] S-3: Companion surface reachable — with the companion toggled on (Settings → Companion), the
      companion renders in the main window as the shared character (`[data-avatar-render]` at the HOME
      seat's **160 × 160** — `#3284` re-cut, see the note below — painted figure, no `<svg>` inside the
      avatar root); the avatar wrapper exposes an
      accessible name describing the click/teleport gestures.
  - **`#3284` re-cut (old text, quoted):** *"`[data-avatar-render]` at 80×100"*. With the companion ON
    at home the seat paints `AVATAR_SEAT.home` — **160 × 160 at 1:1** — so read
    `offsetWidth`/`offsetHeight` = **160 / 160 ±1**. The `80 × 100` pair is now the AWAY/FLOATING
    OVERLAY box only (`fredo-avatar/functional.md` F-AV-39); never score an 80 × 100 seat as a PASS.
  - **#3210 re-point:** the previous probe (`<svg viewBox="0 0 1014 1264">`, crispEdges rects) is
    DELETED — read `[data-avatar-render]`/`[data-avatar-clip]`. The historical PASS below is a record
    of the pre-cut-over render.
  - **PASS (spec/2850 — historical).** Toggled the companion on via Settings → Companion; `.fredo-companion-avatar` rendered the shared `FredoAvatar size="sm"` `<svg viewBox="0 0 1014 1264">` with 58 crispEdges rects + accent fill, wrapper `aria-label="Fredo companion -- idle"` + `title="Click to chat | Double-click to play Tic-Tac-Toe | Ctrl+right-click to teleport"`. NO raster sprite.
- [x] S-4: Telemetry Settings accessible — the gear opens the settings dialog; the Companion nav section renders the visibility toggle + teleport tip (no bubble-color section).
  - **PASS.** The gear opened the settings dialog; the Companion nav section renders "Show Fredo Companion" toggle + the "Hold Ctrl and right-click anywhere to teleport Fredo there." tip — no bubble-color section, no autoWalk control.
- [x] S-5: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/2850/e2e/smoke.jpeg")` succeeds.
  - **PASS.** `tauri_webview_screenshot` (png) captured continuously to `.opencode/tmp/2850/e2e/*.png`.
- [x] S-6: Companion quick path — single-click the avatar → a joke streams into the bubble with the cursor blinking; the avatar shows the talk state; on completion the bubble closes and the avatar returns to idle. Console clean.
  - **PASS.** Single-click → state `talk`, a joke streamed into the 240×120 bubble (cursor `Fredo-cursor-blink` 0.9s 2×14px observed during active streaming), on `llm-done` the talk held ~5s then returned to idle + the bubble closed. Console clean.

## Test-data prerequisites for the full suite

- LLM model (UQFF) + mmproj present and loaded (the companion settings model-gate requires them).
- Run CLI terminal window (`run-cli-terminal`) launchable for the cross-window teleport leg (F-10).
- Dev-mode Vite server (`pnpm dev:ui`, DevAdapter) for the M10 leg.

## #2852 extension — cross-surface sm parity smoke

> **Round 1 (spec/2852 @ 1677eca8) — S-7 PASS.** Launcher + companion both render the shared `FredoAvatar` SVG (`viewBox="0 0 1014 1264"`, crispEdges, 58 rects, accent fill, `aria-hidden`) at `offsetWidth=80`/`offsetHeight=100`; screenshot succeeded; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

> Issue #2852 makes the launcher mascot render at the companion's sm size + idle motion. This
> smoke row confirms both surfaces still render the shared canonical avatar.

- [ ] S-7: Launcher + companion both render the shared character — open the launcher and toggle the
      companion on; each renders ONE `[data-avatar-render]` at `offsetWidth`=**160**/`offsetHeight`=**160**
      (±1 — `#3284` re-cut; the Home seat is 1:1, the `80 × 100` pair below is the away OVERLAY only) with
      a painted figure (`fredo-avatar/smoke.md` S-AV-3/S-AV-4 own the detail rows), and
      `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth
      exceeded`. **#3210 re-point:** the shared SVG/viewBox/58-rect clause is deleted.
      (**#3284** — old text, quoted: *"each renders ONE `[data-avatar-render]` at
      `offsetWidth`=80/`offsetHeight`=100"*. Both rows mount the HOME seat, so both read 160 / 160 ±1.)

## #2853 extension — presence lifecycle smoke

> Issue #2853 adds single-Fredo presence + idle auto-return. Quick paths below; the full
> lifecycle lives in `functional.md` F-21..F-29. Live policy — screenshot + console-clean per step.

- [x] S-8: Companion ON ⇒ exactly one Fredo — toggle the companion on (Settings → Companion); a DOM snapshot/count probe shows `.fredo-companion-avatar` present and the desktop/launcher mascot **not rendered** (absent from the DOM); `tauri_webview_screenshot` succeeds; console clean.
- [x] S-9: Companion OFF ⇒ desktop mascot returns — toggle the companion off; the desktop/launcher mascot is present at its usual place and the companion is absent; screenshot succeeds; console clean.
- [x] S-10: Short idle ⇒ auto-return — with a short configured idle value (e.g. 5 s) and no interaction, the companion hides and the desktop mascot returns with no user action; screenshot before/after succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

### Round 2 (spec/2853 @ 4c9ba542) — smoke results

- **S-8 PASS (live).** Companion ON ⇒ `.fredo-companion-avatar`=1 (80×100), `.fredo-avatar-idle`=0 (mascot absent from the DOM); screenshot succeeded; console clean.
- **S-9 PASS (live).** Companion OFF ⇒ companion=0, `.fredo-avatar-idle`=1 (58 rects) at its usual place; persisted `Fredo_companion_visible`="false"; screenshot succeeded; console clean.
- **S-10 PASS (live).** 5 s timeout, no interaction: companion returned, mascot home; also verified at 20 s (present at t+14.8 s, returned by t+32.1 s); console clean.

## #2854 extension — status-vocabulary smoke

> Issue #2854 adds thinking/happy/playful/joking to the shared avatar on both surfaces.
> Quick paths; the full status matrix lives in `functional.md` F-30..F-41. Live policy —
> screenshot + console-clean per step.

- [ ] S-11: Companion boots + statuses render — with the companion ON, the resting avatar renders; single-click → the avatar shows `thinking` during the wait then `joking` while the joke streams, and returns to rest; `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-12: Both surfaces render the shared character under the new vocabulary — with the companion ON
      exactly one Fredo renders (`.fredo-companion-avatar`, **160 × 160 ±1** at the Home seat, one
      `[data-avatar-render]`); toggle
      it OFF and the desktop mascot (`.fredo-avatar-idle`) renders the same character
      (`[data-avatar-render]`, **160 × 160 ±1**); screenshot succeeds; console clean.
      (**#3210:** the "shared SVG" clause is deleted — both surfaces render the same 3D shell.)
      (**#3284 re-cut — old text, quoted:** *"(`.fredo-companion-avatar`, 80×100 …)"* and
      *"(`[data-avatar-render]`, 80×100)"*. Both mount the HOME seat, which is **160 × 160 at 1:1**
      (`AVATAR_SEAT.home`); `80 × 100` is now the AWAY/FLOATING OVERLAY box only
      (`fredo-avatar/functional.md` F-AV-39). Never score an 80 × 100 seat as a PASS.)
- [ ] S-13: No stuck state after a joke/TicTacToe moment — after a joke completes and after a TicTacToe turn, the avatar returns to its resting state (no lingering `thinking`/`joking`/`happy`); screenshot succeeds; console clean.

### Round 1 (spec/2854 @ 0e52c599) — results

- **S-11 PASS (live).** Companion ON, single-click → `thinking` during the wait then `joking` while the joke streamed, returning to rest; screenshots captured; console clean.
- **S-12 PASS (live).** Companion ON ⇒ exactly one Fredo (`.fredo-companion-avatar` 80×100, shared SVG); OFF ⇒ desktop mascot `.fredo-avatar-idle` (shared SVG, 80×100) renders; screenshots captured; console clean.
- **S-13 PASS (live).** Joke `happy→idle` after 4998 ms and TicTacToe `happy→idle` after 3993 ms — no lingering status; screenshots captured; console clean.

## #2864 extension — Settings chrome/theming smoke

> Issue #2864 audits Settings → Companion + the shared dialog chrome. Quick paths; the full
> matrix lives in `functional.md` F-42..F-48 and `.opencode/tests/settings/functional.md`.
> Live policy — screenshot + console-clean per step.

- [ ] S-14: Settings → Companion renders in dark AND light — the gear opens the dialog; the
      Companion section shows the toggle/help/auto-return/Teleport-tip (or the not-ready
      wizard); a screenshot succeeds; console clean of `Error:`/`Uncaught`/`Maximum update
      depth exceeded`.
- [ ] S-15: Theme/accent switch with Settings open — switch dark↔light and change the accent;
      the dialog chrome + Companion panel re-tint with no stale color; screenshot succeeds;
      console clean.

### #2864 testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

- **S-14 PASS (live).** Companion renders in dark + light (ready controls) and the wizard gate (managed `llama-server` stopped via `stop_llama_server`). Screenshots `tester-dark-ready.png`, `tester-companion-accent.png`, `tester-not-ready-gate-accent.png`.
- **S-15 PASS (live).** dark↔light + `accentPrimary` override with Settings open re-tints the chrome + panel (nav fill, Switch, buttons) with no stale color; console clean.

## #2865 extension — wizard UX visual smoke

> Quick paths for the not-ready wizard visual audit. Live policy — screenshot + console-clean.

- [ ] S-16: Gate renders in both themes — `stop_llama_server` → Settings → Companion shows the
      wizard ONLY (no toggle/tip/auto-return) in dark `classic` AND light `light-default`;
      `tauri_webview_screenshot` succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

- [ ] S-17: Error quick path — force a step failure; the card shows `error` with actionable copy +
      a Retry control, never a raw stack/IPC string; screenshot succeeds; console clean.

- [ ] S-18: Progress quick path — start a download/install; a moving affordance + status text is
      visible (determinate per-file, indeterminate+narration otherwise); screenshot succeeds.

- [ ] S-19: Visual artifacts + gates — BEFORE/AFTER frames exist under DISTINCT `before-*`/`after-*`
      names; `.opencode/tmp/2865/visual-eval-before.md` + `before-after-verdict.md` exist;
      `pnpm --filter @fredo/ui build` exit 0; frozen hooks present.

## #2870 extension — one-Fredo-at-home smoke (supersedes the !companionPresent gate)

> Issue #2870 keeps Fredo AT the centre seat when the companion is enabled (no corner move), renders an
> empty seat when he is away, and greets on the first-ever visible session (`#3287` — not every turn-on). **G-136 supersede:** S-8/S-9/S-12 asserted the
> removed "companion ON ⇒ launcher mascot not rendered" gate (and S-10's "return" wording) — now SUPERSEDED
> by S-20..S-23 below; the historical PASS records above are preserved. Live policy — screenshot +
> console-clean per step.

- [ ] S-20: Companion ON ⇒ Fredo at the centre seat — toggle ON (Settings → Companion); `execute_js` shows the interactive seat entity in the centre slot (role active in place), NO corner `position:fixed` wrapper, and the command-bar `getBoundingClientRect().y` unchanged (≤1 px) vs OFF; `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-21: Companion OFF ⇒ decorative mascot at the seat — toggle OFF; `.fredo-avatar-idle` renders
      ONE `[data-avatar-render]` (**160 × 160 ±1**, painted, on the painted root
      `.fredo-avatar-idle .fredo-avatar`, concentric with the seat slot) at the SAME centre seat and the
      interactive seat
      entity is gone (NOT the placeholder); persisted `Fredo_companion_visible="false"`; screenshot
      succeeds; console clean. (**#3210:** the "58 rects" discriminator is replaced by the render hook.)
      (**#3284 re-cut — old text, quoted:** *"ONE `[data-avatar-render]` (80×100, painted)"*. The OFF
      mascot now paints `AVATAR_SIZE.home` (`size="home"`) — **160 × 160 at 1:1**; `80 × 100` is the
      AWAY/FLOATING OVERLAY box only. Reference `companion/functional.md` F-60 + `launcher/functional.md`
      F-168.)
- [ ] S-22: First-ever-visible-session welcome bubble — reach the first-ever visible session (a fresh profile, or an OFF→ON while `Fredo_companion_welcome_seen` is absent — `CompanionContext.tsx:529-535`); the welcome bubble appears at the seat and auto-hides at ~4 s (same-task capture per G-140); screenshot succeeds; console clean.
- [ ] S-23: Away ⇒ empty seat — Ctrl+right-click in main (recipe a); the centre slot shows the
      **160 × 160** placeholder (`#3284` re-cut — old text, quoted: *"the 80×100 placeholder"*; the
      placeholder fills the same HOME-seat slot the seated companion does — `EmptySeat.tsx` reads
      `AVATAR_HOME_SEAT_CSS`; 80 × 100 is the floating OVERLAY's box) (not Fredo, not a corner Fredo);
      screenshot succeeds; console clean.

## #2871 extension — command-bar chat smoke

- [ ] S-24: Companion ON at the seat; send a message from the launcher command bar → the reply
      streams into the seat `SpeechBubble` with the busy cursor, completes, and returns to rest;
      `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update
      depth exceeded`.
  - **#2871 round 1 (spec/2871 @ e5fa7612) — PARTIAL.** Reply streamed into the seat bubble
    (`data-streaming="true"`, `thinking`→`joking`), screenshot succeeded, console clean. Busy
    clear is delayed to the end of the ~5 s `happy` hold; the error path shows a raw backend
    string + false `happy` (F-71 FAIL).
  - **#2871 round 2 (spec/2871 @ bd168ee) — PASS.** Reply streamed into the seat bubble; the bar
    busy state (`Fredo is replying…` placeholder + chip, `aria-busy`, `readOnly`) cleared at
    `llm-done` (not ~5 s later); the error leg showed the curated generic sentence with no false
    `happy`; console error-level only the `[MCP][BRIDGE]` instrumentation artifact from a tester
    synthetic event (no product error). Screenshots `req1-send-streaming.png`, `req5-completion-cleared.png`.

## #2871 round-2 error-path quick check (S-24b)

- [ ] S-24b: With the companion ON, stop the managed server and point `llama_server_path` at a real
      non-executable file; send from the bar. **Expected:** the bubble shows a readable curated
      sentence, no raw backend string, no `happy`, the bar returns usable. Restore the path + relaunch.
  - **#2871 round 2 (spec/2871 @ bd168ee) — PASS.** See functional F-71 round 2 + launcher F-53;
    screenshot `req6-error-bubble2.png`.

## #2882 extension — companion-state independence quick paths

> Issue #2882 makes Enter's app-open rule independent of the companion and retires the Ctrl+Space
> listening cascade. Quick paths only — the full matrix lives in `functional.md` F-76..F-78 /
> `regression.md` R-39..R-41. **Verification policy: live.**

- [ ] S-25: **Enter opens the app with the companion AWAY and OFF.** With the companion AWAY
      (Ctrl+right-click) and again with it OFF, type `set` into `input[role="searchbox"]` and press
      Enter. **Expected:** the Settings window opens in BOTH states with ZERO Fredo generation —
      Enter's app-open rule does not depend on the companion; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-26: **Ctrl+Space with the companion AWAY starts no capture.** Voice enabled; teleport the
      companion AWAY; press Ctrl+Space. **Expected:** the launcher bar appears with the caret in
      `input[role="searchbox"]`, `stt_status.listening === false`, NO companion listening
      bubble/dot, ZERO `stt_start`; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

## #2883 extension — long-reply growth/scroll + pointer protection smoke

> Issue #2883 makes the companion reply surface grow/scroll and hold still while the reader is on it.
> Quick paths only — the full matrix lives in `functional.md` F-79..F-90 / `regression.md`
> R-42..R-45 and `launcher` S-18/S-19. **Verification policy: live.**

- [ ] S-27: **A long reply grows and scrolls.** Companion ON; send a story-length prompt from the
      bar. **Expected:** `[data-testid="fredo-reply-surface"]` flips to `data-reply-tier="grown"` and
      grows past the base **240×120** while the stream is still arriving (≥3 distinct size/text
      samples), stays inside the window, does NOT overlap `[data-testid="launcher-command-bar"]`, and
      at the shipped minimum **900×600** scrolls `[data-testid="fredo-reply-scroll"]` internally to
      reach the end of the answer; screenshot (ONE frame containing the reply AND the bar) succeeds;
      console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-28: **Pointer over the reply protects it.** With the reply displayed and its dismiss
      countdown running, move the pointer over `[data-testid="fredo-reply-surface"]` and hold ≥2× the
      dismiss period. **Expected:** the reply stays visible the whole time (a countdown that had
      already started is suspended) and only after the pointer leaves does the bound
      **`REPLY_LEAVE_GRACE_MS = 2000 ms`** grace start; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-29: **A short reply is unchanged.** Send `Reply with exactly: Hi there!`. **Expected:**
      `data-reply-tier="base"` at exactly **240×120** (no scrollbar, no needless resize) within
      ±2 px of the BEFORE baseline; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

### #2883 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

## #2886 extension — never-cover-Fredo quick path

> Issue #2886 keeps Fredo fully visible while he speaks (above him or to his sides, never over him).
> Quick path only — the full matrix lives in `functional.md` F-91..F-98 / `regression.md`
> R-46..R-49. **Verification policy: live.**

- [ ] S-30: **A short reply renders with Fredo fully visible.** Companion ON at the home seat; send
      `Reply with exactly: Hi there!` from the bar. **Expected:**
      `[data-testid="fredo-reply-surface"]` renders the reply and
      `intersectionArea(.fredo-companion-avatar, [data-testid="fredo-reply-surface"]) === 0` (both
      rects read in the SAME `execute_js` task) with a visible gap ≥ the bound `S`; Fredo's **160 × 160**
      home-seat footprint is untouched; the command-bar `y` is within ±1 px of the no-reply baseline;
      screenshot (ONE frame containing both the surface and Fredo) succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
  - **`#3284` re-cut (old text, quoted):** *"Fredo's 80×100 footprint is untouched"*. The HOME seat is
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), not the home seat this row sends from.

## #2893 extension — open-app quick paths

> Issue #2893 lets the Companion open an app named in a message. Quick paths only — the full matrix
> lives in `functional.md` F-99..F-105. **Verification policy: live.**

- [ ] S-31: **Companion still chats.** With the companion ready, send `Reply with exactly: Hi there!`.
      **Expected:** the reply streams into `[data-testid="fredo-reply-surface"]`, completes, and the
      companion returns to rest; screenshot succeeds; console clean of `Error:`/`Uncaught`/`Maximum
      update depth exceeded`.
- [ ] S-32: **Open quick path.** Send `open Mission Monitor`. **Expected:** the Mission Monitor window
      opens with no further action and the reply is exactly `Opening Mission Monitor` (perceivable);
      screenshot succeeds; console clean.
- [ ] S-33: **Unknown quick path.** Send `open NotARealApp`. **Expected:** ZERO windows, the reply
      `I couldn't find "NotARealApp"`, companion at rest (no `happy`); screenshot succeeds; console
      clean.

### #2893 testing round 2 (spec/2893 @ 223279d3) — results

- **S-31 PASS.** `Reply with exactly: Hi there!` equivalent leg (`hi`): reply streamed into
  `[data-testid="fredo-reply-surface"]` (`Hi there! How can I help you today?`), companion returned
  to rest, screenshot succeeded, console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- **S-32 PASS.** `open Mission Monitor` → ONE Mission Monitor window (DOM surface count 0→1, dock
  entry present) with no further action; reply EXACTLY `Opening Mission Monitor` (screenshot).
- **S-33 PASS.** `open NotARealApp` → ZERO new windows, reply EXACTLY `I couldn't find "NotARealApp"`,
  companion at rest (avatar `idle`, no `happy`); screenshot succeeded; console clean.

### #2893 testing round 3 (spec/2893 @ cf25127c) — results

- **S-31 PASS (re-confirmed).** Non-app-open message (`hi`) → reply streamed into
  `[data-testid="fredo-reply-surface"]` (`Hello! How can I help you today?`), companion returned to
  rest, screenshot succeeded, console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- **S-32 PASS (re-confirmed).** `open Mission Monitor` → ONE Mission Monitor window (DOM surface count
  0→1, dock entry present) with no further action; reply EXACTLY `Opening Mission Monitor`.
- **S-33 PASS (re-confirmed).** `open NotARealApp` → ZERO new windows, reply EXACTLY
  `I couldn't find "NotARealApp"`, companion at rest (avatar `idle`, no `happy`); screenshot succeeded;
  console clean.

## #2892 extension — send-during-reply quick paths

> Issue #2892 keeps the launcher input editable while Fredo replies and makes a send during a reply
> queue (default) or interrupt. Quick paths only — the full matrix lives in `functional.md`
> F-106..F-115 / `regression.md` R-53..R-57. **Verification policy: live.**

- [ ] S-34: **Reply on screen, input still usable.** Companion ON; send
      `Reply with exactly: Hi there!`; while the reply is on screen click the bar, type `abc`, read
      `readOnly`/`disabled` on the field. **Expected:** the field accepts the click + text with
      `readOnly === false` / `disabled === false`; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-35: **Queue quick path.** Start `Write 400 words about the history of the bicycle.`; while
      streaming send `Reply with exactly: alpha`. **Expected:** the send is accepted, the bar clears,
      `[data-testid="launcher-command-queued"]` shows `Queued — waiting for Fredo…`, and on settle
      `alpha` streams exactly once; screenshot succeeds; console clean.
- [ ] S-36: **Interrupt quick path.** Set disposition `interrupt`; start the long stream; send
      `Reply with exactly: INTERRUPTED`; wait > 6 s. **Expected:** the settled reply is EXACTLY
      `INTERRUPTED` and is not cleared by the superseded generation; screenshot succeeds; console clean.
- [ ] S-37: **Grace setting quick path.** Set the grace to `10000`; hover then leave a displayed reply.
      **Expected:** the reply persists clearly longer than the shipped 2 s default and clears well
      before ~12 s; the value persists after a reload; screenshot succeeds; console clean.

### #2892 testing round 1 — result

- [ ] _(pending — the Tester records the round verdict + per-row evidence here; do not pre-fill)_

## #2917 extension — solid-Fredo + status-vocabulary quick paths

> Issue #2917 fills Fredo's hollow interior and audits/extends the status vocabulary. Quick paths only —
> the full matrix lives in `functional.md` F-116..F-125 / `regression.md` R-58..R-62. **Verification
> policy: live** — screenshot + the dense metric per state; a property-existence check is never a PASS.

- [ ] S-38: **Solid interior in both themes.** Companion ON (and OFF for the decorative mascot); capture
      dark base + `light-default`; sample the head-interior/mouth-void pixels inside the figure.
      **Expected:** the interior resolves to the live accent (no background showing through) in BOTH
      themes; `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update
      depth exceeded`.
- [ ] S-39: **A state renders legibly.** Single-click the avatar → the joke streams.
      **Expected:** `data-avatar-clip="talk"`/`"joking"` during the stream (creature state visible and
      distinguishable from `idle` in the capture); screenshot succeeds; console clean.
      (**#3210:** `#fredo-expression[data-state=talk]` is DELETED — read the applied clip.)
- [ ] S-40: **No stuck state after a moment.** Complete a joke and a TicTacToe turn. **Expected:** the
      avatar returns to `idle` (no lingering `thinking`/`joking`/`happy`), the fill stays intact;
      screenshot succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-41: **Perceptibility quick check + reduced-motion static gate.** Capture a 3-frame filmstrip of
      one new state at 100 ms cadence over 2400 ms and confirm a visible change; confirm the
      reduced-motion rules keep every shape legible (named G-053 blocker for the live flip).
      **Expected:** the dense filmstrip shows a perceptible change; no `opacity:0`/strobe rule; screenshot
      succeeds; console clean.

## #2918 extension — structured-reply quick paths

> Issue #2918 delivers the whole reply as a JSON-Schema-constrained object + a model-declared status.
> Quick paths only — the full matrix lives in `functional.md` F-126..F-133 / `regression.md`
> R-63..R-65. **Verification policy: live** — the real managed `llama-server`, the rendered reply
> surface, and the mandatory F-132 receipt. A static-only PASS is a FALSE PASS.

- [ ] S-42: **Structured reply quick path (no raw JSON).** Companion ON at the seat; send
      `Reply with exactly: Hi there!`. **Expected:** the reply streams into
      `[data-testid="fredo-reply-surface"]` and the settled text is EXACTLY `Hi there!` — never any
      `{`, `}` or `"reply"`/`"status"` fragment at any frame; the wrapper `data-state` is a member of
      `FREDO_AVATAR_STATES`; the companion returns to rest; `tauri_webview_screenshot` succeeds;
      console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-43: **Unknown status heals quick path.** Companion ON; inject `{"reply":"Hello
      there","status":"dancing"}` on `llm-token` then `llm-done` (`tauri_ipc_emit_event`). **Expected:**
      the surface shows exactly `Hello there` (no raw fragment) and the wrapper `data-state` heals to
      the safe default (never `dancing`); the companion returns to rest; screenshot succeeds; console
      clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

## #2922 extension — whole-body solid Fredo quick paths

> **#3210 RETIREMENT:** S-44/S-45/S-46 measure the SVG fill (`#fredo-interior`, the 58-rect mask,
> the `seeThrough`/`leak` oracles) that the 3D cut-over DELETES. **They are RETIRED as executable
> rows — do not run them.** The opaque-body property is true by construction for a 3D mesh; the
> surviving quick paths are `fredo-avatar/smoke.md` (S-AV-3..S-AV-6). The historical text is kept as
> the record of the pre-cut-over fill.

> Issue #2922 extends the additive interior fill from the head to the WHOLE body. Quick paths only —
> the full matrix lives in `functional.md` F-135..F-143 / `regression.md` R-66..R-69; the metric
> definition is in the companion functional `#2922 extension` block. **Verification policy: live** —
> a property-existence check is never a PASS.

- [ ] S-44: **Solid body in both themes.** Companion ON at the seat; freeze motion
      (`document.getAnimations().forEach(a => { a.currentTime = 0; a.pause(); })`); capture dark base
      + `light-default` and evaluate the BINDING `seeThrough` metric over the mask `M`
      (`union(58 base rects) ∪ union(17 interior bands)`, eroded `E = 2 rendered px`) — frame **A**
      (as rendered, backdrop `B0`) vs frame **D** (the same DOM with a solid probe `B1` inserted
      BEHIND the figure in the same stacking context; `B1` = `#ffffff` on dark presets, `#000000` on
      `light-default`), `T = 8`. **Expected:** `seeThroughCount == 0` (no backdrop shows through the
      body: bow tie, arms, buttons, legs, feet) in BOTH themes — the residual is zero, not a
      property check; `tauri_webview_screenshot` succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-45: **A state renders legibly over the solid body.** Single-click the avatar → the joke streams
      (`thinking` → `joking` → `happy`). **Expected:** the expression overlay renders ON TOP of the
      filled body and is distinguishable from `idle`; the body stays solid across the states;
      screenshot succeeds; console clean.
- [ ] S-46: **No leak + no stuck state.** Ctrl+right-click (teleport-out → in → idle) and drive
      `open NotARealApp` (`error`). **Expected:** `leakCount == 0` — frames A + C (`T = 8`) over the
      UI/UX-bound negative-space boxes `N`, inset per box by the binding non-uniform tuck rule
      `inset = min(6, floor(w/4), floor(h/4))` (every box 6 except the bow-tie notch 2) — so the
      inter-leg gap and shoulder notches stay background (no fill leak), the avatar returns to `idle`
      (no lingering `error`/`joking`), the body stays solid; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

## #3099 extension — the three-static-skill offer quick paths

> Spec #3099 generated each application's companion skill from its published TypeScript command
> surface. **Spec #3152 deleted that path**: the offer is exactly the three static skills
> `open_app` / `close_app` / `doom_mode` from the zero-argument `companion_skill_registry()`
> (`applications/llm_server/status.rs:691`), and no application contributes a skill. Quick paths only
> — the full matrix lives in `functional.md` F-144..F-163 / `regression.md` R-70..R-75.
> **Verification policy: live.** Each live row states PATH-A (a real in-process turn) or FALLBACK-F
> (`tauri_ipc_emit_event` on `llm-skill-call`) with the literal disclosure `model-turn not exercised`.

- [ ] S-47: **The companion still chats and still opens apps.** With the companion ON at the seat,
      send `Reply with exactly: Hi there!`, then `open Mission Monitor`. **Expected:** the reply streams
      into `[data-testid="fredo-reply-surface"]` and settles; one Mission Monitor window opens with the
      reply EXACTLY `Opening Mission Monitor`; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-48: **The offer is the three static skills — a per-application skill is NOT offered.** With the
      companion ON, capture the turn's offered `tools` (PATH-A) — or (FALLBACK-F) emit
      `{skill:"open_app",arguments:{app:"Mission Monitor"}}` and record `model-turn not exercised`.
      **Expected:** the offer is exactly `open_app`, `close_app`, `doom_mode` in that order and no
      application-named skill is present; there is no `wireframe` skill to select and therefore no
      `wireframe.companion.draftApp` turn; the `open_app` leg opens one Mission Monitor window and the
      reply is EXACTLY `Opening Mission Monitor`; screenshot succeeds; console clean.
- [ ] S-49: **No action list is composed.** Emit
      `{skill:"wireframe",arguments:{action:"listActions"}}`. **Expected:** the `wireframe` skill is not
      offered and `listActions` is not one of the three static skills, so NO `Wireframe actions: …`
      reply is produced; ZERO windows open and nothing changes; screenshot succeeds; console clean.
- [ ] S-50: **Honest rejection quick path.** Emit
      `{skill:"wireframe",arguments:{action:"wireframe.qa.unknown.<nonce>",arguments:{}}}`. **Expected:**
      ZERO windows open, NO `app-command-intent` is emitted (the relay does not exist), and nothing
      claims an action was performed; screenshot succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

---

## #3232 extension — scoring-harness quick paths

> Quick paths for #3232 (`fredo companion score`). These run the CLI harness — **no app, no webview,
> no MCP driver** (the `fredo companion probe` shape). **Verification policy: live.** Two-state
> honesty: with the models RESOLVED (the documented default; `FREDO_COMPANION_MODELS_DIR` unset)
> S-51/S-52/S-54 run the scored path; with models absent they run the S-53 skip path.

- [ ] S-51: **The harness runs end-to-end on the current tip.** `fredo companion score` (models
      resolved) exits `0` or `1` and prints a per-fixture report (a pass/fail line per fixture + a
      total); stderr carries no unhandled error / panic. (With models absent, the run is S-53 instead.)
- [ ] S-52: **The read-back returns the just-written rows.** After the run process EXITS, a separate
      `telemetry_spans` query for `event_type='companion.score'` returns one row per fixture with the
      expected fields; disclose the resolved port/manifest.
- [ ] S-53: **The skip path is honest.** `FREDO_COMPANION_MODELS_DIR=<empty scratch dir>` ⇒ exit `3`,
      `status:"skipped"`, the missing-file list, the lever `FREDO_COMPANION_MODELS_DIR`, and NO
      pass/fail total.
- [ ] S-54: **Build gates + docs.** `cargo check --locked` + `cargo clippy --locked -- -D warnings`
      are clean (zero warnings, no new `#[allow]`); `docs/CLI_GUIDE.md` documents
      `fredo companion score` (flags, exit codes, the read-back).


> Quick paths for spec **#3235**. These run the CLI harness — **no app, no webview, no MCP
> driver** (the `fredo companion probe` shape). **Verification policy: live.**
> Appended rows **S-55..S-58**; `S-1..S-54` are untouched and must survive the merge.
>
> **Executor:** the score/probe runs are the **developer's** (only role that can build and drive
> `run-exitcode.ps1`); the reads are the **tester's**.

- [ ] S-55: **The A/B's plumbing still works end-to-end.** In a scratch arm tree (one depth edit
      applied, uncommitted), build via `cargo-isolated.ps1` and run
      `fredo companion score --pg-port <n> --report .opencode/tests/companion/mtp-ab/arm-d4-q4/repeat-1.json`;
      revert with `git restore --source=HEAD -- apps/tauri/src-tauri/src/applications/llm_server/engine/mtp.rs`.
      **Expected:** exit `0` or `1`; the report file parses with `total:6`; the run's stdout detail
      carries `persisted 6 record(s)`; `git status --porcelain` for `mtp.rs` is EMPTY after the
      revert. **No app process, no webview, no MCP driver is involved.**
- [ ] S-56: **The probe answers on both drafters.** Run `fredo companion probe` once with the Q4_0
      manifest (HEAD) and once with the Q8_0 arm built. **Expected:** each prints ONE JSON object
      with `success:true`, `backend` set, and a non-empty `devices[]`; the Q8_0 build's `modelId`
      is unchanged (the TARGET model did not move — only the drafter did).
- [ ] S-57: **The reducer is executable and refuses a bad arm set.**
      `powershell -File .opencode/tests/companion/mtp-ab.ps1` over a scratch dir holding four of
      the five arms. **Expected:** exits NON-ZERO naming the missing arm; over the complete
      committed set it exits `0` and prints the shipped arm + rule id.
- [ ] S-58: **The build gates are clean after the A/B's edits.**
      `cargo check --locked` + `cargo clippy --locked -- -D warnings`; and, if the UI roster moved,
      `pnpm --filter @fredo/ui build`. **Expected:** zero warnings, zero new `#[allow(...)]`, and
      the `mtp`-related test group green
      (`cargo test --locked mtp_tests` — the named `the_*`/`a_*` pins quoted in the functional
      rows).

## #3236 extension — flash-attention quick paths

- [ ] S-59: **The engine still boots and the status still answers.** `[APP]` with the models
      resolved, start the engine (`llama_server_backend` = `auto`) and read
      `get_llama_server_status`. **Expected:** `running: true`, `healthy: true`,
      `starting: false`, `backend` is `gpu`/`integratedGpu`, and `flashAttention` is PRESENT and
      equal to the mapping of `COMPANION_FLASH_ATTENTION` (grep the constant — never compare
      against the string literal). No `lastErrorCode` key. Console error-level empty.
      **A status claiming an attention mode with no context loaded (key present while
      `starting: true` or after a stop) is a finding.**
      **Note:** this is the CONSTRUCTED value, not a backend echo — it is a smoke of the wire, not
      a proof the backend honoured the request.

- [ ] S-60: **A text turn and a media turn still produce content.** `[APP]` send
      `Reply with exactly: Hi there!` (text), then one TicTacToe move (media). **Expected:** the
      text reply settles NON-EMPTY and exactly `Hi there!`; Fredo's `O` lands in a legal empty
      cell; no empty turn, no stuck loading placeholder; console error-level empty.
      **An empty turn that "completed" is a FAIL** — this row exists because a broken engine
      returns empty content and still reports a completed turn.

- [ ] S-61: **The scoring harness still runs end-to-end on this tip.** `[CLI]`
      `fredo companion score --report .opencode/tmp/3236/proof/smoke-run.json` via
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "..."`. **Expected:** exit `0`
      or `1` (never `2`/`3` with the models resolved), ONE JSON object on stdout carrying
      `status:"scored"`, `total: 6`, per-fixture `passed`, and the per-fixture counter fields
      `promptTokens` / `completionTokens` / `prefillMicros` / `decodeMicros`; the six fixture ids
      are `text-chat`, `skill-open-app`, `schema-doom-plan`, `vision-screen-text`,
      `vision-dense-text`, `audio-clip`; stderr carries no unhandled error or panic.
      **With the models absent this is the S-53 skip path instead (exit `3`, no total) — record
      which path ran; never report a skip as a scored run.**


# Companion — Smoke (APPEND block for #3238 — sampler chain order spike)

> **Delivery:** APPENDED to `.opencode/tests/companion/smoke.md` after S-61 (sibling promotions since
> the plan was authored extended the file from S-54 to S-61; the re-cut rows start at S-62). These are the spike's
> quick paths. **No app, no webview, no MCP driver** — the `fredo companion score` CLI shape
> (the #3232 S-51..S-54 precedent). **Verification policy: live** for the run rows; the build-gate
> row is a static/source leg. With models resolved the scored path runs; with models absent the run
> is the S-53 skip path and NOT a scored row (never a PASS for AC1).

- [ ] S-62: **The pin suite is green on the unchanged tip.** `cargo test --locked` (from
      `apps/tauri/src-tauri/`) reports PASS for
      `the_built_truncator_chain_is_the_declared_order` and
      `the_sampler_chain_order_matches_the_retired_server`, plus
      `defaults_match_the_retired_launch_config`. Quote the three test result lines (not a summary
      count). A `models_or_skip`-style early return is NOT a pass (G-435) — these three pins are
      model-free and must genuinely execute.
- [ ] S-63: **One harness run produces a report AND spans.** `fredo companion score
      --report .opencode/tmp/3238/ab/smoke.json --pg-port <resolved>` on the tested tip: the report
      JSON exists, carries `total: 6`, and a separate `telemetry_spans` query for
      `event_type='companion.score'` returns ≥ 6 rows for that run. Exit code recorded, and its
      value is NOT the verdict (D-7).
- [ ] S-64: **The values echo is visible in the run.** stderr (and the report's `detail`) carry
      `temp=1.0 top_p=0.95 top_k=64 ctx=131072`. If the echo is absent, AC2's "asserted in the run"
      is a source-only claim and the smoke path fails.
- [ ] S-65: **The record exists and states a verdict.** `.opencode/tests/companion/sampler-order-spike.md`
      is committed (not under `.opencode/tmp/`), and its decision line is either "the default stays"
      or "the reordered chain ships" — never blank, never "to be decided".

## #3237 extension — quantized-KV spike quick paths

> Quick paths only — the full matrix lives in `functional.md` F-249..F-272 and
> `regression.md` R-100..R-106. These run the **CLI harness** and the Rust test binary; they need no
> running Fredo desktop app. **Models absent is a named blocker** (exit `3`), never a PASS and never
> a product FAIL.

- [ ] S-66: **The shipped default still runs green with the lever unset.** With
      `FREDO_COMPANION_TEST_KV_CACHE` **unset** (verify the variable is genuinely absent, then repeat
      with it set to an EMPTY string — `None` and `Some("")` must behave identically), run
      `powershell -NoProfile -File .opencode/scripts/run-exitcode.ps1 -Command "fredo companion score --report .opencode/tmp/3237/arm-f16.json"`
      and read the printed JSON.
  **Expected:** `EXITCODE=0`; `status: "scored"`; `total == 7`; `failed == 0`; `regressions == []`;
      the report names seven fixture records including `long-prompt-recall`; `arm-f16.json` exists and
      holds the same object. (With models absent the run is S-68 instead.)
  **FAIL if:** exit `1`, a non-empty `regressions`, `total != 7`, `long-prompt-recall` missing from the
    report, or the empty-string repeat behaving differently from the absent variable.
  **Mutation that MUST redden it:** make `kv_cache_types()` default to `(Q8_0, Q8_0)` when the variable
    is absent → the "shipped default" run is a quantized run and the row's premise is false.
  - **Edge:** `run-exitcode.ps1` is required because the sandbox cannot chain a follow-up
    `$LASTEXITCODE` read; the printed `EXITCODE=` line is the assertion.
  - **Edge:** this is ALSO the arm that F-268 regenerates the baseline from — do not overwrite
    `.opencode/tests/companion/score-baseline.json` from a candidate arm.

- [ ] S-67: **The probe builds three contexts and reports a typed outcome per candidate.** Run the
      probe's own test target and record its **resolved** test name beside the output (ST-1 authors it
      in `engine/kv_cache_spike.rs`; a name this row invented would be a G-419 defect, so the row binds
      the OUTPUT, not the test id): `cargo test --locked --lib kv_cache -- --nocapture` from
      `apps/tauri/src-tauri/`, and read the machine-readable probe output it prints.
  **Expected:** three entries (one per candidate `f16`/`q8_0`/`q4_0`), each carrying an outcome
      (`Ok` or a typed error), and for `Ok` a per-buffer-type `context` byte total; `f16` is `Ok` on
      any host where `fredo companion score` also starts the engine; the executed test count is
      NON-ZERO (a filter that selects nothing exits 0 and proves nothing — G-435).
  **FAIL if:** the filter selects zero tests; fewer than three entries; `f16` not `Ok` while
      `fredo companion score` runs (the control must succeed whenever the engine can start); or a
      `context` figure is missing for an `Ok` arm.
  **Mutation that MUST redden it:** have the probe report only the `f16` arm → two entries.
  - **Edge:** if `f16` is NOT `Ok` the environment cannot start the engine at all — record
    BLOCKED-environment with `fredo companion probe`'s own detail; do not evaluate anything downstream.

- [ ] S-68: **The skip path is honest when models are absent** (unchanged from `S-53`, re-asserted
      because every row above depends on it). Point `FREDO_COMPANION_MODELS_DIR` at an EMPTY scratch
      directory ⇒ exit `3`, `status: "skipped"`, a non-empty `missingFiles` list naming the lever, and
      **NO** `total`/`passed`/`failed` field.
  **Expected:** exactly that, with the lever named in the report.
  **FAIL if:** a scored report is produced, or a total appears on the skip shape.
  **Mutation that MUST redden it:** make the missing-models check fall through to the scored path → a
    scored report with a total appears.
  - **Edge:** the skip must win over every later precondition — a store error must never turn a skip
    into a usage failure (test it by ALSO passing a refused `--pg-port`: the skip must still win).

- [ ] S-69: **Build + suite gates.** `cargo check --locked`, `cargo clippy --locked -- -D warnings`,
      `cargo test` (the new pins must execute, not skip), and `pnpm --filter @fredo/ui build`.
  **Expected:** zero warnings, no new `#[allow(...)]`, the new unit pins report a non-zero executed
      count, and the UI build exits `0` with zero TypeScript errors.
  **FAIL if:** any warning, any new `#[allow]`, a zero executed count on a new pin, or a TS error.
  **Mutation that MUST redden it:** add `#[allow(dead_code)]` on the new probe module, or gate a new pin
      behind the models lever so it early-returns without the pinned GGUFs (G-435).
  - **Edge:** the pre-existing `motion() is deprecated` WARN and the chunk-size WARN are exempt (they
    are not errors and predate this spec). A gated pin that early-returns on absent models proves
    nothing (G-435) — the pure-rule pins must be ungated.

- [ ] S-70: **The lever is inert when blank/junk.** With `FREDO_COMPANION_TEST_KV_CACHE` set to a blank
      string and again to `garbage`, run `fredo companion score` and read the report.
  **Expected:** both runs behave exactly like the unset run (exit `0`, `total == 7`, `failed == 0`) —
      the pure rule maps both to `(F16, F16)`.
  **FAIL if:** either value produces a quantized arm (a changed verdict set, or an error), which would
      mean an unknown value silently selected a cache.
  **Mutation that MUST redden it:** make `kv_cache_types_with` fall through to `(Q8_0, Q8_0)` on a junk
      value → the junk run's verdicts/memory readout differ from the unset run.
  - **Edge:** a blank value and an unset variable are the SAME to the pure rule (`None` vs `Some("")`),
    so the row must show both, not one.

---

# Companion — Smoke (APPEND block for #3281 — the measured baseline, the lever, the plain path)

> **Delivery:** APPENDED to `.opencode/tests/companion/smoke.md` after **S-70**. These are the measurement
> slice's quick paths — **no app, no webview, no MCP driver** (the `fredo companion probe`/`score` CLI
> shape, the #3232 S-51..S-54 precedent). **Verification policy: live.**
> Full matrix: `functional.md` F-273..F-305 / `regression.md` R-107..R-114.
> **Models absent** is the S-53 skip path (exit `3`) — never a PASS and never a product FAIL.

- [ ] S-71: **The lever moves and the status tells the truth.** `powershell -File
      .opencode/tests/companion/check-engine-levers.ps1 -Levers` and `-InertUnset`.
      **Expected:** unset ⇒ `leverSource: []` and the five axes at the compiled defaults (post-bake:
      `decodePath=plain`, `draftDepth=2`, `mmap=off`, `ubatch=2048`, `gpuLayers=modelLayers` — F-281 carries
      the pre/post-bake map); each set axis ⇒ `requested == effective`, `applied: true`, `leverSource` naming
      exactly that variable, and **the requested value DIFFERS from the unset reading** (a case at the default
      value proves nothing — G-520); the `fredo` binary's path + `LastWriteTimeUtc` identical before/after (no
      rebuild); `_GPU_LAYERS=65535` ⇒ `effective.gpuLayers == modelLayers` with `applied: false` and a
      `notApplied` reason.
      **FAIL if:** any axis reports `requested` as effective; any run rebuilds the binary; a clamp reports
      `applied: true`; a `-Levers` case requests a value that is already the default.
- [ ] S-72: **A malformed lever refuses the start.** `check-engine-levers.ps1 -Malformed`.
      **Expected:** every bad value (`speculative2`, `0`, `5`, `maybe`, `abc`, `16`, `0`, `-1`) ⇒ the engine
      does not start, wire code `engineConfigInvalid`, the detail names the variable AND the domain,
      `total: 0`, no fixture scored, exit code recorded; a **present-but-empty / whitespace-only** value
      (`VAR=` / `VAR=   `) refuses the same way for all five variables, while the SAME variable REMOVED starts
      with `leverSource: []`; the default path + `_DRAFT_DEPTH=abc` still refuses.
      **FAIL if:** any value starts the engine or scores a fixture; an empty/whitespace value is read as unset.
- [ ] S-73: **The plain path scores, and drafts nothing.** `check-engine-levers.ps1 -PlainPath`.
      **Expected:** with **NO lever set** (post-bake the default IS plain) ⇒ `status:"scored"`, `total: 7`,
      `failed: 0`, `ΣmtpDraftsProposed == 0`, `leverSource: []`, `decodeTokPerSec > 0`; the control run sets
      `_DECODE_PATH=speculative` (the non-default direction) and must show `ΣmtpDraftsProposed > 0`.
      **FAIL if:** the default run drafts; the control also reports zero.
- [ ] S-74: **The record regenerates byte-identically and names a winner.** Re-run
      `reduce-engine-baseline.ps1 -RuleCommit <40-hex sha of the commit that introduced CG-1>`;
      `Get-FileHash` before/after. The parameter is REQUIRED — a bare re-run is REFUSED (exit 2) and
      writes nothing, so it can never stand in for this row.
      **Expected:** identical hashes; the printed `WINNER: <rung> (<median> tok/s, min/max)` line matches
      `engine-baseline.json`'s `decision.winner`; the record carries `schemaVersion: 2`, `issue: 3281`
      (unchanged — the record is #3281's single artifact and #3282 is attributed additively in
      `provenance.extendedBy[]`), `provenance.repeatCount: 3`.
      **FAIL if:** the hashes differ; the winner line and the record disagree; the re-run is invoked
      without `-RuleCommit` (the "identical" hash would then be the untouched file, not a regenerated one).
- [ ] S-75: **The confirmation run is lever-free and refuses a levered environment.**
      `confirm-shipped-config.ps1 -RuleCommit <40-hex sha of the CG-1 commit>` once clean, once with
      `FREDO_COMPANION_TEST_UBATCH=1024` exported. Its step 5 re-runs `reduce-engine-baseline.ps1` as a
      child, and that reducer REFUSES to evaluate the gate without `-RuleCommit`; the confirmation script
      only FORWARDS the value when it is supplied (never defaults it), so a bare invocation fails inside
      the reducer's own `REFUSED:` line naming `-RuleCommit`, not in the caller.
      **Expected:** leg 1 ⇒ `leverSource` empty, `effective` identical to the winner's configuration, the
      confirmation block written, and the child's `REDUCER WINNER:` line printed; leg 2 ⇒ REFUSED, naming
      the ambient variable, nothing written, and the reducer is never reached.
      **FAIL if:** a levered run is folded into `shippedDefault`; leg 1 cannot complete because the child
      reducer refused (that is a missing `-RuleCommit`, never a passing fold).
- [ ] S-76: **Gates + the harness.** `cargo check --locked`, `cargo clippy --locked -- -D warnings`,
      `powershell -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** zero warnings, no new `#[allow]`, harness total ≥ **316** with `0 failed`.
      **FAIL if:** a warning, a suppression, or a total below 316.

---

# Companion — Smoke (APPEND block for #3282 — the comparison gate's quick paths)

> **Delivery:** APPENDED to `.opencode/tests/companion/smoke.md` after **S-76**. These are the measurement
> slice's quick paths — **no app, no webview, no MCP driver** except S-79's single isolated-env boot.
> **Verification policy: live.**
> Full matrix: `functional.md` F-306..F-322 / `regression.md` R-115..R-116.
> **Models absent** is F-315's precondition path (probe exit `1` `modelMissing`, score exit `3`) — never a
> PASS and never a product FAIL.
> **Host safety:** one staging run, `-Repeats 3`, no ladder, no CUDA compile, no build; S-79 runs AFTER the
> arm run has exited, never concurrently.

- [ ] S-77: **The assets are pinned, and the gate refuses without its rule commit.** Read
      `.opencode/tests/companion/reference-assets.json`; then `powershell -File
      .opencode/tests/companion/reduce-engine-baseline.ps1` once with NO `-RuleCommit`, once with
      `-RuleCommit abc`, and once with the real 40-hex sha; `Get-FileHash engine-baseline.json` around each.
      **Expected:** the table carries exactly 3 `assets[]` — `llama-b10689-bin-win-cuda-12.4-x64.zip`
      250542232 / `1c98e0c4…38cf0`, `cudart-llama-bin-win-cuda-12.4-x64.zip` 391443627 / `8c79a9b2…e1d6`,
      `llama-b10689-bin-win-vulkan-x64.zip` 34905903 / `3da600ff…1c6` — with `role` only `server`/`runtime`;
      both bad invocations print `REFUSED:` naming `-RuleCommit`, exit non-zero, and leave the record's hash
      UNCHANGED; the real run reproduces the record byte-identically.
      **FAIL if:** a pin's bytes or sha256 differs from the table above; a gate is evaluated with no
      `-RuleCommit`; a refusal writes to the record; the re-run moves the hash.
- [ ] S-78: **The gate block is DERIVED, not stamped.** Read `decision.cudaGate`; recompute the median
      ratio and both arms' validity from `arms[].spread.decodeTokPerSec.median` +
      `runtimes[].backendObserved`; re-run the reducer and `Get-FileHash` before/after.
      **Expected:** every key is present (`rule`, `threshold`, `ruleCommit`, `ruleStatement`, `validity`,
      `observed`, `verdict`, `statement`) with `rule: "CG-1"` and `threshold: 1.10`; `verdict` is one of
      `open`/`cancel`/`blocked` AND is the one CG-1's own inputs select; `observed.*` is ALL null iff
      `validity.armsValid` is false; exactly one of F-309/F-310/F-311 is scored and the other two are
      recorded `N/A — decision.cudaGate.verdict = "<x>"`; `provenance.extendedBy[]` carries one entry whose
      `issue` is `3282` with `ruleCommit` equal to `decision.cudaGate.ruleCommit`; `provenance.testedCommit`
      equals `arms-run.json.testedCommit` (the ARMS run — not the ladder's) while
      `provenance.ladderTestedCommit` is retained and equals `measured-at.json.measuredTip`; hashes
      identical.
      **FAIL if:** a key is missing; the verdict disagrees with its own inputs; a blocked arm carries a
      number; the two `ruleCommit` copies differ; the re-run moves the hash; the headline `testedCommit`
      EQUALS `ladderTestedCommit` (one stamp covering both — the borrowed-provenance defect).
- [ ] S-79: **The engine answers on Vulkan0, and the store proves the run.** One serialized step:
      `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3282 -EnvId spec3282 -EnvSlot <free n>
      -RequireIsolation`; resolve the store port with the telemetry-query skill; `fredo companion score
      --pg-port <resolved>`; `fredo companion probe`; then `SELECT span_id, start_time_ns, attributes_json
      FROM telemetry_spans WHERE event_type = 'companion.score'`.
      **Expected:** the probe prints `success: true` with `devices[]` naming `Vulkan0` (`backend:"gpu"` is
      reported and is NEVER the discriminator) and `gpuLayers > 0`; the score run prints
      `persisted <N> record(s)` with N equal to the fixture count; the query returns a NON-ZERO row set with
      span ids and timestamps, kept VERBATIM in `## Tests Runs`; `payload-manifest.json` `core` still carries
      no CUDA module (a read-only bound — never build a release installer for this row).
      **FAIL if:** `devices[]` has no `Vulkan0`; zero span rows; a `persistence skipped (no store endpoint)`
      run is cited as having spans; the port was guessed or read as `0` with no re-resolve.

---

## #3285 extension — composer command-card quick paths

- [ ] S-80 (#3465 re-cut): **The teleported composer renders as the CLEAN input surface.** With Fredo
  away in an allowed window (`app-wireframe`, Ctrl+right-click inside it) and the composer open,
  `tauri_webview_dom_snapshot`/`execute_js` shows the card root
  `[data-testid="fredo-companion-composer"]` carrying `data-composer-placement="below"`/
  `data-composer-clearance ≥ 14`/`data-composer-box="400x64"` and ONLY the input row (textarea, Send,
  Close) + the conditional ticker; NO target chip, bound badge, region control or context row exists
  in the card (#3465 — the pre-#3465 "3-band command card with the target chip in a CONTEXT row" is
  retired); `tauri_webview_screenshot` succeeds; console clean of `Error:`/`Uncaught`/`Maximum update
  depth exceeded`.
- [ ] S-81 (#3465 re-cut): **The input row is roomy and the only row.** The textarea `…-input` measures
  `offsetWidth ≥ 326` / `offsetHeight ≥ 56` (border-accounted floor: `COMPOSER_W` 400 − **2·1 px border**
  − 2·`COMPOSER_PAD`(4) − 2·28 px controls − 2·`COMPOSER_ROW_GAP`(4) = 326); the input row's children
  are textarea + `…-submit` + `…-dismiss` only; the resting card height is 64 px (92 with ticker), not
  the retired 92-px context-row height.
- [ ] S-82: **The order row + capture hook survive.** With an order active the ticker renders in its own
  row; `data-order-capture` is present on the root at rest; screenshot succeeds; console clean.

## #3462 extension — Tic-Tac-Toe quick paths

> Quick paths for spec #3462 (Tic-Tac-Toe gameplay reliability). Full matrix:
> `functional.md` F-340..F-364 / `regression.md` R-121..R-124 / `exploratory.md` E-124..E-127.
> **Verification policy: live.** Row-id range reserved at tip `07e4aa72` (PROVISIONAL per G-549).

- [ ] S-83: **The game opens cleanly.** Companion ON; double-click `.fredo-companion-avatar`; read
  `[data-testid="fredo-game-bubble"]`, the status text and the 9 cells. **Expected:** status
  `Your turn (X)`; 9 cells 56×56 in a 174 px grid; the bubble 208×268; `tauri_webview_screenshot`
  succeeds; console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.

- [ ] S-84: **One turn completes with a legal O.** Click cell 0 as X; sample the status/cells until
  the companion turn settles. **Expected:** X at cell 0; exactly one O on an empty cell; status
  returns to `Your turn (X)`; an empty-cell click places a second X; console clean. Any no-O /
  `Companion's turn (O)` dead-end is a finding.

- [ ] S-85: **A full game reaches an outcome and `Play again` resets it.** Play one game to a
  terminal outcome (or drive the deterministic seam in the unit suite); read the status + `Play again`;
  activate it. **Expected:** the outcome text matches the tree literals (`You win! 🎉` /
  `Companion wins!` / `It's a draw!`); `Play again` offered; activating it clears all 9 cells, sets
  `Your turn (X)`, and removes the button.

- [ ] S-86: **Targeted + full gates.** `pnpm --filter @fredo/ui exec vitest run
  src/shared/components/companion/features/tictactoe/__tests__/TicTacToe.gameplay.test.tsx`;
  `pnpm --filter @fredo/ui exec vitest run
  src/shared/components/companion/__tests__/FredoCompanion.devMode.test.tsx`; `pnpm --filter @fredo/ui build`.
  **Expected:** the new deterministic suite's rows (occupied / out-of-range / malformed / capture-fail
  / model-fail / outcomes / `Play again`) execute and pass (non-zero executed count — a filter that
  selects nothing is a FAIL, G-435); the devMode TicTacToe pins pass; zero TS errors.

### #3462 testing round 1 (spec/3462 @ 1eafcc03) — results (gates, recorded before the live capture)

- **S-86 PASS.** TD-1 suite `TicTacToe.gameplay.test.tsx` → 33 passed (33), non-zero executed
  count; `FredoCompanion.devMode.test.tsx` → 5 passed (5) (its two TicTacToe cases green);
  `pnpm --filter @fredo/ui build` exit 0, zero TS errors.
- **S-83 / S-84 / S-85 (live)** are captured after this suite commit and recorded in the round's
  `## Tests Runs` comment.

## #3465 extension — apps-only teleport + Calm Column teleported companion quick paths

> Quick paths for Spec #3465. Full matrix: `functional.md` F-365…F-396 / `regression.md`
> R-125…R-129; plan QA Plan rows Q-1…Q-28. Row ids **S-87…S-91 PROVISIONAL** at planning tip
> `4eaabe55` (G-549). **Verification policy: live** — the attached screenshot + `telemetry_spans`
> receipt (F-385) is mandatory.

- [ ] S-87: **Home is not a teleport destination.** With Fredo at home in `main`, Ctrl+right-click in
  `main` (over an app frame and over empty space); also emit `companion-teleport {toWindow:'main', x,
  y}`. **Expected:** nothing happens — no event emitted, Fredo stays at the home seat (160×160, no
  teleport animation, no away mount/overlay), `companion_binding_get` unchanged; console clean. Then
  Ctrl+right-click inside `app-wireframe` → Fredo arrives and binds `{wireframe, app-wireframe}`
  (non-vacuity control).
- [ ] S-88: **The clean away composer.** With Fredo away in `app-wireframe`, open the composer; read
  the root's testid set, attributes and text. **Expected:** textarea + Send + Close (+ ticker when an
  order is in flight) only; no `for <App>`/`bound to <App>`/`Point at an area` text/control; no
  `data-region-*`; `data-composer-box="400x64"`; screenshot succeeds; console clean.
- [ ] S-89: **Stacked layout + matching avatar ratio.** With a reply displayed and the composer open,
  read the rects of `.fredo-companion-avatar`, `[data-testid="fredo-reply-surface"]` and
  `[data-testid="fredo-companion-composer"]` in one `execute_js` task; read the home avatar rect in
  `main`. **Expected:** reply ABOVE the avatar, composer BELOW (`data-composer-placement="below"`,
  clearance ≥ 14), zero overlap with the avatar's resting rect at the default and 900×600 window; away
  avatar 80×80 (ratio 1.0) = home 160×160 (ratio 1.0); screenshot succeeds.
- [ ] S-90: **Slower teleport motion + reduced-motion rule.** Drive an allowed teleport; read
  `TELEPORT_OUT_MS`/`TELEPORT_IN_MS` (800) and the loaded CSSOM reduce block; capture mid-flight
  frames (~400 ms into out and in). **Expected:** out/in span ≈800 ms (+50 ms settle preserved); the
  reduce rule degrades teleport to an 800 ms opacity crossfade + still renderer frame; the mid-flight
  frames show the in-flight state (screenshots attached to the verdict).
- [ ] S-91: **The pinned Calm Column shape + live receipt.** Judge the rendered away companion against
  `Calm Column` (card `bg.surface`, `md` radius, `dialog` shadow token, 4 px pad/gap, 13/18 body + 11
  muted ticker, no heading band) in light AND dark; run the `telemetry_spans` query and attach the
  in-flight frames + layout + ratio + absent-controls receipts. **Expected:** the pinned direction is
  observable on the rendered surface; the live receipt exists; console clean.

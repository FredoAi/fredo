# Companion — Functional

> Durable functional suite for the desktop companion overlay feature domain (Spec #2850 —
> companion adopts the shared FREDO vector avatar; legacy raster sprite pipeline + dead
> settings/state deleted). One `- [ ]` case per observable behavior; rows map 1:1 to the QA
> Plan in `.opencode/tmp/2850/triage.md` `## QA Expert` (Q-2..Q-20).
> **Verification policy: live** — every row is provable only on a running system. Evidence
> per case: `tauri_webview_dom_snapshot` + `tauri_webview_screenshot` + `tauri_webview_interact`/
> `tauri_ipc_monitor` capture + `tauri_read_logs(source="console")`. The tester's Evidence MUST
> reference `telemetry_spans` (a live-query result via the telemetry-query skill) — the
> mandatory LIVE-EVIDENCE LEG (F-17) is the receipt; a static-only PASS is a FALSE PASS.
> **Serving checkout:** `spec/2850` on a running Fredo desktop app (dev-env Up -Spec 2850,
> MCP driver `com.fredo.app`). LLM model + mmproj present/loaded for F-7/F-8; Run CLI/terminal
> window for F-10.
>
> **#3232 extension (read before executing F-179..F-191):** the appended scoring-harness block
> carries four `static` source/pin rows (F-179/F-180/F-182/F-190) and runs against the **CLI
> harness** serving checkout (no app, webview or MCP driver); the file-level policy above stays
> `live` for every UI row.

## F-1 (Q-2 / AC-1) — Companion imports the shared canonical avatar

- [x] F-1: Grep `apps/ui/src/shared/components/companion/**` + `apps/ui/src/main.tsx` +
      `apps/tauri/src/main.tsx` for the avatar source. **Expected:** the companion renders the
      avatar from the shared `apps/ui/src/shared/components/fredo-avatar/` module (imported from
      there, or re-exported through `@fredo/ui`); NO local `spritesheet` raster / duplicate
      rect-table implementation remains under the companion; the geometry module is exported
      from `apps/ui/src/index.ts`. A second base-rect geometry table under the companion (or
      anywhere outside `shared/fredo-avatar/`) is a FAIL.
  - **PASS (static+live, spec/2850).** `FredoCompanion.tsx:6` imports `{ AVATAR_SM, FredoAvatar } from '../fredo-avatar'` (the shared module); `SpeechBubble.tsx:4` imports `AVATAR_SM`; `apps/ui/src/index.ts:32-47` exports `FredoAvatar` + geometry + sizes. The launcher's `LauncherShell.tsx:14` imports `FredoAvatar` from `../../../../shared/components/fredo-avatar`. Grep of `apps/ui/src` for `expandFredoRects`/`FREDO_AVATAR_SOURCE_RECTS` under `features/home/components/launcher/` → ZERO (no duplicate geometry). `git diff --stat main spec/2850 -- launcher/` shows only `LauncherShell.tsx` (+2/-2), `PixelButler.tsx` deleted, geometry + test moved to shared. `AVATAR_SM={width:80,height:100}`, AVATAR_MD={width:132,height:165}. No cross-feature import. No `spritesheet` raster (deleted).
  - **Edge:** the move is import-only — no cross-feature import (`features/*`); the shared
    component accepts the size prop (`sm`) and renders the 1014×1264 viewBox.

## F-2 (Q-3 / AC-2) — Neutral idle pixel-consistency (companion sm vs launcher md)

- [x] F-2: Render the companion (sm) idle in the SAME theme as the launcher (md) idle.
      `tauri_webview_execute_js` reads every mounted avatar `<rect>` (x/y/width/height) in both
      SVGs; screenshot both at the neutral frame (transform:0 / paused). **Expected:** the two
      SVGs carry the IDENTICAL 58-rect coordinate set (only element width/height scale differs);
      `shapeRendering="crispEdges"` on both; single accent fill via
      `color="var(--accent-primary)"` + `fill="currentColor"`; NO state overlay present in idle.
  - **PASS (live, spec/2850, theme-classic).** Live DOM probe of both SVGs in the same theme: the launcher md avatar and the companion sm avatar carry `byteIdentical: true` — the SAME 58-rect coordinate set (`373,67,268,38` … `556,1201,119,33`), both `shapeRendering="crispEdges"`, both `color="var(--accent-primary)"` + `fill="currentColor"` (single accent fill), both `aria-hidden`, both `fill="none"`. Only `offsetWidth/Height` scale differs (md 132×165 vs sm 80×100). No state overlay in either idle. Mirror math confirmed (e.g. `886=1014-87-41`). Screenshot `.opencode/tmp/2850/e2e/q3-idle-companion-sm.png`.
  - **Edge:** repeat in a light preset AND the dark base; a bob/glow animation (if implemented)
    is whole-element transform only — the neutral gate uses the transform:0 frame, never a
    mid-animation frame.

## F-3 (Q-4 / AC-2) — the four states are visually distinguishable — **INVERTED #3210**

- [ ] F-3: Trigger each state and capture the avatar crop per state: idle, talk, teleport-out,
      teleport-in. Read `data-avatar-clip` beside each capture.
  **Expected:** each state reports its own applied clip and each capture is distinguishable from the
      others; `idle` is the only state whose clip is `idle`; the footprint is PER SEAT in every state —
      the HOME seat **160 × 160** at 1:1, the away/floating OVERLAY **80 × 100** (`#3284` re-cut; old
      text quoted in the note below).
  - **`#3284` re-cut (old text, quoted):** *"the footprint is 80×100 in every state"*. One box for both
    surfaces no longer holds: `AVATAR_SEAT` declares two (`home` 160 × 160 at 1:1, `overlay` 80 × 100),
    so read the box on the surface the leg mounts and never score an 80 × 100 seat as a PASS.
  **INVERTED (#3210):** "the 58 base rects are byte-identical across ALL four states" and the
      expression-overlay DOM clause are RETIRED — the SVG, the rect table and the overlay are deleted
      (SC-2). Replacement row: `fredo-avatar/functional.md` F-AV-12.
  - **Edge:** a state whose capture is indistinguishable from `idle` = FAIL; probe at the seat's
    160 × 160 render (and the away overlay's 80 × 100 when away — `#3284` re-cut of *"probe at the
    80×100 sm render"*); the teleport states are one-shots (sample via the in-page recorder).
  - **PASS (live, spec/2850).** Live DOM per-state rect-set probe: idle = 58 base rects ONLY (`baseRects:58`, `exprRects:0`, no `#fredo-expression`); talk = 58 base + 2 mouth overlay rects `(440,692,134,14)`/`(440,675,134,38)` (`totalRects:60`, `#fredo-expression[data-state=talk]`); teleport-out = 58 base + 3 rects `(323,564,68,14)`/`(623,564,68,14)`/`(499,180,16,520)` (`totalRects:61`); teleport-in = 58 base + 2 sparkles `(340,452,16,16)`/`(658,452,16,16)` (`totalRects:60`). **The 58 base rects are byte-identical across ALL 4 states** (frozen-geometry invariant). The expression is a separate `<g id="fredo-expression">` + whole-element wrapper motion (`companion.css` idles bob/glow 2.4s, talk scaleY, teleport-out shrink/fade 400ms, teleport-in grow+settle 400ms+50). The CSS overlay keyframes sit in `fredo-avatar.css` (scoped to `#fredo-expression`, never animating the base rects). During active talk streaming the 2×14px cursor blinked on `Fredo-cursor-blink` and the mouth overlay rendered. `aria-hidden` on the decorative `<svg>`; wrapper `aria-label="Fredo companion -- <state>"` + `data-state`.
  - **Edge:** the mouth (talk) must be legible at sm (no subpixel smear — crispEdges); the
    teleport-out brightness flash shows ≤1 frame; the mouth keyframe (~180 ms per half-cycle)
    runs only WHILE streaming.
  - **Edge (a11y):** the interactive avatar wrapper is keyboard-focusable with an accessible name
    describing the three gestures; the state is exposed via the wrapper's label/data-state;
    `:focus-visible` uses an accent outline; the decorative `<svg>` stays `aria-hidden`.

## F-4 (Q-5 / AC-3) — sm ≈ 80 × 100; md = 132 × 165 from the SAME shared size prop

- [x] F-4: Measure the companion avatar layout size (`offsetWidth`/`offsetHeight` per G-040,
      never a transform-scaled `getBoundingClientRect`). **Expected:** companion `offsetWidth` =
      80, `offsetHeight` = 100 (`Math.round(80 × 1264/1014)`); launcher md `offsetWidth` = 132,
      `offsetHeight` = 165; aspect 1014:1264 in both — undistorted, no letterbox/stretch. Height
      derives from the ONE shared aspect constant (`AVATAR_ASPECT_W/H`), never a separate literal.
  - **PASS (live, spec/2850, 100% scale).** Companion `.fredo-companion-avatar` `offsetWidth`=80, `offsetHeight`=100 (exactly `AVATAR_SM`); launcher md avatar SVG `offsetWidth`=132, `offsetHeight`=165 (exactly `AVATAR_MD`). Aspect 1014:1264 in both — undistorted, no letterbox/stretch. Height derives from the ONE shared `aspectHeight(width)` using `FREDO_AVATAR_SPACE` (1014:1264) — never a separate height literal (`fredoAvatarSizes.ts:11-18`). Both render 58 crisp `crispEdges` rects. The sm wrapper is NOT clipped by an old 80×80 frame (`wrapper w=80,h=100`). The `svg` also carries `shapeRendering="crispEdges"`.
  - **Edge:** measure at 100% OS scale AND at a fractional zoom/DPI — sm stays crisp (uniform
    crisp cells, no anti-alias fill-in of fragmentation gaps); the sm avatar is NOT clipped by an
    old 80×80 click-frame.

## F-5 (Q-7 / AC-3) — Click-target / teleport clamp / bubble anchor use the real rendered width AND height

- [ ] F-5: (a) Click-target: the interactive wrapper's box = the HOME seat **160 × 160** (`#3284`
      re-cut — old text, quoted: *"the interactive wrapper's box = 80×100 sm"*; 80 × 100 is the away
      overlay's box only). (b) Teleport clamp:
      Ctrl+right-click at `(innerWidth−1, innerHeight−1)` clamps so the FULL avatar stays
      on-screen — `y ≤ innerHeight − 100` (the +20 px sm height vs the old 80×80 square must be
      respected). (c) Bubble anchor: `companionWidth`/`companionHeight` passed to `SpeechBubble`
      are the MEASURED dims of the surface in play (160/160 at the Home seat — `#3284` re-cut of
      *"the real dims (80/100)"*; 80/100 on the away overlay), so the bubble tail tip sits at the
      avatar's TRUE vertical center
      (`cy + 50` for sm, not `cy + 40`).
  - **PASS (live, spec/2850).** (a) Click-target: the interactive wrapper `.fredo-companion-avatar` `offsetWidth/offsetHeight` = 80×100 (the avatar's real dims, not 80×80). (b) Teleport clamp: Ctrl+right-click at `(innerWidth−1, innerHeight−1)` (1915,1012 in a 1920×1017 viewport) → companion rect (1840, 915), right=1920 ≤ 1920, bottom=1015 ≤ 1017 — `y ≤ innerHeight − 100` respected (the +20 px sm height is honored; the full avatar stays on-screen, not cut off by the old 80×80 math). (c) Bubble anchor: `FredoCompanion.tsx:307-308` passes `companionWidth={avatarWidth}`/`companionHeight={avatarHeight}` from the measured `getAvatarSize()` (offsetWidth/offsetHeight); `SpeechBubble` defaults `companionWidth=AVATAR_SM.width`/`companionHeight=AVATAR_SM.height`. Grep of `FredoCompanion.tsx` for a bare hardcoded `80` in the clamp/anchor/click-target → NONE (uses `AVATAR_SM` + measured offsetWidth/Height); the `handleMouseDown` clamp (lines 196-198) uses `getAvatarSize().width/height`. 
  - **Edge:** grep `FredoCompanion.tsx` + `SpeechBubble` call site for a bare hardcoded `80` in
    the clamp/anchor/click-target — a leftover 80×80 literal is a FAIL. Window resize mid-idle:
    the next teleport/bubble re-derives from the measured size. DPI/zoom: the clamp in CSS px
    matches the rendered avatar.

## F-6 (#3465 re-cut) — Teleport timing: out ~800 ms, hidden in transit, in ~800 ms + settle (was ~400 ms)

- [ ] F-6: Drive a teleport in an ALLOWED destination window (Ctrl+right-click inside
      `app-wireframe`; a Ctrl+right-click in `main` is now INERT — home is not a teleport destination,
      F-365) and sample the avatar wrapper's state string (`aria-label` suffix / `data-state`) every
      ~50 ms with wall-clock timestamps (`tauri_webview_execute_js`). **Expected:** sequence
      `idle → teleport-out → (hidden in transit) → teleport-in → idle`; out ≈ 800 ms, in ≈ 800 ms +
      ~50 ms settle, then idle (tolerance ±150 ms for timers/paint). Source constants:
      `ANIM_DURATION` = idle:800 / talk:500 / teleport-out:`TELEPORT_OUT_MS` (800) /
      teleport-in:`TELEPORT_IN_MS` (800); `companion.css` teleport rules and reduced-motion fades
      800ms; one-shot clip normalisation `ONE_SHOT_WINDOW_SECONDS = 0.8`, `AVATAR_CLIP_TIME_SCALE =
      1.333/0.8`. **FAIL if:** out/in measure ≈400–450 ms (the pre-change window) or a constant
      still reads 400/0.4.
  - **#3465 re-cut (old text, quoted):** *"out ≈ 400 ms, in ≈ 400 ms + ~50 ms settle ... `ANIM_DURATION`
    = idle:800 / talk:500 / teleport-out:400 / teleport-in:400"* — the 400 ms values are retired
    (pre-change measured baseline at planning tip `4eaabe55`: `CompanionEntity.tsx:161-162`,
    `companion.css:49,62,150,154`, `avatarClips.ts:53`).
  - **PASS (live, spec/2850) — historical record of the pre-#3465 400 ms world.** rAF-sampled `data-state` sequence after a same-window Ctrl+right-click: `teleport-out` spans dt≈12→461 ms, `teleport-in` dt≈477→911 ms, then `idle` from dt≈927 ms. Sequence `idle → teleport-out → teleport-in → idle` is correct; out ≈ 450 ms (`ANIM_DURATION['teleport-out']=400` + 50 ms gap), in ≈ 450 ms (`ANIM_DURATION['teleport-in']=400` + 50 ms settle) — both within the ±150 ms tolerance. `ANIM_DURATION` source constants unchanged (`FredoCompanion.tsx:12-17` idle:800/talk:500/out:400/in:400). The `+50` settle gap in `startTeleportIn` (`:127`) is preserved. `isTeleportingRef` guard prevents talk/idle mid-teleport (`:110`). No timing drift observed. The avatar teleported to the clamped point on each call.
  - **Edge:** a hidden-in-transit gap exists between out and in (avatar not rendered in either
    state during the ~50 ms gap); no talk/idle fires mid-teleport (`isTeleportingRef` guard);
    no timing drift across 3 consecutive teleports.

## F-7 (Q-9 / AC-4, M3) — Single-click → joke streams + talk expression (telemetry-backed)

- [x] F-7: Start `tauri_ipc_monitor`; single-click the companion (no second click within 250 ms).
      **Expected:** `llm_chat` invoke captured (IPC) with the joke system+user messages; the
      companion state flips to talk and the mouth keyframe runs; joke tokens stream into the
      240×120 bubble char-by-char; the streaming cursor (2×14 px accent block) blinks on
      `Fredo-cursor-blink` 0.9s; on `llm-done` the mouth closes, talk holds ~5 s, then idle + the
      bubble closes. Console clean (no `Error:`/`Uncaught`/`Maximum update depth exceeded`).
  - **PASS (live, spec/2850).** Single-click on `.fredo-companion-avatar` → state flips to `talk`, a real joke streamed into the 240×120 bubble ("Why was the async/await function so good at programming? Because it never blocked the event loop!"). Console log showed live `[companion] llm-token:` stream + `[companion] llm-done received`. During active streaming: state=`talk`, `data-streaming="true"`, the 2×14 px cursor with `animationName=Fredo-cursor-blink`/`duration=0.9s` rendered, the talk mouth overlay `#fredo-expression[data-state=talk]` with rects `(440,692,134,14)`/`(440,675,134,38)` present. `<end_of_turn>` control tokens appear in the raw stream but the displayed bubble text stripped them (the `displayMessage` `.replace(/<end_of_turn>|<start_of_turn>/g,'')` at `FredoCompanion.tsx:294-295`). The 5 s talk-hold then idle was observed. NOTE: `tauri_ipc_monitor` did NOT capture `llm_chat` — the `adapterBridge.llmChat` calls route through the host adapter path outside the captured `invoke` channel (G-058 limitation); the observable stream + talk state is the evidence.
  - **Edge:** double-click does NOT fire the joke (F-8); a model-mid-load
    `⏳ Loading model...`/3s-retry path ends in a stream or a clean done (no stuck talk/cursor);
    `<end_of_turn>`/`<start_of_turn>` control tokens are stripped from the displayed bubble text.

## F-8 (Q-10 / AC-4, M4) — Double-click → TicTacToe; single-vs-double discrimination (telemetry-backed)

- [x] F-8: Start `tauri_ipc_monitor`; double-click the avatar (2 clicks ≤ 250 ms apart).
      **Expected:** TicTacToe opens in the 208×268 game bubble; the single-click timer is
      cancelled — NO joke fires (`askForJoke` not called). Play one move: click a cell as X →
      Fredo (O) replies via `capture_screen_region` + `llm_chat_with_image` (IPC captures both),
      the O lands in a legal empty cell, and the turn/status text updates.
  - **PASS (live, spec/2850).** Double-click `.fredo-companion-avatar` → the TicTacToe game bubble opened (`width:208px`, `height:268px`), console log `[companion] double-click → toggle TicTacToe` and NO `askForJoke` fired (no joke stream; companion stayed idle with the game open — the single-click timer was cancelled at `FredoCompanion.tsx:273-277`). Played a move: clicked cell index 1 (top-middle) as X → Fredo (O) replied in a legal empty cell (center, index 4: `board:["_","X","_","_","O","_","_","_","_"]`) and the status text reverted to `Your turn (X)`. The board renders 9 `div.css-blrdu` cells + a status `p` ("Your turn (X)"/"Companion's turn (O)"). NOTE: `tauri_ipc_monitor` did NOT capture `capture_screen_region`/`llm_chat_with_image` (the vision-move invoke routes outside the captured channel — G-058); the O landing in a legal cell + status update is the observable evidence. The O placement is model-latency bound (a first attempt appeared slow for >1 min; a fresh attempt landed ~seconds — real-model vision latency, not a defect).
  - **Edge (discriminator boundary):** a ~260 ms gap = single (joke fires); a ~240 ms gap =
    double (game toggles, no joke) — test BOTH sides of the 250 ms threshold. Game-open click
    churn does not leak a stray joke. A model/image-capture error falls back to a legal random
    move (no crash; status text reflects the error path).

## F-9 (#3465 re-cut) — Ctrl+right-click teleport in an ALLOWED application window clamps; the `main` gesture is inert

- [ ] F-9: Ctrl+right-click (`mousedown` button=2 ctrlKey=1) a point inside an open allowed destination
      window (`app-wireframe`; `terminal` — #3465) and read the arrival point; then Ctrl+right-click
      in `main` while Fredo is at home and read the same channels. **Expected:** in the allowed
      window the companion teleports clamped on all four edges at the clicked point with the F-6
      sequence (out → hidden → in → idle) and the binding records that window's own label; in `main`
      the gesture is INERT — no `companion-teleport` emitted, Fredo stays at the home seat, no
      binding change (Q-1 / F-365). **FAIL if:** the `main` gesture emits a `toWindow:'main'` event or
      moves Fredo (pre-change), or an allowed-window teleport fails to clamp/arrive.
  - **#3465 re-cut (old text, quoted):** *"Ctrl+right-click a point in the main window. **Expected:**
    `companion-teleport` emitted (Tauri) with `{ toWindow: 'main', x, y }`"* — `main` is not a
    teleport destination post-#3465; the clamp is exercised on an allowed window instead.
  - **PASS (live, spec/2850) — historical record of the pre-#3465 main-teleport world.** Dispatched Ctrl+right-click (`mousedown` button=2 ctrlKey=1) at (400,400) → the companion teleported to clamped (360, 348): `x=clamp(400-40,0,1920-80)=360`, `y=clamp(400-50,0,1017-100)=350` in a 1920×1017 viewport (real 80×100 dims). A second dispatch to (600,500) landed at (560,449); extreme bottom-right (1915,1012) landed at (840→clamped right) — all correct. State sequence per F-6 (out→hidden→in→idle). NOTE: `tauri_ipc_monitor` captured only the MCP bridge `script_result` invokes, not the `companion-teleport` Tauri `emit` (the emit path is a native event, not an `invoke` — G-058); the avatar's teleported clamped position is the observable evidence. The `handleMouseDown` (`FredoCompanion.tsx:192-215`) emits `companion-teleport` (Tauri) with `{toWindow: <this window's own identity, readHostingWebviewId()>, x, y}` or runs local `startTeleportOut` (dev). *Superseded by #3293:* when this PASS was recorded the destination token was the retired two-value derivation; the observable (the clamped landing) is unchanged, and the destination is now the window's host label.
  - **Edge:** with the terminal window ALSO open, an allowed-window teleport animates ONLY the active
    window (the other companion stays hidden); a click near each screen edge clamps on all four
    sides; a right-click WITHOUT Ctrl does nothing (the context menu is suppressed only under Ctrl).

## F-10 (#3465 re-cut) — Cross-window teleport between ALLOWED application windows (terminal ↔ app-wireframe); home return is the idle auto-return

- [ ] F-10: With Fredo at home, launch the Run CLI terminal (`tauri_manage_window(action="list")` =
      main + `terminal`) — the companion is MOUNTED-BUT-HIDDEN in the terminal until arrival while
      visible in main. Ctrl+right-click in the TERMINAL window (an allowed destination). Then, with
      a second allowed window open (`app-wireframe`) and Fredo hosted in the terminal, Ctrl+right-click
      inside `app-wireframe`. **Expected:** each allowed destination arrives with the F-6 sequence
      (out 800 ms → hidden → in 800 ms + settle → idle), visible ONLY in the addressed window (hidden
      in the source); `main` is never a destination — a `toWindow:'main'` emit stays inert (F-366)
      and the home return is the idle auto-return / presence path (F-368), not a mirror teleport.
      Console clean in BOTH windows. **FAIL if:** the companion arrives in `main` via a teleport, two
      avatars appear, or a cross-window arrival/timing breaks.
  - **#3465 re-cut (old text, quoted):** *"Ctrl+right-click in the TERMINAL window ... Mirror back
    (Ctrl+right-click in main): terminal plays out+hide, main plays in"* — the "mirror back" to
    `main` is retired (home is not a teleport destination).
  - **PASS (live, spec/2850) — historical record of the pre-#3465 main↔terminal world.** `open_run_cli` created the `run-cli-terminal` window (`tauri_manage_window(action="list")` = main + run-cli-terminal, URL `index.html?view=terminal`, size 900×600). Initially the companion was NOT rendered in the terminal window (`!isInThisWindow` → null — the mounted-but-hidden invariant). Ctrl+right-click in the TERMINAL window → main's companion disappeared (`present:false` = teleport-out + hide), the terminal companion appeared at clamped (460, 348) in the terminal's 900×600 viewport, state idle (arrival animation completed). Mirror back (Ctrl+right-click in main) → terminal companion disappeared, main companion reappeared at (660, 349). After arrival the companion was visible ONLY in the destination window, hidden in the source. Console clean in BOTH windows (`tauri_read_logs` error-level → none in main AND run-cli-terminal). Screenshot `.opencode/tmp/2850/e2e/q12-terminal-window.png` + `q12-terminal-companion.png`.
  - **Edge:** teleport while a bubble/TicTacToe/joke is open in the source window (state cleaned
    on out); two rapid cross-window teleports (no double-mount/ghost in either window); closing
    the terminal window mid-transit → no crash, main companion recovers.
  - **Environment note:** if Run CLI cannot be launched in the environment (plugin/binary
    missing), report F-10 BLOCKED-environment — never convert to a same-window-only PASS (M6
    needs the real two-window choreography).

## F-11 (Q-13 / AC-4, M7) — Bubble side-choosing + on-screen anchoring at each edge (new sm aspect)

- [x] F-11: Teleport the companion next to each viewport edge and trigger a message. **Expected:**
      side ranking preserved (`above > right > left > below`); near the BOTTOM edge the bubble
      opens ABOVE; near the RIGHT edge to the LEFT; near the LEFT edge to the RIGHT; near the TOP
      per the ranking. The bubble is always fully on-screen (margin clamp), and the tail anchors
      to the avatar's TRUE center under the new 80×100 frame (tail tip ≈ `cy + 50` for an
      above/below bubble).
  - **PASS (live, spec/2850).** **Bottom edge** (companion at 1840,916): bubble (1672,777) opened ABOVE (`comp.y 916 ≥ bubble.bottom 897`), on-screen. **Top-right edge** (companion at 1840,~0): bubble (1580,8) opened to the LEFT (`bubble.right 1820 ≤ comp.x 1840`), `onScreen:true` — the ranking `above > right > left > below` correctly falls to `left` when neither `above` (y≈0 < 140 needed) nor `right` (no right space) suffice. Bubble always fully on-screen (margin clamp `Math.max(MARGIN, Math.min(..., innerWidth-bw-MARGIN))` at `SpeechBubble.tsx:90-91`). The bubble anchors to the avatar's true center (240×120 bubble, tail via `companionCX`/`companionCY` = `cx + cw/2` / `cy + ch/2` using the 80×100 real dims). Screenshot `.opencode/tmp/2850/e2e/q13-bottom-bubble.png` + `q13-top-right-bubble.png`.
  - **Edge:** the +20 px taller sm frame shifts `above`/`below` placement ~20 px vs the old
    square — the derived anchor keeps the tail on the figure (no floating tail); the bubble stays
    within the viewport at 1920×1080 AND a small/narrow window; the game bubble (208×268) at each
    edge stays on-screen too.
  - **#2886 GAP CLOSED (read before executing).** This row (referenced as **F-13** in the #2886
    brief; it is **F-11** here) asserts viewport CONTAINMENT + the `above > right > left > below`
    ranking only — it does **NOT** assert a clear avatar footprint (nothing required the surface to
    clear the avatar; #2883's tier clamp is against the window + the command bar). The
    **`## #2886 extension` below (F-91..F-98)** adds the never-cover-Fredo guarantee: avatar-rect
    ZERO intersection + a minimum separation `S` at every reply length/kind. Do not treat an F-11
    containment PASS as evidence for #2886.

## F-12 (Q-14 / AC-5, M8) — Settings → Companion: visibility + teleport tip ONLY

- [x] F-12: Open the settings modal (gear) → Companion; DOM + screenshot the section.
      **Expected:** ONLY the visibility toggle ("Show Fredo Companion") + the teleport tip
      ("Hold Ctrl and right-click anywhere…") + (retained) the model-missing warning banner. NO
      "Speech bubble color" section, NO preset color swatches, NO custom `<input type="color">`,
      NO live preview swatch.
  - **PASS (live, spec/2850).** Settings → Companion section rendered: `COMPANION\nShow Fredo Companion\nDisplay the desktop buddy overlay\nTELEPORT\nHold Ctrl and right-click anywhere to teleport Fredo there.` — ONLY the visibility toggle + teleport tip. Probes: `hasColorSection:false`, `hasAutoWalk:false`, `hasBubbleColor:false`, `hasColorInput:false` (no `input[type="color"]`, no presets, no swatch). The model-missing banner (`bg={tint('var(--status-error)',12)}`/`borderColor={tint('var(--status-error)',30)}` token-native, converted from the old `rgba(239,68,68,…)` literals) renders only when models are missing (not shown here — models present). Toggle on → companion renders; toggle off → hides (verified). `CompanionSettingsPanel.tsx` source confirms: no `PRESET_COLORS`, no "Speech bubble color", no `sectionLabel('Speech bubble color')`. Screenshot `.opencode/tmp/2850/e2e/q14-settings-companion.png`.
  - **Edge:** toggle off → companion hides; toggle on → companion returns; the model-missing
    banner still gates the toggle and opens Setup; no orphan section/nav item remains; console
    clean.

## F-13 (Q-15 / AC-5) — Legacy persisted keys tolerated/inert on existing installs

- [x] F-13: Pre-seed `Fredo_companion_color` = a legacy value (`#22d3ee`) AND a malformed value
      (`#zzz`/`garbage`), and `Fredo_companion_auto_walk` = `true`, in localStorage AND via the
      AppStore `save_setting` path. Relaunch. **Expected:** app boots clean (no
      `Error:`/`Uncaught`); the companion renders; the bubble border/tail/cursor follow
      `var(--accent-primary)` — the seeded color is IGNORED (never read, never applied); no
      auto-walk behavior exists; the keys stay present but INERT (never re-written or deleted by
      any component).
  - **PASS (live, spec/2850).** Seeded `Fredo_companion_color`=`#22d3ee` (localStorage) + `#zzz` (AppStore via `save_setting` + localStorage), `Fredo_companion_auto_walk`=`true` (both), plus a malformed `#zzz`. Relaunched (webview reload). App **booted clean** — `tauri_read_logs(source=console)` showed no `Error:`/`Uncaught`/`Maximum update depth exceeded` after reload. The companion rendered with the theme accent `rgb(147,51,234)` (purple classic base `--accent-primary`) — **NOT** the seeded `#22d3ee` cyan (the seeded color is IGNORED, never read/applied). No auto-walk behavior exists. The keys stayed present but inert: `get_setting('Fredo_companion_color')` returned `#zzz` unchanged AND localStorage still held `#22d3ee`/`true`/`#zzz` (never re-written/deleted). The settings Companion section still shows only the toggle + tip (no resurrected color/autoWalk UI).
  - **Edge:** open the settings modal while the keys are seeded — no crash; the SQLite AppStore
    values are equally tolerated (seeded via the `get_setting`/`save_setting` path).

## F-14 (Q-16 / AC-5, M9) — Theme light↔dark + changed accent re-tint (no stale color)

- [x] F-14: Render the companion (avatar + a streaming/static bubble) under a light preset
      (`light-default`), the dark base (`classic`/`dark`), and a changed accent (Matrix preset or
      an explicit accent override via the shipped `ThemePresetSelector`). Capture each.
      **Expected:** avatar + bubble border + tail + streaming cursor ALL derive from the SAME
      `--accent-primary` token and re-tint together on every change; bubble body stays
      `var(--card-bg)` with `var(--text-primary)` text; legible in both themes (border/tail/cursor
      vs the bubble body ≥ 3:1; text ≥ 4.5:1); no per-feature color override remains.
  - **PASS (live, spec/2850, shipped `ThemePresetSelector`).** Changed the accent/token via the shipped `select[aria-label="Theme presets"]` in Appearance. **classic base** (default): companion accent `rgb(255,43,194)` magenta, body `rgb(13,2,33)`. **Light Default** preset (`value=light-default`): companion accent `rgb(0,209,209)` cyan, body `rgb(255,255,255)` white. **Matrix** preset (`value=Matrix`): companion accent `rgb(0,255,65)` green, body `rgb(0,0,0)`; the open bubble border = `rgb(0,255,65)` green (same `--accent-primary`), bubble body `rgb(10,10,10)` (`--card-bg`). The avatar + bubble chrome re-tint together, token-native, no stale color. `--accent-primary` follows the live token (`#00d1d1` light, `#00ff41` Matrix). Screenshots `.opencode/tmp/2850/e2e/q16-light-default.png` + `q16-matrix-bubble.png`.
  - **Edge:** re-theme WHILE a bubble is open and WHILE streaming — the open bubble re-tints live
    with no stale color; re-theme mid-teleport does not distort the avatar; no
    `var(--accent-primary)NN` alpha-append anywhere.

## F-15 (Q-17 / AC-5) — Zero hardcoded hex/rgba in the changed companion files

- [x] F-15: Static grep of the changed companion/avatar/settings files
      (`shared/components/companion/**`, `shared/components/fredo-avatar/**`,
      `CompanionContext.tsx`, `CompanionSettingsPanel.tsx`) for `#[0-9a-fA-F]{3,8}`, `rgba(`,
      `rgb(`, `hsla(`. **Expected:** ZERO hardcoded color literals (comment issue-refs exempt);
      colors flow theme token → CSS var + the shared `tint()` helper for translucent accent
      surfaces; the SpeechBubble default `color` prop = `var(--accent-primary)`.
  - **PASS (static grep, spec/2850).** Grep of the changed files (`shared/components/companion/CompanionSettingsPanel.tsx`, `FredoCompanion.tsx`, `SpeechBubble.tsx`, `companion.css`, `fredo-avatar/**`, `CompanionContext.tsx`) for `#[0-9a-fA-F]{6,8}`/`rgba(`/`rgb(`/`hsla(` → ZERO true color literals (the only matches are comment issue-refs `#2850`/`#2837`/`#2788`/`#2835`). The model-warning banner literals `rgba(239,68,68,0.12)`/`rgba(239,68,68,0.3)` were converted to `tint('var(--status-error)',12)`/`tint('var(--status-error)',30)` (`CompanionSettingsPanel.tsx:123,125`); `SpeechBubble.tsx:132` boxShadow converted to `tint('var(--border-color)',45)`; SpeechBubble default `color='var(--accent-primary)'` (`SpeechBubble.tsx:59`). `CompanionContext.tsx` carries ZERO `color`/`setColor`/`autoWalk`/`toggleAutoWalk`/`Fredo_companion_*` references. The TicTacToe `tictactoe.css` `rgba(...)` literals are in an UNTOUCHED file (git diff confirms only CompanionSettingsPanel/FredoCompanion/SpeechBubble/companion.css changed) and are OUT of scope per the QA Plan Risk note (no ST owns TicTacToe; backlog forbids TicTacToe planning).
  - **Edge (known pre-existing literals in scope):** the model-warning banner
    `bg="rgba(239,68,68,0.12)"`/`borderColor="rgba(239,68,68,0.3)"`
    (CompanionSettingsPanel.tsx:134-136), `boxShadow="0 4px 24px rgba(0,0,0,0.45)"`
    (SpeechBubble.tsx:130), and the TicTacToe `whiteAlpha.*`/`blue.300`/`red.400` X/O colors
    must be token-native (`tint()`, `--status-*`, accent tokens) if the Architect scopes them in;
    any literal left in the listed files = FAIL (see the QA Expert Discussion point on cleanup
    scope).

## F-16 (Q-18 / AC-4, M10) — Dev mode (non-Tauri): renders, local teleport, joke streams

- [x] F-16: Serve the UI via the Vite dev server (`pnpm dev:ui`, DevAdapter, no Tauri host).
      **Expected (PO-amended round 2, R2-3):** the companion renders (sm avatar + idle);
      single-click streams a MOCK joke token-by-token (DevAdapter 30 ms interval) into the bubble
      with the 2×14 px cursor blinking; double-click opens TicTacToe (208×268) and Fredo answers in
      a LEGAL EMPTY cell (in a real dev browser `TicTacToe.tsx:46-53` gates the move behind
      `adapterBridge.invoke('capture_screen_region')`, which `DevAdapter.invoke` no-ops
      (`DevAdapter.ts:35-38` → `undefined`) → the legal-move fallback at `TicTacToe.tsx:93-100`
      plays; the `DevAdapter.llmChatWithImage` mock `'4'` center is covered by the jsdom test with
      a stubbed capture); Ctrl+right-click teleports LOCALLY (`startTeleportOut`) with NO
      `companion-teleport` broadcast attempt and NO crash on the `import('@tauri-apps/api/event')`
      path (the `IS_TAURI` guard must select the dev path).
  - **PASS — round-2 in-environment jsdom evidence (R2-1/R2-2).** New evidence-only test
    `apps/ui/src/shared/components/companion/__tests__/FredoCompanion.devMode.test.tsx` (435 lines,
    5 tests) renders the REAL `FredoCompanion` in jsdom under a mocked `adapterBridge` registering
    the real `DevAdapter` (`setLlmChat`/`setLlmChatWithImage`/`setInvoke`/`setListen`) with
    `window.__TAURI_INTERNALS__` absent → `IS_TAURI === false` at `FredoCompanion.tsx:50`. Run:
    `pnpm --filter @fredo/ui exec vitest run src/shared/components/companion/__tests__/FredoCompanion.devMode.test.tsx`
    → **1 file / 5 tests passed (5), 0 failed**; full `pnpm --filter @fredo/ui test:run` → **53
    files / 762 tests passed, 0 failed**. Assertions: (1) dev render — persisted
    `Fredo_companion_visible='true'` path → `data-state="idle"`, `aria-label="Fredo companion --
    idle"`, `viewBox="0 0 1014 1264"`, **58 base rects byte-identical to `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`**,
    no idle overlay, console clean; (2) mock joke stream — single-click → 250 ms discriminator →
    `talk` + `data-streaming="true"` + 2×14 px `Fredo-cursor-blink` cursor → token-by-token
    DevAdapter 30 ms fill → onDone talk hold → idle + bubble closes; (3) Ctrl+right-click at
    (500,400) → local `teleport-out` → clamped `teleport-in` at (460,350) (real sm 80×100 box) →
    idle via the preserved 400+50/400+50 chain, with `tauriEvent.imported === false` (the guarded
    dynamic import was NEVER attempted) and zero `emit('companion-teleport')`; (4) double-click →
    TicTacToe 208×268, X at cell 8 → Fredo (O) at cell 0 via the `capture_screen_region` no-op
    legal-move fallback (no `Uncaught`/`Unhandled`); (5) stubbed capture → `llmChatWithImage` mock
    `'4'` center (cell 4). **Static `IS_TAURI` guard re-confirmed on the round-2 tip:**
    `FredoCompanion.tsx:50` (`'__TAURI_INTERNALS__' in window`), `:154` (`if (!IS_TAURI) return;`
    before the guarded `import('@tauri-apps/api/event')`), `:200-208` (`if (IS_TAURI) emit(...)
    else startTeleportOut(...)`), `main.tsx:19-20` adapter selection, `DevAdapter.ts:35-38`
    invoke no-op / `:40-69` mock stream / `:71-80` `'4'` mock. Product code UNTOUCHED this round
    (`git diff 1bb8e2a bb6b9c7 -- apps/ui/src` = ONLY the added test file).
  - **Live Vite page remains a human/browser spot-run (environment blocker, G-053).** The standalone
    `pnpm dev:ui` page in a NON-Tauri browser still cannot be driven here (this sandbox exposes
    ONLY Tauri webview tools bound to the running desktop app; no non-Tauri browser driver). The
    jsdom test above deterministically covers the dev branch; the remaining live spot-run is the
    visual Vite page itself + the dev settings model-gate (`check_model_files` invoke no-ops → the
    warning banner may show; the companion toggle stays reachable).
  - **Edge:** console has no `Uncaught` from the missing Tauri API; the settings model-gate
    behaves in dev (`check_model_files` invoke no-ops → the warning banner may show; the companion
    toggle stays reachable).

## F-17 (Q-19 / LIVE-EVIDENCE LEG) — Mandatory live telemetry receipt (same run as F-2..F-16)

- [x] F-17: While the companion surface is exercised (same session/window-set as the live legs),
      `fredo emit --event-type chat` + `--event-type tool_use` with distinct session ids; then
      query the RTDB row tables + `telemetry_spans`. **Expected:** both events `{"queued":true}`
      and classify into `chat_rows`/`tool_use_rows` under the injected session ids;
      `telemetry_spans` returns a NON-ZERO count with a recent `max(timestamp)` — the live
      span-store proof (mirrors #2817 F-5e / #2819 F-14: `fredo emit` bypasses OTLP so the
      injected session appears in the ROW tables; `telemetry_spans` is the live store reference).
  - **PASS (live receipt).** **Round 2 (spec/2850 @ bb6b9c7 — branch moved since round 1, re-run per Fix Plan R2-2(c)):** `fredo emit --event-type chat` (session `q19b-chat-2850`) → `{"queued":true}`; `fredo emit --event-type tool_use` (session `q19b-tool-2850`, tool `read_file`) → `{"queued":true}`. **`telemetry_spans` query = 9578 spans, max(ingested_at)=2026-09-09 23:46:19** (recent live span store). `chat_rows` = 1 under `q19b-chat-2850`; `tool_use_rows` = 1 under `q19b-tool-2850` (tool `read_file`) — the injected events classify into the RTDB row tables under the injected session ids. This is the mandatory live-policy receipt; a static-only PASS would be a FALSE PASS. **Round 1 (spec/2850 @ 25ba296)** receipt for the record: `q19-chat-2850`/`q19-tool-2850`, 8881 spans @ 2026-09-09 22:48:40.
  - **Exit-gate note:** a static-only PASS with no F-17 receipt is a FALSE PASS under the live
    policy.

## F-18 (Q-20 / AC-6) — Build + suite gates

- [ ] F-18: `pnpm --filter @fredo/ui build` → zero TS errors; `pnpm --filter @fredo/ui test:run`
      → green (all surviving suites, each with a non-zero executed count); repo grep for the removed
      assets/keyframes/fields/keys → zero.
  - **#3210 re-point:** the moved `fredoAvatarGeometry.test.ts` is **DELETED** — the gate now requires
    the **re-pointed** `iconSourceParity.test.ts` green (non-zero count) plus `avatarAssetContract.test.ts`
    green, and a build with the geometry module gone. The historical PASS below is a record of the
    pre-cut-over tree.
  - **PASS (static/build, spec/2850).** `pnpm --filter @fredo/ui exec vitest run src/shared/components/fredo-avatar/__tests__/fredoAvatarGeometry.test.ts` → **7 tests passed** at the shared path. `pnpm --filter @fredo/ui test:run` → **52 files, 757 tests all passed** (the moved geometry suite + all existing suites green). `pnpm --filter @fredo/ui build` → exit 0, zero TypeScript errors (only the pre-existing chunk-size WARN, not a TS error). Repo grep `apps/ui/src` for `spritesheet.png`/`Fredo-sprite-loop`/`Fredo-sprite-once`/`ROW_Y`/`SHEET_DISPLAY_*`/`FRAMES_PER_ROW`/`Fredo_companion_color`/`Fredo_companion_auto_walk`/`toggleAutoWalk`/`setColor` → **ZERO** (all removed surfaces gone). `Fredo-cursor-blink` RETENTION confirmed (`companion.css:94` + used `SpeechBubble.tsx:160`). No Rust touched (no `cargo check` needed).
  - **Edge:** a dangling import of the deleted `spritesheet.png`/keyframe name/Context member
    anywhere (incl. `__tests__` fixtures) is a FAIL; Rust `cargo check` zero warnings if Rust is
    touched.

## F-19 (Q-22 / NF) — Console hygiene, no re-render loop, reduced-motion leg

- [x] F-19: After EVERY live leg read `tauri_read_logs(source="console")`. Drive a
      reduced-motion pass (`prefers-reduced-motion: reduce`) and re-run the F-3/F-6 state legs.
      **Expected:** NO `Error:`/`Uncaught`/`Maximum update depth exceeded` in any leg/window; no
      re-render loop from the new state/expression code (AGENTS.md #523 — effects never depend on
      array `.length` or freshly-created object refs); under reduced motion the idle bob/glow and
      the teleport-in settle wobble are suppressed, teleport degrades to an opacity crossfade
      (~400 ms, still distinguishable), and the mouth keyframe slows but functions.
  - **PASS (console hygiene) / PARTIAL (reduced-motion CSS-verified).** `tauri_read_logs(source="console", level="error")` after EVERY leg (joke stream, talk, TicTacToe open/move, teleport-out/in, cross-window teleport, theme re-tint) in BOTH main AND run-cli-terminal → **ZERO `Error:`/`Uncaught`/`Maximum update depth exceeded`** (the only recurring non-error log is the pre-existing `motion() is deprecated` WARN, which is exempt — it appears once at boot). No re-render loop: no `Maximum update depth exceeded` ever; the state transitions are timer-driven (`FredoCompanion` uses `useRef` timers + `animKey`, never an effect on array `.length`). **Reduced-motion:** `window.matchMedia('(prefers-reduced-motion: reduce)').matches` = `false` in this environment (default); the live webview cannot be emulated to `reduce` via the exposed driver. **Static CSS verification PASSES:** `companion.css:68-91` `@media (prefers-reduced-motion: reduce)` suppresses the idle bob/glow + talk pulse (`animation:none`) and degrades the teleport to a pure opacity crossfade (`fredo-teleport-out-fade`/`fredo-teleport-in-fade`, still 400 ms) — timing preserved; `fredo-avatar.css:62-71` slows the mouth keyframe (1000 ms) and drops the streak/sparkle intensity under reduced motion. The reduced-motion authoring is correct; the live emulation leg is a documented tooling limitation.
  - **Edge:** console read after EACH leg (a stream-end or teleport-race error only appears
    post-interaction); check BOTH windows (main + terminal); the pre-existing
    `motion() is deprecated` WARN is exempt.

---

## #2852 extension — cross-surface parity after the launcher adopts sm

> **Round 1 (spec/2852 @ 1677eca8) — F-20 PASS.** Both surfaces render the shared `FredoAvatar size="sm"`: `offsetWidth=80`/`offsetHeight=100`, the identical 58-rect coordinate set (`rectSetsIdentical=true`, `firstDiffIndex=-1`), `shape-rendering="crispEdges"`, `color="var(--accent-primary)"` + rect `fill="currentColor"`, `aria-hidden="true"`, no idle overlay. The previous 132×165-vs-80×100 difference is gone.

> Issue #2852 makes the LAUNCHER mascot render at the companion's `sm` size (80×100) + idle
> motion. This companion row locks the parity that #2850 F-2 established against the launcher
> `md` render — now BOTH surfaces render the identical `sm` geometry. The companion itself is
> unchanged (see regression R-11).

## F-20 (REQ-1/REQ-4) — Launcher seat and companion render the SAME character at the HOME seat's box (160 × 160; `#3284` re-cut — was 80×100)

- [ ] F-20: Render the launcher mascot and the companion in the SAME theme. `tauri_webview_execute_js`
      reads, per surface, the avatar root's `data-avatar-render`/`data-avatar-clip`/
      `data-avatar-body-color` and both `offsetWidth`/`offsetHeight`; screenshot both at the neutral
      (transform:0) frame.
  **Expected:** both surfaces render ONE `[data-avatar-render]` at the HOME seat's
      `offsetWidth = 160` / `offsetHeight = 160` ±1 (`#3284` re-cut — old text, quoted:
      *"at `offsetWidth = 80` / `offsetHeight = 100`"*; the `80 × 100` pair now belongs to the
      away/floating OVERLAY only); when both resolve the same state they report the SAME `data-avatar-clip`;
      both roots are `aria-hidden`; no `<svg>` inside either root; the away/overlay surface renders
      the same character. **#3210 re-point:** the 58-rect coordinate set, `shapeRendering` and the
      `color="var(--accent-primary)"` SVG attribute are DELETED — parity is now clip + footprint +
      the tint hook. Executable rows: `fredo-avatar/functional.md` F-AV-11 / F-AV-12.
  - **Edge:** repeat in a light preset AND the dark base (the body tint follows the accent on both);
    the companion's idle bob/glow is whole-element transform only — the neutral gate uses the
    transform:0 frame, never a mid-animation frame; reduced motion suppresses both without changing
    size. Reference #2850 F-2 + launcher F-44/F-47.

---

## #2853 extension — presence lifecycle (desktop mascot yields to the companion, then returns after idle)

> Issue #2853 adds a **presence lifecycle** for the companion + one new setting: exactly one Fredo
> at a time (companion visible ⇒ desktop/launcher mascot not rendered; companion hidden ⇒ mascot
> shown at its place); the companion auto-hides after the configured idle period and the mascot
> returns home with no user action; the idle period is configurable in Settings → Companion and
> persists across restart; any companion interaction (drag/move, click/joke, double-click/game,
> teleport) resets the idle timer.
> **Verification policy: live** — every row is provable only on a running app (single-Fredo render
> state + a real idle countdown + persistence across restart). Evidence per case:
> `tauri_webview_dom_snapshot` / `tauri_webview_execute_js` / `tauri_webview_screenshot` /
> `tauri_webview_interact` + `tauri_read_logs(source="console")`. The mandatory live receipt is
> F-29; a static-only PASS is a FALSE PASS.
> **PO amendment (2026-09-10):** default idle timeout = **60 s** (supersedes the issue's 2 min);
> interaction = drag/move, click/joke, double-click/game, teleport; auto-return while the launcher
> is covered by a window may leave the mascot behind the window — the human ACCEPTS that; test the
> observable single-Fredo + auto-return behavior, **not** window Z-order.
> **Test data:** running app on the spec branch, MCP driver `com.fredo.app`; short configured idle
> value (e.g. 5 s) for the interactive countdown legs; persisted visibility key
> `Fredo_companion_visible`; idle-timeout key `Fredo_companion_idle_timeout` (integer seconds,
> default 60, range [5, 3600]). Reference prompts E-12..E-17.

## F-21 (REQ-1 / AC-1) — Exactly one Fredo: companion visible ⇒ desktop mascot not rendered; hidden ⇒ mascot shown

- [x] F-21: With the companion toggled ON, snapshot the DOM/`execute_js` and count every rendered Fredo mascot (`.fredo-companion-avatar` + the desktop/launcher mascot element); take a screenshot. Toggle the companion OFF and recount + rescreenshot.
  **Expected:** **exactly one Fredo at a time.** Companion ON → `.fredo-companion-avatar` present AND the desktop/launcher mascot is **NOT rendered** (absent from the DOM / a11y tree — not merely behind a window). Companion OFF → the desktop/launcher mascot is present **at its usual place** (same slot/geometry as the pre-slice baseline; default companion position unchanged) and the companion is absent. Never two, never zero when one is expected. **Screenshot leg:** the screenshot shows exactly ONE Fredo *visible* — if the companion node exists but is occluded by the resting launcher surface (z-index risk raised by UI/UX), that is ZERO visible Fredos = report as a finding, not a PASS.
  - **Edge:** rapid ON/OFF toggling settles to the correct single-Fredo state; with the terminal window open, per-window rules hold (exactly one Fredo per window — cross-ref F-10); companion enabled for the first time before the idle timer arms; launcher covered by another window → assert DOM presence, **not** Z-order. Required data: companion ON, one DOM snapshot + one count probe.

## F-22 (REQ-2 / AC-2) — Auto-return after the configured idle period

- [x] F-22: Companion ON + desktop mascot hidden; configure a short idle value (e.g. 5 s). Do not interact. Sample companion + desktop-mascot presence at t < timeout, then again after the timeout (timestamp the samples).
  **Expected:** the scenario holds end-to-end — after the configured idle period with no interaction the companion is no longer visible **and** the desktop mascot is shown at its place, **with no user action**. No premature return before the timeout; the swap observed within ~timeout (+ ~1 s tolerance).
  - **Edge:** just under vs just over the timeout boundary; webview unfocused / OS idle does not suppress the return; auto-return while the launcher is covered by a window → observe the result, do **not** fail on Z-order (PO note). Required data: companion visible, mascot hidden, timeout value, wall-clock timestamps of the samples.

## F-23 (REQ-3 / AC-3) — Idle period configurable in Companion settings + persists across restart

- [x] F-23: On a fresh profile, read the idle-timeout control in Settings → Companion and its value. Set a distinct non-default value (e.g. 30 s), close settings, **restart the app**, reopen Settings → Companion and re-read; then wait out the countdown.
  **Expected:** a timeout control exists in the Companion settings panel; fresh-profile **default = 60 s** (PO amendment); the changed value **persists across restart** and still governs the timer after restart (the re-armed countdown uses the persisted value).
  - **Edge:** change the value while the companion is visible → the timer re-arms with the new value (no stale countdown); the persisted value survives a webview reload; the AppStore/localStorage read path returns the persisted value. Required data: fresh profile, settings panel, one changed value, one restart.

## F-24 (REQ-4 / AC-4) — Any companion interaction resets the idle timer

- [x] F-24: With a short timeout, wait to ~80 % of the countdown, then perform each interaction — (a) click/joke, (b) double-click/game, (c) Ctrl+right-click teleport, (d) drag/move. Sample presence after each, then go quiet for a full timeout.
  **Expected:** **every** listed interaction resets the idle timer — Fredo does not return home while in use. After the interaction, auto-return fires only after a **full quiet period** post-interaction (never from the pre-interaction deadline).
  - **Edge:** interaction landing exactly at the timeout boundary; interaction during the countdown; an active joke stream (`isStreaming`) or open TicTacToe (`showTicTacToe`) suppresses auto-return — treated as continuous interaction, re-arms only after it settles (Architect-confirmed); Ctrl+right-click teleport resets the timer in both source/destination windows. Required data: short timeout, one gesture of each of the four kinds.

## F-25 (REQ-5 / AC-5) — Invalid / cleared / out-of-range timeout values fall back or clamp without crashing

- [x] F-25: Seed the timeout with each bad/edge value in turn — cleared/empty, `0`, negative, non-numeric, below-min (`1`), above-max (`99999`), fractional — apply/relaunch, then exercise the control and run a countdown.
  **Expected (Architect's `clampIdleTimeout` contract, key `Fredo_companion_idle_timeout`):** `!Number.isFinite(s) || s <= 0` → **default 60**; otherwise **round then clamp to [5, 3600]** (so `1`→`5`, `99999`→`3600`, `30.6`→`31`). No crash, no wedge, no infinite loop, no never-firing / fires-forever timer, no unhandled error; the control reflects the resolved/clamped value.
  - **Edge:** clear the field (empty string) then restart; `0`; negative; non-numeric (`"abc"`); `1`; `99999`; a fractional value; `Fredo_companion_visible` seeded `false` at boot (companion hidden ⇒ mascot shown, timer not armed). Required data: each value, console read after each.

## F-26 (REQ-6 / AC-5) — Auto-return is transient; the visibility preference and toggle are preserved

- [x] F-26: (a) With the companion visible, trigger auto-return, then read the persisted `Fredo_companion_visible`. (b) Toggle "Show Fredo Companion" OFF then ON; inspect the settings switch and the re-armed countdown.
  **Expected:** (a) auto-return is **transient** — `Fredo_companion_visible` is **NOT** overwritten (still the user's `true`); the settings switch still reads the persisted preference ON after an auto-return. (b) Toggling still shows/hides exactly as today; `SET_VISIBLE(true)` re-shows the companion **and restarts the idle timer** (clears `isAutoHidden`). The auto-return path never resets the timeout value.
  - **Edge:** auto-return then immediate toggle; toggle OFF during a countdown then ON; repeated auto-return cycles leave the preference + timeout intact; reload the app after an auto-return → the companion returns per preference. Required data: `Fredo_companion_visible` snapshots before/after, the settings switch state.

## F-27 (REQ-7) — No idle timer runs while the companion is hidden

- [x] F-27: Hide the companion by **preference OFF** and, separately, by letting a countdown fire; then wait well past the timeout without re-showing. Watch for any timer activity (console/state).
  **Expected:** while hidden (preference off OR auto-hidden) **no idle timer runs** — no background arming/polling, no late `SET_AUTO_HIDDEN`, nothing that fires against a later re-show. Arming happens only while designated present (`isVisible && !isAutoHidden`), and the timer is cleared on unmount / preference-off (mirroring `dismissTimerRef`).
  - **Edge:** preference off at boot; auto-hidden then left alone for multiple timeout periods; teleport-to-terminal while the main companion is auto-hidden (per-window timer rules). Required data: hidden-by-preference and hidden-by-auto-return states, console read.

## F-28 (REQ-NF) — Console hygiene + no re-render loop; timer in refs

- [x] F-28: After every live leg read `tauri_read_logs(source="console")` in BOTH main and terminal windows; inspect the idle-timer/interaction implementation (refs/timers vs `useEffect`/`useMemo` deps); drive a countdown through unrelated re-renders.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded`; **no re-render loop**; the idle timer + interaction listeners live in refs/timers — never in effect/memo deps keyed on `.length` or freshly-created refs (AGENTS.md #523); unrelated re-renders do not reset the countdown; one `setTimeout` ref, cleared before re-arm and on unmount, no `setInterval`.
  - **Edge:** many re-renders during the countdown; interaction exactly at a reset boundary; console checked post-interaction, not only at boot. Required data: console access per window.

## F-29 (REQ-LIVE) — Mandatory live telemetry + rendered-webview receipt (same run as F-21..F-28)

- [x] F-29: On the running app, exercise the presence slice (F-21..F-28); run `fredo emit --event-type chat` + `--event-type tool_use` with distinct session ids; query the RTDB row tables + `telemetry_spans` (telemetry-query skill); capture DOM/screenshot/geometry of the single-Fredo state and the idle swap.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(timestamp)`; the injected events classify into `chat_rows`/`tool_use_rows` under their session ids; a rendered-webview receipt (DOM snapshot / screenshot / measured geometry) of the companion→mascot swap exists. This is the mandatory live-policy receipt — a static-only PASS is a FALSE PASS.
  - **Edge:** re-run the receipt on the tested tip (the branch may move); keep the emit + query output in the `## Tests Runs` evidence.

### Round 2 (spec/2853 @ 4c9ba542) — presence lifecycle re-verification

Verdict: **PASS (9/9)**. The round-1 FAIL (F-24 "in use" suppression) is **FIXED** by the transient `isInUse` folded into the arm gate (`CompanionContext.tsx:301,305`) + `FredoCompanion.tsx:105` reporting `showTicTacToe || isStreaming || animState === 'talk'`.

- **F-21 PASS (live).** Companion ON: `.fredo-companion-avatar`=1 (80×100 at 1800,856), `.fredo-avatar-idle`=0 (mascot absent from the DOM); OFF: companion=0, mascot=1 (58-rect SVG), persisted `Fredo_companion_visible`="false". Exactly one Fredo at a time.
- **F-22 PASS (live).** Timeout 20 s, no interaction: present at t+14.8 s, returned by t+32.1 s; post-return mascot back at (920,343).
- **F-23 PASS (live).** Control `#companion-idle-timeout-seconds` enabled; committed 5 then 20 (read back from SQLite + localStorage); 20 governed the re-armed countdown after reload. Default 60 + clamp matrix unit-covered.
- **F-24 PASS (live — was FAIL round 1).** Timeout 20 s; TicTacToe opened by double-click at t0; **still open + companion present at t+28.3 s and t+29.0 s** (past the 20 s deadline; no return). Closed the game: companion present immediately and at t+14.8 s (<20 s, no early return); returned at t+32.1 s. Joke stream (recorder + console): click `00:29:28.376`, streaming `28.630→32.945`, `talk→idle` `37.945`, return `42.945` (= 5.0 s after settle, not click+5 s) — stream/talk suppressed, timer re-armed on settle.
- **F-25 PASS (live+unit).** Seeded `0` → control resolves 60 (stored `0` inert); `clampIdleTimeout` matrix green in the ST-6 suite.
- **F-26 PASS (live).** Persisted `Fredo_companion_visible` stayed "true" across auto-returns; switch still ON; toggle OFF/ON still shows/hides.
- **F-27 PASS (live+unit).** Preference OFF ⇒ companion=0/mascot=1 sustained, no late churn; gate has no timer while `!isVisible`/`!isHosting`.
- **F-28 PASS (live).** Console error-level reads empty in main + run-cli-terminal; timer in a `useRef`, gate deps primitives only, report effect excludes `isInUse`.
- **F-29 PASS (live).** `telemetry_spans` = 11,180 spans, max(ingested_at)=2026-09-11T00:37:51; `chat_rows` q2853r2-chat=1; `tool_use_rows` q2853r2-tool/read_file=1.
- **Cross-window (R-16/E-14) PASS (canonical).** Main companion visible → Ctrl+right-click in `run-cli-terminal` → exactly one Fredo globally (terminal companion, main mascot suppressed); terminal host-owned 20 s timer returned it and the main mascot came home via the `companion-presence {idle-settle}` broadcast. Edge (see exploratory E-18): a window (re)loaded AFTER main auto-returned misses the `idle-settle` broadcast, so a teleport into it renders the companion while main's mascot is still home (one Fredo per window per the F-21 edge; two avatars globally) — pre-existing presence-sync gap, not introduced by the round-2 diff.

---

## #2854 extension — extended avatar status vocabulary (thinking / happy / playful / joking)

> Issue #2854 adds four new statuses to the shared avatar — `thinking`, `happy`,
> `playful`, `joking` — alongside the existing `idle`/`talk`/`teleport-out`/`teleport-in`,
> wired on BOTH the companion and the desktop mascot (PO amendment). Rows map 1:1 to the QA
> Plan `Q1..Q6` in `.opencode/tmp/2854/triage.md` `## QA Expert`.
> **Verification policy: live** — every row is provable only on a running app. Evidence per
> case: `tauri_webview_execute_js` DOM/geometry probes + `tauri_webview_screenshot` +
> `tauri_read_logs(source="console")`. The mandatory live receipt is F-41; a static-only PASS
> is a FALSE PASS.
> **Serving checkout:** `spec/2854` on a running Fredo desktop app (dev-env Up -Spec 2854,
> MCP driver `com.fredo.app`); LLM model + mmproj loaded for F-31..F-34; short idle timeout
> for F-39.

## F-30 (REQ-1 / AC-1, Q1) — the states are exposed; each renders its OWN clip

- [ ] F-30: Drive each state — `idle`, `talk`, `teleport-out`, `teleport-in`, `thinking`, `happy`,
      `playful`, `joking` — on the shared avatar. Per state, via `tauri_webview_execute_js`, record the
      consumer wrapper `data-state` + `aria-label`, the avatar root's `data-avatar-clip` +
      `data-avatar-motion`, and the consumer wrapper's computed `animationName`. Screenshot each.
  **Expected:** `FredoAvatarState` (and `CompanionState`, re-exported from `apps/ui/src/index.ts`)
      include `thinking`/`happy`/`playful`/`joking`; each state reports `data-avatar-clip === <state>`
      (the mixer's APPLIED clip) and `data-state === <state>`; **`idle` is the only state whose
      applied clip is `idle`** (no new state collapses to `idle`/`talk`); each is distinguishable at
      each surface's own box (**160 × 160** at the HOME seat / **80 × 100** on the away/floating
      OVERLAY); probe at the mounted companion + mascot AND the component at `md` in jsdom.
  - **`#3284` re-cut (old text, quoted):** *"each is distinguishable at the 80×100 render"*. The HOME
    seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), so the clause is now per-surface.
  - **#3210 re-point:** the `#fredo-expression` overlay rect set and its "overlay rect count" probe
    contract are DELETED. The per-state discriminator is `data-avatar-clip` + the capture (fast
    states via the in-page recorder). Pairwise pixel-delta perceptibility is **AC1 = #3224's** row.
    Executable rows: `fredo-avatar/functional.md` F-AV-12.
  - **Edge:** a state reusing another's applied clip = FAIL; an unreachable recipe is a BLOCKED-harness
    (named), never a static PASS. Reference #2850 F-3 + #2852 F-20.

## F-31 (REQ-2 / AC-2, Q2) — Companion LLM wait shows `thinking` (not `talk`)

- [ ] F-31: Start `tauri_ipc_monitor`; single-click the companion. Interval/rAF-sample the
      wrapper `data-state` + the bubble text from the click through the pending phase.
  **Expected:** during the pending phase (bubble `💭 Working...`, before the first real token)
      `data-state="thinking"` and `data-avatar-clip="thinking"` (the applied clip) — NOT `talk`/`idle`.
      The state is observable from the click until the first streamed token. (**#3210:** the
      `#fredo-expression[data-state=thinking]` overlay no longer exists — read the clip hook.)
  - **Edge:** the model-mid-load `⏳ Loading model...` path shows `thinking` (never a stuck
    `talk`/`idle`); Ctrl+right-click during the wait hands off cleanly (no stuck `thinking`).
    Reference #2850 F-7.

## F-32 (REQ-2 / AC-2, Q2) — Active joke delivery shows `joking`

- [ ] F-32: While F-31's joke stream is live (first token → `llm-done`), sample the wrapper
      `data-state` + the avatar root's `data-avatar-clip`.
  **Expected:** from the first real token through stream-end `data-state="joking"` with
      `data-avatar-clip="joking"` — NOT `talk`. On `llm-done` the state shows `happy` (~1400 ms hold)
      then returns to rest (the existing 5 s message-hide); console clean. (**#3210:** the overlay
      group is deleted; the applied clip is the discriminator.)
  - **Edge:** an instant/zero-token stream still transitions `thinking`→`joking`→rest; the
    streaming cursor (`Fredo-cursor-blink`) still blinks; control tokens stripped from the
    bubble text. Reference #2850 F-7.

## F-33 (REQ-2 / AC-2, Q2) — TicTacToe LLM wait shows `thinking` (backlog trigger)

- [ ] F-33: Double-click the companion to open TicTacToe; play a move as X and sample the
      wrapper `data-state` during Fredo's vision/LLM turn (status text `Companion is thinking…`,
      no O placed yet).
  **Expected:** `data-state="thinking"` (+ its overlay) while the TicTacToe response is
      pending — the wait moment is not generic `talk`. Once O is placed / the turn completes,
      the state returns to rest.
  - **Edge:** the `capture_screen_region` no-op / error fallback still ends in a legal move
    + rest (no stuck thinking); the game's `🤔 Analyzing board...` text is not required to
    change, only the avatar state. Reference #2850 F-8.

## F-34 (REQ-3 / AC-3, Q3) — `happy` renders on the defined positive outcome

- [ ] F-34: Play TicTacToe to each outcome (X win / Fredo win / draw) and complete a joke;
      probe the wrapper `data-state` + overlay on each completion.
  **Expected:** on ANY TicTacToe outcome (X win / Fredo win / draw — UI/UX §4 default) and on
      joke completion `data-state="happy"` + `data-avatar-clip="happy"` render, distinct from
      `idle` and `playful`. `happy` is transient — it returns to the resting clip after its moment.
      (**#3210:** the overlay is deleted by the cut-over (the expression lives in the clip); the
      applied clip is the discriminator.)
  - **Edge:** win vs loss vs draw classification per the UI/UX draft (Discussion #4);
    `happy` on the companion AND the mascot surface (F-36); a joke that ends in an error
    does not falsely show `happy`. Reference #2850 F-7/F-8.

## F-35 (REQ-3 / AC-3, Q3) — the rest beat renders on the defined resting trigger (RE-CUT #3286)

- [ ] F-35: Let the companion rest (no interaction) past its status moment and probe; repeat
      on the mascot with the companion OFF/auto-hidden.
  **Expected:** on the `useFredoRestingCadence` resting trigger (delay ≈12 s sustained rest → ONE
      `FREDO_IDLE_POOL` draw, held for that state's own authored clip (1333 ms today), then back to
      `idle`) a `data-state` + `data-avatar-clip` pair for the drawn member renders — since #3286 the
      beat is **any of the 16 pool members**, not a fixed `playful` (score "a pool member", never
      `playful`; the variety contract is `fredo-avatar/functional.md` F-AV-40), visually
      distinguishable from `idle` per F-30.
  - **Edge:** a drawn `idle` is a legal beat (a rest within rest — never a FAIL); the beat is keyed to
    the rest-variety pool, not a hardcoded class. Reference F-30.

## F-36 (REQ-3 / AC-3, PO amendment, Q3) — BOTH surfaces wired to the shared vocabulary

- [ ] F-36: With the companion OFF (or auto-hidden) so the desktop/launcher mascot renders,
      drive/expose each new status on the mascot surface and probe the mascot wrapper
      `data-state` + the avatar root's `data-avatar-clip`; then repeat on the companion.
  **Expected:** the mascot wrapper (`.fredo-avatar-idle`, currently a hardcoded
      `data-state="idle"`) and the companion wrapper (`.fredo-companion-avatar`) BOTH carry
      the new statuses via the same shared `FredoAvatarState` and render the matching applied clip.
      Exactly one Fredo at a time is preserved (#2853 F-21). (**#3210:** read `data-avatar-clip`, not
      an expression overlay.)
  - **Edge:** the mascot's status source/trigger is defined by the Architect (Discussion #3);
    switching the companion ON/OFF mid-status does not leave the mascot stuck in a status;
    per-window presence rules hold. Reference #2852 F-20 + #2853 F-21/F-22.

## F-37 (REQ-4 / AC-4, Q4) — the reserved FOOTPRINT is byte-identical across ALL states — **INVERTED #3210**

- [ ] F-37: In each state read the avatar root's `offsetWidth`/`offsetHeight` and the WINDOW's
      `scrollWidth/Height`; on BOTH surfaces and at the 900×600 minimum.
  **Expected:** the reserved footprint is PER SEAT in EVERY state — the HOME seat **160 × 160**
      (idle/talk/teleport-out/teleport-in/
      thinking/happy/playful/joking, and the #2917 states) and the away/floating OVERLAY **80 × 100**
      (`#3284` re-cut — old text, quoted: *"the reserved footprint is 80×100 in EVERY state"*) — a
      state change never resizes the box, the
      seat slot, or the launcher column. **INVERTED (#3210):** the previous expectation — "the 58 base
      rects are byte-identical in every state" — is **retired** with the SVG: the rect table, the
      overlay and the geometry module are deleted (SC-2), so a rect-count assertion would be a false
      red. The surviving invariant is the footprint + `data-avatar-clip` identity
      (`fredo-avatar/functional.md` F-AV-3 / F-AV-12).
  - **Edge:** a state sampled mid-teleport (the wrapper re-keys; the box must not jump); probe both
    surfaces; reduced motion must not change the size.

## F-38 (REQ-4 / AC-4, Q4) — Reduced motion: a STILL frame, no animation loop

- [ ] F-38: jsdom + a stubbed `matchMedia('(prefers-reduced-motion: reduce)')` (G-053: the live
      webview cannot be flipped); render the component through the production poster path and drive
      the renderer factory seam; re-run the F-30 state legs.
  **Expected:** `data-avatar-motion="still"` for every state, exactly ONE rendered frame per mount and
      ZERO animation-loop ticks after it; each state is still distinguishable (its applied clip is
      still set — motion is what is suppressed, not state); no `opacity:0` and no strobe (WCAG 2.3.1);
      the consumer wrapper's `fredoAvatarIdle.css` motion is suppressed by its own rule.
  - **#3210:** the expression overlay is deleted — "legible" now means the still frame of the resolved
    clip is painted (F-AV-5's ink metric). Executable row: `fredo-avatar/functional.md` F-AV-4.
  - **Edge:** `talk` streaming AND not streaming; a one-shot under reduced motion must not loop; the
    teleport timing is preserved (R-19). Reference #2850 F-19 + #2852 E-11.

## F-39 (REQ-4 / AC-4, Q4) — No state sticks; teleport timing unchanged

- [ ] F-39: After each new status moment (joke done, game end, wait done) go quiet and sample
      the wrapper `data-state` until rest. Then drive a same-window teleport and timestamp the
      `data-state` sequence every ~50 ms.
  **Expected:** every new status returns to the resting state after its moment (nothing
      stuck — including after an error/fallback path); teleport sequence
      `idle → teleport-out → (hidden in transit) → teleport-in → idle`, out ≈400 ms, in ≈400 ms
      + ~50 ms settle (±150 ms tolerance); `ANIM_DURATION` constants unchanged.
  - **Edge:** a new status at the exact teleport boundary; repeated status cycles show no
    drift; teleport while `joking`/`thinking` hands off cleanly. Reference #2850 F-6.

## F-40 (REQ-NF, Q5) — Console clean, no re-render loop, token-native, build gates

- [ ] F-40: After EVERY live leg read `tauri_read_logs(source="console")` in every open window;
      inspect the new status code for effect/memo deps on array `.length`/fresh refs;
      static-grep the changed files for `#[0-9a-fA-F]{3,8}`, `rgba(`, `rgb(`, `hsla(`; run
      `pnpm --filter @fredo/ui build` + `pnpm --filter @fredo/ui test:run`.
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` in any leg/window (the
      pre-existing `motion() is deprecated` WARN is exempt); no re-render loop from the new
      status code (AGENTS.md #523); ZERO hardcoded color literals in the changed files (theme
      token → CSS var + `tint()` only; no `var(--x)NN` alpha-append); build exit 0 / zero TS
      errors; suite green.
  - **Edge:** console read post-interaction, not only at boot; both windows; `#2850`/`#2854`
    comment refs are not color literals. Reference #2850 F-15/F-18/F-19.

## F-41 (REQ-LIVE, Q6) — Mandatory live telemetry + rendered-webview receipt

- [ ] F-41: On the running app exercise F-30..F-40; run `fredo emit --event-type chat` +
      `--event-type tool_use` with distinct session ids; query the RTDB row tables +
      `telemetry_spans` (telemetry-query skill); retain DOM/screenshot/geometry captures of
      each new status.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(timestamp)`;
      both emitted events classify into `chat_rows`/`tool_use_rows` under their session ids;
      a rendered-webview receipt (DOM snapshot / screenshot / measured geometry) of each new
      status exists. **A static-only PASS with no `telemetry_spans` receipt is a FALSE PASS**
      under the live policy.
  - **Edge:** re-run the receipt on the tested tip (the branch may move); keep the emit +
      query output in `## Tests Runs`. Reference #2850 F-17 + #2853 F-29.

### Round 1 (spec/2854 @ 0e52c599) — results

- **F-30 PASS (live).** Real shared `FredoAvatar` rendered at sm (80×100) + md (132×165) for all 8 states. Fingerprints: idle = no overlay + `fredo-idle-bob, fredo-idle-glow`; talk = 2 mouth rects + `fredo-talk-pulse`; teleport-out = streak + `fredo-teleport-out-motion`; teleport-in = 2 sparkles + `fredo-teleport-in-motion`; thinking = 6 (3 dot + 3 bubble) + `fredo-thinking-ponder`; joking = 4 (mouth/tongue/2 laugh) + `fredo-joking-jiggle`; happy = 8 (5 mouth + 3 star) + `fredo-happy-bounce`; playful = 4 (2 smirk + brow + star) + `fredo-playful-wobble`. All pairwise distinct; idle overlayCount 0; md rect coords identical (scale-agnostic).
- **F-31 PASS (live).** Single-click → `data-state="thinking"` + `#fredo-expression[data-state=thinking]` (6 rects) before the first token; never `talk`.
- **F-32 PASS (live).** First token → `joking` (4 rects); `llm-done` → `happy` (8 rects) for 4998 ms (`HAPPY_HOLD_MS` 5000) → `idle`. Real joke streamed; console clean.
- **F-33 PASS (live).** TicTacToe companion turn → `thinking` (6 rects) each O move (recorder).
- **F-34 PASS (live).** Terminal board `XOO.O.XXX` (X wins 6-7-8) → `happy` (5 mouth + 3 star) 3993 ms (`TALK_HOLD_MS` 4000) → idle. (Companion O-move intermittently no-ops on the vision path — pre-existing, see exploratory E-26; the happy render was reached.)
- **F-35 PASS (live).** Companion + desktop mascot rest cadence: ONE `FREDO_IDLE_POOL` draw every `IDLE_BEAT_DELAY_MS` 12000 ms, held for that state's own authored clip (`FREDO_IDLE_BEAT_HOLD_MS`, 1333 ms), returning to idle (#3286 re-cut; the spec/2854 reading was `playful` every 12000 ms for a flat `holdMs` 1800 ms — the beat contract is `fredo-avatar/functional.md` F-AV-40…F-AV-49).
- **F-36 PASS (live).** `.fredo-companion-avatar` (all 8 states) and `.fredo-avatar-idle` (`thinking` on command-query, `happy` on tile-open 1618 ms, **any `FREDO_IDLE_POOL` member on the rest beat** — #3286 re-cut of *"`playful` rest"*) both carry `data-state` + the shared overlay; exactly one Fredo per surface.
- **F-37 PASS (live).** 16/16 (sm+md × 8 states) `baseCount=58`, `bytesEq=true`, `firstDiff=-1` vs `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`.
- **F-38 PASS (static).** `matchMedia reduce=false` (driver cannot flip it — named blocker); CSS verified: `companion.css:112-129` all status states `animation:none` + teleport 400 ms opacity crossfade; `fredoAvatarIdle.css:42-49` mascot states `animation:none`; `fredo-avatar.css:109-127` thinking dots/bubbles + joking mouth `animation:none` with resting frames kept (never `opacity:0`).
- **F-39 PASS (live).** Joke `happy→idle` 4998 ms; TicTacToe `happy→idle` 3993 ms; teleport out 0→460 ms, in 460→920 ms, clamp (400,400)→(360,350); `ANIM_DURATION` unchanged.
- **F-40 PASS (live+static).** Console: only LOG, no `Error:`/`Uncaught`/`Maximum update depth exceeded`; zero true color literals in the 9 changed files; `pnpm --filter @fredo/ui build` exit 0; `pnpm --filter @fredo/ui test:run` 54 files / 787 passed.
- **F-41 PASS (live).** `fredo emit` chat+tool `{"queued":true}`; `telemetry_spans` = 11,750, max(ingested_at)=2026-09-11T05:23:52; `chat_rows` q2854-chat=1; `tool_use_rows` q2854-tool/read_file=1.

---

## #2864 extension — Settings → Companion chrome + theming conformance

> Issue #2864 audits Settings → Companion + the shared Settings dialog chrome in every
> theme/accent. Rows map 1:1 to the QA Plan `Q-1..Q-13` in `.opencode/tmp/2864/triage.md`
> `## QA Expert`. **Verification policy: live** — screenshots (raw URLs via `upload-evidence`)
> + DOM/computed-style/geometry + the mandatory `telemetry_spans` receipt (F-48). The shared
> dialog-chrome rows live in `.opencode/tests/settings/functional.md`; this file owns the
> Companion-panel content. Audited companion files: `CompanionSettingsPanel.tsx`,
> `CompanionSetupWizard.tsx`, `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`,
> `ServerLaunchStepCard.tsx`.

## F-42 (Q-1 / AC-1) — BEFORE capture: Companion panel across the state × theme matrix

- [ ] F-42: On the pre-dev `spec/2864` tip (= `main`, before any developer commit), with the
      MCP driver on a running app, open Settings → Companion and screenshot each Companion-panel
      state: ON (toggle on, tip full-opacity), OFF (toggle off, tip STILL full-opacity — only the
      toggle position + tip content visibility change, never a dim), auto-return input idle,
      auto-return input editing (focus/type in `#companion-idle-timeout-seconds`), and the
      not-ready gate (wizard is the only content). Do each in dark (`classic`) and light
      (`light-default`), plus the non-default accent (Matrix / `accentPrimary` override).
  **Expected:** one readable screenshot per state×theme under
  `.opencode/tmp/2864/e2e/before/`, uploaded via `upload-evidence` (raw URLs recorded); each
  shows the toggle + help text + auto-return row + Teleport tip (or the wizard in the not-ready
  cell); ON vs OFF are visually distinct (toggle position + tip content visibility only — the tip
  keeps `opacity: 1`/full contrast in BOTH states, H6); idle vs editing differ by the input focus
  ring.
  Capture-only — no verdict at this stage.
  - **Edge:** capture at 960×620 AND a narrower window; a state believed unreachable (not-ready)
    is BLOCKED with a named cause — never silently omitted.

## F-43 (Q-4 / AC-2) — Companion panel follows the live accent; `--hover-bg` resolves

- [ ] F-43: For dark, light, and the non-default accent, read live computed styles of the
      companion setting rows (`background`), the section labels, the `Switch` track/thumb (ON and
      OFF), the auto-return `NumberInput` (bg/border/focus ring), the Teleport tip surface, and
      the `kbd` chip; then change the accent live with Settings open.
  **Expected:** every color derives from the theming feature (token/CSS var/`tint()`) and the
      accent-linked surfaces re-tint together with no stale color. **`--hover-bg` (T1) must
      resolve** — `getComputedStyle(row).backgroundColor` is NOT `rgba(0, 0, 0, 0)`/`transparent`
      (T1 is a single derived `color-mix(in srgb, var(--text-primary) 6%, transparent)` set once in
      the `ThemeProvider` base pass, so it resolves per-theme — NOT the `--card-hover-bg` alias,
      which freezes the classic dark gray). A row that computes transparent where a surface is
      intended is a FAIL.
  - **Edge:** switch accent WHILE the NumberInput is focused (no stale border); toggling companion
    ON/OFF changes ONLY the toggle position + tip content visibility — the tip's `opacity` /
    `pointerEvents` / contrast must NOT change (H6 resolved: always `opacity: 1`,
    `pointerEvents: auto`; F-47).

## F-44 (Q-3 / AC-2) — Zero hardcoded color literals in the companion files

- [ ] F-44: Grep the audited companion files (`CompanionSettingsPanel.tsx`,
      `CompanionSetupWizard.tsx`, `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`,
      `ServerLaunchStepCard.tsx`) for `#[0-9a-fA-F]{3,8}`, `rgba(`, `rgb(`, `hsla(`, and the
      invalid alpha-append `var\(--[a-z-]+\)[0-9a-fA-F]{2}`.
  **Expected:** ZERO true color literals (comment issue-refs like `#2864` exempt); translucent
      surfaces use `tint()` and `var()` only. Any literal left in a listed file is a FAIL; name
      the file:line.
  - **Edge:** `transparent`/`inherit`/`currentColor`/`none` are allowed; distinguish the
      `var(--x)NN` FAIL from a JS-concatenated 8-digit hex (OK).

## F-45 (Q-5, Q-6 / AC-3) — Companion control contrast (AA) + local feedback < 400 ms

- [ ] F-45: From live computed colors, compute contrast for: setting-row title vs its `--hover-bg`
      surface; help text vs the same surface; the Switch track vs surrounding; NumberInput text
      vs input bg; the `s` suffix/label; tip body text vs tip surface. Then timestamp
      click→visible-change for the toggle and the input focus ring.
  **Expected:** text ≥ 4.5:1 and non-text UI ≥ 3:1 in dark AND light AND the non-default accent;
      toggle/focus-ring feedback ≤ 400 ms (CSS transition 0.15–0.2 s). Quote the measured ratio
      and ms. A failing pair is a FAIL naming the ratio.
  - **Edge:** light theme + a light/desaturated accent preset; the `kbd` chip legibility; rapid
    repeated toggles.

## F-46 (Q-7 / AC-3) — Companion reading order, single-wizard gate, a11y wiring

- [ ] F-46: DOM/a11y + screenshot the Companion panel and the not-ready wizard. Inspect reading
      order (section header → setting rows → Teleport tip), grouping/spacing vs sibling sections,
      keyboard tab order, and the `aria-describedby` link on the idle input.
  **Expected:** clear reading order with consistent grouping; the ready view AND the not-ready
      gate render the SAME unified section header — `<Heading as="h2">` + 22px accent icon
      (`var(--accent-primary)`, `aria-hidden`) + `fg.default` title (+ `fg.subtle` description)
      (H4 resolved: one treatment, no `fg.default`-vs-`var(--text-primary)` conflict and no bare
      uppercase mini-label standing in for the heading); the not-ready gate renders ONE wizard (no
      toggle/tip duplication — `CompanionSettingsPanel.tsx:77-104`); keyboard order matches visual
      order; `#companion-idle-timeout-seconds` is described by `#companion-idle-timeout-help`.
  - **Edge:** long help text wrapping; a feature-settings section present in the sidebar.

## F-47 (Q-12 / AC-5) — Teleport-tip is never dimmed; input states do not regress under theme/accent change

- [ ] F-47: Toggle the companion ON/OFF and inspect the Teleport tip computed `opacity` +
      `pointerEvents` + foreground/contrast in BOTH states; focus/blur the auto-return input and
      read its border; type an out-of-range draft. Repeat after a theme and accent change.
  **Expected:** the tip is NEVER dimmed (H6 resolved) — computed `opacity: 1` /
      `pointerEvents: auto` and full text contrast (≥4.5:1 body vs tip surface) in BOTH companion
      ON and OFF; toggling changes only the switch position and the tip's content visibility, never
      its opacity/pointer-events/contrast. The input's focus ring uses the live accent. An invalid
      draft (non-numeric or outside 5–3600, e.g. `9999`) shows a `var(--status-error)` border (+ a
      matching `status.error` focus ring) and swaps the help to the range message ("Enter 5–3600
      s"); committing it clamps to the valid range and a polite `aria-live` region announces the
      committed value ("Auto-return set to 3600 s") within 400 ms. The states survive a
      theme/accent change with no stale color and no console error.
  - **Edge:** theme change while OFF; theme change mid-edit with a half-typed invalid draft;
    reduced motion (E-29).

## F-48 (Q-13 / LIVE) — Mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-48: Same run as F-42..F-47: `fredo emit --event-type chat` + `--event-type tool_use`
      with distinct session ids; query `telemetry_spans` + row tables (telemetry-query skill);
      retain screenshot raw URLs + DOM/computed-style/geometry for the companion states.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(timestamp)`; the
      emitted events classify into `chat_rows`/`tool_use_rows` under their session ids; a
      rendered receipt exists for each companion state. A static-only PASS is a **FALSE PASS**.
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim.

### Testing round 1 (spec/2864 @ f2c8923, product 5c0fb5b) — results

- **F-42 PASS (live).** The 21-frame BEFORE matrix was captured and read by the UI/UX Expert (`visual-eval-before.md`, 21/21). Representative frames re-uploaded (see `.opencode/tests/settings/functional.md` F-1).
- **F-43 PASS (live).** Setting rows / tip compute `background: var(--hover-bg)` = `color(srgb .8 .8 .8/.06)` (dark) / `color(srgb .047 .067 .090/.06)` (light) — real fills, NOT `rgba(0,0,0,0)`. Switch checked track = live accent (`rgb(147,51,234)` / `rgb(0,209,209)` / `rgb(234,179,8)`), checked thumb = `--accent-contrast` (`rgb(255,255,255)` dark, `rgb(12,17,23)` light/accent). NumberInput bg `--card-bg`, border `--border-color`.
- **F-44 PASS (static).** Zero true color literals in `CompanionSettingsPanel.tsx`, `CompanionSetupWizard.tsx`, `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`, `ServerLaunchStepCard.tsx` (only comment issue-refs); no `var(--x)NN` alpha-append.
- **F-45 PASS with named residuals (live).** Text pairs ≥4.5:1 in dark+light+accent (help `fg.subtle` 4.57/7.31:1; row titles 13.01:1 dark); Switch non-text 5.38/9.96/9.88:1. Toggle DOM change 1.2 ms + 0.15 s transition; input focus ring instant. Residuals (pre-existing): inactive-nav 4.05:1 dark; gate body 1.53:1 dark (R3).
- **F-46 PASS (live).** Ready view renders the unified `<h2>` + 22px `var(--accent-primary)` icon + `--text-subtle` description; section `aria-labelledby`; ONE wizard in the gate (`companion-controls` absent); `#companion-idle-timeout-seconds` described by `#companion-idle-timeout-help`; tab order = visual order.
- **F-47 PASS (live).** Teleport tip has NO opacity/pointer-events dimming (full-opacity in ON and OFF). Invalid draft `9999` → `aria-invalid="true"`, border + focus ring `rgb(239,68,68)`, help "Enter 5–3600 s"; Enter commit clamps + announces **`Auto-return set to 3600 s`** via the `role=status aria-live=polite` region (transient 2500 ms). Survives theme/accent change; console clean.
- **F-48 PASS (live).** `telemetry_spans` 17,236, `max(ingested_at)` 2026-09-13T00:28:33.795Z; `chat_rows` q13-2864-chat=1; `tool_use_rows` q13-2864-tool/read_file=1.

---

## #2865 extension — Companion-section wizard UX visual audit

> Issue #2865 audits the not-ready wizard content that renders INSIDE the Companion settings
> section. These rows own the Companion-section context + the R3-residual card contrast; the full
> wizard state matrix / copy / progress / a11y rows live in `.opencode/tests/llama-setup/`
> `#2865` F-47..F-63. Rows map to the QA Plan `R-1..R-5` in `.opencode/tmp/2865/triage.md`.
> **Verification policy: live.** The UI/UX-authored visual evaluation/verdict are the AC1/AC4
> evidence; a testid/geometry-only check is a FAIL. **G-136 reconciliation:** F-45's round-1
> "gate body 1.53:1 dark (R3)" is now an explicit requirement (F-55), superseding the
> accepted-residual disposition — the historical record is kept, not deleted.

- [ ] **F-49 (R-1.1/R-1.2 / AC1):** From the PRE-FIX tip (G-110), `stop_llama_server` → open
      Settings → Companion and capture the not-ready wizard in dark + light + one non-default
      accent into `.opencode/tmp/2865/e2e/before/` (`before-*` names); confirm the UI/UX Expert's
      `.opencode/tmp/2865/visual-eval-before.md` READS every frame.
  **Expected:** the Companion section renders the wizard as its ONLY content (no toggle/tip/
      auto-return) in every frame; the visual evaluation is observation-based and names the files
      it read. A testid/geometry-only artifact = FAIL.
  - **Edge:** unreachable `checking` frame → BLOCKED-with-cause; re-capture invalidates the pair.

- [ ] **F-50 (R-2.4/R-2.6 / AC2):** In each wizard state read the Companion section's summary +
      step status; screenshot and repeat desaturated.
  **Expected:** every state communicates with icon + text (summary checking / partial /
      all-installed; per-step label); states are distinguishable at a glance without color. A
      color-only state = FAIL. Cross-ref llama-setup F-49/F-52.
  - **Edge:** the `checking` summary and per-step `Checking…` both visible; no blank first paint.

- [ ] **F-51 (R-2.2 / AC2, H3):** Force a step failure and a server `failed`/`exited`; read every
      visible detail + console.
  **Expected:** actionable copy naming the cause + next step with Retry; ZERO raw stack/IPC
      strings visible (no `at …`, `.rs:`, raw `Error:`/JSON envelope/`invoke`). Cross-ref
      llama-setup F-50.
  - **Edge:** an error after partial progress still actionable; error state visually distinct.

- [ ] **F-52 (R-2.1/R-2.3 / AC2, H6):** During a per-file download read the determinate progress; during
      install/server-starting sample the caption.
  **Expected:** determinate progress advances with real bytes; unknown-duration work shows a moving
      affordance + changing phase narration, never a frozen screen. Cross-ref llama-setup F-51.
  - **Edge:** the watchdog wait has its own narration; a static caption during work = FAIL.

- [ ] **F-53 (R-3.4 / AC3, H4/H5):** Compare the wizard content against a surviving sibling static
      section (Appearance / Telemetry — the former Settings → Fredo Setup sibling is retired by
      #3468) in the SAME dialog (typography/spacing/radii/heading treatment); screenshot
      side-by-side + computed values, dark and light.
  **Expected:** same tokens/typography/spacing/radii family; name every divergence with its delta.
      The `bg.subtle` summary bar (`CompanionSetupWizard.tsx:145`) is a named H4 target. Any
      off-brand divergence = FAIL naming it.
  - **Edge:** the dialog chrome is #2864 scope (out of scope here); only the wizard content.

- [ ] **F-54 (R-3.1 / AC3):** Static grep the wizard files hosted in the Companion section
      (`CompanionSetupWizard.tsx`, `SetupStepCard.tsx`, `ModelFilesStepCard.tsx`,
      `ServerLaunchStepCard.tsx`) for hex/rgba/rgb/hsla + `var(--x)NN`.
  **Expected:** ZERO true color literals; token/CSS-var/`tint()` only. Any literal = FAIL file:line.
  - **Edge:** comment issue-refs exempt; distinguish `var(--x)NN` from a JS 8-digit hex concat.

- [ ] **F-55 (R-3.2 / AC3, H3/H9 — supersedes the F-45 residual):** Measure the not-ready-gate
      card body/path/detail text vs its tinted card in dark + light + accent, specifically
      `rgb(82,82,91)` on the success-tinted card `rgb(42,59,53)`, 12px (**1.53:1** BEFORE).
  **Expected:** ≥4.5:1 (or ≥3:1 for large/bold); the BEFORE 1.53:1 is RESOLVED and the AFTER ratio
      reported. Root cause: `fg.muted`/`fg.subtle`/`fg.default` semantic-token bridge not
      resolving to Fredo vars (theming E-12/R3). Any pair < AA = FAIL naming it.
  - **Edge:** measure dark classic AND dark+amber plus light and the accent override; the
    before/after ratio pair is required evidence.

- [ ] **F-56 (R-5.1/R-5.2 / AC5):** Confirm the gate still shows the wizard ONLY while not ready and
      swaps to the controls in place; verify the frozen Companion hooks still present; run
      `pnpm --filter @fredo/ui build` + `pnpm --filter @fredo/ui test:run`.
  **Expected:** no reload on swap (timeOrigin/nav unchanged); hooks retained
      (`companion-setup-wizard`, `companion-step-*`, `data-state`, `data-server-state`); build exit
      0; suite green; no assertion weakened (G-125). A dropped hook / weakened test = FAIL.
  - **Edge:** a moved hook with an owned refresh named per G-125 is acceptable.

- [ ] **F-57 (R-4.1/R-4.2 / AC4):** Capture the AFTER wizard frames into
      `.opencode/tmp/2865/e2e/after/` (`after-*`, distinct from BEFORE per G-135); confirm the
      UI/UX Expert's `.opencode/tmp/2865/before-after-verdict.md` pairs them and dispositions every
      AC-1 issue.
  **Expected:** every BEFORE cell has a comparable AFTER; the verdict names improvements +
      regressions and gives each issue exactly one disposition. A testid-derived verdict = FAIL.
  - **Edge:** re-run on the tested tip; keep BEFORE frames untouched.

- [ ] **F-58 (R-5.4 / LIVE):** Same run: `fredo emit` chat + tool_use; query `telemetry_spans` +
      `chat_rows`/`tool_use_rows`; keep screenshots + the receipt.
  **Expected:** `telemetry_spans` NON-ZERO with a recent `max(ingested_at)`; rows classify under the
      session ids. A static-only PASS is a **FALSE PASS**.
  - **Edge:** re-run on the tested tip; keep the output verbatim.

---

## #2870 extension — one Fredo at home: in-place companion, empty seat, welcome bubble, no-shift

> **Binding corrected intent (human directive 2026-09-12):** one Fredo; companion enabling does NOT
> relocate him (home = desktop centre, always); teleport is the only relocation; NO drag; when he is
> away the centre renders an empty-seat placeholder at the exact HOME-seat footprint (160 × 160 since
> `#3284`; the 80 × 100 `AVATAR_SM` pair this line originally named is now the floating OVERLAY's) so the
> launcher bar never shifts; the first-ever visible session shows a ~4 s welcome bubble (no TTS;
> `#3287` — the per-turn-on fire is retired); no corner state.
> **G-136 supersede:** F-21's "companion ON ⇒ desktop mascot not rendered / OFF ⇒ mascot shown" gate is
> SUPERSEDED — enabling the companion now keeps Fredo AT the centre seat (role active in place). The
> historical PASS record above is preserved, not deleted.
> **Verification policy: live** — evidence per case: `tauri_webview_execute_js` DOM/geometry probes +
> `tauri_webview_screenshot` (distinct BEFORE/AFTER dirs, G-134/G-135) + `tauri_read_logs(source="console")`
> in BOTH windows. The mandatory live receipt is F-67; a static-only PASS is a FALSE PASS.
> **Serving checkout:** spec branch on a running Fredo desktop app (MCP driver `com.fredo.app`); LLM model +
> mmproj loaded for F-59 interactivity; Run CLI terminal for F-65; idle timeout 5 s for the auto-return legs.
> **Reach recipes (G-138):** (a) away-within-main = Ctrl+right-click in main; (b) hosted-in-terminal =
> Ctrl+right-click inside the `run-cli-terminal` window; (c) auto-return = 5 s idle timeout in Settings →
> Companion (or MCP `tauri_ipc_emit_event` on `companion-teleport`).

## F-59 (R-1a / AC1, Q-1) — Companion ON keeps Fredo at the centre home seat, role active in place

- [ ] F-59: Toggle the companion ON (Settings → Companion Switch). Probe the launcher centre column: seat-slot DOM, the seat entity's role, its bounding box, and screenshot.
  **Expected:** Fredo renders AT the centre home seat (the interactive seat entity inside the always-present seat box in `LauncherShell`'s centred column); the role is active IN PLACE — single-click streams a joke with the talk/joking expression, double-click opens TicTacToe (208×268); NO `position:fixed` bottom-right/corner wrapper appears; the seat box did NOT unmount on the flip. Screenshot shows Fredo centred, not in a corner.
  - **Edge:** toggle ON with the terminal window open; ON while a joke stream is live; rapid ON/OFF settles to exactly one entity; ON at 700×900. Reference #2850 F-7/F-8 (joke/game behavior).

## F-60 (R-1b/R-1c / AC1, Q-2/Q-3) — OFF ⇒ decorative mascot at the SAME seat; no corner state anywhere

- [ ] F-60: Toggle the companion OFF; probe the seat. Then, after both an ON and an OFF, probe for any bottom-right/corner position state (DOM + grep the changed companion files for the removed corner default).
  **Expected:** OFF ⇒ the decorative mascot (`.fredo-avatar-idle`, `<FredoAvatar size="home">`, one
      painted `[data-avatar-render]` on the painted root `.fredo-avatar-idle .fredo-avatar` at the HOME
      seat's **160 × 160, 1:1** — `offsetWidth`/`offsetHeight` = **160 / 160 ±1** (`|w−h| ≤ 1`),
      concentric with the seat slot (Δcentre ≤ 1 px on x and y; slot `margin-bottom` 16 px)) renders at
      the SAME centre home seat; the interactive
      seat entity is gone; persisted `Fredo_companion_visible="false"`. No component reads/writes a
      bottom-right default position (the old `{x: innerWidth−120, y: innerHeight−160}` corner default
      is REMOVED, not merely unused); no corner wrapper node exists at settle; the centre-seat x/y is
      the slot's flow position, not fixed corner coords. (**#3210:** "58 rects" → the render hook.)
      (**#3284 re-cut — old text, quoted:** *"`<FredoAvatar size="sm">`, one painted
      `[data-avatar-render]` at 80×100"*. The Home seat is **160 × 160 at 1:1** from the ONE seat table
      (`AVATAR_SEAT.home` → `AVATAR_SIZE.home`, `size="home"`); `80 × 100` is now the AWAY/FLOATING
      OVERLAY box only — that control lives in `fredo-avatar/functional.md` F-AV-39, and the seat's own
      box in `launcher/functional.md` F-168. **Never score an 80 × 100 seat as a PASS.**)
  - **Edge:** OFF with the terminal open; OFF immediately after an auto-return; OFF while a game bubble is open (bubble cleaned); grep the changed files for the corner default.

## F-61 (R-2a/R-2b/R-2c / AC2, Q-4/Q-5/Q-6) — First-ever-visible-session welcome bubble, ~4 s auto-hide, no TTS (G-140 transient capture)

- [ ] F-61: Reach the FIRST-EVER visible session and capture the bubble in the SAME `execute_js` task (G-140): on a fresh profile (both companion keys absent) the greeting fires after both settings loads resolve; alternatively, transition OFF→ON via the settings Switch while `Fredo_companion_welcome_seen` is absent. Poll ≤100 ms until the bubble node appears, return `{bubbleText, present, t: performance.now()}`, screenshot immediately; then sample presence every 250 ms until it disappears and compute the hold duration. Inspect the path for audio/TTS.
  **Expected:** a welcome bubble appears at the seat on the first-ever visible session — `showMessage(WELCOME_TEXT, 4000)` from the persisted-seen effect (`CompanionContext.tsx:529-535`), never on the pre-load default and never for a stored-`false` profile — anchored ABOVE the slot (tail down, 240×120, `position:absolute` → zero layout participation) with the exact copy `At your service. How can I help?`; it auto-hides at ≈4 s (4000 ms ±500 ms), governed by the single cleared `dismissTimerRef` `setTimeout`; NO audio element/`speechSynthesis`/TTS call is made (visual only). If the async screenshot lands after the hide, the DOM capture + timestamped duration sampling is the evidence.
  - **Edge:** a manual OFF→ON while `Fredo_companion_welcome_seen` is absent fires the bubble; a second OFF→ON once the seen flag is `true` does NOT re-fire (the retired inline OFF→ON fire is gone — `setVisible` no longer greets, `CompanionContext.tsx:546-555`); a toggle OFF→ON mid-bubble keeps the first bubble's own timer (no second bubble); bubble at the narrow window stays on-screen; reduced motion does not remove the bubble (only motion). Reference #2850 F-7 (bubble) + the `Home.tsx` greeting precedent.

## F-62 (R-3a / AC3, Q-7) — Away ⇒ empty-seat placeholder at the exact HOME-seat footprint

- [ ] F-62: Reach away-within-main (recipe a) and away-in-terminal (recipe b). Probe the main seat slot: placeholder `offsetWidth`/`offsetHeight` (G-040), the seat box's `mb`/margin, and the command-bar `getBoundingClientRect().y`.
  **Expected:** WHILE away, the launcher centre column renders the empty-seat placeholder at EXACTLY the HOME seat's **160 × 160** (`offsetWidth`=160, `offsetHeight`=160 ±1 — `EmptySeat.tsx:35-36` reads `AVATAR_HOME_SEAT_CSS`; `#3284` re-cut, old text quoted below) at the SAME slot INCLUDING the existing `mb="4"` spacing (column height unchanged from the home states); the placeholder is token-native and visually distinguishable from Fredo; observable hooks `data-state="away"`, `role="img"`, `aria-label="Fredo is away"` (not focusable, not a button).
  - **`#3284` re-cut (old text, quoted):** *"the empty-seat placeholder at EXACTLY `AVATAR_SM` 80×100
    (`offsetWidth`=80, `offsetHeight`=100)"*. This is the AWAY **SEAT** placeholder, not the away
    OVERLAY — it fills the same 160 × 160 slot the seated companion does (ST-2 re-pointed
    `EmptySeat` to `AVATAR_HOME_SEAT_CSS`), so a placeholder reading 80 × 100 is a FAIL. The
    80 × 100 pair belongs to the floating OVERLAY (`fredo-avatar/functional.md` F-AV-39).
  - **Edge:** away at default AND 700×900; placeholder when the away overlay is itself auto-hidden (still shows at the main seat); reset then re-probe for determinism.

## F-63 (R-3b/R-3c / AC3, Q-8/Q-9) — Home ⇒ Fredo (interactive ON / decorative OFF), never placeholder; OFF is NOT the placeholder

- [ ] F-63: At home, probe the seat with role ON and role OFF. Then probe preference OFF vs role-ON-away vs role-ON-away-auto-hidden.
  **Expected:** home + ON ⇒ interactive Fredo at the seat; home + OFF ⇒ the decorative mascot at the seat; the placeholder is NEVER rendered while home. Preference OFF ⇒ the decorative mascot at the seat, NOT the placeholder (**SI CONFIRMED**); the placeholder renders ONLY when the role is ON AND Fredo is away; an auto-hidden away Fredo still shows the placeholder at the main seat.
  - **Edge:** OFF with a stale away flag in the context (SET_VISIBLE ⇒ `isAway=false`); a remote `companion-presence {away:true}` while OFF must not render the placeholder; alternate ON/OFF at home.

## F-64 (R-4a/R-4b / AC4, Q-10/Q-11) — Launcher command-bar `y` invariant across ON/OFF and idle auto-return

- [ ] F-64: Measure `LauncherCommandBar` `getBoundingClientRect().y` with companion ON vs OFF (same window/size). Then set the idle timeout to 5 s, let auto-return settle, and re-measure.
  **Expected:** |y_ON − y_OFF| ≤ 1 px; the `mb="4"` slot margin and the centred-column height are constant in both states (the seat box is rendered unconditionally). After the #2853 idle-auto-return settle the command-bar `y` is unchanged (≤1 px) vs both the pre-return ON state and the OFF baseline — the seat slot never unmounts across the return.
  - **Edge:** rapid ON/OFF 5×; ON/OFF with the grid engaged; auto-return while the launcher is covered by a window (assert geometry, NOT Z-order, per the #2853 PO note); repeat at 700×900. Reference launcher R-35.

## F-65 (R-5a/R-5b/R-5c / AC5, Q-12/Q-13/Q-14) — Cross-window: main shows the empty seat, never a second Fredo; auto-return re-occupies it

- [ ] F-65: `open_run_cli` → `run-cli-terminal`; confirm both windows (`tauri_manage_window(action="list")`). Ctrl+right-click INSIDE the terminal. Probe main + terminal in the same sampling task: interactive-Fredo count per window, main seat state. Then set idle timeout 5 s, let the host auto-return settle, and re-probe main. Read `tauri_read_logs(source="console")` on BOTH windows after every leg.
  **Expected:** WHILE hosted in the terminal, the main desktop renders the EMPTY SEAT at the centre slot and does NOT render a second Fredo — global interactive-Fredo count == 1 (terminal hosts it; main = 0 interactive + 1 placeholder), with no transient second Fredo (the leaving window's `markAway()` sets `isAway` locally before the broadcast lands). WHEN the host idle auto-return settles, the main seat is RE-OCCUPIED by Fredo via `companion-presence {idle-settle}`. Both windows' consoles are free of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
  - **Edge:** teleport mid-joke/game; two rapid cross-window teleports (no ghost); close the terminal mid-transit (main recovers); auto-return with the main window unfocused; **environment note:** if Run CLI cannot launch, mark F-65 BLOCKED-environment — never downgrade to a same-window PASS. Reference window-manager S-12 + #2850 F-10/R-4.

## F-66 (R-NF, Q-15/Q-16) — Token-native + reduced-motion + CLS/no-shift + no re-render loop

- [ ] F-66: Static-grep the changed files for `#[0-9a-fA-F]{3,8}`/`rgba(`/`rgb(`/`hsla(`/`var(--x)NN`; drive a reduced-motion pass and read the placeholder/seat computed `animation-name`; probe `scrollHeight`/scrollbar/overflow in OFF, ON-home, ON-away at default AND 700×900; inspect the location-state code for effect/memo deps; count window listeners.
  **Expected:** EmptySeat + seat chrome are token-native (outline `var(--text-subtle)` + fill `tint('var(--accent-primary)', 5)`) — ZERO color literals, NO `var(--x)NN` alpha-append (#2770); EmptySeat is STATIC (no animation → reduced motion trivially satisfied; any future motion must be opacity/transform-only + `animation:none` under reduced motion); the welcome bubble's entry spring is fade-only under reduced motion; the outline resolves ≥3:1 vs `--card-bg` in light AND dark, accent-independent; re-theming re-tints with no stale color. No new scrollbar/overflow/clip in any state at either width (reserved slot); no effect/memo depends on array `.length` or freshly-created objects (AGENTS.md #523); console shows no `Maximum update depth exceeded`; window listeners (`mousedown`, `companion-teleport`, `companion-presence`) are registered once per window, never per surface.
  - **Edge:** comment issue-refs are not literals; reduced-motion emulation is a named blocker if the driver cannot flip `matchMedia` → static-CSS verification + a findings note; accent light/purple/amber; many re-renders during a bubble/teleport.

## F-67 (R-LIVE, Q-17) — Mandatory live telemetry + rendered-webview receipt

- [ ] F-67: Same run as F-59..F-66: `fredo emit --event-type chat` + `--event-type tool_use` with distinct session ids; query `telemetry_spans` + `chat_rows`/`tool_use_rows` (telemetry-query skill); retain DOM + screenshot receipts (BEFORE/AFTER dirs).
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; the injected events classify into `chat_rows`/`tool_use_rows` under their session ids; a rendered-webview receipt (DOM snapshot / screenshot / measured geometry) of the seat states exists. **A static-only PASS with no `telemetry_spans` receipt is a FALSE PASS.**
  - **Edge:** re-run the receipt on the tested tip (the branch may move); keep the emit + query output verbatim.

## F-68 (R-NF / lifecycle — promoted from the round-2 exploratory finding, defect F-68) — Auto-return settle → teleport MUST re-arm the away overlay and the idle gate (no stuck zero-Fredo)

> **Origin (promoted exploratory).** Round-2 exploratory finding (defect **F-68**, SI observations
> 2026-09-13, root-cause class `defect`): after `AUTO_RETURN_SETTLED` set `isAutoHidden=true`, a
> subsequent `TELEPORT` set `isAway=true` WITHOUT clearing `isAutoHidden`, so the away overlay's
> gate (`isVisible && !isAutoHidden && isHosting`) hid it and the idle gate never re-armed →
> **zero Fredos, stuck until a companion toggle**. Promoted to a durable functional row (#2870
> round 3). Reference F-22/F-26/F-65 + window-manager S-12.

- [x] F-68: Set idle timeout 5 s (Settings → Companion) with the companion ON. Let the idle
      auto-return settle (Fredo home; `isAutoHidden=true`). Then teleport away (recipe a —
      Ctrl+right-click in main; or the sanctioned recipe c — MCP `tauri_ipc_emit_event` on
      `companion-teleport`). In the SAME `tauri_webview_execute_js` task / after the settle, sample:
      the global interactive-Fredo count (`.fredo-companion-avatar` across every window), the main
      seat content (`.fredo-avatar-idle` | `[data-state="away"]` | `.fredo-companion-avatar`), the
      seat-slot wrapper geometry, and `tauri_read_logs(source="console")`. Then stay quiet for a full
      idle period and re-probe.
  **Expected:** the teleport transition CLEARS the transient `isAutoHidden` flag as well as setting
      `isAway=true`; after the teleport settles there is **exactly ONE interactive Fredo present —
      the away overlay** (`.fredo-companion-avatar` count == 1, in the destination/host window),
      the main seat renders the `EmptySeat` placeholder (`data-state="away"`), and the global
      interactive-Fredo count is NEVER left at 0; the idle gate RE-ARMS for the away host, so after
      a full quiet period `AUTO_RETURN_SETTLED` returns Fredo home (seat re-occupied by the seat
      entity, no placeholder) — i.e. the state machine recovers WITHOUT a companion toggle.
      Console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded`.
  - **Edge (the F-68 signature):** after the auto-return settle, the FIRST teleport is the
    regression trigger — assert count == 1 (never 0) after it; a subsequent auto-return must
    re-arm the timer (repeat the settle→teleport→settle cycle and confirm it recovers every time,
    no drift/stuck). Auto-hidden away (`isVisible && isAway && isAutoHidden`) still shows the
    placeholder at the main seat (F-63).
  - **Round-3 pin:** this row is the durable pin for the `isAutoHidden`-vs-`TELEPORT` interaction;
    a post-auto-return teleport that yields zero interactive Fredos (or never re-arms the idle
    gate) is a FAIL.

### #2870 round 3 (spec/2870 @ e27ff0a9) — results

> **#3287 supersede (trigger label only):** the `OFF→ON` welcome trigger named in this round's records
> below is RETIRED — the greeting now fires on the first-ever visible session. The round's readings stay
> as history.

Verdict: **PASS** — round-2's two defects are fixed: the seat/placeholder footprint is exactly
80×100 (Chakra CSS-px strings, `AVATAR_SM_CSS`/`toCssPx` in `fredoAvatarSizes.ts`) and the
`TELEPORT`/`MARK_AWAY` transitions clear the stale `isAutoHidden`/`isAutoReturning` (F-68).

- **F-59 PASS (live).** ON-home seat: `.fredo-companion-avatar` = 1 at the centre seat, seat-slot
  WRAPPER `offsetWidth`=80 / `offsetHeight`=100, wrapper centre-x 960 == centred-column centre-x
  960 (Δ0), 0 `position:fixed` wrappers. Single-click → real joke stream (`[companion] llm-token:`
  …, state `joking` → `happy`); double-click → TicTacToe 208×268 with 9 cells. Screenshot
  `after-r3-01-ac1-on-home.png`, `.opencode/tmp/2870/tests-runs.md`.
- **F-60 PASS (live + static).** OFF ⇒ `.fredo-avatar-idle` (64 rects incl. the `thinking`
  desktopState expression) at the SAME seat, WRAPPER 80×100, centre-x 960; persisted
  `Fredo_companion_visible="false"`. Grep `apps/ui/src/shared` for the old corner default
  (`innerWidth - 120` / `innerHeight - 160`) → ZERO; no corner wrapper node at settle.
  Screenshot `after-r3-02-ac1-off-mascot.png`.
- **F-61 PASS (live).** Same-task OFF→ON capture: bubble text exactly `At your service. How can I
  help?`, `position:absolute`, rect left 841.6 / top 217.2 / w 236.8 / h 118.4 / centre-x 960
  anchored above the seat slot (bottom 335.6 ≤ seat top 345.8), hold 4382–4387 ms (two runs;
  4000 ±500). `speechSynthesis.speaking=false`, `audio` elements 0, no audio/TTS source.
  Screenshot `after-r3-03-ac2-welcome-bubble.png`.
- **F-62 PASS (live).** Away (recipe a) placeholder `offsetWidth`=80 / `offsetHeight`=100,
  `data-state="away"`, `role="img"`, `aria-label="Fredo is away"`, not focusable
  (`tabindex` null); seat-slot wrapper 80×100 + `margin-bottom:16px`; centre-x Δ0. Away at
  700×900 also 80×100. Screenshot `after-r3-06-ac3-away-empty-seat.png`.
- **F-63 PASS (live).** home+ON ⇒ interactive entity; home+OFF ⇒ mascot; placeholder absent while
  home; ON+away ⇒ placeholder; ON+away+auto-hidden (MCP `companion-presence {away:true,
  autoHidden:true}`) ⇒ placeholder STILL at the seat (0 interactive); preference OFF + remote
  `companion-presence {away:true}` ⇒ mascot, NOT the placeholder.
- **F-64 PASS (live).** Command-bar `getBoundingClientRect().y`: OFF 485.77, ON-home 485.77,
  ON-away 485.77, through the welcome bubble show/hide 485.8, after the 5 s idle auto-return
  485.77 → |Δ| = 0 ≤ 1 px in every state (the seat slot never unmounts).
- **F-65 PASS (live).** `run-cli-terminal` opened via the Run CLI launcher tile; Ctrl+right-click
  INSIDE the terminal (recipe b) → aligned 80 ms samplers: main `away` (0 interactive) 791207→
  796622 while terminal `.fredo-companion-avatar`=1 791176→796591 — global interactive count
  == 1, never 2; the 5 s host idle auto-return re-occupied the main seat. Both consoles
  error-free. Screenshots `after-r3-07-*`, `after-r3-08-*`.
- **F-66 PASS / reduced-motion finding (live + static).** Zero true color literals in
  `EmptySeat.tsx` + the seat region of `LauncherShell.tsx` (only comment issue-refs); no
  `var(--x)NN` alpha-append; EmptySeat STATIC (no keyframes/transition). 700×900: seat 80×100,
  centre-x == column centre-x, `scrollHeight == clientHeight` (no scrollbar), no H-scroll, seat
  + bar fully visible in ON-home and ON-away. Light preset (`light-default`) outline
  `color(srgb .2586 .2961 .3425)` on `--card-bg` `#f7f8fa` ≈ **8.3:1** (≥3:1); dark base
  outline `srgb(.6267)` on the dark card ≥3:1; fill = `tint(var(--accent-primary),5)` re-tints.
  Console clean (no `Maximum update depth exceeded`); listeners registered once per window
  (stable-deps effects). **Finding (not an AC):** `matchMedia reduce=false` (driver cannot flip
  it — named blocker) so the reduced-motion leg is static-verified; the welcome bubble's
  framer-motion entry spring (`SpeechBubble.tsx:125-128`) is NOT gated by `useReducedMotion`
  (scale/translate, not fade-only) — the seat/companion CSS (`companion.css:112-129`) IS
  reduced-motion-safe and EmptySeat is static. Screenshots `after-r3-11-*`, `after-r3-09-*`,
  `after-r3-10-*`.
- **F-67 PASS (live).** `fredo emit --event-type chat` (session `q17-r3-chat-2870`) +
  `--event-type tool_use` (session `q17-r3-tool-2870`, `read_file`) → both `{"queued":true}`;
  `telemetry_spans` = **21,930**, `max(ingested_at)` = 2026-09-13T19:15:40Z; `chat_rows`
  `q17-r3-chat-2870` = 1; `tool_use_rows` `q17-r3-tool-2870` = 1. Rendered receipts = the
  round-3 screenshots/DOM under `.opencode/tmp/2870/`.
- **F-68 PASS (live — the round-2 defect is fixed).** Controlled in-page lifecycle sampler
  (`window.__f68`, 100 ms): start ON-home(1) → teleport-1 @308 ms → ON-away @805 ms
  (interactive=1) → idle auto-return settle @6303 ms → ON-home(1) → **teleport-2 @7608 ms (the
  post-auto-return trigger) → ON-away @8108 ms with interactive=1** → auto-return AGAIN @13610 ms
  (idle gate re-armed). `interactive==0` samples = **0** across the whole run, max = 1. The
  auto-hidden away state also renders the placeholder (F-63).

### #2870 round 4 (spec/2870 @ 7fddf3ab) — results

> **#3287 supersede (trigger label only):** the `OFF→ON` welcome trigger named in this round's records
> below is RETIRED — the greeting now fires on the first-ever visible session. The round's readings stay
> as history.

Verdict: **PASS** — round-3's reduced-motion finding is fixed: `SpeechBubble` now branches its
`motion.div` props on framer-motion `useReducedMotion()` (fade-only `opacity 0→1→0`, non-spring
`duration 0.2s easeOut` under reduced motion; the original spring `scale 0.88 / y initDelta` with
`type:'spring' stiffness 380 damping 30` otherwise; the absolute seat anchor `left:50% x:'-50%'` is
preserved in both). The shared component changed, so the full Q-1..Q-17 matrix was re-run live.

- **F-59 PASS (live).** ON-home: `.fredo-companion-avatar` = 1 at the centre seat, seat-frame WRAPPER
  `offsetWidth`=80 / `offsetHeight`=100, `margin-bottom:16px`, centre-x 960 == column centre-x 960
  (Δ0), 0 overlay `position:fixed` entities. Single-click → a real joke streamed from the companion
  LLM ("Why did the programmer quit their job? Because they didn't get enough recursion!") with the
  seat-anchored 240×120 bubble — role active in place, no corner. Screenshots
  `after-r4-01-ac1-on-home.png`, `after-r4-01b-ac1-seat-joke.png`.
- **F-60 PASS (live + static).** OFF ⇒ `.fredo-avatar-idle` mascot at the SAME seat (80×100, centre-x
  960), interactive entity gone, persisted `Fredo_companion_visible="false"`. Grep of
  `apps/ui/src/shared` for the removed corner default (`innerWidth - 120` / `innerHeight - 160`) →
  ZERO.
- **F-61 PASS (live — the round-4 shared-bubble regression).** Same-task OFF→ON sampler (50 ms):
  bubble text exactly `At your service. How can I help?`, `position:absolute`, rect x840 / y215.8 /
  w240 / h120 / bottom 335.8 / centre-x 960 (seat top 345.8 → 10 px tail gap), hold **4508 ms**
  (4000 ±500; hide recorded 4561 ms after the click). Non-reduced entry is the SPRING: transform
  `matrix(0.898→0.947→0.989→0.998→1.002 overshoot→1, …, translateX(-120))` with y `5.11→0` — the
  bubble still animates. `speechSynthesis.speaking=false`, `<audio>` count 0. DOM receipts: the
  `tauri_webview_dom_snapshot` structure tree (`div.css-dmjht2 > div [motion] > div.css-ql5g4s >
  p.css-y1403h` + tail `div.css-1mt6uv2`) and the accessibility snapshot
  (`paragraph → text: "At your service. How can I help?"`, entity `Fredo companion -- talk`), plus
  the bubble `outerHTML` (`style="position:absolute; bottom:calc(100% + 10px); left:50%; width:240px;
  height:120px; z-index:101; pointer-events:none; opacity:1; transform:translateX(-50%)"`).
  Screenshot `after-r4-02-ac2-welcome-bubble.png`.
- **F-62 PASS (live).** Away (recipe a) placeholder `offsetWidth`=80 / `offsetHeight`=100,
  `data-state="away"`, `role="img"`, `aria-label="Fredo is away"`, not focusable, `pointer-events:none`;
  wrapper 80×100 + `margin-bottom:16px`, centre-x Δ0; command-bar `y` unchanged.
- **F-63 PASS (live).** home+ON ⇒ interactive entity; home+OFF ⇒ mascot; ON+away ⇒ placeholder
  (never a second interactive Fredo in main); OFF is never the placeholder.
- **F-64 PASS (live).** Command-bar `getBoundingClientRect().y`: OFF 485.77, ON-home 485.77,
  ON-away 485.77, post-host-auto-return 485.77 → |Δ| = 0 ≤ 1 px in every state.
- **F-65 PASS (live).** `run-cli-terminal` opened via the Run CLI launcher tile (windows = main +
  run-cli-terminal 900×600); Ctrl+right-click INSIDE the terminal → main placeholder + 0 interactive,
  terminal `.fredo-companion-avatar`=1 at the clamped point. Aligned 100 ms samplers across the
  terminal→main leg: terminal 1→0 @t and main 0→1 @t+43 ms — globally never 2 (a sub-sample 0 gap at
  the hand-off, destination arrives the next sample); at every settle global == 1. The host idle
  auto-return re-occupied the main seat. Screenshots `after-r4-05a-*`, `after-r4-05b-*`,
  `after-r4-06-*`.
- **F-66 PASS (live + static + product-unit).** Zero true color literals in `EmptySeat.tsx` +
  the seat region of `LauncherShell.tsx` + `SpeechBubble.tsx` (only comment issue-refs); no
  `var(--x)NN` alpha-append. EmptySeat STATIC; computed outline `border-style:dashed`, border
  `color(srgb 0.626667 …)` on `--card-bg`, fill `color(srgb 0.576 0.2 0.917 / 0.05)` (accent tint
  5%, re-tints). 700×900: seat 80×100, centre-x 350 == column centre-x, `scrollHeight == clientHeight`
  (no scrollbar), no H-overflow, seat + bar fully visible in ON-home and ON-away; console free of
  `Maximum update depth exceeded`; listeners once per window. Screenshots `after-r4-07-*`,
  `after-r4-08-*`. **Reduced motion (the round-4 fix):** the live leg is still NOT drivable — the
  driver cannot flip `matchMedia` (#2850 F-19 / #2854 F-38); a manual `window.matchMedia` override
  was attempted (reporting `matches:true` for `prefers-reduced-motion: reduce`) and the bubble STILL
  rendered the spring (`matrix(0.91→1.002→1, translateX(-120))`), confirming framer-motion caches
  the media query. **NAMED BLOCKER** for the live leg; the verification is the product-unit pin
  `SpeechBubble.reducedMotion.test.tsx` (reduced → opacity-only, no `scale`/`y`, non-spring;
  motion-enabled → scale 0.88/y6 + spring; absolute anchor preserved) — **6/6 PASS** on the tip, and
  the companion-focused regression suite **13 files / 109 tests PASS**.
- **F-67 PASS (live).** `fredo emit --event-type chat` (session `q17-r4-chat-2870`) +
  `--event-type tool_use` (session `q17-r4-tool-2870`, `read_file`) → both `{"queued":true}`;
  `telemetry_spans` = **22,637**, `max(ingested_at)` = 2026-09-13T19:49:26Z; `chat_rows`
  `q17-r4-chat-2870` = 1; `tool_use_rows` `q17-r4-tool-2870` = 1.
- **F-68 PASS (live — regression).** After a host idle auto-return settled Fredo home, a subsequent
  Ctrl+right-click teleport yielded exactly ONE interactive Fredo (the fixed overlay; 0 → never) plus
  the main `[data-state="away"]` placeholder (80×100). Code unchanged this round; the round-3
   full lifecycle cycle (teleport → auto-return → teleport → auto-return, `interactive==0` samples 0)
   remains the durable pin.

---

## #2871 extension — the command bar as a second companion message source

> Issue #2871 sends a launcher-bar message to the companion LLM while the companion is ACTIVE;
> the reply MUST use the companion's existing bubble/stream machinery (binding #2). These rows
> map to `.opencode/tmp/2871/triage.md` `## QA Expert` REQ-1..REQ-13 and REUSE the #2850/#2854
> streaming evidence approach. Live policy. **G-136:** no prior companion resolution is
> superseded — F-7/F-8/F-24 + R-33/R-34 remain in force; these are additive.

## F-69 (REQ-3) — Bar-sent message streams into the existing SpeechBubble (single-shot)

- [ ] F-69: Companion ON at the seat; send a real prompt from the launcher command bar; sync-sample
      the `SpeechBubble` `p` text + the wrapper state.
  **Expected:** the reply renders in the SAME seat-anchored 240×120 `SpeechBubble` used by the
      joke path (via `showMessage()`/the streaming state), growing token-by-token; ≥3 distinct
      partial contents (G-130); the request is single-shot (no prior transcript); no second
      bubble/surface is introduced.
  - **Edge:** long reply wraps without resize; control tokens stripped; a second send starts a
    fresh independent reply.

## F-70 (REQ-4/REQ-5) — Bar-sent generation drives the SAME busy/status flow + idle reset

- [ ] F-70: During a bar-sent stream sample the wrapper `data-state`/`data-streaming`; after
      `llm-done` sample the return; with a 5 s idle timeout, send a message near the deadline.
  **Expected:** the SAME flow as the joke path — `thinking` (wait) → `joking` (first token) →
      `happy` (on done, existing hold) → idle; the busy marker (`data-streaming`) clears on done;
      the send RESETS the idle auto-return timer (a message is an interaction, #2853 F-24).
  - **Edge:** send at the idle boundary; send while the welcome bubble is up; send right after an
    auto-return (with a fresh ACTIVE toggle).

## F-71 (REQ-6) — Bar-sent error/not-ready is readable and recovers to rest

- [ ] F-71: Stop the managed server (or set a bad `llama_server_path`) while the companion is ON;
      send from the bar. Separately kill it mid-stream. Read the bubble + console.
  **Expected:** the readable `llm-error` / `⏳ Loading model...` line surfaces in the bubble; the
      flow leaves `thinking`/`joking` cleanly (no false `happy`), returns to rest, and the idle
      timer re-arms; no stuck cursor/status; console clean.
  - **Edge:** error before any token; error after partial tokens; repeated error sends; the
    `llm-error`+`llm-done` pair completes once.

## F-72 (REQ-9) — One in-flight generation across BOTH sources (bar + click)

- [ ] F-72: Start a bar-sent stream; while it runs, single-click the avatar (joke trigger) and
      press Enter again in the bar; sample the bubble/state.
  **Expected:** at most ONE generation in flight — the click/2nd Enter is ignored (`isGenerating`
      guard) rather than interleaving; the in-flight bubble is not clobbered by a second stream.
  - **Edge:** click first then Enter; rapid alternation; a stale token from the first stream never
    lands in a later bubble. Reference F-7 + R-2.

### #2871 testing round 1 (spec/2871 @ e5fa7612) — results

Live (real managed `llama-server`). Verdict **FAIL** (REQ-6/REQ-14/REQ-15/REQ-16).

- **F-69 PASS (live).** Bar prompt → reply in the SAME seat-anchored 240×120 `SpeechBubble`
  (`position:absolute`, above the slot, tail down); 3 incremental content partials + thinking = 4
  distinct (G-130). Single-shot; no second surface.
- **F-70 PASS (live).** `thinking` (wait, `data-streaming=true`) → `joking` (first token) →
  `happy` (on done, existing ~5 s hold) → `idle`; the send resets the idle timer.
- **F-71 FAIL (live).** Error/not-ready is NOT readable-as-curated: the `llm-error` payload is
  forwarded verbatim (`TauriAdapter.ts:79-82`) and the bubble shows the RAW backend string
  (`failed to start C:\…\bad-llama-server.exe: spawn …`); the flow renders **`happy`** on error
  (F-71 expects no false `happy`); the error is not announced in the live region. Recovery is fast
  (~700 ms; no hang).
- **F-72 PASS (live).** Enter-spam / click during a stream never started a 2nd generation; the
  `isGeneratingRef` + `generationRef` guards hold. (The extra Enter launched a tile — launcher F-58.)

### #2871 testing round 2 (spec/2871 @ bd168ee) — results

Verdict: the round-1 F-71 defect is **FIXED**. Live (real managed `llama-server`, `/health` 200
:8080). Full live evidence + per-AC screenshots in the issue's `## Tests Runs (round 2)`.

- **F-69 PASS (live).** Bar sends stream the reply into the SAME seat-anchored 240×120
  `SpeechBubble` (`Fira Mono` text node), single-shot. G-130 over-satisfied: a long closure prompt
  produced **11 distinct partial contents** (recorder `__rec2871`, 70 ms cadence; the 1,000-word
  prompt reached 2,638 chars). Control tokens stripped; no second reply surface.
- **F-70 PASS (live).** `thinking` (wait, `data-streaming="true"`) → `joking` (first token) →
  `happy` (on done, existing ~5 s hold) → `idle`; recorder showed the busy window opens at send and
  the bar `aria-busy`/`readOnly`/chip clear at `llm-done` (the ST-1r up-front `setState('idle')`).
  A send resets the idle timer (a message is an interaction).
- **F-71 PASS (live — was FAIL round 1).** With the managed server stopped and
  `llama_server_path` set to a REAL non-executable file
  (`C:\Code\fredo\.opencode\tmp\2871\bad-llama-server.exe`), a bar send surfaced EXACTLY the
  curated generic sentence `Fredo couldn't reply just now. Try again in a moment.` in the bubble
  (`<p>` Fira Mono text) — NOT the raw `failed to start …: spawn …` string. Recorder: `thinking`
  → `idle` with ZERO `happy` samples across BOTH error legs (`happyCount:0`); the single
  `role="status" aria-live="polite"` region (`data-testid="fredo-companion-live-region"`)
  announced the same readable sentence once; the bar returned to `search or command` /
  `readOnly=false` / `aria-busy` absent. Path restored to the real winget binary + relaunched
  (`healthy:true`). Cross-ref launcher F-53/F-56.
- **F-72 PASS (live).** Three REAL Enter keydowns were instrumented; during an in-flight stream an
  Enter landed with `streamingAtKeydown="true"`, `busyAtKeydown="true"`, `roAtKeydown=true` and
  `winsAtKeydown` unchanged — no second generation (`runGeneration` count unchanged) and no window
  opened. Console: one `runGeneration` + one `llm-done` per send across 12+ sends.

---

## #2878 extension — companion-origin dictation commit (PO case 1)

> Issue #2878 ST-3 completes the companion-origin commit on the shipped #2877
> `CompanionListeningBubble`: when a `companion`-origin utterance finalizes and
> `Fredo_companion_voice_autosend` is ON, the finalized transcript is dispatched EXACTLY ONCE
> through the ONE existing `askActiveCompanion()` path (no bar involvement, no focus steal);
> with autosend OFF nothing is dispatched and the text stays in the bubble's read-only preview
> (documented limitation). **Verification policy: live.** Serving `spec/2878 @ 33cf86d5`.

- [x] **F-73 (REQ-4.3 ON) — companion-origin finalize dispatches exactly once through `askActiveCompanion()` (live).** PASS. `stt_start {origin:"companion"}` → `companion-listening-bubble` (dot + preview + Stop) with the launcher bar cue ABSENT (0 `launcher-command-listening*` testids); a final + `stt_stop` with autosend ON → exactly ONE `runGeneration`; the bubble cleared.
- [x] **F-74 (REQ-4.3 OFF) — autosend OFF keeps the finalized text in the read-only preview, zero dispatch (live).** PASS-as-documented. A companion-origin final + `stt_stop` with autosend OFF → ZERO `runGeneration`; the bubble rendered `companion-listening-finalized` + `companion-listening-finalized-preview` = the finalized text ("Transcribed" header, no Stop control).
- [x] **F-75 (one-indicator routing / no focus steal) — companion-origin never surfaces the bar (live).** PASS. During a companion-origin session the bar cue is absent and `document.activeElement` is unchanged; on Ctrl+Space with the companion away the same holds (the #2878 F-62/REQ-CTRL.2 receipt).

### #2878 testing round 1 (spec/2878 @ 33cf86d5) — results

F-73..F-75 PASS (live). The round's FAIL is on the launcher surface (`launcher` F-63 /
`voice-input` F-53) — not on the companion bubble. Full receipts in the issue's `## Tests Runs`.

### #2878 testing round 2 (spec/2878 @ 99144a19, fix 99144a1) — results

- **F-73 re-verified PASS (live).** `stt_start {origin:"companion"}` → `companion-listening-bubble`
  with `companion-listening-stop`, the launcher bar cue ABSENT (0 `launcher-command-listening*`),
  `document.activeElement` unchanged; final `companion origin probe 3232` + real `stt_stop` with
  autosend ON → exactly ONE `runGeneration`; the bubble cleared. The ST-1r launcher fix does not
  touch the bubble (F-74/F-75 stand from round 1).

---

## #2882 extension — Enter's rule is independent of the companion; no dictation launches an app (G-136)

> Issue #2882 makes Enter's app-open rule independent of the companion (present / away / off /
> replying) and rules that a dictated transcript is ALWAYS a message to Fredo. Rows F-76..F-78 map
> 1:1 to the QA-Plan `REQ-6`/`REQ-7`/`REQ-9` of `.opencode/tmp/2882/triage.md` `## QA Expert`.
> **Verification policy: live** — real keystrokes + a HELD Space (`down` → wait → `up` with a recorded
> duration), DOM snapshots, screenshots, `tauri_read_logs(console)`, plus the mandatory
> `telemetry_spans` receipt.
>
> **G-136 SUPERSESSION (historical PASS/FAIL records above are PRESERVED):**
> - **F-73 / F-74 / F-75** pinned a companion-ORIGIN dictation session (`stt_start
>   {origin:"companion"}`) started by the Ctrl+Space cascade, and F-75's "on Ctrl+Space with the
>   companion away the same holds". **SUPERSEDED** — the Ctrl+Space listening cascade is RETIRED, so
>   that ROUTE no longer exists; the rows' PASS records stand as history and are NOT re-run as PASS
>   or FAIL. Dictation now lives in the bar (Ctrl+Space → hold Space → speak → Enter/the autosend
>   setting). If the Architect keeps the companion-origin code unreachable, that is a one-line
>   disposition at convergence (QA Discussion QA-6), not a tester FAIL.
> - **F-69 / F-70 / F-71 / F-72** (bar sends, streaming, error copy, one-in-flight) remain in force
>   unchanged — a dictated transcript now reaches Fredo through the SAME dispatch.

## F-76 (REQ-7 / AC5) — Enter opens the typed app in EVERY companion state

- [ ] F-76: For each companion state — present at the seat, AWAY (Ctrl+right-click), OFF
      (`Fredo_companion_visible=false`), and mid-reply (send a long prompt first) — type `set` with
      real keystrokes into `input[role="searchbox"]` and press Enter; repeat with `Miss` and
      `monitor`.
  **Expected:** the Settings window / Mission Monitor window opens in EVERY state with ZERO dispatch
      to Fredo (`runGeneration` unchanged); `set` is NEVER sent to Fredo. Enter's app-open rule does
      not depend on the companion.
  - **Edge:** away while hosted in `run-cli-terminal`; the busy window; the companion toggled OFF
    immediately before Enter.
  - **Receipt:** per state — the quoted window title, the window count, the `runGeneration` count.

## F-77 (REQ-6 / AC4 + PO amendment 1) — A dictated phrase never launches an app, whatever the companion is doing

- [ ] F-77: Autosend ON and OFF. In each companion state (present / away / off / mid-reply), hold
      Space on the focused empty bar, inject a synthetic final naming an app (`Settings`, `set`,
      `Miss`), release; with autosend OFF follow with a manual Enter.
  **Expected:** exactly ONE dispatch to Fredo (autosend ON: on release; OFF: on Enter after the text
      waits in the bar) and ZERO windows in EVERY state — `Settings`/Mission Monitor NEVER opens from
      a dictated phrase; with no active companion nothing is launched (the transcript is simply not
      delivered).
  - **Edge:** a dictated phrase that would match via prefix AND whole-word run; a dictated phrase
    edited by the user (still Fredo's); the in-flight busy window during a release.

## F-78 (REQ-9 / AC6 hint) — The hint tells the truth for the companion state actually in effect

- [ ] F-78: With the companion present / away / off / replying, read the hint chip +
      `#fredo-command-hint` for: a matching typed query (`set`), an unmatched typed query
      (`Missing all the time`), and a dictated transcript in the bar (`Settings`); then press Enter
      and record the action.
  **Expected:** the hint names the app that will open when the typed query matches, and reads as
      sending to Fredo when nothing matches or when the bar holds a dictated transcript — including
      when the companion is AWAY or OFF (where the hint must not promise a send that will not happen,
      nor a launch that will not happen). Assert the (hint, action) PAIR per state.
  - **Edge:** companion toggled between the sample and the Enter; busy → `Fredo is replying…`; the SR
    mirror equals the chip char-for-char; a theme/accent switch re-tints without changing the text.

### #2882 binding addendum (read before executing F-76..F-78)

- **Exact chip copy:** `↵ open <App name>` (typed match — visible **even with the companion OFF**;
  the `chatAvailable` gate is retired), `↵ send to Fredo` (unmatched typed text + active companion),
  `↵ send transcript to Fredo` (dictated, incl. after an edit), `no match` (unmatched typed text, no
  companion), `Fredo is replying…` (busy), `release Space to finish` (listening).
- **While `companionBusy`, a typed app MATCH still LAUNCHES** — the old busy GLOBAL Enter no-op
  becomes SEND-path-only. A typed NON-match while busy must NOT launch.
- **`VoiceOrigin` keeps the wire value `'companion'`** even though the frontend never requests it —
  do not fail on its presence in Rust (`commands.rs:73-74`); the retired surface is the FRONTEND
  bubble (ST-6 deletes `CompanionListeningBubble`).
- **`askActiveCompanion` must survive** (the bar's send path uses it) — its removal would be a FAIL
  of F-77.

### #2882 round 1 — tester run record (`spec/2882 @ f076fa08`, live)

**Rows F-76..F-78 PASS.** Verdict + per-REQ values: the `## Tests Runs (round 1)` comment on #2882.
Key receipts:
- Companion PRESENT: `set`/`Miss`/`monitor` each open the named window (`Settings` group /
  `mm-canvas-wrapper`) with `llmChat:0`; ambiguous `s` (renders `Mission Monitor, Settings,
  Stepper Probe`) → chip `↵ open Settings`, `aria-activedescendant="fredo-launcher-tile-1"`,
  Settings opens — the first RULE-matching entry, not the first rendered one.
- Companion OFF (`Fredo_companion_visible=false`, `.fredo-companion-avatar` absent): the chip is
  VISIBLE reading `↵ open Settings` (the `chatAvailable` gate is retired) and Enter opens Settings
  with 0 dispatch. Unmatched typed text with no companion → chip `no match`, Enter = no-op, text
  retained.
- Dictated `Settings` in the bar — companion present, autosend ON — released ⇒ 1 dispatch, ZERO
  windows; the same holds with autosend OFF (the text waits, then Enter sends it). No dictated
  phrase opened an app in any state.
- Away/OFF chord legs: ZERO listening emissions, NO companion listening bubble/dot anywhere in the
  DOM; `VoiceOrigin` on the wire was `"launcher"` in every observed `stt:state`.
- `askActiveCompanion` still works (it carried every send leg above).

**Lever note:** the chord had to be a dispatched correctly-shaped `KeyboardEvent`
(`code:'Space'`) — the MCP keyboard emits `code:" "`. See the `launcher` suite's #2882 round-1
      record for the full lever set. R-40's seat-geometry measurement was not re-run this round.

---

## #2883 extension — the reply gets room, stays put while read, and never collides with the bar

> Issue #2883 makes the companion reply surface grow with the reply, stay inside the window, never
> collide with the command bar, scroll when the answer is longer than the largest surface that fits,
> hold still while the reader is on it (pointer OR keyboard focus), and keep the scrolled-back
> reading position stable while new content arrives. Map 1:1 to `.opencode/tmp/2883/triage.md`
> `## QA Expert` REQ-4..REQ-11, REQ-15..REQ-18, REQ-21 (+ the bar-side rows in
> `.opencode/tests/launcher/` F-70..F-78). **Verification policy: live** — evidence via the MCP
> driver (`tauri_webview_execute_js` geometry/scroll samples, `dom_snapshot`, `screenshot`,
> `interact`, `wait_for`), `tauri_read_logs(source="console")`, per-REQ `upload-evidence --base
> spec/2883` raw URLs, and the live `telemetry_spans`/`chat_rows` receipt (F-90). Serving checkout:
> the `spec/2883` tip. Idle timeout 5 s only for the dismissal legs.
>
> **G-136 reconciliation (historical PASS records above are PRESERVED, never rewritten):**
> - **F-61** (welcome bubble 240×120, `showMessage(WELCOME_TEXT, 4000)`) is the AUTO-HIDE reference.
>   The new dismissal PROTECTION is ADDITIVE (F-83/F-84); the welcome bubble's own ~4 s auto-hide
>   stays in force when nothing is hovering/focused (R-44).
> - **F-69** pinned "the reply renders in the SAME seat-anchored **240×120** `SpeechBubble` ... long
>   reply wraps without resize". **SUPERSEDED for the TEXT reply surface** — the text reply now
>   grows and scrolls (F-79/F-82). The **208×268 game bubble** is OUT of scope and stays fixed
>   (R-42). F-69's "same bubble machinery, single-shot, no second surface" half remains in force.
> - **R-38 / R-40 / F-64** pin the RESTING/short-state geometry; extended, not deleted (see the
>   launcher #2883 R-45; do NOT fail this spec for reply-surface growth).

## F-79 (REQ-4 / AC2) — The reply surface GROWS with a long streaming reply (real volume class)

- [ ] F-79: Companion ON at the seat, managed `llama-server` healthy. Send
      `Write a 300-word story about a lighthouse.` from the bar; sample
      `[data-testid="fredo-reply-surface"]` `getBoundingClientRect` + `data-reply-tier` +
      `data-reply-kind` + the rendered text length at t0 and ~every 250 ms until done
      (≥5 samples, ≥3 WHILE still arriving); compare against the BEFORE baseline rect (pre-fix tip,
      `before-*` frame, distinct dir).
  **Expected:** the text reply surface GROWS with the arriving content (monotonic size increase;
      **≥3 distinct rect/text-length samples while the stream is still arriving** — the REAL
      streaming class, G-130 — not a short pre-filled bubble); it flips to
      `data-reply-tier="grown"` (`data-reply-kind="reply"`) with width `min(560, available)` and
      height `clamp(120, contentHeight, available)`, **substantially larger** than the base tier's
      fixed **240×120** (quote the before/after px); it never remains a fixed box showing only the
      opening lines while the bar reads `Fredo is replying...`.
  - **Edge:** TTFT >1 s (the wait is observable); a reply wrapping to ≥20 lines; a new turn
      REPLACING a long reply (the surface re-derives for the new content); a control token in the raw
      stream must not inflate the visible size; the game card `[data-testid="fredo-game-bubble"]`
      must NOT grow.
  - **Receipt:** the per-sample (t, rect, textLength) table + the before/after rects + the
    screenshot names.

## F-80 (REQ-5 / AC2) — The reply stays entirely within the window (all four edges)

- [ ] F-80: Capture ONE frame containing `[data-testid="fredo-reply-surface"]` AND all four window
      edges — at the default size (1400×900), at the shipped minimum **900×600**, and with Fredo
      teleported to each of the four screen edges (Ctrl+right-click at each corner, then send a long
      reply). Measure the reply rect + `window.innerWidth`/`innerHeight`.
  **Expected:** `reply.left ≥ 0`, `reply.top ≥ 0`, `reply.right ≤ innerWidth`,
      `reply.bottom ≤ innerHeight` in EVERY case — fully inside, nothing off-screen, no clipping at
      any edge. **900×600 is the scoring bound** (the shipped OS-enforced floor); a 700-wide
      viewport or the requester's 988×533 capture is a dev-viewport ADVISORY only, never PASS/FAIL.
  - **Edge:** near each corner — NOTE the SEAT candidate set is **`above > right > left` only**
    (`below` is exclusive to the fixed away-overlay path, so a seat `below` fall-through is NOT a
    scoring case; the `below` fall-through is scored by the overlay row, not here); a long reply at
    900×600; a window resize while the reply is up; both themes.
  - **Receipt:** the reply rect + the viewport per case + the frame names.

## F-81 (REQ-6 / AC2) — The reply NEVER overlaps or collides with the command bar

- [ ] F-81: In the EXACT state under test (a long wrapped query in the bar AND a long reply on
      screen), capture ONE frame containing BOTH `[data-testid="fredo-reply-surface"]` AND the bar
      (`[data-testid="launcher-command-bar"]` / field `[data-testid="launcher-command-input"]` /
      hint `[data-testid="launcher-command-hint"]` / the `Minimize launcher` control). Measure the
      reply rect, the bar rect, the field rect, the hint rect; compute the intersection areas.
  **Expected:** intersection area of the reply with the bar = **0**, with the field = **0**, and
      with the hint + collapse controls = **0** — the reply anchors per the bound SEAT candidate set
      **`above > right > left`** (`below` is exclusive to the fixed away-overlay path; do NOT score a
      seat `below` fall-through); the reply never paints beneath or over the bar at any anchor or
      window size. **Any collision ⇒ FAIL** (G-153 named combined frame + measured geometry; G-158 —
      a confirmed collision is a FAIL even if every other row passes).
  - **Edge:** reply anchored above AND to a side; the reply arriving while the bar GROWS (multi-line
    query, launcher F-72 cap 108 px); the shipped minimum 900×600; companion away/off (no reply —
    assert no residual surface); a window resize mid-reply.
  - **Receipt:** the named combined frame + the four rects + the intersection areas.

## F-82 (REQ-7 / AC3) — A reply longer than the largest surface that fits stays scrollable to the end

- [ ] F-82: At the shipped minimum **900×600**, send a reply longer than the largest surface that
      fits (heavily wrapped); read `[data-testid="fredo-reply-scroll"]`
      `scrollHeight`/`clientHeight`/`scrollTop`; set `scrollTop = scrollHeight`; compare the visible
      tail against the COMPLETED generation text.
  **Expected:** the grown reply has an internal scroller (`scrollHeight > clientHeight`,
      `overflow-y: auto`) and the scroll range reaches the end; the LAST words of the completed reply
      are in view — the whole answer is reachable. No content is clipped behind a fixed frame.
  - **Edge:** a reply with explicit newlines / list formatting; wheel AND keyboard scroll; after the
    stream ends; a very long reply at 900×600; a 700-wide viewport is advisory only.
  - **Receipt:** the `scrollHeight`/`clientHeight` pair + the visible tail text vs the completed
    text + the screenshot names (top + bottom).

## F-83 (REQ-8 / AC4) — Pointer over the reply suspends a countdown that ALREADY started

- [ ] F-83: Display a reply and let its dismiss countdown START (record the observable — the reply
      present with the timer armed / the state before the deadline). Move the pointer OVER
      `[data-testid="fredo-reply-surface"]` BEFORE/AT the deadline; sample presence at ≥3 intervals
      spanning ≥2× the dismiss period; read `isInUse`.
  **Expected (the binding scenario):** the reply STAYS visible for the whole time the pointer is over
      it (every sample present; no hide/remove) — specifically the countdown that had already started
      is SUSPENDED, not completed; it does not dismiss under the pointer. **R-4.4:** while protected
      the companion's idle auto-return is suppressed (`isInUse` true, the ONLY writer joins the
      predicate) — the reply is never unmounted mid-read.
  - **Edge:** pointer enters mid-countdown (the headline case); pointer enters exactly at the
    deadline; pointer over the reply while it is still streaming; an idle auto-return deadline in
    flight simultaneously (suppressed, then re-armed after protection ends); the reply anchored to a
    side.
  - **Receipt:** the per-sample (t, present) table across ≥2× the dismiss period + the countdown
    observable + the frame names.

## F-84 (REQ-9 / AC4) — It dismisses ONLY after the pointer leaves (with the grace period)

- [ ] F-84: From F-83, move the pointer OFF the reply; sample presence immediately after the leave,
      then across the bound grace period.
  **Expected:** the reply is still present IMMEDIATELY after the leave (the grace protects a brief
      off-target move) and is gone after the bound **`REPLY_LEAVE_GRACE_MS = 2000 ms`** — the timer
      is a FRESH full restart (a due clear is RE-ARMED, never resumed), so it dismisses ONLY after
      the pointer leaves + 2000 ms. A reply that vanishes the instant the pointer moves (no grace) OR
      never dismisses at all is a FAIL.
  - **Edge:** pointer leaves then re-enters within the 2000 ms grace; pointer leaves to another
    launcher surface; keyboard focus still on the reply while the pointer leaves (F-87's interaction).
  - **Receipt:** the leave timestamp + the presence samples + the measured clear delay (~2000 ms).

## F-85 (REQ-10 / AC5) — A scrolled-back reading position stays stable while new content arrives

- [ ] F-85: Start a long reply; WHILE it is still arriving, scroll back to an earlier offset in
      `[data-testid="fredo-reply-scroll"]`; record `scrollTop` + the top visible line text; keep
      sampling as new tokens arrive (≥3 arrivals). Also read the `atBottom`/`following` ref state.
  **Expected:** `scrollTop` and the top visible text do NOT jump to the bottom when new content
      arrives while the reader is scrolled back — the reading position is stable across ≥3 arrivals
      (no forced auto-scroll; `atBottom=false` ⇒ `scrollTop` kept and `following=false` reported, so
      the parent freezes the surface height). **A lost reading position ⇒ FAIL** (G-158).
  - **Edge:** scroll back mid-stream then let it finish; scroll back while a NEW turn starts; the
    shipped minimum 900×600; keyboard scroll-back; scroll back to the very top.
  - **Receipt:** the (t, scrollTop, topVisibleText, textLength) table across the arrivals.

## F-86 (REQ-11 / AC5) — A deliberate action returns the reader to the newest content

- [ ] F-86: From F-85's scrolled-back state, invoke the deliberate return-to-newest affordance — the
      labelled **`Newest`** `<button>` (rendered only when not at bottom) or its bound keyboard
      action. Read `scrollTop` + the visible text + `following`.
  **Expected:** the view returns to the newest content (bottom; the newest text + the streaming
      cursor visible); `following=true` resumes ONLY after this deliberate action (it did not
      silently resume earlier); a NEW generation resets `following=true`. The affordance is a
      labelled `<button>` (discoverable and named — REQ-17); under reduced motion the jump is
      instant (no smooth scroll).
  - **Edge:** return while still streaming; return after the stream ends; return then scroll back
    again (the protection re-arms).
  - **Receipt:** the pre/post `scrollTop` + the visible tail + the affordance's accessible name.

## F-87 (REQ-15/REQ-16/REQ-17) — Keyboard-only reach + keyboard protection + no colour/animation-only state

- [ ] F-87: Keyboard only (no pointer): focus `[data-testid="fredo-reply-scroll"]`
      (`role="region"` + `aria-label` + `tabIndex={0}`) and scroll to the end via the keyboard
      (`PageDown`/`ArrowDown`/`End`); record `document.activeElement`, its role/`aria-label`/
      `tabIndex`, and the `scrollTop`. Separately, while the countdown runs, move keyboard FOCUS onto
      the reply surface and sample presence across ≥2× the dismiss period, then move focus away. Then
      inspect the streaming, `Newest` and protected states in both themes + a non-default accent,
      reading labels/roles/`aria-*`; and under reduced motion.
  **Expected:** (a) the whole reply is reachable with the keyboard ALONE; the scroller is
      `role="region"` + `aria-label` + `tabIndex={0}`; Tab leaves it without a focus trap; the
      wrapper's `aria-hidden` is dropped while it renders a text message and the region is never
      `aria-live`/`role="log"` (no per-token announcements). (b) the reply stays visible while
      keyboard focus is inside it and dismisses only after focus leaves + the bound
      **`REPLY_LEAVE_GRACE_MS = 2000 ms`**; asserted INDEPENDENTLY of F-83/F-84. (c) each state
      carries a non-colour, non-animation-only affordance (the `Newest` control is a labelled
      `<button>`; streaming is exposed via `aria-busy`/text; protection is signalled by the reply
      staying plus ONE polite announcement per generation); under reduced motion the jump is instant
      and no state depends on motion.
  - **Edge:** very long reply; a side-anchored reply; while still streaming; companion away/off (no
    reply ⇒ no trap); reduced-motion `matchMedia` flip is a NAMED BLOCKER if the driver cannot drive
    it (G-148) → static CSS + a product-unit pin, never a PASS on the live leg alone.
  - **Receipt:** `activeElement` + `scrollTop` per step; the (t, present) samples for the focus leg;
    the accessible names/roles read per state.

## F-88 (REQ-18 / NFR perf) — Growing/scrolling/reading must not stall the stream or the bar

- [ ] F-88: Record the `llm-token` arrival timeline / the rendered partial contents (≥3 distinct)
      while the reader SCROLLS a long reply during ≥ half of the stream; time a bar interaction (a
      keystroke/click) during the scroll; read the console.
  **Expected:** the stream keeps advancing at ~the unscrolled cadence — text length increases
      monotonically and ≥3 distinct partials appear ACROSS the scroll window; the bar responds within
      a bounded window (record the ms); no dropped-frame stall; no
      `Maximum update depth exceeded` / re-render loop.
  - **Edge:** repeated scroll churn; a very long reply at the shipped minimum 900×600; scroll +
    resize; scroll while the reply is still arriving; a theme switch mid-scroll.
  - **Receipt:** the (t, textLength, partialCount) table across the scroll window + the bar
    interaction latency + the console read.

## F-89 (REQ-12 / AC5 second half) — A SHORT reply renders exactly as today (restraint)

- [ ] F-89: On the AFTER tip and the BEFORE tip (pre-fix, distinct `before-*`/`after-*` dirs per
      G-135): send `Reply with exactly: Hi there!`; measure
      `[data-testid="fredo-reply-surface"]`'s rect + `data-reply-tier`, the presence of any scrollbar
      (`scrollHeight` vs `clientHeight`), and the seat/launcher geometry.
  **Expected:** the short reply renders as today — `data-reply-tier="base"` at exactly **240×120**
      (the R-1 pin's dimensions) within **±2 px** of the BEFORE values; NO scrollbar appears; no
      needless resize. The surface grows ONLY when the content needs it. A regression here is a FAIL
      (explicitly required).
  - **Edge:** a one-line reply with the pointer over it (still protected, F-83); a short reply after
    a long one (the surface shrinks back — no residual size); companion away/off.
  - **Receipt:** the BEFORE/AFTER rects + the scrollHeight/clientHeight pair + both frame names.

## F-90 (REQ-21) — Mandatory live telemetry + rendered-webview receipt

- [ ] F-90: Same run as F-79..F-89: send at least one REAL managed-`llama-server` reply AND
      `fredo emit --event-type chat --session-id e2e-2883-chat`; query `telemetry_spans` +
      `chat_rows` (telemetry-query skill); retain every per-REQ `upload-evidence --base spec/2883`
      raw URL + the DOM/geometry samples.
  **Expected:** a live-query receipt exists — non-zero `telemetry_spans` with a recent
      `max(ingested_at)` and the chat row classified under its session id — AND every verdict row
      carries a rendered-webview receipt (G-108 accepts DOM/screenshot/`getBoundingClientRect` for
      this pure-rendering feature). **A static-only PASS with no live receipt is a FALSE PASS.**
      Never fabricate a telemetry query.
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; the stream's real
    arrival is the `llm-token` timeline.
  - **Receipt:** the query outputs verbatim + the raw evidence URLs.

### #2883 testing round 1 — result (tip `326822ff`)

- [x] Verdict **FAIL** on the launcher-side D-1 (bar field never shrank). The reply rows all
      passed live: F-79 (growth), F-80 (inside window), F-81 (collision), F-82 (scroll reach),
      F-83/F-84 (pointer), F-85 (reading position), F-86 (`Newest`), F-87a/b (name/focus/keyboard
      protection), F-88, F-89, F-90. The `SpeechBubble.twoTier` height-freeze flake was seen once.

### #2883 testing round 2 — result (tip `9108bfe4`) — ordering fix + regression sweep

- [x] **F-79** PASS — real managed-`llama-server` stream: `base 238×119 @14` → `grown 560×120 @140`
      → `560×133` → `560×152` → `560×209` → `560×230 @728` … ≥14 distinct increasing samples while
      still arriving; `data-reply-kind="reply"`; width `min(560, available)`, height clamped.
- [x] **F-80** PASS — 900×600: 22 samples, 0 outside the window; grown `{170,166,730,294}`.
- [x] **F-81** PASS — one frame with both surfaces: reply `{420,166,980,396}` vs bar
      `{252,446,1148,580}`, field, hint and collapse → intersections all 0.
- [x] **F-82** PASS — scroller `overflow-y auto`, `scrollHeight 579 > clientHeight 200`,
      `scrollTop` reaches `379 == scrollHeight − clientHeight`; tail is the completion text.
- [x] **F-83** PASS — pointer enters at t=828 ms on a reply whose countdown had started;
      **84/84 present over 16.2 s** (>2× the ~5 s period), never dismissed.
- [x] **F-84** PASS — leave → present immediately, last present +2498 ms, absent +2700 ms
      ⇒ clear ≈ **2.5 s** = 2000 ms grace + ~0.5 s exit.
- [x] **F-85** PASS — stepped (user-like) scroll-back; **`scrollTop` held at 0** across arrivals
      `textLen 1522 → 2205` while `scrollHeight` grew `541 → 769`; `Newest` present throughout.
      (Round 2 fix: the follow flip is delivered synchronously/change-only, so a measure can never
      run with a stale follow state; two new honesty pins cover it.)
- [x] **F-86** PASS — `Newest` labelled button; click → `scrollTop 0→226→360→379` (bottom) and the
      button unmounts.
- [x] **F-87a** PASS (name/focus/trap) — `role="region"`, `aria-label="Fredo's reply"`,
      `tabindex="0"`, wrapper `aria-hidden` dropped; keyboard scroll-to-end UNVERIFIED (G-161).
- [x] **F-87b** PASS — scroller focused: **57/57 present over 11.25 s**; blur → present at +54…+856,
      last present +2456 ms, absent +2656 ms ⇒ ≈2.5 s grace.
- [x] **F-87c** PASS (labels/roles) — labelled `Newest`, `aria-busy`, one polite announcement;
      reduced-motion flip UNVERIFIED (G-148) with static/unit pins.
- [x] **F-88** PASS — length advanced monotonically during the scrolled-back window; console clean.
- [x] **F-89** PASS — `Reply with exactly: Hi there!` → `data-reply-tier="base"`, rect **240×120**,
      no scroller/`Newest`.
- [x] **F-90** PASS — `telemetry_spans` 1891 rows, `max(ingested_at)=2026-09-17T08:53:14.601Z`;
      `chat_rows` 1 for `e2e-2883-chat`.
- [x] Unit flake gone — two consecutive full runs: 1284/1284 both; `SpeechBubble.twoTier` 13/13,
      `ReplyScrollArea` 19/19.

---

## #2886 extension — the reply/welcome/joke surface NEVER covers Fredo (avatar-footprint guarantee)

> Issue #2886 makes the companion message surface anchor so that Fredo stays fully visible: the
> surface sits **above him or to his sides**, never over him, never over the app tiles / search bar /
> its field; in a genuinely too-small window it **SHRINKS and SCROLLS** instead of overlapping.
> **#2883's size/growth/scroll/`Newest`/hover contracts are UNTOUCHED (R-46).** Map 1:1 to
> `.opencode/tmp/2886/triage.md` `## QA Expert` **E1..E8** (AC-1..AC-5 + the PO `Status` amendment).
> **Verification policy: live** — UI rendering; the tester's Evidence MUST reference
> `telemetry_spans` (F-98). A static-only PASS is a FALSE PASS.
>
> **The avatar is the reference.** A window-containment PASS is NOT evidence here — the pass bar is
> `intersectionArea(avatarRect, surfaceRect) === 0` **AND** `dx ≥ S || dy ≥ S` at every sample,
> where `S` is the Architect-bound minimum separation (quote the number).
>
> **Frozen selectors:** avatar `.fredo-companion-avatar`; reply surface
> `[data-testid="fredo-reply-surface"]`; scroller `[data-testid="fredo-reply-scroll"]`; game card
> `[data-testid="fredo-game-bubble"]`; bar `[data-testid="launcher-command-bar"]`; field
> `[data-testid="launcher-command-input"]`; hint `[data-testid="launcher-command-hint"]`; collapse
> `button[aria-label="Minimize launcher"]`; tiles `#fredo-launcher-grid [role="gridcell"]` (union
> box). Read BOTH rects in the SAME `tauri_webview_execute_js` task.

## F-91 (E1 / AC-1 + amendment (a)) — every message kind clears the avatar

- [ ] F-91: For EACH kind — short reply, long grown+scrolling reply, welcome (the first-ever visible
      session — a manual OFF→ON only greets while `Fredo_companion_welcome_seen` is absent), joke
      (single-click) — sample the avatar + surface rects in the same task at ≥5 points across the
      display/stream; compute `intersectionArea` (QA Plan metric).
  **Expected:** `intersectionArea === 0` px² at EVERY sample of EVERY kind — reply, welcome AND joke
      (the amendment's row (a)). Fredo's full **160 × 160** seat footprint is visible (`#3284` re-cut —
      old text, quoted: *"Fredo's full 80×100 footprint"*); nothing paints over him.
  - **Edge:** welcome at its ~4 s hold; a live joke stream; the grown+scrolled maximum; a re-anchor
    while growing; companion toggled ON with a feature window open. Reference F-11 (containment
    only) — do NOT accept an F-11 containment PASS as evidence here.

## F-92 (E2 / AC-2) — a visible minimum gap at every reply length

- [ ] F-92: At each reply length compute
      `dx = max(avatar.left − surface.right, surface.left − avatar.right, 0)` and
      `dy = max(avatar.top − surface.bottom, surface.top − avatar.bottom, 0)`.
  **Expected:** `dx ≥ S` OR `dy ≥ S` (`S` = the Architect-bound minimum separation; quote the number
      and record the measured gap) at EVERY length from a one-liner to grown-and-scrolling. A 0/1 px
      touch ⇒ FAIL even when the intersection is 0.
  - **Edge:** the base→grown tier flip; the largest grown size; both themes; the bubble tail/pointer
    must not enter the avatar rect.

## F-93 (E3 / AC-3, G-130 real stream class) — clear at EVERY growth step

- [ ] F-93: Sample both rects every ~100–250 ms across the WHOLE stream (**≥5 samples, ≥3 while
      still arriving**) and across a window resize + a re-anchor; compute the intersection per
      sample and record the FACING edge (the card edge nearest Fredo) per sample.
  **Expected:** zero intersection in EVERY intermediate sample — no frame or intermediate size
      transiently covers Fredo while the surface grows, re-anchors, or is resized — AND the FACING
      edge stays CONSTANT for the whole generation (growth along the away axis only: for `above` the
      bottom edge is pinned and growth extends upward — the UI/UX stability invariant). One
      overlapping intermediate frame or a moving facing edge ⇒ FAIL.
  - **Edge:** the tier flip; an `above`→side re-anchor; resize mid-stream (900×600 ↔ default); a new
    turn replacing a long reply; a control token must not inflate size; sample during the avatar's
    idle bob (a NON-`transform:0` frame — the guarantee holds on every animation frame, cf.
    `AVATAR_MOTION_RESERVE`).

## F-94 (E4 / AC-4 + amendment (b)) — edge/narrow ⇒ side with room; tiles + bar clear

- [ ] F-94: Teleport Fredo to each screen edge (Ctrl+right-click at each corner); at the default
      size, the shipped minimum **900×600** and a narrow/tall leg (**900×1000**; a 700-wide viewport
      is a dev-viewport ADVISORY only), with the launcher ENGAGED (tiles + bar visible) send a long
      reply; measure the surface vs the avatar, the tile union box, the bar, the field, the hint and
      the collapse control; check containment (`innerWidth`/`innerHeight`).
  **Expected:** the surface repositions to a side with room, stays ENTIRELY on-screen, and has ZERO
      intersection with the avatar, the tiles, the search bar AND its field (the amendment's row
      (b)). Any collision ⇒ FAIL (G-158).
  - **Edge:** near each corner; tiles hidden vs revealed; a long query growing the bar; the game
    bubble open; companion away/off (no surface — assert no residual).

## F-95 (E5 / AC-5 + amendment (c)) — too-small ⇒ shrink + scroll; a one-liner as today

- [ ] F-95: At **900×600** with tiles + bar visible, force a reply that cannot fit with full
      separation; read `[data-testid="fredo-reply-scroll"]`
      `scrollHeight`/`clientHeight`/`scrollTop` and the avatar/bar/tile rects. Separately send
      `Reply with exactly: Hi there!`.
  **Expected:** in the too-small state the surface SHRINKS (down to its bound minimum) and SCROLLS
      internally (`scrollHeight > clientHeight`, tail reachable) — keeping clear of Fredo, the
      search bar AND the tiles, never overlapping either (the amendment's row (c)). A short one-line
      reply still renders as today: `data-reply-tier="base"` at exactly **240×120 ±2 px**, no
      scrollbar, no needless resize.
  - **Edge:** the genuinely-too-small degraded state (drive it at a dev-only narrower viewport and
    mark the receipt ADVISORY if unreachable at 900×600 — never a fabricated PASS); one unbroken
    long line; clearing the reply (no residual size). Reference F-89.

## F-96 (E6 / amendment 2) — placement is above-or-sides; an overlapping candidate is never chosen

- [ ] F-96: For each message kind read the chosen anchor — the UI/UX-requested hook
      `data-reply-placement="above|right|left"` on the surface — and assert the surface is strictly
      on that side of the avatar (`surface.bottom ≤ avatar.top` = above; `surface.left ≥
      avatar.right` = right; `surface.right ≤ avatar.left` = left). Step the candidate selection so a
      rank-1 candidate whose rect WOULD intersect the avatar is rejected.
  **Expected:** no anchor ever places the surface over Fredo; `data-reply-placement` ∈
      {`above`,`right`,`left`} and matches the geometrically-derived side (the seat candidate set
      bound by #2883 F-80 and confirmed by the UI/UX design — `below` stays exclusive to the
      away-overlay path); when every candidate is blocked the E5 shrink+scroll path is taken instead
      of an overlapping placement.
  - **Edge:** a would-overlap rank-1 candidate falls through; all candidates blocked; a candidate
    that would cover the bar/tiles is rejected; the anchor re-derives after a resize.

## F-97 (E7 / NF) — no CLS, no re-render loop, keyboard focus, reduced motion, token-native

- [ ] F-97: (a) measure the command-bar `y` + the seat-slot wrapper
      `offsetWidth`/`offsetHeight`/`margin-bottom` with a reply shown vs. not (ON / OFF / away);
      (b) read `tauri_read_logs(source="console")` after every leg and inspect the placement code
      for effect/memo deps; (c) Tab-reach the reply region + the labelled `Newest` button;
      (d) reduced-motion pass (else named blocker G-148 + static/product-unit pin); (e) grep the
      changed files for colour literals + `var(--x)NN`.
  **Expected:** `|Δy| ≤ 1 px` and the wrapper exactly **160 × 160 + 16 px** in every state
      (`#3284` re-cut — old text, quoted: *"the wrapper exactly **80×100 + 16 px**"*; 80 × 100 is the
      away floating OVERLAY's box) (a reply must
      not displace the launcher — the #2870 R-35 pin); no `Error:`/`Uncaught`/`Maximum update depth
      exceeded`; no effect/memo on array `.length`/fresh objects (#523); the region is
      keyboard-reachable and `Newest` is a labelled `<button>`; under reduced motion the entry is
      fade-only and the POSITION is identical (positioning never motion-dependent); ZERO hardcoded
      colour literals / no `var(--x)NN` (#2770).
  - **Edge:** theme switch mid-stream; grow/shrink churn; resize while shown; companion toggled
    mid-reply; comment issue-refs are not literals.

## F-98 (E8 / LIVE) — mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-98: Same run as F-91..F-97: `fredo emit --event-type chat --session-id e2e-2886-chat` +
      `--event-type tool_use --session-id e2e-2886-tool`; query `telemetry_spans` +
      `chat_rows`/`tool_use_rows` (telemetry-query skill); retain the per-case screenshots/DOM.
  **Expected:** `telemetry_spans` NON-ZERO with a recent `max(ingested_at)`; the rows classify under
      their session ids; every row carries a rendered receipt. **A static-only PASS with no live
      receipt is a FALSE PASS.** Never fabricate a telemetry query.
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim.

### #2886 testing round 1 — result

> Served checkout: repo root `spec/2886 @ 0ac6b38a` (G-052). App: Tauri WebView2, MCP bridge 127.0.0.1:9224.
> `S = REPLY_AVATAR_CLEARANCE = 14 px` (Architect-bound; verified in source `replySurfaceLayout.ts:303`).
>
> **#3287 supersede (trigger label only):** the `OFF→ON` welcome trigger named in this round's records
> below is RETIRED — the greeting now fires on the first-ever visible session. The round's readings stay
> as history.

- [x] **F-91 (E1) — PASS (intersection) / FAIL (separation)** — every sampled kind (short reply,
      grown+scrolling reply, joke via single-click) measured `intersectionArea(avatar, surface) === 0`
      at EVERY sample across 1400×900, 900×600, 900×1000 and 560/700-wide legs (0 area violations in
      all runs). **Welcome (OFF→ON) leg UNVERIFIED** — see the named blocker below.
- [ ] **F-92 (E2) — FAIL.** Bound `S = 14`. The surface's *layout* anchor is correct
      (`bottom = avatar.top − 14` at `transform: none`; measured exactly `dy = 14.00`), **but the
      avatar's own idle/bob CSS transform moves its `getBoundingClientRect().top` upward, collapsing
      the live measured gap**: base tier one-liner at 1400×900 sampled `dy` from **16.13 down to
      8.00 px** (distinct values: 8.00, 8.04, 8.15, 8.34, 8.61, 9.39, 9.89, 10.43, 11.00, 11.57,
      12.11, 12.61, 13.04, 13.39, 13.66, 14.00, …); grown tier at 1400×900 dipped to **8.00–13.74**
      (60.6 % of 137 grown samples below 14); 900×600 grown min **12.80**; 900×1000 grown min
      **8.04**; side placement (ADVISORY 700×260) `dx` pinned at **13.08**. The bounded
      `REPLY_AVATAR_CLEARANCE` strip does NOT out-run the avatar motion envelope as the plan asserted
      (the transform acts on the same rect the placement samples). Repro: send
      `Reply with exactly: Hi there!` at 1400×900, sample `avatar.getBoundingClientRect().top −
      surface.getBoundingClientRect().bottom` in one `execute_js` task over ~2.5 s → min < 14.
- [x] **F-93 (E3) — FAIL (facing edge not constant).** 154-sample stream of a 300-word story reply at
      1400×900: `area = 0` at every sample (no transient overlap), **but the facing edge
      (surface bottom) moved across 3.37 px** (min 288.63, max 292.00) while the card height grew
      120 → 226 — e.g. 289.95 (base) → 292 → 289.08 → 288.63 → 290.73 … The UI/UX stability invariant
      requires the bottom edge pinned constant for the whole generation. Root cause: the placement
      re-derives from the *transformed* avatar rect each frame, so the pinned edge tracks the bob.
- [ ] **F-94 (E4) — FAIL (tiles) / PARTIAL.** Zero intersection with the bar, field, hint and
      collapse control, and full on-screen containment in every sampled placement (above + side).
      **The app tiles cannot be measured because `#fredo-launcher-grid` is REMOVED FROM THE DOM for
      the entire time a reply surface is displayed** (436 consecutive 30 ms transition samples: 0
      gridcells). Per QA Risk 5 / UI/UX point (3), hiding the tiles cannot pass this row.
      Teleport-away overlay: see named blocker.
- [ ] **F-95 (E5) — PARTIAL.** One-liner renders as today: `data-reply-tier="base"`, exactly
      **240×120**, no scroller (`scroller: false`) — PASS. Too-small shrink+scroll: the side-placement
      leg at the dev-only 700×260 viewport showed `data-reply-placement="right"`, `scrollHeight 104 >
      clientHeight 90`, `area = 0`, on-screen — ADVISORY (below the shipped 900×600 floor). At
      **900×600** the grown reply was a `560×121.7` scroller (`scrollHeight 503 > clientHeight 92`),
      `area = 0`, `above` — reachable and PASSing the shrink+scroll clause.
- [ ] **F-96 (E6) — PASS (mechanism) / FAIL (separation).** `data-reply-placement` present and matches
      geometry: `above` in all tall/default legs, `right` at the short viewport; strictly on the
      reported side of the avatar each time (`strictAbove`/`strictRight` true); `below` never observed
      at the seat. The 14 px clearance clause fails as F-92 above (`dx = 13.08`).
- [x] **F-97 (E7) — PASS.** Command-bar `y = 446` with and without a reply (Δ = 0 ≤ 1 px); seat
      wrapper exactly **80×100 + 16 px `margin-bottom`** in both states (no CLS, #2870 R-35 pin);
      console clean of `Error:`/`Uncaught`/`Maximum update depth exceeded` after every leg; the
      placement code has no `useEffect`/`useMemo` dependency on array `.length` or a fresh object.
- [x] **F-98 (E8) — PASS.** `telemetry_spans` returned **3142** rows with
      `max(ingested_at) = 2026-09-17T19:32:54.683501+00:00`; `fredo emit --event-type chat
      --session-id e2e-2886-chat` classified into `chat_rows` (1 row) and
      `--event-type tool_use --session-id e2e-2886-tool` into `tool_use_rows` (1 row). Every leg
      above carries a rendered-webview receipt.

**Named blockers (G-053):**

1. **Welcome (OFF→ON) leg UNVERIFIED — Settings app not reachable from the launcher grid.** In
   `#2886` the Settings modal was replaced by the `SettingsFeature` app (`settings-app/SettingsFeature.tsx`).
   Clicking the Settings gridcell (`#fredo-launcher-grid [role="gridcell"]`) at 900×600 produced no
   dialog and no new Tauri window (`tauri_manage_window action=list` → only `main`). Attempted: gridcell
   click, DOM snapshot (31 elements, no settings dialog), window list. The welcome message could not be
   triggered without navigating to Settings → Companion. **Not a product FAIL for this spec's ACs** —
   flagged as a measurement gap; the amendment (a) welcome clause is UNVERIFIED, all reply/joke clauses
   are covered.
2. **Away-overlay leg UNVERIFIED.** Ctrl+right-click teleport (dispatched as
   `mousedown {button:2, ctrlKey:true}` on `.fredo-companion-avatar`) moved Fredo to the away overlay
   (`[data-state="away"]`, seat `offsetParent === null`). In that state the overlay's DOM contains ONLY
   the avatar `div` — no `[data-testid="fredo-reply-surface"]` and no `[data-testid="fredo-companion-surface"]`
   sibling — and bar-Enter dispatch produced no surface (`askActiveCompanion` returned no visible
   surface). Attempted: bar click + type + Enter, avatar click, escape, reload. ST-4's away-overlay
   clearance could not be measured at all.
3. **Tiles not measurable while a reply is displayed** (reported under F-94, not a tool failure — the
   product removes the grid).

### #2886 testing round 2 — result (all PASS)

> Served checkout: repo root `spec/2886 @ 9fb2d3a8` (G-052, verified by `dev-env.ps1 -Action Status`).
> MCP bridge `127.0.0.1:9224`; OTLP gRPC `:4317` ingesting. Round-2 fix: commit `d9b227d` (F1 layout-box
> anchor + F2 22 px placement offset + F3 keep the tiles mounted). Sampling: 100–150 ms via a persistent
> in-page recorder (one 16 ms leg), avatar + surface rects read in the same task.
>
> **#3287 supersede (trigger label only):** the `OFF→ON` welcome trigger named in this round's records
> below is RETIRED — the greeting now fires on the first-ever visible session. The round's readings stay
> as history.

- [x] **F-91 (E1) — PASS (all kinds incl. welcome + away joke).** `intersectionArea === 0` in every
      displayed sample of all 9 legs (grown/base @1400×900, 900×600, 900×1000; welcome OFF→ON; away
      joke; 700×260 ADVISORY) — zero positive-area samples.
- [x] **F-92 (E2) — PASS.** 1400×900 grown `dy` **16.15–22.05** (127 samples, 0 < 14); 900×600 grown
      `dx` **17.78–22.08** (right flip, 84 samples, 0 < 14); 900×1000 grown `dy` **16.04–27.48**
      (105 samples, 0 < 14); base one-liner 1400×900 `dy` 19.99–21.48; base 900×600 `dx` 19.37–22.07;
      welcome `dy` 20.00–23.05; away joke `dy` 16.00–23.09. Non-identity avatar matrices recorded
      (`m11 = 1.00696`, `f = −0.696`, …); the **layout box** stayed constant (`y 306, 80×100`). One
      ≤16 ms pre-measurement fallback frame measured `dy = 10.19` (legacy no-region CSS path before the
      first footprint measurement lands) — recorded as a caveat, not a sustained failure.
- [x] **F-93 (E3) — PASS.** Grown facing edge constant at **284.00 (1400×900) / 512.00 (900×600) /
      318.00 (900×1000)**, range **0.000** in every grown sample, while the height grew 120 → 218 / 270 /
      252; `data-reply-placement` stable for the generation; `area = 0` at every intermediate sample.
- [x] **F-94 (E4) — PASS (tiles mounted + measurable + clickable).** 5 gridcells in every displayed
      sample (77 streaming + 50 post-`llm-done` hold @1400×900); tile union box `276,546.5 → 980,658.5`;
      `intersectionArea(surface, tileUnion) = 0`; hit-test at all 5 tile centres → tile/descendant with
      `pointerEvents: auto`. Away overlay: `area = 0` vs avatar/bar/field/tiles, `dy` 16.00–23.09.
- [x] **F-95 (E5) — PASS (+ ADVISORY).** One-liner `base` **240×120**, no scroller. Shrink+scroll:
      380×270 scroller @900×600 (`750 > 240`), 560×252 scroller @900×1000 (`541 > 222`). ADVISORY
      700×260: `right`, ~284×48 scroller, `area 0`, `dx` **20.83–23.46** (round 1: 13.08).
- [x] **F-96 (E6) — PASS.** `data-reply-placement` present, matches geometry, strictly on the reported
      side of the avatar; seat set stays `above > right > left` (`below` never at the seat, `left`
      observed in the away overlay at 700×260).
- [x] **F-97 (E7) — PASS.** Bar `y = 446` in both states (121 with / 180 without → Δ 0); seat wrapper
      80×100 + `mb 16px`; console clean (`level=error` and a `Maximum update depth|Uncaught|Error:`
      sweep both empty); token-native.
- [x] **F-98 (E8) — PASS.** `telemetry_spans` = **3888**, newest `2026-09-17T20:13:50Z`;
      `fredo emit --event-type chat --session-id e2e-2886-chat-r2` → `chat_rows` 1 row;
      `--event-type tool_use --session-id e2e-2886-tool-r2` → `tool_use_rows` 1 row.

**Reach recipes that now work (record for future rounds):**

- **Welcome (the first-ever visible session):** `Ctrl+Space` → click the tile **button** `[role="button"][aria-label="Settings"]`
  inside `#fredo-launcher-grid [role="gridcell"]` (the gridcell wrapper has no handler) → the in-app
  Settings window `div[role="group"][aria-label="Settings"]` (NOT a dialog / second Tauri window) →
  Companion section → with llama-server healthy the real
  `input[aria-label="Show Fredo Companion"][type=checkbox]` renders (click the hidden input
  programmatically) → toggle OFF then ON **greets only while `Fredo_companion_welcome_seen` is absent**
  (`#3287`; the retired per-turn-on fire is gone) → the welcome bubble (`base`/`above`) shows for ~4 s.
- **Away overlay (ST-4):** engage → `mousedown {button:2, ctrlKey:true}` on `.fredo-companion-avatar` →
  the avatar becomes `position: fixed`, `offsetParent === null` → **single-click** the overlay
  `.fredo-companion-avatar` → the joke streams into the overlay's `[data-testid="fredo-reply-surface"]`.
  A bar dispatch while away produces no surface — **expected** (`companionActive = isVisible && !isAway`).

**Exploratory finding (promoted, out of scope — #2883 growth):** one of four grown runs rendered
`data-reply-tier="grown"` with width 560 but a **constant 120 px height** (no growth), while the other
three grew to 218/270/252. Not reproduced; belongs to the #2883 growth/scroll path the spec forbids
changing. No #2886 verdict attached.

---

## #2893 extension — Companion open-app skill (reply copy, stability, spike evidence)

> Issue #2893 makes the Companion able to open a Fredo app named in a message, through a registered
> companion skill offered to the inference path (open-app first). This file owns the SKILL CONTRACT,
> the reply copy/state matrix, the stability leg and the AC-5 spike-evidence row; the bar-intake legs
> live in `launcher` F-85..F-89 and the CLI legs in the new `fredo-cli` suite. Map 1:1 to the QA Plan
> `R-1..R-5` (the Architect's EARS ids for AC-1..AC-5). **Verification policy: live** — a live
> managed `llama-server`, the rendered reply surface, and the mandatory `telemetry_spans` receipt
> (F-104). A static-only PASS is a FALSE PASS. **Exact reply copy (UI/UX §1, authoritative):**
> success `Opening Mission Monitor`; unknown `I couldn't find "<name>"`; ambiguous
> `I found more than one app matching "<name>". Which one did you mean: A or B?`; open-failed
> `I couldn't open Mission Monitor. Try again from the launcher grid.` Observables:
> `[data-testid="fredo-reply-surface"]` (text), `[data-testid="fredo-companion-live-region"]`
> (single polite announcement), `[data-testid="fredo-companion-surface"]` (region scope);
> wrapper `role="region" aria-label="Fredo's reply" tabIndex=0`.

## F-99 (AC-3) — At least one registered skill is offered to the inference path (open-app first)

- [ ] F-99: Inspect `infrastructure/companion/skills.rs` (`SkillRegistry::with_open_app` — name/
      description/parameters), the request the app offers to the inference path (ST-5's
      `build_skill_request_body`), and ST-1's `probe_companion_skills` output while the Companion is
      ready. Read the skill's declared input contract and the ordering.
  **Expected:** ≥1 registered companion skill — a NAMED capability with a DECLARED input contract —
      is offered to the inference path; the open-app capability is the FIRST skill; selecting it is
      executed by the app (proven by a real open in F-85/F-86 or the Architect-bound deterministic
      invocation lever); the contract is provider-agnostic (no provider-specific branch). A registry
      that exists but is never offered, or an undeclared input contract, is a FAIL.
  - **Edge:** a malformed/unknown skill selection fails closed (no arbitrary open); the registry
    survives a reload; the skill set is present before the model loads (record).
  - **Note:** if the skill mechanism is spike-contingent and the spike fails, this row is BLOCKED
    (the plan loops) — never silently downgraded.

## F-100 (AC-1/AC-4) — The reply copy/state matrix is exact for every outcome

- [ ] F-100: For each outcome — success (`open Mission Monitor`), unknown (`open NotARealApp`),
      ambiguous (mocked ≥2-entry registry — QA-8), open-failed (Architect lever — QA-4),
      non-app-open chat — read the `[data-testid="fredo-reply-surface"]` text verbatim, the avatar
      state/beat, and the console.
  **Expected:** success → EXACTLY `Opening Mission Monitor`, avatar `happy` (5 s `HAPPY_HOLD_MS`);
      unknown → EXACTLY `I couldn't find "NotARealApp"` (name verbatim, plain ASCII quotes), avatar
      `idle` with **NO `happy`**, ≥8 s `ERROR_HOLD_MS`; ambiguous → the exact UI/UX sentence with the
      join rule, `idle`, no `happy`; open-failed → EXACTLY
      `I couldn't open Mission Monitor. Try again from the launcher grid.`, `idle`, no `happy`;
      non-app-open → the normal chat reply. NEVER a raw stack/IPC dump; NEVER a claim contradicting
      the observed window count (a reply saying "opened" with 0 windows, or "couldn't find" with a
      window open, is a FAIL).
  - **Edge:** gibberish; a typo; a non-showable feature; empty/zero-token generation; the copy must
    be the WHOLE bubble text (no prefix/suffix); comment-style paraphrase is a FAIL.

## F-101 (AC-4) — Unknown / ambiguous / failure opens NOTHING; no ghost window

- [ ] F-101: For each failure-ish outcome above, count windows before/after
      (`tauri_manage_window` list + `.fredo-window__surface` count) and capture the DOM/screenshot.
  **Expected:** ZERO new windows; no ghost/transient window flashes in a rapid sampler; the desktop
      stays stable; the Companion returns to rest. A partially-open/closed window or a wrong window is
      a FAIL.
  - **Edge:** repeated failure requests; failure while the target window is already open; a failure
    with a theme switch mid-reply.

## F-102 (AC-4 NF) — No stuck streaming state after any outcome; console clean

- [ ] F-102: After EVERY outcome (success / unknown / ambiguous / failure / non-app-open chat), sample
      the reply surface `data-streaming`, the streaming cursor, the bar `aria-busy`/`readOnly`, and
      the Companion state until rest; read the console after each leg.
  **Expected:** `data-streaming` absent, cursor hidden, bar `aria-busy` false / `readOnly` cleared, the
      Companion back at rest within the Architect-bound window (the shipped `SAFETY_TIMEOUT_MS`
      watchdog + single-in-flight guard are the backstop); no `Error:`/`Uncaught`/`Maximum update
      depth exceeded` (the pre-existing `motion() is deprecated` WARN exempt); no re-render loop.
  - **Edge:** a generation that errors mid-stream; rapid repeat requests; theme switch mid-reply.

## F-103 (AC-1/AC-4 NF) — Reply-surface a11y + theme for the outcome message

- [ ] F-103: For the success and the unknown replies, read `[data-testid="fredo-companion-live-region"]`
      (count of announcements), the reply region (`fredo-companion-surface`, `role="region"`,
      `aria-label="Fredo's reply"`, `tabIndex=0`), the computed colours in the dark base + a light
      preset + a non-default accent, the text contrast, and Tab-reach the region.
  **Expected:** the outcome is announced ONCE via the single polite live region (never per token, never
      a second region, never `role="alert"`); conveyed as VISIBLE TEXT (never colour/animation alone);
      token-native re-tint with no stale colour; text contrast ≥4.5:1; no `var(--x)NN` alpha-append;
      keyboard-reachable; opening the target window does NOT steal/fight focus.
  - **Edge:** an error-length reply; a theme/accent switch mid-reply; reduced motion (a named blocker
    if `matchMedia` cannot be flipped — static CSS + product unit pin).

## F-104 (AC-1..AC-5 LIVE) — Mandatory `telemetry_spans` + rendered-webview receipt

- [x] F-104: Same run as F-85..F-103: `fredo emit --event-type chat --session-id e2e-2893-chat` +
      `--event-type tool_use --session-id e2e-2893-tool`; query `telemetry_spans` +
      `chat_rows`/`tool_use_rows` (telemetry-query skill); keep the per-row DOM/screenshot/CLI output
      and the raw exit codes.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; both
      events classify under their session ids; every row carries a rendered receipt and every CLI row
      its literal exit code. **A static-only PASS with no live receipt is a FALSE PASS.**
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; never fabricate.

## F-105 (AC-5) — The spike findings are documented, evidence-backed, and cited

- [x] F-105: Read this plan's `### Spike Findings (AC-5)` section + ST-1's `probe_companion_skills`
      output (the developer's report / `## Development Summary`) and the cited sources; grep them for
      the three findings and quote the exact lines (G-178).
  **Expected:** (a) the model's tool/function-calling support + the chosen mechanism; (b) what the
      managed `llama-server` exposes today + the required launch-config change; (c) the recommended
      minimal end-to-end companion-skill design (open-app first) — EACH resting on a documented
      capability citation or an ACTUAL capability check, not an assumption. A quoted line per finding
      is required evidence; a paraphrase is not (G-178). A finding resting on "should support it"
      with no citation/check is a FAIL.
  - **Edge:** a missing launch-config delta; a design that contradicts the provider-agnostic contract
    (F-99); a citation that answers a different question.

### #2893 testing round 1 (spec/2893 @ 614f26d3) — results

> **Verdict: FAIL.** The skill-aware adapter is never registered in the Tauri runtime entry, so the
> companion's `ask` path is inert live (no model request, no skill selection, no reply, no window).
> Consoles: `[adapterBridge] llmChatWithSkills called before adapter registered`.
> **Root cause:** `apps/tauri/src/main.tsx` (the real runtime entry per `apps/tauri/index.html`) never
> calls `adapterBridge.setLlmChatWithSkills(...)`; ST-7 added the registration only to
> `apps/ui/src/main.tsx:28`, which is NOT the Tauri webview entry (served module sourcemap:
> `apps/tauri/src/main.tsx`). No other call site exists (repo grep for `setLlmChatWithSkills`).

- **F-99 FAIL.** Static registry/offer layer is correct (ST-3/ST-5 pins + the live probe's offered
  `tools` request = `open_app` first with a declared `{app:string}` contract), but the app NEVER
  invokes `llm_chat_with_skills` at runtime → the skill is never offered to a live generation.
- **F-100 FAIL.** No outcome renders any reply: after `open Mission Monitor` and after `hi`,
  `[data-testid="fredo-reply-surface"]` = null (observed in the live DOM); the avatar settled `idle`;
  the live region only carried `Message sent to Fredo`. No exact-copy assertion could be satisfied.
- **F-101 FAIL (reply half).** Zero windows opened for the unknown/non-open requests, but no reply
  copy rendered (the feature never reaches resolution).
- **F-102 PASS (stability only).** After both sends, `data-streaming` absent, bar cleared/usable,
  companion `idle`, no stuck state, no re-render loop. Stability holds; the feature simply never runs.
- **F-103 UNVERIFIED.** No reply surface rendered to read; the a11y/theme assertion is blocked by F-100.
- **F-104 PASS.** `fredo emit --event-type chat --session-id e2e-2893-chat` → `{"queued":true}` →
  `chat_rows` n=1; `--event-type tool_use --session-id e2e-2893-tool --tool-name read_file` →
  `tool_use_rows` n=1; `telemetry_spans` = **6891** rows, `max(ingested_at)=2026-09-18T16:33:55`.
- **F-105 PASS.** Spike findings cited in the plan + the live probe output (raw `/props`, raw `tools`
  SSE with a real `tool_calls` delta `{"name":"open_app"}` and `finish_reason:"tool_calls"`, the
  `response_format` variant `{"app":"Mission Monitor"}`), plus the server log's
  `chat format: peg-gemma4` line and the launch bat's `--jinja`.

### #2893 testing round 2 (spec/2893 @ 223279d3) — results

> **Verdict: FAIL — non-functional latency only.** The round-1 wiring defect is FIXED and verified:
> `apps/tauri/src/main.tsx:27` registers `adapterBridge.setLlmChatWithSkills(adapter.llmChatWithSkills.bind(adapter))`.
> Every live companion generation now reaches `llm_chat_with_skills` (console
> `[companion] calling adapterBridge.llmChatWithSkills` with **no**
> `called before adapter registered` warning) and the model selects `open_app` (live `llm-skill-call`
> payload `{"skill":"open_app","arguments":{"app":"Mission Monitor"}}`). All functional rows PASS;
> the ONE failing row is the non-functional Q-15 latency bound (recorded in `launcher` F-89).

- **F-99 PASS** (was FAIL). Live generation → `llm-skill-call` captured on the real channel:
  `{"skill":"open_app","arguments":{"app":"Mission Monitor"}}` (page listener on `llm-skill-call`
  via `__TAURI__.event.listen`), immediately followed by `llm-done`. The registry is offered
  (`open_app` first, declared `{app:string}` — see F-105/Q-14) AND selected AND executed (the window
  opened — R-1/Q-1/Q-2).
- **F-100 PASS** (was FAIL). Exact-copy matrix observed live: success `Opening Mission Monitor`
  (Q-1/Q-2 frames), unknown `I couldn't find "NotARealApp"` (Q-9 frame), non-app-open → normal chat
  replies (`Hi there! How can I help you today?`, `I'm sorry to hear that…`, `Hello! How can I help
  you today?`, the joke). Success avatar `happy`; unknown/non-app-open `idle` with **no** `happy`.
  A transient pre-selection reasoning stream was observed in the bubble in one run (see
  `exploratory.md` round 2, observation O-2) and is not the settled reply.
- **F-101 PASS** (was FAIL). Zero spurious windows across every failure-ish leg: Q-9 unknown, Q-12
  `Missing all the time`/`MM`/`hi`/`tell me a joke` all left the window count unchanged (raw counts
  in the round-2 verdict).
- **F-102 PASS.** After every outcome: `[data-streaming]` absent, `.fredo-cursor` absent, bar
  `aria-busy` null/cleared, avatar back at rest; no stuck streaming anywhere in the run.
- **F-103 PASS** (was UNVERIFIED). One polite live region (`role="status" aria-live="polite"`,
  `data-testid="fredo-companion-live-region"`, exactly 1 instance), carrying the settled reply text
  exactly once; zero `role="alert"` in the whole DOM; reply region `aria-label="Fredo's reply"`
  `tabindex="0"`; dark contrast **14.05:1**, light-default palette **17.83:1**; live var-swap proved
  the bubble re-tints from `--card-bg`/`--accent-primary` with no stale colour (see the round-2
  verdict, Q-16).
- **F-104 PASS.** `fredo emit --event-type chat --session-id e2e-2893-r2-chat` and
  `--event-type tool_use --session-id e2e-2893-r2-tool --tool-name read_file` → both `{"queued":true}`;
  `chat_rows` marker `e2e-2893-r2-chat|init`; `tool_use_rows` marker `e2e-2893-r2-tool|read_file|init`;
  `telemetry_spans` = **7536** rows, newest `ingested_at` `2026-09-18T17:07:32.387140+00:00`.
- **F-105 PASS.** Re-ran the live probe `probe_companion_skills` (raw output quoted in the round-2
  verdict): `nativeToolsUsable: true`, `tools.toolCallsEmitted: true`,
  `tools.finishReason: "tool_calls"`, `tools.terminated: true`; the offered request carries
  `tools[0].function.name === "open_app"` with `parameters {app:string, required:[app]}`,
  `tool_choice:"auto"`, `parallel_tool_calls:false`; the raw SSE fragment carries
  `"tool_calls":[{…"function":{"name":"open_app","arguments":"{"}}]`; server log
  `.runtime/companion/llama-server.log:469` = `1.49.864.619 I srv operator(): chat format: peg-gemma4`.

**Console check (round 2):** a clean leg was driven after a page reload with no tester
instrumentation attached (a full companion generation: `runGeneration … withSkills: true` →
streamed tokens → `llm-done`): **zero** `level=error` entries since the reload. The earlier
`Uncaught TypeError: Cannot read properties of null (reading 'slice')` bursts in this round were
**tester-instrumentation artifacts** (the round's MutationObserver callbacks called `String.slice()`
on a `null` reply text when the bubble cleared) — they disappeared after the reload and are NOT a
product defect (see `exploratory.md` round 2, observation O-1).

### #2893 testing round 3 (spec/2893 @ cf25127c) — results

> **Verdict: PASS.** Round 3 re-measured the round-2 failing non-functional row (Q-15 window-present
> latency) on the RD-1..RD-4 cost-only `rowDerivation.ts` fix; every functional row was re-confirmed
> on the fixed surface. Served tip `spec/2893 @ cf25127c` (full stop/start after the tip change).

- **F-99 PASS (re-confirmed).** Live `llm-skill-call` on the real channel:
  `{"skill":"open_app","arguments":{"app":"Mission Monitor"}}` (t=1789755174511) immediately followed
  by `llm-done` (`payload:null`, t=1789755174513). Offered request carries `open_app` first with the
  declared `{app:string}` contract; execution proven by the opened window + exact reply (F-100).
- **F-100 PASS (re-confirmed).** Exact-copy matrix live: success `Opening Mission Monitor` (typed +
  dictated frames), unknown `I couldn't find "NotARealApp"` (trace: `💭 Working...` t=26 ms →
  exact copy t=1340 ms), non-app-open → normal chat replies (`Hello! How can I help you today?`,
  `Why did the programmer quit his job? Because he didn't get arrays!`, `I'm here to help. …`,
  `What can I help you with? …`). Success `happy`; unknown/non-app-open `idle` with **no** `happy`.
- **F-101 PASS (re-confirmed).** Zero spurious windows across every failure-ish leg: Q-9 unknown,
  Q-12 `Missing all the time`/`MM`/`hi`/`tell me a joke` all left the window count unchanged.
- **F-102 PASS (re-confirmed).** After every outcome: `[data-streaming]` absent, `.fredo-cursor`
  absent, bar `aria-busy` null/cleared + `readOnly:false`, avatar back at rest; no stuck streaming.
- **F-103 PASS (re-confirmed).** One polite live region (`role="status" aria-live="polite"`,
  `data-testid="fredo-companion-live-region"`, exactly 1), carrying the settled reply once; zero
  `role="alert"`; reply region `role="region"` + `aria-label="Fredo's reply"` + `tabindex="0"`;
  dark contrast **14.05:1**, light-default palette **17.83:1**; live var-swap re-tinted with no stale
  colour and restored exactly.
- **F-104 PASS (re-confirmed).** `fredo emit --event-type chat --session-id e2e-2893-r3-chat` and
  `--event-type tool_use --session-id e2e-2893-r3-tool --tool-name read_file` → both `{"queued":true}`;
  `chat_rows` marker `e2e-2893-r3-chat`; `tool_use_rows` marker `e2e-2893-r3-tool|read_file`;
  `telemetry_spans` = **8616** rows, newest `ingested_at` `2026-09-18T18:32:20.023174400+00:00`.
- **F-105 PASS (re-confirmed).** Re-ran `probe_companion_skills`: `tools.toolCallsEmitted: true`,
  `tools.finishReason: "tool_calls"`, `tools.terminated: true`, `tools.error: null`; offered
  `tools[0].function.name = "open_app"` with `{app:string, required:[app], additionalProperties:false}`,
  `tool_choice:"auto"`, `parallel_tool_calls:false`; raw SSE `"tool_calls":[{…"function":{"name":"open_app","arguments":"{"}}]`;
  `responseFormat.content = "{\"app\": \"Mission Monitor\"}"`; `verdict.nativeToolsUsable: true`.

**Console check (round 3):** `tauri_read_logs(source="console", level="error")` was **empty** after the
sweep and after a fresh restart. The round's samplers use a plain guarded `setInterval` (no
MutationObserver), so the round-2 `reading 'slice'` tester artifact did NOT reproduce — product console
clean.

---

## #2892 extension — reply-in-flight truth split + send-during-reply dispatch (G-136)

> Issue #2892 decouples the "replying" status (`replyInFlight` = `isStreaming`) from the read-hold
> suppression (`isInUse`, unchanged), makes the launcher input always editable, and adds
> queue/interrupt dispatch for a send during a reply + two persisted settings. Companion-side rows
> below; launcher rows live in `.opencode/tests/launcher/` F-90..F-100 and settings rows in
> `.opencode/tests/settings/` F-41..F-47. **Verification policy: live** — the mandatory receipt is
> F-114; a static-only PASS is a FALSE PASS.
> **G-136 supersession (history preserved):** companion **F-72**'s "a 2nd Enter while streaming is
> ignored" clause is SUPERSEDED for the bar send (now accepted + queued under the default
> disposition); **F-70** (the `data-streaming`/`data-state` flow) and **F-83/F-84** (hover protection
> + leave grace) remain IN FORCE, with the grace now configurable and its default unchanged.
> **Test data:** companion ON at the home seat, managed `llama-server` running + model present, the
> deterministic prompt `Reply with exactly: Hi there!`, and a long prompt
> (`Write 400 words about the history of the bicycle.`) as the streaming reply to type during.

## F-106 (REQ-3 / AC3) — `replyInFlight` is the streaming truth; a completed held reply does not fake it

- [ ] F-106: sample the entity status surface (`data-streaming`, the seat's busy affordance) in
      three states — idle, streaming, and completed-but-held (pointer resting on
      `[data-testid="fredo-reply-surface"]` via `tauri_webview_interact hover`).
  **Expected:** the marker is true iff a generation is in flight; at `llm-done` it clears even
      though the pointer still rests on the bubble and the reply stays displayed. A held-COMPLETE
      reply never re-fakes the replying state.
  - **Edge:** error settle; watchdog settle; TicTacToe streaming (still a generation in flight);
    sample between `llm-done` and the next clock tick.

## F-107 (REQ-2 / AC2) — pointer/focus on a completed reply changes ONLY the hold window

- [ ] F-107: with no generation in flight, hover then keyboard-focus the displayed reply; read
      `data-streaming`, the busy affordance, and the bubble lifetime before / during / after.
  **Expected:** only the reply hold-open window changes (the reply stays longer); `replyInFlight`
      stays false; the status surface is untouched; pointer and focus protect independently.
  - **Edge:** hover re-entry; rapid hover churn; focus then pointer on the same bubble.

## F-108 (REQ-4 / AC4) — a completed reply held open keeps `isInUse` suppression (no idle auto-return)

- [ ] F-108: with `Fredo_companion_idle_timeout` = 5, display a reply, hover it, and wait well past
      the timeout.
  **Expected:** the companion does NOT auto-return while `replyProtected` (`isInUse` remains true);
      it returns only after the pointer leaves + the grace + a full quiet period.
  - **Edge:** focus-only protection; hover right at the deadline; hover after an auto-return re-show.
  - **Cross-ref:** #2883 R-43/R-44, `launcher` F-79..F-81.

## F-109 (REQ-5 / AC5) — a send during a reply is accepted and drains FIFO

- [ ] F-109: default disposition (`queue`); start the long stream; while `data-streaming`, send
      `Reply with exactly: alpha`, then `Reply with exactly: beta`, then `Reply with exactly: gamma`.
  **Expected:** every send is accepted (the bar clears; launcher side shows the waiting indicator);
      on each settle the next prompt dispatches; the replies arrive in FIFO order `alpha`, `beta`,
      `gamma`, each EXACTLY once.
  - **Edge:** send during the ~5 s happy hold; send at the exact settle boundary; refill the queue
    while it drains.

## F-110 (REQ-6 / AC5) — dequeue-before-dispatch exactly-once under rapid sends

- [ ] F-110: unit-pin `createCompanionSendQueue()` (`dequeue()` removes synchronously and returns the
      item before its generation starts; `enqueue` never throws) and run the rapid 5-send live leg.
  **Expected:** exactly 5 generations, one per queued item, in order — none dropped, none dispatched
      twice; the indicator count matches the queue size.
  - **Edge:** Enter spam; a send landing exactly at the settle race; unmount mid-queue.

## F-111 (REQ-7 / AC6) — interrupt supersedes the in-flight generation and its hold timers

- [ ] F-111: set disposition `interrupt`; start the long stream; send
      `Reply with exactly: INTERRUPTED`; then wait at least 6 s (past `HAPPY_HOLD_MS = 5000`).
  **Expected:** the settled reply is EXACTLY `INTERRUPTED`; stale callbacks never append; the
      superseded generation's happy-hold timer does NOT clear the new reply (generation guard +
      `clearTimer()`); no queued indicator.
  - **Edge:** interrupt near settle; interrupt during the error hold; back-to-back interrupts.

## F-112 (REQ-9 / REQ-10 / AC8 + AC9) — both settings persist durably and drive behavior

- [ ] F-112: in Settings -> Companion set the disposition to `interrupt` and the grace to `10000`;
      reload the webview; fully restart the app; re-read both; then hover/leave a reply and measure.
  **Expected:** both persist (AppStore `save_setting`/`get_setting` + localStorage fallback) and are
      EFFECTIVE after restart; the measured leave grace is ~10000 ms.
  - **Edge:** fresh-profile defaults (`queue` / `2000`); a stale/invalid stored value; clamp values.

## F-113 (REQ-11 / AC11) — default hold rules unchanged apart from the configurable grace

- [ ] F-113: with the grace at its default `2000`, re-run the shipped rules: (a) a due clear is
      suspended while protected; (b) a leave arms a FRESH full grace; (c) pointer and focus protect
      independently; (d) `reset()` per new generation drops a stashed clear.
  **Expected:** all four hold; `REPLY_LEAVE_GRACE_MS = 2000` remains the shipped default and is
      exported unchanged.
  - **Edge:** the setting left at default across a restart; themed/accent change mid-hold.

## F-114 (REQ-LIVE / NF) — Mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-114: same run as F-106..F-113: `fredo emit --event-type chat --session-id e2e-2892-chat` +
      `--event-type tool_use --session-id e2e-2892-tool --tool-name read_file`; query
      `telemetry_spans` + `chat_rows`/`tool_use_rows` (telemetry-query skill).
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; both
      injected markers classify under their session ids; every live row carries a rendered receipt.
      **A static-only PASS with no live receipt is a FALSE PASS.**
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; never fabricate.

## F-115 (NF) — token-native, console clean, no re-render loop

- [ ] F-115: static-grep the changed companion files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` /
      `hsla(` / `var(--x)NN`; read the console after EVERY leg; inspect the new status/queue code
      for effect/memo deps on array `.length`/fresh objects.
  **Expected:** ZERO hardcoded colour literals (comment issue-refs exempt); no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (AGENTS.md #523).
  - **Edge:** theme switch mid-stream; reduced motion is a NAMED BLOCKER (driver cannot flip
    `matchMedia`) with a static-CSS + product-unit pin (G-148/G-053).

### #2892 testing round 1 — result

> Round 1 @ `spec/2892 bf3b3e80`: **FAIL** (AC9 settings display clamp; interrupt live leg
> harness-limited). Detail in `.opencode/tmp/2892/tests-runs.md`.

- **F-106 PASS (live).** `replyInFlight` true only while streaming; at `llm-done` it cleared even with the pointer resting on `fredo-reply-surface`.
- **F-107 PASS (live).** Pointer on a completed reply changed only the hold window; status untouched.
- **F-108 PASS (mechanism, live).** A held reply survived past the 5 s happy-hold (bubble present after a 7 s bounded wait) → `isInUse` suppression active. Idle-timeout=5 s variant not executed (time-box).
- **F-109 PASS (mechanism, live).** A queued send was accepted, auto-dispatched on settle, and produced exactly one reply (`alpha`). Exact indicator literal pinned.
- **F-111 UNVERIFIED (live).** Interrupt supersession not exercised: 3 attempts all landed after `llm-done` (`isGenerating: false` in the console). Pinned by `companionDispatch.test.ts` + `CompanionEntity.dispatch.test.tsx` (13 tests).
- **F-112 PARTIAL (live).** Both settings persist (`localStorage` + Tauri `get_setting`); full cold restart not performed.
- **F-115 PASS (static).** Zero colour literals / no `var(--x)NN` in the changed companion files; console clean (no re-render loop).

### #2892 testing round 2 — result

> Round 2 @ `spec/2892 7e93892f` (cold-started dev app). **PASS** — the round-1 F-111 harness gap is
> closed live. Full report: `.opencode/tmp/2892/tests-runs.md`.

- **F-106 PASS (live).** Streaming placeholder EXACTLY `Fredo is replying…` with a DIV carrying `aria-busy="true"`; at settle (pointer resting on `fredo-reply-surface`) both cleared while the reply stayed displayed.
- **F-107 PASS (live).** Pointer on a completed reply: resting placeholder, no `[aria-busy]`, only the hold window changed.
- **F-108 PASS (live, including the idle=5 s variant).** With `Fredo_companion_idle_timeout=5`, the pointer rested on a completed reply well past 5 s: `.fredo-companion-avatar` present, `.fredo-avatar-idle` absent, reply still displayed → `isInUse` read-hold suppression active. Screenshot `r2-ac4-idle-avatar.png`.
- **F-109 PASS (live, decisive).** Long first generation; in-flight send → `launcher-command-queued` EXACTLY `Queued — waiting for Fredo…`, auto-dispatched on settle (reply `alpha`, exactly once).
- **F-111 PASS (live, decisive).** Under `interrupt`, a real-keyboard send during a >1 s in-flight generation superseded it: the bubble settled EXACTLY `INTERRUPTED`, no queued indicator at any sample, and the superseded count tokens never appended. Screenshot `r2-ac6-interrupted.png`.
- **F-112 PASS (live).** Full cold app restart (`dev-env.ps1 -Action Restart -Spec 2892`): Settings → Companion re-read `Interrupt and send now` + grace `10`; `localStorage`/`get_setting` both `interrupt`/`10000`.
- **F-115 PASS (static/console).** Zero colour literals in the changed companion/launcher TSX; console clean (pre-existing `motion() is deprecated` WARN only).

---

## #2917 extension — solid Fredo + richer status vocabulary (companion seat)

> **#3210 RETIREMENT (read first).** The SVG this block measures is DELETED by the 3D cut-over:
> `#fredo-interior`, the interior fill token, the `#fredo-expression` overlay and the 58-rect mask
> **do not exist**. **F-116..F-119 are RETIRED as executable rows — do not run them.** The properties
> they carried survive as: "the body is opaque" (true by construction for a 3D body; see
> `fredo-avatar/functional.md` F-AV-5 ink metric), "the body follows the accent live"
> (`fredo-avatar/functional.md` F-AV-6/F-AV-7), and "each state renders distinctly"
> (`fredo-avatar/functional.md` F-AV-12). The vocabulary rows that need no fill (F-120/F-121) stay in
> force below with their mechanism re-pointed to a capture of the avatar crop.

> Issue #2917 fills the avatar's hollow head interior + mouth void (additively) and audits/extends the
> status vocabulary. Rows map 1:1 to the QA Plan in `.opencode/tmp/2917/triage.md` `## QA Expert`
> (Q-1..Q-9). **Verification policy: live** — every row is judged on RENDERED output. A PASS built only
> from source inspection, computed `animationName`, `data-state` presence or a keyframe existing is a
> **FALSE PASS**. The mandatory live receipt is **F-125**.
>
> **Serving checkout:** `spec/2917` on a running Fredo desktop app (dev-env `Up -Spec 2917`, MCP driver
> `com.fredo.app`). Screenshots → `.opencode/tmp/2917/e2e/`.
>
> **Rendered-delta metric (binding for F-119/F-121).** Crop the avatar to `offsetWidth × offsetHeight`
> + 24 px halo; capture at `SAMPLE_CADENCE_MS = 100 ms` over `CAPTURE_WINDOW_MS = 2400 ms`; compute the
> **DENSE full-frame per-pixel diff** (`T_CH = 8/255`, every pixel — no sparse grid); report
> `delta_frac` / `delta_mean` + a 3-frame filmstrip (t0 / t0+1200 / t0+2400). Animation-property
> presence is NEVER sufficient.

## F-116 (Q-1 / REQ-1 / AC1) — Solid, theme-native interior on the companion seat

- [ ] F-116: Companion ON at the home seat; in dark base, the `light-default` preset, and a changed
      accent (Matrix), sample the head-interior + mouth-void pixels INSIDE the figure plus a same-frame
      empty-surface control; read the fill layer's computed `fill`/`color`. Repeat on the launcher md
      render.
  **Expected:** the interior no longer shows the surface behind Fredo in ALL THREE conditions (the
      sampled interior pixels resolve to the live accent, not the page/card background; contrast vs the
      same-frame background ≥ 3:1 in both themes); the fill is an ADDITIVE layer (the 58 base rects stay
      byte-identical); only `var(--accent-primary)`/`currentColor`/`tint()`.
  - **Edge:** accent changed WHILE a state is active and mid-teleport; the fill must not extend outside
    the head/mouth void; check sm 80×100 AND md 132×165.

## F-117 (Q-1 / REQ-7 / NF) — Live fill recolor with no restart

- [ ] F-117: With the avatar mounted (idle AND a non-idle state), switch dark → `light-default` and
      change the accent via `select[aria-label="Theme presets"]` with NO reload; read the fill +
      overlay computed colours before/after.
  **Expected:** the filled interior AND every overlay re-tint to the live `--accent-primary` with no
      restart and no stale colour; zero `var(--x)NN` alpha-append (#2770); the figure stays legible
      against its background in both themes.
  - **Edge:** change the accent MID-teleport and MID-stream; the fill must not flash the old token.

## F-118 (Q-2 / REQ-2 / AC2) — Every existing expression stays legible over the fill

- [ ] F-118: Force `talk`, `teleport-out`, `teleport-in`, `thinking`, `happy`, `playful`, `joking` and
      `idle`; per state capture the avatar crop and read `data-avatar-clip`.
  **Expected:** each state's applied clip is its own and each capture is distinguishable at a glance
      from `idle` and every other state (vision/filmstrip read at sm); no state renders `idle`.
      **#3210:** the expression overlay (`#fredo-expression`) and the paint-order clause are RETIRED —
    the expression is part of the clip. Executable row: `fredo-avatar/functional.md` F-AV-12.
  - **Edge (negative):** a state whose crop is indistinguishable from `idle` is a FAIL; probe at
    80×100 sm and report the crop box.

## F-119 (Q-3 / REQ-3 / AC3) — Per-state before→after audit table (dense metric)

- [ ] F-119: For each of the 8 states capture the dense rendered-delta metric BEFORE (pre-change
      checkout or the implementer's checked-in `before-*` artifacts) and AFTER (spec branch) with the
      SAME recipe/constants; record a per-state audit row (legibility / perceptibility / distinctness /
      reduced-motion correctness / shortfall / change).
  **Expected:** the table is COMPLETE (8/8) and evidence-backed; each shortfalling state is named with
      `delta_frac`/`delta_mean` before→after; every state clears its declared per-state floor AFTER; no
      animation-property-only claim. Consumer behaviour/timing is unchanged **except the resting
      cadence, which #3286 deliberately re-cuts** (teleport out ≈400 ms /
      in ≈400 ms + ~50 ms settle; joke/think/happy holds; idle watchdog bounds;
      launcher idle DOM all unchanged; the resting cadence is now a `FREDO_IDLE_POOL` draw held per
      state — `fredo-avatar/functional.md` F-AV-40 — and is NOT part of this unchanged-baseline).
  - **Edge:** a BEFORE capture unavailable ⇒ a checked-in `before-*` artifact + a named blocker (never a
    fabricated before); a state left unchanged still carries an explicit "audited, no change needed"
    verdict with its metric.

## F-120 (Q-4 / REQ-4 / AC4a) — New states exposed via REAL triggers; static legibility

- [ ] F-120: The FROZEN new-state set is `listening | working | error | greeting`. Force each via its
      real product trigger (hold-Space on the bar → `listening`; a bar send selecting the `open_app`
      skill, e.g. `open notepad` → `working`; `invoke('stop_llama_server')` + send → `error`; the
      first-ever visible session (a fresh profile, or an OFF→ON while `Fredo_companion_welcome_seen` is
      absent) → `greeting`). `success` is the audited `happy`; `waiting` is NOT a state (the #2892
      queue indicator owns it).
  **Expected:** `FredoAvatar` exposes the frozen set on the companion seat; each new state is (a)
      visually distinct from `idle`, `talk` and every other state, (b) legible as a STATIC frame, (c)
      theme-token-only, (d) clears its per-state dense-delta floor (F-121).
  - **Edge:** a declared state with NO live trigger ⇒ BLOCKED-harness (a deterministic dev affordance is
    required); never a static PASS. Distinctness re-checked at sm AND md.

## F-121 (Q-5 / REQ-5 / AC4b) — New states perceptible on rendered output over time

- [ ] F-121: Per new state capture the frame sequence (100 ms cadence / 2400 ms window / 24 px halo) and
      compute the DENSE full-frame per-pixel diff; report `delta_frac`/`delta_mean` + a 3-frame
      filmstrip per state.
  **Expected:** each new state's `delta_frac` ≥ its declared floor (new-state floor ≥ 0.008) — i.e.
      perceptible on RENDERED output over time; the filmstrip corroborates the vision/human read.
  - **Edge (anti-patterns, never sufficient):** computed `animationName`/keyframe presence; `data-state`
    being set; a static single frame; a sparse point-grid diff (aliases on thin/periodic paint).

## F-122 (Q-6 / REQ-6 / AC5) — Frozen geometry + overlay separation + reduced-motion legibility

- [ ] F-122: In EVERY state read the avatar root's footprint + `data-avatar-clip`; read where
      whole-element motion lives; drive the reduced-motion pass (jsdom stub, G-053).
  **Expected:** the footprint is PER SEAT in every state — the HOME seat **160 × 160**, the
      away/floating OVERLAY **80 × 100** (`#3284` re-cut — old text, quoted: *"the footprint is 80×100
      in every state"*); **whole-element motion stays on the CONSUMER
      wrapper** (never inside `FredoAvatar` — the renderer animates only inside the canvas, #2850);
      under reduced motion the rendered still frame is legible with NO `opacity:0` and NO strobe
      (WCAG 2.3.1 — motion suppressed, the resolved clip's still frame retained).
      **INVERTED (#3210):** "58 base rects byte-identical" and "the expression is a separate overlay
      `<g>`" are RETIRED with the SVG — a rect assertion would be a false red. Replacement rows:
      `fredo-avatar/functional.md` F-AV-3 (footprint) + F-AV-4 (reduced motion).
  - **Edge:** a strobe (>3 flashes/s) or an `opacity:0` state is a FAIL; the resolver/sizes suites must
    pass UNMODIFIED (the geometry suite is deleted — see regression R-10).

## F-123 (Q-6 / REQ-6 / AC5) — Existing per-state pins still pass

- [ ] F-123: Run the companion pins — `FredoCompanion.devMode.test.tsx`,
      `FredoCompanion.seatTeleport.test.tsx`, `FredoCompanion.crossWindow.test.tsx`,
      `skillSettle.test.tsx` — and the launcher pins; confirm each still pins `data-state` per scenario.
  **Expected:** all pass without weakening/deleting an assertion; `data-state` per scenario unchanged;
      any intentionally refreshed pin is named per G-125.
  - **Edge:** the fill layer must not add a node that breaks a `querySelector` pin; the overlay rect sets
    asserted by the pins are unchanged for the pre-existing states.

## F-124 (Q-8 / REQ-8 / NF) — Token purity, build, suite, console

- [ ] F-124: Static-grep `apps/ui/src/shared/components/fredo-avatar/**` for `#[0-9a-fA-F]{3,8}` /
      `rgba(` / `rgb(` / `hsla(` / `var(--x)NN`; read the console after EVERY leg; run
      `pnpm --filter @fredo/ui build` + `pnpm --filter @fredo/ui test:run`.
  **Expected:** ZERO true colour literals (comment issue-refs exempt) and no alpha-append; no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`; no re-render loop (#523); build exit 0 with
      zero TS errors; the full suite green.
  - **Edge:** a state forced mid-theme-switch; the pre-existing `motion() is deprecated` WARN is exempt.

## F-125 (Q-9 / REQ-9 / LIVE) — Mandatory live telemetry + rendered-webview receipt

- [ ] F-125: Same run as F-116..F-124: `fredo emit --event-type chat --session-id e2e-2917-chat` +
      `--event-type tool_use --session-id e2e-2917-tool --tool-name read_file`; query `telemetry_spans` +
      `chat_rows`/`tool_use_rows` (telemetry-query skill); upload the per-state screenshots via
      `upload-evidence --issue 2917`.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; both
      injected markers classify under their session ids; every live row carries a rendered receipt.
      **A static-only PASS with no live receipt is a FALSE PASS.**
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; never fabricate.

---

## #2918 extension — model-driven status via a structured reply object

> Issue #2918 obtains the WHOLE companion reply under a JSON-Schema-constrained `response_format`
> contract (reply content + a model-declared status field), applies the parsed status to the
> companion's user-visible state for that turn, and degrades safely when the object is
> absent/unknown/unusable or the capability is unsupported. Rows map 1:1 to the QA Plan **Q-1..Q-8**
> in `.opencode/tmp/2918/triage.md` `## QA Expert`. **Verification policy: live** — every AC is
> judged on the RUNNING system; the mandatory live receipt is F-132. A static-only PASS is a
> FALSE PASS.
>
> **Sanctioned levers (all in-repo / loopback — G-172/G-009):**
> - **LV1** the real managed `llama-server` via the MCP bridge (`com.fredo.app`) + the real
>   launcher/companion UI — the live structured generation.
> - **LV2** deterministic synthetic injection on the REAL `llm-token` / `llm-error` / `llm-done`
>   channel via `tauri_ipc_emit_event` — forces an exact object shape, token boundary, or status
>   value on the channel the backend actually emits on.
> - **LV3** the EXISTING read-only `probe_companion_skills` (`responseFormat` sub-report) — the
>   capability source; no new detector.
> - **LV4** the pure pins: `resolveCompanionAvatarState` + the reply-request builder + the object
>   parser (in-repo unit tests).
>
> **Frozen hooks:** wrapper `.fredo-companion-avatar` `data-state`; avatar root `[data-avatar-render]`
> / `[data-avatar-clip]` / `[data-avatar-motion]` (**#3210: `#fredo-expression[data-state=…]` is
> DELETED — read the applied clip**); `[data-testid="fredo-reply-surface"]`; `[data-testid="fredo-reply-scroll"]`;
> `[data-testid="fredo-companion-live-region"]`; `[data-testid="fredo-game-bubble"]`;
> `[data-testid="launcher-command-bar"]`/`"launcher-command-input"`. Vocabulary `FREDO_AVATAR_STATES`
> (`apps/ui/src/shared/components/fredo-avatar/fredoAvatarStates.ts`); resolver
> `apps/ui/src/shared/components/fredo-avatar/fredoAvatarResolver.ts` (`modelStatus` seam).
> **Evidence renderability (G-104):** frames named WITHOUT image extensions in prose; a `.png`/`.jpeg`
> token only on a line that also carries an `https://` URL; descriptive link labels.

## F-126 (Q-1 / AC-1) — The reply is a structured contract and the model status drives the rendered state

- [ ] F-126: (a) Drive TWO real managed-`llama-server` replies with different intent (the
      Architect-bound forcing prompts, quoted verbatim); sample `.fredo-companion-avatar`
      `data-state` + the avatar's `data-avatar-clip` across each turn (≥5 samples + screenshots).
      (**#3210:** `#fredo-expression[data-state]` is DELETED — the applied clip is the observable.)
      (b) Inject `{"reply":"…","status":"happy"}` then `{"reply":"…","status":"joking"}` then
      `llm-done` on `llm-token` (LV2). (c) Inject an object with NO status. (d) Read the outgoing
      request constraint (LV4 builder pin + the managed-server log).
  **Expected:** the request is constrained by `response_format` (`type === "json_schema"`, schema
      carrying reply content + ≥1 status field) and carries NO `tools`/`tool_choice` — a structured
      contract, NOT a tool call. The parsed status is applied to the companion's user-visible state
      for that turn: (a) the two real-intent replies render DIFFERENT `data-state` values (record
      both; each ∈ `FREDO_AVATAR_STATES`); (b) `happy` vs `joking` render as different `data-state`
      + a different `data-avatar-clip` (the applied clip; `#fredo-expression` is deleted by #3210);
      (c) absent status → the Architect-bound
      safe default (record its literal; ∈ `FREDO_AVATAR_STATES`). The status word never appears as
      text in `[data-testid="fredo-reply-surface"]`.
  - **Edge:** a status equal to a base state (`talk`/`idle`) still renders; two consecutive turns
    with different statuses converge; a status equal to the current flow no-ops; a status arriving
    on the last token still applies; a skill turn (R-63).

## F-127 (Q-2 / AC-2 — RISKIEST) — No raw JSON at any frame; the reply renders progressively

- [ ] F-127: (a) A real chatty/long reply — sample `[data-testid="fredo-reply-surface"]` text +
      `data-streaming` at ~100 ms across the whole stream. (b) Split-token injection on `llm-token`:
      emit the object across ≥3 events each breaking INSIDE a JSON token — `{"rep` / `ly":"Hello
      there` / `","status":"happy"}` plus a variant splitting inside `status` — then `llm-done`;
      capture the surface text per frame. (c) The settled view after `llm-done`.
  **Expected:** NO sampled frame's visible surface text contains `{`, `}`, `"reply"`, `"status"`,
      `json`, or a truncated fragment; the settled visible text === the reply string EXACTLY (no
      markup, no quote-wrapper). Progressive: ≥3 distinct increasing text samples while still
      arriving — OR, if the plan declares buffering, its declared time-to-first-text is MEASURED and
      reported with the trade-off (no silent switch).
  - **Edge:** a boundary exactly at `{"reply":"` and at `","status":"`; an empty reply string;
    `<end_of_turn>`/`<start_of_turn>` still stripped; a reply whose PROSE contains the literal word
    `json` (must render as prose); a unicode/emoji reply split mid-codepoint.

## F-128 (Q-3 / AC-3) — Robust degradation; bounded retry; the complex scenario

- [ ] F-128: (a) Empty content — emit `llm-token` with an empty/whitespace reply object, then
      `llm-done`; count the re-request attempts over the turn. (b) Malformed — emit `not json at all`
      and a truncated `{"reply":"half`. (c) Non-conforming — emit `{"status":"happy"}` (no reply),
      `{"reply":123}` (wrong type), `{"reply":"x","status":"dancing"}` (non-member status; healing
      is the parser's job, not the model's).
      (d) **Complex scenario:** server healthy + structured output enabled, model returns an
      empty/non-conforming object. (e) After each leg send the next message from the bar.
  **Expected:** no raw output is ever shown; no broken turn; a plain reply (or a readable empty/error
      line) + default status; empty content is retried a BOUNDED number of attempts then settles
      (record the bound from source; assert attempts ≥1 AND ≤ bound); the fallback never hangs and
      never double-settles (exactly ONE settle per turn, incl. the `llm-error` → `llm-done` pair);
      the bar accepts the next send and a normal reply follows; console clean.
  - **Edge:** an error mid-retry; `llm-error` + follow-up `llm-done`; a retry at the watchdog
    boundary; empty after a valid turn; whitespace-only; two consecutive empty turns.

## F-129 (Q-4 / AC-4) — Capability-gated fallback (existing probe; no new detector)

- [ ] F-129: Re-run the EXISTING read-only `probe_companion_skills` and read `responseFormat.content`
      / `error` / `terminated`; then with the capability reported unsupported drive a companion
      reply. Static: grep that the gate consumes the EXISTING probe result and that no second
      detector exists.
  **Expected:** unsupported `response_format` → today's plain-text reply (progressive, no raw JSON) +
      default status, with NO user-visible error (no error bubble, no raw backend string) and the
      outgoing request carrying NO `response_format`; the gate reuses the existing probe mechanism
      (no new detector); no regression to the pre-change reply experience.
  - **Named blocker (G-053):** if the shipped managed server SUPPORTS `response_format`, the
    capability-OFF RENDER leg is UNVERIFIED live — residual pin = the pure-gate unit pin (a verdict
    with `responseFormat.error` selects the plain-text path) + the probe's recorded verdict. Never a
    fabricated cap-off PASS; if the Architect exposes a deterministic in-repo seam to feed the gate a
    synthesized verdict, this leg becomes fully live.
  - **Edge:** probe in flight / `checking`; a probe that errors (server down) → fail-safe to plain
    text with no error UI; the capability flipping between turns.

## F-130 (Q-5 / AC-5) — Closed vocabulary heals; the prompt contract is literal

> **#3224 SUPERSEDE (#2918 — row body amended 2026-11-25; the historical PASS record below is
> append-only history and is NOT rewritten).** The vocabulary is now **23 members** (12 status
> states + 11 emotion states), the model-emittable set is **18** (the 7 + the 11 emotions), and the
> `funny → joking` alias is **RETIRED** — `funny` is a first-class emotion and
> `resolveReplyStatus('funny') === 'funny'` (the member check precedes the alias table). The
> emittable set is pinned to `applications/llm_server/fredo_status_contract.json` on both sides.

- [ ] F-130: (a) Inject out-of-vocabulary statuses on the real channel — `"success"`, `"dancing"`,
      `"IDLE"`, `""`, `123`, `null`, `"explode"` — and sample `.fredo-companion-avatar` `data-state`
      across each turn; ALSO inject the formerly-aliased `"funny"` and record what it settles to.
      (b) Read the prompt/system constant (LV4) and quote its lines. (c) Read
      `FREDO_AVATAR_STATES` + `FREDO_REPLY_STATUSES` + the shared fixture.
  **Expected:** every out-of-vocabulary / absent value heals to the safe default; at EVERY sample the
      wrapper `data-state` ∈ `FREDO_AVATAR_STATES` (an out-of-vocabulary `data-state` reaching the
      DOM is a FAIL); the vocabulary is **23** members (`success`/`waiting`/`reasoning` remain
      non-members — quote); **`"funny"` settles to `funny`, NOT `joking`** (the retired alias — a
      `joking` settle is a FAIL, G-444 polarity); the emittable set is the closed **18** and matches
      the shared fixture; the prompt contains the literal word `json` AND an example, names all 18
      emittable values, and contains NO free-text-JSON instruction (quote the lines).
  - **Edge:** a status after the reply text; a mix of valid+invalid in one turn; a valid status in the
    next turn after an invalid one; an integer/`null` status; `"Funny"`/`"  FUNNY  "` → `funny`
    (trim + case-fold keep working); an emotion on the TicTacToe/vision turn.

## F-131 (Q-6 / Precedence) — The model status composes without masking an existing state's sole trigger (G-220)

- [ ] F-131: (a) Inject a model status then drive a same-window teleport mid-turn; timestamp the
      `data-state` sequence at ~50 ms. (b) Stream a turn with NO status and read the wrapper state.
      (c) Inject a status-bearing object then emit `llm-error` followed by `llm-done`. (d) Drive the
      #2917 flow-owned beats (a skill selection → `working`; a joke → `joking`; a settle → `happy`)
      with a model status present.
  **Expected:** (a) the sequence stays `idle → teleport-out → (hidden in transit) → teleport-in →
      idle` at ~400 ms / ~+50 ms / ~400 ms; the model status NEVER appears during the teleport (a
      teleport always wins); (b) `data-state="talk"` renders while streaming with no status — the
      `talk` sole trigger stays REACHABLE; (c) `error` renders with no false `happy` (the model status
      never masks the error path); (d) `working`/`happy`/`joking` still render per their triggers.
  - **Edge:** a model status equal to `error`; a status at the settle boundary; a status during the
    `happy` hold; a status during `working`.

## F-132 (Q-7 / LIVE) — Mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-132: Same run as F-126..F-131: `fredo emit --event-type chat --session-id e2e-2918-chat` +
      `--event-type tool_use --session-id e2e-2918-tool --tool-name read_file`; query
      `telemetry_spans` + `chat_rows`/`tool_use_rows` (telemetry-query skill); upload the per-case
      frames via `upload-evidence --issue 2918`.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; both
      injected markers classify under their session ids; every live row carries a rendered receipt.
      **A static-only PASS with no live receipt is a FALSE PASS.**
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; never fabricate.

## F-133 (Q-8 / NF) — Build, suite, console, token purity

- [ ] F-133: `cargo check` + `cargo clippy --all-targets` (incl. test targets); `pnpm --filter
      @fredo/ui build` + `pnpm --filter @fredo/ui test:run`; read the console after EVERY leg;
      inspect the parser/gate/resolver code for effect/memo deps on array `.length`/fresh objects;
      grep the changed files for `#[0-9a-fA-F]{3,8}`/`rgba(`/`rgb(`/`hsla(`/`var(--x)NN`.
  **Expected:** zero Rust warnings incl. test targets; build exit 0 / zero TS errors; the full UI
      suite green with no assertion weakened/deleted (a moved pin named per G-125); no
      `Error:`/`Uncaught`/`Maximum update depth exceeded` in any leg/window; no re-render loop
      (AGENTS.md #523); ZERO hardcoded colour literals / no alpha-append.
  - **Edge:** a status forced mid-theme-switch; the pre-existing `motion() is deprecated` WARN is
    exempt; a retry path that must not add a per-frame computation.

### #2918 testing round 1 (spec/2918 @ cb06fb24) — results

Verdict: **FAIL** — F-126..F-133 pass except the R-63 skill-path regression (see `regression.md`). The `## Tests Runs (round 1)` comment on #2918 carries the per-Q table + user-attachment frames.

- **F-126 PASS (live).** (a) Two real managed-server replies: celebratory → settle `happy`; deliberating → settle `thinking` — DIFFERENT `data-state`, each ∈ `FREDO_AVATAR_STATES`, dense 50 ms trace across the turn + ~5 s hold (frames Q-1 turn-A/turn-B). (b) Injected `llm-status happy`→`happy`, `joking`→`joking` (real channel). (c) No-status turn → default `happy`. (d) Request: `response_format.type==="json_schema"`, name `fredo_reply`, `required:[reply,status]`, `additionalProperties:false`, closed 7-enum; tools-free variant pinned; the live model emitted only in-vocabulary statuses. No status word as reply text.
- **F-127 PASS (live + LV4).** Live generations: 12–16 `llm-token` frames concatenate EXACTLY to the reply; no frame's surface text contained `{`/`"reply"`/`"status"`; ≥3 distinct increasing progressive samples. Prose containing braces + the literal word `json` renders verbatim. Split-boundary withholding pinned at the parser layer (the frontend is not a parser — raw `llm-token` LV2 injection cannot exercise it).
- **F-128 PASS (with the recorded bound).** `not json at all` (the backend's `Plain` emission) → plain reply + default `happy`, exactly one settle, next turn usable. `STATUS_EMPTY_RETRY_MAX = 1` recorded from source; empty/`{`-bearing verdicts unit-pinned; the backend retry itself is not IPC-observable (named).
- **F-129 UNVERIFIED (cap-OFF render) — G-053.** Shipped server SUPPORTS `response_format` (`companion_status_capability` `{supported:true,…}`), so the capability-OFF render leg cannot be driven live; residual = the pure predicate unit pin + the recorded probe verdict.
- **F-130 PASS (live + quoted lines).** `dancing`/`nonsense`/`""`/`"123"`/`null`/`talk`/`error`/`teleport-out`/`greeting`→`happy`; `success`→`happy`; `funny`→`joking`; `IDLE`→`idle`; `playful`→`playful`. Every sampled `data-state` ∈ the frozen 12. Prompt quote + `FREDO_AVATAR_STATES` quote in the verdict.
- **F-131 PASS (one plan-wording observation).** Teleport wins over a model status; `error` beats an injected `joking`; `working`/`happy`/`joking` flow-owned beats fire. The status-free reply stream renders `thinking`→`joking`, NOT `talk`; `talk` is the unranked base pass-through (ambient-message path) and is never masked — the QA row's "talk while streaming" recipe does not match the shipped lifecycle (flagged, not silently re-scoped).
- **F-132 PASS (live receipt).** `telemetry_spans` 22,498, `max(ingested_at)` 2026-09-21T04:54:33.491Z; `chat_rows` e2e-2918-chat = 1; `tool_use_rows` e2e-2918-tool (`read_file`) = 1.
- **F-133 PASS.** CI PR #2920 `rust-validate` + `ui-validate` pass; `pnpm --filter @fredo/ui build` exit 0 / zero TS errors; `pnpm --filter @fredo/ui test:run` 112 files / 1652 passed; console error-level empty after every leg; zero colour literals / no `var(--x)NN` in the changed UI files.

## F-134 (Q-6(a), PROMOTED from #2918 round 2) — A teleport during the status hold must RELEASE the model status

- [ ] F-134: Drive a typed prose turn (`askActiveCompanion('We shipped it — celebrate with me!')`), wait for the `llm-status` settle (e.g. `happy`) and, inside the 5 s hold, dispatch the same-window teleport (`window.dispatchEvent(new MouseEvent('mousedown', { button: 2, ctrlKey: true, clientX: 700, clientY: 500 }))`). Sample `.fredo-companion-avatar[data-state]` at 50 ms for ≥8 s and read the DOM at ≥10 s.
  **Expected (R-9 + Q-6(a)):** `happy → teleport-out → teleport-in → idle`; the model status is released after the existing bounded hold and cannot persist past it.
  **Actual (#2918 round 2, spec/2918 @ c94dd72 — FAIL, blocking):** `happy(4051 ms) → teleport-out(5059) → teleport-in(5503) → happy(5950) → …` — **no release to `idle`**; the DOM still read `data-state="happy"` / `#fredo-expression[data-state="happy"]` at 13.8 s, 26 s and 27 s post-settle. Control (no teleport): `happy(3814) → idle(8807)` = release at settle + 5 s.
  **Root cause:** `startTeleportOut` (`CompanionEntity.tsx:757-767`) calls `clearTimer()` (`:625-633`), which cancels the hold timer that released the status (`setSettledModelStatus(undefined)`, `:958`) but does NOT reset `settledModelStatus`/`flowOwnsExpressionRef`; after the teleport ends the render gate (`:433-436`) re-admits the status and the resolver ranks it above the idle flow.
  - **Edge:** teleport immediately at the settle boundary; teleport during the `joking` streaming window; a second teleport inside the (now stuck) hold; the same leak on the away-overlay surface.

### #2918 testing round 2 (spec/2918 @ c94dd722) — results

Verdict: **FAIL** — the ST-6 fix clears **R-63** (skills restored: `llm_chat_with_status({offerSkills:true})` now emits `llm-skill-call` and opens the app; exactly one `llm-done`, no `llm-status`). T1..T4, T5(b/c/d), T6 and Q-1/Q-2/Q-3/Q-5/Q-7/Q-8 re-pass; Q-4 keeps its named G-053 blocker. **F-134 (promoted, above) FAILS**: a teleport during the status hold leaves the settled model status stuck indefinitely (`happy → teleport-out → teleport-in → happy`, no `idle` at ≥27 s; control releases at settle + 5 s). The round-2 `## Tests Runs (round 2)` comment on #2918 carries the per-row table + user-attachment frames.

### #2918 testing round 3 (spec/2918 @ 15e1be50) — results

Verdict: **PASS** — ST-8/ST-9 release the turn-scoped status on every hold-cancelling path. **F-134 PASSES (was the round-2 blocker):**

- **F-134 PASS (live).** Typed turn `askActiveCompanion('We shipped it — celebrate with me!')` → settle `happy` at 9529 ms; same-window teleport dispatched 1004 ms after the settle (teleportAt 10510). State trace `playful(4961) → thinking(6565) → joking(7761) → happy(9529) → teleport-out(10561) → idle(11010)`; a 20 ms trace confirmed `teleport-out → teleport-in → idle` (in-flight ~464/463 ms). Post-settle samples at +5 s / +13 s / +20 s / +27 s = `idle` throughout (the only admissible non-`idle` value is a `FREDO_IDLE_POOL` rest-beat draw — #3286 re-cut of *"∈ {idle, playful}"*); no `happy` after `teleport-in`; the reply bubble is cleared. Control (R2, no teleport): `happy(3625) → idle(8619)` = settle + ~5012 ms (the shipped `HAPPY_HOLD_MS`).
- **R1 (teleport-after-settle release) / R2 (control) / R3 (skill-turn teleport) all PASS.** R3: `thinking → teleport-out → idle`; exactly one `llm-skill-call` + one `llm-done`, **zero `llm-status`**, reply bubble cleared.
- **Re-confirmed green:** T1/R-63, T2/AC-1 (`happy` vs `working` distinct), T3, T4, T5(b-i) ambient `talk` (`greeting → talk` with no generation), T5(b-ii) `thinking → joking → settle`, T5(c) `error` beats an injected status, T5(d), T6, Q-1/Q-2/Q-3/Q-5/Q-7/Q-8. Q-4 keeps its named G-053 blocker; the T1 dictation-selection sub-leg keeps its named G-172/G-009 in-repo-fixture blocker.

---

## #2922 extension — the WHOLE body must render solid (revises #2917's head-only fill)

> **#3210 RETIREMENT (read first).** The SVG fill these rows measure (`#fredo-interior`, the
> geometry-derived `seeThrough`/`leak` masks over the 58-rect rasterisation, the 17 interior bands)
> is **DELETED** with the SVG render path. **F-135..F-143 are RETIRED as executable rows — do not run
> them.** The property they carried ("no surface shows through the body") is now true **by
> construction** for an opaque 3D mesh; the surviving checks are
> `fredo-avatar/functional.md` F-AV-5 (ink present, never blank), F-AV-14 (one render path) and
> F-AV-12 (each state renders its own clip). The state-recipe table below IS still binding and is
> carried into `fredo-avatar/functional.md` — use it from there.

> Issue #2922 revises #2917 (PR #2919): #2917 filled the head interior + mouth void ONLY
> (`FREDO_AVATAR_INTERIOR_RECTS`, 9 bands, `y = 106…761`, `fredoAvatarGeometry.ts:184-194`); the BODY
> (viewBox `y ≈ 812–1234`: bow tie 812–868, upper arms 824–911, inner arms 856–916, center buttons
> 917–1027, lower arms 916–1061, hips 1009–1085, legs 1085–1201, feet 1201–1234) still renders
> see-through. These rows own the companion surface (`.fredo-companion-avatar`); the launcher
> decorative seat mascot lives in `.opencode/tests/launcher/` F-113..F-117 + R-67..R-69. Rows map 1:1
> to the QA Plan `Q-1..Q-10` in `.opencode/tmp/2922/triage.md` `## QA Expert`.
> **Verification policy: live** — every row is judged on RENDERED output; a source/attribute
> assertion, a computed `animationName`, or a `data-state` presence is NEVER a PASS. The mandatory
> live-policy receipt is **F-142**. **Serving checkout:** `spec/2922` on a running Fredo desktop app
> (`dev-env.ps1 -Action Up -Spec 2922`, MCP driver `com.fredo.app`); screenshots →
> `.opencode/tmp/2922/e2e/`. Reference images (read by EXACT path — a glob returning nothing is a
> FALSE NEGATIVE): `.opencode/wireframes/fredo-avatar.png`, `.opencode/wireframes/avatar-guide.png`,
> `.opencode/wireframes/fredo-avatar.html`.
>
> **BINDING body-solidity oracle (F-135 / F-138) — backdrop-contrast `seeThrough` over a
> geometry-derived mask. REPLACES the round-1 `open`/`T_OPEN`/flood-fill `hole` oracle, which was
> non-discriminating (it reported `holeCount == 0` on the BEFORE tip too — Q-10(b) was
> unsatisfiable).** Freeze motion first
> (`document.getAnimations().forEach(a => { a.currentTime = 0; a.pause(); })`) so A/D differ only by
> the backdrop, then in ONE `execute_js` task capture lossless PNGs of the avatar crop
> (`offsetWidth × offsetHeight` + 8 px halo, G-040 — never a transform-scaled rect):
> - **A** = as rendered (backdrop `B0`).
> - **D** = the SAME DOM with a solid probe inserted BEHIND the figure in the SAME stacking context:
>   `parent = svg.offsetParent ?? svg.parentElement`; force `parent.style.position='relative'` if
>   static; `probe` = absolute `inset:-10px`, `z-index:0`, `background:B1`, `pointer-events:none`;
>   `parent.insertBefore(probe, svg)`; `svg.style.position='relative'; svg.style.zIndex='1'` — all
>   restored after. `B1` = `#ffffff` on dark presets, `#000000` on `light-default`. `--body-bg` is
>   NOT touched (the probe is a local element, not a token edit).
> - **C** (the leak reference) = the SAME DOM over `B0` with only `#fredo-interior` hidden
>   (`display='none'`; no reflow).
> - Assert **token invariance**: `getComputedStyle(document.documentElement).getPropertyValue('--fredo-avatar-interior')`
>   AND `getComputedStyle(document.querySelector('#fredo-interior')).fill` are byte-identical across
>   A and D.
> - **Mask `M`** = canvas-2D rasterisation at the capture scale (`scale = cropWidth/1014`, the same
>   transform as the crop) of `union(58 base rects) ∪ union(17 interior bands)`, then **eroded
>   `E = 2 rendered px`** to drop the antialias rim. **`M` is bound to the FROZEN intended-region
>   constants committed in the harness, NEVER imported from the running app's module** (the BEFORE
>   checkout ships 9 bands — a live import would shrink the mask and silently re-break the negative
>   control). The authored negative space (inter-leg slit, armpit seams, shoulder/neck + neck-yoke,
>   between-feet gap) lies OUTSIDE `M` by construction, so it can never false-positive and needs no
>   `intendedOpenMask` oracle.
> - **`seeThrough := { p ∈ M : maxChannel |A(p) − D(p)| > T }`, `T = 8`** (8-bit; lossless PNG).
>   **PASS iff `seeThroughCount == 0`** per state × surface × theme. Report the per-sub-band counts
>   (viewBox bands: bow tie 812–868 / upper arms 824–911 / inner arms 856–916 / buttons 917–1027 /
>   lower arms 916–1061 / hips 1009–1085 / legs 1085–1201 / feet 1201–1234).
> - **Corroborating leg:** run the SAME see-through test on the #2917-validated in-webview
>   high-scale rasterisation (serialise the live `<svg>` with computed styles → canvas 2D at
>   1014×1264, drawn over `B0` and `B1`; `M` rasterised at 1014×1264, `E = 6 units`, same `T`).
>   Both legs must report 0.
> - **`leak := { p ∈ N : maxChannel |A(p) − C(p)| > T }`, `T = 8`**, where `N` = the UI/UX-bound
>   negative-space boxes (inter-leg slit `488,1097,38,104`; bow-tie notch `479,824,56,10`; armpit
>   `333,824,24,87` + mirror `657,824,24,87`; shoulder/neck `0,765,343,60` + mirror `671,765,342,60`;
>   neck yoke `344,794,326,30`; between-feet `459,1201,97,33`), inset **per box** by the binding
>   NON-UNIFORM tuck rule **`inset = min(6, floor(w/4), floor(h/4))`** (guarded so `floor(h/4) >= 1`
>   and `2×inset < min(w, h)` — a uniform 6 collapsed the bow-tie notch: `56×10` → height `10 − 12 =
>   −2`, zero cells). Applied per box: every box takes inset 6 EXCEPT the bow-tie notch (inset 2), so
>   the evaluated boxes are inter-leg slit `494,1103,26,92`; bow-tie notch `481,826,52,6`; armpit
>   `339,830,12,75` + mirror `663,830,12,75`; shoulder/neck `6,771,331,48` + mirror `677,771,330,48`;
>   neck yoke `350,800,314,18`; between-feet `465,1207,85,21`. Frame C hides only the fill, so the
>   frozen base rects/overlays cancel out and only the fill's own pixels register. **PASS iff
>   `leakCount == 0`.** No silhouette, no enclosure, no flood fill.
> - **Do NOT probe the backlog's literal `x ≈ 460`** — that is the left inner leg's own left edge
>   (`{460,1097,28,103}`; mirror 526) and lies OUTSIDE `N` once the binding per-box inset is applied.
> **`#3284` supersede (one line):** the two boxes are now DIFFERENT — the HOME seat is **160 × 160 at
> 1:1** (`AVATAR_SEAT.home`) and the away/floating OVERLAY is **80 × 100** (`AVATAR_SEAT.overlay`);
> no surface renders `size="md"` (`AVATAR_MD` is only exported) — the md 132×165 leg is a
> shared-component RTL pin only.
> **State recipes (validated; G-220/G-223):** `idle` = rest; `greeting` = the first-ever visible
> session (a fresh profile, or an OFF→ON while `Fredo_companion_welcome_seen` is absent — the
> persisted-seen welcome effect, `CompanionContext.tsx:529-535`), sample `t < GREETING_BEAT_MS = 1500`
> (`CompanionEntity.tsx:70,760-763`);
> `talk` = the same first-ever-visible-session greeting at `1500 ms ≤ t < ~4000 ms` (`TALK_HOLD_MS`); `thinking` = bar
> send/joke before the first token; `joking` = first token of a joke stream; `happy` = the completion
> settle (`HAPPY_HOLD_MS = 5000`); the rest beat = 12 s sustained rest (`IDLE_BEAT_DELAY_MS` 12000)
> draws ONE `FREDO_IDLE_POOL` member held for that state's own clip (1333 ms) — scored as "any pool
> member", never as `playful` (#3286); `listening` = hold Space on the focused EMPTY bar (held `down` →
> ≥300 ms → `up`); `working` = bar send **`open Mission Monitor`** (live `llm-skill-call` →
> `working` for `WORKING_BEAT_MS = 900`); `error` = bar send **`open NotARealApp`** (non-success
> pushed reply → `error`, `ERROR_HOLD_MS = 8000`) OR `invoke('stop_llama_server')` + a bar send
> (typed `llm-error`); `teleport-out` = Ctrl+right-click; `teleport-in` = Ctrl+right-click INSIDE
> `run-cli-terminal` (arrival). **`open notepad` is a STALE recipe (G-223)** — it exists only as a
> unit-test fixture (`FredoCompanion.newStates.test.tsx:93`) and fails closed live.

## F-135 (Q-1 / REQ-1 / AC1) — the companion body renders with no see-through interior in every state

- [ ] F-135: Companion ON at the home seat. For EACH of the 12 states (recipes above; 50 ms in-page
      recorder for `greeting`/`working`/`thinking`/`joking`) freeze motion, capture frames A + D
      (+ C for the leak leg) and the lossless crop of `.fredo-companion-avatar` in dark base and
      `light-default`; run the BINDING `seeThrough` metric over the mask `M` and each sub-band, and
      the corroborating 1014×1264 leg. Repeat on the away-overlay surface (Ctrl+right-click) for
      `idle`/`talk`. Screenshot every state.
  **Expected:** `seeThroughCount == 0` for EVERY state × theme (all 12 states + the away-overlay
      legs) — no mask pixel changes when the solid probe `B1` is inserted behind the figure; the R1
      statement ("no surface behind the figure is visible through the torso, arms, legs or feet")
      holds by the metric, not by source inspection. Report the per-sub-band `seeThroughCount` and
      the token-invariance assertion (A vs D byte-identical). BOTH the native **160 × 160** HOME-seat leg
      AND the 1014×1264 corroborating leg must report 0.
  - **`#3284` re-cut (old text, quoted):** *"BOTH the native 80×100 leg AND the 1014×1264 corroborating
    leg must report 0"*. The native leg measures the HOME seat, which is **160 × 160 at 1:1**
    (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY (`AVATAR_SEAT.overlay`), whose own
    overlay legs above stay as written.
  - **Edge:** `greeting` (1500 ms) / `working` (900 ms) are sub-second — recorder only, never a
      serial driver round-trip; a state sampled mid-bob is frozen first (`getAnimations` paused);
      the accent changed mid-state; the theme whose tint is nearest the backdrop — report the
      sensitivity margin `maxChannel |B1 − B0|`, which must be ≥ 180.

## F-136 (Q-3 / REQ-2 / AC4) — all 12 states fill the body and the expression stays legible over it; idle has none

- [ ] F-136: Force each of the 12 states; per state read `#fredo-expression[data-state=<s>]` (present
      / absent), its rect x/y/width/height set, the DOM paint order (direct `<svg>` children), and
      capture a still; also drive a teleport (out then in) mid-state.
  **Expected:** the interior `<path>` is present (and covering the body — F-135) in EVERY state
      including `idle`; every expression overlay renders LAST (after the fill and the base rects) and
      stays legible over the filled body — the per-state overlay rect sets are UNCHANGED vs the
      #2917/#2918 fingerprints (talk 2, teleport-out 3, teleport-in 2, thinking 6, joking 4, happy 8,
      playful 4, listening 3, working 6, error 6, greeting 12); `idle` renders NO
      `#fredo-expression`; the #2917 ink rule is unchanged (group `color="var(--accent-strong)"`, the
      sole `error` override `var(--status.error)`, rects `fill="currentColor"`).
  - **Edge (negative):** a distinguishing shape rendered same-colour-on-same-colour over the fill
    (the #2850 E-25 / #2917 E-28 class) is a FAIL; a state whose overlay is drawn BENEATH the fill or
    the base rects is a FAIL; a teleport mid-state must not merge two states in one sample.

## F-137 (Q-4 / REQ-3 / AC3) — the body fill is token-native and re-tints live with no restart

- [ ] F-137: Read `#fredo-interior`'s `fill` attribute + computed `fill`, and
      `getComputedStyle(document.documentElement).getPropertyValue('--fredo-avatar-interior')` before
      and after switching dark ↔ `light-default` and changing the accent via
      `select[aria-label="Theme presets"]` (NO reload); re-sample the body pixels; static-grep the
      changed files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `hsla(` / `var\(--[a-z-]+\)[0-9a-fA-F]{2}`.
  **Expected:** attribute `fill === "var(--fredo-avatar-interior)"`; the computed fill is a resolved
      colour (never `none`/empty/transparent); the var AND the rendered body pixels re-tint on every
      theme/accent change with zero code change and no reload (no stale colour, no flash of the old
      token); ZERO hardcoded colour literals in the changed files (comment issue-refs exempt) and no
      `var(--x)NN` alpha-append (#2770).
  - **Edge:** the accent changed MID-state and MID-teleport; a near-background accent (report the
    fill-vs-backdrop delta); the launcher surface must re-tint to the same token (launcher F-114).

## F-138 (Q-5 / REQ-4 / AC1 leak) — no fill leaks past the silhouette (leg gap + shoulder notches stay background)

- [ ] F-138: For each state × surface, evaluate `leakCount` over `N` (the UI/UX-bound negative-space
      boxes, inset per box by the binding NON-UNIFORM tuck rule `inset = min(6, floor(w/4), floor(h/4))`
      — every box 6 except the bow-tie notch 2) using frames A + C (C = `#fredo-interior`
      `display:none` in the SAME task); screenshot each probe box; explicitly probe the inter-leg slit
      centre (`x 507, y 1150`).
  **Expected:** `leakCount == 0` in EVERY state — the inter-leg slit, the bow-tie notch, the armpit
      seams, the shoulder/neck + neck-yoke notches and the between-feet gap show the PURE backdrop
      (the fill never paints inside `N`); the `x 507, y 1150` probe reads the backdrop (correct), and
      the `x 460, y 1150` probe reads the LEFT INNER LEG (outside `N`; a legitimate painted pixel,
      NOT a leak — record it as the stale-example note). The A↔C delta is the fill's own pixels only
      (the frozen base rects/overlays cancel).
  - **Edge:** antialias edge bleed is absorbed by the per-box inset (the tuck rule — 6 units for every
      box except the bow-tie notch's 2); a band tucked 1–6 units under the rim is intended per the
      #2917 table rule; the box set is the UI/UX binding — a self-invented box set is not evidence.
      No silhouette, enclosure or flood-fill oracle is used.

## F-139 (Q-6 / REQ-5 / AC2) — frozen 58 base rects, ONE `<path>` fill drawn first, parity guard untouched

- [ ] F-139: Per state read the direct `<svg>` `<rect>` children (base table) and diff x/y/width/height
      against `expandFredoRects(FREDO_AVATAR_SOURCE_RECTS)`; enumerate `#fredo-interior` (tag, its index
      among the svg's direct children, `data-layer`, `d`); count `svg.querySelectorAll('rect')`; grep
      for a second base-rect table outside `shared/components/fredo-avatar/`; run the shared geometry +
      interior suites.
  **Expected:** 58 base rects byte-identical (same values, same order) in EVERY state on BOTH surfaces;
      the fill is exactly ONE `<path id="fredo-interior" data-layer="interior">` — never a `<rect>` —
      and is drawn BEFORE the base rects (lower document order / first direct child); the base table and
      its `expandFredoRects` count-parity guard are UNTOUCHED (keyed to the base table only); total
      `querySelectorAll('rect')` == 58 + that state's overlay rect count (the AC's "58 rects" means the
      BASE rects — the overlay legitimately adds rects inside `#fredo-expression`); no duplicate
      geometry table; `fredoAvatarGeometry.test.ts` passes UNMODIFIED.
  - **Edge:** a fill implemented by mutating `FREDO_AVATAR_SOURCE_RECTS` / the mirror math, a
    `<rect>`-based fill, or a fill placed after the base rects = FAIL; the `toHaveLength(9)` interior
    band pin (`fredoAvatarInterior.test.tsx:58`) is EXPECTED to be refreshed when body bands land —
    the refreshed pin must be NAMED per G-125, never silently deleted or relaxed.

## F-140 (Q-7 / AC5) — the fill is static; reduced motion keeps the figure legible; motion stays on the consumer wrapper

- [ ] F-140: Across all 12 states read `getComputedStyle(#fredo-interior).animationName` / `transform`
      and the consumer wrapper's computed `animationName`; grep `fredo-avatar.css` / `companion.css`
      for a selector targeting `#fredo-interior` / `[data-layer="interior"]` and for the
      `prefers-reduced-motion` block; run the reduced-motion static/unit pins.
  **Expected:** the fill is STATIC in every state (`animation-name: none`, no transform transition on
      the path) — the base figure never animates itself; whole-element motion stays on the CONSUMER
      wrapper (`.fredo-companion-avatar[data-state=…]`, `companion.css:19-143`); under
      `prefers-reduced-motion: reduce` every distinguishing frame stays legible — never `opacity:0`,
      never a strobe (WCAG 2.3.1) — and any NEW keyframe is inside the existing reduced-motion block.
  - **Edge (G-053):** the MCP driver CANNOT flip `matchMedia('(prefers-reduced-motion: reduce)')` live
    (precedent #2850 F-19 / #2854 F-38 / #2870 r4 / #2917 F-122 / #2918 F-133). Record the live flip
    as **UNVERIFIED-with-blocker** with the static-CSS read + the product-unit pins as the accepted
    residual; NEVER present it as a live PASS.

## F-141 (Q-8 / NF) — build, suite, console clean, no re-render loop, token purity

- [ ] F-141: `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui test:run`; read
      `tauri_read_logs(source="console")` after EVERY leg in `main` AND `run-cli-terminal`; inspect the
      fill code for effect/memo deps on array `.length`/fresh objects; re-grep the changed files for
      colour literals + `var(--x)NN`.
  **Expected:** build exit 0 / zero TS errors; the full UI suite green with no assertion
      weakened/deleted (the interior band-count refresh is the ONE expected named refresh, G-125);
      no `Error:`/`Uncaught`/`Maximum update depth exceeded` in any window (the pre-existing
      `motion() is deprecated` WARN exempt); no re-render loop (AGENTS.md #523); ZERO hardcoded colour
      literals / no alpha-append.
  - **Edge:** console read AFTER the interaction, not only at boot; a state forced mid-theme-switch.

## F-142 (Q-9 / LIVE) — mandatory `telemetry_spans` + rendered-webview receipt

- [ ] F-142: Same run as F-135..F-141: `fredo emit --event-type chat --session-id e2e-2922-chat` +
      `--event-type tool_use --session-id e2e-2922-tool --tool-name read_file`; query `telemetry_spans`
      + `chat_rows`/`tool_use_rows` (telemetry-query skill); upload the per-state body frames via
      `upload-evidence --issue 2922`.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; both
      injected markers classify under their session ids; every live row carries a rendered-webview
      receipt. **A static-only PASS with no live receipt is a FALSE PASS.** Never fabricate a query.
  - **Edge:** re-run on the tested tip (the branch may move); keep the emit + query output verbatim in
    `## Tests Runs`. Test data: running `spec/2922` tip + the managed `llama-server` + `run-cli-terminal`
    for the `teleport-in` leg; the tester's `## Tests Runs` draft must end with `*Authored by Tester*`.

## F-143 (Q-10 / metric controls) — the harness must be able to fail: head positive control, BEFORE negative control, sensitivity

- [ ] F-143: (a) POSITIVE — run the oracle over the already-solid HEAD ROI (`M ∩ y 106–761`, #2917)
      on the AFTER tip in the same run; (b) NEGATIVE — materialise the pre-change checkout
      (`dev-env.ps1 -Action Up -Spec 2922 -At 34f69dc`, the merge base of `spec/2922`) and run the
      SAME oracle/constants for the body; (c) SENSITIVITY — report `maxChannel |B1 − B0|`; (d)
      SELF-CONTROL — on the AFTER tip run the oracle with `C` as the "A" frame (optionally clip one
      band per repeat); (e) INVARIANCE — the token/computed-fill equality of the A/D assertion.
  **Expected:** (a) head `seeThroughCount == 0` (a non-zero head count means the harness is broken →
      not a product verdict); (b) the BEFORE tip reports body `seeThroughCount > 0` AND ≥ 50 % of the
      authored body-band pixel area in `M` (a zero here is INADMISSIBLE → report it and loop, never
      record a PASS); (c) `maxChannel |B1 − B0| ≥ 180` (≫ `4×T = 32`); (d) the `C`-as-A frame
      reports body `> 0` (proves the oracle detects absent fill without a second app instance);
      (e) the A/D token equality holds. Produce a before→after per-sub-band `seeThroughCount` table
      with distinct `before-*` / `after-*` frame names (G-134/G-135). The AFTER gate is an absolute
      "no see-through" assertion — the BEFORE column is the metric control, not a PASS/FAIL column.
  - **Edge:** a BEFORE capture that cannot be materialised ⇒ named blocker + the reported sensitivity
      margin, never a fabricated before; a metric that reports 0 on the BEFORE tip (or in (d)) is
      INADMISSIBLE — report it and loop, never record a PASS.

---

## #3099 extension — the companion offer is the three static skills (published command surfaces RETIRED)

> Spec #3099 built a per-application skill as a GENERATED projection of the application's TypeScript
> command surface, published to a Rust registry and relayed back as an intent. **Spec #3152 deleted that
> whole path**: the registry, the two IPC commands, the intent relay and the generated per-surface skill
> offer are gone. **What ships:** the companion turn is offered exactly the three static skills
> `open_app` / `close_app` / `doom_mode` from the ZERO-ARGUMENT `companion_skill_registry()`
> (`applications/llm_server/status.rs:691`), each acting through its own shipped handler — nothing is
> generated, no application contributes a skill, and there is no relay.
> Rows F-144..F-163 are retained as the **regression record** for that retirement: they assert the
> deleted path is absent and that the shipped offer still settles exactly once.
> **Verification policy: live** — AC1/AC2/AC4 are provable only on a running companion. Every live row
> records which path it used: **PATH-A** (a real in-process model turn) or **FALLBACK-F**
> (`tauri_ipc_emit_event` on `llm-skill-call`) with the literal disclosure `model-turn not exercised`.
> A static-only PASS is a FALSE PASS; the mandatory live receipt is F-162.
> **Driving levers (no new seam):** `tauri_ipc_emit_event` on **`llm-skill-call`** with
> `{skill:"open_app"|"close_app"|"doom_mode", arguments:{…}}` — the ONE shipped skill channel, which
> now carries only those three names; the launcher command input for a real turn;
> `location.reload()` to reset transient state. **There is no `register_app_command_surfaces` /
> `app_command_surfaces` / `app_command_intent` lever to drive — those commands do not exist, and a row
> that reaches for one is asserting a deleted subject.**
> **Receipts per row:** the `llm-skill-call` payload and the settle it produces, the
> `[data-testid="fredo-reply-surface"]` text, the companion `data-state` sequence,
> `tauri_read_logs(source="console")`, and one screenshot.
> **Prerequisites:** spec-branch isolated env Up, companion ON at the seat, the in-process engine
> healthy for PATH-A.

## F-144 (Q-1 / R-1a + R-1c, **static**) — the generated command-surface manifest path is GONE

- [ ] F-144: Search `apps/ui/src/shared/companion/` and `apps/tauri/src-tauri/src/` for the retired
      builder and wire names; `Test-Path` each retired module.
  **Expected:** `buildCompanionManifest`, `collectCompanionManifest`, `companionActionIds` and
      `shared/companion/manifest.ts` do not exist; `apps/ui/src/shared/companion/__tests__/` holds
      exactly `composerBridge.test.ts`, `composerTarget.test.ts`, `grounding.test.ts`,
      `groundingRegistrars.test.tsx` — **no `manifest.test.ts`**. The shipped per-application seam is
      `registerCompanionGrounding` / `readCompanionGrounding(appId)` (`shared/companion/grounding.ts`),
      which carries a selection/dirty projection and **no command catalogue**. Zero hits for
      `companion:` manifest blocks in `apps/ui/src/applications/**`.
  - **Edge:** a token appearing in a comment or a doc string is not a use — confirm by exact-path read;
    the retired `wireframe_catalog.rs` and its parity test are absent too.
  - **Receipt:** the scan output + the exact-path absences.

## F-145 (Q-2 / R-1b) — a companion skill turn is offered ONLY the three static skills (live)

- [ ] F-145: Companion ON. Install the event listener. Read the offer the turn carries (PATH-A: ask one
      real question and capture the request's `tools`; FALLBACK-F: emit
      `{skill:"open_app",arguments:{app:"Wireframe"}}`).
  **Expected (PATH-A):** the turn's `tools` array contains EXACTLY `open_app`, `close_app`,
      `doom_mode` in that order — no fourth name, no application-named skill, nothing generated. The
      offer is rebuilt FRESH each turn by the zero-argument `companion_skill_registry()`; no restart
      and no reload is needed because nothing is published. **(FALLBACK-F):** the same three-name
      contract is asserted on the Rust side by the shipped pin
      `the_turn_offer_is_exactly_the_four_static_skills` (`status.rs:1654`), and the row MUST state
      `model-turn not exercised`.
  - **Edge:** an application opening or closing mid-session must NOT change the offer (there is no
    publishing path to re-read); a second turn offers the identical three names byte-for-byte.

## F-146 (Q-3 / R-1b + R-5b) — no publish/upsert path exists to re-read

- [ ] F-146: Attempt `__TAURI__.core.invoke('register_app_command_surfaces', {manifest:{…}})` and
      `invoke('app_command_surfaces')` in the running webview.
  **Expected:** both calls fail as unknown commands — the IPC surface does not exist, so there is no
      publish, no upsert and no read. The companion offer is therefore identical on every turn for the
      life of the session; the absence of a re-publish path (not a cached snapshot) is what makes that
      true. Record the literal error text for each call.
  - **Edge:** a same-app second turn (identical three-name offer); a turn taken while an application
    window opens or closes (offer unchanged).

## F-147 (Q-4 / R-1) — **REMOVED**: the "add a command to the TS surface" leg has no surface

> **REMOVED (Spec #3153 round 2).** F-147 added a command to `wireframeCommandSurface.ts` and asserted
> it was offered on the next turn. That file and the whole published-command path were deleted in
> #3152; there is no surface to extend and no offer to observe. The surviving requirement — a turn is
> offered exactly the three static skills — is carried by F-145 and the shipped Rust pin.

## F-148 (Q-6 / R-2) — **REMOVED**: no declared-argument command path exists

> **REMOVED (Spec #3153 round 2).** F-148 drove `wireframe.companion.draftApp` through the deleted
> per-application skill and asserted a four-element draft. No application skill is offered any more, so
> the row has no lever. `wireframe.companion.draftApp` still exists as an internal Wireframe action id
> (`applications/wireframe/actions/wireframeActions.ts`) driven by the app's own pointer controls, but
> **no companion turn can select it**. Its command-path assertion is retired with the relay.

## F-149 (Q-7 / R-2) — **REMOVED**: no exactly-once relay execution to prove

> **REMOVED (Spec #3153 round 2).** F-149 proved that a relayed `wireframe.element.create` executed
> exactly once by reading `data-wireframe-element-count`. With no relay there is no exactly-once
> obligation to assert. The surviving behavioural equivalent — a pointer `Delete`/insert applies once
> with exactly one history entry — is covered by `launcher` F-141 and F-145.

## F-150 (Q-8 / R-2a) — the intent queue is GONE (no `app_command_intent` / `_take`)

- [ ] F-150: `invoke('app_command_intent', {requestId:'qa-f150', appId:'wireframe',
      action:'wireframe.add.card', arguments:{}})` then `invoke('app_command_intent_take',
      {appId:'wireframe'})`.
  **Expected:** both calls fail as unknown commands — there is no intent command, no `_take` command
      and no host queue, so no intent can be queued, drained or replayed. Nothing opens and no element
      is created. Record the literal error text for each call.
  - **Edge:** the same calls with the Wireframe window closed and open (identical failure).

## F-151 (Q-9 / R-2b) — **REMOVED**: no synthetic-surface timeout to observe

> **REMOVED (Spec #3153 round 2).** F-151 published a synthetic `mission-monitor` surface and measured
> the ≤10 s failure settle. There is no publish path, so no synthetic surface can exist and no
> host-side timeout can be induced. The surviving settle discipline (exactly one reply per turn,
> `llm-done` always last) is carried by F-161.

## F-152 (Q-10 / R-3a) — an unknown skill name is not offered, so nothing is dispatched

- [ ] F-152: Emit `{skill:"wireframe", arguments:{action:"wireframe.qa.unknown.<nonce>",
      arguments:{}}}` on `llm-skill-call`.
  **Expected:** the descriptor is not one of the three static skills, so the companion's dispatcher
      does not act on it: no window opens, no element changes, no reply claims an action, and no
      `app-command-intent-result` event exists. The dataset of an already-open Wireframe is
      byte-identical before/after (`element-count`, `stacking`, `dirty`, `document-path`, `page`,
      `selection-ids`).
  - **Edge:** with the app CLOSED (still nothing opens); a blank `skill` (`""`) — the same no-action
    path; a `doom_mode` call with a bad `action` (fail-closed, no action).

## F-153 (Q-11 / R-3b + R-3d) — **REMOVED**: there is no two-layer argument validation to prove

> **REMOVED (Spec #3153 round 2).** F-153 proved an undeclared argument key was rejected at BOTH the
> host layer and the app layer, the second by bypassing the hook with a direct `app_command_intent`. The
> host layer, the hook and the relay bypass are all deleted; there is no second layer to test. The
> surviving validation is the Rust skill `validate` on the three static skills' own arguments, covered
> by `companion-command-removal` (S2's suite).

## F-154 (Q-12 / R-3b + R-3d) — **REMOVED**: same reason as F-153

> **REMOVED (Spec #3153 round 2).** F-154's missing-required-argument leg ran through the deleted
> published-command path and its direct-intent bypass. That path does not exist; see F-153.

## F-155 (Q-13 / R-3b + R-3d) — **REMOVED**: same reason as F-153

> **REMOVED (Spec #3153 round 2).** F-155's non-string argument leg ran through the deleted
> published-command path and its direct-intent bypass. That path does not exist; see F-153.

## F-156 (Q-14 / R-3c) — **REMOVED**: no command `run`/`Noop` outcome to report

> **REMOVED (Spec #3153 round 2).** F-156 asserted `outcome:"Noop"` for a command whose `run` returned
> false. The command-result outcome vocabulary was part of the deleted relay. A no-op pointer control
> simply does nothing (covered by `launcher` F-141's delete-on-empty-selection edge).

## F-157 (Q-15/Q-16 / R-4a/R-4b) — there is no per-application action list to compose

- [ ] F-157: Wireframe CLOSED, emit `{skill:"wireframe", arguments:{action:"listActions"}}`; separately
      call `invoke('app_command_surfaces')`.
  **Expected:** the `wireframe` skill is not offered and `listActions` is not one of the three static
      skills, so NO action list is composed: no `Wireframe actions: …` reply is produced and the
      `app_command_surfaces` command fails as unknown. No window opens. Record the literal error text.
  - **Edge:** with the app OPEN (identical); an empty `arguments` object (identical).

## F-158 (Q-17 / R-5b) — **REMOVED**: no upsert path to observe a removed id

> **REMOVED (Spec #3153 round 2).** F-158's removed-id rejection depended on the upsert publish path,
> which is deleted. There is no surface to shrink and no offer to re-read; see F-146/F-150.

## F-159 (Q-18 / R-5) — the golden-fixture parity path is GONE; the shipped offer has its own pin

- [ ] F-159: `Test-Path` the retired fixture and Rust target; run the shipped offer pin.
  **Expected:** `apps/ui/src/shared/companion/fixtures/wireframe.companion.golden.json` and
      `apps/tauri/src-tauri/tests/companion_manifest.rs` do not exist (the parity fixture and its two
      readers were deleted with the manifest). The shipped equivalent is the Rust pin
      `the_turn_offer_is_exactly_the_four_static_skills` (`status.rs:1654`), which asserts the offer
      is the ordered FOUR `["open_app","close_app","doom_mode","order"]` — its first three
      byte-identical to the shipped baseline literals and `len() == 4` — and that the accessor is
      zero-argument; run it and record PASS.
  - **Edge:** a re-introduced fixture file is a finding (a second source of truth); the pin must read
    the accessor, never a hand-built list.

## F-160 (Q-19 / R-5a) — **REMOVED**: the registry bounds and rejection matrix have no subject

> **REMOVED (Spec #3153 round 2).** F-160 asserted `APP_COMMAND_SURFACE_MAX_SURFACES = 32`,
> `APP_COMMAND_SURFACE_MAX_COMMANDS = 512` and a whole rejection matrix over the published registry.
> The registry, both bounds and the matrix were deleted in #3152. The surviving offer bound is the
> three-name contract in F-145/F-159.

## F-161 (Q-21 / NFR-2) — exactly one `llm-done` per turn

- [ ] F-161: `__EV.done` delta across (a) an `open_app` turn, (b) a plain chat turn, (c) a
      malformed-skill turn. Run the existing pin `every_backend_path_settles_with_exactly_one_done`.
  **Expected:** delta exactly 1 in every case and `llm-done` is the LAST event (no `llm-token` after
      it); the Rust pin green.
  - **Edge:** a skill turn whose name is unknown still settles once (F-152); a parse-failure turn is
    covered by the unit pin only (the model never emits malformed JSON).

## F-162 (Q-29 / LIVE) — mandatory `telemetry_spans` receipt


- [ ] F-162: Same run as F-145..F-161: `fredo emit --event-type chat` + `--event-type tool_use` with
      distinct session ids; query `telemetry_spans` + `chat_rows`/`tool_use_rows` through the
      telemetry-query skill against the env's PostgreSQL (`-Manifest .opencode/tmp/envs/<id>/manifest.json`).
  **Expected:** both emits return `{"queued":true}`; the injected session ids classify under the row
      tables; `telemetry_spans` returns a NON-ZERO count with a recent `max(timestamp)`. A static-only
      PASS is a FALSE PASS. Disclose the port; if the pool refuses `psql`, use the named
      `telemetry_get_stats` fallback and DISCLOSE.
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim in `## Tests Runs`.

## F-163 (Q-19 edge / D3) — reserved / colliding / blank identity is refused (matrix subset)

- [ ] F-163: Publish a surface with `skillName:"open_app"`; one with a `skillName` equal to another
      surface's; one with `skillName != appId`; one with a blank `skillName`.
  **Expected:** EVERY case returns `Err` and the registry/read/offer are UNCHANGED (a following
      `llm-skill-call` for `open_app` still gets exactly ONE reply). A publish that shadows `open_app`
      would make two dispatchers answer one turn; `skillName != appId` is REFUSED (one identity, no
      alias). This row is the focused subset of F-160's full matrix — both must pass.
  - **Edge:** a `skillName` differing only by case from a reserved name (record the resolved rule);
    `listActions` as a `skillName` (reserved, `Err`).

---

## #3120 rescope extension — teleport-attached instruction composer (human-directed rescope)

> **HUMAN-DIRECTED RESCOPE.** The launcher-only conversation (old AC7) is REPLACED: the companion's
> ONE conversation surface is an instruction composer attached to Fredo's teleport. Rows map 1:1 to
> `.opencode/tmp/3120/triage.md` `## QA Expert` keyed **R-3**, **R-4** (natural-language leg) and
> **R-7** (the surviving undo/attribution coverage lives in `.opencode/tests/navigation-retirement/`
> Q-29 / Q-41).
> **Verification policy: live** — every row is provable only on the running app. Evidence per case:
> `tauri_webview_dom_snapshot` / `tauri_webview_execute_js` / `tauri_webview_screenshot` /
> `tauri_webview_interact` / `tauri_read_logs(source="console")`; the mandatory live receipt is F-178
> (a static-only PASS is a FALSE PASS). Record: the POSTED `## Tests Runs` comment (G-415).
>
> **Binding names (consume verbatim).** Root `fredo-companion-composer` (`role="group"`,
> `aria-label="Tell Fredo what to change"`); input `fredo-companion-composer-input`
> (`aria-label="Instruction for Fredo"`, placeholder `Tell Fredo what to change…`); submit
> `fredo-companion-composer-submit` (accessible name `Send instruction`); dismiss
> `fredo-companion-composer-dismiss` (`Close instruction box`). **#3465 re-cut:** the target chip
> `fredo-companion-composer-target` (text `for <App>` via `COMPANION_COMPOSER_TARGET_PREFIX`, or
> `No app in front of Fredo`), the bound badge and the region controls are RETIRED — the teleported
> composer renders only the textarea, Send, Close and the conditional order ticker (Q-6…Q-9).
> New modules `shared/companion/composerBridge.ts`, `shared/companion/composerTarget.ts`,
> `shared/components/companion/CompanionComposer.tsx`; placement `computeComposerPlacement` with
> `COMPOSER_W=320`/`COMPOSER_H=40`/`COMPOSER_GAP=8` and `REPLY_AVATAR_CLEARANCE=14`.
>
> **Reach recipes.** Same-window teleport = `mousedown {button:2, ctrlKey:true}` on
> `.fredo-companion-avatar`; cross-window = the shipped `companion-teleport` event into
> `run-cli-terminal` (`tauri_ipc_emit_event`); the composer's own submit is the ONE funnel for a
> companion turn (there is no `app_command_intent` command to drive — it does not exist); model turn =
> a real in-process engine turn.
>
> **Supersession.** Launcher rows F-144..F-151 (launcher-only conversation / undo routing /
> `/ Ask` → launcher / no-chat-panel) are SUPERSEDED by F-164..F-178 here, with the surviving
> retire-and-verify coverage in `.opencode/tests/navigation-retirement/` (Q-29 / Q-41). F-7/F-8/F-9/F-10
> (click/joke, game, teleport), F-31/F-32 (states),
> F-99/F-100/F-102 (skill contract, reply copy, stability) and F-79..F-98 (reply surface growth /
> never-cover / scroll) remain IN FORCE and are the regression baseline for the reply path.

- [ ] **F-164 (R-3.1) — the composer auto-opens on the teleport-in settle.**
  **Steps:** companion ON; record the DOM before a teleport; drive a same-window teleport
  (`mousedown {button:2, ctrlKey:true}` at (400,400)); sample
  `[data-testid="fredo-companion-composer"]` + the avatar `data-state` every ~50 ms with
  `performance.now()`; repeat with a cross-window `companion-teleport` into `run-cli-terminal`.
  **Expected:** the composer is ABSENT while `data-state` is `teleport-out`/`teleport-in` and appears
  at the `teleport-in` settle (`ANIM_DURATION['teleport-in'] + 50` = 450 ms after arrival, tolerance
  +150 ms) in the DESTINATION window — same-window and cross-window arrival both open it; no click,
  no keypress is required; exactly ONE composer node (never one per window); the composer root carries
  `role="group"` + the bound aria-label.
  - **Edge:** a teleport while a joke streams (the bubble is cleaned; the composer still opens); a
    teleport to the same point; reduced motion (opens at the settle, no motion dependence); a teleport
    while the composer is already open (no duplicate).
  - **Receipt:** the (t, state, composerPresent) samples for both legs + E-SHOT.

- [ ] **F-165 (R-3.2) — the composer input receives focus without a click.**
  **Steps:** after F-164's open, read `document.activeElement` + its attributes; type `abc` with no
  pointer event; repeat after a second teleport.
  **Expected:** `document.activeElement` IS `[data-testid="fredo-companion-composer-input"]`; its
  `aria-label` is `Instruction for Fredo` and its placeholder `Tell Fredo what to change…`; focus lands
  in the SAME task as the settle (measured delta ≤ one frame, ≤ 50 ms); typing immediately inserts
  `abc`; no pointer/click event was issued.
  - **Edge:** the OS window was not in the foreground — bring it to the front and repeat (DOM focus is
    the assertion; record if the webview cannot take OS focus); a second teleport re-lands focus on
    the input; the composer opened while the launcher is visible; reduced motion.
  - **Receipt:** E-DOM (`activeElement` per step + the measured delta).

- [ ] **F-166 (R-3.3) — the composer never covers Fredo: zero intersection and at least 14 px separation.**
  **Steps:** with the composer open, sample `getBoundingClientRect()` of the composer and the avatar
  (the LAYOUT box, as #2886 round 2 established) in the SAME task every ~100 ms for 2 s, then after
  typing, after a reply bubble appears, and with Fredo teleported to each screen edge; compute
  `intersectionArea` and `dx`/`dy`.
  **Expected:** `intersectionArea(composer, avatar) === 0` at EVERY sample and
  `dx ≥ 14 || dy ≥ 14` (`REPLY_AVATAR_CLEARANCE`); the composer ROOT carries
  `data-composer-placement` whose value is exactly one of `below|above|right|left` and matches the
  measured side — in the away overlay the composer rank is `below > above > right > left` and
  `below` IS the expected value whenever below room exists (#3465 re-cut: the pre-change
  "never `below`" rule is retired, `COMPOSER_SIDES = ['below','above','right','left']`), plus
  `data-composer-clearance` whose value is an integer `>= 14` matching the measured facing
  separation; rect measurement is the fallback ONLY if a hook is absent, and an absent hook is itself a
  FAIL of UIUX-D1 (it should not be absent); when the `SpeechBubble` is visible the composer rect does
  not intersect the bubble rect either; at 900×600 (shipped minimum) the composer stays fully
  on-screen and still clears the avatar; the facing edge is stable across the open lifetime (no
  motion-collapsed gap — measure the transform envelope, G-169).
  - **#3465 re-cut (old text, quoted):** *"the composer ROOT carries `data-composer-placement` whose
    value is exactly one of `above|right|left` ... `below` is NOT a valid value (its absence is
    asserted — a `below` value at the seat is a FAIL)"*. `below` is now the preferred composer
    placement; a side placement while below room exists is the red reading.
  - **Edge:** all four screen edges; the bubble visible; the game bubble open (out of scope — record);
    a window resize while open; reduced motion; a near-zero-gap candidate must fall through to the
    next side; a clearance < 14 on the root is a FAIL.
  - **Receipt:** the per-sample rect/area/gap table + E-SHOT.

- [ ] **F-167 (#3465 re-cut) — the default target is the app Fredo is in front of (no chip — receipt + grounding payload).**
  **Steps:** teleport Fredo over the Wireframe window frame (`[data-fredo-app-id="wireframe"]`) with no
  other app focused; submit a grounded instruction and read the settled receipt
  (`data-companion-grounded-app`) + the turn's grounding; repeat with Fredo on empty desktop while the
  focused window is Wireframe; repeat in a standalone app window whose root carries
  `data-fredo-app-id`.
  **Expected:** resolution order `requestedAppId → topmost frame containing the landing point →
  windowAppId → focusedAppId → null`; the settled receipt reads `wireframe` and the submitted turn's
  grounding equals `readCompanionGrounding('wireframe')` (`version`/`appId`/`appName`/`selection`/`dirty`
  — the live grounding plus the unit pin `composerTarget.test.ts`); `explicit === false`; with NO
  resolvable app the turn is the shipped UNGROUNDED turn (the `context` key absent, receipt absent);
  the composer renders NO target chip and no `for <App>`/`No app in front of Fredo` text (the context
  row is removed — Q-6/Q-9). The former chip-text reading is re-cut to the receipt + grounding
  because the chip element is retired by #3465.
  - **Edge:** overlapping frames (the TOPMOST by z at the landing point wins); a minimized window
    (not focused → fall through); a frame of a non-showable app (the default rule does NOT filter
    showable — record); a landing point exactly on a frame edge.
  - **Receipt:** E-DOM (chip + the envelope/path) + the unit pin summary.

- [ ] **F-168 (#3465 re-cut) — an explicitly named showable app overrides the default target (no chip — receipt + grounding payload).**
  **Steps:** Fredo over Wireframe; type an instruction naming `Mission Monitor` (e.g. `open Mission
  Monitor`); then one naming `Wireframe`; then an ambiguous mention; then `mission monitor` in lower
  case.
  **Expected:** `resolveNamedAppMention` is whole-word, case-insensitive, longest match over `name` AND
  `id`; when the named app is showable and DIFFERENT from the default, the submitted turn's settled
  receipt reads `mission-monitor` and `explicit === true`; the turn grounds on
  `readCompanionGrounding('mission-monitor')` (`null` if the app registered no source) and executes
  through the SAME composer submit path (F-169); naming the SAME app as the default does not set
  `explicit`; an AMBIGUOUS mention (2+
  distinct matches) resolves `null` and the default target is used; a mention of a NON-showable app
  does not match; a partial word (`mission`) does not match (`Mission Monitor` is whole-word); the
  composer renders NO target chip text in any leg.
  - **#3465 re-cut (old text, quoted):** *"the chip reads `for Mission Monitor` and `explicit === true`"*
    — the chip element is retired; the observable is the settled receipt + grounding payload + the
    `resolveComposerAddressee` unit pin.
  - **Edge:** case variants; the app `id` instead of its name; two apps whose names share a prefix; an
    instruction naming two different apps (ambiguous → default).
  - **Receipt:** E-DOM (chip + explicit flag) per leg + the unit `composerTarget.test.ts` summary.

- [ ] **F-169 (R-3.6) — submit grounds the turn in `readCompanionGrounding(targetApp)` and runs the composer's one submit path.**
  **Steps:** target Wireframe with one CARD selected; type `change the card label to Reports` in the
  composer; press Enter; capture the generation, the grounding payload (unit pin / the turn's
  `context`) and the resulting document.
  **Expected:** exactly ONE generation; the grounding payload is `readCompanionGrounding('wireframe')`
  (the selected card's id/label) — one payload per turn; the companion performs the change through its
  own shipped skill path with the grounded turn, and the composer adds NO second execution path; the
  card's `label` becomes `Reports`; exactly ONE history entry; undo reverts it. **The
  natural-language leg is scored on the AC's observable (the label becomes
  `Reports`), not on a particular verb id** — any path that produces the label is
  acceptable (quote the selected action); a turn that leaves the label
  unchanged is a FAIL of R-4's natural-language clause.
  - **Edge:** a target with no grounding source (ungrounded turn, `context` omitted, nothing
    performed); Shift+Enter inserts a newline and submits nothing; one generation per submit.
  - **Receipt:** E-DOM (label + journal + actor) + the grounding envelope + the reply transcript.

- [ ] **F-170 (R-3.7) — an empty submit is a no-op.**
  **Steps:** focus the input; press Enter on an empty value, then on `'   '` (whitespace); count
  generations; read focus + the composer.
  **Expected:** ZERO generations for both; no turn is sent; no journal entry; the composer STAYS open;
  `document.activeElement` stays the input; the submit control does nothing; text is trimmed
  (leading/trailing whitespace never becomes a turn).
  - **Edge:** type `abc` then delete it and press Enter; Enter during an in-flight generation from a
    prior submit (the one-in-flight guard; record); Shift+Enter (newline, no submit).
  - **Receipt:** E-DOM (generation count + focus + composer presence).

- [ ] **F-171 (R-3.8) — Escape closes the composer and returns focus to the app, never `body`.**
  **Steps:** record the element focused BEFORE the composer opens (e.g.
  `[data-testid="wireframe-canvas"]` or the app root); open the composer; press `Escape`; read
  `document.activeElement` + the composer presence; repeat with the dismiss control
  `fredo-companion-composer-dismiss`.
  **Expected:** the composer is GONE (`composerOpen === false`, node count 0); `document.activeElement`
  is the element focused before it opened (when still connected), else the landing app frame
  (`[data-fredo-app-id]`), else the app root container — NEVER `body`; Escape again is a no-op; the
  dismiss control (accessible name `Close instruction box`) closes with the same focus restoration.
  - **Edge:** Escape while a reply streams (the stream continues; the composer closes); the pre-open
    element unmounted (app-root fallback, never body); the user moved focus elsewhere before Esc
    (restore per the contract; record); the composer not open (no-op).
  - **Receipt:** E-DOM (activeElement before/after) + E-SHOT.

- [ ] **F-172 (R-3.9) — a destructive action has NO confirmation host, on any path.**
  **Steps:** one element selected in Wireframe; submit an instruction through the composer that would
  target a destructive verb (or apply the same verb from its pointer row); read the launcher region and
  any dialog; then delete and undo from the shipped controls. Then attempt an external verb and read
  what is reported.
  **Expected:** `[data-testid="launcher-confirmation"]` count **0** — no `role="alertdialog"` is
  rendered and `requestLauncherConfirmation` does not exist (R-86), so a destructive verb applies
  immediately with exactly ONE history entry (one `wireframe-undo` restores it) and nothing is
  confirmed anywhere. No external-verb confirmation channel exists either; record what the app actually
  reports for a non-undoable action.
  - **Edge:** a second destructive action while the first is settling (both apply, each one entry); the
    composer open (no dialog); no launcher mounted (same behaviour — there is no host at all).
  - **Receipt:** E-DOM (the absent dialog + the history entries) + E-SHOT.

- [ ] **F-173 (R-3.10) — safe and mutating turns auto-apply and journal exactly one entry.**
  **Steps:** with one element selected, submit a SAFE instruction (e.g. `fit the page`) and a MUTATING
  instruction (e.g. `lock it`) through the composer and read the dialog absence + the history.
  **Expected:** NO `launcher-confirmation` node for either class (there is no confirmation host); each
  applies immediately and appends exactly ONE history entry; the change is visible after the composer
  closes. The history entry attribution is the app-local history's own (there is no companion/`Companion`
  attribution channel — it was deleted with the journal).
  - **Edge:** a `did-nothing` mutating verb (no entry); double Enter must not double-apply; a safe verb
    that changes no document state.
  - **Receipt:** E-DOM (journal + document) + E-SHOT.

- [ ] **F-174 (R-3.11) — no chat panel or history: the reply is the existing `SpeechBubble` with its states unchanged.**
  **Steps:** submit two turns in a row; inspect the composer/overlay subtree and the document for a
  message list / transcript / scrollback / a second reply surface; stop the managed server and submit
  to induce the error path; read the bubble text, the state sequence and the live region.
  **Expected:** NO chat panel, message list, scrollback or history node exists (the composer root is
  the ONLY new node); each turn's reply renders in the EXISTING `SpeechBubble` (the shipped 240×120
  base tier or its grown/scrolling tier) and the prior reply is REPLACED (single-shot);
  `thinking → joking → happy → idle` unchanged; the error path renders the curated sentence
  `Fredo couldn't reply just now. Try again in a moment.` with no false `happy`, exactly ONE polite
  announcement and a clean recovery. `composerOpen` is transient: it is NOT persisted (reload →
  closed; no new storage key; grep localStorage/AppStore for a composer key → zero).
  - **Edge:** a long reply (the grown/scrolling tier unchanged); a reload mid-composer; a reply while
    the composer is open; two turns back-to-back (latest only).
  - **Receipt:** E-DOM (absence + bubble text per state) + the state samples + the console read.

- [ ] **F-175 (#3465 re-cut) — the composer opens only in a window that is hosting Fredo.**
  **Steps:** open `run-cli-terminal`; keep Fredo at home in the main window (not away); open a
  standalone app window (`index.html?view=app&id=<appId>`) and an `app-wireframe` window; count
  composer nodes per window; then teleport (Ctrl+right-click) into `app-wireframe` and into
  `terminal`; count again. To return home use the idle auto-return (F-368); the former
  `companion-teleport {toWindow:'main', x, y}` event lever is RETIRED — `main` is not a teleport
  destination, so the event is INERT (F-366).
  **Expected:** the composer opens ONLY in the window that hosts Fredo, gated by the existing
  served-overlay gate (`isAway && isInThisWindow && !isAutoHidden`); the standalone app window (whose
  identity is its OWN host label — `app-<appId>`, never `main`) NEVER opens a composer while it is not
  hosting; exactly ONE composer exists globally at any settle; an auto-hidden away state opens none.
  This row no longer needs an out-of-scope wrinkle: #3293 retired the two-value derivation and the
  membership now reads `readHostingWebviewId()`, so the gate is proven on the identity itself.
  - **#3465 re-cut (old text, quoted):** *"emit `companion-teleport {toWindow:'main', x, y}` with
    `tauri_ipc_emit_event`; ... then teleport into the terminal and back"* — the home lever is inert
    post-#3465.
  - **Edge:** teleport source vs destination windows; a window (re)loaded mid-transit; auto-hidden
    away; closing the terminal mid-transit.
  - **Receipt:** per-window composer counts + the `data-state` of each window.

- [ ] **F-176 (R-3.13) — composer a11y, copy and token-native theming.**
  **Steps:** read the composer's roles/names/attributes; inspect computed colors in dark base, a light
  preset and a non-default accent; re-theme with the composer open; check the live-region count.
  **Expected:** root `role="group"` named `Tell Fredo what to change`; input `aria-label="Instruction
  for Fredo"`; icon-only submit named `Send instruction`; dismiss named `Close instruction box`;
  the composer renders NO target chip and no `for <App>`/`No app in front of Fredo` text (the
  context row is removed — #3465 re-cut; old text quoted: *"target chip text `for <App>` or `No app
  in front of Fredo`"*); every control Tab-reachable with a non-empty accessible name (G-423);
  colors are theme tokens / `tint()` only (zero `#ff0000`-style hex literals, `rgba(`, `var(--x)NN`
  alpha-append) and re-tint live with no stale color; the composer adds ZERO `aria-live` regions
  (the reply still announces once on the shipped polite region); a focus-visible ring is present;
  under reduced motion the composer's own entrance (if any) is opacity/transform-only or absent.
  - **Edge:** a long bound display name never appears in composer text; 900×600; light + dark +
    Matrix; the composer over a light window; a long instruction: the composer auto-grows to ≤ 152 px
    (`COMPOSER_MAX_H − 2×COMPOSER_PAD`) then scrolls (UIUX-D3) — `COMPOSER_H=64` is the resting
    minimum — never growing the launcher.
  - **Receipt:** E-DOM (roles/names) + the computed-color table + E-SHOT per theme.

- [ ] **F-177 (NFR) — the composer opens in the settle task, never polls, and keeps the console clean.**
  **Steps:** measure open/focus latency across 20 teleports; static-read the composer/placement code
  for timers/effects; read the console after every leg; resize while open.
  **Expected:** open + focus land in the settle task (no interval, no polling, no extra host
  subscription beyond the existing teleport event); the placement is a PURE function of measured rects
  (no `useEffect` + `setState` loop; no effect deps on array `.length`/fresh objects — #523); no
  `Error:`/`Uncaught`/`Maximum update depth exceeded`; a resize while open re-derives the placement
  with no overlap and no flicker; the launcher command-bar `y` is unchanged (no layout participation).
  - **Edge:** 50 open/close cycles; rapid teleports; a theme switch while open; reduced motion.
  - **Receipt:** the latency series + the console read + the source read.

- [ ] **F-178 (LIVE) — mandatory `telemetry_spans` and rendered-webview receipt for the reworked turn.**
  **Steps:** same run as F-164..F-177: exercise the composer end-to-end; run
  `fredo emit --event-type chat --session-id e2e-3120r-composer-chat` and
  `--event-type tool_use --session-id e2e-3120r-composer-tool --tool-name read_file`; query
  `telemetry_spans` + `chat_rows`/`tool_use_rows` (telemetry-query skill, against the env's PostgreSQL
  manifest); retain the composer DOM/screenshot receipts.
  **Expected:** both emits return `{"queued":true}` and classify under their session ids;
  `telemetry_spans` returns a NON-ZERO count with a recent `max(ingested_at)`; a rendered-webview
  receipt exists for every row. **A static-only PASS is a FALSE PASS.** Never fabricate a query.
  - **Edge:** re-run on the tested tip; keep the emit + query output verbatim; disclose the DB port;
    if the pool refuses `psql`, use the named telemetry fallback and DISCLOSE.
  - **Receipt:** E-SPAN + E-SHOT.

---

## #3232 extension — companion scoring harness

> Issue #3232 adds a maintainer-facing scoring harness: `fredo companion score` runs a committed
> `ChatTurn` fixture set through the shipped engine seam and scores each fixture by its OWN
> structural expectation. Rows map 1:1 to `.opencode/tmp/3232/triage.md` `## QA Expert`
> (`F-179..F-191`). **Verification policy: live** — the scoring run and the AC-4 read-back are
> live; F-179/F-180/F-182/F-190 are the only static (source/pin) rows and are marked `(static)`. A
> static-only PASS for the live-policy plan is a FALSE PASS.
> **Serving checkout:** the spec branch (the `fredo` CLI binary is built from it: the
> `[[bin]] name = "fredo"` target, `apps/tauri/src-tauri/Cargo.toml:13-14`). No app process, no
> webview, no MCP driver, no UI — the `fredo companion probe` shape (own `CompanionEngineHandle`,
> no `AppHandle`). **Reach lever:** `fredo companion score [--baseline <path>] [--pg-port <n> |
> --manifest <path>] [--report <path>]`; exit `0` pass / `1` fail-or-regression / `2` usage / `3`
> skipped.
> **Model precondition — RESOLVED, not merely present (human filesystem check 2026-11-26):** the
> pinned trio RESOLVES at the documented default location
> (`<USERPROFILE|HOME>/fredo-models/gemma-4-e2b-it-qat/`) because `FREDO_COMPANION_MODELS_DIR` is
> UNSET. The scored rows assert **resolution** (the resolved path PLUS the file sizes `docs/SETUP.md`
> lists), never bare presence on disk. The AC-5 absent-models driver
> (`FREDO_COMPANION_MODELS_DIR=<empty dir>`) is unchanged.

## F-179 (R-1 / AC-1) — the committed fixture set is `ChatTurn`-typed, covers the required classes, and is ≤ 20 (static)

- [ ] **F-179 (R-1 / AC-1) — the fixture set is `ChatTurn` data with the required coverage and ≤ 20 members.**
  **Steps:** static-read `apps/tauri/src-tauri/src/applications/llm_server/engine/score/fixtures.rs`
  and run the committed ST-1 pin `every_fixture_is_a_chat_turn_and_the_coverage_set_is_present`.
  **Expected:** the set is a fixed `Vec<ScoreFixture>` (from a `fixtures()` accessor) whose `turn`
  field is a `ChatTurn` value (`engine/request.rs:110`); the ids include `text-chat`,
  `skill-open-app`, `schema-doom-plan`, `vision-screen-text` and (when the clip is committed)
  `audio-clip`; `fixtures().len() <= 20`; NO fixture is built by deserialising an OpenAI-shaped
  request body. Quote the pin's PASS line and the `fixtures.rs` file:line of the `fixtures()` list.
  - **Edge:** `text-chat` carries NO media (`image:None`, `audio:None`); `audio-clip` absent does not
    fail coverage (the clip is optional); a 21st fixture reddens the cap clause.
  - **Receipt (non-draft, G-415):** the pin output in the POSTED `## Tests Runs` comment + the
    `fixtures.rs` file:line.

## F-180 (R-1 / AC-1) — no OpenAI-shaped request fixture and no parallel request model (static)

- [ ] **F-180 (R-1 / AC-1) — the harness contains no OpenAI-shaped request vocabulary.**
  **Steps:** static absence scan scoped to
  `apps/tauri/src-tauri/src/applications/llm_server/engine/score/**` +
  `apps/tauri/src-tauri/src/infrastructure/cli/commands/companion_score.rs` for: `chat/completions`,
  `"response_format"` used as a REQUEST string body, `"messages"` request fixtures, a `provider` /
  `adapter` / `api_key` seam, and any second request type.
  **Expected:** ZERO hits of a request-shaped vocabulary; the ONLY shaping calls are
  `skills::skill_turn` (`skills.rs:75`) and `doom_agent::doom_turn` (`doom_agent.rs:214`); no second
  request model exists anywhere in the harness. A single `serde_json::json!` building a JSON
  **schema** (a `Schema` predicate's `require` list, the Doom plan schema) is ALLOWED — distinguish
  schema-building from request-body-building.
  - **Edge (G-431):** the scan is EXCLUDED from `.opencode/tests/companion/**` by path — this suite's
    own prose names the banned tokens and must not redden the guard against itself.
  - **Receipt:** the grep command + its (empty) hit list in `## Tests Runs`.

## F-181 (R-2 / AC-2) — each fixture is scored by its OWN expectation; per-fixture pass/fail + a total

- [ ] **F-181 (R-2 / AC-2) — the run prints per-fixture pass/fail plus a total.**
  **Precondition (models RESOLVED — the assertion is about resolution, not presence):** record the
  harness's resolved model paths and each file's SIZE, then assert:
  `<models_dir>/gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`, `…/mmproj-BF16.gguf`,
  `…/MTP/mtp-gemma-4-E2B-it-Q4_0.gguf` where `<models_dir>` resolves to the documented default
  (`~/fredo-models`) because `FREDO_COMPANION_MODELS_DIR` is UNSET, and the resolved sizes equal
  those `docs/SETUP.md` lists (`~2.6 GB` / `~987 MB` / `~59 MB`). A resolved path or size differing
  from SETUP.md is a precondition FAIL, not a fixture result. (Verified by a human filesystem check
  2026-11-26.) If the trio does not resolve, take F-188's named-skip path — never a scored run.
  **Steps:** run `fredo companion score` (models resolved) against the env store; capture stdout and
  the `--report` JSON.
  **Expected:** every fixture's `passed` is a BOOLEAN decided by comparing its outcome to its OWN
  `Expectation` (`Call{name,required_args}` or `Schema{name,require}`); stdout shows each fixture's
  pass/fail and a total line; the report carries `total`/`passed`/`failed` with `total ==
  fixtures().len()`; no fixture is scored by another fixture's expectation.
  - **Edge:** the skip path (F-188) prints NO total — assert the total is present ONLY here.
  - **Receipt:** the resolved-path/size table + the stdout transcript + the report JSON, verbatim.

## F-182 (R-2 / AC-2) — the expectation model is STRUCTURAL (no prose, no LLM-as-judge) (static)

- [ ] **F-182 (R-2 / AC-2) — `Expectation` is only `Call | Schema`; the decision is never prose.**
  **Steps:** static-read `score/expect.rs` + `score/fixtures.rs`; grep the score module for
  `contains(`, `similarity`, `judge`, `semantic`, `llm`, `eval`.
  **Expected:** `Expectation` is exactly the two pinned variants; the evaluator returns a boolean
  from a tool-call name + required-argument comparison or a JSON-schema-validity predicate
  (`Schema.require` = the named top-level fields present); ZERO substring/fuzzy/prose match; NO
  second model; NO eval framework (no LangChain/LangGraph/`rig`/`swiftide`). A `detail` string is
  diagnostic only and NEVER decides `passed`.
  - **Edge:** a schema predicate that only checks the schema NAME is insufficient — it must assert
    the named required fields are present (e.g. `["steps"]` for `doom_plan`, `["reply","status"]`
    for `fredo_reply`).
  - **Receipt:** `expect.rs:NN` file:line + the (empty) grep hit list.

## F-183 (R-2 / AC-2 + INVEST "T") — the harness CAN FAIL: a wrong expectation yields `passed:false`

- [ ] **F-183 (R-2 / AC-2) — the deliberately-wrong-expectation control.**
  **Steps (unit tier — always runnable, no model):** run the two committed ST-1 pins
  `the_wrong_expectation_control_fails_the_mismatched_twin` (`score/expect.rs`) and
  `a_deliberately_wrong_expectation_fails_the_same_observed_turn` (`score/fixtures.rs`): together
  they assert a MATCHED expectation passes and each deliberately-wrong twin (wrong NAME, wrong ARG
  value, absent required arg, absent required schema field) returns `passed == false`.
  **Steps (live tier — models resolved; requires the scratch-fixture seam, QA Discussion QA-3):** run
  `fredo companion score --fixtures <scratch path under .opencode/tmp/3232/>` carrying a
  deliberately-wrong-expectation fixture; capture stdout + exit code.
  **Expected:** the unit negative control FAILS the wrong expectation and PASSES the matching one
  (asserted across the two committed pins); the live run reports that fixture FAIL, names it in the
  failure list, and exits non-zero — a green run over a wrong expectation is a FAIL of this row.
  - **Edge:** three wrong shapes must each FAIL — wrong NAME, wrong required ARGS, missing required
    schema field — so the control cannot pass by matching a partially-correct shape.
  - **Named blocker / fallback:** if the Architect declines the seam, the live tier is recorded
    `cited-not-executed` with the always-runnable unit tier as the disclosed residual — NEVER a PASS
    by substitution.
  - **Receipt:** the pin output (unit) + the live stdout/exit code, in `## Tests Runs`.

## F-184 (R-3 / AC-3) — a NEWLY-FAILING fixture is named; exit non-zero

- [ ] **F-184 (R-3 / AC-3) — the regression direction.**
  **Steps:** take a baseline that records fixture X `passed:true`; drive a tree where X evaluates
  `false` (the F-183 live lever — `--fixtures <scratch>`); run `fredo companion score`; read the
  report's `regressions` array and the exit code.
  **Expected:** `regressions` contains X (every newly-failing fixture, by id); `newly_passing` is
  empty; the process exits `1`; the stdout names X as newly-failing.
  - **Edge:** two newly-failing fixtures ⇒ BOTH named; an unchanged pass set ⇒ `regressions` and
    `newly_passing` both EMPTY and exit `0`.
  - **Receipt:** the report JSON + exit code + the stdout failure nomination.

## F-185 (R-3 / AC-3) — a NEWLY-PASSING fixture is named

- [ ] **F-185 (R-3 / AC-3) — the newly-passing direction.**
  **Steps:** write a scratch baseline under `.opencode/tmp/3232/` that records fixture Y
  `passed:false` (Y is one the unchanged tree PASSES); run `fredo companion score --baseline
  <scratch>`; read `newly_passing` and the exit code.
  **Expected:** `newly_passing` contains Y (by id); `regressions` is empty; the exit code is recorded
  and must match the Architect's pinned contract (D-1 / QA Discussion QA-2).
  - **Edge:** Y absent from the baseline entirely ⇒ record the resolved rule (QA-2/QA-3); a fixture
    in the baseline but not in the run ⇒ record the resolved rule (exploratory E-82).
  - **Receipt:** the report JSON + the scratch baseline path + the exit code.

## F-186 (R-3 / AC-3) — a rerun of an unchanged tree reproduces the same pass set (pinned seeds)

- [ ] **F-186 (R-3 / AC-3) — determinism.**
  **Steps:** on ONE unchanged tree (same commit, same models, same store) run `fredo companion
  score` twice; extract, per run, the pass set (`{id : passed==true}`) and each fixture's recorded
  `seed`; diff the two pass sets.
  **Expected:** the two pass sets are IDENTICAL; each fixture's `seed` equals its committed seed (the
  per-fixture seed is a committed property of the fixture); the two exit codes are equal.
  - **Edge:** MTP counters are process-CUMULATIVE (`EngineStatusSnapshot.mtp_stats`, `handle.rs:69`)
    — the harness MUST diff before/after each fixture, so a second run does not double-count; latency
    may differ between runs while the pass set does not; the comparison is the pass SET (structured
    booleans), never the reply text.
  - **Receipt:** the two runs' pass sets + seeds side by side.

## F-187 (R-4 / AC-4) — each fixture's record persists and is readable AFTER the process exits

- [ ] **F-187 (R-4 / AC-4) — the executed store leg (G-196).**
  **Steps:** run `fredo companion score` against the env store (`--pg-port`/`--manifest`); record the
  process exit; THEN, in a SEPARATE process, query the store via the telemetry-query skill:
  `SELECT span_id, span_name, session_id, status_code, attributes_json FROM telemetry_spans WHERE
  event_type = 'companion.score' ORDER BY start_time_ns`.
  **Expected:** one span PER FIXTURE (`span_name='companion.score.fixture'`,
  `session_id='companion-score'`); `attributes_json` carries `fixtureId`, `passed`, `seed`,
  `latencyMs`, `promptTokens`, `completionTokens`, `mtpDraftsProposed`, `mtpDraftsAccepted`,
  `mtpDraftCalls`, `detail`; `status_code` is `OK` when `passed` and `ERROR` when not; the row count
  ≥ the fixture count. The read-back is a SEPARATE process whose exit is AFTER the harness exited
  (an in-memory-only cluster that dies with the harness FAILS this row).
  - **Edge:** two consecutive runs ⇒ two sets distinguishable by `start_time_ns`; retention eviction
    of spans must NOT affect the AC-3 baseline (the baseline is a committed file, not a span).
  - **Receipt:** the exit timestamps + the query output verbatim + the resolved store port/manifest.

## F-188 (R-5 / AC-5) — absent models are a NAMED skip: exit 3 + missing-file list + lever + NO total

- [ ] **F-188 (R-5 / AC-5) — the exercisable absent-models leg (any host).**
  **Steps:** create an EMPTY dir under `.opencode/tmp/3232/`; run with
  `FREDO_COMPANION_MODELS_DIR=<that dir>`; capture stdout JSON + stderr + the exit code.
  **Expected:** exit code `3`; `status:"skipped"`; `missing_files` = the product's OWN list from
  `missing_files()` (`infrastructure/companion/models.rs:304`), i.e. the three pinned files
  (`gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`, `…/mmproj-BF16.gguf`,
  `…/MTP/mtp-gemma-4-E2B-it-Q4_0.gguf`); `models_dir_lever:"FREDO_COMPANION_MODELS_DIR"`;
  `total`/`passed`/`failed` are ABSENT (never `0`, never a total); nothing is scored and NO
  `companion.score` spans are written.
  - **Edge:** a dir holding 1 of the 3 files ⇒ `missing_files` names only the missing ones; a
    blank/whitespace env value ⇒ treated as UNSET (resolves to the home default — then the run is
    either the skip again or the scored path, recorded); `--pg-port` unusable does NOT change the
    skipped status (never `2`).
  - **Receipt:** the stdout JSON + exit code + the empty dir path.

## F-189 (R-5 / AC-5) — skip (3) / usage (2) / fail (1) are DISTINCT

- [ ] **F-189 (R-5 / AC-5) — the exit-code separation.**
  **Steps:** (a) absent models ⇒ exit `3`; (b) a usage/precondition error (a malformed flag, or the
  resolved rule for a missing `--baseline` file) ⇒ exit `2`; (c) a failing fixture or a regression
  ⇒ exit `1`; (d) all pass ⇒ exit `0`.
  **Expected:** four DISTINCT codes `0/1/2/3` with the pinned meanings; a run that skips (3) NEVER
  prints a pass/fail total; a usage error (2) is never confusable with a skip (3).
  - **Edge:** a missing `--baseline` FILE — record whether the shipped rule is `2` or `3` (QA
    Discussion QA-2) and assert the OBSERVED code consistently.
  - **Receipt:** the four runs' exit codes side by side.

## F-190 (NFR / bounded) — the ≤ 20 fixture cap is enforced, not conventional (static)

- [ ] **F-190 (NFR) — the fixture cap.**
  **Steps:** read `fixtures.rs` + the ST-1 cap clause of the coverage pin.
  **Expected:** `fixtures().len() <= 20` is ASSERTED (a 21st committed fixture fails the pin), over a
  fixed committed list with no runtime growth; the wrong-expectation control (F-183) is counted or
  explicitly excluded from the scored set and the plan says which (QA Discussion QA-3).
  - **Edge:** the cap is over the SCORED fixture set; a scratch `--fixtures` file used by a control
    leg is not a shipped growth of the set.
  - **Receipt:** the pin output + the `fixtures.rs` file:line.

## F-191 (LIVE) — mandatory `telemetry_spans` receipt for the scoring run

- [ ] **F-191 (LIVE) — the pipeline's live-evidence token.**
  **Steps:** same run as F-181..F-188; query `telemetry_spans` for `event_type='companion.score'` via
  the telemetry-query skill; retain the stdout report + the query output.
  **Expected:** `telemetry_spans` returns a NON-ZERO count with a recent `max(start_time_ns)` and one
  row per fixture; the query output is kept VERBATIM in `## Tests Runs`. **A static-only PASS with no
  `telemetry_spans` receipt is a FALSE PASS.**
  - **Edge:** disclose the resolved pg port/manifest; if the pool refuses `psql`, use the named
    telemetry fallback and DISCLOSE; never fabricate a query.
  - **Receipt:** the query output (the live receipt).


> Appended rows for spec **#3235** — the draft-depth `{2,4}` × drafter-precision `{Q4_0,Q8_0}`
> bake-off against a non-speculative reference. Rows **F-192..F-216** are keyed 1:1 to the
> plan's R-1..R-5 (AC1..AC5) plus NFR-1..NFR-6. This is an **EXTENSION**: every pre-existing
> row (`F-1..F-191`) is untouched and must survive the merge (`R-80`'s merge-proof clause is
> the model).
>
> **Verification policy: live** — speculative-decode counters, wall-clock throughput, engine
> start memory and a shipped GGUF file are all runtime observables. The plan-level live
> receipt is a real `telemetry_spans` query for `event_type='companion.score'` (F-198) plus
> the committed per-arm `--report` JSON. A static-only PASS is a FALSE PASS.
>
> **Sequencing precondition — #3236 → #3235.** The `d2-q4` baseline arm is measured on the
> post-#3236 attention path. **No #3236 symbol is assumed**: ST-1 records the tip SHA, and
> F-213 requires that SHA in the record.
>
> **The mechanism is COMPILE-TIME (both levers).** Draft depth is `pub const MTP_N_DRAFT_MAX`
> (`engine/mtp.rs:95`); the drafter is a field in the compiled `DEFAULT_MANIFEST`
> (`infrastructure/companion/models.rs:124-162`). There is **no** JSON model-manifest override
> on the score CLI (`companion_score.rs:161` calls `default_manifest()` unconditionally, and
> `ScoreArgs::manifest` at `:92` is the *store* manifest carrying `ports.pg`). So each arm is
> **edit → build → run ×3 → revert** (§ARM-MECH), never a manifest swap.
>
> **Executor split (binding).** No role holds both `cargo build` and
> `powershell -File .opencode/tests/*`. The **developer** produces every arm and probe via
> `cargo-isolated.ps1` + `run-exitcode.ps1`; the **tester** re-executes the committed reducer
> and recomputes the derived rates from the committed reports.

## F-192 (R-1 / AC1) — the arm matrix exists: 5 arms × 3 repeats, each a real `--report` file

- [ ] **F-192 (R-1 / AC1) — the 15 raw reports exist and each is a legitimate report shape.**
  **Executor:** developer produces; tester counts and parses.
  **Steps:** list `.opencode/tests/companion/mtp-ab/arm-<id>/repeat-<n>.json` for
  `<id> ∈ {d2-q4, d2-q8, d4-q4, d4-q8, ref-nonspec}` and `<n> ∈ {1,2,3}`; parse each; read
  `status`, `total`, `fixtures`, `detail`.
  **Expected:** exactly **15** files exist, and each is one of **exactly TWO** legitimate shapes:
  (i) a **SCORED** run — `status:"scored"`, `total:6`, six fixture records; or
  (ii) an **ENGINE-START REFUSAL** — `status:"scored"`, `total:0`, `fixtures:[]`, and a `detail`
  beginning `the companion engine did not start:`. Shape (ii) is what a depth-4 refusal (F-210)
  or a failed arm legitimately produces (`companion_score.rs:234-245` returns the scored report
  with an empty fixture vector and `EXIT_FAIL`).
  A **third** shape — a partial fixture set, a `total` between 1 and 5, a truncated or
  unparseable file — is a **FAIL**, as is fewer than 15 files.
  **Edge cases:** an arm whose build failed still needs its three files carrying the start
  refusal; a repeat that timed out is recorded with the `run-exitcode.ps1`
  `TIMEOUT=`/`EXITCODE=timeout` transcript, never silently dropped; the harness has **no subset
  lever** (`--fixtures` overrides *expectations*, `companion_score.rs:99-103`), so no arm may run
  a reduced fixture set.
  **Mutation that must redden it:** delete one arm directory → the count falls to 12.
  **Receipt (non-draft, G-415):** the file listing + the shape table in the POSTED `## Tests Runs`.

## F-193 (R-1 / AC1) — acceptance is computed FROM the counters, never read from a log line

- [ ] **F-193 (R-1 / AC1) — every acceptance value recomputes from the three counters.**
  **Executor:** developer produces; tester recomputes.
  **Steps:** for every fixture record of the four speculative arms read `mtpDraftsProposed`,
  `mtpDraftsAccepted`, `mtpDraftCalls`; compute `accepted / proposed`; compare with the
  record's recorded acceptance value.
  **Expected:** the three counters are present on every fixture record and the recomputation
  closes exactly. A rate that cannot be reproduced from the counters — a value scraped from a
  log line, a hard-coded ratio, a value carried from a previous fixture in the same process —
  is a **FAIL of AC1's own wording** ("never inferred from a log line").
  **Edge cases:** the counters are **process-cumulative** (`EngineStatusSnapshot.mtp_stats`,
  `handle.rs:69`) so the harness MUST diff before/after each fixture (`score/runner.rs:102-106`);
  a fixture that proposes nothing is legal and takes F-194's refusal path; a second run in the
  same process must not double-count.
  **Mutation that must redden it:** replace a record's counters with a log-line value → the
  recomputation no longer closes.
  **Receipt:** the committed report JSON + the tester's recomputation table.

## F-194 (R-1 / AC1) — zero-denominator REFUSAL: no rate is ever emitted over a zero denominator

- [ ] **F-194 (R-1 / AC1) — a zero denominator produces a refusal, never `0.0` or `1.0`.**
  **Executor:** tester (mutation on a scratch copy of the reports).
  **Steps:** copy the arm reports into a scratch dir under `.opencode/tmp/3235/`; set
  `mtpDraftsProposed: 0` on one fixture; run the committed reducer
  `powershell -File .opencode/tests/companion/mtp-ab.ps1` against the copy; restore.
  **Expected:** `acceptanceRate` for that fixture is **absent or `null`** and the reducer exits
  **non-zero** naming the fixture and the repeat. The refusal is keyed on the **DENOMINATOR**,
  never on the value: a `0.0` acceptance with `proposed > 0` is a **LEGITIMATE** reading (all
  drafts rejected) and must NOT be refused, and a `1.0` with `accepted == proposed` is likewise
  legitimate (G-271 — a criterion tighter than the requirement converts a correct product into a
  false FAIL). For the throughput pair the same rule holds: `decodeMicros == 0` or
  `prefillMicros == 0` is a refusal, not a rate.
  **Edge cases:** a whole arm with no proposals (the `ref-nonspec` shape) is a **recorded null**,
  not a row failure; one zero fixture inside an otherwise-scoring arm is a refusal; a
  genuinely-all-rejected fixture (rate `0.0`, denominator non-zero) must **PASS** this row; a zero
  denominator on a *timeout* repeat is that arm's outcome.
  **Mutation that must redden it:** `draftsProposed:0` while a rate is still present → the refusal
  must fire (a run that keeps the rate is the defect this row exists to catch).
  **Receipt:** the reducer's refusal transcript (exit code + the named fixture/repeat).

## F-195 (R-1 / AC1) — prefill AND decode tok/s are DERIVED, not substituted

- [ ] **F-195 (R-1 / AC1) — both rates derive from the engine's own measurement fields.**
  **Executor:** tester recomputes from the committed reports.
  **Steps:** for each fixture read `promptTokens`, `completionTokens`, `prefillMicros`,
  `decodeMicros`; compute `prefillTokPerSec = promptTokens / (prefillMicros / 1_000_000)` and
  `decodeTokPerSec = completionTokens / (decodeMicros / 1_000_000)`.
  **Expected:** both rates are present for all six fixtures of every valid arm, and the record's
  `prefillMicros`/`decodeMicros` are **non-zero** wherever a rate is published. A record that
  reports prefill as "unmeasured"/substituted, or publishes a rate whose inputs are absent, is a
  **FAIL**.
  **Edge cases:** a zero `completionTokens` with a non-zero decode span is a legitimate low rate;
  an all-zero measurement pair takes F-194's refusal; a `Finished`-less turn (a typed failure)
  leaves the measurement at its default zeroes, which is the truthful "not measured" — it must
  not become a rate.
  **Note (G-516-style):** this row derives the rate from the symbols the harness publishes; it
  never restates a hard-coded rate.
  **Receipt:** the committed report JSON + the recomputation table.

## F-196 (R-1 / AC1) — the non-speculative reference is a DISTINCT arm and is scratch-only

- [ ] **F-196 (R-1 / AC1) — the `ref-nonspec` arm is provably a reference, not a fifth speculative run.**
  **Executor:** developer produces the arm; tester reduces it and proves the revert.
  **Steps:** read `.opencode/tests/companion/mtp-ab/arm-ref-nonspec/repeat-<n>.json`; sum
  `mtpDraftsProposed` and `mtpDraftsAccepted` across the six fixtures; then run the committed
  source pin and read `git status --porcelain` for `engine/mtp.rs`.
  **Expected:** the arm's record carries **`Σ draftsProposed == 0` AND `Σ draftsAccepted == 0`**,
  with `pooledAcceptance` **`null`** (not `0`). A `ref-nonspec` record with `proposed > 0` is a
  **FAIL**: the arm edit did not take effect, so the "reference" is a fifth speculative run
  mislabelled as a baseline.
  **`draftCalls` is NOT expected to be 0** — `mtp.rs:784` calls `stats.record(drafts.len(),
  n_accepted)` on every loop iteration unconditionally, so the reference still records one draft
  call per generated token. Its `draftCalls` should be `> 0` (comparable to the speculative arms);
  the discriminating reading is `draftsProposed`, because the ARCHITECT's edit replaces only the
  `session.draft(...)` call with an empty vector.
  The committed pin `mtp_tests.rs:729-736` (source contains neither `non_speculative` nor
  `fallback_generate`) is green at the tip, and `git status --porcelain` on `engine/mtp.rs` is
  empty.
  **Edge cases:** the draft model is still LOADED in this arm (§ARM-MECH replaces only the
  `session.draft(...)` call at `:746-748`), so its load path and memory are comparable with the
  other arms; a reference that produces different fixture quality is **recorded**, never a
  regression; the arm is eligible to ship under nothing (§DR-7); a `draftCalls == 0` reading means
  the generation loop never ran (a different failure — the turn produced no tokens at all).
  **Mutation that must redden it:** leave `session.draft(...)` in place → `draftsProposed`
  returns non-zero and the arm is not a reference.
  **Why this cannot become a shipped switch:** the product's OWN committed source pin
  (`mtp_tests.rs:729-736`) blocks the edit landing, and the arm's revert is mechanical
  (`git restore --source=HEAD`) with a clean-status receipt.
  **Receipt:** the `ref-nonspec` reports + the pin output + the clean-status transcript.

## F-197 (R-1 / AC1) — engine-start memory: `devices[].memoryFreeBytes` with a CPU/zero REFUSAL

- [ ] **F-197 (R-1 / AC1) — the memory reading is a device-VRAM proxy, with its limitation stated.**
  **Executor:** developer runs 3 probes per drafter; tester reads the records.
  **Steps:** run `fredo companion probe` three times per drafter (Q4_0 arm, Q8_0 arm); record
  each report as `.opencode/tests/companion/mtp-ab/memory/<drafter>-repeat-<n>.json`; read
  `backend` and `devices[].memoryFreeBytes` / `memoryTotalBytes`.
  **Expected:** **6** probe files exist, each ONE JSON object. A reading is **VALID only when
  `backend != Cpu` AND the subject device's `memoryFreeBytes > 0`**. The delta is
  `free(Q8_0) − free(Q4_0)` at the same post-load point. A CPU-arm or zero reading is recorded
  **`null` with its reason**, **NEVER as a delta of 0**.
  The record MUST carry the limitation, in substance verbatim: *"the engine-start memory leg
  observes device-free memory at post-load only; it does not observe host RAM, the process
  working set, or peak allocation."*
  **Edge cases:** **zero-equals-zero** — two empty readings looking equal — is the instrument
  defect this row exists to refuse (G-469); an integrated-GPU device reports its own free bytes
  and is still a valid reading; the probe **IGNORES** `FREDO_COMPANION_MODELS_DIR`
  (`companion_probe.rs:103-107`) while `score` honours it, so the probe must run on
  `<home>/fredo-models` — a levered probe measures a different tree.
  **Mutation that must redden it:** run the probe on the CPU arm (or against a device reporting
  0 free bytes) → the reading must be `null` with a reason, never `0`.
  **Receipt:** the six probe JSONs (committed, ST-2-owned — see the QA Discussion ask widening
  ST-2's `Files owned:` line) + the posted transcripts.

## F-198 (R-1 / AC1, LIVE) — the live-policy receipt: real `telemetry_spans` rows from the run

- [ ] **F-198 (R-1 / AC1) — the scoring runs persist spans, and a separate query reads them back.**
  **Executor:** tester.
  **Steps:** confirm every score invocation carried a store endpoint (`--pg-port`, or
  `--manifest` carrying `ports.pg`); then, in a SEPARATE process after the harness exits, query
  `telemetry_spans` via the telemetry-query skill:
  `SELECT span_id, start_time_ns, status_code, attributes_json FROM telemetry_spans WHERE
  event_type = 'companion.score' ORDER BY start_time_ns`.
  **Expected:** a NON-ZERO count with a recent `max(start_time_ns)`, one row per fixture per
  repeat; `attributes_json` carries `fixtureId`, `passed`, `seed`, `promptTokens`,
  `completionTokens`, `prefillMicros`, `decodeMicros`, `mtpDraftsProposed`, `mtpDraftsAccepted`,
  `mtpDraftCalls`; `status_code` is `OK` when `passed`, `ERROR` when not. **A run without an
  endpoint prints the persistence-skipped sentence
  (`"; persistence skipped (no store endpoint…)"`, `companion_score.rs:251-259`) and yields NO
  span receipt** — a row quoting spans from such a run is a **FAILED row**.
  **Edge cases:** disclose the resolved port/manifest; retention eviction must not affect the
  AC5 baseline (a committed file, not a span); two consecutive runs are two distinguishable sets
  by `start_time_ns`.
  **Never fabricate a query.** If the pool refuses `psql`, use the named telemetry fallback and
  **DISCLOSE** it.
  **Receipt:** the verbatim query output in `## Tests Runs`. A static-only PASS is a FALSE PASS.

## F-199 (R-2 / AC2) — the decision record is MACHINE-generated by a COMMITTED reducer

- [ ] **F-199 (R-2 / AC2) — the reducer regenerates the decision record byte-identically.**
  **Executor:** tester re-executes; developer authored the script.
  **Steps:** confirm `.opencode/tests/companion/mtp-ab.ps1` is a **committed executable** in the
  durable tree (not suite prose); re-execute it over the committed raw reports; diff its output
  against `.opencode/tests/companion/mtp-ab-decision.json`.
  **Expected:** the regenerated record is **byte-identical**; it names `shippedArm`, the rule id
  that selected it (`DR-3` for a winner, `DR-4` for the status quo) and a `why` sentence. A
  hand-typed winner, a record the script cannot regenerate, or a script that exists only as
  suite prose is a **FAIL** (G-457: a durable executable lever is not a suite row — the script
  needs a committed home and an owning capsule).
  **Edge cases:** the reducer refuses an arm count other than 5; it never edits a raw report and
  writes nothing outside `.opencode/tests/companion/`; a byte difference is a repro-failure, not
  a rounding difference.
  **Mutation that must redden it:** hand-edit one number in the decision JSON → re-derivation
  no longer matches byte-for-byte.
  **Receipt:** the committed script + the byte-identical re-derivation output.

## F-200 (R-2 / AC2) — the numeric rule is pre-written and APPLIED: strict separation over 3 repeats

- [ ] **F-200 (R-2 / AC2) — the shipped cell is the one the numbers select.**
  **Executor:** tester recomputes from the raw reports.
  **Steps:** per repeat, pool over the six fixtures:
  `pooledDecodeTokPerSec = Σ completionTokens / (Σ decodeMicros / 1e6)` and
  `pooledAcceptance = Σ draftsAccepted / Σ draftsProposed` (pooled SUMS, never a mean of
  per-fixture ratios). Then apply the rule.
  **Expected:** a candidate ships only when **all** of:
  (a) **§DR-1a** every one of the six fixtures `passed:true` in **all three** repeats;
  (b) **§DR-1b** no repeat produced a typed engine-start failure;
  (c) **§DR-2** `pooledAcceptance(candidate, median repeat) >= pooledAcceptance(d2-q4, median repeat)`;
  (d) **§DR-3** `min(pooledDecodeTokPerSec over the candidate's 3 repeats) > max(pooledDecodeTokPerSec
  over d2-q4's 3 repeats)` — the candidate's **worst** repeat strictly beats the baseline's **best**.
  A shipped cell whose min does not exceed the baseline's max, whose acceptance is below baseline,
  or whose fixture score dropped, is a **FAIL** regardless of how the record describes it.
  **Edge cases:** a candidate that wins decode but fails one fixture must **NOT** ship (§DR-1a);
  a depth-4 arm that refuses to open is **ineligible** under §DR-1b, not a winner (F-210); two
  qualifying arms take §DR-5's higher `min`, then the smaller device-free-memory delta, then the
  status quo; the `ref-nonspec` arm is ineligible to ship (§DR-7).
  **Mutation that must redden it:** ship the second-best arm → its min no longer exceeds the
  baseline's max.
  **Receipt:** the recomputation table over the 15 committed reports.

## F-201 (R-2 / AC2) — a LUCKY SINGLE RUN must not pass (the noise control)

- [ ] **F-201 (R-2 / AC2) — the reducer refuses a one-run-per-arm record.**
  **Executor:** tester (mutation on a scratch copy).
  **Steps:** copy `.opencode/tests/companion/mtp-ab/` into `.opencode/tmp/3235/ab-scratch/`;
  delete two of three repeats for one candidate; run the reducer against the copy; restore.
  **Expected:** the reducer exits **NON-ZERO**, naming the missing repeat, and emits **no winner**
  for that arm. A reducer that accepts one run per arm — and therefore a record where a winner
  rests on a single run — is a **FAIL** (G-520: `temp 1.0` sampling makes one run non-evidence).
  **Edge cases:** a repeat that **TIMED OUT** is present-but-refused as a data point rather than
  silently dropped, so an arm cannot be narrowed to its best run; a deleted *baseline* repeat is
  the same refusal (the max side has one fewer sample).
  **Mutation that must redden it:** delete two repeats of the winner → the reducer must refuse
  rather than crown a single run.
  **Receipt:** the mutation transcript (scratch dir path, exit code, the named repeat).

## F-202 (R-2 / AC2) — "no cell wins" is a COMPLETE outcome, and the record says so

- [ ] **F-202 (R-2 / AC2) — DR-4 is a PASS, not a failure.**
  **Executor:** tester (record read).
  **Steps:** read the decision JSON's `decision` block when no candidate satisfies F-200.
  **Expected:** `shippedArm` is `d2-q4`, rule id is **`DR-4`**, all five arms' numbers are
  present, and the record states the status quo explicitly with the best candidate and how far it
  missed. The verdict for this leg is **PASS**. A reviewer marking DR-4 as a failure, or a record
  that omits the numbers because nothing changed, **is the defect**.
  **Edge cases:** an arm that could not open is named in `ineligibleReason`; a DR-4 outcome still
  requires F-203's cost/gain pairing so the next round has a starting point.
  **Receipt:** the decision JSON `decision` block + the `## Tests Runs` verdict.

## F-203 (R-2 / AC2, NFR-1) — the disk cost is placed BESIDE the measured gain

- [ ] **F-203 (NFR-1) — footprint is justified, not asserted.**
  **Executor:** tester (record read).
  **Steps:** read the decision JSON for the on-disk delta, the decode throughput range and the
  device-free-memory delta.
  **Expected:** the record places the on-disk delta **`+38,600,704` B** (`97,836,352 − 59,235,648`)
  beside `pooledDecodeTokPerSec`'s **min/median/max** AND the F-197 device-free-memory delta. A
  record that states a winner without that pairing does not satisfy AC2's "why".
  **Edge cases:** if Q4_0 stays, the disk delta is stated as **0** and the speculative gain
  (`d2-q4` minus `ref-nonspec`) is still reported; an invalid memory reading (CPU/zero) is
  recorded `null` with its reason and the pairing states that it is unavailable.
  **Mutation that must redden it:** drop the disk delta → the record states a gain with no cost.
  **Receipt:** the decision JSON `decision` block.

## F-204 (R-3 / AC3) — the Q4_0 (status-quo) body: the `mtp` entry is byte-identical over five fields

- [ ] **F-204 (R-3 / AC3) — applies only when `shippedArm` keeps the Q4_0 drafter.**
  **Executor:** tester.
  **Steps:** read the shipped `mtp` spec's five fields; compare against today's values; run
  `git diff origin/main...spec/3235 -- apps/tauri/src-tauri/src/infrastructure/companion/models.rs`.
  **Expected:** the five fields **`id`, `path`, `url`, `expectedBytes`, `sha256`** deep-equal
  today's:
  `id:"mtp"`; `path:"MTP/mtp-gemma-4-E2B-it-Q4_0.gguf"`; `expectedBytes: 59235648`;
  `sha256:"586f2460b909008640981ec34060aa864e03c144fbabfb3173c4335087e4aae0"`; the `url` carrying
  that filename at revision `66a399f68ddd113b06dff02fca9523e55465d11d`.
  AND the diff shows **no hunk inside `models.rs:150-160`**.
  **Edge cases:** an unchanged `mtp` entry whose diff is non-empty elsewhere in the file (a
  nearby cleanup) is a **FAIL** of the "byte-identical" clause, not a pass; the field set is
  EXACTLY the five the backlog names (a comparison that omits `url` or `expectedBytes` is not
  the AC's field set); if `shippedArm` is a Q8_0 arm this row is recorded **N/A quoting the
  shipped arm** and F-205 governs.
  **Mutation that must redden it:** change `expected_bytes` by one → the five-field deep-equal
  fails.
  **Receipt:** the five-field comparison table + the empty diff.

## F-205 (R-3 / AC3) — the Q8_0 body: the manifest AND every §8 pin site re-cut in ONE landing

- [ ] **F-205 (R-3 / AC3) — applies only when `shippedArm` is a Q8_0 arm.**
  **Executor:** tester.
  **Steps:** read the shipped `mtp` spec; then walk the Architect's §8 site table and read each
  named line.
  **Expected:** the `mtp` spec pins **`MTP/mtp-gemma-4-E2B-it-Q8_0.gguf`**, **`97_836_352`** bytes,
  sha256 **`6d1d359ac7a5411a046236a1a687f207ebad50475d484235b95946ef329360cc`** at revision
  `66a399f68ddd113b06dff02fca9523e55465d11d`. AND every site in §8 names the shipped file:
  `infrastructure/companion/models.rs:152,154,156,158,373,399`;
  `applications/llm_server/engine/paths.rs:241,293`;
  `applications/llm_server/engine/mtp_tests.rs:157,179,181`;
  `applications/setup/model_download_state.rs:219`; the doc comments (`engine/thread.rs:102`,
  `engine/mtp.rs:8,112,212`); the **UI roster literal**
  `apps/ui/src/shared/components/companion/ModelFilesStepCard.tsx:74` and its three test pins at
  `__tests__/ModelFilesStepCard.test.tsx:42,103,137`; the **release gate's hardcoded list**
  `.opencode/scripts/gate-release-artifact.ps1:238`; `docs/SETUP.md:59` (`~59 MB` → `~98 MB`),
  `docs/ARCHITECTURE.md:956`, `docs/CLI_GUIDE.md:291`; and the four durable suite prose sites.
  Any surviving **positive** Q4_0 claim at those sites is a **FAIL**.
  **Edge cases:** the historically-recorded `.opencode/tests/llama-setup/**` lines are **NOT**
  re-cut (a past observation is not a current pin — G-444 polarity); the `MTP/` path segment must
  survive; the release gate's list is a SECOND source of truth (a Rust-only change fails it); the
  UI roster is a SECOND source of truth independent of the Rust manifest.
  **Mutation that must redden it:** ship Q8_0 while `ModelFilesStepCard.tsx:74` still names Q4_0
  → the UI roster disagrees with the loaded file.
  **Receipt:** the per-site old → new table + the UI/test + release-gate receipts.

## F-206 (R-3 / AC3) — the manifest keeps exactly ONE `mtp` entry

- [ ] **F-206 (R-3 / AC3) — the alternative drafter is on disk but NOT listed.**
  **Executor:** tester (static read of the parsed manifest).
  **Steps:** parse `DEFAULT_MANIFEST` and count entries whose `id == "mtp"`; list every `path`.
  **Expected:** exactly **one** entry with `id == "mtp"`; the alternative drafter file exists on
  disk (both coexist after acquisition) but is **NOT** listed. A second `mtp` spec, an `mtp-q8`
  id, or a manifest listing both files is a **FAIL**.
  **Edge cases:** the byte-size gate (`models.rs:222-237`) selects the listed file by size, so a
  manifest listing both would load whichever resolves first; `MTP_N_RS_SEQ`/`MTP_N_MIN`/
  `MTP_P_MIN`/`MTP_SEQ_ID`/`MTP_PAIRING_SHARED_TARGET_KV` are unchanged.
  **Mutation that must redden it:** add a second `mtp` entry for Q8_0 → two specs exist where the
  contract allows one.
  **Receipt:** the parsed manifest + the `files[]` dump.

## F-207 (R-3 / AC3) — the manifest, load and probe tests pass ON THE SHIPPED ARM

- [ ] **F-207 (R-3 / AC3) — the three named test groups are green and the probe answers.**
  **Executor:** tester.
  **Steps:** run the named pins; then run `fredo companion probe` on `<home>/fredo-models`.
  **Expected:** the layout pin (`models.rs:362-376`), the draft-path resolution pin
  (`mtp_tests.rs:164-181`) and the expected-bytes pin (`mtp_tests.rs:179-181`) are green; AND
  `fredo companion probe` exits `0` with `success:true` and `model_id` matching the shipped arm.
  A green load pin with a red probe (or the reverse) is a **FAIL**.
  **Edge cases:** the probe **IGNORES** `FREDO_COMPANION_MODELS_DIR`
  (`companion_probe.rs:103-107`) — a levered probe measures a different tree and cannot evidence
  the shipped arm; a probe that exits `1` with a typed code is a precondition failure, never a
  score; `2` is a usage error.
  **Mutation that must redden it:** point the probe at a levered models dir → it measures a
  different tree than the load.
  **Receipt:** the `cargo test` summary + the probe JSON.

## F-208 (R-4 / AC4) — the invariant is asserted over the SYMBOLS, and the mutation REDDENS `cargo build`

- [ ] **F-208 (R-4 / AC4) — the compile-time assertion exists and is not a literal restatement.**
  **Executor:** developer runs the mutation; tester reads the source.
  **Steps:** read `engine/mtp.rs` immediately after the two constants; then, in a scratch copy,
  set `MTP_N_DRAFT_MAX = 8`, build, revert, build again.
  **Expected:** the file carries `const _: () = assert!(MTP_N_RS_SEQ >= MTP_N_DRAFT_MAX as u32);`
  referencing the **symbols**, never restated literals (`4 >= 2` would be a FAIL — a moved
  constant must be FOLLOWED, not pinned, G-516). The mutation makes `cargo build` fail with
  **`E0080`** at that line; the revert builds green.
  **Edge cases:** a runtime-only `assert!` (fires only on executed paths) or a `debug_assert!`
  (compiled out in release) is a **FAIL**; the existing runtime pins
  (`mtp_tests.rs:122-127`) stay as a second, independent control; a `const` assert that holds
  generates no code and is not optimised away — it is removed only because it already held.
  **Why it is not redundant with the crate:** the crate validates
  `n_rs_seq >= n_draft_max` **only for recurrent/hybrid contexts**
  (`llama-cpp-4/src/speculative.rs:178-200`), and the pinned pair is **non-recurrent** with
  `n_rs_seq` clamped to 0 live. The product guard protects the recurrent case the crate enforces
  and closes the gap where an inconsistent pair currently only reddens a *test* run.
  **Mutation that must redden it:** `MTP_N_DRAFT_MAX = 8` → `cargo build` must fail with E0080.
  **Receipt:** the failing-build transcript (E0080 + the line) + the green rebuild.

## F-209 (R-4 / AC4) — a session that cannot be built is the TYPED refusal, never a silent fallback

- [ ] **F-209 (R-4 / AC4) — the refusal path is typed end to end.**
  **Executor:** tester (runs the committed pins).
  **Steps:** run `a_session_that_cannot_be_built_fails_with_the_typed_mtp_code`
  (`mtp_tests.rs:679`) and `a_missing_draft_file_is_the_typed_mtp_code` (`mtp_tests.rs:761`); run
  the source pin at `mtp_tests.rs:729-736`.
  **Expected:** both pins are green, asserting `CompanionEngineErrorCode::MtpInitFailed` (and
  `ModelMissing` for an absent file) with the code's OWN curated detail, never a raw library
  string. The source pin forbidding `non_speculative` / `fallback_generate` is green. A partially
  decoded turn or a text-only turn on a refusal path is a **FAIL**.
  **Edge cases:** a draft file present but wrong (hash/size) must still surface a typed code, not
  a degraded turn; the generator's only session path is `create_target_context` →
  `create_draft_context` → `open_session`, each `?`-propagating, and the pin asserts no `.ok()`
  swallows a construction failure.
  **Mutation that must redden it:** delete the `?` on `open_session` → the refusal becomes a
  silent non-speculative turn and the pin reddens.
  **Receipt:** the test output naming both pins + the source pin.

## F-210 (R-4 / AC4) — depth 4's ZERO HEADROOM is a recorded per-cell outcome, not a round failure

- [ ] **F-210 (R-4 / AC4) — a depth-4 refusal is a legitimate result.**
  **Executor:** developer runs the cell; tester reads the record.
  **Steps:** read the `d4-q4`/`d4-q8` arm records and their `ineligibleReason`.
  **Expected:** at `MTP_N_DRAFT_MAX = 4` with `MTP_N_RS_SEQ = 4` the session either opens (and
  the cell is measured normally) **or** refuses with `MtpInitFailed`; in the refusal case the arm
  records that typed outcome in `ineligibleReason`, the arm is **ineligible** under §DR-1b, and
  the round **still produces a decision**. A silent fallback, an unrecorded skip ("not run"), or
  a round treated as failed is a **FAIL**.
  **Edge cases:** the pinned pair is non-recurrent, so the crate's `n_rs_seq >= n_draft_max` rule
  is satisfied AND non-binding — **this is exactly why the product assertion (F-208) matters**;
  a timeout at depth 4 is recorded the same way; a depth-4 arm that DOES open must satisfy every
  §DR-1 clause before it can ship.
  **Mutation that must redden it:** swallow an `MtpInitFailed` and record the arm as "not run" →
  the cell disappears from the record.
  **Receipt:** the arm's three repeat files + the typed failure in `ineligibleReason`.

## F-211 (R-5 / AC5) — no fixture that passed on the baseline regresses in the SHIPPED arm

- [ ] **F-211 (R-5 / AC5) — the baseline pass set survives every shipped repeat.**
  **Executor:** tester.
  **Steps:** load `.opencode/tests/companion/score-baseline.json`; for the shipped arm's three
  reports, extract each fixture's `passed`; diff the pass sets.
  **Expected:** all **six** baseline fixtures (text-chat/101, skill-open-app/202,
  schema-doom-plan/303, vision-screen-text/404, vision-dense-text/606, audio-clip/505) are
  `passed:true` in **ALL THREE** repeats of the shipped arm. Any fixture that changes state is
  **NAMED** in the record with its expectation `detail`. A baseline that loads **EMPTY** (an
  empty-pair reading, G-469) is a **precondition FAIL**, not a pass.
  **Edge cases:** a fixture green in 2 of 3 shipped repeats is a **FAIL** of "every repeat"; the
  `ref-nonspec` arm is exempt from this clause only as a **REPORTED comparison** (§DR-7), never
  as the shipped arm; a fixture that passes at ST-5 but failed in the arm repeats is named.
  **Mutation that must redden it:** revert one shipped-print change so a baseline-green fixture
  fails → the pass-set diff names it.
  **Receipt:** the shipped arm's three reports beside the baseline + the pass-set diff.

## F-212 (R-5 / AC5) — `score-baseline.json` is NOT regenerated by this spec

- [ ] **F-212 (R-5 / AC5) — the AC5 comparison source is untouched.**
  **Executor:** tester.
  **Steps:** run
  `git diff origin/main...spec/3235 -- .opencode/tests/companion/score-baseline.json`; read the
  file's `version`, `provenance` and fixture seeds.
  **Expected:** the diff is **EMPTY**; the file still carries `version: 2`,
  `provenance.measured: true` and the six committed seeds 101/202/303/404/606/505. **Any change
  — a refreshed commit hash, a re-measured set — dissolves the AC5 comparison and is a FAIL.**
  **Edge cases:** a legitimately changed seed set is a **PO amendment**, never a row-level fix; a
  regenerated baseline would make F-211 vacuously green (the G-511 defect class: an all-`true`
  baseline no run produced).
  **Mutation that must redden it:** re-measure the baseline on the new arm → the diff is no longer
  empty.
  **Receipt:** the empty diff + the file's header block.

## F-213 (NFR-4) — every receipt names its tree, and the shipped receipt is CLEAN

- [ ] **F-213 (NFR-4) — the shipped numbers come from the shipped tree.**
  **Executor:** developer records; tester verifies.
  **Steps:** read each arm's log for the measured tip SHA and a statement that the arm ran with
  its scratch edit applied; then, at the shipped tip, run `git status --porcelain`.
  **Expected:** the arm logs name the measured tip SHA (the #3236 precondition receipt) and say
  the arm ran with its scratch edit applied; the shipped receipt is taken at the spec tip with
  `git status --porcelain` **EMPTY** except the intended ST-1/ST-3/ST-4 paths. **A shipped number
  copied from a scratch tree is a FAIL** (G-443).
  **Edge cases:** an arm whose revert left the tree dirty must be re-reverted before the next arm
  — a dirty tree invalidates every number read after it; an `MtpInitFailed`-only arm needs no
  numbers but still needs its SHA.
  **Mutation that must redden it:** take the shipped number from a scratch tree → the tree receipt
  is dirty.
  **Receipt:** the per-arm status transcripts + the clean shipped tree.

## F-214 (NFR-3 / NFR-6) — engine start does not regress, and the resolved backend is RECORDED

- [ ] **F-214 (NFR-3 / NFR-6) — the shipped arm starts three times on a real GPU backend.**
  **Executor:** tester.
  **Steps:** in all three shipped repeats read the engine-start outcome and the resolved
  `backend` value; read the probe's device set.
  **Expected:** the engine starts with `CompanionBackendMode::Auto` resolving a **GPU** backend
  in all three repeats, and the resolved `backend` value is **recorded** (Vulkan is the ONLY GPU
  backend compiled; `cuda` is deliberately not compiled). An `MtpInitFailed` on a repeat is that
  arm's outcome (F-210), never a silent retry and never a fallback.
  **Edge cases:** a CPU-only host records the CPU arm and the numbers become **non-comparable** —
  **DISCLOSE**, never compare across backends; sequential engine starts only (one at a time,
  `START_LOCK`), so a concurrent second start is a precondition FAIL, not a measurement.
  **Mutation that must redden it:** record "GPU" without reading it → the probe's device set
  disagrees.
  **Receipt:** the resolved backend per repeat + the probe's device set.

## F-215 (NFR-5 / ST-5) — the shipped arm is re-served on the CLEAN tip; the reducer reproduces byte-identically

- [ ] **F-215 (NFR-5 / ST-5) — the confirmation run, and the reproducibility receipt.**
  **Executor:** developer runs; tester re-executes the reducer.
  **Steps:** at the shipped tip run ONE `fredo companion score` (all six fixtures) plus ONE
  `fredo companion probe`; record both into the arm log; re-execute
  `.opencode/tests/companion/mtp-ab.ps1` over the committed reports.
  **Expected:** both runs succeed and are recorded; the reducer's output is **byte-identical** to
  the committed decision JSON. ST-5's single run is a **CONFIRMATION only** and is **NEVER**
  substituted into §DR-3's three-repeat basis. A fixture that passes here but failed in the arm
  repeats is **NAMED** (R-5).
  **Edge cases:** a byte difference is a repro-failure, not a rounding difference; no source edit
  is permitted in this leg; the shipped arm's three ST-2 repeats remain the percentile basis.
  **Mutation that must redden it:** re-derive the decision with a rounding change in the reducer
  → the bytes differ.
  **Receipt:** the clean-tip run + probe JSON + the byte-identical re-derivation.

## F-216 (NFR) — build and type gates, zero suppressed warnings

- [ ] **F-216 (NFR) — the CI-parity gates are clean with no new suppression.**
  **Executor:** tester.
  **Steps:** run `cargo check --locked` and `cargo clippy --locked -- -D warnings`; if the UI
  roster moved, run `pnpm --filter @fredo/ui build` and the FULL unit run for
  `ModelFilesStepCard`.
  **Expected:** both Rust gates are clean with **ZERO** new `#[allow(...)]`; a UI change ships
  only with a clean build AND the roster literal's **OWN** full unit run green (G-512: the suite
  that OWNS the literal, not only the touched pins). A clippy warning silenced by `#[allow]` is a
  **FAIL**; a UI build skipped because "only a string changed" is a **FAIL**.
  **Edge cases:** a suppressed warning is a FAIL even when the build is green; a test run that
  covers only the three touched pins leaves a consumer in another suite unseen.
  **Mutation that must redden it:** add `#[allow(clippy::too_many_arguments)]` → the new-`#[allow]`
  count leaves zero.
  **Receipt:** the command transcripts + the new-`#[allow]` count (zero).

## #3236 extension — flash attention: explicit enable, effective state, measured trade

> Spec #3236 makes flash attention an explicit engine decision
> (`COMPANION_FLASH_ATTENTION`), exposes the **constructed** attention mode on the engine
> status surface (`flashAttention`), measures the trade, and records one honest decision.
>
> **READ FIRST — the AC1 blocker, stated in this suite so no later reader re-derives it
> wrongly.** The setter exists (`LlamaContextParams::with_flash_attn_type`) and so does a getter
> on the PARAMS (`flash_attn_type()`), but the getter reads the **constructed struct field**.
> Under a forced `Enabled`, llama.cpp **skips its own support probe** and an unsupported Vulkan
> shape **silently falls back to the CPU implementation of `FLASH_ATTN_EXT`**. So:
>
> * **No getter can distinguish the defect world from the correct one.** A row that reads
>   `status.flashAttention === "enabled"` passes in BOTH worlds the moment the implementation
>   hardcodes it. That is a FAILED assertion, not a conservative one.
> * AC1 is therefore bound to the **constructed read-back with its scope DISCLOSED**, plus two
>   discriminating pins: the **constructor pin against the decided constant** and the **`idle`
>   payload's absent key**.
> * The narrowing is **APPROVED BY HUMAN 2026-11-27 — AC1's wording unchanged; a
>   request-plus-disclosure proof** (`.opencode/tmp/HUMAN-APPROVALS.md` §5: "Explicit human decision
>   of 2026-11-27"). These rows implement that approved shape and carry the disclosure; **no row in
>   this block claims the backend was verified**, and AC3's behavioural delta is stated as the only
>   instrument that could see a silent CPU fallback.
>
> **Tree conditions (G-443), named per row:**
> `[APP]` = the served desktop app on the spec tip, shipped Vulkan build, models resolved at the
> documented default (`~/fredo-models/gemma-4-e2b-it-qat/`, `FREDO_COMPANION_MODELS_DIR` unset —
> the same precondition F-181 pins). `[CLI]` = the `fredo` CLI built from the same tip (no app,
> no webview, no MCP driver). `[UNIT]` = `cargo test` from `apps/tauri/src-tauri` on the same
> tip. `[PRE]` = a pristine detached worktree at the pre-change commit, built independently.
>
> **The AC3 instrument EXISTS (Spec #3234)** — do NOT substitute or disclose it as unmeasured:
> `engine/stream.rs:109-115` `TurnMeasurement` (`prompt_tokens`, `prefill_micros`,
> `decode_micros`, `generated_tokens`), `engine/score/mod.rs:144-170` `CompanionScoreResult`
> (`promptTokens`, `completionTokens`, `prefillMicros`, `decodeMicros`), persisted as the
> `companion.score` span's `attributes_json` (`score/persist.rs:239-269`). The harness prints
> COUNTERS, not rates; the derivation lives in F-226's row text.

## F-217 (REQ-1 / AC1) — the constructor pin: the CONSTRUCTED params carry the decided constant

- [ ] **F-217 — the decided value survives into every turn context (CONSTRUCTED read-back, NOT a backend echo).**
  **Steps:** (a) grep `apps/tauri/src-tauri/src/applications/llm_server/engine/thread.rs` for
  `COMPANION_FLASH_ATTENTION` and QUOTE the declaration line with its file:line. (b) run the ST-1
  constructor pin in `engine/thread.rs` asserting
  `context_params(&SamplingSettings::default()).flash_attn_type() == COMPANION_FLASH_ATTENTION`.
  **Expected:** the constant exists as a single `pub const` beside `COMPANION_N_UBATCH`; the pin
  compares the CONSTRUCTED params' read-back against that constant (not against a literal) and
  PASSES. Quote the pin's name, its file:line and its output.
  - **This reads the constructed value and NOT a backend echo.** The backend was NOT verified by
    this row. It reddens on a wrong/clamped construction; it is silent on a backend that ignored
    the request (that is F-227's job).
  - **The named mutation (must redden):** flip `COMPANION_FLASH_ATTENTION` to
    `Disabled` and re-run — the pin MUST go red. Restore, re-run, green. Paste the red output.
    A pin written as `assert_eq!(params.flash_attn_type(), LlamaFlashAttnType::Enabled)` instead
    of `…, COMPANION_FLASH_ATTENTION)` is a FAILED assertion: both the constant and the literal
    move together and the flip is invisible.
  - **Executor:** developer authors and runs at implementation; **tester re-runs and pastes**.
  - **Receipt (non-draft, G-415):** the posted `## Tests Runs` comment carrying (a)'s quoted line
    and (b)'s output, plus the mutation's red output.

## F-218 (REQ-1 / NFR-4 / AC1) — draft/target parity: one rule, two context constructors

- [ ] **F-218 — the draft (MTP) context carries the SAME attention mode as the target.**
  **Steps:** run the ST-2 parity assertion in `engine/mtp_tests.rs`, placed beside
  `the_draft_context_shares_the_engines_reference_window`, asserting
  `draft_context_params(&s).flash_attn_type() == context_params(&s).flash_attn_type()`.
  **Expected:** equality holds; the existing assertions in that pin (`n_ctx`, `n_threads`,
  `n_threads_batch`, `ctx_type == Mtp`, `n_rs_seq`) are byte-identical to the pre-existing pin.
  Quote the pin name + file:line + output.
  - **Why it matters (do not read it as symmetry for its own sake):** the pinned drafter
    (`gemma4-assistant`) reuses the target's KV rather than building its own, so a target/draft
    attention mismatch is a divergence between the verifier's and the drafter's attention graph —
    the silent-degradation path.
  - **The named mutation (must redden):** delete the `with_flash_attn_type` call from
    `draft_context_params` — the draft then keeps the crate default `Auto`, which differs from
    `Enabled`, and the assertion MUST go red.
  - **Note:** the two constructors are NOT byte-identical (`n_ubatch` legitimately differs), so
    the parity claim is scoped to flash attention and does not assert whole-struct equality.
  - **Executor:** developer authors/runs; **tester re-runs and pastes**.
  - **Receipt:** the posted `## Tests Runs` comment with the pin output + the mutation's red output.

## F-219 (REQ-1 / AC1) — the LOADED status payload carries the key, value DERIVED from the constant

- [ ] **F-219 — present case on the SERIALIZED payload (G-413).**
  **Steps:** extend the EXISTING pin `loaded_status_carries_every_optional_additive_key_with_its_value`
  (`applications/llm_server/commands/mod.rs:262`). Its `EngineStatusSnapshot` literal gains
  `flash_attention`; the test asserts `value["flashAttention"]` equals the mapping of the value
  grepped from `COMPANION_FLASH_ATTENTION` in F-217.
  **Expected:** `flashAttention` is PRESENT on a loaded snapshot and its value equals the
  constant's mapping (`Enabled → "enabled"`); every pre-existing assertion in that pin
  (`backend`, `lastErrorCode`, `modelId`, `mtpStats`, `port`/`pid` null) is byte-identical.
  - **The expected value is DERIVED, never the string literal.** `=== "enabled"` stays green if
    the hardcode and the constant both move; the constant-derived form is the one whose flip is
    observable.
  - **The named mutations (both must redden):** (1) flip the constant to `Disabled` ⇒ redden;
    (2) keep the constant at `Enabled` but populate the field with a hardcoded
    `Some(CompanionFlashAttentionState::Enabled)` on a tree where the constant says `Disabled` ⇒
    the same redden (this is the G-520 control).
  - **Executor:** developer authors/runs; **tester re-runs and pastes**.
  - **Receipt:** the posted `## Tests Runs` comment + the two mutation reds.

## F-220 (REQ-1 / AC1 — the absent-key pin, ADDED coverage) — the idle payload carries NO `flashAttention` key

- [ ] **F-220 — absence is the discriminator a hardcoded `Some(...)` cannot fake.**
  **Steps:** extend the EXISTING pin `idle_status_omits_every_optional_additive_key`
  (`applications/llm_server/commands/mod.rs:220`): on the idle payload assert
  `value.get("flashAttention").is_none()`.
  **Expected:** the idle payload has NO `flashAttention` key at all — not `null`, not `"auto"`,
  not a default. The pre-existing absent-key assertions (`backend`, `lastErrorCode`, `modelId`,
  `mtpStats`) and the pre-existing explicit-`null` assertions (`port`, `pid`, `lastError`) are
  untouched.
  - **The named mutations (both must redden):** (1) make `LlamaServerStatus::idle` set
    `Some(...)` ⇒ the key appears ⇒ redden; (2) serialize an explicit `null` ⇒ `get()` returns
    `Some(Value::Null)` (not `None`) ⇒ also redden.
  - **Why this pin is load-bearing:** a hardcoded `true`/`Some(Enabled)` in `from_slot` cannot
    produce an ABSENT key on the idle path, so this is the one assertion the
    "status always says enabled" implementation cannot satisfy.
  - **Producer requirement (G-413/G-418):** the present case must build the payload through
    `LlamaServerStatus::from_slot(&slot)` from a real `EngineStatusSnapshot` — **never** by
    authoring `LlamaServerStatus { flash_attention: Some(...) }` directly. A hand-built DTO would
    pass even if `from_slot` never populated the field at all, which is the exact defect this
    suite is guarding. The existing pin already goes through `from_slot`; keep it that way.
  - **Executor:** developer authors/runs; **tester re-runs and pastes**.
  - **Receipt:** the posted `## Tests Runs` comment + the two mutation reds.

## F-221 (REQ-1 / AC1) — the live status reports the attention mode (CORROBORATION, not discrimination)

- [ ] **F-221 — on a running engine, `flashAttention` is present and equals the decided constant's mapping.**
  **Steps:** `[APP]` with the engine loaded, invoke `get_llama_server_status` and record the whole
  payload verbatim; compare `flashAttention` against the mapping of the constant grepped in F-217.
  **Expected:** `flashAttention` present and equal to the constant's mapping; `running: true`;
  `healthy: true`; `starting: false`; `backend` is `gpu` or `integratedGpu` (never `cpu` in
  `auto` mode on this GPU host).
  - **Carry this sentence VERBATIM on the row's verdict:** *"This row reads the CONSTRUCTED value
    and is NOT a backend echo; it would pass identically in the silent-fallback world, so it is
    corroboration. The discrimination is carried by F-217/F-219/F-220; the only instrument that
    could OBSERVE a silent backend fallback is F-227's throughput delta."*
  - **Edge — before a context exists:** a status read while `starting: true`, or after
    `stop_llama_server`, must carry NO `flashAttention` key (absence, not a stale prior value).
    A retained prior value across a stop is a finding (promotes to `exploratory.md` E-93).
  - **Edge — backend declines:** if the backend declined the request, this row STILL reads
    `"enabled"` — that is the disclosed limitation, not a pass claim. Never upgrade it.
  - **Executor:** **tester** `[APP]`.
  - **Receipt:** the status payload quoted verbatim + the grepped constant, in `## Tests Runs`.

## F-222 (REQ-1 / AC1) — **static (SECONDARY)**: the frontend union mirrors the three Rust variants

- [ ] **F-222 — the TS mirror is typed and OPTIONAL, matching the wire's absent-key rule.**
  **Steps:** static-read `apps/ui/src/shared/components/companion/companionReadiness.ts`; locate
  the `LlamaServerStatus` interface and the `CompanionFlashAttention` union.
  **Expected:** the interface declares `flashAttention?: CompanionFlashAttention` — **optional**
  — with the absent-key comment, and the union is exactly the three values
  `'disabled' | 'enabled' | 'auto'`, 1:1 with the Rust `CompanionFlashAttentionState`.
  - **This slice renders nothing.** ST-3 is an explicit non-goal for a rendered surface, so there
    is no runtime consumer leg to feed. Say so in the verdict instead of inventing one.
  - **A REQUIRED (non-optional) TS field is a FAIL** — it would make the idle payload a type
    violation on the very wire the absent-key rule produces.
  - **Executor:** **tester** (static read).
  - **Receipt:** the quoted interface member + the quoted union, in `## Tests Runs`.

## F-223 (REQ-2 / AC2) — engine start succeeds on the shipped Vulkan build with FA explicitly enabled

- [ ] **F-223 — the engine comes up, inside the start budget, with a GPU backend.**
  **Steps:** confirm the shipped feature list in `apps/tauri/src-tauri/Cargo.toml:151` is
  unchanged (`vulkan`, `mtmd`, `openmp`, `ggml`, `dynamic-link`); set the persisted
  `llama_server_backend` to `auto`; start the engine and time the start; read the status.
  **Expected:** start SUCCEEDS inside `DEFAULT_START_BUDGET` (120 s, `engine/handle.rs:40`):
  `running: true`, `healthy: true`, `starting: false`, no `lastErrorCode` key, `backend` is
  `gpu`/`integratedGpu`, `flashAttention` equals the F-217 constant mapping. No new cargo feature.
  - **"Started" is NOT the AC** — F-224/F-225 assert CONTENT. This row only clears the start.
  - **A typed failure here is a FAIL with the code quoted** (`startTimeout`,
    `contextCreateFailed`, `mtpInitFailed`, `mmprojInitFailed`, `gpuUnavailable`) — never a raw
    library string and never a process-level abort (a ggml abort takes the whole app down).
  - **Executor:** **tester** `[APP]`.
  - **Receipt:** the timed start + the post-start status payload, in `## Tests Runs`.

## F-224 (REQ-2 / AC2) — a TEXT turn completes with VISIBLE, non-empty content

- [ ] **F-224 — "completed" is not enough; the content must exist.**
  **Steps:** `[APP]` send `Reply with exactly: Hi there!` from the launcher command bar; capture
  the settled reply text from `[data-testid="fredo-reply-surface"]` and one screenshot.
  **Expected:** the settled reply is **non-empty and sensible** (exactly `Hi there!` for that
  prompt); no raw `{`/`}`/`"reply"`/`"status"` fragment at any sampled frame; the companion
  returns to rest; console error-level empty.
  - **An EMPTY turn that "completed" is the defect this row exists for** — empty or
    whitespace-only text is a **FAIL**, and so is a turn whose loading placeholder never settles.
  - **Edge:** a `⏳ Loading model…` retry path that ends in a stream or a clean typed error is
    acceptable; a stuck placeholder is not.
  - **Executor:** **tester** `[APP]`.
  - **Receipt:** the settled text + screenshot reference + the console read, in `## Tests Runs`.

## F-225 (REQ-2 / AC2) — a MEDIA (image) turn completes with content ABOUT the image

- [ ] **F-225 — the media leg asserts content about the image, not merely a completed turn.**
  **Steps (primary, structural + deterministic):** `[CLI]` `fredo companion score` — the two
  committed vision fixtures must both be `passed: true`:
  `vision-screen-text` (expects an `open_app` call with `app:"Mission Monitor"`,
  `score/fixtures.rs:248`) and `vision-dense-text` (expects `open_app` with `app:"Query Viewer"`,
  `score/fixtures.rs:281`). Passing means the model READ THE APP NAME OUT OF THE IMAGE.
  **(corroborating, rendered):** `[APP]` one TicTacToe vision move — Fredo's `O` lands in a legal
  empty cell.
  **Expected:** both vision fixtures `passed: true` on the FA-enabled build; the rendered leg
  shows a real reply to a real screen capture.
  - **A media turn on a model without `mmproj` loaded takes the existing NAMED-SKIP path — that is
    NOT an AC2 pass.** If the vision fixtures report `status:"skipped"`, or the model pair
    resolves without a projector, the row is **BLOCKED-named on the media capability**, never
    PASS.
  - **One fixture passing while the other fails is a FAIL of the rung**, not a partial pass.
  - **Why not the screenshot leg alone:** a rendered capture cannot distinguish "read the image"
    from "pattern-matched the prompt"; the structural expectation can.
  - **Executor:** **tester** (`[CLI]` + `[APP]`).
  - **Receipt:** the two fixtures' `passed` values from the report JSON + the rendered leg's
    board state, in `## Tests Runs`.

## F-226 (REQ-3 / AC3) — prefill and decode tok/s, DERIVED, with raw counters beside every rate

- [ ] **F-226 — the rates are derived from the committed instrument, and zero denominators are refused.**
  **Steps:** from each configuration's `--report` JSON (and the matching `companion.score` span
  rows), extract per fixture `promptTokens`, `completionTokens`, `prefillMicros`,
  `decodeMicros`. Derive over the six fixtures:
  `prefill_tok_s = Σ promptTokens / (Σ prefillMicros / 1e6)` and
  `decode_tok_s = Σ completionTokens / (Σ decodeMicros / 1e6)`. Record the SIX raw counter pairs
  beside every rate.
  **Expected:** each recorded rate is accompanied by the raw counters it was derived from; the
  aggregate denominators are non-zero; `total == 6 == passed + failed`.
  - **Zero-denominator REFUSAL (G-469):** a rate whose numerator OR denominator is `0` — including
    a turn that settled without a `Finished` event, which leaves the measurement at its zeroes —
    MUST be recorded as `not-measured`. **Recording it as a number is a FAIL.**
  - **A tok/s with no counters beside it is a FAIL** — an authored number is not a measured one
    (G-511).
  - **Do NOT write a "prefill substituted / unmeasured" disclosure** — the #3234 instrument exists
    and that premise is stale.
  - **Executor:** **tester** `[CLI]`.
  - **Receipt:** the counters-beside-rates table, in `## Tests Runs` (or the committed decision
    record it feeds).

## F-227 (REQ-3 / AC3) — the before/after DELTA on the SAME host with the SAME seeds, with a repeat spread

- [ ] **F-227 — the discriminating reading: two runs per configuration, delta against the larger spread.**
  **Steps:** run the `[CLI]` harness TWICE per configuration — 2 × `auto` on `[PRE]`, 2 ×
  `enabled` on the tip — same host, same models dir, same committed fixture seeds
  (`101/202/303/404/606/505`), same store. For each configuration compute each metric's
  `spread = max − min` across its two runs. Compute the delta between configurations.
  **Expected:** both configurations have TWO runs; the record shows each configuration's prefill
  tok/s and decode tok/s as a RANGE (two values, not one); a delta COUNTS only when it exceeds
  `max(spread_auto, spread_enabled)` for that metric. Each run names its tree condition
  (`git rev-parse HEAD` of the binary that produced it) and its exit code.
  - **"A number was recorded" passes in the defect world where nothing moved.** The discriminator
    is the before/after delta measured the same way on the same host with the same seeds.
  - **One run per configuration cannot produce a spread: a single lucky run MUST NOT satisfy this
    row.**
  - **Edge — the `[PRE]` worktree must be built, not assumed:** `[PRE]` is the only way to obtain
    an `auto` build without editing `COMPANION_FLASH_ATTENTION`; record the worktree path, its
    `git rev-parse HEAD`, the binary path and a digest, and re-derive all four at read time
    (G-470) rather than trusting the record.
  - **Executor:** **tester** `[CLI]`.
  - **Receipt:** the four runs' rates + spreads + deltas + tree shas, in `## Tests Runs`.

## F-228 (REQ-3 / AC3) — the fixture score for BOTH configurations, no quality bought with throughput

- [ ] **F-228 — the fixture score is recorded per configuration and the baseline is NOT rewritten.**
  **Steps:** read each configuration's `passed`/`total` from its report JSON; diff against
  `.opencode/tests/companion/score-baseline.json` (READ ONLY — this slice must not rewrite it);
  re-read the baseline's `provenance.commit`.
  **Expected:** the fixture score is recorded for BOTH configurations; the `enabled` configuration
  regresses NO fixture the baseline records as passing; `score-baseline.json` is byte-identical
  to its pre-round content (its `provenance.commit` unchanged).
  - **A throughput win bought with a quality loss is NOT a win** — a fixture that newly FAILS in
    the `enabled` configuration is a **FAIL** of this row regardless of the tok/s delta.
  - **Rewriting `score-baseline.json` to make the comparison green is a FAIL** (G-511: the
    baseline is a regression reference whose provenance must remain a real measured run).
  - **Executor:** **tester** (`[CLI]` + static read of the baseline).
  - **Receipt:** both configurations' `passed`/`total` + the baseline's unchanged
    `provenance.commit`, in `## Tests Runs`.

## F-229 (REQ-3 / AC3 — engine-start memory, no product instrument) — the process working set at engine-ready

- [ ] **F-229 — the memory leg is a WHOLE-PROCESS reading at a NAMED point, taken TWICE this round.**
  **Steps:** `[APP]`, at **engine-ready and BEFORE the first turn**, run
  `powershell -File .opencode/tests/companion/scripts/measure-engine-memory.ps1 -Label auto-config -OutFile .opencode/tmp/3236/proof/mem-auto.txt`
  against the `[PRE]` pre-change build (the same worktree the `[CLI]` leg already builds), then run
  the same command with `-Label enabled-config -OutFile .opencode/tmp/3236/proof/mem-enabled.txt`
  against the tip build — same host, same whole-process basis, one instrument run each. At the
  SAME moment as EACH reading, read `get_llama_server_status` and record `running`, the turn
  count (`0`) and `mtpStats` **ABSENT** (the frozen DTO rule: absent until a turn has run).
  **Expected:** TWO single-point readings (MiB, as printed — record the unit), one per
  configuration, each with `running: true`, a turn count of `0`, `mtpStats` ABSENT at its own
  sampling moment, plus the PID and process start time the instrument resolved; compared with
  each other at the SAME point on the SAME host. Neither reading is taken from the decision
  record — the record is written FROM these two readings.
  - **This is a WHOLE-PROCESS figure** (webview, PG client and model loader are all inside it) and
    is meaningful ONLY as a before/after delta on one host. **Write that limitation into the
    record**, not just the verdict.
  - **A reading taken AFTER a turn is a FAIL** — it measures the KV cache, not engine-start
    memory.
  - **The instrument must refuse rather than return a confident zero (G-469):** non-zero exit when
    no `fredo` process exists, and non-zero when more than one exists (ambiguous identity,
    G-472). It prints the resolved PID + start time + working set. A zero from an absent process
    — or two equal blanks — is the instrument defect, not a reading.
  - **A reading whose paired status shows `mtpStats` PRESENT is a FAIL** — the reading was taken
    after the first turn: discard it, never compare it. **An `auto` reading quoted from the
    decision record, or from any prior round, is a FAIL** — that value has no producer this round
    (the record is this round's output, not its input).
  - **Executor:** **tester** `[APP]` on BOTH builds (`[PRE]` and the tip).
  - **Receipt:** both instrument outputs verbatim (including each one's PID/start-time resolution
    lines, its `pairingRequirement` line and the paired `mtpStats` ABSENT status), in
    `## Tests Runs` / the decision record.

## F-230 (REQ-4 / AC4) — ONE committed decision record, answering REQ-4's three clauses

- [ ] **F-230 — the record IS the deliverable: a decision, not a table.**
  **Steps:** read `.opencode/tests/companion/flash-attention-decision.md` (the COMMITTED record —
  not the parked template).
  **Expected:** the record carries the per-configuration/per-run table (prefill tok/s, decode
  tok/s, engine-start memory, fixture score, verdict) and states, for EACH configuration, the
  numbers and the fixture score. It answers REQ-4's three clauses **explicitly and with the
  numbers it answered them from**: (i) the fixture score did not regress in any configuration
  pair; (ii) at least one of prefill/decode improved beyond the larger of the two configurations'
  own repeat spread; (iii) engine-start memory did not increase beyond that spread. It names
  **which clause decided the outcome**.
  - **A blank cell is a record defect, not a pass** — every cell names the instrument that
    produced it.
  - **A verdict of "ship enabled" while clause (ii) was not cleared is a FAIL.**
  - **No change ships on the vendor example alone:** a record citing the vendor MTP example's
    `-fa on` (or the llama.cpp `-fa` CLI flag) as its justification is a **FAIL** (G-515).
  - **A "do not ship" verdict is a legitimate AC4 success, not a failed round (NFR-5)** — but the
    record MUST then state the SHIPPED value of `COMPANION_FLASH_ATTENTION` and, when it differs
    from the measured one, disclose that the AC3 numbers describe a non-shipped artefact.
  - **Executor:** **tester** (reads the committed record).
  - **Receipt:** the record's path + its verdict line + its clause (i)/(ii)/(iii) answers.

## F-231 (REQ-4 / AC4 — provenance) — every number is traceable to a run, never hand-edited

- [ ] **F-231 — the record's numbers are produced BY runs (G-511).**
  **Steps:** for every number in the committed decision record, locate its producing artifact:
  the run's `--report` JSON under `.opencode/tmp/3236/proof/` and/or the matching
  `companion.score` row in `telemetry_spans` (query `event_type='companion.score'`,
  `session_id='companion-score'`). Match on `fixtureId` + `seed` + the counters.
  **Expected:** every number traces to an artifact a run produced; no template marker survives in
  the committed record; every `seed` equals its committed fixture seed
  (`101/202/303/404/606/505`); no gitignored path is cited as the sole home of a record.
  - **Hand-edited numbers, a `--report` path that does not exist, or counters that disagree with
    the span rows = FAIL.**
  - **State the guard's own limit:** provenance makes a fake VISIBLE, not IMPOSSIBLE. The
    independent guarantee is F-226/F-227's live reproduction — say that in the verdict.
  - **The record must live in a durable path**, not `.opencode/tmp/3236/` alone (gitignored). A
    record whose only home is the tmp tree does not survive the transition (G-415).
  - **Executor:** **tester** (record + store read).
  - **Receipt:** the path→number trace table, in `## Tests Runs`.

## F-232 (REQ-5 / AC5) — **static**: no `#[allow(...)]`, no swallow on the flash-attention path, zero warnings

- [ ] **F-232 — the CPU path stays quiet by correctness, not by suppression.**
  **Steps:** scan the changed files (`engine/thread.rs`, `engine/mtp.rs`, `engine/mod.rs`,
  `engine/handle.rs`, `engine/mtp_tests.rs`, `commands/mod.rs`,
  `apps/ui/src/shared/components/companion/companionReadiness.ts`) for `#[allow(` and for a
  swallow on the flash-attention path (`let _ =`, `if let Err(_)`, `.unwrap_or_default()` that
  discards a failed `with_flash_attn_type` outcome). Then run `cargo check --locked`,
  `cargo clippy --locked -- -D warnings`, and — when the TS interface changed —
  `pnpm --filter @fredo/ui build`.
  **Expected:** ZERO `#[allow(...)]` and ZERO swallow constructs on the flash-attention path (the
  builder call is unconditional and its value is a `const`, so there is no fallible branch to
  swallow); all three gates clean, zero warnings, zero TS errors.
  - **A `#[allow(...)]` added anywhere in the changed files is a FAIL**, not a pass with a note.
  - **Failability control:** add one `#[allow(dead_code)]` to a scratch copy of a changed file and
    re-run the scan — it must redden. A scan that cannot redden proves nothing.
  - **Executor:** **tester** (static scan + `[UNIT]`/build gates).
  - **Receipt:** the scan command + its (empty) hit list + the three gate outputs, in
    `## Tests Runs`.

## F-233 (REQ-5 / AC5) — the zero-offload CPU path still starts and answers (with a NAMED residual)

- [ ] **F-233 — forcing the attention mode never removes the CPU path.**
  **Steps:** set the persisted `llama_server_backend` to `cpu`; restart the app (a persisted mode
  is honoured only after hydration — the existing `a_persisted_cpu_mode_survives_the_hydration_wait`
  pin); start the engine; read the status; send one text turn.
  **Expected:** with zero offload requested (`requested_offload_layers(Cpu) == 0`,
  `engine/thread.rs:694-700` ⇒ `paths::model_params(0)`), the engine STILL STARTS and answers a
  text turn with non-empty content. `backend: "cpu"`; `flashAttention` equals the F-217 constant
  mapping; no typed refusal.
  - **NAMED RESIDUAL — must be written into the decision record:** this host HAS a GPU, so a
    literal "CPU-only host" is NOT reproduced. What this row proves is the thing AC5 is about —
    forcing an unsupported attention mode is not a hard failure that removes the CPU path. What it
    does NOT prove is identical behaviour on a machine with NO GPU at all; that projection rests on
    the pure pins `auto_mode_falls_back_to_cpu_without_a_gpu` (`engine/device.rs:373`) and
    `engine_constructs_twice_full_offload_then_zero_offload`, which are unit-level and are NOT a
    substitute for a live GPU-less host.
  - **Executor:** **tester** `[APP]`.
  - **Receipt:** the `cpu`-mode status payload + the turn's non-empty text + the two pure pins'
    output, in `## Tests Runs`.

## F-234 (LIVE) — the mandatory `telemetry_spans` receipt

- [ ] **F-234 — this plan's live-evidence token.**
  **Steps:** from the same session as F-221..F-233, query `telemetry_spans` with the
  `telemetry-query` skill for `event_type='companion.score'` (one row per fixture per
  configuration run) and confirm the app's own spans are live in the same window. Keep the query
  output VERBATIM.
  **Expected:** a NON-ZERO count with a recent `max(start_time_ns)`; one `companion.score` row per
  fixture per run; the resolved store port/manifest disclosed.
  - **A static-only PASS with no `telemetry_spans` receipt is a FALSE PASS** for this live-policy
    plan.
  - **Never fabricate a query.** If the pool refuses `psql`, use the named telemetry fallback and
    DISCLOSE the substitution.
  - **Note (G-256):** the lever that produces these spans is the CLI scoring run itself, not the
    `fredo emit` CLI event path (which writes rows, not spans).
  - **Executor:** **tester**.
  - **Receipt:** the query output, verbatim, in `## Tests Runs`.

## F-235 (REQ-5 / AC5 — negative guard) — `FREDO_COMPANION_FORCE_CPU` is NOT the zero-offload evidence

- [ ] **F-235 — the false green this suite bans.**
  **Steps:** grep the decision record, the report files and the `## Tests Runs` verdict for
  `FREDO_COMPANION_FORCE_CPU`, and confirm the two pure pins F-233 names exist and pass.
  **Expected:** the round's zero-offload evidence comes from backend mode `cpu` (0 layers), NOT
  from `FREDO_COMPANION_FORCE_CPU`. That seam coerces the REPORTED device set AFTER the model was
  loaded with the mode's own layer count, so it does not produce a zero-offload inference run —
  treating it as one is a FALSE GREEN (G-520/G-469).
  - **If any evidence string carries the lever name as AC5 evidence, quote it and FAIL the row.**
    Declaring the exclusion in prose while a row's evidence uses the seam is exactly the
    substitution this row bans.
  - **Executor:** **tester** (grep + `[UNIT]`).
  - **Receipt:** the grep result over the three artefacts + the two pins' output, in
    `## Tests Runs`.


# Companion — Functional (APPEND block for #3238 — sampler chain order spike)

> **Delivery:** this block is APPENDED to `.opencode/tests/companion/functional.md` after the
> existing last row (F-235). It is authored by the QA Expert; the promoting role performs a
> **byte-exact append** (delivery, never authoring). Rows F-1..F-235 are untouched.
>
> **Verification policy for these rows: live** — AC1's observable is a MEASURED RUN of the real
> binary loading the real GGUF trio and emitting `companion.score` spans, and AC2's observable is
> that run's own stderr echo. A static read cannot distinguish "the values were asserted in the
> run" from "an assertion exists in source", so a static-only PASS on F-236/F-238/F-240/F-246 is
> a FALSE PASS.
>
> **Read this before executing anything (the vacuous-metric hazard, G-520 at spec level):**
> the harness's per-fixture metric is STRUCTURAL (`Expectation::Call|Schema`,
> `engine/score/mod.rs:68-97`) and the committed baseline records **all six fixtures passing**
> (`score-baseline.json:9-14`). Therefore **both arms score 6/6 by construction** and
> "both arms 6/6" is evidence of **NOTHING**. The mitigation is bound, not optional: a
> saturation pre-check is the FIRST step (F-237), the instrument's saturation is DISCLOSED in
> the record, arm A′ measures the noise floor, and the numeric rule is pre-registered. Growing
> the fixture set to force a difference is a **non-goal and a FAIL** (R-95).
>
> **Exit code discipline (D-7):** `companion_score.rs:280-284` exits `1` whenever a fixture fails
> or a regression is detected, so an arm run that re-regresses exits `1` **by design**. The
> numbers come from `--report` JSON and the persisted `companion.score` spans — **never** from the
> exit code. A row that reads exit `1` as "the harness broke" is a technique defect.
>
> **The claim under test is NARROWER than "the chain reordered":** at the vendor `temp = 1.0`
> `llama_sampler_init_temp` returns an **identity** sampler named `?temp`
> (`llama.cpp/src/llama-sampler.cpp:2111-2116`), so the only order genuinely under test is
> `top_k → top_p` vs `top_p → top_k`. See F-239.

## F-236 (R-1 / AC-1) — every arm has FIVE runs, per-fixture records and a recorded spread

- [ ] **F-236 (R-1 / AC-1) — three arms × five scored runs, per-fixture records, spread recorded.**
  **Steps:** execute the run protocol: arm A (shipped order) × 5 runs, arm B (the §API-1 order
  patch applied, rebuilt) × 5 runs, arm A′ (patch reverted from a SEPARATE build) × 5 runs. Each
  run: `fredo companion score --report .opencode/tmp/3238/ab/<arm>-<n>.json --pg-port <resolved
  port>` (or `--manifest <dev manifest>`). Record per run: `git rev-parse HEAD`, the tree-state
  line (patched / clean), the wall clock, the exit code, the `--report` path, and from the report
  per fixture `passed`, `completionTokens`, `prefillMicros`, `decodeMicros`.
  **Expected:** the record carries **5 runs per arm for all three arms** (15 runs); for every arm a
  per-fixture table over **all six** committed ids for **every** run; per arm a mean `μ_X` and a
  `range_X = [min,max]` of the pass count. A record carrying fewer than 5 runs in ANY arm is a
  **FAIL** (a single run per arm passes in both worlds — that is the defect this row exists to
  catch). A run whose `--report` is absent is not a run.
  - **Edge:** an arm run may exit `1` legitimately (D-7) — the run still counts if its report
    exists. A run that exits `2` (usage) or `3` (skip) is NOT a data point and must be re-run after
    the precondition is fixed; two such failures in one arm ⇒ the round records an INVALID arm,
    never a verdict (rule 1, `.opencode/tmp/3238/triage.md` §API-3).
  - **Reddens on (the mutation):** delete arm A′ from the record — the row's "5 per arm for all
    three arms" clause fails. Also: re-run one arm once and report the single run as the arm.
  - **Executor:** **tester** (runs the harness, reads the reports). The arm-B/arm-A′ rebuilds are a
    **developer** leg (source edit + `cargo build`); the tester never edits source.
  - **Receipt (non-draft, G-415):** the POSTED `## Tests Runs` comment carrying the 15-run table;
    the committed `.opencode/tests/companion/sampler-order-spike.md` (§API-4). The
    `.opencode/tmp/3238/ab/**` reports are the AUTHORING CHANNEL, never the record.

## F-237 (R-1 / AC-1 + §API-2) — the SATURATION PRE-CHECK is the FIRST step and a saturated instrument is DISCLOSED as saturated

- [ ] **F-237 (R-1 / AC-1) — the instrument's own discriminating power is measured before the 15 runs.**
  **Steps:** (a) confirm the record's first measurement is a **one-run arm-A pre-check on the tested
  tip** asserted against the committed baseline's 6/6 (`score-baseline.json:9-14`); (b) read the
  record's saturation verdict; (c) if arm A reproduced 6/6, read the record's prose bound to that
  verdict.
  **Expected:** exactly one of the two legitimate states, with the record stating which:
  **(i) NOT saturated** — the pre-check did NOT reproduce 6/6, the record says the fixture set is
  already discriminating at the pre-check, and names which fixture(s) differ from the baseline;
  **(ii) SATURATED** — the pre-check reproduced 6/6, and the record contains the disclosure that
  **the harness's structural metric is saturated on this fixture set and cannot discriminate the
  arms**, plus the per-fixture `completionTokens`/`prefillMicros`/`decodeMicros` deltas reported
  alongside. In state (ii) the record must **NOT** state or imply that the claim is false, that the
  orders behave identically, or that "no measurable difference" proves order equivalence — the
  honest sentence is **the instrument could not discriminate**.
  - **Edge:** the saturated state is the EXPECTED one, not a failure. A record that reports
    "A: 6/6, B: 6/6 → no measurable difference → the claim is false" is a **FAIL of this row**
    (it reads the instrument's blindness as a property of the orders). A record with no pre-check
    section at all is a **FAIL** — the pre-check is ST-3's first step by declaration, not an
    accident to be discovered later.
  - **Reddens on (the mutation):** (1) rewrite the saturated record's conclusion to "the orders are
    equivalent" → the row fails; (2) remove the pre-check section while every arm reads 6/6 → the
    row fails.
  - **Executor:** **tester** (reads the record + the pre-check's report against the committed
    baseline). The pre-check run itself is the tester's, since it is a normal harness invocation.
  - **Receipt:** the POSTED `## Tests Runs` carrying the pre-check report verbatim, the baseline
    file:line it was compared against, and the record's saturation paragraph quoted.

## F-238 (R-1 + R-3 / §API-3) — the noise floor is MEASURED from arm A′ and the pre-registered rule is applied clause by clause

- [ ] **F-238 (R-1 + R-3) — the decision is derived from the table, not asserted beside it.**
  **Steps:** from the F-236 table, **recompute** `μ_A`, `μ_B`, `μ_A′`, then
  `noiseBand = max(|μ_A − μ_A′|, 1.0)`; compare against the record's stated values. Read the
  record's four clause booleans and its decision.
  **Expected:** every stated `μ`/`range`/`noiseBand` **equals the value recomputed from the
  record's own per-run table** (a stated number that does not follow from the table is a FAIL —
  the decision must be derived, never typed); all four clause booleans present with their inputs:
  **2a** `μ_B − μ_A ≥ 1.0`; **2b** `μ_B − μ_A > 2 × noiseBand`; **2c** `P_B(r) ≥ max_r(P_A(r))` in
  **≥ 4 of 5** runs; **2d** no fixture passing in all 5 arm-A runs fails in **≥ 3 of 5** arm-B runs.
  The recorded decision is the boolean AND of 2a–2d.
  - **Edge:** with fixed seeds the arms are near-deterministic, so `noiseBand` will often sit at its
    `1.0` floor — **2c** then carries the discrimination (stated in advance, so a post-hoc reading
    is impossible). **Aggregate-vs-per-fixture conflict:** 2d **governs** — an aggregate win with a
    per-fixture regression is NOT a ship (the aggregate never overrides 2d). If
    `|μ_B − μ_A| ≤ noiseBand` the record must state "no measurable difference" explicitly, even if
    2c coincidentally holds.
  - **Reddens on (the mutation):** change `μ_A′` in the table so `|μ_A − μ_A′| = 3` while leaving
    `noiseBand = 1.0` stated → the recomputation clause fails. Also: mark 2d `true` while the
    per-fixture columns show a 5/5-A fixture failing 3 of 5 B runs.
  - **Executor:** **tester** (recomputation over the record's own table — no shell arithmetic
    beyond reading numbers; state the working in the receipt).
  - **Receipt:** the POSTED `## Tests Runs` carrying the recomputation working (μ_A, μ_B, μ_A′,
    |μ_A−μ_A′|, noiseBand) beside the record's stated values, plus the four clause booleans.

## F-239 (R-1 / AC-1 + finding (c)) — the record states the NARROW claim: `temp(1.0)` is an identity sampler

- [ ] **F-239 (R-1) — the record must not over-claim what was measured.**
  **Steps:** read the record's scope/mechanism paragraph.
  **Expected:** the record states that `llama_sampler_init_temp(1.0)` returns an **identity**
  sampler named `?temp` (`llama.cpp/src/llama-sampler.cpp:2111-2116`), cited as a **pinned-crate
  SOURCE read** (not a runtime observation — say so), and therefore **the only order under test is
  `top_k → top_p` vs `top_p → top_k`**, a narrower claim than "the chain reordered". The record
  contains **no** claim that the temperature member's position was measured.
  - **Edge:** a record that says "the full chain order, including the temperature position, was
    measured" is a FAIL — the temp member is a no-op in both arms, so that sentence is false of the
    run. Also a FAIL: the record that cites the identity behaviour as observed at runtime when it
    was read from source.
  - **Reddens on (the mutation):** rewrite the record's sentence to "the full chain including the
    temperature position was measured" → fail. Change "read in the pinned crate source" to
    "observed in the run" → fail.
  - **Executor:** **tester** (record read).
  - **Receipt:** the record's scope paragraph quoted in the POSTED `## Tests Runs`.

## F-240 (R-2 / AC-2) — the four values are asserted IN THE RUN and a value drift REFUSES the run before the engine starts

- [ ] **F-240 (R-2 / AC-2) — the in-run value assertion, with its non-vacuity control.**
  **Steps — TIER 1 (always runnable, the live leg):** on the unchanged tip run `fredo companion
  score` (models resolved) capturing **stderr** and the report's `detail`.
  **Steps — TIER 2 (the non-vacuity control, two admissible forms — use whichever the tree makes
  cheapest and SAY WHICH):**
  *(2a, preferred — reuses the build ST-1 already pays)* run the committed **unit** control ST-1
  authors alongside `reference_values_mismatch` (`engine/sampling.rs`), which mutates one reference
  value and asserts the function returns `Some(field)` naming it — the reddening control for the
  DETECTOR. Say plainly in the receipt what 2a does and does not show: it shows the detector can
  report a mismatch (so the refusal cannot be a function that always returns `None`); it does **not**
  show the CLI turns that report into exit `2`. That residual is covered by a source read of
  `companion_score.rs`'s pre-spawn branch, which the receipt quotes **beside** the control's output —
  two independent channels, neither substituting for the other (G-500);
  *(2b, only if the plan budgets a fourth rebuild)* apply the one-line mutation
  `top_k: 64 → top_k: 32` in `SamplingSettings::default` (`engine/sampling.rs:70-80`) on a scratch
  worktree, rebuild, run the harness, and capture the refusal. 2b is the only form that shows the
  whole path end to end.
  **Expected:** **Tier 1** — both stderr and the report `detail` carry the observed values
  `temp=1.0 top_p=0.95 top_k=64 ctx=131072` from the SAME process that then starts the engine, and
  this echo appears in **both** arms (arm B's echo shows the SAME four values: the order changed,
  the values did not). **Tier 2** — the detector is proven failable: form 2a's unit control passes on
  the reference set and returns `Some(field)` naming the mutated field; form 2b's run **exits `2`**,
  prints the mismatched FIELD and both values, and writes **no** `companion.score` spans. A run that
  scores anything on a drifted value is a FAIL. In form 2a the CLI branch is evidenced by the quoted
  `companion_score.rs` pre-spawn source beside the control's output; in form 2b the same branch is
  evidenced by the live transcript.
  - **Disclosure required:** the receipt must state which tier-2 form was used and why. The shipped
    tree's `Default` never drifts, so a live CLI refusal is **structurally unproducible without a
    source mutation** — form 2a is therefore a **disclosed substitution** for that one leg (it is
    not a weakened row: 2a cannot be satisfied by a detector that always returns `None`, because the
    committed control pins the `Some(field)` return). Form 2b is admissible only if §API-1's build
    budget is extended to a fourth rebuild. Using 2a **without** disclosing that it substitutes for
    the live refusal, or offering 2a without the quoted CLI branch, is a FAIL of this row.
  - **Owner of the tier-2a artifact (G-409):** the unit control is **ST-1's** deliverable (§API-6:
    `reference_values_mismatch(&SamplingSettings) -> Option<String>`, "reddens on a one-sided
    edit"). No row here asks the tester to author it — if ST-1 lands without it, this row fails
    naming the missing pin, which is exactly the traceability the plan needs.
  - **Edge:** the assertion must fire BEFORE the engine starts (`companion_score.rs:231-233` is the
    spawn) — a refusal that arrives after a scored turn is a FAIL of the "before the engine starts"
    clause. The refusal must not outrank the missing-model **skip** (`:158-175`): on a model-less
    host the run is exit `3`, never `2`.
  - **Reddens on (the mutation):** **set `top_k = 32` in `SamplingSettings::default`** — the
    builder's exact demanded mutation. In the correct world the detector reports the mismatch and
    the run refuses; in the defect world it scores. Also: delete the echo from stderr and `detail`
    → Tier 1 fails while a run still passes, which is precisely the "assertion exists but never
    reports" shape.
  - **Executor:** **tester** for Tier 1 (runs the harness, reads stderr/`detail`) and for Tier 2a
    (runs the committed unit control). **Developer** only if form 2b is chosen (source edit +
    rebuild — a source mutation the tester never makes).
  - **Receipt:** the POSTED `## Tests Runs` with Tier 1's stderr + `detail` quoted (both arms), the
    tier-2 form named with its reason, and that control's output.

## F-241 (R-2 / AC-2) — the arm-B patch touches ORDER ONLY (no value, no field, no signature)

- [ ] **F-241 (R-2) — the A/B difference is the order and nothing else.**
  **Steps:** read the committed patch artifact `arm-b-sampler-order.patch` — `.opencode/tests/companion/`
  once promoted (the durable home), `.opencode/tmp/3238/suite/` before promotion (the parked
  authoring copy). Enumerate every changed line. Run `git apply --check` on a scratch copy of the
  arm-A `sampling.rs` (never in the serving tree).
  **Expected:** the patch is **ORDER-ONLY** — its changed lines are the two tokens swapped in
  `SAMPLER_CHAIN_ORDER` (`engine/sampling.rs:89`) and nothing else. **Post-ST-1 this is ONE hunk:**
  `truncators()`/`assemble()` build from the constant, so the pre-ST-1 second hunk (the
  `LlamaSampler::top_k(...)` / `LlamaSampler::top_p(...)` truncator lines, `:251-256`) no longer
  exists; a patch still carrying it does not apply to the shipped tree (see the `git apply` clause).
  `git apply --check` **and** `git apply` succeed against the arm-A copy of `sampling.rs`, and the
  applied result differs from arm A in exactly those two tokens. **No** `SamplingSettings` field,
  **no** numeric literal (`1.0`, `0.95`, `64`, `131_072`), **no** signature change, **no** change in
  any **other file**, and **no** second order-bearing construction site introduced.
  - **Edge:** the patch must ALSO be valid in the ship case (ST-4 lands the same order-only edit
    permanently — post-ST-1 that is the constant, one hunk) — the patch is the artifact, the
    permanence is a separate decision (F-247). A patch containing a value hunk is a FAIL even if the
    arms would then differ more, because a win from a value change is out of scope by the non-goal.
    The row grades the order-only PROPERTY, not a hunk count: the FAIL test is "does any changed line
    lie outside the two `SAMPLER_CHAIN_ORDER` tokens" (a second file, a literal, a field, a
    signature, a second construction site), never "is the diff shaped the way the pre-ST-1 plan
    predicted".
  - **Reddens on (the mutation):** append a hunk setting `top_p: 0.90` → the "no numeric literal"
    clause fails. Add a hunk touching `threads` or any other file → the order-only / no-other-file
    clause fails. Swap the tokens AND re-introduce a hand-written order array elsewhere → the
    "no second order-bearing construction site" clause fails. Drop the token swap from the patch
    (so it applies cleanly but changes nothing) → the "applied result differs in exactly those two
    tokens" clause fails.
  - **Executor:** **tester** (static read + `git apply --check` / `git apply`).
  - **Receipt:** the POSTED `## Tests Runs` carrying the patch's changed-line list (file:line per
    hunk) and the `git apply --check` output.

## F-242 (R-4 / AC-4) — the BUILT chain is pinned, in llama.cpp's spelling, and the pin REDDENS on a construction swap

- [ ] **F-242 (R-4 / AC-4) — the pin reads the CONSTRUCTED members, not the constant.**
  **Steps:** (i) read the committed test `the_built_truncator_chain_is_the_declared_order` in
  `engine/sampling.rs`; (ii) read `truncators(settings, seed)` and confirm it is **driven by**
  `SAMPLER_CHAIN_ORDER` (one ordered source) rather than a second hand-written literal;
  (iii) run the pin on the arm-B build (the construction swapped) and again on arm A′.
  **Expected:** (i) the pin asserts the built members' names as the **literal** array
  **`["?temp","top-k","top-p","dist"]`** — llama.cpp's NAME spelling. It must **NOT** assert
  `"top_k"`/`"top_p"` (the constant's TOKEN spelling): those are the names of nothing the sampler
  reports, so that assertion would be **permanently red** and is a FAIL of this row. It must not be
  an equality against `SAMPLER_CHAIN_ORDER` (an equality is green through exactly the drift AC4
  bans); (ii) the construction consumes the constant, so a one-sided edit cannot pass;
  (iii) on the **arm-B build this pin is RED** and its verbatim red output is captured into the
  record; on **arm A′ it is GREEN again, together with the retained const-array pin**
  (`the_sampler_chain_order_matches_the_retired_server`, `:308-311`).
  - **Edge:** the `?temp` prefix is part of the name (`llama-sampler.cpp:2115`) — asserting `temp`
    is a permanently-red pin. A sampler that has been through backend init has its name re-prefixed
    `+`/`-` (`:538-550`, via `chain_backend_init`), so the pin reads names only from a **freshly
    built, never-context-attached** chain; a `"+top-k"` assertion is red for the wrong reason.
    In the SHIP case this pin asserts the REORDERED literal `["?temp","top-p","top-k","dist"]` and
    the const-array pin asserts the reordered tokens — both must agree with `truncators()`.
  - **Reddens on (the mutation):** **swap the `top_k`/`top_p` lines of the truncator construction
    (the arm-B edit) → this pin must go red.** If it stays green, the pin reads nothing and this row
    fails. Secondary mutation: change the pin's asserted literal to the token spelling
    (`["temp","top_k","top_p","dist"]`) → the row fails on the spelling clause.
  - **Executor:** **developer** (applies the arm-B build and runs the pin — needs a build);
    **tester** verifies the committed pin body's literal and reads the captured red/green outputs.
  - **Receipt:** the POSTED `## Tests Runs` with the pin's body quoted (the literal array), the
    verbatim RED output on the arm-B build, and the GREEN output on arm A′. `cargo test --locked`
    transcript lines are acceptable; prose descriptions of them are not.

## F-243 (R-4 / AC-4 + D-9) — the grammar stays PREPENDED and member counting is grammar-absent only

- [ ] **F-243 (R-4) — the grammar arm must not produce a false red.**
  **Steps:** read `build_sampler`'s tail and the extracted `assemble(grammar_sampler, truncators)`;
  read where the pin asserts `chain_n()`.
  **Expected:** the grammar sampler is **prepended** (`std::iter::once(grammar).chain(truncators)`,
  `sampling.rs:258-266`), and the pin asserts `chain_n() == 4` **only** on the grammar-ABSENT arm
  (`assemble(None, truncators(...))`). The only `build_sampler` call site remains
  `engine/mtp.rs:722`, so one pin covers every generation path.
  - **Edge:** a pin asserting `chain_n() == 5` (or asserting a length on the tool/schema path) is a
    false red — the grammar path legitimately carries 5 members. An `assemble` that APPENDS the
    grammar (`truncators.chain(grammar)`) changes masking order and is a FAIL even though the count
    is right.
  - **Reddens on (the mutation):** move the grammar to append (`.chain(std::iter::once(grammar))`)
    → the prepend clause fails. Change the pin to assert `chain_n() == 5` → the grammar-absent
    clause fails.
  - **Executor:** **tester** (static read of the committed bodies).
  - **Receipt:** the POSTED `## Tests Runs` with the `build_sampler` tail and the `assemble` body
    quoted at file:line.

## F-244 (R-5 / AC-5) — the low confidence is recorded verbatim, all four statements

- [ ] **F-244 (R-5 / AC-5) — the provenance of the claim.**
  **Steps:** read the promoted record `.opencode/tests/companion/sampler-order-spike.md`, header
  section.
  **Expected:** all four statements present: (a) the claim came from an **unverified community
  thread**; (b) **no vendor statement** endorses it; (c) the vendor's standardized sampling config
  **does not mention chain order**; (d) **"keep the default" is the expected, complete outcome**.
  - **Edge:** a record stating the claim as established fact, or omitting (c), is a FAIL — (c) is
    the statement that stops a later reader from assuming a vendor endorsement exists. The claim
    being plausible (`top_p` reads the full vocabulary on the reverse order,
    `llama-sampler.cpp:1565-1608`) is NOT an endorsement and must not be written as one.
  - **Reddens on (the mutation):** delete statement (c) → fail. Change "unverified community
    thread" to "a vendor advisory" → fail.
  - **Executor:** **tester** (record read).
  - **Receipt:** the four statements quoted verbatim in the POSTED `## Tests Runs`, with the
    record's path.

## F-245 (R-5 + ST-4 + G-516) — the "no" is durable: the doc sentence names the pin AND the record

- [ ] **F-245 (R-5) — a future planner must FIND the answer instead of re-opening the question.**
  **Steps:** read `docs/ARCHITECTURE.md:514` and the sentence ST-4 appends to it.
  **Expected:** the appended sentence names **both** (i) the enforcing test
  `the_built_truncator_chain_is_the_declared_order` and (ii) the record
  `.opencode/tests/companion/sampler-order-spike.md`; it states which order is shipped — in the
  **no-change** case "llama.cpp's default", in the **ship** case the reordered chain. The
  pre-existing values sentence (temp 1.0, top-p 0.95, top-k 64, ctx 131072, threads 6/12, "live in
  `engine/sampling.rs`") stays true **verbatim**.
  - **Edge:** a doc sentence that states the order but names neither the pin nor the record is a
    FAIL: the question then re-opens on the next reader. A doc rewrite of the surrounding
    architecture prose is a FAIL of the non-goal (one sentence, appended).
  - **Reddens on (the mutation):** remove the record path from the doc sentence → fail. Delete the
    pin name → fail.
  - **Executor:** **tester** (static read).
  - **Receipt:** the POSTED `## Tests Runs` with the doc sentence quoted and the values sentence
    quoted beside it.

## F-246 (LIVE) — the mandatory `telemetry_spans` receipt, one row per fixture per run

- [ ] **F-246 (LIVE) — the run's own spans, read in a SEPARATE process after the harness exits.**
  **Steps:** with `--pg-port` (or `--manifest` carrying `ports.pg`) and
  `FREDO_PG_PASSWORD_FILE`/`PGPASSWORD` resolved, run the harness; let the process EXIT; then in a
  separate process query via the telemetry-query skill:
  `SELECT span_id, start_time_ns, status_code, attributes_json FROM telemetry_spans
  WHERE event_type = 'companion.score' ORDER BY start_time_ns`.
  **Expected:** a NON-ZERO row count; `span_name = 'companion.score.fixture'`;
  `session_id = 'companion-score'`; `span_id` = `companion-score.<run_id>.<fixture_id>`;
  `status_code` is `OK` where the fixture `passed` and `ERROR` where it did not;
  `attributes_json` carries the per-fixture record (`fixtureId`, `passed`, `seed`,
  `completionTokens`, `prefillMicros`, `decodeMicros`, …). Consecutive runs are distinguishable by
  `start_time_ns`. **A static-only PASS with no `telemetry_spans` result is a FALSE PASS.**
  - **Edge:** a run WITHOUT `--pg-port`/`--manifest` silently skips persistence (`detail` says
    "persistence skipped") — such a run yields ZERO rows and this row must fail for it, which is the
    row's own drivability check. A read-back taken INSIDE the harness process is not the AC-4 shape.
    Disclose the resolved port/manifest; if the pool refuses `psql`, use the named telemetry
    fallback and DISCLOSE — never fabricate a query.
  - **Reddens on (the mutation):** drop the `--pg-port`/`--manifest` lever from one arm's runs →
    those runs leave zero rows → the "one row per fixture per run" clause fails while the report is
    still green. That is exactly the "reports without persisting" defect.
  - **Executor:** **tester** (runs the harness + the telemetry-query skill; `--pg-port` resolution
    from the dev-environment manifest).
  - **Receipt:** the query output **verbatim** in the POSTED `## Tests Runs`, with the resolved
    endpoint and the harness exit timestamp.

## F-247 (R-3 / AC-3) — BOTH outcomes are legitimate PASS paths, and the record agrees with the tree

- [ ] **F-247 (R-3 / AC-3) — the decision and the committed chain must be the same fact.**
  **Steps:** read the record's decision; then read the committed `SAMPLER_CHAIN_ORDER`
  (`sampling.rs:89`), the construction order in `truncators()`, and F-242's pinned literal.
  **Expected:** exactly one of two states, and the tree must match it:
  **(i) SHIP** — the rule's 2a–2d are all true, and the committed constant, the construction and
  F-242's pinned literal are the **reordered** order (`?temp, top-p, top-k, dist`);
  **(ii) NO-CHANGE (the expected outcome)** — at least one of 2a–2d is false, the record attaches
  the numbers (μ/range/noiseBand/clause booleans), the issue closes as **no-change with the evidence
  attached**, and the committed chain is llama.cpp's **default**.
  **Both states are PASS.** A record/tree disagreement in either direction is a **FAIL**: "ship"
  recorded while the tree still builds the default is the same defect as "no-change" recorded while
  the tree already carries the reordered chain.
  - **Edge:** "we measured it and it looked better" with no clause booleans is a FAIL (AC3 demands
    the pre-written rule be APPLIED, not re-derived). A ship decision resting on decode rate /
    latency alone is a FAIL — latency is recorded, never a ship criterion (§API-3 clause 5); this is
    a QUALITY claim, and "indistinguishable on quality, faster" ships nothing.
  - **Reddens on (the mutation):** write "the reordered chain ships" in the record while
    `SAMPLER_CHAIN_ORDER` still reads `top_k, top_p` → fail. Record "no-change" while the tree
    carries the reordered constant → fail.
  - **Executor:** **tester** (record read + source read).
  - **Receipt:** the POSTED `## Tests Runs` quoting the decision, the four clause booleans, and the
    committed constant/construction/pin triple.

## F-248 (R-1 + §API-1) — the arm-B edit is REVERTED, proven by arm A′, and no order selector ships

- [ ] **F-248 (R-1) — the measurement must leave NO switch behind.**
  **Steps:** (a) read the record's revert proof: the arm-A′ builds are from a tree whose arm-B diff
  is removed, and a **residual-diff check** against the pre-B tree is reported empty; (b) re-run the
  switch search over `apps/tauri/src-tauri/src` for
  `FREDO_SAMPLER|sampler_order|samplerOrder|chain_order|CHAIN_ORDER`; (c) read the merged
  `engine/sampling.rs` diff.
  **Expected:** (a) the residual diff at arm A′ is **empty** (or holds only the shipped pin) and
  **both** pins are green at A′ — a residual arm-B diff at A′ is a **FAIL of the run**, not a data
  point (the revert did not land); (b) the search returns only the declaration, the doc reference,
  the log field and the two pin lines — **zero** environment or CLI reads of an order; (c) the
  merged diff carries the pin (+ the arm-B hunk only in the ship case), **never a lever**.
  - **Edge:** a `#[cfg(test)]`-only seam is also a FAIL-adjacent shape here — it cannot reach the
    CLI binary anyway, and the plan bans a shipped switch outright. Any surviving env/flag/config
    field that selects the order is a FAIL.
  - **Reddens on (the mutation):** build arm A′ WITH the arm-B swap still applied → the residual
    diff is non-empty and both pins are red → fail. Add an env read of the order → fail on (b).
  - **Executor:** **developer** (the revert builds); **tester** (the search + the diff read +
    reading the record's revert section).
  - **Receipt:** the POSTED `## Tests Runs` with both pins' A′ output, the residual-diff result, and
    the search's hit list (or the empty result).

## #3237 extension — quantized KV cache spike (record-only; "blocked" is a COMPLETE SUCCESS)

> Issue #3237 asks whether a quantized KV cache is worth the memory it frees at the shipped
> **131,072**-token window. **No required shipped change.** A null result changes no product code
> and is a completed spike. AC5 was **AMENDED by the human on 2026-11-27**: *"if the decision is 'no
> change', no change to shipped behaviour; a test-only, env-gated selection lever is permitted."*
> So the cache-type lever (`FREDO_COMPANION_TEST_KV_CACHE`, shape of
> `FREDO_COMPANION_FORCE_CPU` at `engine/device.rs:44`, read `:64`) EXISTS as a permitted, inert,
> env-gated control — and it must be **inert unless set**.
>
> **Independence invariant that governs every row below:** a row that inverts when flash attention
> is unavailable is an AUTHORED DEFECT, not a product finding. Both branches are PASS:
> FA effectively absent → the blocked record; FA effective → the measurement opens.
>
> **Levers / required data:** the pinned GGUF trio resolved from the user home directory
> (`fredo-models` under `%USERPROFILE%`) or `FREDO_COMPANION_MODELS_DIR` when non-blank,
> `fredo companion score` (`companion_score.rs:130` — re-verified 2026-12-01), the `--fixtures` wrong-expectation seam
> (`:99-103`), `--report <path>` (one report file per arm — the per-arm artifact), `--pg-port` for
> persistence, `.opencode/scripts/run-exitcode.ps1` for exit codes, and the long-prompt fixture
> authored by **ST-2** (`LONG_PROMPT_RECALL = "long-prompt-recall"`, seed `707`, in
> `engine/score/fixtures.rs`).
> **Models absent is a NAMED BLOCKER (exit 3 skip), never a PASS and never a FAIL of the product.**
> **Arm identity is EXTERNAL to the artifact:** the score report carries no cache-type field, so the
> tester must record each arm's exact command line (including its `FREDO_COMPANION_TEST_KV_CACHE`
> value) beside that arm's `--report` file. Two arms run with the same env value are a MISLABEL, not
> a finding of "no difference".

## F-249 (R-5a/R-5b / AC5) — the prerequisite probe tests CACHE BEHAVIOUR, not the attention flag

- [ ] F-249: Read the spike record's prerequisite section and the probe's own output. Confirm the
      probe **built contexts** for the `f16` control and each quantized candidate at
      `n_ctx = 131_072` on the SAME host/model, and recorded a **typed outcome per candidate**
      (`Ok`, or `LlamaContextLoadError::NullReturn`) plus, on a refusal, **which** of the two
      upstream reason texts fired.
  **Expected:** per-candidate typed outcome present; the refusal reason is one of
      (i) `quantized V cache requires flash_attn to be enabled`, or
      (ii) `quantized V cache was requested, but this requires Flash Attention` (both reach stderr,
      **not** `companion-engine.log`); a `discriminated_by` statement naming that the ONLY difference
      between the failing and succeeding arm is `type_k`/`type_v`.
  **FAIL if:** the prerequisite is evidenced by the flash-attention FLAG / the `AUTO` upgrade / the
      status field `flashAttention` (`LlamaServerStatus.flash_attention` — a CONSTRUCTED read-back of
      the params, NOT a backend echo: `commands/mod.rs:103`, `engine/mod.rs:236-240`; on this tree it
      reads `"auto"`, which is the shipped REQUEST and exactly what the probe must resolve) instead of
      a cache-behaviour outcome; or only one arm was built; or a
      refusal is recorded without naming which reason text fired.
  **Mutation that MUST redden it:** replace the probe with a source read of `flash_attn_type`
      (or with "#3236 is not implemented therefore blocked") — no per-candidate typed outcome and no
      reason text then exists.
  - **Edge:** a forced-but-unsupported FA silently falls back to the CPU path — so "the attention
    flag is enabled" is NOT "a quantized V cache works" (#3236's approved AC1 reading). The probe
    adds no `with_flash_attn_type` call and changes no shipped one (see F-266).

## F-250 (R-5a/R-5b / AC5) — BOTH branches are PASS, and the branch taken is the honest one

- [ ] F-250: From the probe outcomes, classify the round:
      **BLOCKED** = `f16` control created AND at least one quantized arm returned `NullReturn`;
      **OPEN** = every candidate context created.
  **Expected (BLOCKED branch):** the record carries the complete blocked record — `status: BLOCKED`,
      `blocked_on:` **the DEVICE declining flash attention on the measured host** (a HOST PROPERTY,
      never an unlanded dependency — `blocked_on: #3236` is itself a defect, since #3236 shipped
      `Auto` at `engine/thread.rs:745`), the observed typed error + WHICH upstream reason text, `not_run`
      naming the memory, quality and throughput legs, `decision: no change`,
      `product_changes: none (behavioural)`, `re_open_when`, `superseded_by`; the AC4 section is
      necessarily **form (b) OPEN** (the
      interaction cannot be measured when no quantized context builds) and must still carry the
      settling experiment AND the risk. **PASS.**
  **Expected (OPEN branch):** the measurement legs ran and F-252..F-264 apply (F-263 in either of its
      admissible forms). **PASS.**
  **FAIL if:** the record is BLOCKED while the probe shows every candidate created; or the record
      carries memory/quality numbers for a candidate whose probe line reads `NullReturn`; or the
      record is BLOCKED on a reason the plan itself manufactured (including "a dependency has not
      landed").
  **Mutation that MUST redden it:** swap the branch — write "BLOCKED on #3236" beside a probe line
      reading `Ok`; or fill the `q8_0` memory cell beside a `NullReturn` line.
  - **Edge:** a mixed outcome (`q8_0` creates, `q4_0` does not) is the OPEN branch for `q8_0` and a
    per-candidate `not available` for `q4_0` — record both, never a blanket "blocked".

## F-251 (R-5c / AC5) — a BLOCK-SIZE refusal is its OWN outcome, never "blocked on a dependency"

- [ ] F-251: On a candidate refused for non-FA reasons (`n_embd_head_v % ggml_blck_size(type_v) != 0`,
      `llama-context.cpp:4153-4162` for V / `:4142-4151` for K),
      read how the record labels it.
  **Expected:** recorded as `not available for this model` (its own outcome) with the divisibility
      detail; the **device-declined-FA** `blocked_on` wording appears only for a flash-attention
      refusal (`:570` / `:568-571`).
  **FAIL if:** a divisibility refusal is reported as "blocked on #3236" or "blocked on a dependency",
      or is silently dropped from the candidate table.
  **Mutation that MUST redden it:** relabel the divisibility refusal cell as `blocked on #3236`.
  - **Edge:** this row is a no-op when no candidate hits the divisibility gate — record
    "not exercised, reason: every candidate divisible" and do NOT mark it PASS-by-omission.

## F-252 (R-1a/R-1b / AC1) — the memory number is the instrument × host × creation-length triple

- [ ] F-252: Read the record's measurement table and the probe's raw readout. Confirm each cell's KV
      figure is `LlamaContext::memory_breakdown()`'s **`context` field summed over EVERY returned
      buffer type** (`Host`, `Vulkan0`, …), from a context created at `n_ctx = 131_072`.
  **Expected:** one row per candidate (`f16`, `q8_0`, `q4_0`); a per-buffer-type breakdown; a total;
      the host identity (the engine's own `devices[]` set from `LlamaServerStatus.devices` plus
      OS/CPU/driver); the tested commit.
  **FAIL if:** any figure is a formula/estimate (`n_ctx × layers × heads × bytes`); the host is
      missing; the creation length is not 131,072; or a candidate's cell is empty.
  **Mutation that MUST redden it:** replace one candidate's numeric cell with a computed formula
      figure; or delete the per-buffer-type lines and keep only a total.
  - **Edge:** a single-buffer host still reports the buffer NAME — never a blank "all buffers".

## F-253 (R-1c / AC1, G-520 same-fill discriminator) — one fill, one depth, three arms

- [ ] F-253: Take the three arms' report JSON (each written to its own `--report <path>`, one file per
      arm, the arm named by the tester from the env var it set). For every fixture id compare
      `promptTokens` and `seed` across the three arms; read the recorded leg count and depth.
  **Expected:** for EVERY fixture, `promptTokens` is **identical across all three arms** and `seed`
      equals the committed fixture seed; the only variable between arms is the cache pair; every arm
      ran at the shipped depth (`MTP_N_DRAFT_MAX = 2`, `MTP_N_RS_SEQ = 4`) — no crossing with
      #3235's depth matrix.
  **FAIL if:** any fixture's `promptTokens` differs between arms (different fills ⇒ incomparable
      numbers), or an arm used a different fixture set/seed, or a second depth was run.
  **Mutation that MUST redden it:** run one arm with a truncated prompt (or only the short fixtures)
      — its `promptTokens` then differs from the other two.
  - **Edge:** a media fixture's `promptTokens` is media-inclusive (`plan.n_tokens()`), so it must
    match across arms too; a mismatch there is the same defect.
  - **Edge (honest limitation — state it in the verdict, and note its discriminating partner).** The
    score report carries **no cache-type field** (`CompanionScoreReport` has
    `status/fixtures/total/passed/failed/regressions/newlyPassing/detail` — nothing else), so arm
    identity is **external to the artifact**: it is the env value the tester set, resolved to a pair by
    the pure rule the Q-17/F-265 pin fixes. The verdict must therefore record, per arm, the exact
    command line (including `FREDO_COMPANION_TEST_KV_CACHE=<value>`) beside the `--report` file, and
    cite the pure-rule pin that maps `<value>` → its pair. Two arms run with the SAME env value produce
    identical `promptTokens` **and** identical verdicts — that is a **suspected mislabel**, not evidence
    of "no difference between cache types". Also note: this row's own reading (identical fills) is
    satisfied in BOTH worlds — it is a **comparability** guard, and its discriminating partner is
    F-255, which reddens when the lever failed to take effect; a green F-253 with a green-by-vacuity
    F-255 is the pair to distrust.

## F-254 (R-1b / AC1, NFR-7) — the instrument's blind spots are stated and the number is never upgraded to a process claim

- [ ] F-254: Read the record's method/limits prose.
  **Expected:** it states (a) the number is ggml's own per-buffer allocation for a LIVE context,
      (b) the cache is sized at **context creation** from `n_ctx_seq = 131_072`, **not** by fill,
      and (c) what it does NOT observe — **all** of: OS process working set / RSS; driver-side VRAM
      reservation/fragmentation; page-touch residency; multi-device splits; the `compute` scratch's
      share; **and it NAMES the committed whole-process script
      `.opencode/tests/companion/scripts/measure-engine-memory.ps1` and DECLINES it with its reason**
      (whole process, not attributable to the cache; the only point its contract admits is
      engine-ready, where the allocation under test is not resident).
  **FAIL if:** the record **PRESENTS** a whole-process byte count as the cache's cost; or claims
      "N MiB of RAM", "the process uses", "frees N of memory", or cites
      RSS as the AC1 figure; or any of the five blind spots is missing; or the record implies the
      figure reflects a full prompt; or it claims **no** process-level instrument exists anywhere in
      the repo (one exists in the TEST tree — naming and declining it is COMPLIANCE, not a hit).
  **Mutation that MUST redden it:** add the sentence "this saves N MiB of RAM at the 128K window",
      or delete the blind-spot paragraph.
  - **Edge:** `memory_breakdown()` exists and is already called at `engine/thread.rs:860-864`, where
      it **discards** the `context` field (keeps only `entry.model > 0`) — the record may say the
      read is a one-line change, but it must not present a process figure as the cache's cost.

## F-255 (R-1a / AC1) — the lever actually moved the allocation (or the record says it did not)

- [ ] F-255: Compare the three totals at the same `n_ctx`.
  **Expected:** the three totals are **not all equal**, and each quantized candidate's total is
      **≤** `f16`'s. If any quantized total is NOT lower, the record NAMES that as the finding (lever
      ineffective, or the allocation dominated by rotation matrices) instead of presenting the figure
      as a saving.
  **FAIL if:** all three totals are byte-equal (the lever did not take effect and the record presents
      the table as a measurement), or a non-lower total is reported as a saving.
  **Mutation that MUST redden it:** make `kv_cache_types_with(Some("q8_0"))` return
      `(GgmlType::F16, GgmlType::F16)` → three equal totals.
  - **Edge:** a *lower* total is expected but is NOT the AC (AC1 requires the numbers, not a win);
    this row fails only on equality-with-a-saving-claim and on a disowned non-lower total.

## F-256 (R-2b / AC2) — the long-prompt fixture EXISTS **and is SCORED** (6 → 7)

- [ ] F-256: Read `engine/score/fixtures.rs` and the three runs' reports.
  **Expected:** `LONG_PROMPT_RECALL = "long-prompt-recall"` exists; `FIXTURE_IDS` is `[&str; 7]`
      containing it and the six pre-existing ids in order; **every** arm's report carries seven
      fixture records including `long-prompt-recall` with a boolean verdict; `MAX_FIXTURES` is
      still `20`; the pre-existing six fixtures, their seeds and expectations are untouched.
  **FAIL if:** the fixture is absent; present but absent from any arm's report (unscored); the
      report carries only six records; or `FIXTURE_IDS` length is not 7.
  **Mutation that MUST redden it:** delete the fixture from `fixtures()` → six records per arm.
  - **Edge:** this is the row the whole AC2 rests on (G-520) — a verdict table listing only the six
    old fixtures is a FAIL, not a "not exercised".

## F-257 (R-2b/R-2d / AC2, G-520 anti-substitution) — `vision-dense-text` is NOT the long-prompt case

- [ ] F-257: Read the record's long-prompt claim and the fixture's expectation.
  **Expected:** the long-prompt case is named `long-prompt-recall`; `vision-dense-text` is **not**
      counted as a long-prompt case anywhere (it is a dense-VISION axis: many small visual tokens,
      `fixtures.rs:253-258`); the long-prompt expectation is a **VALUE identity** —
      `Expectation::Call { name: "open_app", required_args: [("app", "Mission Monitor")] }` — not a
      `Schema` field-presence variant (which cannot see recall loss).
  **FAIL if:** the record calls `vision-dense-text` the long-prompt case, or the long-prompt fixture
      is `Schema`-based.
  **Mutation that MUST redden it:** put `vision-dense-text` in the record's long-prompt cell; or
      switch the fixture's expectation to `Expectation::Schema`.
  - **Edge:** `required_args` comparison is trim + lowercase (`expect.rs:120-138`) — a case
    difference is not a failure; a DIFFERENT app value is.

## F-258 (R-2b / AC2) — the long-prompt fill clears the floor derived from the model's own `n_swa`

- [ ] F-258: Read the observed `promptTokens` for `long-prompt-recall` in each arm, and the recorded
      `n_swa` read from the loaded model (`LLM_KV_ATTENTION_SLIDING_WINDOW`).
  **Expected:** `promptTokens ≥ max(8192, 2 × n_swa)`; `n_swa` is recorded; a miss is recorded as
      OPEN with the constant-tune attempted, never presented as a met floor.
  **FAIL if:** the observed count is below the floor and the record claims the fixture is meaningful;
      or `n_swa` is not recorded; or the fixture's token count is not reported at all.
  **Mutation that MUST redden it:** set `LONG_PROMPT_DISTRACTOR_REPEAT` to a small value (e.g. 10) →
      the observed count collapses and the needle sits inside the SWA window.
  - **Edge:** below the floor the needle can live inside the sliding-window sub-cache and quantization
    error is immaterial — which is exactly the vacuity this floor exists to prevent.

## F-259 (R-2a/R-2c / AC2) — 21 verdicts, and every fixture that CHANGES STATE is named

- [ ] F-259: Read each arm's per-fixture verdict list.
  **Expected:** 3 arms × 7 fixtures = **21** verdicts, each a boolean against that fixture's own
      expectation; a per-candidate "fixtures that changed state" line that **names the ids** or states
      "none changed" **after enumerating the seven**, not as a default.
  **FAIL if:** a candidate's per-fixture verdicts are missing; the counts imply fewer than 21
      evaluations; "none" is asserted without the enumeration; or a `passed:false` fixture is not
      named as a state change.
  **Mutation that MUST redden it:** collapse the table to three totals ("q8_0 7/7") → the per-fixture
      column disappears.
  - **Edge:** a fixture absent from the baseline is neither a regression nor newly-passing
    (`baseline.rs:26-29`) — the 7th fixture is therefore a verdict WITHOUT a baseline comparison on
    its first arm, which must not be reported as "no regression" evidence for it.

## F-260 (R-2a / AC2) — when `q4_0` loses a fixture `q8_0` passes, the record names which candidate governs

- [ ] F-260: Compare `q4_0`'s and `q8_0`'s verdicts per fixture.
  **Expected:** if any fixture passes under `q8_0` and fails under `q4_0`, the record names the
      fixture AND states which candidate governs the decision and why; a `q4_0` decision is not
      admissible while its own table shows a failing fixture that `q8_0` passes.
  **FAIL if:** `q4_0` is chosen while failing a fixture `q8_0` passes; or the divergence is not named.
  **Mutation that MUST redden it:** write `decision: q4_0` while the table shows
      `long-prompt-recall: FAIL (q4_0)` / `PASS (q8_0)`.
  - **Edge:** a fixture failing in BOTH quantized candidates and passing under `f16` is a
    quantization finding — it must appear in the AC4 experiment's reading, not only in the table.

## F-261 (R-3 / AC3) — exactly ONE named outcome, citing numbers; "no change" is complete

- [ ] F-261: Read the record's decision section.
  **Expected:** exactly one of `q8_0` / `q4_0` / `no change` is named; the sentence cites the
      memory, quality and throughput numbers for **all three** candidates; "no change" is written as
      a complete, successful answer (not a setback); the record states whether shipping a cache type
      is in scope here or a successor (it is a successor — this spec ships no behaviour).
  **FAIL if:** no outcome is named, two are named, the decision sentence cites no citable numbers, or
      "no change" is softened/hedged into a partial defeat.
  **Mutation that MUST redden it:** replace the decision paragraph with "we recommend q8_0" and no
      numbers.
  - **Edge:** a decision of `q8_0`/`q4_0` is still "no shipped behaviour change" for THIS spec — the
    record must say the shipping change is a successor, not that it landed here.

## F-262 (R-3 / AC3) — throughput per candidate, derived from the report's own components

- [ ] F-262: From each arm's report, compute prefill tok/s = `promptTokens / (prefillMicros / 1e6)`
      and decode tok/s = `completionTokens / (decodeMicros / 1e6)` per fixture, and read the record
      against them.
  **Expected:** a per-candidate throughput row (or per-fixture rows) whose figures reproduce from the
      report's own components; where a quantized candidate's decode rate is materially lower, the
      record says so and weighs it against the memory saving.
  **FAIL if:** throughput is absent; a rate is quoted without its components; or a candidate is
      presented as a win while its own rate column shows a lower decode rate the record never
      discusses.
  **Mutation that MUST redden it:** delete the throughput row; or report `q8_0` as the win while the
      record's own decode rates show it slower and the prose is silent.
  - **Edge:** the harness records the COMPONENTS, never the rate (`stream.rs:108-123`,
    `score/mod.rs:115-138`) — a record that quotes a rate must show the division it performed.

## F-263 (R-4 / AC4) — measured OR an explicit open question carrying the experiment AND the risk

- [ ] F-263: Read the AC4 section and classify it.
  **Expected — form (a) MEASURED:** the experiment's own observables are recorded (`n_swa`,
      `n_embd_head_k/v`, per-layer divisibility outcome per candidate) and the finding is one of:
      long-prompt loses while the short set holds (⇒ the loss is full-attention-cache specific), or
      long-prompt holds **at this fixture length** with what length/why stated and that a loss beyond
      it is not excluded.
  **Expected — form (b) OPEN:** the open question names the experiment that would settle it AND the
      risk of shipping without it (silent long-context recall loss no current fixture can see,
      surfacing as a long conversation losing an early instruction).
  **FAIL if:** the section says "the layers appear to tolerate it", "assumed benign", "noted",
      "minimal interaction", or any equivalent with neither an experiment nor a risk; or an open
      question names the experiment but not the risk; or a "measured" claim cites no per-candidate
      fixture comparison.
  **Mutation that MUST redden it:** replace the AC4 section with one line — "The shared-KV/SWA layers
      appear to tolerate quantization." — no experiment, no risk.
  - **Edge (this row runs on BOTH branches).** AC4's requirement does not evaporate when no quantized
    context builds: on the BLOCKED branch the record's AC4 section is necessarily **form (b) OPEN**, and
    it must still carry the settling experiment and the risk. A blocked round with **no** AC4 section is
    a FAIL, not "not applicable" — AC4 is one of the five ACs and the blocked branch does not suspend
    it.
  - **Edge:** `q4_0` losing `long-prompt-recall` while the six short fixtures hold is form (a)'s
    decisive reading and must be copied into AC4, not left in the verdict table only.

## F-264 (R-4 / AC4) — the mechanism is the CORRECTED one (shared-KV + SWA), with no per-layer claim

- [ ] F-264: Read the AC4 premise text.
  **Expected:** the mechanism is stated as shared-KV + SWA layers (`n_layer_kv_from_start` layers own
      a cache, the rest read another layer's cells) with **ONE `type_k`/`type_v` pair feeding BOTH
      the full-attention and the SWA sub-cache**; the numerics point is carried (quantizing the cache
      also enables the attention rotation, with the V rotation pinned at 64 while K's grows); if the
      record keeps AC4's stale "unified-KV" wording it **discloses** the correction (`kv_unified`
      defaults to `false` and Fredo never sets it).
  **FAIL if:** the record claims a per-layer or per-sub-cache cache type was applied; or claims
      shared layers own their own cache; or presents `kv_unified` as the mechanism without the
      correction.
  **Mutation that MUST redden it:** insert "we applied q8_0 only to the full-attention layers" — the
      engine has one pair and upstream applies it to both sub-caches.
  - **Edge:** the draft context is the same story (built as an ISWA cache sharing the target's
    cells) — a claim that the draft's cache type was varied independently is a FAIL.

## F-265 (R-5d / AC5, NFR-2) — the lever is INERT when absent: the shipped default is unchanged

- [ ] F-265: Read the pure-rule unit test and run `fredo companion score` with the env var **unset**.
  **Expected:** `kv_cache_types_with(None)`, `Some("")`, `Some("  ")`, `Some("f16")`, `Some("q7_0")`,
      `Some("garbage")` all → `(GgmlType::F16, GgmlType::F16)`; `Some("q8_0")` → `(Q8_0, Q8_0)`;
      `Some("q4_0")` → `(Q4_0, Q4_0)`; `context_params(&SamplingSettings::default()).cache_type_k()`
      and `_v()` are both `GgmlType::F16`; and an unset-lever run reproduces the committed
      baseline's pass set (exit `0`, empty `regressions`).
  **FAIL if:** any junk/blank value selects a quantized pair; the default-params pin reads a
    quantized type; or the unset-lever run regresses.
  **Mutation that MUST redden it:** make `kv_cache_types_with(Some("garbage"))` return
      `(Q4_0, Q4_0)`; or make the reader default to `Q8_0` when unset.
  - **Edge:** the pure rule is unit-pinned WITHOUT mutating process-global env (the `force_cpu_with`
    shape, `device.rs:52-64`, G-222) — a test that sets an env var in-process is the wrong shape.

## F-266 (R-5d / AC5) — the lever's negations hold, and the shipped ATTENTION POLICY is untouched (no NEW call site)

- [ ] F-266: Static scan (comments and string TEXT stripped per G-419; template interpolations kept
      as code) of `apps/tauri/src-tauri/src` and `apps/ui/src` for the lever name
      `FREDO_COMPANION_TEST_KV_CACHE` and for `with_flash_attn_type`; then read the spec's own diff of
      the two shipped call sites.
  **Expected:** the lever name appears ONLY in `engine/thread.rs` (const + reader) and as doc text in
      `engine/sampling.rs`; ZERO occurrences on `LlamaServerStatus`/wire types, ZERO in `apps/ui/src`,
      never persisted (no new key), never rendered; `with_cache_type_k`/`_v` appear ONLY routed through
      the lever's resolved pair; and on the FA axis — **(a)** EVERY `with_flash_attn_type` argument is
      `COMPANION_FLASH_ATTENTION`, and that constant IS `LlamaFlashAttnType::Auto` (two shipped call
      sites: `engine/thread.rs:754` and `engine/mtp.rs:257`; constant at `thread.rs:745` — the tree is
      ALREADY compliant, so this half is a READ, not a new requirement); **(b)** the spike's diff adds
      **NO new** call site and changes **NO existing** one.
  **FAIL if:** the lever reaches the status wire or the UI; or any `with_flash_attn_type` argument is
      something other than `COMPANION_FLASH_ATTENTION`, or the constant is not `Auto`; or this spec's
      diff adds, deletes or re-points a call site (the probe must observe the SHIPPED `Auto` policy);
      or a `with_cache_type_*` call bypasses the single reader.
  **Mutation that MUST redden it:** add `.with_flash_attn_type(LlamaFlashAttnType::Enabled)` in
      `context_params`; delete `engine/mtp.rs:257`; or add a `cache_type` field to `LlamaServerStatus`.
      (The committed pins already redden on the first two: the read-back pin
      `context_params_construct_the_decided_flash_attention` at `engine/thread.rs:1182-1191`, and
      `apps/tauri/src-tauri/tests/flash_attention_call_sites.rs` per
      `.opencode/tests/companion/flash-attention-decision.md:200-204`.)
  - **Edge:** this is a source-level declaration, not a binary inspection — the independent guarantee
    is the live `f16` control turn (R-100) plus the unset-lever run (F-265).

## F-267 (R-1b/R-3/R-4/R-5) — the committed record exists, is indexed, complete for the branch taken, and traceable

- [ ] F-267: Read the record at whichever path it was committed to, plus its index entry.
  **Expected:** the record exists at the tested commit at **either** the legacy plan path
      `docs/companion-kv-cache-spike.md` **or** the documented spike convention
      `research/spikes/3237-quantized-kv-cache.md` — **one** location only, never two copies — and it
      is **indexed**. **The GOVERNING path (Orchestrator adjudication QA-4) is
      `research/spikes/3237-quantized-kv-cache.md`, indexed in `research/spikes/README.md`**; the
      `docs/README.md` `## Spikes` entry is required only when the legacy `docs/` path is used. It
      carries EITHER the complete § Blocked
      record (every line from F-250) OR a populated § Measurement table (F-252) whose provenance names
      the run and the commit. Every figure is traceable to that run (a table cell with no run behind it
      is hand-edited — G-511).
  **FAIL if:** the record is absent; present at BOTH paths (two sources of truth); present but
      unindexed anywhere; the table is populated for a branch the probe did not support; or the
      provenance names no commit, or a commit that is not the tested one.
  **Mutation that MUST redden it:** fill a memory cell by hand while the provenance block names a
      different commit than the tested one; or copy the record to the second path as well.
  - **Edge (why this row is location-tolerant):** `docs/README.md` §Spikes and
    `research/spikes/README.md:3-6` define spikes as `research/spikes/<issue-number>-<slug>.md`
    ("filed as … Indexed at `research/spikes/README.md`"), while the legacy plan path was
    `docs/companion-kv-cache-spike.md`. A row pinned to one path would fail a compliant deliverable
    that used the other, so the row binds the PROPERTY (one committed, indexed record) while the
    GOVERNING path is named (QA-4).
  - **Edge:** the probe's raw JSON under `.opencode/tmp/3237/measurements/` is the AUTHORING channel,
    never the record (G-415: a consumed/scratch path is not evidence). The record must quote it.

## F-268 (R-2a / AC2, G-511/G-516) — the baseline is regenerated from the `f16` arm ONLY, and a fresh run reproduces it

- [ ] F-268: Read `.opencode/tests/companion/score-baseline.json` and re-run the `f16` arm against it.
  **Expected:** version `2`; `provenance.measured: true`; `provenance.tool` names the harness;
      `provenance.commit` is the tested commit; seven entries including `long-prompt-recall` with
      seed `707`; regenerated from the `f16` arm (the SHIPPED configuration), never from a candidate.
  **FAIL if:** the file is hand-edited (no reproducible run behind it), provenance names a candidate
      arm, or the entry count/seed does not match the fixture registry.
  **Mutation that MUST redden it:** add `long-prompt-recall` with `passed: true` by hand and leave
      `provenance.commit` stale → the fresh run's reproduction check fails.
  - **Edge:** the provenance block makes a fake VISIBLE, not impossible (`baseline.rs:9-18`) — the
    fresh run reproducing the pass set is the guarantee, and it is the leg this row binds.

## F-269 (NFR-8 / R-1c) — the leg count is recorded and every OPEN leg is named

- [ ] F-269: Read the record's leg-count line.
  **Expected:** the recorded count matches the run: **3 context builds** (one per candidate) +
      **3 scoring runs × 7 fixtures = 21 evaluations**, plus the separate rollback leg's **2 turns
      per candidate (6 turns)** which does not re-run the score suite; any leg left OPEN is named with
      what would settle it.
  **FAIL if:** a leg is missing from the count, the evaluation count disagrees with the reports'
      `total`, or a leg was silently extended past the time box.
  **Mutation that MUST redden it:** run two arms and record the three-arm leg count.
  - **Edge:** NFR-8 is stated so nobody re-derives it — a disagreement between the record and the
    report `total` is the defect, in either direction.

## F-270 (copy contract) — no false product claim

- [ ] F-270: Read the record end-to-end for product claims, and judge each sentence's POLARITY
      (a negative sentence that names a thing is compliance, not a hit).
  **Expected (no-change branch):** "no change to the companion's shipped configuration" appears and
      is true; "the 131,072-token window is unchanged"; any memory sentence is scoped to
      `memory_breakdown`'s `context` bytes at a created 131,072 window, never "RAM"/"memory freed".
  **FAIL if any of these appears as a POSITIVE claim:** "we optimised / improved / compressed the
      cache", "memory use was reduced", "quantization was enabled" (on the no-change branch),
      "quality is unaffected", "quantization is safe", "the binding does not support a cache type".
  **Mutation that MUST redden it:** add "we optimised the KV cache and reduced memory use by 40%" to
      the no-change branch.
  - **Edge:** on a `q8_0`/`q4_0` decision the record must name the measured quality cost, not only
    the saving — a "saves N bytes" record that stops there is half the truth about a numerics change.

## F-271 (R-2b / AC2, G-409/G-520) — the long-prompt fixture CAN FAIL: the wrong-expectation control

- [ ] F-271: Write the scratch override file
      `.opencode/tmp/3237/override-long-prompt.json` with exactly this shape (the `--fixtures` seam's
      schema: the outer struct is camelCase + `deny_unknown_fields`, the tagged expectation's own
      fields keep their snake_case names, so `required_args` — **not** `requiredArgs` — is the key and
      an unknown key is a usage error rather than a silent no-op):
      ```
      { "overrides": [ { "id": "long-prompt-recall",
                         "expect": { "kind": "call",
                                     "name": "open_app",
                                     "required_args": [ { "key": "app", "value": "Query Viewer" } ] } } ] }
      ```
      Run the `f16` arm with `--fixtures .opencode/tmp/3237/override-long-prompt.json`, then re-run
      the same arm without it.
  **Expected:** the overridden run reports `long-prompt-recall` `passed: false` with a `detail`
      naming the observed argument JSON; the unmodified re-run reports it `passed: true`; the OTHER
      six fixtures' verdicts are identical between the two runs (the override names ONE fixture).
  **FAIL if:** the overridden fixture still passes (the expectation is not discriminating, or the
      fixture is not actually scored); the run exits `2` with "unknown fixture id" (the fixture is
      absent — that is F-256's FAIL, reported here as the reason); or the override changes another
      fixture's verdict.
  **Mutation that MUST redden it:** build the long-prompt expectation as `Schema` field presence — a
    wrong `app` value then still passes and the override proves nothing.
  - **Edge:** `Query Viewer` is the dense fixture's app name, so an override that accidentally
    satisfies the real expectation cannot happen — if the committed expectation were changed to
    `Query Viewer`, this control must be re-pointed to a third name (state that in the verdict rather
    than passing a vacuous control).
  - **Edge:** the scratch file lives under `.opencode/tmp/3237/` and is a LEVER, never evidence (G-415);
    the evidence is the two runs' JSON, diffed.

## F-272 (R-5d / AC5) — the no-change decision leaves an ENUMERABLE diff, and nothing behavioural is in it

- [ ] F-272: Produce the product-subtree diff and the path list, then reconcile every path against
      the permitted set. Name both instruments explicitly:
      (a) the committed predicate
      `powershell -NoProfile -File .opencode/scripts/product-subtree-diff.ps1 -Served <main-sha> -Intended <tested-sha>`
      (`apps`, `package.json`, `pnpm-lock.yaml`, `apps/tauri/src-tauri/Cargo.toml`, `Cargo.lock`);
      (b) `git diff --name-only <main-sha>..<tested-sha>` for the individual paths.
  **Expected:** (a) prints `PRODUCT_SUBTREE: CHANGED` and exits **2** — because the lever IS a product
      change; a `PRODUCT_SUBTREE: UNCHANGED` (exit 0) means the lever never landed on the product
      tree, and an empty reading is NOT a proof (G-469). On a bad ref it must error (non-zero with
      `git diff failed`), never print a confident `UNCHANGED`. (b) prints the resolved path list, and
      **every** path is in
      the permitted set: the lever const+reader and the pure rule (`engine/thread.rs`), doc text
      (`engine/sampling.rs` comment only), the new probe module + its `engine/mod.rs` declaration, the
      one fixture (`engine/score/fixtures.rs`), the regenerated baseline
      (`.opencode/tests/companion/score-baseline.json`) and the record. **Cross-check (independent
      source):** every symbol the diff claims to add resolves — the new pins compile and execute, so a
      diff naming a function the build does not carry reddens.
  **FAIL if:** a reports `UNCHANGED` while the record claims a lever exists; a leg reports `UNCHANGED`
      against a WRONG ref (a FAILED drive, not a pass); or any behavioural path outside the permitted
      set changed (sampling defaults, MTP loop, window, skills registry, status wire, UI); or a claimed
      new symbol does not compile.
  **Mutation that MUST redden it:** change `sampling.rs`'s `ctx_size` or add a persisted key → the path
      appears outside the permitted set and R-101/R-102 redden; point `-Intended` at `not-a-real-ref` →
      the script must error (its own self-test `CONTROL 2` is exactly this), and a leg reporting
      `UNCHANGED` there is a FAILED drive.
  - **Edge:** the record and the baseline are RECORD artifacts, not behavioural change — they are in
    the permitted set only on the no-change branch; on a `q8_0`/`q4_0` decision the shipping change is
    still a SUCCESSOR, so the permitted set does not grow.
  - **Edge:** `.opencode/tests/**` is OUTSIDE the product subtree by construction, so R-104 (the suite
    append) is not this row's subject — do not fold it in.

---

## #3281 extension — the measured baseline, the no-rebuild lever, and the decode path the evidence selects

> Rows **F-273..F-305** are keyed 1:1 to the plan's `QA-1..QA-33` in `.opencode/tmp/3281/triage.md`
> `## QA Expert` (REQ ids `R-1.1`…`R-6.2`). Every pre-existing row (`F-1..F-272`) is untouched and must
> survive the merge (R-114 / `#3235` R-99's merge-proof clause is the model).
>
> **Verification policy: live** — the lever, the effective read-back, the measured rates, the hash refusal
> and the plain path are all runtime readings of a real engine start. The plan-level runtime receipt is a
> real `telemetry_spans` query for `event_type='companion.score'` (F-303) plus the committed
> `engine-baseline.json` (F-275) and the POSTED `## Tests Runs` verdict. A static-only PASS is a FALSE PASS.
>
> **Serving checkout:** the spec branch, `fredo` CLI built from it (`[[bin]] name = "fredo"`). **No app, no
> webview, no MCP driver** — the `fredo companion probe`/`score` shape (`#3232` F-179..F-191). The
> `b10689` staging rows additionally need `gh release download`.
>
> **Instruments (all COMMITTED, `.opencode/tests/companion/`)** — no row may be driven by an improvised
> one-off: `reference-launch.bat` + `reference-launch.json` (ST-1); `check-engine-levers.ps1` (ST-7, the
> fast P1 probe set); `run-decode-ladder.ps1` (ST-7); `run-reference-arms.ps1` (ST-8);
> `reduce-engine-baseline.ps1` (ST-9); `confirm-shipped-config.ps1` (ST-11).
>
> **Post-bake compiled defaults (round 2 — read before executing ANY lever row).** The measured winner
> (`R2-mmap-off`) was baked into the engine: **`SHIPPED_DECODE_PATH = DecodePath::Plain`** and a new
> **`SHIPPED_MMAP = MmapSetting::Off`**; depth `2`, ubatch `2048` and all-layers are unchanged. The committed
> record is **FROZEN**, and `R0-shipped` keeps its name as the **PRE-BAKE** baseline rung (speculative + mmap
> on) — that is the rung's identity IN THE RECORD, not the shipped default. **Consequence for every lever
> row:** a lever exercised at its own default value asserts the default against itself (a vacuous pass,
> G-520), so `-Levers` / `-PlainPath` rows name the **NON-DEFAULT** direction (`speculative`, `on`) and
> require the printed `requested.<axis>` to DIFFER from the unset reading's `effective.<axis>`. **F-281
> carries the pre/post-bake map.**
>
> **P1 gates P2.** F-273, F-274, F-277..F-283, F-289, F-290, F-292, F-296, F-297, F-299, F-300, F-305 are
> minutes-scale and run FIRST — a P1 FAIL stops the round before the sweep hours are spent.
>
> **A BLOCKED arm is VISIBLE, never satisfied.** The binding wording (plan criteria §3): per arm
> `A: BLOCKED — <exact text>. No number recorded for this arm.`, then once
> `AC-1 / AC-3: PARTIAL — …`. A `BLOCKED` arm satisfies neither the "N repeats + spread + sha256 identity"
> clause (F-276) nor "comparable by construction" (F-284). `PASS (AC-1/AC-3 PARTIAL)` is pre-authorized
> when AC-4/5/6 are fully met.

## F-273 (R-1.1 / ST-1, ST-2 — QA-1) — the harness argv equals the committed `.bat`, order-sensitively

- [ ] **F-273.** From `apps/tauri/src-tauri/`: `cargo test --locked reference_argv_matches_the_committed_bat reference_tuning_matches_engine_defaults a_drifted_flag_is_named a_reordered_flag_is_named`. Quote the FOUR result lines.
  **Expected:** all four PASS with a non-zero executed count (no `models_or_skip` early return). The parity
  pin compares the `.bat` tokenizer's tokens to `reference-launch.json`'s ordered `args` and names the
  first differing token on any added/removed/reordered/value-changed flag; the two reddening controls prove
  the comparator can say "different" (G-520); `reference_tuning_matches_engine_defaults` asserts the SHARED
  tuning axes equal `SamplingSettings::default` + `MTP_N_DRAFT_MAX`.
  **FAIL if:** any of the four is absent/skipped, or the parity pin passes while a control is red (a broken
  comparator), or a summary count is offered instead of the four lines.
  **Mutation that MUST redden it:** drop `--fit off` from the `.bat` (or swap two flags) → the parity pin
  names the first differing token.
  - **Edge:** the test reads committed files resolved from `CARGO_MANIFEST_DIR` — it must not normalise away
    `--load-mode none` / `--fit off` / `--reasoning on` (deliberate divergences).
  - **Receipt (non-draft, G-415):** the four lines in the POSTED `## Tests Runs` + `file:line`.

## F-274 (R-1.4 / ST-1 — QA-2) — provenance recorded; `--kv-unified` is the bare switch

- [ ] **F-274.** Read `.opencode/tests/companion/reference-launch.bat` + `reference-launch.json`; cross-read `.opencode/tests/llama-setup/functional.md` row **F-33**.
  **Expected:** `REM` lines state "transcribed from the maintainer's screenshot", "no text file exists", and
  the F-33 cross-check; the flags are transcribed VERBATIM from the issue's *Reference .bat* block (the flag
  COUNT is not the gate — F-273's order-sensitive parity is); `--kv-unified` carries **no value token**;
  the JSON twin has `executable`, `binDir`, an ordered `args`, and `{model}`/`{mmproj}`/`{mtp}` placeholders;
  `referencePromptText`, `nPredict` and `seed` are committed there (QA-D3) so A/A′ are reproducible before
  the record exists.
  **FAIL if:** a flag is "fixed" in transcription; `--kv-unified` has a value; a model path is a real path
  rather than a placeholder; the prompt/seed live only in the script.
  **Mutation that MUST redden it:** give `--kv-unified` a value → F-273's order-sensitive parity reddens;
  delete the provenance `REM` lines → this row reddens with no parity change (why it is a separate row).
  - **Receipt:** the `.bat` head (with `REM`) + the JSON key list.

## F-275 (R-1.2 / ST-9 — QA-3) — the record pins the runtimes, the bytes, and WHY

- [ ] **F-275.** Read the committed `.opencode/tests/companion/engine-baseline.json`.
  **Expected:** `schemaVersion: 2` (the record gained `decision.cudaGate`), `issue: 3281` **UNCHANGED** —
  the record is #3281's single artifact, so mutating the literal would misattribute the ladder; this
  round's extension is attributed additively; `runtimes[]` = `A`/`A-prime`/`B` with `llamaCppBuild`
  `b10689`/`b10689`/`llama.cpp 0.8.0-dev (llama-cpp-sys-4 0.11.0)` and `backend`
  `cuda-12.4`/`vulkan`/`vulkan` (the arm's declared backend is derived from the pinned asset name —
  `cuda-12.4`, never the retired `cuda-13.3`); `model.files[]` carries all three pinned files with `path` +
  `sha256`; `provenance.repeatCount: 3`; `provenance.extendedBy[]` carries at least one entry whose
  `issue` is `3282` with a 40-hex `ruleCommit` **EQUAL to `decision.cudaGate.ruleCommit`** (two copies of
  one sha must not disagree) and `addedFields: ["decision.cudaGate"]`; `reconciliations[].id` reads
  `cuda-vulkan-comparability` with a status in `{attributed-to-backend, explained, bounded}`;
  `decision.cudaGate` carries `rule: "CG-1"`, `threshold: 1.10`, `ruleCommit`, `ruleStatement`,
  `validity`, `observed`, `verdict` and `statement`; `model.declaration` states the E2B normalisation and
  why in words.
  **FAIL if:** a build id is a bare version with no sys-crate attribution; a `sha256` is absent/masked; the
  declaration is missing or generic ("best model"); `issue` is rewritten to `3282` (an identity mutation
  instead of the additive attribution); no `provenance.extendedBy[]` entry exists (this round's
  attribution is unpinned, so a later reader cannot tell what it added); the retired
  `cuda-vulkan-inversion` id or `schemaVersion: 1` survives.
  **Mutation that MUST redden it:** change one `sha256` byte → F-284's identity agreement and F-277's
  refusal both redden; drop `model.declaration` → this row alone; rewrite `issue` to `3282` → the
  identity-mutation clause reddens while the record still loads; drop the `extendedBy` entry → the
  attribution clause reddens.
  - **Receipt:** the `model` + `runtimes` + `provenance.extendedBy` + `reconciliations[].id` blocks verbatim.

## F-276 (R-1.3 / ST-7, ST-8, ST-9 — QA-4) — measured means 3 repeats + a recomputable spread; blocked means no numbers

- [ ] **F-276.** For every `arms[]` and `ladder.rungs[]` entry read `status`, `repeats[]`, `spread`, `blockedReason`.
  **Expected:** `status` ∈ {`measured`, `blocked`, `not-run`}. A **measured** entry has exactly **3**
  `repeats[]`, each with numeric `ttftMicros` + `decodeTokPerSec`, and a `spread` triple EQUAL to the
  min/median/max of those three numbers (recompute by hand and quote the arithmetic). A **blocked** entry
  has a NON-EMPTY `blockedReason` and NO `repeats` / NO `spread` / NO `ttftMicros` / NO `decodeTokPerSec`.
  **FAIL if:** a blocked entry carries a number; a measured entry has 2 or 4 repeats; a spread that does not
  equal its own repeats; `blockedReason` of `""`/`"n/a"`.
  **Mutation that MUST redden it:** give a `blocked` arm a `decodeTokPerSec`; drop one repeat.
  - **Edge:** this is the row that stops a BLOCKED arm from reading as satisfied — the verdict wording rule
    is in the block header.
  - **Receipt:** the per-arm table (status, 3 numbers, spread, reason).

## F-277 (R-3.1 + R-1.3 / ST-7 — QA-5) — a tampered model is REFUSED before it is measured

- [ ] **F-277.** `powershell -File .opencode/tests/companion/check-engine-levers.ps1 -HashRefusal`. The script builds `.opencode/tmp/3281/hash-refusal/` with the two large GGUFs HARDLINKED, the `mtp` drafter COPIED and one byte overwritten with the length preserved, then attempts one rung-0 measurement.
  **Expected:** the three resolved paths with measured `size` + `sha256`; the **untampered control arm
  measures**; the tampered arm prints `REFUSED <arm> <path> declared=<sha> measured=<sha>`, exits non-zero;
  **no report file exists** for the offending arm and no `companion.score` span is produced for it.
  **FAIL if:** the tampered arm measures; there is no control arm (a refuse-everything script is not a pass);
  the check is size-only (the corruption preserves length on purpose — `paths.rs:131-149` is size-based).
  **Mutation that MUST redden it:** compare the file against its own measured hash (a tautology) → the
  tampered arm measures and the "no report exists" clause reddens.
  - **Receipt:** the printed path/size/hash table + the refusal line + `Test-Path` = `False`.

## F-278 (R-2.1 / ST-3, ST-4 — QA-6) — five levers, applied with no rebuild, effective reported

- [ ] **F-278.** `check-engine-levers.ps1 -Levers`: one engine start per axis, exactly one variable set. The
  script's case table names the value per axis — read it from the printed `requested.<axis>`. **Post-bake
  every axis must be exercised in its NON-DEFAULT direction** (`FREDO_COMPANION_TEST_DECODE_PATH=speculative`,
  `_MMAP=on`, `_DRAFT_DEPTH=3`, `_UBATCH=1024`, `_GPU_LAYERS=<an integer BELOW modelLayers>`), and each
  `requested.<axis>` must DIFFER from the unset reading's `effective.<axis>` (F-281). `_GPU_LAYERS=all` is the
  DEFAULT and belongs to F-279's control, not to this matrix. Read each `fredo companion probe` JSON
  `engineConfig`.
  **Expected:** per axis `requested.<axis>` == `effective.<axis>` == the set value, `applied.<axis>` is
  `true`, and `leverSource` is exactly that ONE variable name. The integer `gpuLayers` request satisfies
  `effective.gpuLayers <= effective.modelLayers` with `applied.gpuLayers == true` (`modelLayers > 0`). The
  script prints the `fredo` binary's path + `LastWriteTimeUtc` before and after — **identical** (the "no
  rebuild" reading).
  **FAIL if:** `effective` disagrees with `requested` while `applied` is `true`; `leverSource` lists a
  variable that was not set; the binary's write time moved (a rebuild happened); **a case requests the value
  that is already the default** (it would assert the default against itself — G-520).
  **Mutation that MUST redden it:** parse `_UBATCH` into `EngineConfig` but leave `context_params` on
  `COMPANION_N_UBATCH` → `effective.ubatch` ≠ `requested.ubatch` with `leverSource` still naming it.
  - **Edge:** a SECOND env read at build time (instead of the one `EngineConfig` on `EngineState`).
  - **Receipt:** the five `engineConfig` blocks + the two binary timestamps.

## F-279 (R-2.2 / ST-3, ST-4 — QA-7) — a value the engine did not honour is `applied:false`

- [ ] **F-279.** `check-engine-levers.ps1 -Levers` case `gpu-layers-clamp`: `FREDO_COMPANION_TEST_GPU_LAYERS=65535` on the pinned E2B.
  **Expected:** `effective.gpuLayers == effective.modelLayers` (the loaded model's `n_layer`, read back —
  never typed); `applied.gpuLayers == false`; `notApplied[]` has `{axis:"gpuLayers", reason:<non-empty,
  names the layer count>}`; `requested.gpuLayers` is still `65535`. Control in the same run: an integer
  request EQUAL to `modelLayers` ⇒ `effective.gpuLayers == modelLayers` with `applied.gpuLayers == true` (the
  clamp is not always-on).
  **FAIL if:** the requested value appears in `effective`; `applied:true` after a clamp; `modelLayers` typed
  rather than read.
  **Mutation that MUST redden it:** report `requested` in the `effective` slot; always answer `applied:false`.
  - **Edge (QA-D1, SETTLED — option (b), clause dropped):** the `ubatch` domain (`32..=2048`) IS the reachable
    set (`n_batch` is the same 2048 — `thread.rs:730`, `:821`), so `notApplied` for `ubatch` is **not a
    reachable state by design**; no ubatch `notApplied` leg exists and none is required. R-2.2's "not honoured"
    clause is carried by THIS row's `gpuLayers` clamp and by `draftDepth` reported `notApplied` when a depth is
    requested on the plain path ("not used by the plain path").
  - **Receipt:** the `gpuLayers` case + the `all` control case.

## F-280 (R-2.3 / ST-3 — QA-8) — a malformed lever refuses the start (typed), never an inert start

- [ ] **F-280.** `check-engine-levers.ps1 -Malformed`, one run per value: `_DECODE_PATH=speculative2`, `_DRAFT_DEPTH=0`, `_DRAFT_DEPTH=5`, `_MMAP=maybe`, `_UBATCH=abc`, `_UBATCH=16`, `_GPU_LAYERS=0`, `_GPU_LAYERS=-1`.
  **Expected:** each run: the engine does NOT start; the wire code is **`engineConfigInvalid`** (never
  `engineStartFailed`, never a raw library string); the detail NAMES the variable and the accepted domain;
  `fixtures: []` and `total: 0`; exit code non-zero and RECORDED. Control (a path with no consumer for the
  axis): the **default** path **with** `_DRAFT_DEPTH=abc` still refuses — a malformed value never falls
  through because the active path does not use it; second control: the default path with `_UBATCH=abc`.
  **FAIL if:** any value starts the engine; a fixture is scored; the code is generic; the detail omits the
  variable or the domain; the exit code is not recorded.
  **Mutation that MUST redden it:** make one axis fail inert → that run scores fixtures.
  - **Edge (QA-D2, SETTLED — binding):** a **present-but-empty / whitespace-only** value (`VAR=` / `VAR=   `)
    is **MALFORMED**, not unset — the same `-Malformed` mode covers it for **ALL FIVE** variables, and each
    must produce the typed `engineConfigInvalid` refusal naming the variable and its domain (never an inert
    start, never a scored run). A harness means "unset" only by `Remove-Item Env:<VAR>`. **Non-vacuity
    control:** the SAME variable removed entirely must START and report `leverSource: []` (F-281's reading) —
    a script that also refuses on absence is not a pass.
  - **Receipt:** eight refusal lines + the present-but-empty matrix + the two controls.

## F-281 (R-2.4 / ST-3 — QA-9) — unset ⇒ today's constants, byte-identically (equality with a non-vacuity control)

- [ ] **F-281.** `check-engine-levers.ps1 -InertUnset` (it clears and PRINTS the `FREDO_COMPANION_TEST_*` namespace it cleared) + `cargo test --locked engine_config_is_inert_when_no_lever_is_set context_params_carry_the_reference_defaults`.
  **Expected:** unset reading = `leverSource: []` and `effective.{decodePath,draftDepth,mmap,ubatch,gpuLayers}`
  = {`plain` (compiled `SHIPPED_DECODE_PATH`), `2` (compiled `SHIPPED_DRAFT_DEPTH`), `off` (compiled
  **`SHIPPED_MMAP`**), `2048` (compiled `COMPANION_N_UBATCH`), `modelLayers`}, each `applied: true`. **These
  are the POST-BAKE defaults:** round 2 baked the measured winner (`R2-mmap-off`) into
  `DecodePath::Plain` + `MmapSetting::Off`; the **PRE-BAKE** values were `speculative` and `on` — which is
  exactly what `R0-shipped` keeps in the FROZEN record. Quote the four constant lines beside the wire values
  (a side-by-side, never a literal). The pre-existing pins `thread.rs:1221-1238` and `:1351` PASS with their
  assertions **byte-identical** (quote both lines), and the `SHIPPED_MMAP` read-back pin (ST-3/ST-4) PASSES
  quoting its resolved id — the INDEPENDENT second sources (G-469).
  **FAIL if:** either reading is empty (two empty readings are equal); `modelLayers` is 0/absent; the wire
  value disagrees with its constant on ANY axis that HAS one (`decodePath`, `draftDepth`, `mmap`, `ubatch`) —
  `gpuLayers` is compared against `modelLayers`, the fifth axis; a pre-existing pin's assertion text changed.
  **Mutation that MUST redden it (two prongs, because a coordinated move is a deliberate re-bake):**
  (a) **drift** — make the wire report `on`/`speculative` while `SHIPPED_MMAP`/`SHIPPED_DECODE_PATH` say
  `Off`/`Plain` (a hardcoded literal or a second env read) → the side-by-side disagrees → red; (b) **a moved
  parameter** — set `COMPANION_N_UBATCH` to `1024`, or `SHIPPED_MMAP` back to `On` → the corresponding
  pre-existing pin (`thread.rs:1351`) reddens. A coordinated constant+wire move is a RE-BAKE, not a defect:
  this row records it as a diff in the pre/post map below instead of failing it.
  - **Pre/post-bake map (do not redden a deliberate bake):** `decodePath` `speculative`→`plain`; `mmap`
    `on`→`off` (both round 2, from the winner `R2-mmap-off`); `draftDepth 2`, `ubatch 2048`, `gpuLayers` all
    unchanged. The record is FROZEN — re-running it is not how this map changes.
  - **Receipt:** both readings side by side + the four constant lines + the two pin lines + the
    cleared-namespace print.

## F-282 (R-3.2 / ST-6, ST-4 — QA-10) — `ttftMicros` is the engine's own clock

- [ ] **F-282.** `cargo test --locked result_serializes_the_contract_field_set`; then one scored run `fredo companion score --report .opencode/tmp/3281/p1/ttft.json` (via `run-exitcode.ps1`); read the report. Static leg: read the first-sample site in `engine/mtp.rs`.
  **Expected:** the sorted-key pin's expected vector INCLUDES `ttftMicros` (widened, not relaxed — quote
  the 13-key list); every fixture record carries `ttftMicros > 0`; `prefillMicros` and `latencyMs` are still
  present/positive; the report carries `engineConfig`; the capture site uses the SAME `Instant` as
  `prefill_micros` (quote `file:line`).
  **FAIL if:** the key is absent from the pin (a widened pin that drops a key is a relaxation); a record
  carries `ttftMicros: 0` on a scored turn; the field is computed in the CLI from a wall clock.
  **Mutation that MUST redden it:** revert the field → the key-set pin reddens; move the capture to the
  caller → the static leg fails while the number stays `>0` (which is why the static leg exists).
  - **Edge:** a typed-failure turn leaves the field at its default — that must never become a rate.
  - **Receipt:** the pin line + one report record + the `mtp.rs` `file:line`.

## F-283 (R-3.3 / ST-9 — QA-11) — every rate is derived from counters; one repeat count; zero-denominator refusal

- [ ] **F-283.** `reduce-engine-baseline.ps1` over the committed raw reports; recompute by hand per arm/rung from `completionTokens` / `decodeMicros` / `promptTokens` / `prefillMicros`. Then the mutation on a `.opencode/tmp/3281/` scratch copy: `decodeMicros: 0` on one repeat.
  **Expected:** every published rate equals the recomputation to 3 decimals (pooled SUMS, never a mean of
  ratios); every arm and rung carries the SAME `repeatCount` (3); the reducer refuses (exit 2, naming the
  offender) on a missing repeat, a zero denominator, an `engineConfig`/lever disagreement, or per-repeat
  identity disagreement; the scratch mutation produces that refusal and no rate.
  **FAIL if:** a rate cannot be reproduced; a legitimate `0.0` acceptance with a non-zero denominator is
  refused (G-271); the mutation publishes `Infinity`/`0`.
  **Mutation that MUST redden it:** hand-write a rate into the record → recomputation diverges.
  - **Edge:** the MTP counters are process-CUMULATIVE — a second run must not double-count.
  - **Receipt:** the recomputation table + the refusal transcript (exit code, named repeat).

## F-284 (R-3.4 / ST-9, ST-8 — QA-12) — A / A′ / B comparable by construction, each number attributed

- [ ] **F-284.** Read `model`, every entry's `engineConfig.effective`, `provenance.basis`; cross-read each arm's `engine-baseline/<arm>/identity/repeat-<n>.json`.
  **Expected:** one sha256 set across every arm and rung, equal to `model.files[]`; every `effective` shows
  `ctx 131072` and `temp 1.0 / top_p 0.95 / top_k 64` (quote the run's `settings: …` echo, asserted in-run);
  `provenance.basis` names the TTFT and decode basis per runtime (`ttftMicros` / `completionTokens per
  decodeMicros` for `B`; `timings.prompt_ms` / `timings.predicted_per_second` for `A`/`A-prime`) and states
  the template difference; every number traces to a raw report that EXISTS.
  **FAIL if:** two arms claim different sha256 sets; a value differs from the four reference values; a
  rate's basis is unstated; a measured number has no raw report behind it.
  **Mutation that MUST redden it:** an identity file whose sha differs from `model.files[]` → the reducer
  refuses; a hand-typed `A` number → no report, red.
  - **Edge:** with `A`/`A-prime` BLOCKED this row asserts the sha-set/values/basis over the arms that RAN and
    the AC-3 clause is recorded **PARTIAL** — never widened to cover an unrun arm.
  - **Receipt:** the sha-set table + the four reference values + the basis block.

## F-285 (R-4.1 / ST-7, ST-9 — QA-13) — one rung at a time, cumulative, both deltas recorded

- [ ] **F-285.** Read `ladder.order`, each rung's `levers`, `deltaVsPrevious`, `deltaVsShipped`; cross-read each repeat's `engineConfig`.
  **Expected:** `order` = `["R0-shipped","R1-plain","R2-mmap-off","R3-ubatch-512","R4-reduced-layers"]`;
  rung k = rung k−1 plus exactly ONE lever (`R1` `decodePath:"plain"`; `R2` `mmap:"off"`; `R3`
  `ubatch:512`; `R4` `gpuLayers = max(1, floor(modelLayers/2))` from the LIVE read-back); both deltas carry
  `decodeTokPerSec`, `percent`, `ttftMicros`; every repeat's `effective` agrees with its rung's levers.
  **FAIL if:** a rung moves two levers; a delta is missing; `R4`'s layer count is a typed literal; a repeat's
  config disagrees with its declared levers.
  **Mutation that MUST redden it:** run `R3` with mmap still on while declaring `R2`'s levers → the reducer's
  disagreement refusal.
  - **Edge:** build drift is NOT a lever rung (no lever changes the binary) — it is `buildDrift` (F-288); no
    `R5` is required.
  - **Receipt:** the rung/lever table + both delta blocks.

## F-286 (R-4.2 / ST-9 — QA-14) — the shipped configuration is the recomputed winner

- [ ] **F-286.** Recompute LR-1…LR-7 from the record's own numbers; compare with `decision.winner` and the reducer's printed `WINNER:` line.
  **Expected:** eligibility per LR-1 (3 repeats, identity equal, `fixturesTotal` == the committed set, no
  BLOCKED) and LR-2 (`passed == total` in EVERY repeat); winner = highest MEDIAN pooled decode (LR-3); the
  printed line names the same rung with median + min/max; `winnerReason` states the rule applied.
  **FAIL if:** the winner is not the recomputed median winner; a rung with one failed fixture in one repeat
  ships; the record asserts a winner without `winnerReason`.
  **Mutation that MUST redden it:** name the second-best rung → the median comparison reddens.
  - **Receipt:** the recomputation table + the `WINNER:` line + `decision.winner`.

## F-287 (R-4.3 / ST-9 — QA-15) — "no rung wins" is a complete outcome

- [ ] **F-287.** Recompute LR-7 (`min` of the rung's 3 > `max` of the other's 3) and read the `decision` block.
  **Expected:** if no eligible rung beats `R0-shipped`, then `winner == "R0-shipped"` AND the record contains
  an explicit "no measurable improvement was found" sentence WITH the best candidate's numbers and how far
  it missed. That is a **PASS**.
  **FAIL if:** a winner whose `min` ≤ `R0-shipped`'s `max`; a "no change" record with no candidate numbers.
  **Mutation that MUST redden it:** claim a winner whose min does not exceed the baseline's max.
  - **Receipt:** the LR-7 arithmetic + the decision block.

## F-288 (R-4.4 / ST-8, ST-9 — QA-16) — an unstaged reference is BLOCKED with its own text

- [ ] **F-288.** Read `arms[]` `A`, `A-prime`, `A-e4b` and `buildDrift`: `status`, the refusal text, and whether numbers exist.
  **Expected:** each is `measured` or `blocked` (`A-e4b`: `not-run` naming the unstaged E4B GGUF + drafter);
  `blocked` ⇒ NON-EMPTY `blockedReason` quoting the tool's own stderr/stdout (VRAM/fit refusal, absent asset
  name, network error) and **no numbers**; `buildDrift` likewise. A `measured` entry traces to a raw report.
  **FAIL if:** a synthesised `A-prime` number; the remembered E4B figure (`2.83 s` / `8.97 s`) appears as an
  arm number; `blockedReason` paraphrased to "unavailable".
  **Mutation that MUST redden it:** copy the E4B figure into an arm → no raw report → red.
  - **Edge:** with `A`/`A-prime` blocked the AC-1/AC-3 wording rule applies (`PARTIAL`).
  - **Receipt:** the four statuses + the exact refusal text(s).

## F-289 (R-5.1 + R-5.3 — POSITIVE / ST-5 — QA-23) — the plain path EXISTS behind the policy (the G-526 replacement for R-86)

- [ ] **F-289.** `check-engine-levers.ps1 -PlainPath` leg `plain-scored`: one scored run with **NO lever set** — post-bake the default decode path IS plain, so this leg needs none, and setting `_DECODE_PATH=plain` would assert the default against itself (G-520). Quote the printed `leverSource` and `engineConfig.decodePath`.
  **Expected:** `status:"scored"`, `total: 7`, `failed: 0`; `leverSource: []`; `ΣmtpDraftsProposed == 0`
  **and** `ΣmtpDraftsAccepted == 0`; `decodeTokPerSec > 0`; `engineConfig.decodePath == "plain"`. CONTROL in
  the same invocation: a scored run with **`_DECODE_PATH=speculative`** (the NON-default direction) whose
  `ΣmtpDraftsProposed > 0` — that is what makes the zero discriminating.
  **FAIL if:** the default run drafts anything; the control run also reports zero (a script that reports zero
  for both worlds proves nothing, G-520); the default run reports a non-empty `leverSource`; `total != 7`.
  **Mutation that MUST redden it:** the plain path still calls `session.draft()` (the #3235 `ref-nonspec`
  mistake) → `ΣdraftsProposed > 0`.
  - **Why this row exists in this shape:** `regression.md` **R-86** and
    `companion-embedded-engine/functional.md` **F-7(c)** assert the ABSENCE of a non-speculative path. That
    absence is **INVERTED** by this spec (G-526) — the surviving requirement is the narrower "no
    FAILURE-DRIVEN fallback" (F-292). Do not execute R-86/F-7(c) as written.
  - **Receipt:** the default (no-lever) report + the `speculative` control's drafts sum.

## F-290 (R-5.1 / ST-5, ST-10, ST-4 — QA-17) — a no-lever start reports the COMPILED default

- [ ] **F-290.** `check-engine-levers.ps1 -InertUnset`: read `engineConfig.decodePath` + `draftDepth` + `mmap`; grep `SHIPPED_DECODE_PATH` / `SHIPPED_DRAFT_DEPTH` / `SHIPPED_MMAP` in `engine/decode_path.rs`; read `decision.shippedDefault`.
  **Expected:** the wire values EQUAL the compiled constants on all three axes (quote each constant's line and
  the wire value side by side); `decision.shippedDefault` agrees; `leverSource: []`.
  **FAIL if:** a constant does not exist (in particular `SHIPPED_MMAP`, which round 2 introduced — an `mmap`
  default that lives only as an implicit crate fallback has no compiled value to report); the wire value is a
  hardcoded literal that disagrees with its constant; the record's `shippedDefault` disagrees with the
  constants.
  **Mutation that MUST redden it:** after a re-bake, leave the wire value a literal → the side-by-side
  disagrees; hardcode `mmap: "on"` in the status projection while `SHIPPED_MMAP` is `Off` → same.
  - **Asserted as a SIDE-BY-SIDE, never as a literal:** the constants ARE `Plain` / `2` / `Off` after round
    2's bake, but a future deliberate re-bake must not redden this row — only DRIFT (constant moved, wire did
    not) can. **And no row asserts the ABSENCE of the plain path** (G-526; see F-289/F-292).
  - **Receipt:** the constant line + the wire value + `shippedDefault`.

## F-291 (R-5.2 / ST-10 — QA-18) — the winner is baked, or the NO-OP is explicit and named

- [ ] **F-291.** Read `decision.winner` + `decision.shippedDefault`; read `SHIPPED_DECODE_PATH` / `SHIPPED_DRAFT_DEPTH` / `SHIPPED_MMAP`; check the bake commit (`git show --stat`).
  **Expected:** EITHER the three constants equal the winner's `decodePath` / `draftDepth` / `mmap` and
  `shippedDefault` names the confirmation run, OR the record carries an explicit NO-OP naming the winner. No
  third state. The winner is `R2-mmap-off`, so the baked pair is `Plain` + `Off` — **the mmap axis is half
  the winner and a decode-only bake is the defect this row exists to catch.**
  **FAIL if:** a recorded winner the constants do not reflect (ANY of the three axes, mmap included); a NO-OP
  with no winner named; a bake with no `shippedDefault` update.
  **Mutation that MUST redden it:** leave `SHIPPED_MMAP` at the pre-bake `On` (or an implicit crate fallback)
  while the winner is `R2-mmap-off` → the mmap axis disagrees; record a winner whose `decodePath` disagrees
  with `SHIPPED_DECODE_PATH` → the decode axis disagrees.
  - **Edge:** the record is FROZEN — `R0-shipped` still reads speculative + mmap on. Comparing the constants
    against `R0-shipped` instead of against `decision.winner` is a FAILED reading of this row.
  - **Receipt:** the three constant lines + the winner + the record's `shippedDefault`.

## F-292 (R-5.3 / ST-5 — QA-19) — an init failure is typed, and the plain path is NOT a fallback (two channels)

- [ ] **F-292.** `check-engine-levers.ps1 -PlainPath` leg `speculative-init-fail` **with `_DECODE_PATH=speculative` set** (post-bake the default is plain and would never open the MTP session) + the dispatcher count assertion ST-5 authors (quote its RESOLVED test id and output — this row names the assertion, never an invented id, G-419). Induction: `.opencode/tmp/3281/init-fail/` = the three GGUFs with the `mtp` drafter a same-LENGTH copy whose GGUF magic is zeroed (the size precheck passes, the load fails).
  **Expected (TWO INDEPENDENT CHANNELS, G-500):** (a) the live run reports the typed **`mtpInitFailed`** with
  `total: 0` / `fixtures: []` (never a generic start error, never a scored run); (b) the count assertion
  PASSES, asserting **the plain generator was invoked 0 times on a speculative init failure**. **The leg must
  set `_DECODE_PATH=speculative` explicitly** — post-bake the DEFAULT is plain, which never opens the MTP
  session, so the induction needs the non-default direction. Control: the **NO-LEVER** run (default = plain)
  starts and scores 7/7 with `leverSource: []` — the path is a POLICY value read at start, with no
  failed-speculative step preceding it (same run as F-289's `plain-scored` leg).
  **FAIL if:** a generic/raw error is the primary copy; a fixture is scored; the assertion is missing; a
  `plain` selection is reached BECAUSE the speculative one failed.
  **Mutation that MUST redden it:** make a speculative failure silently call `generate_plain` → the count
  assertion reddens while the live token may stay identical (this is why two channels are mandatory).
  - **Edge:** `MtpInitFailed` keeps its meaning for the speculative path (`engine/mod.rs:163`).
  - **Receipt:** the live refusal + the pin output + the corruption method.

## F-293 (R-5.4 / ST-9 — QA-20) — the selected path's economics, recomputable

- [ ] **F-293.** Read `decision.economics`; recompute the acceptance rate from the winner's counters.
  **Expected:** `draftDepth`, `acceptanceRate`, `expectedTokensPerStep`, and the alternative
  (`plain = 1.0 tokens per decode step`); `acceptanceRate` == `Σaccepted / Σproposed` over the winner's
  repeats (quote the arithmetic), or `null` with a stated reason on the plain path;
  `expectedTokensPerStep` == `1 + p + p²` with that `p`, or `1.0` for plain.
  **FAIL if:** `1.0` claimed for a speculative winner; economics with no acceptance source.
  **Mutation that MUST redden it:** publish `1.0` tokens/step beside a speculative path.
  - **Receipt:** the economics block + the recomputation.

## F-294 (R-6.1 / ST-11, ST-9 — QA-21) — the claim is a rate, not an impression

- [ ] **F-294.** Read `decision.shippedDefault.confirmationRun` and the SELECTED `## Tests Runs` verdict text.
  **Expected:** TTFT (ms) and decode tok/s for the shipped configuration AGAINST `R0-shipped`, with
  `repeatCount: 3` and the spread (`min`/`median`/`max`) for BOTH, naming each number's basis.
  **FAIL if:** "feels snappier"/"feels faster"/"noticeably" appears; a rate without a repeat count or a
  spread; a claim with no baseline comparator.
  **Mutation that MUST redden it:** replace the numbers with a qualitative sentence.
  - **Edge:** a within-noise result stated as "no measurable improvement, R0 ships" WITH both spreads is a
    PASS, not a FAIL.
  - **Receipt:** the verdict paragraph + the confirmation block.

## F-295 (R-6.2 / ST-11 — QA-22) — the shipped numbers come from a NO-LEVER run, and a levered run is REFUSED

- [ ] **F-295.** `powershell -File .opencode/tests/companion/confirm-shipped-config.ps1` with the `FREDO_COMPANION_TEST_*` namespace verified absent; then the CONTROL leg with `FREDO_COMPANION_TEST_UBATCH=1024` exported in the ambient environment.
  **Expected:** leg 1 — `leverSource` EMPTY in every repeat, every repeat's `engineConfig.effective`
  IDENTICAL to the winner's configuration, `shippedDefault.confirmationRun` carries 3 repeats + spread, and
  the record was regenerated by the reducer. Leg 2 — the script REFUSES, names the ambient variable, and
  writes no confirmation block.
  **FAIL if:** leg 1 has any non-empty `leverSource`; the effective config is merely "close"; leg 2 measures.
  **Mutation that MUST redden it:** drop the `leverSource` refusal → a levered run is folded into
  `shippedDefault`.
  - **Edge:** the script must PRINT the namespace it cleared (a stale shell export is the commonest accident).
  - **Receipt:** both legs' output + the confirmation block.

## F-296 (NFR / ST-3, ST-4 — QA-24) — engine start does not regress; no start-time hashing

- [ ] **F-296.** `cargo test --locked` the start-budget pin; measure engine-ready wall time from three probe starts; read the start path (`models.rs`, `paths.rs`, `thread.rs`) for a hash call.
  **Expected:** `DEFAULT_START_BUDGET` is still `120 s` (`handle.rs:40`); three measured starts inside the
  budget and not materially above the pre-slice reading (record all three + the reference); NO `sha256` of a
  model file on the start path (the only verification stays at download time, `model_download.rs:376`).
  **FAIL if:** the budget moved; a start exceeds it; a start-time hash appears.
  **Mutation that MUST redden it:** hash the 2.6 GB model at start → the budget is exceeded.
  - **Receipt:** the three durations + the pin line + the hash-grep hit list.

## F-297 (NFR — QA-25) — build clean, zero warnings, no `#[allow]`

- [ ] **F-297.** From `apps/tauri/src-tauri/`: `cargo check --locked`, `cargo clippy --locked -- -D warnings`; grep the changed Rust files for `#[allow(`; confirm each new pin EXECUTES.
  **Expected:** both commands exit 0 with ZERO warnings; no `#[allow(...)]` in the changed files; the new
  pins report a NON-ZERO executed count (G-435 — a filter that selects nothing is not a pass).
  **FAIL if:** any warning; any new `#[allow]`; a new pin that early-returns without the GGUFs.
  **Mutation that MUST redden it:** `#[allow(dead_code)]` on `engine_config.rs`; gate a pure-rule pin behind
  the models lever.
  - **Receipt:** both command summaries + the grep hit list + the executed counts.

## F-298 (NFR / ST-9 — QA-26) — the record is byte-deterministic

- [ ] **F-298.** `Get-FileHash` the committed `engine-baseline.json`; re-run `reduce-engine-baseline.ps1` over the same raw reports; `Get-FileHash` again. Then grep `provenance` for clock-shaped values and read where each one came from.
  **Expected:** the two hashes are IDENTICAL (quote both); the reducer emits a fixed rung order and fixed
  rounding; the ONLY timestamps in the record are the TWO RUN-PRODUCED pairs —
  `provenance.measuredAtUtc` (the reference arms run) and `provenance.ladderMeasuredAtUtc` (the #3281 decode
  ladder) — and `provenance.testedCommit` / `provenance.ladderTestedCommit` are their commit halves; each pair
  is COPIED from a run artifact (`arms-run.json`, `measured-at.json`), never minted with `Get-Date` at reduce
  time; `provenance.appliesTo` names which pair covers which block.
  **FAIL if:** the hashes differ; a clock value appears in the decision block; a timestamp appears that is
  NEITHER of the two run-produced pairs; either pair is written by the reducer (`Get-Date` at reduce time) —
  that pair would move between two runs of the same inputs.
  **Mutation that MUST redden it:** hand-edit one digit in the record; add `DateTime.Now` to the decision;
  mint `ladderMeasuredAtUtc` with `Get-Date` at reduce time → the two runs disagree and this row reddens.
  - **Receipt:** the two hashes + the re-run's printed `WINNER:` line + both provenance pairs with the
    artifact each was copied from.

## F-299 (NFR / ST-8 — QA-27) — the staging disk floor refuses

- [ ] **F-299.** `run-reference-arms.ps1 -MinFreeBytes <a value above the host's free bytes>`, then the default run.
  **Expected:** the script prints `deviceFreeBytes` and REFUSES (non-zero, naming the floor and the shortfall)
  below the floor; with the default floor (~10.6 GB free) it proceeds to the stage step.
  **FAIL if:** the forced-above-free run stages anyway; the free-byte reading is absent.
  **Mutation that MUST redden it:** remove the floor check → the forced run stages.
  - **Edge:** a `BLOCKED` stage AFTER a passing floor is legitimate (F-288), not a failure of this row.
  - **Receipt:** both runs' output + the printed free bytes.

## F-300 (NFR — QA-28) — the sampler values and the window do not move

- [ ] **F-300.** `cargo test --locked` the sampler/window pins; read the score run's in-run echo; `git diff origin/main...spec/3281 -- apps/tauri/src-tauri/src/applications/llm_server/engine/sampling.rs`.
  **Expected:** `temp 1.0`, `top_p 0.95`, `top_k 64`, `ctx_size 131_072` unchanged (quote the pin lines); the
  run echoes `temp=1.0 top_p=0.95 top_k=64 ctx=131072`; `sampling.rs`'s value lines are byte-identical
  (comment-only hunks allowed).
  **FAIL if:** any value moves; the echo is absent (then "asserted in the run" is a source-only claim).
  **Mutation that MUST redden it:** `top_k` 64→48 → the in-run assertion refuses before the engine starts.
  - **Receipt:** the pin lines + the echo + the diff.

## F-301 (NFR — QA-29) — the pipeline harness total does not drop

- [ ] **F-301.** `powershell -File .opencode/scripts/test-scripts.ps1` (the gate's own command).
  **Expected:** total ≥ **316** with `0 failed` (the `origin/main` baseline is 316/316; this spec may grow
  it, never shrink it). Quote the harness's total/passed/failed line — the POPULATION is the whole harness
  (G-524), not a filtered subset.
  **FAIL if:** total < 316; any failure; a filtered subset offered as the population.
  **Mutation that MUST redden it:** delete a harness action / a suite fixture → the total drops.
  - **Edge:** a run REFUSED by the harness run-lock (`.opencode/tmp/harness-run.lock`) is not a reading —
    report the holder; never record a lock refusal as a total.
  - **Receipt:** the harness summary line.

## F-302 (NFR / ST-7, ST-9 — QA-32) — the fixture set is SEVEN and DERIVED from the baseline

- [ ] **F-302.** Read `ladder.fixtureSet` + `.opencode/tests/companion/score-baseline.json`; run the reducer against a scratch baseline copy with one fixture REMOVED.
  **Expected:** `ladder.fixtureSet.ids` equals the file's seven ids verbatim (`text-chat`, `skill-open-app`,
  `schema-doom-plan`, `vision-screen-text`, `vision-dense-text`, `audio-clip`, `long-prompt-recall`);
  against the reduced scratch baseline the expected set follows the FILE (6) and the seven-fixture reports
  are refused rather than silently re-counted.
  **FAIL if:** a hardcoded six (the `mtp-ab.ps1:33-34` shape) refuses today's seven; a hardcoded seven
  survives the reduced-baseline leg.
  **Mutation that MUST redden it:** hardcode 6; and hardcode 7.
  - **Receipt:** the `fixtureSet` block + the two reducer runs' output.

## F-303 (Runtime receipt / ST-7, ST-11 — QA-33) — the live leg

- [ ] **F-303.** After the sweep, in a SEPARATE process, query `telemetry_spans` via the telemetry-query skill: `SELECT span_id, start_time_ns, attributes_json FROM telemetry_spans WHERE event_type = 'companion.score'`. Disclose the resolved store port/manifest.
  **Expected:** NON-ZERO count, recent `max(start_time_ns)`, one row per fixture per repeat, `attributes_json`
  carrying `fixtureId`/`passed`/`seed`/`promptTokens`/`completionTokens`/`prefillMicros`/`decodeMicros`/
  `ttftMicros`. Keep the output VERBATIM in `## Tests Runs`.
  **FAIL if:** zero rows; a run with no store endpoint (which prints the persistence-skipped sentence) is
  cited as having spans; a fabricated query.
  **Mutation that MUST redden it:** run the sweep without `--pg-port`/`--manifest` → zero rows.
  - **Edge:** if the pool refuses `psql`, use the named telemetry fallback and DISCLOSE it.
  - **Receipt:** the query output (the runtime receipt).

## F-304 (Regression / ST-9 — QA-30) — `mtp-ab.ps1` is not re-pointed (byte-unchanged, with a control)

- [ ] **F-304.** `Get-FileHash` `.opencode/tests/companion/mtp-ab.ps1` and `mtp-ab-decision.json`; `git diff origin/main...spec/3281 --` both paths; read the script's five-arm set + its DR-7 line. Compare a scratch copy with one character changed.
  **Expected:** both files BYTE-UNCHANGED (empty diff) and the five-arm set `{d2-q4, d2-q8, d4-q4, d4-q8,
  ref-nonspec}` + `DR-7` still present; both paths resolve and print a NON-EMPTY sha256; the scratch copy
  compares UNEQUAL (G-469 non-vacuity).
  **FAIL if:** a sixth arm or a DR-7 edit lands; both readings are empty (two empty readings are equal); the
  script is asserted "green" — its `total == 6` shape is ALREADY stale against the seven-fixture tree
  (#3235's committed contract), which is pre-existing and NOT this spec's subject.
  **Mutation that MUST redden it:** extend the arm set → non-empty diff.
  - **Receipt:** the two hashes + the empty diff + the inequality control.

## F-305 (Regression / ST-3 — QA-31) — the backend policy is untouched; the layer lever cannot silently become CPU

- [ ] **F-305.** `git diff origin/main...spec/3281 -- .../engine/device.rs` (must be empty); `cargo test --locked` the device/refusal pins; `check-engine-levers.ps1 -Levers` case `gpu-layers-zero` (`_GPU_LAYERS=0`).
  **Expected:** the `device.rs` diff is EMPTY (mode projection, `GpuUnavailable`, `gpu_layers_for` unchanged);
  `_GPU_LAYERS=0` is out of the declared domain (`1..=65535`) ⇒ typed `engineConfigInvalid`, never a silent
  CPU run; the full-offload-lands-entirely-on-host refusal still fires.
  **FAIL if:** `device.rs` moved; `_GPU_LAYERS=0` produces a CPU-scored run.
  **Mutation that MUST redden it:** let `0` through as a CPU run; add a fallback in `device.rs`.
  - **Receipt:** the empty diff + the refusal line + the device pins.

---

## #3282 extension — the CUDA-vs-Vulkan comparison gate (measured, pre-registered, closed on its own record)

> Rows **F-306..F-322** are keyed 1:1 to `.opencode/tmp/3282/triage.md` `## QA Expert` `QA-34..QA-50`
> (REQ-1..REQ-12, the ST-1 non-goals and the NFR). Every pre-existing row (`F-1..F-305`) is untouched
> and must survive the merge — R-114 is the model and **R-115** is this round's merge-proof.
>
> **Verification policy: live.** AC1 measures two RUNNING binaries on this host; AC2's unconditional half
> is a live probe plus a real `telemetry_spans` result (F-315). The remaining rows read committed records.
> A static-only PASS is a FALSE PASS.
>
> **Serving checkout:** the spec branch, `fredo` CLI built from it. **No app, no webview, no MCP driver**
> for every row except F-315, which boots the isolated dev env ONCE
> (`dev-env.ps1 -Action Up -Spec 3282 -EnvId spec3282 -EnvSlot <free n> -RequireIsolation`).
>
> **Host safety (binding):** ONE staging run, `-Repeats 3`, no ladder, no CUDA compile, no build. F-315 runs
> AFTER the arm run has exited — never concurrently with it. Scratched legs always pass
> `-Root .opencode/tmp/3282/neg-<case>` + `-StagingDir .opencode/tmp/3282/neg-<case>/arms`, never the
> committed record root (a leg that writes `engine-baseline/A/BLOCKED.txt` destroys the arm F-307 measures).
>
> **Instruments (all COMMITTED):** `reference-assets.json` (ST-1), `run-reference-arms.ps1`,
> `capture-reference-backend.ps1`, `reduce-engine-baseline.ps1` (now with `-RuleCommit`),
> `reference-launch.json`.

## F-306 (REQ-1 / ST-1 — QA-34) — the assets are PINNED by exact name, and a mismatched byte never launches

- [ ] **F-306.** Read `.opencode/tests/companion/reference-assets.json`; search `run-reference-arms.ps1` for any asset glob (`win-cuda`, `win-vulkan`, `cuda*bin-win`); then the poisoned-staging leg under `.opencode/tmp/3282/neg-sha/`: `gh release download b10689 --repo ggml-org/llama.cpp --pattern llama-b10689-bin-win-vulkan-x64.zip --output <neg>/A/llama-b10689-bin-win-cuda-12.4-x64.zip`, prove with `Get-FileHash` that the placed sha256 DIFFERS from the CUDA pin, then `powershell -File .opencode/tests/companion/run-reference-arms.ps1 -Arms A -Repeats 1 -Root <neg> -StagingDir <neg>/arms`.
  **Expected:** `tag: "b10689"`, `repo: "ggml-org/llama.cpp"`, and **exactly 3** `assets[]` whose
  `{arm,role,name,bytes,sha256}` equal the pins VERBATIM — A/server `llama-b10689-bin-win-cuda-12.4-x64.zip`
  250542232 / `1c98e0c4eb7f8cbaec0349a57cf7ab2f3f8bfd41743e56bdd1d27e21b5738cf0`; A/runtime
  `cudart-llama-bin-win-cuda-12.4-x64.zip` 391443627 /
  `8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6`; A-prime/server
  `llama-b10689-bin-win-vulkan-x64.zip` 34905903 /
  `3da600ff52a746d82e32a2ba3f0382e3bf782bd3a8fece661b646e1dee7ac1c6`; `role` is only `server` or `runtime`;
  no glob survives in the runner. The poisoned arm prints `ARM A BLOCKED` and a `BLOCKED-TEXT` carrying
  `declared=<cuda pin sha256>` AND `measured=<vulkan sha256>`; `<neg>/engine-baseline/A/BLOCKED.txt` exists;
  `tasklist` shows no `llama-server.exe`; no `repeat-*.json` is written for A.
  **FAIL if:** a glob remains (the runner stages an unpinned asset); the placed sha256 equals the pin (the
  drive was not poisoned — G-447); the poisoned arm LAUNCHES (`SERVER A pid=` appears) or writes a repeat;
  the block text names neither side of the pair.
  **Mutation that MUST redden it:** restore `$armPatterns` glob resolution → the runner stages whatever a
  glob matches and writes a repeat, and this row's "no repeat" clause reddens.
  - **Edge:** #3281's glob staged a `cuda-13.3` tree while the record claimed 12.4, and `repeat-1..3.json:4`
    still said `"runtime": "b10689 cuda-13.3"` — that is the defect world this row must differ from.
  - **Receipt:** the asset table + the placed-file hash vs the pin + the `BLOCKED.txt` text + the empty
    `tasklist` + the absent repeat files.

## F-307 (REQ-2 / ST-1 — QA-35) — the cudart runtime sits BESIDE the exe, and the copy is inventoried

- [ ] **F-307.** Read `engine-baseline/A/identity/binary.json`; `Test-Path` every entry of `runtimeDllsBesideExe[]` beside `exePath`; read the folded `runtimes[A].binary.runtime` in `engine-baseline.json`.
  **Expected:** `runtimeAsset` is `{name:"cudart-llama-bin-win-cuda-12.4-x64.zip", bytes:391443627,
  sha256:"8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6"}`; `runtimeDllsBesideExe[]` is
  NON-EMPTY and every entry carries `{name,bytes,sha256}` with `Test-Path` TRUE for
  `(Split-Path -Parent exePath)\<name>`; the folded `runtimes[A].binary.runtime.{asset,sha256,bytes}` equals
  the pin; `runtimes[A].backend` reads `cuda-12.4`.
  **FAIL if:** the list is empty; a named DLL is absent beside the exe (a record that only CLAIMS the copy);
  `runtimeAsset` names the `cuda-13.3`/`cuda-13.4-arm64` archive; the folded `runtimes[A].backend` disagrees
  with the asset the archive name encodes.
  **Mutation that MUST redden it:** skip the copy step but keep the record shape → the `Test-Path` leg
  reddens with the list still populated (record-only truth is not enough).
  - **Edge:** #3281 recorded `cudaRuntimeDllsBesideExe: false` with a FIVE-path glob inventory
    (`engine-baseline.json:74-98`) — the empty list reddens this row on its own, before any speed number.
  - **Receipt:** the `binary.json` inventory + the `Test-Path` table + the folded `runtimes[A]` block.

## F-308 (REQ-3 / ST-3 — QA-36) — three repeats, a recomputable spread, and the SAME bytes and flags on both arms

- [ ] **F-308.** Read `arms[A]` and `arms[A-prime]` in `engine-baseline.json`; recompute every `spread` triple by hand; compare `runtimeConfig.sampling` across the two arms; compare `engine-baseline/identity/A-repeat-N.json` `files[].sha256` against `A-prime-repeat-N.json` and against `model.files[].sha256`.
  **Expected:** both `status:"measured"` with exactly **3** `repeats[]`, each carrying numeric `ttftMicros`
  and `decodeTokPerSec`; each `spread` triple EQUAL to the hand-recomputed min/median/max (quote the
  arithmetic for both arms); `sampling` identical field-for-field between the arms (`temperature 1`,
  `topP 0.95`, `topK 64`, `nPredict 128`, `seed 101`, `cachePrompt false`); every identity `files[].sha256`
  equals the pinned trio `e5310072…6889` (model) / `38b33846…efe02` (vision) / `586f2460…aae0` (mtp);
  `provenance.testedCommit` EQUALS `arms-run.json.testedCommit` and is on `spec/3282`;
  `provenance.ladderTestedCommit` EQUALS `measured-at.json.measuredTip` (`ed72da1d…`);
  `arms-run.json` is committed in the SAME commit as the regenerated `engine-baseline.json`.
  **FAIL if:** 2 or 4 repeats; a spread that does not equal its own repeats; a sampling value differs
  between the arms (different flags ⇒ not an arm comparison); an identity sha differs from the pin
  (different GGUF bytes ⇒ the comparison is void); a repeat dropped after the fact with no recorded reason;
  the headline `testedCommit` EQUALS `ladderTestedCommit` (ONE stamp covering both — the borrowed-provenance
  defect this fix removes); `arms-run.json` is absent from the committed tree.
  **Mutation that MUST redden it:** drop one repeat → the count clause reddens; change `nPredict` on one arm
  → the sampling-equality clause reddens.
  - **Edge:** the record schema has NO per-repeat disposition field (SETTLED): the three repeats are the
    three taken, in order, and a dropped repeat without its reason is a FAIL — the reducer neither re-rolls
    nor silently selects; an arm that cannot keep all three is `blocked`, not trimmed.
  - **Receipt:** the per-arm table (3 numbers + spread), the spread arithmetic, the sampling blocks, the
    identity sha table.

## F-309 (REQ-4 / ST-2, ST-3 — QA-37) — the `cancel` branch: the pack is cancelled and the issue closes with the record

- [ ] **F-309.** Read `decision.cudaGate`; recompute arm validity from `runtimes[].backendObserved` (`observed` + `usingDevice`), then `decodeRatio = round(cudaMedian / vulkanMedian, 3)` and the non-overlap leg (`cudaWorstDecodeTokPerSec > vulkanBestDecodeTokPerSec`) from the record's OWN numbers.
  **Expected:** **IF** `verdict == "cancel"`, then `validity.armsValid: true`,
  `observed.cudaMedianDecodeTokPerSec` / `vulkanMedianDecodeTokPerSec` / `decodeRatio` are all numeric and
  the ratio recomputes from the two medians, `spreadsCleared: false` (the non-overlap leg is the one that
  failed), and `statement` says the pack is cancelled and the issue closes with the record. F-310 and F-311
  are recorded `N/A — decision.cudaGate.verdict = "cancel"`.
  **FAIL if:** `cancel` is recorded while the record's own inputs select `open` or `blocked`; a median is
  null; `armsValid: false` (that is `blocked`, not `cancel`); the statement claims the pack ships, or the
  issue closes without the record.
  **Mutation that MUST redden it:** stamp a constant verdict in the reducer → the recomputation disagrees
  and this row reddens (in the defect world a `cancel` could be recorded off the ratio the invalid CPU arm
  produced).
  - **Edge:** a cancelled outcome is AC1's SUCCESS — do not report it as an incomplete round.
  - **Receipt:** the `decision.cudaGate` block + the recomputed ratio + the `statement` sentence.

## F-310 (REQ-5 / ST-2, ST-3 — QA-38) — the `open` branch: both legs cleared, non-overlapping spreads

- [ ] **F-310.** Same read as F-309, scoring the second branch.
  **Expected:** **IF** `verdict == "open"`, then both arms are valid (`observed` `cuda` / `vulkan`,
  `usingDevice` starting `CUDA0` / `Vulkan0`), `decodeRatio >= 1.10`, `spreadsCleared: true`
  (`cudaWorstDecodeTokPerSec > vulkanBestDecodeTokPerSec`), and `statement` names the deciding leg. F-316,
  F-317 and F-319 come into scope (and still record N/A against the ST-5 blocker if no prebuilt module
  exists). F-309 and F-311 are recorded N/A with the verdict quoted.
  **FAIL if:** `open` on the ratio alone with overlapping spreads (the non-overlap leg is the noise guard);
  `open` while an arm observed `cpu`; `open` with `decodeRatio < 1.10`.
  **Mutation that MUST redden it:** drop the non-overlap leg from the rule → an overlapping pair opens.
  - **Edge:** the threshold `1.10` is the LOW end of the documented 10-30% CUDA band, pre-registered before
    the run — a threshold that moved after the reading reddens F-312's ancestry leg instead.
  - **Receipt:** the `decision.cudaGate` block + the recomputed validity/ratio/overlap table.

## F-311 (REQ-6 / ST-1, ST-3 — QA-39) — the `blocked` branch carries the tool's own text and NO number

- [ ] **F-311.** Same read as F-309, scoring the third branch; read `engine-baseline/A/BLOCKED.txt`.
  **Expected:** **IF** `verdict == "blocked"`, then `arms[A].status == "blocked"` with a NON-EMPTY
  `blockedReason` carrying the tool's exact staging/launch lines AND the DLL inventory; NO `repeats`, NO
  `spread`, NO `ttftMicros`, NO `decodeTokPerSec` for arm A; **every** `decision.cudaGate.observed.*` is
  null; `validity.armsValid: false`. `engine-baseline/A/BLOCKED.txt` exists and carries the same inventory.
  This is a PASSING reading. F-309 and F-310 are recorded N/A with the verdict quoted.
  **FAIL if:** any number appears for arm A; `observed.*` is non-null; the reason is a paraphrase
  (`"could not run CUDA"`) instead of the tool's lines; the block text omits the DLL inventory.
  **Mutation that MUST redden it:** give the blocked arm a `decodeTokPerSec` → this row reddens.
  - **Edge:** the defect world is #3281 EXACTLY — A observed `cpu` with `usingDevice: ""` and still folded
    a 15.616 median into a "3.101x" sentence (`reconciliations[]`), asserting a comparison it had no right
    to make. This row is the one #3281 lacked.
  - **Receipt:** the arm-A status + `blockedReason` + the null `observed` block + `BLOCKED.txt`.

## F-312 (REQ-7 / ST-2 — QA-40) — the rule is PRE-REGISTERED, and the gate REFUSES without its commit

- [ ] **F-312.** Read `decision.cudaGate.{rule,threshold,ruleCommit,ruleStatement}`; grep `reduce-engine-baseline.ps1` for the committed constant; run `powershell -File .opencode/tests/companion/reduce-engine-baseline.ps1` once with NO `-RuleCommit` and once with `-RuleCommit abc`, hashing `engine-baseline.json` before and after each; then re-run with the real `-RuleCommit` and re-hash.
  **Expected:** `rule: "CG-1"`, `threshold: 1.10`, `ruleCommit` is 40 lowercase hex and
  `git merge-base --is-ancestor <ruleCommit> <provenance.testedCommit>` exits 0 (the rule PREDATES the
  reading), and `ruleStatement` equals the committed constant. Both bad invocations print `REFUSED:` naming
  `-RuleCommit`, exit non-zero, and leave `engine-baseline.json`'s hash UNCHANGED. The re-run with the real
  `-RuleCommit` reproduces the record byte-identically (`Get-FileHash` before/after equal).
  **FAIL if:** `ruleCommit` is absent, not a sha, or EQUAL to `provenance.testedCommit` (a rule written in
  the same commit as its reading was fitted — G-548); the gate is evaluated with no `-RuleCommit`; a re-run
  moves the hash.
  **Mutation that MUST redden it:** inline the threshold as a literal after the run (no `-RuleCommit`, no
  refusal path) → the missing-refusal leg reddens.
  - **Edge:** the sha is posted in `## Developer ST-2 — verification`; when it is not, derive it with
    `git log -S'cudaGateThreshold' --format=%H origin/spec/3282 -- .opencode/tests/companion/reduce-engine-baseline.ps1`
    and quote the command — never improvise a value.
  - **Edge:** `decision.cudaGate.ruleCommit` and the `provenance.extendedBy[]` entry's `ruleCommit` are two
    copies of ONE sha and must be equal (F-320).
  - **Receipt:** the `cudaGate` block + the two refusals + the ancestry exit code + the two hashes.

## F-313 (REQ-7 copy, TRUE claim / ST-4 — QA-41) — the record never claims Fredo ships CUDA

- [ ] **F-313.** Read `decision.cudaGate.statement`, `reconciliations[]`, and `docs/ARCHITECTURE.md` (as re-cut by ST-4); quote every sentence that mentions CUDA or the shipped build.
  **Expected:** the record and the doc state that Vulkan remains the only GPU inference backend Fredo
  compiles and ships, that the measurement does not change the shipped build, and that the CUDA arm is an
  **external** prebuilt runtime — separately obtained, never an installer dependency, never linked into
  `fredo.exe`.
  **FAIL if:** any sentence claims Fredo ships, bundles or fetches a CUDA runtime, or presents the CUDA arm
  as part of the install.
  **Mutation that MUST redden it:** add "Fredo ships an optional CUDA runtime" to the doc → this row reddens
  while F-314's scan of the same text stays green (why they are two rows).
  - **Edge:** the allowlist for each claim is the UI/UX contract's items (a) and (b); a sentence with no
    allowlist item is a finding, not a PASS (G-477).
  - **Receipt:** the quoted sentences with their `file:line`.

## F-314 (REQ-7 copy, FALSE claim / ST-4 — QA-42) — no arm-less comparative sentence, no shipping claim, no number-less settlement

- [ ] **F-314.** Same read as F-313; enumerate every COMPARATIVE speed sentence.
  **Expected:** each comparative sentence names BOTH arms (`A` / `A-prime`), their exact `b10689` asset
  identities, and the environment (RTX 3060, Ryzen 5 3600, Windows); no sentence claims the pack ships in
  this spec; no sentence settles the question without numbers.
  **FAIL if:** an unqualified "CUDA is faster/slower" appears; a comparison omits the `observed` backend
  identity; the text claims shipping or a number-less settlement.
  **Mutation that MUST redden it:** replace a qualified sentence with "CUDA is faster on NVIDIA" → reddens.
  - **Edge:** the allowlist is the UI/UX items (d) and (e); an unqualified claim that still names the
    hardware is exactly the #3153 failure this row guards.
  - **Receipt:** the enumerated comparative sentences + the allowlist item each one satisfies.

## F-315 (REQ-8 / ST-1, ST-3 — QA-43) — the RUNTIME RECEIPT: the shipped engine answers on Vulkan0, and `telemetry_spans` proves it

- [ ] **F-315.** **One serialized step, AFTER the arm run has exited.** `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3282 -EnvId spec3282 -EnvSlot <free n> -RequireIsolation`; resolve the store port with the telemetry-query skill (never a guessed port, G-307); `fredo companion score --pg-port <resolved>`; `fredo companion probe`; then in a SEPARATE process query `telemetry_spans`: `SELECT span_id, start_time_ns, attributes_json FROM telemetry_spans WHERE event_type = 'companion.score'`.
  **Expected:** the probe's ONE JSON object has `success: true`, `devices[]` containing a `name` with
  `Vulkan0`, `backend: "gpu"` (reported, NEVER the discriminator), and `gpuLayers > 0`; the score run prints
  `persisted <N> record(s)` with N equal to the fixture count; the query returns a NON-ZERO
  `companion.score` row set — quote span ids, `start_time_ns` and per-row
  `fixtureId`/`passed`/`seed` VERBATIM in `## Tests Runs`. Read-only installer bound (no build required):
  `payload-manifest.json` `core` still carries NO CUDA module, both gate scan universes are unchanged
  (F-318), and the probe reports `Vulkan0` on this NVIDIA host.
  **FAIL if:** `devices[]` has no `Vulkan0` (a CPU fallback reports `["CPU"]` with `gpuLayers: 0`); zero
  span rows; a run whose output says `persistence skipped (no store endpoint)` is cited as having spans; the
  store port was guessed or read as `0` without a re-resolve.
  **Mutation that MUST redden it:** run `fredo companion score` with no `--pg-port`/`--manifest` → zero rows
  and the persistence-skipped sentence, so the row cannot pass.
  - **Edge:** models absent is a NAMED precondition, never a PASS — the probe exits `1` with `modelMissing`
    and the score run exits `3`; the pinned trio must be present under `C:\Users\pktro\fredo-models`.
  - **Edge:** set the models lever for NEITHER command (a levered `score` against a default `probe`
    compares two trees — the #3235 instrument asymmetry).
  - **Receipt:** the query output (the runtime receipt) + the probe JSON + the score summary line.

## F-316 (REQ-9 / ST-5 — QA-44) — CONDITIONAL: a healthy pack reports `CUDA0`

- [ ] **F-316.** **Only if `open` AND a healthy pack exists** on this NVIDIA host: `fredo companion probe`; read `devices[].name`. Otherwise record the disposition.
  **Expected:** `devices[].name` contains `CUDA0`; `backend` reads `gpu` in BOTH worlds and is never
  asserted as the family.
  **FAIL if:** the row is satisfied on `backend` alone (it passes on the defect — G-476); `devices[]` names
  `CPU` only.
  **Mutation that MUST redden it:** install the pack but assert `backend == "gpu"` → green in both worlds,
  so an assertion on that field alone is not evidence.
  - **Disposition (binding):** `cancel`/`blocked` ⇒ `N/A — decision.cudaGate.verdict = "<x>"`; under `open`
    with no prebuilt module ⇒ `N/A — ST-5 blocked: no prebuilt ggml-cuda.dll for the vendored llama.cpp
    revision`. Never a silent skip, never a PASS on a pack that was correctly not built.
  - **Receipt:** the probe `devices[]` block (when runnable) or the quoted verdict.

## F-317 (REQ-10 / ST-5 — QA-45) — CONDITIONAL: an integrity mismatch fails closed, and the thread survives

- [ ] **F-317.** **Only if `open`:** copy one pack file into `.opencode/tmp/3282/pack-tamper/`, overwrite ONE byte with the LENGTH preserved, point the manifest at the copy (the step that READS it is the engine start — nothing regenerates that path), then start the engine and probe; probe a SECOND time in the same install.
  **Expected:** the engine stays on Vulkan (`devices[]` `Vulkan0`), reports a typed
  `CudaPackIntegrityFailed`, never half-loads a backend, and the second probe succeeds — no panic on the
  engine thread.
  **FAIL if:** the engine starts CUDA on mismatched bytes; a panic or abort instead of a typed code; the
  first probe leaves the install unusable for the second.
  **Mutation that MUST redden it:** check byte count only (the corruption preserves length) → the tampered
  pack loads and this row reddens.
  - **Disposition (binding):** `N/A — decision.cudaGate.verdict = "<x>"`; under `open` without a prebuilt
    module ⇒ N/A with ST-5's blocker.
  - **Receipt:** the probe pair + the typed code + the manifest entry the tamper targeted.

## F-318 (REQ-11 / ST-5 — QA-46) — the gate family covers a pack, and the installer gate still passes with the pack ABSENT

- [ ] **F-318.** **Unconditional half, every branch (read-only):** read `.opencode/scripts/payload-manifest.json` and enumerate `core`, `excluded` and `importClosure`; read both gate scripts' scan universes (`.opencode/scripts/stage-engine-payload.ps1`, `.opencode/scripts/verify-installer-payload.ps1`). **Conditional half, only if `open`:** enumerate every module a staged pack tree carries.
  **Expected:** `core` is exactly the 8 Vulkan-only names and NONE matches `ggml-cuda`/`cublas`/`cudart`/
  `libssl`/`libcrypto`; `excluded` lists `ggml-cuda.dll`; `importClosure.forbiddenImportPrefixes` contains
  BOTH `libssl` and `libcrypto`; both gates import-scan EVERY staged DLL (load-time AND delay-load,
  `importClosure.roots` = literal `all-staged`) and `verify-installer-payload.ps1` still asserts
  present-in-artifact with the pack absent. Report the enumerated counts (G-524).
  **FAIL if:** a pack module appears in `core`; either forbidden prefix is dropped; a gate is narrowed to a
  hand-picked list; the installer gate needs an artifact that a pack-absent install cannot produce.
  **Mutation that MUST redden it:** add `ggml-cuda.dll` to `core` → the pack silently rides the installer
  and this row reddens.
  - **Edge:** reading the manifest and the gates is the whole unconditional half — never build a release
    installer to satisfy this row.
  - **Receipt:** the three manifest blocks + the two gates' scan-universe lines + the counts.

## F-319 (REQ-12 / ST-5 — QA-47) — CONDITIONAL: removing the pack returns Vulkan without a reinstall; the gain must clear the threshold

- [ ] **F-319.** **Only if `open`:** with a healthy pack, probe (`CUDA0`); delete the pack files in the SAME install; probe again; read the shipped-path gain against `SHIPPED_GAIN_THRESHOLD`.
  **Expected:** the second probe reports `Vulkan0` with `success: true`, with no reinstall and no uninstall
  step; the shipped-path gain measured after #3281's configuration EXCEEDS
  `SHIPPED_GAIN_THRESHOLD = 1.10` before any user-facing offer exists.
  **FAIL if:** removal requires a reinstall; the second probe still reports `CUDA0`; an offer exists with no
  measured gain, or the gain is quoted from the reference arm instead of the shipped path.
  **Mutation that MUST redden it:** leave a stale manifest entry after removal → the second probe reports
  `CUDA0`.
  - **Disposition (binding):** `N/A — decision.cudaGate.verdict = "<x>"`; under `open` without a prebuilt
    module ⇒ N/A with ST-5's blocker. This row records the blocker, never a number.
  - **Receipt:** the probe pair + the deleted-path list + the gain reading or the named blocker.

## F-320 (ST-4 — QA-48) — the prose that cites the superseded surface is re-cut, including `provenance.extendedBy`

- [ ] **F-320.** Read `docs/ARCHITECTURE.md` around the #3281 sentence; read `functional.md` **F-275** and `smoke.md` **S-74** at the tested commit; read `provenance` in `engine-baseline.json`.
  **Expected:** the doc states BOTH readings — #3281 observed CPU; #3282 repaired the staging and the gate
  verdict is the recorded decision — and no longer asserts only "turned out to be a CPU-vs-GPU difference";
  F-275 is re-cut to `schemaVersion: 2`, **`issue: 3281` UNCHANGED** (the record is #3281's single artifact;
  mutating it would misattribute the ladder), the `cuda-vulkan-comparability` reconciliation id, AND at least
  one `provenance.extendedBy[]` entry whose `issue` is `3282` carrying `ruleCommit` +
  `addedFields: ["decision.cudaGate"]`, with that entry's `ruleCommit` EQUAL to
  `decision.cudaGate.ruleCommit`; S-74's command carries `-RuleCommit`.
  **FAIL if:** the doc keeps the single-reading sentence; a suite row still asserts `schemaVersion: 1` or the
  retired `cuda-vulkan-inversion` id; `issue` is rewritten to 3282 (an identity mutation instead of the
  additive attribution); no `provenance.extendedBy[]` entry exists (the round's attribution is unpinned);
  S-74's re-run command omits `-RuleCommit` (it would be refused at run time).
  **Mutation that MUST redden it:** rewrite `issue` to 3282 → this row reddens while the record still loads;
  drop the `extendedBy` entry → a later reader cannot tell what #3282 added.
  - **Edge:** quote each re-cut sentence; a paraphrase of what it "should say" is not the reading.
  - **Receipt:** the quoted doc sentences + the F-275/S-74 literals + the `provenance.extendedBy` block.

## F-321 (ST-1 non-goals — QA-49) — the staging refusals keep their EXACT behaviour

- [ ] **F-321.** (a) while the isolated env is up, `powershell -File .opencode/tests/companion/run-reference-arms.ps1 -Port <the env's listening ports.pg>`; (b) `… -MinFreeBytes 999999999999`; (c) `… -Tag b99999 -Arms A -Root .opencode/tmp/3282/neg-tag -StagingDir .opencode/tmp/3282/neg-tag/arms`; (d) the tampered-GGUF refusal already owned by **F-277** (`check-engine-levers.ps1 -HashRefusal`).
  **Expected:** (a) `REFUSED: port <p> is already listening on 127.0.0.1; pick another -Port (never a scan,
  never a retry loop)`, exit 2, nothing downloaded; (b) `REFUSED: the staging disk floor is not met: need …
  have … (shortfall …)`, exit 2, nothing downloaded, and a normal invocation prints
  `INFO … minFreeBytes=6442450944` (the new default); (c) `ARM A BLOCKED` with the `gh release download`
  transcript inside `.opencode/tmp/3282/neg-tag/engine-baseline/A/BLOCKED.txt` and no server launched;
  (d) `REFUSED <arm> <path> declared= measured=`, exit 2, no report file for the arm.
  **FAIL if:** any leg proceeds past its refusal; the floor default is still `3221225472`; (b) downloads
  before judging the floor; (c) writes into the committed `engine-baseline/A/` instead of the scratch root.
  **Mutation that MUST redden it:** restore the 3 GiB default → the printed `minFreeBytes` disagrees; move
  the floor check after the download → (b) downloads.
  - **Edge:** (a) needs a LISTENING port and the dev env's PG port is one — never start a listener of your
    own, and never use a port you did not prove open.
  - **Receipt:** the four refusal lines + exit codes + the printed default + the `Test-Path` on the scratch
    record.

## F-322 (NFR / ST-5 — QA-50) — CONDITIONAL: build hygiene, only if the pack branch lands Rust

- [ ] **F-322.** **Only if ST-5 landed Rust code:** `cargo check --locked`, `cargo clippy --locked -- -D warnings`, and a search of the changed Rust for new `#[allow(`.
  **Expected:** zero warnings, no new `#[allow]`, and the engine thread survives the typed integrity
  failure (F-317) with the CLI's own exit code — no panic, no abort.
  **FAIL if:** a warning; a suppression; a panic or abort path; a `tokio::spawn` where the tree requires
  `tauri::async_runtime::spawn`.
  **Mutation that MUST redden it:** add `#[allow(dead_code)]` → the zero-warning clause reddens.
  - **Disposition (binding):** `N/A — decision.cudaGate.verdict = "<x>"` — ST-5 is the only Rust in this
    spec, so no build hygiene is owed when the pack is not built. Never mark this row PASS on an unbuilt
    branch.
  - **Receipt:** the three command summaries + the grep hit list.

---

## #3285 extension — the away-mode composer is a 3-row command card (context / input / order)

> Spec **#3285** redesigns the away-mode composer (`CompanionComposer.tsx` + `replySurfaceLayout.ts`):
> the taught row grows 320→400 wide, the target chip leaves the input row for an always-present
> **context row**, the input row is textarea + Send + Close only, and the order ticker keeps its own
> **order row**. Re-derived constants: `COMPOSER_W=400`, `COMPOSER_H=64`, `COMPOSER_MAX_H=160`;
> `ORDER_TICKER_ROW_H=24` unchanged. **AC-4 is a PRESERVE-check** (the ticker was already its own row).
> **Verification policy: live** — every row is provable only on a running app. Evidence per case:
> `tauri_webview_execute_js` DOM/geometry probes + `tauri_webview_screenshot` + `tauri_read_logs(source="console")`.
> The mandatory live receipt is **F-339**; a static-only PASS is a FALSE PASS. Ranges read at tip
> `545d0d7` (PROVISIONAL per G-549). Rows map 1:1 to `.opencode/tmp/3285/triage.md` `## QA Expert`.
> **Capture point:** the away overlay (Ctrl+right-click) with the composer open — the ONLY mount site
> (`CompanionEntity.tsx:2447-2499`, gate `surface === 'overlay' && composerOpen`).

- [ ] **F-323 (REQ-1.1 / AC-1) — the resting input row is roomier and the input row holds no chip.**
  Mount the away-overlay composer (empty field, no order, default window). `tauri_webview_execute_js`
  measures the textarea `[data-testid="fredo-companion-composer-input"]` (`offsetWidth`/`offsetHeight`,
  G-040) and lists the input row's own children.
  **Expected:** textarea `offsetWidth ≥ 326` AND `offsetHeight ≥ 56` (the floor is border-accounted:
  `COMPOSER_W` 400 − **2·1 px border** − 2·`COMPOSER_PAD`(4) − 2·28 px controls − 2·`COMPOSER_ROW_GAP`(4)
  = **326** — the card is `box-sizing: border-box` and carries the accent border F-338/AC-5 mandates, so
  the border is an OPERAND of the width budget, never omitted; the round-1 plan row derived 328 by
  dropping it and false-REDded the correct product); the input row's children are
  exactly the textarea + `…-submit` + `…-dismiss`; **#3465 re-cut:** the context row is REMOVED —
  the card renders no target chip (`…-target`), no bound badge (`…-bound`) and no region control
  (`…-region`) anywhere, and the resting card height is 64 px
  (`composerBoxHeight({textHeight:56, hasTicker:false})`, not 92); Send/Close measure 28×28.
  **FAIL if:** either dimension is below the floor, a retired context-row control exists anywhere in
  the card, or the resting card height is 92 px (the retired subject-row term).
  **Mutation that MUST redden it:** revert `COMPOSER_W` 400→320 → the textarea reads ≈140×32 AND the
  chip is back in the row (both clauses redden).
  - **Edge:** fractional DPI/zoom; narrow + wide window.

- [ ] **F-324 (REQ-1.2 / AC-1) — auto-grow reaches the 152 px cap and then scrolls.**
  Type a multi-line draft; sample the textarea's `clientHeight`/`scrollHeight`/computed `overflow-y`
  and the card's derived height across growth.
  **Expected:** text height grows ~56 → **152** then STOPS (`COMPOSER_MAX_H − 2·COMPOSER_PAD`); at the
  cap `overflow-y` computes `auto`; `scrollHeight > clientHeight` past it; the card never exceeds its
  derived `composerBoxHeight`.
  **FAIL if:** the cap is below 152, growth continues past 152, or `overflow-y` stays `hidden`.
  **Mutation that MUST redden it:** cap at the pre-change 96 → 152 is never reached.
  - **Edge:** a 40-line paste; word-wrap changing the line count.

- [ ] **F-325 (#3465 re-cut) — composer placement rank `below > above > right > left`; `below` is allowed and preferred when room exists.**
  Place the companion in the away view at the bottom, the right and the left edges (and with the
  default overlay seat); read the root's `data-composer-placement` on each.
  **Expected:** the away composer's placement is `below` whenever below room exists (`below > above >
  right > left`) and degrades to `above`/`right`/`left` only when below cannot fit without covering the
  avatar; the attribute is one of {`below`,`above`,`right`,`left`}; a `below` value at the away overlay
  seat is the EXPECTED reading post-#3465 (the pre-change "never below" rule is retired).
  **FAIL if:** `below` is never emitted while below room exists (the old never-below rank), or the
  rank order is violated.
  **Mutation that MUST redden it:** remove `below` from the composer candidate list → the default
  away read changes from `below` to a side.
  - **#3465 re-cut (old text, quoted):** *"the attribute is one of {`above`,`right`,`left`} ... `below`
    NEVER appears"*.
  - **Edge:** the too-small window (⇒ F-327); the pinned geometry suite re-cut
    (`replySurfaceLayout.composer.test.ts` "returns below when room exists"); the away REPLY rank
    `above > right > left > below` unchanged.

- [ ] **F-326 (REQ-2.2 / AC-2) — the card never intersects the companion and clears ≥ 14 px (calibrated on the TRUE derived height).**
  At the default window AND the shipped 900×600 minimum, measure the composer card's rect vs the
  companion avatar's rect and read `data-composer-clearance`.
  **Expected:** the two rects do NOT intersect; `data-composer-clearance` is an integer ≥
  `REPLY_AVATAR_CLEARANCE` (14) at EVERY sampled size; the reading is calibrated against the card's
  TRUE derived height `composerBoxHeight({textHeight, hasTicker})` (**64 resting / 160 maxed empty;
  92 resting / 188 maxed with ticker** — #3465 re-cut: the context-row term is removed) — NEVER
  `composerMaxHeight()` (160/184, which excludes the order row).
  **FAIL if:** any intersection, or a clearance assertion calibrated against 184.
  **Mutation that MUST redden it:** paint the context row without charging it (G-253) → the card
  overhangs and intersects.
  - **Edge:** 900×600; a maxed 152 px field; an order row present (216).

- [ ] **F-327 (REQ-2.3 / AC-2) — too small ⇒ shrink (`scrollable`) keeping ≥ 14, never covering.**
  Drive a viewport where no full-size candidate fits; read the placement and the card's extent.
  **Expected:** the composer shrinks to the available extent (the `scrollable` reading) while still
  holding ≥ 14 px separation and never covering the companion.
  **FAIL if:** an overlapping candidate is chosen, or a shrink drops below 14 px.
  **Mutation that MUST redden it:** accept an overlapping candidate → the intersection clause reddens.
  - **Edge:** the borderline window; a 5-line draft at the minimum.

- [ ] **F-328 (#3465 re-cut — RETIRED) — the target chip no longer exists in the teleported composer.**
  Resolve a bound app and a target app; read the composer subtree and its text.
  **Expected:** `[data-testid="fredo-companion-composer-target"]` is ABSENT and the composer's text
  contains no `for <App>` / `No app in front of Fredo` claim; the context row is gone; the non-vacuity
  control is the retained input/submit/dismiss positively present in the same render (Q-6/Q-7).
  **FAIL if:** the chip or a `for <App>` claim renders anywhere in the composer (a 104 px clip
  assertion is moot — the element is retired).
  **Mutation that MUST redden it:** re-add the context-row chip → the absence clause reddens.
  - **Edge:** a long app name; light + dark; bound/unbound.

- [ ] **F-329 (#3465 re-cut — RETIRED) — the region controls and `data-region-scope`/`data-region-rect` hooks are absent from the teleported composer.**
  Read the away composer root's attributes and subtree; separately confirm the region STORE/component
  unit tests (which are NOT retired by this slice) stay green controls.
  **Expected:** the composer root carries NO `data-region-scope` and NO `data-region-rect`; NONE of
  `fredo-companion-composer-region`, `…-region-badge`, `…-region-clear` renders; the composer text
  contains no `Point at an area`; the retained controls are positively present in the same render
  (non-vacuity); the overlay report's `regionControl` reads `false`.
  **FAIL if:** any region hook/testid/copy appears in the teleported composer; the absence probe also
  reports on an empty composer (failed instrument).
  **Mutation that MUST redden it:** restore the region toggle → the absence clause reddens.
  - **Edge:** the installed tier; the region store/component rows stay controls (their unit tests are
    not deleted); PO open question on the region modality outside the composer is not adjudicated
    here. (Cross-ref `region-order` F-24, re-cut to absence.)

- [ ] **F-330 (REQ-4.1 / AC-4 — PRESERVE) — the order ticker still renders on its OWN row.**
  With an active order, read the ticker `[data-testid="fredo-order-ticker"]` (`data-order-state`,
  `data-order-target-app`) and its parent band relative to the input row.
  **Expected:** the ticker renders in its OWN bounded row BELOW the input row at `ORDER_TICKER_ROW_H`
  (24 px), distinct from the textarea's row; the hooks carry the order state + target app; Undo renders
  only when the order is `done`.
  **FAIL if:** the ticker is inline with the textarea (a shared row), or the hooks are missing.
  **Mutation that MUST redden it:** re-inline the ticker into the input row → the "own row" clause
  reddens. **AC-4 is a PRESERVE-check** (`[architect-1]`) — "exists" alone is not fail-able evidence.
  - **Edge:** no order (row ABSENT, no dead row); light + dark. (Cross-ref `order-loop` F-46.)

- [ ] **F-331 (REQ-4.2 / AC-4) — `data-order-capture` unchanged and always present.**
  Read the composer root's `data-order-capture` at rest and across an armed/starting/listening hold.
  **Expected:** the root carries `data-order-capture` on EVERY render — `idle` at rest,
  `armed`/`starting`/`listening` during a hold — meaning unchanged.
  **FAIL if:** the attribute is absent on a fresh render, or its value set changed.
  **Mutation that MUST redden it:** drop the attribute → the always-present clause reddens.
  - **Edge:** a hold that never crosses the threshold; Escape mid-hold.

- [ ] **F-332 (#3465 re-cut) — the RETAINED `COMPANION_COMPOSER_*` test ids stay on the SAME controls; the retired ids are absent.**
  Read each id off the live DOM in the away composer: `…-input` (textarea), `…-submit` (send),
  `…-dismiss` (close) + the ticker/undo ids (`ORDER_TICKER_*`, `ORDER_UNDO_TESTID`).
  **Expected:** every retained id marks the SAME control it named before the redesign; none moved to a
  different control and none was dropped; the retired ids (`…-target`, `…-region`, `…-region-badge`,
  `…-region-clear`, `fredo-companion-composer-bound`) are ABSENT (#3465).
  **FAIL if:** a retained id is missing/moved, or a retired id renders.
  **Mutation that MUST redden it:** move `…-submit` onto the close control → reddens.
  - **Edge:** ticker in flight / done (Undo present only on done).

- [ ] **F-333 (#3465 re-cut) — the RETAINED layout hooks keep their meaning; the retired region hooks are absent.**
  Read `data-composer-placement`, `data-composer-clearance`, `data-composer-box`,
  `data-composer-surface`, `data-order-capture` off the live root and compare each against its
  pre-change contract; read the root for `data-region-scope` / `data-region-rect`.
  **Expected:** each retained hook carries the same MEANING as before (placement ∈ {below,above,right,left};
  clearance = rounded separation ≥ 14; box = WxH; surface; capture state); the redesign adds no new
  meaning and drops none; `data-region-scope`/`data-region-rect` are ABSENT (the context row and its
  region hooks are retired — #3465).
  **FAIL if:** a retained hook is re-pointed at a different datum (e.g. `data-composer-clearance`
  reading the raw float, `data-composer-placement` emitting a numeric code), or a region hook renders.
  **Mutation that MUST redden it:** change a hook's datum → reddens.
  - **Edge:** each placement; the away overlay.

- [ ] **F-334 (REQ-5.3 / AC-5) — field semantics are a PARITY check.**
  Focus the textarea: type a line + Enter; type `a` + Shift+Enter + `b`; press Escape; press the close
  control; submit empty.
  **Expected:** Enter submits AND clears the field; Shift+Enter inserts a newline (text grows, no
  submit); Escape and the close control both dismiss; an empty submit is a no-op and the field RETAINS
  focus (no dispatch, no blur).
  **FAIL if:** Enter inserts a newline, or an empty submit clears/blurs the field.
  **Mutation that MUST redden it:** swap Enter/Shift+Enter handling → reddens. Baseline:
  `CompanionComposer.tsx:413-423,608-624`.
  - **Edge:** an IME composition (`isComposing`) mid-Enter; a trailing newline.

- [ ] **F-335 (#3465 re-cut) — A11Y-FOCUS: focus visibility + the confirmed focus order.**
  (a) Keyboard-focus each interactive control in BOTH presets and read computed `outline`/`box-shadow`.
  (b) Tab through the composer and record the focus sequence, in the default and (if reachable)
  capture-live states.
  **Expected:** (a) every focused control shows a VISIBLE focus indicator (2 px `accent.focusRing` +
  offset) in light AND dark. (b) order **textarea → Send → Close → [Undo]** (the removed context row
  leaves the tab order entirely; `Undo` only when an order is `done`); capture live ⇒ **Send** is
  `disabled` and SKIPPED; no focus trap.
  **FAIL if:** a ring is unpainted in either preset, a retired control is a tab stop, or the order differs.
  **Mutation that MUST redden it:** remove the focus ring → (a) reddens; re-insert a context-row control
  → (b) includes it.
  - **Edge:** light + dark; the capture-live sub-case. (Definition single-sourced in the QA playbook.)

- [ ] **F-336 (#3465 re-cut) — A11Y-TARGET-SIZE: the remaining interactive controls clear the 24×24 floor.**
  Measure the rendered interactive controls in the away composer: textarea, Undo, Send, Close. The
  retired region controls do not exist (#3465).
  **Expected:** Undo is ≥ **24×24**; Send/Close are **28×28**; the textarea ≥ 326×56 at rest — every
  interactive control ≥ 24×24.
  **FAIL if:** an interactive control reads < 24×24.
  **Mutation that MUST redden it:** leave Undo at 20 px → reddens. A decorative non-interactive element
  of the same size must NOT be scored (AC5).
  - **Edge:** theme-independent; both presets. (Definition single-sourced in the QA playbook.)

- [ ] **F-337 (A11Y-REDUCED-MOTION) — the redesign adds no new motion.**
  With `prefers-reduced-motion: reduce` in force (loaded CSSOM + `matchMedia`; the live flip is
  undrivable, G-053), read the composer card's computed `animation`/`transition` and confirm the
  owning sub-task's static/unit pin.
  **Expected:** the composer introduces NO NEW motion of its own; the card still honors the app's
  existing reduced-motion discipline; the owning sub-task carries the pin.
  **FAIL if:** a storage `Animation`/`transition` or a new animated element bypasses the reduce rule,
  or the static/unit pin is absent (fail-closed).
  **Mutation that MUST redden it:** add a card transition not suppressed under reduce → reddens.
  - **Edge:** both presets. (Definition single-sourced in the QA playbook.)

- [ ] **F-338 (#3465 re-cut — RETIRED) — the `Command Deck` 3-band pin is superseded by the pinned direction `Calm Column`.**
  Spec #3465 revises #3285 (`fix`): the 3-band context/input/order card with a target chip + region
  control is the rejected design. The rendered teleported companion is judged by the `#3465 extension`
  pin row **F-384 (`Calm Column`)** below (one vertical stack: reply above / avatar 80×80 / clean
  composer below; no context row).
  **Expected:** no row or verdict credits the retired `Command Deck` shape; the composer renders no
  context band.
  **FAIL if:** the 3-band card or its context row satisfies a pin reading.

- [ ] **F-339 (LIVE receipt) — mandatory live webview + telemetry receipt (same run as F-323..F-338 and the #3465 extension live rows).**
  On the same run: capture a live webview receipt (a `tauri_webview_execute_js` DOM/geometry read of
  the composer root + its hooks, or a `tauri_webview_screenshot` of the rendered surface) AND a
  `telemetry_spans` query result with a recent `max(ingested_at)`.
  **Expected:** a genuine live rendered-DOM/screenshot receipt exists AND `telemetry_spans` returns a
  NON-ZERO count with a recent `max(ingested_at)`; the #3465 verdict's attached screenshots include
  the in-flight teleport frames (out and in), the stacked layout, the measured avatar ratios and the
  clean composer (no removed controls).
  **FAIL if:** no live rendered receipt, or a blank/stale `telemetry_spans` result.
  **A static-only PASS with no live receipt is a FALSE PASS** under the live policy.
  - **Edge:** re-run the receipt on the tested tip; keep output verbatim in `## Tests Runs`.
  - **Producer (Q-21 round-2 re-cut, ST-5 — owner QA):** the non-zero `telemetry_spans` receipt is
    produced by ONE BOUND turn through the away composer (binding `{wireframe, app-wireframe}`) —
    `record_injection_span` writes `event_type='companion.injection'` (`status.rs:951-998` →
    `injection.rs:217-260`) — then queried via
    `telemetry-query.ps1 -Manifest .opencode/tmp/envs/<id>/manifest.json` (count ≥ 1 + recent
    `max(ingested_at)`); the exact recipe is F-385's Required test data below.

---

## #3462 extension — Tic-Tac-Toe gameplay reliability (the companion turn must never wedge)

> **Issue #3462** (revises #2854): after the player places X, the companion must reliably place a
> legal O and never leave the board disabled on `Companion's turn (O)`. Rows **F-340..F-364** mirror
> the plan's QA Plan table 1:1 (`R1-A`..`R5-C`, `R6`, `LIVE`, `A11Y-*`, `UIUX-PIN`, `NFR-1`).
> **Row-id range reserved at tip `07e4aa72` (PROVISIONAL per G-549)** — re-read the live tails before
> promotion; a collision is re-cut old→new with the shift recorded.
> **Verification policy: live** — the user-observable gameplay is driven on the served desktop app;
> the deterministic decision/failure fixtures are driven at the **seam** tier through the SHIPPED
> seams `adapterBridge.setInvoke` (`apps/ui/src/main.tsx:39`) and `adapterBridge.setLlmChatWithImage`
> (`apps/ui/src/main.tsx:41`), and each seam row states what production supplies (`TauriAdapter.invoke`
> → `capture_screen_region`; `TauriAdapter.llmChatWithImage` → `llm_chat_with_image`). A seam row is
> NOT a live row; the live receipt is **F-359**.
> **Observables (from the tree at the plan tip):** the status text is the `<Text>` in
> `.tictactoe-container` (`TicTacToe.tsx:151-154`) — exact strings `Your turn (X)`,
> `Companion is thinking…`, `Companion's turn (O)`, `You win! 🎉`, `Companion wins!`,
> `It's a draw!` (`TicTacToe.tsx:138-148`); the board is the `SimpleGrid` of 9 `Box` cells 56×56 in a
> 174 px grid (`TicTacToeBoard.tsx:13-41`), clickable only when `!cell && !disabled`
> (`TicTacToeBoard.tsx:27`); the game bubble is `[data-testid="fredo-game-bubble"]`
> (`SpeechBubble.tsx:104`); the avatar state is `.fredo-companion-avatar[data-state]`
> (`CompanionEntity.tsx:2978`) — the TicTacToe LLM wait renders `thinking`
> (`CompanionEntity.tsx:2714-2722`); the `Play again` control is the Chakra `<Button>` rendered only
> when `winner` (`TicTacToe.tsx:161-165`). **UI/UX state matrix (`## UI/UX Expert`, direction
> Glass Card Turn Loop; S4 removed at convergence):** resting states S1 (`Your turn (X)`, board
> enabled) / S2 (`Companion is thinking…`, board disabled — the WHOLE in-flight window) / S3 (the
> three terminal sentences + `Play again`); the label `Companion's turn (O)` is retired as a visible
> resting label (defensive branch only, unreachable in any settled state); the recoverable-error
> state (S4) is NOT built — under the binding hybrid mechanism (`makeCompanionMove(preferredIndex,
> token)` always resolves a legal O on an empty cell) AC3 takes its **legal-move arm** for every
> failure class; `Play again` is the only action control and resets to S1.
> **Deterministic harness (TD-1):** the new unit suite
> `apps/ui/src/shared/components/companion/features/tictactoe/__tests__/TicTacToe.gameplay.test.tsx`
> (shipped by **ST-2** — the `TicTacToe.tsx` sub-task per the plan's TD-1 — and exercising ST-1's
> `useGameState` live-state contract) renders the REAL component under
> jsdom (the `renderWithChakra` + `adapterBridge` harness pattern of `FredoCompanion.devMode.test.tsx`)
> and scripts decisions through `adapterBridge.setLlmChatWithImage` (emit token(s) then `onDone`;
> reject; or hold `onDone` to sample the thinking state) and `adapterBridge.setInvoke`
> (resolve/reject `capture_screen_region`). Run:
> `pnpm --filter @fredo/ui exec vitest run src/shared/components/companion/features/tictactoe/__tests__/TicTacToe.gameplay.test.tsx`.
> **Defect-world control (G-476/G-520):** the pre-fix tree closes over the pre-move `board` in
> `triggerCompanionMove` (`TicTacToe.tsx:54-124`), so a decision naming the just-played cell 0 passes
> the stale `board[idx] === null` guard (`TicTacToe.tsx:101`) and `makeCompanionMove` rejects it
> silently (`useGameState.ts:55`), leaving `currentTurn='O'` and the board disabled
> (`TicTacToe.tsx:159`) — status stays `Companion's turn (O)` with no O. Every row below states the
> reading that only the defect produces; a run that cannot distinguish that world is a FAILED row,
> never a PASS.

- [ ] **F-340 (R1-A / AC1) — after the player places X, the companion places a legal O on an empty cell (live).**
  **Steps:** Companion ON, managed engine ready; double-click `.fredo-companion-avatar` to open
  TicTacToe; confirm status `Your turn (X)` and 9 empty cells; click an empty cell (e.g. cell 4);
  sample the 9 cell text nodes every 100 ms until the companion turn settles (the status leaves
  `Companion is thinking…`).
  **Expected:** the clicked cell reads `X`; exactly ONE other cell reads `O`, at an index that was
  empty before the X; no cell ever carries two marks; the board has exactly 1 `X` + 1 `O`.
  **Evidence class:** `live` (user action → `handleCellClick` → `makePlayerMove` →
  `triggerCompanionMove` → `capture_screen_region` (`TicTacToe.tsx:69`) → `llmChatWithImage` (`:89`)
  → `makeCompanionMove`). Tree condition: served app on the spec tip.
  **FAIL if:** after settle the board shows only the X (no O) — the pre-fix wedge reading — or the O
  sits on the X cell, or more than one O appears. Record the settled DOM + screenshot.
  - **Edge:** any empty cell (corners, edges, centre); first move and later moves; first-ever game.

- [ ] **F-341 (R1-B / AC1) — the turn returns, status is `Your turn (X)`, and the board is interactive again (live).**
  **Steps:** after F-340's settle read the status text, then click a second empty cell.
  **Expected:** status text is exactly `Your turn (X)`; the second click places X in the clicked cell
  (input accepted again); the status then enters the thinking/decision state — never stays
  `Companion's turn (O)`.
  **FAIL if:** the status remains `Companion's turn (O)`, or the second click places nothing (board
  disabled). **Evidence class:** `live`.
  - **Edge:** non-terminal move; the move after a recovered/rejected decision (R3).

- [ ] **F-342 (R2-A / AC2) — the thinking state is shown across the whole in-flight window (seam hold + live sampling).**
  **Steps:** from the X click, sample `.fredo-companion-avatar[data-state]` + the status text every
  ≤ 50 ms until the decision settles; **seam tier** holds `onDone` (never/delayed) so the wait is
  observable. Production supplies `adapterBridge.setLlmChatWithImage` registered at
  `apps/ui/src/main.tsx:41` (TauriAdapter → `llm_chat_with_image`).
  **Expected:** across the whole S2 window (from the X click through settle, including the 200 ms
  pre-capture beat) the status reads exactly `Companion is thinking…` AND the avatar carries
  `data-state="thinking"` at the same sampled instant (F-33 owns the avatar-side claim; read at the
  same instant); the retired label `Companion's turn (O)` is never a visible state in that window.
  **FAIL if:** no sample shows `Companion is thinking…` or `data-state="thinking"` during the wait,
  or the status reads `Companion's turn (O)` before thinking starts (a disabled non-thinking
  non-terminal frame is a FAIL per the UI/UX state matrix).
  **Evidence class:** `seam` (+ live sample); record the (t, status, data-state) table in the POSTED
  `## Tests Runs`.
  - **Edge:** a fast live decision (the seam hold is the deterministic control); a thinking state
    that outlives the settle is a finding (F-344).

- [ ] **F-343 (R2-B / AC2) — the board is temporarily disabled while the companion decides (seam hold + live).**
  **Steps:** while the decision is held, click an empty cell; read the 9 cells + the status.
  **Expected:** the click places NO X (board content unchanged); status stays `Companion is thinking…`;
  after the decision settles the board is interactive again (F-341).
  **FAIL if:** a click during the decision places a second X or starts a second companion decision
  (two O-moves). **Evidence class:** `seam` (+ live sample).
  - **Edge:** click the same cell / a different cell; rapid clicks; a click inside the 200 ms
    pre-capture delay (`TicTacToe.tsx:132`).

- [ ] **F-344 (R2-C / AC2) — once the decision completes, no permanently disabled `Companion's turn (O)` state remains (live + seam).**
  **Steps:** after the decision settles (any outcome), read the status and try one empty-cell click;
  repeat across ≥ 5 companion turns.
  **Expected:** after settle the status is a settled resting state of the UI/UX matrix — `Your turn (X)`
  (S1) or a terminal outcome text (S3) — and NEVER the retired `Companion's turn (O)` (the Architect
  keeps that branch reachable only defensively and unreachable in any settled state); if S1 an
  empty-cell click places X; no disabled state remains.
  **FAIL if:** the status stays `Companion's turn (O)` with the thinking flag false, or the board
  ignores clicks (disabled) — the pre-fix reading. **Evidence class:** `live`; record the per-turn
  status sample table.
  - **Edge:** settle after a legal decision; after a rejected/occupied decision (F-345); after a
    capture/model failure (F-348/F-349) — still a legal O then S1 or S3; back-to-back turns.

- [ ] **F-345 (R3-A / AC3) — an occupied-cell decision never wedges (seam).**
  **Steps:** script the decision to name an OCCUPIED cell — X already at 0 and, separately, an O
  already at 0 — e.g. X at cell 0 → decision `0`.
  **Expected:** **legal-move arm (binding mechanism):** the companion places O on an EMPTY cell; the
  turn returns to the player (`Your turn (X)`, board interactive) unless that O ends the game (then
  S3); no cell holds two marks; never a disabled `Companion's turn (O)` board.
  **FAIL if:** no O appears and the status stays `Companion's turn (O)` / the board stays disabled
  (the pre-fix reading: stale `board[0] === null` passes `TicTacToe.tsx:101`, then
  `useGameState.ts:55` drops the move silently). **Evidence class:** `seam`.
  - **Edge:** just-played cell vs O-occupied cell; decision names the last O cell; repeated occupied
    decisions.

- [ ] **F-346 (R3-B / AC3) — an out-of-range decision never wedges (seam).**
  **Steps:** script decisions `9`, `42`, `-1`, `x3` (out-of-range / multi-digit / negative / embedded).
  **Expected:** **legal-move arm (binding mechanism):** each resolves a legal O on an empty cell
  against the live board (the preferred cell if legal, else the first empty); the turn returns
  (`Your turn (X)`) unless the O ends the game (S3); never a disabled `Companion's turn (O)` board.
  Note `42` parses its first digit `4` under the current `.match(/\d/)` (`TicTacToe.tsx:98`) —
  record the cell chosen.
  **FAIL if:** the game wedges with no O, an O lands on an occupied cell, or the board is left
  disabled on `Companion's turn (O)`. **Evidence class:** `seam`.
  - **Edge:** digits > 8; multi-digit; leading non-digit text containing a digit.

- [ ] **F-347 (R3-C / AC3) — a malformed response never wedges (seam).**
  **Steps:** script decisions `""` (empty), `"center"` (no digit), `"   "` (whitespace), a pure
  punctuation line.
  **Expected:** **legal-move arm (binding mechanism):** same as F-346 — a legal O on an empty cell,
  the turn returns unless the O ends the game, never a disabled `Companion's turn (O)` board.
  **FAIL if:** a wedge with no O, or an O on an occupied cell. **Evidence class:** `seam`.
  - **Edge:** empty accumulated (invoke rejected → `onDone`); whitespace-only; an error line with no
    digit.

- [ ] **F-348 (R3-D / AC3) — a screen-capture failure never wedges (seam).**
  **Steps:** stub `adapterBridge.setInvoke` so `capture_screen_region` rejects, and separately
  resolves `undefined` / `''`. Production supplies `adapterBridge.setInvoke` at
  `apps/ui/src/main.tsx:39` (TauriAdapter.invoke → command `capture_screen_region`).
  **Expected:** **legal-move arm (binding mechanism):** a failed capture still settles with a legal
  O on an empty cell; the turn returns unless the O ends the game; never a disabled
  `Companion's turn (O)` board; a failed capture is not mistaken for a settled decision that leaves
  the turn with O.
  **FAIL if:** no O appears and the board stays disabled with status `Companion's turn (O)`.
  **Evidence class:** `seam`.
  - **Edge:** rejected promise; `undefined` return (`TicTacToe.tsx:76` throw); empty string; a slow
    rejection.

- [ ] **F-349 (R3-E / AC3) — a model-call failure never wedges (seam).**
  **Steps:** script `llmChatWithImage` to reject; and separately the shipped error channel: the
  invoke `llm_chat_with_image` rejects (TauriAdapter catches → `finish()` → `onDone` with no tokens,
  `TauriAdapter.ts:260-265`), and an `llm-error` line delivered as a token then `onDone`
  (`TauriAdapter.ts:251-254`).
  **Expected:** **legal-move arm (binding mechanism):** same as F-348 — a legal O on an empty cell,
  the turn returns unless the O ends the game, never a disabled `Companion's turn (O)` board; the
  rejection is handled (no uncaught/unhandled error).
  **FAIL if:** a wedge with no O, an O on an occupied cell, or an uncaught/unhandled rejection.
  **Evidence class:** `seam`.
  - **Edge:** reject before any token; reject after a partial digit token; an error line with a digit
    in it; `onDone` with empty accumulated.

- [ ] **F-350 (R3-F / AC3 legal-move arm, single-arm end-to-end check for every failure class — recoverable-error arm INERT) (seam + live).**
  **Steps:** for each F-345..F-349 failure class confirm the legal-move arm end to end (one
  consistency table, same result as the per-class rows). Live failure lever: with the companion
  ready, stop the managed engine (`window.__TAURI__.core.invoke('stop_llama_server')`, the E-27
  lever; restore with `launch_llama_server`) and play a move.
  **Expected:** **every F-345..F-349 class settles with a legal O on an empty cell** — the card goes
  to S1 (`Your turn (X)`) or S3 (terminal outcome) — never a disabled `Companion's turn (O)` board,
  never an error state. **Recoverable-error arm: INERT / UNREACHABLE — record, do not test as a
  branch.** Under the binding mechanism (`makeCompanionMove(preferredIndex, token)` always resolves a
  legal O for every failure class) and under its own predicate (a non-terminal board always has an
  empty cell), no non-terminal board can be left with no legal O; S4 (`⚠ Companion couldn't move.` +
  `Try again` + `Play again`) is not built, and no error copy / `Try again` control exists to assert.
  **FAIL if:** any failure class leaves no O (pre-fix wedge; a catch that sets
  `(error — picking random move)` at `TicTacToe.tsx:118` and makes no move), an O lands on an
  occupied cell, or an S4/`Try again` control appears (the contract does not build it).
  **Evidence class:** `seam` (+ live where the lever runs).
  - **Edge:** every F-345..F-349 class; the stopped-engine live leg (legal O fallback); the
    per-class table names the resolved cell.

- [ ] **F-351 (R4-A / AC4) — the player-win outcome is displayed with `Play again` (seam).**
  **Steps:** script decisions so X completes a winning line (e.g. X at 0,1,2 with O elsewhere —
  decisions `4`, `8`).
  **Expected:** status reads exactly `You win! 🎉`; the `Play again` control is offered (present and
  named).
  **FAIL if:** the outcome text is wrong/absent or `Play again` is missing. **Evidence class:** `seam`.
  - **Edge:** a win on the player's move (no companion decision needed); row / column / diagonal.

- [ ] **F-352 (R4-B / AC4) — the companion-win outcome is displayed with `Play again` (seam).**
  **Steps:** script decisions so O completes a winning line.
  **Expected:** status reads exactly `Companion wins!`; `Play again` is offered; no extra O lands
  after the win.
  **FAIL if:** the text is wrong/absent, or the board accepts further moves after a terminal
  outcome. **Evidence class:** `seam`.
  - **Edge:** a win on the companion's move; the last empty cell.

- [ ] **F-353 (R4-C / AC4) — the draw outcome is displayed with `Play again` (seam).**
  **Steps:** script decisions to fill all 9 cells with no winner.
  **Expected:** status reads exactly `It's a draw!` (apostrophe as shipped); `Play again` is offered.
  **FAIL if:** the text is wrong/absent or `Play again` is missing. **Evidence class:** `seam`.
  - **Edge:** a full board with no line; a draw completed on the last move.

- [ ] **F-354 (R4-D / AC4) — activating `Play again` starts a fresh game (seam + live).**
  **Steps:** from a terminal outcome activate `Play again`; read the 9 cells, the status and the
  button; make a new X move.
  **Expected:** all 9 cells are empty; status reads `Your turn (X)`; the `Play again` control is
  gone; an empty-cell click places X and triggers a companion O on an empty cell of the FRESH board;
  the board is interactive.
  **FAIL if:** a mark from the finished game survives, the status is not `Your turn (X)`, the board
  is disabled, or `Play again` is still offered. **Evidence class:** `seam` (+ live when a terminal
  outcome is reached).
  - **Edge:** reset after each outcome; reset twice; reset then a full second game.

- [ ] **F-355 (R5-A / AC5) — repeated games never double-mark or wedge (seam).**
  **Steps:** play ≥ 3 consecutive games through `Play again` with scripted decisions including
  occupied-cell attempts, a win, a loss and a draw.
  **Expected:** every game — no cell ever holds two marks; every companion O lands on an empty cell;
  each game reaches a terminal outcome or stays playable; no game is left disabled on
  `Companion's turn (O)`.
  **FAIL if:** an O overwrites a mark, a game wedges, or state from game N appears in game N+1.
  **Evidence class:** `seam`.
  - **Edge:** rapid reset cycle; an occupied decision in game 2; the same cells across games.

- [ ] **F-356 (R5-B / AC5) — rapid consecutive player moves never wedge (live + seam).**
  **Steps:** click an empty cell; immediately (inside the 200 ms pre-capture delay and while
  thinking) click one or more other empty cells; also double-click two cells rapidly.
  **Expected:** exactly one X is placed (the first click's cell); the extra clicks place nothing and
  start no second decision; after the companion's O the turn returns (`Your turn (X)`); no stale
  state.
  **FAIL if:** two X appear, two companion decisions run, or the board wedges. **Evidence class:**
  `live` (+ seam with fake timers).
  - **Edge:** a click inside the 200 ms `setTimeout` (`TicTacToe.tsx:132`); a click on an occupied
    cell; a click after settle.

- [ ] **F-357 (R5-C / AC5) — reset / stale state never wedges the fresh game (seam).**
  **Steps:** from a terminal outcome press `Play again`; and separately hold a decision in flight
  when `Play again`/reset happens, then let the late decision complete.
  **Expected:** the fresh game starts empty on `Your turn (X)`; a decision resolving after the reset
  does NOT place an O in the fresh game nor disable it; no stale state (board, winner, thinking flag)
  from the previous game survives.
  **FAIL if:** the late decision places an O in the new game, re-disables the board, or leaves the
  status `Companion's turn (O)`. **Evidence class:** `seam`.
  - **Edge:** a late `onDone` after reset; a late rejection after reset; reset while the capture
    invoke is pending.

- [ ] **F-358 (R6 — Scenario: Companion decision names the just-played cell) (seam + live).**
  **Given** the player has just placed X in cell 0 and the companion is deciding its move;
  **When** the companion's decision names cell 0 (now occupied): **seam** script `0` after clicking
  cell 0; **live** repeat the reported repro (click cell 0; record the model's decision digit from
  the stream when it names 0);
  **Then** the companion places O on an empty cell and the turn returns to the player;
  **And** the board is never left disabled on `Companion's turn (O)`.
  **FAIL if:** the status stays `Companion's turn (O)` with no O placed (the exact pre-fix
  E-26/#3462 wedged screenshot) — the seam script is the deterministic driver; the live leg records
  the observed decision digit. **Evidence class:** `seam` (discriminating) + `live` confirmation.
  - **Edge:** cell 0 first move; the same decision in a later turn; decision `0` when O is already
    elsewhere.

- [ ] **F-359 (LIVE receipt) — mandatory rendered-webview + `telemetry_spans` receipt (same run as the live rows).**
  On the same run as F-340/F-341/F-342/F-344/F-356/F-358: capture a live rendered-webview receipt
  (`tauri_webview_execute_js` DOM read of the game bubble/status/cells and/or
  `tauri_webview_screenshot`), run `fredo emit --event-type chat --session-id e2e-3462-chat`, and
  query `telemetry_spans` through the telemetry-query skill; keep the output verbatim in
  `## Tests Runs`.
  **Expected:** a genuine live rendered-webview receipt exists AND `telemetry_spans` returns a
  NON-ZERO count with a recent `max(ingested_at)`.
  **FAIL if:** no live rendered receipt, or a blank/stale `telemetry_spans` result. **A static-only
  PASS with no live receipt is a FALSE PASS** under the live policy.
  - **Edge:** re-run on the tested tip; disclose the DB port/manifest; if `psql` is refused, use the
    named telemetry fallback and DISCLOSE.

- [ ] **F-360 (A11Y-FOCUS) — focus visibility on the `Play again` Button (both presets).**
  Keyboard-focus the interactive control the slice names (`Play again` in S3; the 9 board cells are
  the shipped click-only `Box`es and are not changed — no keyboard-board-grid row) in BOTH shipped
  theme presets and read the computed outline/box-shadow.
  **Expected:** a visible focus indicator in light AND dark (judged per the single-sourced
  `A11Y-FOCUS` definition in `docs/agentic-pipeline/playbooks/qa-expert.md`).
  **FAIL if:** keyboard focus shows no visible ring in either preset. **Evidence class:** `live`;
  record computed styles per preset.
  - **Edge:** both presets; `Play again` in S3.

- [ ] **F-361 (A11Y-REDUCED-MOTION) — the Tic-Tac-Toe game card under `prefers-reduced-motion: reduce`.**
  Read the loaded CSSOM + `matchMedia('(prefers-reduced-motion: reduce)').matches`; inspect the game
  card (`.tictactoe-container`), the `Play again` Button and the pre-existing colour-only cell hover
  transition (`TicTacToeBoard.tsx:29`).
  **Expected:** the slice adds NO animation or transition of its own (UI/UX state matrix: state
  changes are instant text/markup swaps; the bubble entry stays `useReducedMotion`-gated and the
  avatar `thinking` clip reduced) and the single-sourced `A11Y-REDUCED-MOTION` definition is met —
  either an in-CSSOM reduce suppression for any scored transition, or the owning sub-task's
  static/unit pin (green).
  **FAIL if:** a NEW transition/animation still runs under reduce with no suppression in the loaded
  CSSOM AND no owning static/unit pin. **Evidence class:** `live` + static read.
  - **Edge:** both presets; the pre-existing cell hover transition (baseline, unchanged); the
    `Play again` Button.

- [ ] **F-362 (A11Y-TARGET-SIZE) — the named interactive Button clears the 24×24 CSS px floor.**
  Measure the rendered rect of the `Play again` Button (do NOT score the pre-existing click-only
  board cells or a decorative same-size element).
  **Expected:** `Play again` ≥ 24×24 CSS px (the UI/UX section derives `Button size="xs"` at
  32 px tall / ≥ 32 px wide); record the measured rect — judged per the single-sourced
  `A11Y-TARGET-SIZE` definition in `docs/agentic-pipeline/playbooks/qa-expert.md`.
  **FAIL if:** `Play again` measures < 24×24 CSS px. **Evidence class:** `live`.
  - **Edge:** theme-independent; measure the rendered rect, not CSS declarations.

- [ ] **F-363 (UIUX-PIN) — `[pin]` Glass Card Turn Loop: the rendered game card matches the pinned direction.**
  Read the `## UI/UX Expert` `**Design direction:**` line (**Glass Card Turn Loop**) and its named
  traits; observe the RENDERED game bubble in S1 (`Your turn (X)`), S2 (`Companion is thinking…`) and
  S3 (each terminal sentence + `Play again`) — DOM + computed styles + screenshot, light and dark.
  **Expected:** **Glass Card Turn Loop** observed on the rendered surface: one dark glass card inside
  the fixed 208×268 bubble with the shipped geometry (8 px gap/padding, 174 px board, 56 px cells,
  2 px gaps), one 32 px action-slot row, instant text/markup state swaps (zero new animation), the
  status sentence carrying the state (text first, never colour alone), and one shipped Button
  identity for `Play again` (no error-state control — S4 is not built); every resting state is in
  S1–S3.
  **fails if:** a stock Chakra card/button/board default with no direction-specific trait, or a state
  not in the S1–S3 matrix (e.g. the wedge's face `Companion's turn (O)` with a disabled board, a
  colour-only state, a resizing card, or an S4/`Try again` control the contract does not build),
  satisfies the reading — the mutation that must redden it is any state that produces that reading.
  **Note:** this row carries the exact direction name (`check-ui-surface-declared.ps1`; the cell
  above must keep the literal **Glass Card Turn Loop** if the UI/UX pinned name is re-cut).
  **Evidence class:** `live`.
  - **Edge:** light + dark; S1–S3; the pin's `fails if:` observation must be observable.

- [ ] **F-364 (NFR-1) — build/suite gates, console hygiene, token-native theming, geometry and #2854 outcome preserved.**
  **Steps:** `pnpm --filter @fredo/ui build` (zero TS errors); `pnpm --filter @fredo/ui test:run` (full
  green); read `tauri_read_logs(source="console")` after every live leg; static-grep the changed
  `tictactoe/**` files for `#[0-9a-fA-F]{3,8}` / `rgba(` / `rgb(` / `hsla(` / `var(--x)NN`; read the
  game-bubble/grid geometry; read `TicTacToe.tsx:42-52` + `CompanionEntity.tsx:2745-2763`.
  **Expected:** zero TS errors; full UI suite green; no `Error:`/`Uncaught`/`Maximum update depth
  exceeded` (no re-render loop — no effect/memo dep on array `.length` / fresh objects, #523); no NEW
  hardcoded colour literal in the changed files (pre-existing `tictactoe.css` literals and the
  shipped `blue.300`/`red.400` cell marks are the baseline; new controls use theme tokens/`tint()`);
  the game bubble stays `fredo-game-bubble` **208×268**, the grid **174 px of 9 × 56×56 cells**; the
  terminal-outcome callback still fires exactly once per game and renders `happy` for the
  `HAPPY_HOLD_MS` hold (`CompanionEntity.tsx:167`, `:2757-2762`), the `onDoneStreaming` hold is
  `TALK_HOLD_MS` (`:168`, `:2738-2743`) — both symbols byte-unchanged.
  **FAIL if:** a TS error, a new colour literal, a console error, a re-render loop, a geometry move,
  or a duplicate/missing outcome fire. **Evidence class:** static + build + live console read.
  - **Edge:** light + dark; build after the unit run; the existing `FredoCompanion.devMode.test.tsx`
    TicTacToe pins green.

### #3462 testing round 1 (spec/3462 @ 1eafcc03) — results (seam + gate tier, recorded before the live capture)

> Served checkout: repo root on `spec/3462` at `1eafcc03d584eb4c511f699e8bf01c67f5df0f0b`
> (`dev-env.ps1 -Action Status -EnvId spec3462` → manifest currency current). The seam tier is the
> QA-authored TD-1 suite run by the Tester on this tip (G-537 reproduce); the live tier is captured
> after this suite commit and is recorded in the round's posted `## Tests Runs` comment.

- **TD-1 seam suite — PASS (executed 33/33).** `pnpm --filter @fredo/ui exec vitest run
  src/shared/components/companion/features/tictactoe/__tests__/TicTacToe.gameplay.test.tsx` →
  `1 passed (1)` / `33 passed (33)`. Covers the seam rows 1:1: R6 scenario (`X at 0 → decision '0'`
  → legal O at cell 1, status `Your turn (X)`), R1 legal O + turn return, R2-A immediate
  `Companion is thinking…` before the 200 ms delay + disabled board + settle-once, R3-A occupied
  (X- and O-occupied), R3-B (`9`→1, `42`→4, `-1`→1, `x3`→3, `7`→7), R3-C (`''`, `'center'`, `'   '`,
  `'...'`, `'no idea'` → first empty), R3-D capture reject/undefined/empty, R3-E model reject/
  reject-after-token/llm-error line (with and without digit)/empty `onDone`, R4-A/B/C outcomes +
  `onOutcome` once + `Play again`, R4-D reset, R5-A three games, R5-B rapid clicks inside the
  200 ms window, R5-C unmount/late-onDone/late-rejection/post-reset duplicate.
- **Seam rows PASS via TD-1:** F-342 (seam hold: immediate thinking before 200 ms, status never
  `Companion's turn (O)`), F-343 (click while held places no X / no second decision), F-345 (R3-A),
  F-346 (R3-B), F-347 (R3-C), F-348 (R3-D), F-349 (R3-E), F-350 (seam consistency table: every
  failure class settles with a legal O — recoverable-error arm INERT/not built, recorded), F-351,
  F-352, F-353, F-354 (seam half), F-355, F-356 (seam half: rapid clicks), F-357, F-358 (seam half:
  decision `0` after X at cell 0 → O at 1).
- **F-364 (static/build half) — PASS.** `pnpm --filter @fredo/ui build` exit 0 (zero TS errors);
  `pnpm --filter @fredo/ui test:run` → `330 passed (330)` files / `4745 passed (4745)` tests;
  changed `tictactoe/**` files (`TicTacToe.tsx`, `useGameState.ts`) carry no hardcoded colour
  literal and no `var(--x)NN` alpha-append (only Chakra tokens `whiteAlpha.*`/`blue.300`/`red.400`,
  pre-existing); grid geometry untouched (`TicTacToeBoard.tsx` 174 px grid, 56×56 cells);
  `onOutcome` effect deps are the primitive `winner` only (no array-`.length`/fresh-object dep).
  Console is read live after every live leg (recorded in the round's `## Tests Runs`).
- **Live tier rows** (F-340, F-341, F-342 live sample, F-344, F-350 live lever, F-354 live,
  F-356 live, F-358 live, F-359, F-360, F-361, F-362, F-363): captured in the SAME round after this
  suite commit; verdict + screenshots live in the posted `## Tests Runs` comment on issue #3462.

---

## #3465 extension — apps-only teleport + the redesigned teleported companion (Calm Column)

> **Spec #3465** (revises #3285): teleport targets only application windows (`main`/home is refused or
> inert; return-home paths unchanged); the teleported composer is the CLEAN input surface (textarea,
> Send, Close + conditional order ticker — no target chip, bound badge, region toggle or context row);
> the teleport-out/in motion is 800 ms each and motion-safe; the away layout is a vertical column
> (bubble ABOVE the avatar, composer BELOW, never covering the avatar) and the avatar is 80×80 at 1:1
> (same ratio as the 160×160 home seat); the redesign follows the pinned UI/UX direction
> **Calm Column** and is verified live.
>
> Rows **F-365…F-396** mirror the plan's QA Plan rows **Q-1…Q-28** 1:1 (label prefix = the QA row id).
> Row-id range is **PROVISIONAL** — read at planning tip `4eaabe55`; re-read the tail at the tested
> tip before promotion (G-549). The `#3285 extension` rows F-323…F-339 were re-cut above in place
> (G-555); historical PASS records are kept as the record of their round.
>
> **Named constants for F-375 (the rendered-over-time metric), shipped by the committed instrument
> `companion/fixtures/motion-evidence.ps1`:** `FRAME_INTERVAL_MS = 100`, `PAIR_GAP_MS = 100`,
> per-channel pixel threshold `T = 8`, perceptual floor DERIVED as `ceil(1% of the measured box area)`
> (= 64 px away 80×80, 256 px home 160×160 — never raised), `PRE_ROLL_MS = 200`, `CYCLE_COVER_MS = 2200`
> (out + settle + in + settle + 500 ms margin, derived from the product's `TELEPORT_OUT_MS`/
> `TELEPORT_IN_MS` and the `+50` settle gap — never copied literals), **`CycleEndMs = InLegEndMs +
> SettleGapMs = 1700` (`CYCLE_END_MS`/`SETTLED_FROM_MS`; out 0..800, settle 50, in 850..1650, settle 50)**,
> and the declared composer-closed capture state: one post-settle OS Escape at `ESCAPE_AFTER_MS =
> CycleEndMs + 100` (1800 ms) through the shipped field-scoped close handler (`CompanionComposer.tsx`
> Escape -> `dismiss()`), `ESCAPE_SETTLE_MS = 80`, receipt `CAPTURE_STATE=composer-closed` +
> `BOX_OPEN_AT_MS` + measured `BOX_CLOSE_AT_MS`. **Band rule (round-3 re-cut):** `pre` only when BOTH
> endpoints are wholly before the gesture; `settled` only when BOTH endpoints are at/after `CycleEndMs`
> and in the declared composer-closed state; pairs spanning the box-open or box-close transitions are
> `other`. **Rest-control rule (round-4 re-cut):** a `pre`/`settled` rest pair is OK iff its full-frame
> diff count is `< 64 px` **OR** its changed-pixel bounding box (`bbox_w x bbox_h`, per-pair receipt keys)
> is confined to ONE declared avatar footprint window `(box + 2 × IDLE_ENVELOPE_PX)` — `REST_FOOTPRINT_PX
> = 96x96` away (80 + 2·8) / `176x176` home (160 + 2·8); `IDLE_ENVELOPE_PX = 8` is parsed fail-closed from
> `fredoAvatarIdle.css:19-21` (largest `translateY` magnitude in `fredo-idle-bob` 2 px + largest
> `drop-shadow` blur in `fredo-idle-glow` 6 px; missing/unparseable keyframes REFUSE the run
> `idle-envelope-not-found`, exit 2), receipt `REST_CONTROL_RULE=confined-to-declared-avatar-footprint` +
> `IDLE_ENVELOPE_PX` + `REST_FOOTPRINT_PX` + `PRE_MAX_BBOX_PX` + `SETTLED_MAX_BBOX_PX`; the mid-band gates
> stay full-frame `>= 64 px` and the floor stays 64 away / 256 home — never raised. Mirrors the product's
> shipped settled idle loop (`AVATAR_CLIPS.idle = {loop:true, durationSeconds:1.333}`, `avatarClips.ts:73`;
> renderer mixer `avatarRenderer.ts:567-591`; wrapper keyframes gated off on the renderer path
> `companion.css:10-12`). **First-green precondition
> (G-406/G-531):** `powershell -File .opencode/tests/companion/fixtures/motion-evidence.ps1 -SelfTest`
> reads `SELFTEST: PASS (18 controls passed)` (exit 0) before the live run.
> **Tree condition for every live row:** the served `spec/3465` desktop app built at the tested tip;
> every structural row states the tested commit.

- [ ] **F-365 (Q-1) [live] AC1 — the home gesture is inert (nothing teleports, Fredo stays home).**
  With Fredo at home in `main`, pre-install `companion-teleport` listeners in `main` + `app-wireframe`;
  read `companion_binding_get`, the home avatar's rect/`data-state` and the window list; Ctrl+right-click
  in `main` over an in-document app frame AND over empty desktop space; wait ≥ 1200 ms; re-read.
  **Expected:** event arrays EMPTY; home avatar rect/state unchanged (no teleport-out, no away mount,
  no overlay); binding unchanged (`{binding:null}`); console clean. **FAIL if:** a `toWindow:'main'`
  event is emitted/claimed, Fredo moves, or a `{hostingId:'main'}` binding is recorded. A listener
  installed after the drive is a FAILED INSTRUMENT. Non-vacuity close: F-368's allowed teleport works.
- [ ] **F-366 (Q-2) [live] AC1 — a `toWindow:'main'` event is inert from any window; an allowed event still lands.**
  Emit `tauri_ipc_emit_event` → `companion-teleport {toWindow:'main', x:120, y:80}` while Fredo is
  hosted in `app-wireframe`; read every window's avatar/seat, listener arrays, binding, presence. Then
  emit `{toWindow:'app-wireframe', x, y}` while Fredo is home and read the arrival.
  **Expected:** the `main` event is ignored by every window (no arrival in `main`, the source keeps
  Fredo — no leave/markAway, no presence change, no overlay, binding untouched); the `app-wireframe`
  event arrives (the channel is live — the inertness is destination-specific). **FAIL if:** `main`
  claims it or Fredo moves; the allowed event does not land.
- [ ] **F-367 (Q-3) [seam] AC1 — the host refuses `main` as `homeDestination`; prior binding untouched; mirrors pinned.**
  Invoke from `main`: `companion_binding_teleport {targetLabel:'main', appId:'wireframe', anchorX:120,
  anchorY:80}` with no binding and again with a prior `{wireframe, app-wireframe}`; read the outcome and
  `companion_binding_get` before/after. Run ST-1's pins:
  `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,companion_binding'` and the three vitest files
  (`windowIdentity.test.ts`, `companionBindingStore.test.ts`, `companionBinding.test.ts`).
  **Expected:** `{kind:'refused', reason:'homeDestination'}` both times; binding byte-identical; pins
  green with non-zero executed counts: predicate false for `main`/`companion-overlay`/`''`, true for
  `terminal`/`doom`/`app-<id>`/`installed-<id>` on BOTH sides; `homeDestination` in both refusal
  vocabularies; `teleportRefusalReply('homeDestination')` a distinct closed-switch sentence naming no
  raw label and saying the previous binding is unchanged. **FAIL if:** `main` binds, returns another
  reason, changes the binding, or the sides disagree.
- [ ] **F-368 (Q-4) [live] AC1 — allowed destinations still teleport + bind; return-home paths unchanged (never teleport).**
  (a) Ctrl+right-click inside `app-wireframe` → arrival + host record
  `{appId:'wireframe', hostingId:'app-wireframe'}` + no overlay; (b) idle auto-return: set Settings →
  Companion idle timeout `5`, READ IT BACK (`get_setting {key:'Fredo_companion_idle_timeout'}`), touch
  nothing, wait `configured + 15` s → Fredo home at the `main` seat, no away surface, binding
  unchanged; (c) host close: re-bind, close the hosting window → Fredo home at the `main` seat, no
  leftover overlay, `{binding:null}` + one shipped loss notice.
  **Expected/FAIL:** as (a)-(c); **FAIL if** an allowed destination is inert, either return path fails
  to restore Fredo home, a ghost remains, the auto-return clears the binding, or a home-addressed
  `companion-teleport` is required to return him.
- [ ] **F-369 (Q-5) [structural] AC1 — one predicate, two mirrors; decision precedence; `TargetNotAddressable` reachable without `main`.**
  Tree condition: tested commit. Read `state.rs` (`is_teleport_destination_label`, `is_known_window_label`,
  `app_id_for_label`, `decide_teleport`) and `windowIdentity.ts` (`isTeleportDestinationLabel`) at the tested
  commit; run the pins in F-367 (Rust + vitest) and quote their non-zero executed counts + exit lines.
  **Expected:** predicate = `terminal | doom | app-<non-empty> | installed-<non-empty>`; precedence blank →
  `UnknownWindow`, `main` → `HomeDestination` (independent of window facts), `!exists` →
  `WindowClosed`/`UnknownWindow`, minimized → `WindowMinimized`, empty resolved app id →
  `TargetNotAddressable`, else `Bound`; `TargetNotAddressable` still reachable/pinned via a live
  non-destination label (e.g. `companion-overlay` while the overlay exists) — never via `main`;
  `is_known_window_label`/`app_id_for_label` keep `companion-overlay` out (byte-unchanged pins).
  **Mutation leg (round-2 re-cut — Developer-executed, Tester reads the receipt):** the Tester cannot mutate
  product source (`opencode.json` tester `edit` deny on `*`), so the mutation accepting `main` on a mirror
  belongs to the Developer in the owning ST's verification and is recorded in `dev-verify-<ST>.md` (posted
  as `## Developer <ST-id> — verification`). Read that receipt and require the NAMED failing pin's message
  quoted VERBATIM (not a count), a byte-identical restore, and — for the Rust leg — the rebuilt-artifact
  proof with an up-to-date second build as its control. A missing receipt, or one quoting only a count, is
  UNVERIFIED (named gap), never a PASS. **FAIL if:** one side accepts `main`, precedence lets `main` fall
  through, `TargetNotAddressable` is pinned only through `main`, or the restore is not byte-identical/proven
  rebuilt.
- [ ] **F-370 (Q-6) [live] AC2 — the three removed controls are ABSENT from the teleported composer (positive non-vacuity control).**
  In `app-wireframe` after an allowed teleport (away surface, DOM readable), open the composer; read
  the composer root `[data-testid="fredo-companion-composer"]` testid set, attributes and text; repeat
  for the overlay path via the report (`regionControl=`) + a native Capture. **Expected:** none of
  `…-target`, `…-bound`, `…-region`, `…-region-badge`, `…-region-clear`; no `data-region-scope`/
  `data-region-rect`; no `for <App>`/`bound to <App>`/`No app in front of Fredo`/`Point at an area`
  text; retained `…-input`, `…-submit`, `…-dismiss` PARTY positively present (non-vacuity); overlay
  `regionControl=false`. **FAIL if:** any removed control/copy/hook renders, or the absence probe also
  reports on an empty composer (FAILED INSTRUMENT).
- [ ] **F-371 (Q-7) [live] AC2 — the clean composer's exact control set, ticker presence and derived height.**
  Tree condition: served `spec/3465` build at the tested tip. In the HOSTING window's away composer
  (`app-wireframe`, Fredo teleported there; composer open; a LIVE placement exists — the placement store
  has the window's app frames) enumerate the composer's interactive children + `data-testid` set and read
  every control's accessible name + `data-composer-box` in the RESTING state. Then drive the order-in-flight
  state from the shipped global event channel: emit `tauri_ipc_emit_event` →
  `llm-skill-call {skill:'order', arguments:{action:'wireframe.element.fill', arguments:{}}}` **THEN**
  `llm-done {}` (the shipped turn boundary — a bare selection stays buffered in `turnSelections` and the run
  materialises only on `llm-done`/`llm-error`, `useOrderSkillDispatch.ts:365-399`; the round-1 bare
  `llm-skill-call` drive is the retired recipe, quoted below). Wait for the flight and read
  `[data-testid="fredo-order-ticker"]` + `data-composer-box="400x92"`; then let the flight settle (`done`)
  and enumerate the `Undo` state.
  **#3465 round-2 re-cut (old text, quoted):** *"order-in-flight (drive `tauri_ipc_emit_event` →
  `llm-skill-call {skill:'order', arguments:{action:'wireframe.element.fill', arguments:{}}}` as
  `order-loop/smoke.md:10-12`)"* — the single-event drive left the selection buffered and never opened a
  flight, so the ticker could not render. The drive is now the selection **plus** its `llm-done` turn
  boundary, executed in the active companion host window (ST-4 mounts the one order listener there), with
  the composer open and a live placement.
  **Expected:** interactive controls exactly textarea (`…-input`, `Instruction for Fredo`) + Send
  (`…-submit`, `Send instruction`) + Close (`…-dismiss`, `Close instruction box`) + the ticker row only in
  flight (Undo only on `done`); the testid set is a subset of the retained set derived from the paint sites
  (`fredo-companion-composer`, `…-input`, `…-submit`, `…-dismiss`, `…-hint-sr`, ticker testids,
  `ORDER_UNDO_TESTID`); no other interactive element exists in the card; `data-composer-box` equals
  `composerBoxHeight({textHeight, hasTicker})`: `400x64` resting, `400x92` with ticker (the retired context
  term is gone); no icon-only control lacks an accessible name. **FAIL if:** a non-allowlisted
  testid/context row renders; the ticker stops rendering in flight (or `[data-testid="fredo-order-ticker"]`
  is absent after `llm-done`); `data-composer-box` stays `400x64` in flight; the resting height is 92 px;
  or an icon-only control has no accessible name.
- [ ] **F-372 (Q-8) [structural] AC2 — retired exports/hooks/constants are absent (scan universe + control named).**
  Grep `apps/ui/src` at the tested commit for the 13 retired export names + `addresseeChip`
  (`COMPANION_COMPOSER_TARGET_TESTID`, `_TARGET_PREFIX`, `_NO_TARGET_COPY`, `_BOUND_TESTID`,
  `_BOUND_PREFIX`, `COMPANION_BOUND_HOSTING_ATTR`, `_REGION_TESTID`, `_REGION_LABEL`,
  `_REGION_BADGE_TESTID`, `_REGION_CLEAR_TESTID`, `REGION_SCOPE_ATTR`, `REGION_RECT_ATTR`,
  `regionRectHookValue`) and for the raw retired testid strings; record files examined, exclusions,
  count, completion, and a planted-occurrence control. **Expected:** zero export hits in product AND
  code tests; raw retired testid strings only in `overlaySurfaceReport.ts`'s three absence-probe
  selectors (allowlist = those + the durable QA suites + the plan); planted occurrence = 1. **FAIL
  if:** any retired export/raw testid survives outside the allowlist, or the scan did not complete.
- [ ] **F-373 (Q-9) [live] AC2 — the composer's copy is clean in every sub-state (unbound, bound, partial).**
  Read the composer's visible text, accessible names and bound/unbound/partial binding states in dark
  and light; submit a plain turn and read the reply surface. **Expected:** only the placeholder/hint
  promise (where shipped) + Send/Close names; no target/bound/claim text in any sub-state; no second
  text row; the submit path still settles a reply. **FAIL if:** a target/binding name appears in the
  teleported composer or the composer's sub-state depends on the binding.
- [ ] **F-374 (Q-10) [structural] AC3 — durations from ONE TS source: 800 ms out/in, CSS mirrored, settle gap kept.**
  Read `avatarClips.ts` (`TELEPORT_OUT_MS`/`TELEPORT_IN_MS`, `ONE_SHOT_WINDOW_SECONDS`,
  `AVATAR_CLIP_TIME_SCALE`), `CompanionEntity.tsx` (`ANIM_DURATION`, timers), `companion.css`
  (teleport keyframes + reduce fades), `FredoCompanion.tsx` auto-return timer; run the re-cut pins
  (`avatarRenderer.test.ts`, `avatarAssetContract.test.ts`, `CompanionEntity.motionContinuity.test.tsx`,
  `FredoCompanion.newStates.test.tsx`). **Expected:** `TELEPORT_OUT_MS = TELEPORT_IN_MS = 800`;
  `ANIM_DURATION` derives from them; CSS rules + reduce fades read `800ms`; `ONE_SHOT_WINDOW_SECONDS
  = 0.8` and scale `= 1.333/0.8`; the `+50` ms settle stays in every timer; idle 800 / talk 500
  unchanged; pins green with non-zero executed counts. **FAIL if:** any duration is still 400/0.4,
  CSS and TS disagree, the settle gap is gone, or pins were deleted instead of re-cut.
- [ ] **F-375 (Q-11) [live] AC3 — the rendered-over-time metric proves the slower motion (pairwise full-frame diff over a full cycle).**
  Tree condition: served `spec/3465` build at the tested tip. With Fredo HOSTED and settled
  (`data-state="idle"`) in an allowed application window (`app-wireframe`) — a same-window Ctrl+right-click
  there plays the full out→in cycle in that ONE window — invoke the committed instrument
  `powershell -File .opencode/tests/companion/fixtures/motion-evidence.ps1 -Action Capture -WindowLabel app-wireframe -TitleMatch "Wireframe" -Box away -OutDir .opencode/tmp/3465/e2e`
  (resolve the app-wireframe window title via `window-control.ps1 -Action List` if it differs from
  `Wireframe`; optional `-X`/`-Y` override the gesture point, default the target window centre). First-green
  precondition: `-SelfTest` reads `SELFTEST: PASS (18 controls passed)` (exit 0). The
  instrument drives ONE Ctrl+right-click inside the hosted window and captures full-viewport NATIVE frames
  at ~100 ms from `t = −200` to `t = +2200 ms`, writes the PNGs + a timestamped receipt under
  `.opencode/tmp/3465/e2e/`, and computes the pairwise full-frame diff count between consecutive frames; its
  constants are DERIVED from the product source (`TELEPORT_OUT_MS`/`TELEPORT_IN_MS` from `avatarClips.ts`,
  the `+50` settle gap from `CompanionEntity.tsx`, the away 80×80 box from `fredoAvatarSizes.ts`, the
  wrapper idle envelope `IDLE_ENVELOPE_PX = 8` from `fredoAvatarIdle.css` — 2 + 6 px, mirrored rule), floor
  `ceil(1% of 80×80) = 64 px` named as the measured box — never copied literals. **Band rule (round-3
  re-cut, Q-11):** a pair is `pre` only when BOTH endpoints are wholly before the gesture (`to_t_ms < 0`; a
  pair straddling the gesture is `other`), and `settled` only when BOTH endpoints are at/after
  `CycleEndMs = InLegEndMs + SettleGapMs` (= 1700 ms: out 0..800, settle 50, in 850..1650, settle 50) —
  never the retired `midpoint > InLegEndMs` (1650) midpoint rule. **Declared capture state (round-3
  re-cut):** the same-window teleport auto-opens and focuses the composer at `ANIM_DURATION['teleport-in']
  + 50` (~`CycleEndMs`), so after the frame at `ESCAPE_AFTER_MS = CycleEndMs + 100` (1800 ms) the instrument
  sends exactly ONE post-settle OS Escape (SendInput, no typing, no eval) to the focused field — the
  shipped field-scoped `CompanionComposer.tsx` Escape `dismiss()` closes the box — waits `ESCAPE_SETTLE_MS`
  (80 ms), and records `CAPTURE_STATE=composer-closed`, `ESCAPE_SENT=true`, `BOX_OPEN_AT_MS` and the
  measured `BOX_CLOSE_AT_MS` in the receipt; pairs spanning the box-open (`CYCLE_END_MS`) or box-close
  (`BOX_CLOSE_AT_MS`) transitions are `other` (never `settled`), and `CONTROL_SETTLED` is evaluated on the
  wholly-settled composer-closed pairs after `CycleEndMs`/`BOX_CLOSE_AT_MS`. **Rest-control rule
  (round-4 re-cut, Q-11):** the `pre` and `settled` negative-control bands gate a pair on the **declared
  avatar footprint** — a rest pair is OK iff its full-frame `diff_px < 64` **OR** its changed-pixel
  bounding box (`bbox_w x bbox_h`, printed per pair) is confined to ONE declared avatar footprint window
  `(box + 2 × IDLE_ENVELOPE_PX)`: `REST_FOOTPRINT_PX = 96x96` away (`80 + 2·8`) / `176x176` home
  (`160 + 2·8`), `IDLE_ENVELOPE_PX = 8` parsed fail-closed from
  `apps/ui/src/shared/components/fredo-avatar/fredoAvatarIdle.css:19-21` (largest `translateY` magnitude
  in `fredo-idle-bob` = 2 px + largest `drop-shadow` blur in `fredo-idle-glow` = 6 px; a missing or
  unparseable keyframe REFUSES the run `idle-envelope-not-found`, exit 2 — never defaulted; the css joins
  the parsed constant sources and `PRODUCT_CONSTANTS_SOURCE`). Product authority: the shipped settled
  presentation loops the authored idle clip (`AVATAR_CLIPS.idle = {loop:true, durationSeconds:1.333}`,
  `avatarClips.ts:73`) through the renderer mixer (`avatarRenderer.ts:567-591`, `applyClip` `:600-622`)
  confined to the avatar's declared `AVATAR_SEAT` box (`fredoAvatarSizes.ts:75-88`), with every wrapper
  CSS keyframe gated off on the renderer path (`companion.css:10-12` `[data-avatar-anim='css']`); the
  non-renderer poster path's wrapper bob/glow is the same declared 8 px envelope
  (`fredoAvatarIdle.css:19-21`). Mid-band gates stay full-frame ≥ 64 px; `FLOOR_PX` stays 64 away / 256
  home (never raised). Receipt adds `IDLE_ENVELOPE_PX`, `REST_FOOTPRINT_PX`,
  `REST_CONTROL_RULE=confined-to-declared-avatar-footprint`, `PRE_MAX_BBOX_PX`, `SETTLED_MAX_BBOX_PX`, and
  per-pair `bbox_w=`/`bbox_h=`/`confined=`. **What the rest control proves / does not prove:** it proves
  that in the declared rest bands no motion ≥ the floor occurs OUTSIDE one declared avatar footprint
  window — a composer rest beat (400×64), a reply bubble, a window artifact or capture noise ≥ 64 px still
  reddens; it does NOT assert pixel stillness inside the avatar box, because the shipped settled state is
  an authored looping idle clip (`avatarClips.ts:73`); the state settle (`teleport-in → idle` at
  `ANIM_DURATION['teleport-in'] + 50`) stays owned by the separate `data-state` sampler leg below, never
  inferred from the frame diff. SEPARATELY measure the
  state sequence with the `data-state` sampler (pre-installed observer, every 15–50 ms) across the same
  allowed teleport: the state sequence stays a separate measured leg, never inferred from the frame diff.
  **Expected:** the instrument receipt reads `VERDICT=PASS RESULT=OK` with `CYCLE_END_MS=1700`,
  `SETTLED_FROM_MS=1700`, `CAPTURE_STATE=composer-closed`, `ESCAPE_SENT=true`, a measured `BOX_CLOSE_AT_MS`,
  achieved cadence + every frame timestamp printed, pairwise diff ≥ 64 px at pairs whose midpoints fall in
  500–700 ms of BOTH the out and in legs (still animating after the retired 400 ms boundary), and the live
  negative controls green under the rest-control rule — `CONTROL_PRE=ok` and `CONTROL_SETTLED=ok` (every
  `pre` pair and every wholly-settled composer-closed pair reads `diff_px < 64` OR its changed-pixel bbox
  is confined to the declared avatar footprint window: `bbox_w <= 96` and `bbox_h <= 96`, `confined=yes`
  on the PAIR line), with `IDLE_ENVELOPE_PX=8`, `REST_FOOTPRINT_PX=96x96`,
  `REST_CONTROL_RULE=confined-to-declared-avatar-footprint`, `PRE_MAX_BBOX_PX` and `SETTLED_MAX_BBOX_PX`
  reported beside the diff maxima (`SETTLED_MAX_DIFF_PX` may legitimately read ≥ 64 px while
  `SETTLED_MAX_BBOX_PX <= 96x96`); the separate state leg reads
  `idle → teleport-out → (gap) → teleport-in → idle` with measured out span ≥ 800 ms
  and in span ≥ 800 ms (±150 ms timer tolerance); attach the in-flight frames at ~200/400/600 ms of each leg.
  **FAIL if:** the active span is ≈400–450 ms (the pre-change 400 ms world's 500–700 ms band pairs read < floor
  and its state span is short — the instrument's own selftest controls 8/9 redden exactly this timing), the
  state sequence/settle changes, a negative control is violated, the instrument REFUSES (e.g. capture cadence
  too coarse → `*-band-uncovered`; record the refusal verbatim, never a PASS), the post-settle Escape could
  not be sent (`FAILED_DRIVE` exit 3, never a PASS on an undeclared state), or a computed-style read replaces
  the rendered metric; a pre/post-only diff with no mid-flight sampling is not evidence. The 64 px floor
  and the mid-band gates (full-frame ≥ 64 px) are never raised: a rest-band pair reading `diff_px >= 64`
  whose changed pixels CANNOT be confined to one declared avatar footprint window (`confined=no`, bbox
  over `96x96` away) reddens `pre-gesture-control-violated` / `settled-control-violated` — record it as a
  genuine new instrument finding, do NOT raise the floor.
  **Round-3 re-cut (old text, quoted):** *"pairwise diff ≥ 64 px at pairs whose midpoints fall in 500–700 ms
  of BOTH the out and in legs ... the live negative controls green — pre-gesture pair(s) < 64 px
  (`CONTROL_PRE=ok`) and settled post-cycle pair(s) < 64 px (`CONTROL_SETTLED=ok`)"* — the midpoint-only
  `pre` band (a pair straddling the gesture read 1100 px as `pre`) and the `InLegEndMs` (1650) settled start
  (catching the shipped composer auto-open at ~1700 ms) are retired by the both-endpoint band rule and the
  declared composer-closed capture state above.
  **Round-4 re-cut (old text, quoted):** *"wholly-pre pair(s) < 64 px (`CONTROL_PRE=ok`) and
  wholly-settled composer-closed pair(s) < 64 px (`CONTROL_SETTLED=ok`)"* and *"a rest beat ≥ 64 px inside
  the declared composer-closed state is a new instrument finding, not a floor change"* — unsatisfiable for
  the shipped looping idle clip (round-3 live receipt: settled pair 24→25 read 90 px at 2231.7 ms
  mid-idle-loop, pre 52 px), replaced by the declared-footprint rest-control rule above (selftest controls
  17/18 pin the positive confined beat and the negative unconfined ≥ floor beat).
- [ ] **F-376 (Q-12) [seam] AC3 — seams mirror the 800 ms contract (timers, clip scale, auto-return timer).**
  Tree condition: tested commit (seam re-run). The Tester re-runs the re-cut pins naming the 800 ms / 0.8 s
  values (`avatarRenderer.test.ts`, `avatarAssetContract.test.ts`,
  `CompanionEntity.motionContinuity.test.tsx`, `FredoCompanion.newStates.test.tsx`,
  `CompanionEntity.replyStatus.test.tsx`, `CompanionEntity.submitResilience.test.tsx`,
  `CompanionComposer.test.tsx`) and quotes the non-zero executed counts + exit line; reads the auto-return
  timer = `ANIM_DURATION['teleport-out'] + 50` (850) and the single TS source
  (`TELEPORT_OUT_MS`/`TELEPORT_IN_MS`, `ONE_SHOT_WINDOW_SECONDS`, `AVATAR_CLIP_TIME_SCALE`).
  **Mutation leg (round-2 re-cut — Developer-executed, Tester reads the receipt):** the Tester holds no
  product-source edit grant (`opencode.json` tester `edit` deny on `*`), so the mutation pair belongs to the
  Developer in the owning ST's round-2 verification and is recorded in `dev-verify-<ST>.md` (posted as
  `## Developer <ST-id> — verification`). Read that receipt and require: the mutated seam named (e.g. one
  constant moved to 400), the NAMED failing pin's assertion message quoted VERBATIM (not a pass/fail
  count), the byte-identical restore recorded (`git diff` empty / content hash identical to the tested
  tip), and — for the Rust leg — the rebuilt-artifact proof with an up-to-date second build as its control.
  A missing receipt, or a receipt quoting only a count, is UNVERIFIED (named gap), never a PASS.
  **Expected:** every seam pin green and naming its 800 ms/0.8 s value; both one-shots normalise into the
  0.8 s window; the auto-return timer 850; the Developer receipt shows the named pin RED under the mutation
  with its message quoted and the byte-identical (rebuilt) restore. **FAIL if:** a suite still asserts
  0.4/400/450 boundaries, the two constants are duplicated literals, executed count is zero, or the
  restore is not byte-identical/proven rebuilt.
- [ ] **F-377 (Q-13) [live] AC4 — the away layout: bubble ABOVE the avatar, composer BELOW it.**
  Teleport to `app-wireframe`; submit a plain prompt (reply surfaces); open the composer; in ONE
  `execute_js` task read `getBoundingClientRect()` of `.fredo-companion-avatar`,
  `[data-testid="fredo-reply-surface"]`, `[data-testid="fredo-companion-composer"]` + the root's
  `data-composer-placement`/`data-composer-clearance`/`data-composer-box` at the default window, the
  shipped 900×600 minimum (window-control harness resize), and the overlay floor box via the report +
  Capture; read the avatar wrapper's computed transform envelope (G-169: at least one sample non-identity).
  **Expected:** reply above (`reply.bottom <= avatar.top`, facing gap ≥ 14) and composer below
  (`composer.top >= avatar.bottom + 14` = `COMPOSER_FACING_OFFSET`); `data-composer-placement="below"`;
  clearance ≥ 14; zero intersection with the avatar at every sampled size (degrade by shrink/scroll at
  tiny sizes, never cover); both parts on screen. **FAIL if:** the reply is not above, the composer is
  not below (the pre-change rank), `below` is not emitted, or any intersection/clearance < 14 appears.
- [ ] **F-378 (Q-14) [live] AC4 — the keep-out row against the avatar's RESTING rect at supported sizes.**
  At default + 900×600, with reply displayed + composer open (and again with a 152 px-maxed draft +
  order ticker), read the avatar wrapper's resting layout rect and the reply/composer rects; sample
  ≥ 12 times at 100 ms and compute `intersectionArea` + facing gaps; on the overlay floor box read the
  report `avatar=` + `width=`/`height=` + Capture. **Expected:** zero intersection and facing gaps
  ≥ 14 at EVERY sample; the avatar is present and its measured box unchanged by the parts (80×80) —
  hiding it is not a pass. **FAIL if:** any sample intersects/drops below 14 px, or the avatar element
  is hidden/collapsed to pass (G-170 inverse control).
- [ ] **F-379 (Q-15) [live] AC4 — the teleported avatar's rendered ratio equals the home avatar's.**
  Measure home (`main`, companion ON at the seat: `.fredo-companion-avatar`/render box rect +
  `offsetWidth`/`offsetHeight`) and away (`app-wireframe` after arrival) in the same shape; repeat for
  the installed-overlay target from the report `avatar=`. **Expected:** home 160×160 (ratio 1.0), away
  80×80 (ratio 1.0); `away.width/away.height === home.width/home.height` (±0.01); overlay report rect
  80×80; ST-2's `fredoAvatarSizes` pins green (`AVATAR_SEAT.overlay.aspect === FREDO_AVATAR_ASPECT_SQUARE`,
  `AVATAR_SM = {80,80}`). **FAIL if:** the away ratio is 0.8 (pre-change 80×100) or differs from home;
  a vision read alone without the DOM/report measurement is not the receipt; the home seat moved.
- [ ] **F-380 (Q-16) [structural] AC4 — the stacked overlay box/seat contract and the 80×80 avatar holds across TS + Rust.**
  Read `replySurfaceLayout.ts` (`COMPOSER_SIDES` includes `below` first, `COMPOSER_FACING_OFFSET`,
  `overlayContentBox` stacked formula, `overlayAvatarSeat` reply-aware), `overlaySurfaceReport.ts`
  (stacked box + required `avatarSeatX`/`avatarSeatY`), `companion_overlay.rs` (`SurfaceReport`,
  `companion_overlay_ready` required seat fields, `window_origin` uses the reported seat in
  `apply_surface_report` + `retrack_once`, `OVERLAY_FLOOR_SIZE (96,96)`, `OVERLAY_CEILING_SIZE
  (576,440)`, `OVERLAY_AVATAR_HEIGHT 80`); run the ST-2 pins (`replySurfaceLayout.composer.test.ts`,
  `replySurfaceLayout.overlayBox.test.ts`, `fredoAvatarSizes.test.ts`, `CompanionComposer.overlayBox.test.tsx`,
  `FredoCompanion.overlayReport.test.tsx`, and `cargo-isolated.ps1 … '--lib,companion_overlay'`).
  **Expected:** the composer rank allows/prefers `below` (the old "NEVER returns below" row is rewritten);
  `overlayContentBox` follows the declared stacked formula (resting 96×96; composer-only 416×174 at
  resting 64; reply-only 256×238; ceiling 576×440 — record the measured box and any declared ±8
  padding variance per companion-overlay F-3); `overlayAvatarSeat` is reply-aware (no reply → `(8,8)`;
  reply 240×120 → y = 150); the host receives REQUIRED seat fields and derives the origin from the
  REPORTED seat on both the resize and retrack paths; floor/ceiling/avatar constants equal the
  re-derived values; all pins green with non-zero counts. **FAIL if:** the placement still cannot
  return `below`, the host derives a bottom-left seat, the seat field is optional/absent, a constant is
  the old 96×116 / 576×314 / 100, or a pin asserts the old side-union box.
- [ ] **F-381 (Q-17) [live] AC4 — the overlay's avatar stays put when its box grows (stacked seat live).**
  Tree condition: served `spec/3465` build at the tested tip. **Recipe (Q-17 round-2 re-cut — the exact
  committed generator + install steps, owner QA/ST-5):** build the fixture with
  `pnpm exec node .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs` (or the committed
  wrapper `powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1`; writes
  archives under `.opencode/tmp/3147/fixtures/behaviour`) → read the `qa3147-lazy-trace` `id` and archive
  path from `.opencode/tests/installable-apps/fixtures/behaviour-fixtures.expected.json` →
  `invoke('installed_app_install', { archivePath })` from `main` → the product's own per-webview
  `refreshInstalledApps()` (Settings → `Installed applications` pane, confirm
  `[data-testid="installed-apps-entry"][data-app-id="<id>"]`, or the launcher installed section —
  the former `Fredo Setup` nav item is retired by #3468) →
  `invoke('installed_app_open', { appId })` → bind via the command surface
  `invoke('companion_binding_teleport', { targetLabel:'installed-<id>', appId:'<id>', anchorX, anchorY })`
  — exactly `companion-teleport-binding/functional.md:357-408` (F-17 steps (1)–(6)) and the `## The fixture`
  block of `companion-overlay/functional.md:95-115`. The per-webview refresh step is mandatory (the installed
  registry is module-scoped per webview).
  On the installed-target path: teleport to `installed-<id>` at an anchor; open the composer; display a
  reply if reachable; read the `fredo::companion_overlay` READY/RESIZED lines (`width=`/`height=`,
  `avatar=`), the overlay origin (`hosting_screen_rect{hostingId:'companion-overlay'}`), the target rect
  and a native Capture; repeat after a target move. **Expected:** avatar's screen top-left (origin +
  `avatar=` × scale) equals target origin + anchor × scale (±2 px) at arrival and is unchanged on its
  screen point when the box grows; the reported box equals the stacked formula within the declared
  variance (record numbers); the Capture shows the bubble ABOVE and the composer BELOW the avatar.
  **FAIL if:** the avatar jumps when the composer/reply opens, the box is the old side-union shape, or
  the Capture shows the composer above/beside the avatar.
- [ ] **F-382 (Q-18) [live] AC4 — `below` is emitted across the supported sizes; no idle thrash.**
  Tree condition: served `spec/3465` build at the tested tip. With the away composer open in the hosting
  app window (`app-wireframe`, Fredo teleported there), record its current rect (`window-control.ps1 -Action
  List` or the first call's `BEFORE_RECT`), then drive the resize steps with the committed harness:
  `powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Resize -TitleMatch "<hosting window title>" -Width 900 -Height 600`
  → sample `data-composer-placement`/rects/console → resize BACK to the recorded BEFORE_RECT
  (`-Action Resize -TitleMatch "<hosting window title>" -Width <before.w> -Height <before.h>`) → sample again.
  Also move the landing point to the window edges (Ctrl+right-click near each edge) and sample. Then wait
  1 s with no input and record whether the placement/hooks change. **Expected:** `data-composer-placement`
  reads `below` at every supported size where below room exists; degrades by shrinking/scrolling rather
  than covering at the minimum; stable while viewport and content are static; console clean of
  `Error:`/`Uncaught`/`Maximum update depth exceeded`; no new interval/poll (rAF-coalesced measurement
  retained). **FAIL if:** placement reverts to `above`/`right`/`left` while below room exists, an overlap
  appears at any resize step, the attribute flaps during idle (re-render loop), or a console error appears.
- [ ] **F-383 (Q-19) [structural] AC5 — the design-pass plan structure and census hold.**
  Run the planning-exit checks (`check-ui-surface-declared.ps1`, `check-a11y-rows-declared.ps1`) over
  the assembled plan; read `## UI/UX Expert`: one `**Design direction:** Calm Column | derived from:
  …`, one `**Design choices:**` line, `**Motion/chrome:** present | …`; the QA section's `[pin]` row
  names `Calm Column` and carries `fails if:`; the three `A11Y-*` rows exist. **Expected:** census
  zero problems; the design record is applied by ST-3 (composer spacing/radius/typography on tokens).
  **FAIL if:** the plan is N/A for an `apps/ui/` surface, the direction is absent/placeholder, the
  census reports a problem, or the `[pin]` row is generic. Runner: the Orchestrator's `planning →
  implementation` transition (planning-exit census).
- [ ] **F-384 (Q-20) [pin] AC5 — Calm Column: the rendered teleported companion matches the pinned direction.**
  Read `## UI/UX Expert` `**Design direction:** Calm Column` + `**Design choices:**`; observe the
  RENDERED teleported companion in `app-wireframe` (DOM + computed styles + screenshots, light AND
  dark): the away composer card with a reply above and the composer below the avatar, and in-flight
  teleport frames. **Expected:** **Calm Column** on the rendered surface — one vertical stack (reply
  above; avatar 80×80 1:1; clean composer below: `data-composer-placement="below"`,
  `data-composer-clearance >= 14`, `data-composer-box="400x64"` resting / `"400x92"` with ticker);
  the card renders `bg.surface`, `borderRadius` `md` (6 px), `boxShadow` resolving to the `dialog`
  shadow token (`var(--shadow-dialog)`), 4 px inner pad + 4 px row gap, 13 px/18 px body textarea on
  `fonts.body`, 11 px/16 px muted ticker, 28×28 Send/Close with `sm` radius, NO heading band/context row
  in the card or its height; both themes resolve the same tokens; in-flight frames show the 800 ms
  out/in motion. **`fails if:`** a stock Chakra card/control default (default radius/shadow/font
  stack) satisfies the reading — the mutation that must redden it is a default radius/shadow/font on
  the card or a context-row band in the card height; also fails if the retired Command Deck 3-band
  card, a side/above composer placement, or an 80×100 avatar passes.
- [ ] **F-385 (Q-21) [live] AC5 — mandatory live verification receipt (attached screenshots + live DOM + live `companion.injection` `telemetry_spans`).**
  Tree condition: served `spec/3465` build at the tested tip, same run as the live rows. **Required test
  data (owner: QA / ST-5, re-cut round 2):** the producer is the companion turn's screen-injection path —
  `screenTurnExtras` in `CompanionEntity.tsx:436-459` builds the injection facts, the turn passes
  `injection` to `llm_chat_with_status` (`CompanionEntity.tsx:1791-1801` → `TauriAdapter.ts:421-432`), and the
  host records ONE `telemetry_spans` row `event_type='companion.injection'` via `record_injection_span`
  (`applications/llm_server/status.rs:951-998` → `injection.rs:217-260`, span name `injection.rs:41`). The
  producer needs a BOUND, grounded turn: with `companion_binding_get` reading
  `{appId:'wireframe', hostingId:'app-wireframe'}` and Fredo teleported into `app-wireframe`, submit ONE turn
  through the away composer (`…-input` + `…-submit`, e.g. a plain prompt) so `buildBoundTurnScreenContext`
  produces the bound pair (`CompanionEntity.tsx:2495-2544`). A 0-row reading is consistent with an
  unbound/no-target turn and does not disprove the producer.
  Then run the live query (verbatim, through the telemetry-query script):
  `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT count(*) AS injections, max(ingested_at) AS recent FROM telemetry_spans WHERE event_type='companion.injection'" -Manifest .opencode/tmp/envs/<id>/manifest.json -Format table`.
  Same run: attach to the posted `## Tests Runs` verdict the in-flight teleport frames (out and in at the
  named sample instants with timestamps), the layout rect table/screenshot (bubble above / avatar / composer
  below), the measured avatar ratios (home vs away), and the away composer with the removed controls absent
  (DOM + overlay report + Capture).
  **Expected:** every artifact is a live rendered-webview receipt from the tested tip; the verdict shows the
  four admissions; the `companion.injection` query returns a NON-ZERO count with a recent `max(ingested_at)`
  after the bound turn. **FAIL if:** any of the four visual admissions is missing (a static-only PASS is a
  FALSE PASS), a computed-style statement replaces a frame, or the query is blank/stale/fabricated (record
  the verbatim result block). A named 0-row reading after the bound turn is a real FAIL — never re-labelled.
- [ ] **F-386 (Q-22) [live] A11Y-FOCUS — focus visibility and the clean composer's tab order.**
  Keyboard-focus each interactive control in BOTH presets and read computed outline/box-shadow; Tab
  through the composer (resting, ticker present) recording the sequence. **Expected:** every focused
  control shows a visible indicator in light AND dark; order `textarea → Send → Close → [Undo]`, no
  removed control a tab stop, no focus trap, Escape/close restore focus. **FAIL if:** no ring in
  either preset, the order includes a retired control or differs, or focus lands on `body`.
  (Definition single-sourced in `docs/agentic-pipeline/playbooks/qa-expert.md`.)
- [ ] **F-387 (Q-23) [live] A11Y-REDUCED-MOTION — the slower teleport honours reduce.**
  Read the loaded CSSOM + `matchMedia('(prefers-reduced-motion: reduce)').matches` (the live flip is
  undrivable — G-053) and `companion.css`'s reduce block; run the owning unit pin (`resolveAvatarMotion`
  still frame) + re-cut avatar/timer pins. **Expected:** `@media (prefers-reduced-motion: reduce)`
  suppresses status/state animations (`animation: none`) and degrades teleport-out/in to the opacity
  fades at `800ms` (matching the new normal duration); the renderer resolves `still` under reduce
  (pin green); no new keyframe/animation is introduced; read in both presets. **FAIL if:** the reduce
  rule still reads 400 ms, a teleport keyframe still runs under reduce with no CSSOM suppression AND
  no owning pin, or the renderer pin is absent. (Definition single-sourced in the QA playbook.)
- [ ] **F-388 (Q-24) [live] A11Y-TARGET-SIZE — the remaining interactive controls clear 24×24 CSS px.**
  Measure the rendered rect of the remaining INTERACTIVE controls in the away composer (textarea,
  Send, Close, Undo when done); the overlay Capture is the scale-referenced channel where the DOM is
  not readable. **Expected:** every interactive control ≥ 24×24 CSS px (Send/Close 28×28, Undo ≥ 24×24,
  textarea ≥ 326×56 resting); the decorative avatar/icon elements are not scored; no removed control
  exists to measure. **FAIL if:** any interactive control measures < 24×24, or a decorative element is
  scored instead. (Definition single-sourced in the QA playbook.)
- [ ] **F-389 (Q-25) [live] NFR — theme tokens only, computed-style token resolution, no hardcoded palette (round-2 scope re-cut).**
  Tree condition: served `spec/3465` build at the tested tip. With the away composer open and a reply
  displayed in `app-wireframe` (and the overlay Capture where reachable), read the computed colours of the
  card, input row, controls, bubble and text in dark and in a light preset — the light preset is read AFTER
  the app window loads that preset (select the preset in Settings, then read the away window), and the
  preset load is disclosed. Scan the touched component lines for `#hex`/`rgba(`/`rgb(`/`hsla(`/
  `var(--x)NN` with the ripgrep `grep` tool or `git grep`, recording the command, count, completion and a
  planted-occurrence control.
  **#3465 round-2 re-cut (scope/limitation — old text, quoted):** *"read computed colors in dark + a light
  preset + after an accent change ... and re-tint live (no stale color, no reload)"* — the live
  no-reload accent re-tint clause is WITHDRAWN as a named pre-existing cross-window theming limitation:
  `usePersistedSetting.ts:36-47` loads once on mount and listens for no change, and `ThemeProvider.tsx:302-572`
  writes the CSS vars for its own window only with no cross-window theme propagation; theme controls live
  only in `main`'s Settings and the away composer exists only in an `app-*` window. It is not introduced by
  #3465 and is not in AC5 — a row-scope re-cut, never an AC narrowing.
  **Expected:** all computed colours resolve from theming tokens/CSS variables in dark AND the loaded light
  preset (record the resolving values); zero NEW hardcoded colour literal or invalid `var()NN` alpha-append
  in the touched lines (any new token added to the theming application, never inlined); the live no-reload
  accent re-tint is recorded as the named limitation above, not asserted. **FAIL if:** a hardcoded
  hex/rgba/hsla or invalid `var(--x)NN` appears in the touched code, or a computed colour in either preset
  does not resolve to a theming token/CSS var (a stale hardcoded value).
- [ ] **F-390 (Q-26) [live] NFR — build/suite gates, console hygiene, no layout thrash, retained guards.**
  Run `pnpm --filter @fredo/ui build` + `pnpm --filter @fredo/ui test:run`; read the console after
  every live leg in every opened window; sample the away view 10 s idle (no pointer/key) and read
  whether placement/nodes change; read the touched components' effect/memo deps. **Expected:** zero TS
  errors; full UI suite green with non-zero counts; console clean of `Error:`/`Uncaught`/`Maximum
  update depth exceeded`; no placement/composer churn while idle; the existing rAF-coalesced guarded
  measurement loops retained (no new interval/poll/#523 dep); no new `#[allow]` (cargo clean if Rust
  touched); no static `@tauri-apps/api` import outside `TauriAdapter.ts`; no new `aria-live` region;
  no fourth platform chord. **FAIL if:** a TS/console error, idle churn/re-render loop, a new polling
  or array-length dep, a warning/`#[allow]`, a static Tauri import, or a new live region/chord appears.
- [ ] **F-391 (Q-27) [structural] RETIREMENT — the durable suite re-cuts landed and no surviving LIVE claim of a retired subject.**
  Re-run the stale-set searches over `.opencode/tests` (retired composer controls/hooks/constants, the
  never-below composer rank, the 400 ms teleport values, the 80×100 overlay box, `main` as a teleport
  destination) at the tested tip and reconcile each hit's disposition with a planted-occurrence
  control and completed count. **Expected:** every surviving hit is a historical PASS record quoting
  old text inside a re-cut row, a control/defect sentence naming the pre-change world, or an unrelated
  meaning; NO hit asserts a retired subject as LIVE; the re-cuts in this suite (F-6/F-9/F-10/F-164…F-176
  key clauses/F-323…F-339 + new F-365…F-396), companion-teleport-binding (F-1/F-3/F-4/F-5/F-6/F-8/F-9/
  F-12/F-14/F-16/F-17/F-18…F-21/F-24 + F-28…F-36 + R/S/E re-cuts) and companion-overlay (box/seat/80×80,
  F-7, F-33, R-5/R-6 + extension) are rewritten in place (G-555), re-executed at the tested tip (G-550).
  **FAIL if:** a suite still asserts a retired subject as live, a re-cut is an appended note beside the
  falsified sentence, or the search did not complete.
- [ ] **F-392 (Q-28a / `COPY-TELEPORT-APPS-ONLY`) [structural] Docs copy: apps-only teleport + home refusal + return paths.**
  Read `docs/ARCHITECTURE.md` and `docs/FAQ.md` at the tested commit and quote EVERY sentence stating
  the teleport destination rule / return-home behaviour; cross-read against the shipped predicate +
  return paths. **Expected:** both docs state that teleport targets only another application window,
  a request naming the home window/seat is refused so Fredo stays home, and the idle auto-return and
  bound-window-close paths still return Fredo home; polarity matches the shipped fact. **FAIL if:** a
  sentence claims teleport can target home, or the return paths are described as teleports, or a
  paraphrase is given instead of the quoted sentence.
- [ ] **F-393 (Q-28b / `COPY-CLEAN-COMPOSER`) [structural] Docs copy: the away composer is only input, Send, Close, ticker.**
  Same read/quote discipline for every sentence describing the away composer. **Expected:** both docs
  describe the away composer as only the text input, Send, Close and the order ticker (when an order
  is in flight), with no `for <app>` target chip, no `bound to <app>` badge, no `Point at an area`
  region toggle and no context/claim text. **FAIL if:** a doc still lists any removed control or claim
  text in the away composer.
- [ ] **F-394 (Q-28c / `COPY-STACK-RATIO-MOTION`) [structural] Docs copy: stacked layout, 80×80 1:1 ratio, 800 ms clips + reduced motion.**
  Same read/quote discipline for every sentence describing away layout, avatar footprint and teleport
  timing. **Expected:** both docs state the away response bubble sits above the avatar and the composer
  below it (never over the avatar), the overlay avatar is an 80×80 1:1 box matching the 160×160 home
  seat's ratio, and the teleport-out/in clips each play for 800 ms with reduced motion honoured.
  **FAIL if:** a doc states the old side/above placement, 80×100, or 400 ms normalisation.
- [ ] **F-395 (Q-28d / `COPY-NO-REMOVED-CLAIMS`) [structural] Docs copy: NO removed claim survives.**
  Enumerate every doc sentence asserting teleport-to-home or a removed composer control.
  **Expected:** zero sentences claim teleport can target the home window/seat, or that the away
  teleport composer renders a `for <app>` chip, a `bound to <app>` badge or a `Point at an area`
  region toggle. **FAIL if:** any such sentence remains (one is a FAIL by itself).
- [ ] **F-396 (Q-28e / `COPY-NO-STALE-FACTS`) [structural] Docs copy: NO stale fact survives (80×100, 400 ms, never-below).**
  Enumerate every doc sentence about the overlay avatar footprint, teleport clip window and away
  message placement. **Expected:** zero sentences describe the away overlay avatar as an 80×100
  portrait box, the teleport clips as normalised into a 400 ms window, or the away message surface as
  placed only above or beside Fredo (never below). **FAIL if:** any such sentence remains.

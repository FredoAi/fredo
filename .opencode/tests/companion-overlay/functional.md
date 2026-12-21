# companion-overlay — functional

> Durable functional suite for **Spec #3383** (AC-2 "the companion is drawn over a third-party
> application's own window" and AC-5 "it follows that window, steps aside when covered, and goes away
> when the window is gone"). Seeded at triage from the plan's QA Plan (`Q-1` … `Q-34` → `F-1` …
> `F-34`, same order). Later specs touching the overlay, the companion binding or the window-label
> vocabulary **extend** this file — never rewrite it.
>
> Read base for every literal: `origin/main` tip `3aafcce`. Re-derive every literal (window label,
> test id, command name, file path) from the tested tip before the round; a literal that moved is a
> suite defect to re-cut, never something the tester reinterprets (G-419/G-550).
>
> **Evidence class is the leading bracketed token** — `[live]` (a user action reaches it through a
> shipped call chain; the row names both), `[seam]` (a committed seam with an injected fixture, and
> the row states what production supplies), `[structural]` (a census / conformance / static pin). A
> structural green is NEVER credited as behavioural evidence for a behavioural row (G-583).
>
> **Every row names the world its reading must DIFFER from** (the control), and what the defect would
> read here (G-476/G-520). A green without its control is recorded *not yet shown to discriminate* —
> never PASS.
>
> **The window-control harness this suite ships** (`fixtures/window-control.ps1`) is the ONE instrument
> for the four OS state changes no shipped path can produce — move, resize, minimize/restore and
> foreground. The product cannot do any of them: `set_position` / `set_size` appear in
> `apps/tauri/src-tauri/src` only inside `applications/screenshot/target.rs`'s banned-token assertion
> list, the automation bridge exposes no move/resize action, and `tauri_manage_window action="focus"`
> needs `tauri-plugin-mcp-bridge` 0.13 while `Cargo.toml:125` pins `0.12`. The harness resolves its
> subject by process + title/class and REFUSES (exit 2) when it is absent, ambiguous or unselected,
> printing every candidate it considered (G-472); it reports `RESULT=OK` or `RESULT=FAILED_DRIVE` from a
> READ-BACK, never from the call's return value; `-DryRun` prints the resolved block. Run it as
> `powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 ...`. A refusal
> (exit 2) and a failed drive (exit 3) are DISTINCT readings — neither is a product PASS or FAIL.
> **`RESULT=FAILED_DRIVE` / exit 3 is emitted by a SECOND instrument too**
> (`fixtures/overlay-evidence.ps1`, the evidence instrument this suite also ships — #3389 extended its
> `Turn` action): there exit 3 means the input was not delivered **or was not OBSERVED on the
> receiving side**, with three additional `REASON=` codes (`delivered-text-not-observed`,
> `receiving-element-absent`, `receiving-value-unreadable`). Read the code, not the token: a
> `window-control.ps1` drive and an `overlay-evidence.ps1` drive are RULED differently, and neither
> one is a product finding on its own. Rows F-36…F-48 are the second instrument's.
>
> **Every Rust leg runs through `cargo-isolated.ps1 -Verb test`** — the app is UP during the round and
> holds the shared target dir's DLL, so a bare `cargo test` dies with `os error 32`.
>
> **The overlay's DOM is NOT injectable through the MCP bridge.** Every `execute_js` / `dom_snapshot` /
> `tauri_webview_screenshot` against `companion-overlay` times out — the window is a RUNTIME-CREATED
> webview whose JS channel is wedged while its own bundle runs fine — so NO row may be driven by
> injecting JS into the overlay. The evidence route is (a) the Toolsmith instrument
> `fixtures/overlay-evidence.ps1`, a raw-WebSocket bridge client that captures the overlay's own
> viewport NATIVELY from the app process (`-Action Capture -WindowLabel companion-overlay -OutPath …`,
> no JS gate) and delivers real OS input (`-Action Click -X <x> -Y <y>`, `-Action Type -Text "<text>"`,
> `-Action Key -Key Enter`, `-SelfTest` for its own controls), and (b) the product's OWN report, logged
> on the `fredo::companion_overlay` `surface reported` line (and the `resized` line) and read from
> `telemetry_logs`. A leg that needs a computed style or a DOM attribute inside the overlay is read from
> the report or from a shipped UNIT PIN — never from an injected script.
> **What a capture CANNOT do:** `-Action Capture` returns the webview's LAST RENDERED FRAME even while
> the window is HIDDEN, and a shell desktop capture steals the OS foreground — so **no screenshot is
> ever a hide witness** (F-12/F-31 say so at the row). Captures judge what is PAINTED, never whether a
> window is visible.
>
> **The report's `rendered` facts — VERIFIED at `9db0ba9`, and the exact keys/line are below.** The
> surface's report carries `{ generation, width, height, present, rendered }`
> (`applications/companion-overlay/overlaySurfaceReport.ts`, `reportOverlaySurface` /
> `readOverlayRenderedFacts`), and the host deserializes `rendered: Option<OverlayRenderedFacts>`
> (`infrastructure/companion_overlay.rs`, `#[serde(default, rename_all = "camelCase")]`, so a partial
> or absent block is still a valid report). **Read the log, not the JSON field names** — the host logs
> ONE compact summary under the `rendered=` field, with these exact keys:
> `bodyBackground=<computed body background>; bodyBgToken=<the --body-bg token>; avatar=<x,y,w,h|none>;
> regionControl=<bool|none>; micControl=<bool|none>; orderConfirm=<bool|none>;
> replyTextLength=<n|none>; activeElement=<the focused element's data-testid|role|tag|none>`. A value the
> surface did not report renders as `none` — never an empty string, never a zeroed rect, so `none` is a
> READING (not measured), never a measured zero. **`activeElement=` arrived with the 2026-12-10 AC-2
> amendment** (the amended interactive clause's machine leg, F-5) and is the only key the original census
> did not carry.
> **The facts ride TWO lines, not one:** the READY line (`info!`, `reason="surface-report"`, message
> *"the companion overlay surface reported (the show gate is open)"*) is emitted **only at first paint**;
> the RESIZED line (`info!`, `reason="surface-report"`, message *"resized the companion overlay to its
> painted content"*, carrying `width=` / `height=` **and** `rendered=`) is emitted **when the painted box
> changes**. So: the box comes from the `resized` line, and a FRESH `rendered=` reading after the first
> paint requires a box change (which is why F-5 opens the composer to force one). **`present` is NOT a
> logged field** — it is the gate's input, so presence is read from its OUTCOME (the `hide` line with
> the `auto-hidden (present:false)` reason, or the show/ready pair), never from a log key.

> **#3465 re-cut (authored at planning tip `4eaabe55`; QA Plan rows Q-13…Q-17).** Spec #3465 changes
> the overlay's geometry: the away avatar is **80×80 at 1:1** (`AVATAR_SEAT.overlay`,
> `FREDO_AVATAR_ASPECT_SQUARE`), the host box is the STACKED union of `overlayContentBox` (reply
> above, avatar, composer below), the floor/ceiling/avatar-height constants re-derive
> (`OVERLAY_FLOOR_SIZE 96×96`, `OVERLAY_CEILING_SIZE 576×440`, `OVERLAY_AVATAR_HEIGHT 80`), the avatar
> seat inside the box is `overlayAvatarSeat({reply})` (no reply ⇒ `(8,8)`; reply 240×120 ⇒
> `(8, 150)`), `companion_overlay_ready` carries the REQUIRED `avatarSeatX`/`avatarSeatY`, and
> `window_origin` derives from the REPORTED seat in both the resize and retrack paths. The teleported
> composer is the CLEAN input surface (no target chip, bound badge or region toggle/clear);
> `main`/home is NOT a teleport destination (a `toWindow:'main'` event is inert — F-7 re-cut). The
> contracts below are rewritten in place (G-555); old text is quoted where superseded.

## The fixture (identical for every row)

1. Install the generated fixture app through the shipped path and open it — the exact recipe is
   `companion-teleport-binding/functional.md:357-408` (F-17 steps (1)–(6)) / `## The fixture` here
   (`companion-overlay/functional.md:95-115`). **Q-17 round-2 re-cut (committed generator + install
   steps):** `pnpm exec node .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs`
   (or the committed wrapper `powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1`)
   writes the archives under `.opencode/tmp/3147/fixtures/behaviour` → read the `qa3147-lazy-trace`
   `id` and archive path from `.opencode/tests/installable-apps/fixtures/behaviour-fixtures.expected.json`
   → `invoke('installed_app_install', { archivePath })` from `main` → run the product's own per-webview
   `refreshInstalledApps()` (open the Settings app in `main` → `Third-party apps` → confirm the pane lists
   `[data-testid="installed-apps-entry"][data-app-id="<id>"]`; or the launcher's installed section) →
   `invoke('installed_app_open', { appId })` → the window `installed-<id>`. Bind via the command
   surface: `invoke('companion_binding_teleport', { targetLabel:'installed-<id>', appId:'<id>', anchorX,
   anchorY })` (no gesture can originate in an installed window). Steps (4)+(5) are not polish: the
   installed registry is a MODULE-SCOPED PER-WEBVIEW snapshot, so a host-only install leaves the turn's
   grounding unpopulated and the turn refuses `unknownApp`.
2. Record `<id>`, the window label `installed-<id>`, the target's rect
   (`hosting_screen_rect{hostingId:'installed-<id>'}`, physical px) and the scale factor.
3. Every row states which entry point it drove (the launcher lever or the IPC channel) — the two are
   separate rows on purpose (F-1/F-2).

## AC-2 — the companion is drawn over the target

- [ ] **F-1 [live] (RE-CUT by Spec #3502 — the re-address is retired) An arrival at `installed-<id>` mounts the companion in the `installed-<id>` HOST window and creates NO `companion-overlay` window.**
      From `main`: `invoke('companion_binding_teleport', {targetLabel:'installed-<id>', appId:'<id>',
      anchorX:120, anchorY:80})` (`applications/companion_binding/commands.rs`). Then read:
      `tauri_manage_window action="list"`; `invoke('hosting_screen_rect',
      {hostingId:'installed-<id>'})`; `tauri_webview_dom_snapshot` in the `installed-<id>` host window
      and in `main`; `invoke('companion_binding_get')`; a screenshot of the host window; and grep the
      current-boot host log for an overlay create line.
  - **Expected:** `tauri_manage_window list` shows `installed-<id>` and NO `companion-overlay` label; the
    companion mounts in the `installed-<id>` HOST window over the framed document —
    `[data-testid="fredo-companion-surface"]` and exactly one `.fredo-companion-avatar` present, the
    frame `[data-testid="installed-app-frame"]` still present and viewport-covering; `main` shows the
    away state (zero `.fredo-companion-avatar`); `invoke('companion_binding_get')` reads
    `{appId:'<id>', hostingId:'installed-<id>'}`; the host log carries no overlay create line for this
    boot; `hosting_screen_rect{hostingId:'companion-overlay'}` returns `null`/`None` (no overlay window).
  - **Control (FAIL):** the pre-#3502 world re-addresses the arrival onto a `companion-overlay` window —
    the window list shows `companion-overlay` and the host window renders no companion. A build that
    still re-addresses `installed-*` reddens this row; a build that mounts the companion in BOTH the host
    window and an overlay reddens it too (two companions).
  - **Edge:** do NOT call `tauri_webview_dom_snapshot` / `execute_js` with `windowId="companion-overlay"`
    — that channel times out on a runtime-created webview (and the window should not exist here at all).
  - **Chain (G-583):** user action = the command surface a built-in window may call; chain =
    `companion_binding_teleport` → `resolve_teleport` → binding recorded → global `companion-teleport`
    → the destination `installed-<id>` host window's membership branch → `teleport()` +
    `setIsInThisWindow(true)`.
  - **NAMED LIMITATION for the overlay-class rows below (Spec #3502, accepted interim — the overlay class
    stays shipped and untouched pending its retirement, #3563):** the `installed-*` arrival no longer
    creates a `companion-overlay` window and the retired re-address leaves the overlay window with no
    production creator, so the overlay-geometry rows that drove the overlay via F-1's arrival (F-3 …
    F-15, F-50 … F-52 and the A11Y rows) are retained as the shipped class's own record and are recorded
    `UNVERIFIED (no production creator since Spec #3502 — #3563)` — never a PASS by substitution. The
    overlay class's own structural rows (F-17's route/label, the capability and G-O/C pins, R-2/R-3/R-4)
    stay green.

- [ ] **F-2 [live] The ONE user-facing lever reaches the same arrival (re-cut by Spec #3502).**
      In `main`, engage the launcher, find `[data-testid="launcher-installed-app"][data-app-id="<id>"]`
      (`LauncherInstalledAppsSection.tsx`) and activate its **"send Fredo over this app"**
      control BY ACCESSIBLE NAME (text-bearing; never icon-only). Read F-1's channels.
  - **Expected:** the same arrival F-1 asserts, reached from a user gesture: the companion mounts in the
    `installed-<id>` host window over the framed document and NO `companion-overlay` window appears in
    `tauri_manage_window action="list"`; the binding reads `{appId:'<id>', hostingId:'installed-<id>'}`.
  - **Control (FAIL):** a build that ships only the IPC channel leaves the row without the action —
    record THIS row FAIL; never substitute F-1's channel (that substitution is exactly the G-583
    failure this pair exists to prevent). A build that still re-addresses the arrival onto a
    `companion-overlay` window reddens it.
  - **Edge:** the installed-app row's own `aria-label` masks its subtree, so the new control
    must be a SIBLING of that `<button>` with its own name — a nested `<button>` is invalid
    interactive nesting and puts two actions on one hit target.

- [ ] **F-3 [live] + [seam] The overlay is anchored at the requested point and its WINDOW BOX follows
      the painted content.**
      Drive F-1 twice with different anchors — (120, 80), then (300, 220) — and read in TWO surface
      states (avatar only; composer open). Per reading take THREE instruments: the window origin from
      `invoke('hosting_screen_rect', {hostingId:'companion-overlay'})` (physical px); the MEASURED
      painted box from the RESIZED line's `width=`/`height=` (message "resized the companion overlay to
      its painted content") and the `avatar=` rect in the same line's `rendered=` summary, read from
      `telemetry_logs`; and a `Capture` of the overlay's own viewport
      (`overlay-evidence.ps1 -Action Capture -WindowLabel companion-overlay -OutPath
      .opencode/tmp/3383/e2e/f3-<anchor>.png`). The avatar's on-screen top-left is window origin + the
      `avatar=` rect × scale.
  - **Expected — the BOX is DERIVED from the declared design constants, never copied from the report
    and never from the code's own helper.** Operands (plan inputs, not runtime arithmetic; #3465
    re-cut — the overlay avatar is 80×80, the composer sits BELOW and the reply ABOVE):
    `AVATAR_SM` 80 × 80, `REPLY_MARGIN` 8, overlay reply placement offset 22 (clearance 14 + reserve
    8), `COMPOSER_FACING_OFFSET` 14 (`max(COMPOSER_GAP 8, REPLY_AVATAR_CLEARANCE 14)`), `COMPOSER_W`
    400, composer resting height 64 (ticker adds 24 + 4), reply base 240 × 120.
    - **resting (avatar only):** `(80 + 2×8) × (80 + 2×8)` = **96 × 96**;
    - **composer open (resting textarea):** `(max(80, 400) + 2×8) × (8 + 80 + 14 + 64 + 8)` =
      **416 × 174**;
    - **reply only:** `(max(80, 240) + 2×8) × (8 + 22 + 120 + 80 + 8)` = **256 × 238**;
    - **reply + composer (resting):** `416 × (8 + 22 + 120 + 80 + 14 + 64 + 8)` = **416 × 316**;
    - the DECLARED WORST CASE is **416 × 440** (reply + maxed 160 composer + ticker 28) and the host
      ceiling is **576 × 440** (`OVERLAY_CEILING_SIZE`); the box is **never** the ceiling while merely
      open, and **never the target's client rect** — this spec forbids a full-target-size transparent
      sheet, which would swallow clicks meant for the third-party app (the issue's own constraint,
      UI/UX §1). The UI/UX §1 example numbers (302/182) are a plan-input arithmetic point raised in
      Discussion; use the declared formula operands above as the oracle and record the measured box.
  - **Expected — POSITION comes from an INDEPENDENT source (the target, not the overlay's report), and
    the clamp is the WORK-AREA clamp — never "inside the target":**
    (a) the avatar's screen top-left equals the TARGET's client-area origin
    (`invoke('hosting_screen_rect', {hostingId:'installed-<id>'})`) + the requested anchor (±2 px), so
    each arrival's avatar tracks ITS OWN anchor;
    (b) the WINDOW origin equals that avatar top-left − the REPORTED seat (`overlayAvatarSeat`; the
    flat-rest seat is `(8, 8)`, and with a 240×120 reply it is `(8, 150)`; #3465 ST-2 — the host's
    `window_origin` derives from the reported `avatar_seat_x`/`avatar_seat_y` in
    `apply_surface_report` and `retrack_once`), **clamped to the
    target's monitor WORK AREA** — the host's `window_origin` / `clamp_box`
    (`infrastructure/companion_overlay.rs:345-399`), which keeps the whole box ON SCREEN within
    `[work.origin, work.origin + work.size − box]`.
    **A tall box at a LOW anchor may therefore extend ABOVE the target's client top, and that is the
    SHIPPED CONTRACT, not a failure.** At this row's own anchors it is the expected reading: a
    reply-up box (256×238) at anchor (120, 80) needs 150 px above the avatar (8 margin + 22 + 120)
    while the anchor leaves 80, so the box overhangs the target's top edge by ~70 px while remaining
    inside the work area; a composer-only box grows BELOW the avatar and need not overhang the top.
    **Do NOT assert
    containment inside the target's client rect** — the box is a SMALL owned surface that follows its
    PAINTED content, and the target's rect is the POSITIONING reference only (the same file's
    `window_origin` doc records that the window origin is never `rect.origin + anchor`).
  - **Expected — capture ⊕ report AGREE:** the capture shows the content FILLING the reported box with
    NO clipping (the composer's labels, textarea and chips fully visible), and the painted content
    matches the reported `width=`/`height=`. A self-consistent WRONG box — code and report wrong the
    same way — therefore still reddens: against the target's rect (positioning) and/or the capture
    (clipping).
  - **Box model, stated so it cannot drift:** the report's `width`/`height` is the window's CLIENT AREA
    (the webview viewport; the window is decorationless, so outer = client area) and the content fills
    it inside the 8 px gutter. A report that changes box model without saying so would keep this row
    green on paper while moving the defect into the capture leg — record which box model the numbers
    came from.
  - **One arithmetic reconciliation — record it, do not adjudicate it (#3465 re-cut):** the declared
    resting composer height 64 and the shipped helper
    `composerBoxHeight({textHeight: 56, hasTicker: false})` (`CompanionComposer.tsx`,
    `COMPOSER_PAD = 4`; the context-row term is removed by ST-3) both give 64. If a build measures a
    padding-inclusive text height a delta of exactly `COMPOSER_PAD × 2 = 8` may appear (e.g. 416×182
    for the composer-only box). Record the MEASURED box; a delta of exactly that 8 px is a
    DECLARED-DERIVATION VARIANCE for the Architect to reconcile (a plan-input arithmetic point) —
    never a product FAIL, and never a silent pass.
  - **Control (FAIL):** a window fixed at the 576 × 314 ceiling while merely RESTING (it passes "drawn
    over the target" and blocks every click in that rectangle over the third-party app — UI/UX §1
    refuses it by name); a window sized to the TARGET's client rect (the forbidden sheet — it swallows
    clicks meant for the app, contradicting R-2.2); a CLIPPED composer (the capture cuts a label, the
    textarea or a chip, so the box is smaller than the content it reports); a report that agrees with
    the code but NOT with the capture (a self-consistent wrong box); an overlay pinned to a fixed
    screen position (the SECOND arrival reads the FIRST anchor).
  - **Edge:** record all three readings. A scale-factor mistake reads a constant offset proportional to
    the anchor; a seat/frame mistake a constant offset independent of it. The capture is the only
    channel that shows the RENDERED state — do not substitute a geometry read for it. **A box that
    never changes emits NO `resized` line:** the resting box must therefore be read from the FIRST line
    that carries `width=`/`height=`, and its absence is a reading (no resize), not a missing
    measurement. Do not compute the expectation from the report's own numbers or from
    `composerBoxHeight` — that is the circular form this row exists to replace.

- [ ] **F-4 [live] + [seam] Exactly ONE companion, before / during / after.**
      Count `.fredo-companion-avatar` in `main` and in the target (both DOM-readable) at three
      instants — before the teleport, immediately after the overlay paints, after the arrival settles —
      and read the OVERLAY's own half from the product: the READY line (the surface mounted and the gate
      opened) plus a `Capture` of the overlay viewport showing the avatar. Presence is read from the
      gate's OUTCOME, never from a log key — `present` is the gate's input, and `present:false` would
      show up as a `hide` line with the `auto-hidden (present:false)` reason instead of a ready/show.
  - **Expected:** `main` 1 → 0 → 0, the target 0 → 0 → 0, and the overlay PRESENT — the ready line at
    the second and third instants and the avatar visible in its capture — i.e. 1 / 1 / 1 across all
    windows, with the source window's companion LEAVING as the overlay's ARRIVES.
  - **Control (FAIL):** the window-targeted-emit defect reads 2 during, 1 after; a build that clears
    the source without delivering to the overlay reads 0 during, 1 after (the companion vanished) and
    the overlay's ready line never arrives (the capture shows an empty window).
  - **Edge:** the window list witnesses WHICH window hosts it; a second `main`-labelled window is a
    different defect (identity), not this one. The overlay's count is NEVER read by injecting JS — its
    JS channel is wedged; the report + capture are the two channels.

- [ ] **F-5 [live] + [seam] The AMENDED interactive seam: the composer opens on a real click, the window
      takes OS focus on the composer-open edge, and the product's own report names the focused input — the
      typed turn/reply is MEASURED by F-36…F-43 (the deferral to #3389 is DISCHARGED).**
      Spec #3383's AC-2 was **AMENDED 2026-12-10**: the interactive clause is now the composer-open/focus
      handshake plus the product's `rendered`/`activeElement` report, and the end-to-end typed turn was
      **DEFERRED to the instrument follow-up #3389** (*"…drive synthetic keystrokes into a
      runtime-created WebView2 webview, so that an overlay's end-to-end turn is verifiable"*) — **that
      follow-up has since landed the instrument and the deferral is discharged**: the typed-turn half is
      measured by F-36…F-43 in this file, and #3383 remains UN-revised (its AC-2 stays narrowed; it is
      not re-opened by this suite). This row judges the amended seam and nothing more: it asserts NO
      reply text, NO `replyTextLength > 0`, and NO `companion.injection` span.
      Three steps, each an instrument run (record every exit code):
      (1) **activate the target** — `overlay-evidence.ps1 -Action Click -X <cx> -Y <cy>` at the target's
      centre (`cx = rect.x + rect.width/2`, `cy = rect.y + rect.height/2`, from
      `hosting_screen_rect{hostingId:'installed-<id>'}`; absolute screen = physical px);
      (2) **open the composer with a REAL click** — a second `-Action Click` at the avatar's centre:
      overlay window origin (`hosting_screen_rect{hostingId:'companion-overlay'}`) + the report's
      `avatar=` rect × scale. *Fallback, disclosed:* the overlay window box's own centre lies inside the
      resting avatar (8 px gutter around an 80 × 100 avatar) — record which point was used;
      (3) **read the transition** — the RESTING report line (96 × 96, #3465 re-cut — was 96 × 116) and the composer-open `resized`
      line (416 × 174 resting textarea, #3465 re-cut — was 416 × 222) with their `rendered=` summaries, the `composer-focus` line, and a `Capture` of the
      overlay (`-Action Capture -WindowLabel companion-overlay -OutPath
      .opencode/tmp/3383/e2e/f5-composer.png`; look at the image). The BOX CHANGE is the fresh `rendered=`
      reading: the facts ride the READY line only at FIRST PAINT and the RESIZED line only on a box change.
  - **Expected — `[seam]` the product's own report names the focused input.** On
    `target='fredo::companion_overlay'` in `telemetry_logs`: `activeElement=fredo-companion-composer-input`
    on the composer-open `resized` line, **with `activeElement=none` on the RESTING report line as the
    discriminating control** — one drive yields both readings, so a stuck constant reddens one side. A
    `none` on the resting line is a MEASURED "nothing is focused" (the key census is in this file's
    header), never a missing measurement.
  - **Expected — the OS focus edge fires (`composer-focus`).** The INFO line "focused the companion overlay
    for the composer" with `reason="composer-focus"`, emitted on the composer-open transition of an
    ALREADY-PAINTED surface (`CompanionOverlay::focus`, `infrastructure/companion_overlay.rs:870-881`).
    DOM focus (`activeElement`) and OS focus (this line) are INDEPENDENT readings and **both are
    required** — the amendment names both, and a build can satisfy one without the other.
  - **Expected — the REFUSED control (`focus-unconfirmed`) reads DIFFERENTLY.** The WARN "the companion
    overlay did not confirm its focus within the handshake window" followed by the INFO "hid the companion
    overlay (the focus activation failed)", both with `reason="focus-unconfirmed"`
    (`arm_focus_watchdog`, `:1855-1888`). **Provision it** by holding the foreground on a FOREIGN window
    (`window-control.ps1 -Action Foreground -ProcessName <foreign>`) immediately before step (2) — the
    documented Windows foreground lock is what refuses the activation — and record the harness reading.
    If the refused pair still does not occur in this drive, record the leg **PARTIAL (refused control NOT
    EXHIBITED)** — never PASS (G-524: a control whose population is empty proves nothing).
  - **Expected — `[structural]` the ACL grants the turn commands.** `read`
    `apps/tauri/src-tauri/capabilities/overlay-commands.json`: `windows` is exactly
    `["companion-overlay"]` and the permission list carries **`allow-llm-chat-with-skills`** and
    **`allow-llm-chat-with-status`**. `allow-llm-chat` is deliberately ABSENT (no production caller — the
    companion reaches only `llmChatWithStatus` and `llmChatWithSkills`), so its absence is the CORRECT
    world and must never be read as a defect. The ordered equality itself is F-20's row; this leg reads
    only the two turn grants.
  - **Expected — the ST-1 probe's mechanism (a committed RECEIPT, read not re-run).**
    `.opencode/tests/companion-overlay/probe.md` at the tested tip records (a) a **NON-ACTIVATING show** —
    `OVERLAY_VISIBLE_BEFORE/AFTER=false/true`, `OVERLAY_FOCUSED_AFTER=false`, `FOREGROUND_AFTER=none`,
    reproduced on four runs — with its discriminating control `window-control.ps1 -Action Foreground` →
    `FOREGROUND_IS_TARGET=True`; and (d) **real OS input distinguishing the two hit-testing states at the
    SAME screen point** — `--interactive` → `CLICK_RECEIVED=overlay` / `OVERLAY_FOCUSED_AFTER=true` /
    `FOREGROUND_AFTER=companion-overlay` versus `--tracking` → `CLICK_RECEIVED=target` /
    `FOREGROUND_AFTER=none`, `SENDINPUT_SENT=2 of 2` on both. Quote those keys and their values.
    Re-running the probe is NOT this row's drive: its legs need the product app DOWN, which is mutually
    exclusive with the live drive above (its own named gaps — the `visible(true)` creation variant and the
    avatar-landing leg — stay recorded there, not claimed here).
  - **Expected — the capture shows the overlay's composer OPEN and FOCUSED, and no other window's
    composer.** The overlay's own viewport shows the CLEAN composer card (#3465 re-cut: the input row —
    textarea with the `Tell Fredo what to change…` placeholder, Send, Close — below the 80×80 avatar,
    NO target chip, bound badge or region toggle and no context band/heading) with the avatar at the
    8 px gutter (seat from the report), the textarea
    FOCUSED and EMPTY, and NO launcher, Home or toast chrome; `main`'s DOM (readable) shows no
    `[data-testid="fredo-companion-composer"]` after the click. The real click landing on the OVERLAY's own
    hit target is this row's interactivity leg — the surface is visible AND receives the user's input.
  - **Adjacent shipped pins (corroboration ONLY — never a substitute for the readings above):** the
    `activeElement` report pin, run with
    `pnpm --filter @fredo/ui exec vitest run src/shared/components/companion/__tests__/FredoCompanion.overlayReport.test.tsx`
    (two-sided: `null` at mount and the focused test id after a real focus), and the Rust focus-edge pin
    `only_the_user_composer_open_edge_requests_focus`
    (`-ExtraArgs '--lib,--,companion_overlay'`). A green on them is never the live seam (G-429).
  - **The typed turn is NO LONGER DEFERRED — it is MEASURED by this suite's own rows (re-cut by #3389).**
    The instrument limitation that forced the deferral is closed by `fixtures/overlay-evidence.ps1`'s
    extended `Turn` action, and the delivery is measured in THIS file: **F-36** (the keyboard focus landed
    on the child HWND), **F-37** (the text is read back from the receiving side, byte-equal), **F-38** (the
    product's own `activeElement=` report from the same drive), **F-39** (the `-Mode Vk` paired control),
    **F-40** (the `-WithholdDelivery` control reddens the same command), **F-42/F-43** (the two
    `REASON=` branches). Those rows — not this one — carry #3383's deferred AC-2 interactive evidence
    (recorded in #3389's `## Tests Run` verdict; #3383 is NOT revised, and nothing is written to its
    timeline). **The history that made the deferral necessary is retained above and is not evidence
    either way:** the round-8 receipts read `activeElement=fredo-companion-composer-input`, the overlay
    frontmost, 44 events sent in BOTH Unicode and VK modes (a Type-only run included, so "Enter submitted
    and cleared the field" is excluded), and the field stayed EMPTY — a sending-side success with a
    receiving-side null. That reading is now a FAILED DRIVE F-37/F-40 must distinguish, not a permanent
    limitation. **This row still judges the amended seam and NOTHING MORE:** it asserts no reply text, no
    `replyTextLength > 0` and no `companion.injection` span, because the instrument stops at the submit key
    and the reply is #3383's own observable.
  - **Control (FAIL):** a build whose composer-open edge never requests focus emits NO `composer-focus`
    line and no refusal either — the seam is not implemented; a build that requests focus on the SHOW path
    (the arrival steals the foreground) reddens the probe receipt's `FOREGROUND_AFTER=none` leg; a build
    that renders the composer in `main` leaves the overlay capture empty (and shows the card in `main`); an
    overlay capability missing `allow-llm-chat-with-skills` or `allow-llm-chat-with-status` refuses the
    turn (the plan's `## API Contracts §2` entries **5-6**) — the ACL read reddens; a build that hides the
    overlay when the composer is clicked (no own-focus exclusion) makes the surface disappear mid-drive
    while `composer-focus` claims a confirmed activation.
  - **Edge:** read the SETTLED composer-open state, never the transition instant (G-528). An instrument
    exit 2 (REFUSED) or 3 (FAILED_DRIVE) is a FAILED DRIVE, never a product FAIL — the input may simply not
    have been delivered (the Windows foreground lock); record `CURSOR_AT` / `SENDINPUT_SENT`. **On the
    evidence instrument (`-Action Turn`) exit 3 has a SECOND meaning as well** — the text was delivered but
    not OBSERVED on the receiving side (`REASON=delivered-text-not-observed`,
    `receiving-element-absent`, `receiving-value-unreadable`; rows F-36…F-43), so the ruling depends on the
    `REASON=` code in the same block, never on the exit code alone. If step (2)'s
    click opens no composer (the capture shows the avatar only), record the leg UNVERIFIED-by-method with
    those readings, never a FAIL. A ~60 s auto-hide bounds every drive — take the capture immediately after
    step (2). The overlay's DOM is not injectable (`tauri_webview_*` times out on the runtime-created
    webview): every rendered value above is the product's own report and the capture is the only visual
    channel.

- [ ] **F-6 [live] The overlay's own command is REFUSED everywhere else (least privilege, behaviourally).**
      **UNARMED FIRST:** from `main`,
      `invoke('companion_overlay_ready', {generation: 1, width: 96, height: 116, present: true})` and
      record the rejection verbatim. **ARMED:** drive a fresh arrival (F-1) and confirm the overlay
      becomes VISIBLE.
  - **Expected:** from `main` the invoke REJECTS with a permission / not-allowed error naming the
    command; the overlay still shows after a fresh arrival (its own granted call opened the gate).
  - **Control (FAIL):** if `app-commands.json` (or `default.json`, `mcp-bridge-dev.json`, or
    `permissions/app/default.toml`) gains the overlay label or the grant, the call from `main`
    RESOLVES — the LIVE sibling of the guard's C2 control, and the one widening that passes every
    other functional row in this file.
  - **Edge:** the PAYLOAD is incidental — the subject is the refusal, so send any well-formed
    `{generation, width, height, present}` and do not judge the numbers. A malformed payload is
    refused by serde and is a FAILED DRIVE, not evidence. Order matters (G-529): the unarmed leg runs
    BEFORE the armed one.

- [ ] **F-7 [live] The built-in in-window path is unchanged and creates no overlay; `main` is not a destination (#3465 re-cut).**
      Teleport to `app-wireframe` and to `terminal` with the shipped global event (as
      `companion-teleport-binding` F-1/F-30 drive it); also emit `companion-teleport {toWindow:'main',
      x, y}` with Fredo hosted in an allowed window (#3465); read the window list, the avatar location
      and the binding.
  - **Expected:** the companion appears in the addressed ALLOWED window exactly as today;
    `tauri_manage_window list` shows NO `companion-overlay`; the event path records no binding (only
    the gesture emitters call `recordTeleportBinding`); the `toWindow:'main'` emit is INERT — no
    companion moves, no overlay, nothing claims `main` (home is not a teleport destination).
  - **Control (FAIL):** a build that re-addresses ANY teleport onto an overlay — the pre-#3502
    `installed-*` re-address is retired (F-1) and no destination label may create a `companion-overlay`
    window — creates an overlay for an `app-*` destination; the companion renders in the overlay and the
    app window stays empty; a build that still accepts `toWindow:'main'` moves Fredo home.
  - **Edge:** assert the BEHAVIOUR (the companion arrives in that window), never byte identity — a
    byte-equality claim can be true while the path is broken (G-585).

## AC-5 — follows, steps aside, returns, goes away

- [ ] **F-8 [live] The overlay FOLLOWS the target when the target MOVES.**
      With F-1's state live, move the target window with the harness
      (`powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Move
      -TitleMatch "<target title>" -X 420 -Y 260`), record its `TARGET_HWND` / `BEFORE_RECT` /
      `AFTER_RECT` and exit code, wait for the settle, then re-read BOTH rects.
  - **Expected:** the AVATAR's screen top-left equals the NEW target origin + anchor × scale
    (±2 px) — it moved by the target's own delta; the window's inner box is UNCHANGED in size.
  - **Control (FAIL):** a build that reads the rect once at creation leaves the overlay at the OLD
    anchor. The discriminating reading is the DELTA: equal to the move distance in the defect world,
    zero in the correct one.
  - **Edge:** a size change here means the host re-derives the box from the target rather than from
    the painted content (UI/UX §1).

- [ ] **F-9 [live] The overlay re-anchors when the target is RESIZED.**
      Same state; `-Action Resize -Width 900 -Height 640` (size only), then `-Action Move -X 380 -Y 200`
      (origin) — re-reading both rects after EACH.
  - **Expected:** the AVATAR's top-left tracks `new target origin + anchor × scale`; the window's
    inner box stays within its state's declared bounds and is NOT scaled with the target — it follows
    the PAINTED content (UI/UX §1), not the target's rect.
  - **Control (FAIL):** a build that scales the overlay with the target reads a changed box; a build
    with no `Resized` subscription leaves the avatar at the pre-resize anchor.
  - **Edge:** drive TWO sub-reads — a resize that moves the origin (drag-equivalent on the top-left)
    and one that only changes size (bottom-right).

- [ ] **F-10 [live] A monitor / DPI change re-anchors without drift.**
      `-Action Move` the target onto a monitor whose scale factor DIFFERS (the harness plus the host's
      own monitor list; precondition is the product's own — two monitors, different `scaleFactor`).
      Read both rects after the settle.
  - **Expected:** both windows read the SAME new scale; the AVATAR's top-left equals
    `target origin + anchor × NEW scale` (±2 px) — no offset proportional to the scale delta.
  - **Control (FAIL):** a build that caches the scale from creation is off by `anchor × Δscale` on
    the new monitor — a constant offset in the same direction on BOTH axes.
  - **Named blocker (write it, do not improvise):** on a single-monitor or uniform-scale host this
    leg is UNVERIFIED-by-method. Record the host's monitor list and every scale factor AS the
    blocker. The predicate is the product's own (two different scales), never a stricter one (G-535).

- [ ] **F-11 [live] + [seam] Restore from minimize re-reads live geometry.**
      Minimize the target with the harness
      (`powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Minimize
      -TitleMatch "<target title>"` — exit 0 and `AFTER_ICONIC=True`), then restore it
      (`-Action Restore` — exit 0 and `AFTER_ICONIC=False`). After EACH step read: the overlay's rect
      (`hosting_screen_rect{hostingId:'companion-overlay'}`, still a rect while hidden), the transition
      line, the latest `width=`/`height=` and `rendered=` summary from `telemetry_logs`, and — after the
      restore only — a `Capture` of the overlay viewport.
  - **Expected:** while the target is minimized the overlay is HIDDEN (a minimized target is not
    frontmost) — `hosting_screen_rect` still returns a rect (a hidden window keeps its geometry), so
    the HIDE reading is the transition line with its reason, never the rect; on restore the overlay is
    re-shown at the RESTORED geometry (not a cached rect), a fresh `resized` line carries the new
    `width=`/`height=`, and the capture shows the surface painted again.
  - **Control (FAIL):** a build that re-shows at a stale rect reads the pre-minimize anchor after a
    restore that changed it (drive: minimize → move → restore, and assert the NEW anchor); a build that
    never re-shows leaves the post-restore capture empty while its transition line claims a show.
  - **Edge:** the harness refuses on an absent/ambiguous subject (exit 2) — a REFUSAL is a failed
    drive, never a PASS; `RESULT=FAILED_DRIVE` (exit 3) is a failed drive too, never a product
    finding. **This row's instrument is `window-control.ps1`, whose exit 3 means only "the drive did
    not land"** — the evidence instrument's exit 3 additionally covers "delivered but not OBSERVED"
    (F-36…F-43); never port a `REASON=` expectation from one to the other. Record the harness's
    `TARGET_HWND`, `TARGET_TITLE` and exit code. Do NOT attempt a capture
    of the HIDDEN window — its viewport is not the reading; the line + the report are.

- [ ] **F-12 [live] The overlay HIDES when the target is no longer frontmost.**
      With the state live, activate another window over the target (open `app-wireframe`, or the
      Settings window — a newly opened window takes OS focus). Read, IN THIS ORDER:
      (1) the `fredo::companion_overlay` transition line — a `hide` carrying its reason
      (`target-lost-focus`);
      (2) the window list (`tauri_manage_window action="list"`) and
      `hosting_screen_rect{hostingId:'companion-overlay'}` — the window still exists (a hidden window
      keeps its geometry, which is exactly why geometry is not the reading);
      (3) the report going SILENT — no fresh `rendered=` / `resized` line after the hide's timestamp (a
      flapping build that hides and re-shows re-reports);
      (4) the `Capture` is **NON-DISCRIMINATING for a hide and may be omitted** — the instrument returns
      the webview's LAST RENDERED FRAME even while the window is HIDDEN, so a capture can never witness
      a hide. If one is taken at all, it is illustrative only and must NEVER be cited as hide evidence.
  - **Expected:** the hide line carries `target-lost-focus`; the window still exists with its rect; no
    fresh report follows the hide. The companion does not move elsewhere and is not dimmed in place.
  - **Control (FAIL):** the pre-change tree has no overlay; the DEFECT world is a build that never hides
    — no `hide` line at all, and a report that keeps arriving (the surface still re-reports while it
    should be hidden).
  - **Edge (the false-PASS worlds, stated so neither can be reintroduced):**
    (a) the shipped SHELL-process desktop capture (`fixtures/capture-screen.ps1`) STEALS the OS
    foreground, and the overlay correctly hides when its target is not frontmost — a capture taken
    BEFORE the hide reading would CAUSE the hide it is meant to witness, so the defect and the correct
    build read identically (G-520);
    (b) the Toolsmith instrument's `-Action Capture` returns the LAST RENDERED FRAME of a hidden
    webview, so a capture taken AFTER the hide shows the stale surface and would read as "not hidden"
    on a CORRECT build. **Both captures are therefore non-discriminating: the hide reading is the
    `hide` line + the window list + the report going silent, and nothing else.** A geometry read is
    likewise not evidence of hiding, and the window list's visibility field is CORROBORATION only.

- [ ] **F-13 [live] + [seam] The overlay RESTORES when the target returns to the front.**
      Hide (F-12), MOVE the target while hidden, then bring the target back with the harness's
      `-Action Foreground -TitleMatch "<target title>"` (the sanctioned substitution, disclosed —
      G-482; record `FOREGROUND_IS_TARGET`). Read the same three channels, plus a `Capture` of the
      overlay viewport and the latest `width=`/`height=` + `rendered=` from `telemetry_logs`.
  - **Expected:** the overlay is painted again at the target's LIVE geometry (the NEW anchor, not the
    stale one) — the capture shows the surface, a fresh `resized` line carries the new box, the
    transition line reads a SHOW/restore with its reason — and NO arrival motion plays: the window was
    HIDDEN, not unmounted, so it re-paints the state it was in (UI/UX state 7).
  - **Control (FAIL):** a build that never restores leaves the post-restore capture empty; a build that
    re-shows at a CACHED anchor reads the pre-hide position after the move-while-hidden (the
    discriminating reading); a build that re-MOUNTS the surface replays the teleport-in animation — the
    reading that distinguishes state 7 from state 2.
  - **Edge:** `tauri_manage_window action="focus"` needs `tauri-plugin-mcp-bridge` 0.13 and
    `Cargo.toml:125` pins `0.12`, so the OS-level substitution is the expected path; disclose it
    verbatim. If neither the action nor the substitution succeeds
    (`FOREGROUND_IS_TARGET=False`), record UNVERIFIED-by-method with the refusal/reading — never a FAIL
    of the product (G-482: a lost-focus symptom is an ENVIRONMENT finding first).

- [ ] **F-14 [live] The overlay's OWN focus is excluded from the covering test.**
      Foreground the OVERLAY itself (the same sanctioned substitution, on the overlay's handle). Read
      the overlay's painted state, its transition lines, and both windows' focus state; then repeat
      F-8's move while the overlay holds focus.
  - **Expected:** the overlay STAYS visible AND keeps tracking while it holds focus, even though the
    target is NOT frontmost at that instant — record that reading; it is what makes the EXCLUSION
    (not the focus state) the cause.
  - **Control (FAIL):** a build without the exclusion hides the overlay the moment it is clicked —
    the exact inverse of AC-2's interactivity, and the surface the user just clicked disappears.
  - **Edge:** an "ignore the next event" hack reads as visible-but-no-longer-tracking, which is why
    the follow leg is part of this row, not optional.

- [ ] **F-15 [live] The target closing removes the overlay, clears the binding and surfaces the loss.**
      Close the target from `main` with the shipped command `installed_app_close{appId}`; witness the
      label GONE from `tauri_manage_window action="list"`. Read the overlay's rect, the binding, the
      loss sentence and the transition line.
  - **Expected:** `hosting_screen_rect('companion-overlay')` returns `null` (the surface is GONE, not
    left over whatever is beneath); `companion_binding_get` → `{binding: null}`; ONE notice carrying
    the shipped `boundInstanceGoneReply(<displayName>)` and naming no raw label, read in the SENDING
    built-in window (the launcher, where the binding badge lives) — NOT on the overlay; the
    transition line records a CLOSE with its reason.
  - **Control (FAIL):** a build that keeps the overlay floating over the desktop beneath the closed
    window is the AC's literal failure; a build that keeps the dead binding reddens the
    `{binding:null}` read.
  - **Edge:** the typed outcome is #3293's (R-3.5 there) — assert the SHIPPED sentence, never a new
    one. The loss channel is the SENDING window, not the overlay (UI/UX state 9: the overlay paints
    the sentence for milliseconds then closes) — hunting for it on the overlay is a FAILED DRIVE, not
    a product finding. A close that leaves the overlay rect non-null while the list shows no target
    is a FAILED DRIVE of the close.

## Observability, route and the tracking budget

- [ ] **F-16 [live] The three readings are distinguishable: hidden, never-painted, hung.**
      For every transition driven in F-1…F-15, read
      `SELECT timestamp, level, message, attributes_json FROM telemetry_logs WHERE target =
      'fredo::companion_overlay' ORDER BY id DESC` via the `telemetry-query` skill, and cross-read
      `<env-root>/logs/dev-env-stdout.log` (`dev-env.ps1 -Action Logs`, timestamps matched to the
      boot — the action can print a STALE log).
  - **Expected:** exactly ONE line per transition at `info!` (the three anomalies — stale generation,
    watchdog, refused report — at `warn!`), carrying the hosting label AND the reason. The reason set
    must separate the THREE hide causes: `target-lost-focus`, `auto-hidden (present:false)`, and the
    close/loss path. A no-paint is then CLASSIFIED: a hide line with its cause ⇒ hidden (and WHICH
    cause); a create line with no ready line ⇒ never painted; NO line for the attempt ⇒ the attempt
    never reached the host (hung).
  - **Control (FAIL):** lines emitted at `debug!` are FILTERED OUT by the shipped default
    `EnvFilter::new("INFO")` (`lib.rs:436`) — the receipt reads zero lines for every transition and
    this row reddens. A single undifferentiated `hide` reason makes a stuck auto-hidden read as a
    focus hide; the two are distinguishable only by the reason, which is why the three causes are
    named. The level must pass the default INFO filter.
  - **Edge:** a build that logs nothing is indistinguishable from a hang, which is exactly what this
    row exists to prevent (G-584). Record the target, the count and the level of every line read.

- [ ] **F-17 [live] The overlay window loads the overlay ROUTE and nothing else, and knows its label.**
      Two channels, neither an injected script: (a) `-Action Capture -WindowLabel companion-overlay
      -OutPath .opencode/tmp/3383/e2e/f17-route.png` — look at the image; (b) the label from
      `tauri_manage_window action="list"` (the overlay's own entry), cross-read with
      `hosting_screen_rect{hostingId:'companion-overlay'}` returning a rect (the window answers to that
      label).
  - **Expected:** the capture shows NO launcher (no grid, no installed-app tiles, no launcher search
    box), NO `Home` content and NO toast chrome — only the companion surface on transparency; the
    window list carries exactly `companion-overlay`; and the rect read answers for that label.
  - **Control (FAIL):** pre-change `Router.tsx` has no `overlay` branch and falls through to
    `<Home />` (`Router.tsx:24-27`) — the capture shows the LAUNCHER inside a small transparent
    always-on-top box. The label read is the second discriminator: an identity resolver that bypassed
    the label would answer a different window (or none).
  - **Edge:** `<Toaster />` (`main.tsx:69`) is now gated on the overlay-identity predicate (ST-4 owns
    `main.tsx`), so assert it POSITIVELY from the two channels: the overlay's CAPTURE shows no toast
    chrome, and the same node IS visible in `main`'s own DOM (read it there once, where the DOM is
    readable) while every OTHER window still mounts it. The close is that the gate is identity-scoped,
    not a global removal. The GATED-MOUNT form is the implemented contract; a build that instead keeps
    the mount present-but-inert is a DIVERGENCE to report to the Orchestrator (G-463), not a silent
    pass.

- [ ] **F-18 [structural] The route and the dev-server identity branch are pinned.**
      `pnpm --filter @fredo/ui exec vitest run src/app/routes/__tests__/Router.test.tsx
      src/shared/window-system/__tests__/windowIdentity.test.ts` (ST-4 ships the overlay case in the
      first; the second carries the existing identity pins).
  - **Expected:** `?view=overlay` renders no `<Home />`; the three shipped branches (`terminal` /
    `doom` / `app`) stay green and unchanged; `labelFromSearch('?view=overlay')` resolves a label
    that is NOT `main`, every other branch unchanged.
  - **Control (FAIL):** the pre-change tree has no overlay case and `labelFromSearch('?view=overlay')`
    returns `main` (`windowIdentity.ts:77-87`) — the dev-server/vitest drive would lie about the
    overlay's identity.
  - **Edge:** this structural green is NEVER evidence of the live arrival (G-583) — F-1/F-17 carry
    that.

- [ ] **F-26 [live] Tracking is EVENT-DRIVEN, not polled; one event is one read + one write.**
      With the state live and nothing happening, wait 10 s and read the transition lines; then perform
      ONE discrete target move with the harness (`-Action Move`) and read them again.
  - **Expected:** zero position/transition lines during the 10 s idle; exactly ONE position line for
    the one discrete move (no burst), each carrying the hosting label.
  - **Control (FAIL):** a polling build emits a continuous stream of position lines while idle (and
    burns a core) — the IDLE reading is the discriminator; a build that re-positions per animation
    frame emits a burst for one move.
  - **Edge:** the continuous-drag coalescing bound (≤16 ms trailing edge) is NOT drivable with a
    discrete lever — record it as a static read of the declared constant, DISCLOSED, and never as a
    PASS of the coalescing property (G-538).

## The ACL — the widening that passes every row above

- [ ] **F-19 [structural] The guard REDDENS on every widening (C1…C11), on a fixture copy.**
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,capability_guard'`
      on the tested tip; each control is a named case in the run. **Use the wrapper, never a bare
      `cargo test`:** the app is UP during the round and holds the shared target dir's DLL, so a bare
      run dies with `os error 32`.
  - **Expected:** the shipped set is GREEN (C10: zero violations) and each mutation produces ITS OWN
    named violation: C1→G-O1 (a second file matching the overlay); C2→G-O4+G-O5 (`app-commands.json`
    gains the label); C3→G-O4+G-O5 (`default.json` / `mcp-bridge-dev.json` gains it); C4→G-O2
    (`windows:["*"]`); C5→G-O3 (`core:default`); C6→G-O3 (`core:window:allow-create`); C7→G-O3
    (`allow-installed-app-invoke`); C8→G-O6 (`other-*`); C9→G-O8 (installed tier widened);
    C11→F-22.
  - **Control (FAIL):** **C2 is the row that matters most.** `app-commands.json` gaining
    `companion-overlay` hands the overlay the UNION of `permissions/app/default.toml`,
    `default.json`'s `core:*` (`capabilities/default.json:7-15`) and — in a dev build —
    `mcp-bridge-dev.json`'s whole debug bridge, and it PASSES every functional row above. A guard
    that does not redden on C2, or that reddens the WRONG assertion, is a FAILED INSTRUMENT.
  - **Edge (G-524):** the population is all FIVE capability files; quote the executed test count. A
    green without the count is not the invariant's scope. Never mutate the SHIPPED files — every
    control works on a fixture copy (G-447).

- [ ] **F-20 [structural] The SHIPPED ACL is exactly right: one overlay file, one label, the SEVEN
      ORDERED permissions.**
      Read `apps/tauri/src-tauri/capabilities/overlay-commands.json` against the plan's
      `## API Contracts §2` and run G-O1…G-O8 on the real tree. The list, in order:
      `core:event:allow-listen`, `core:event:allow-unlisten`, `allow-companion-binding-get`,
      `allow-installed-apps-list`, `allow-llm-chat-with-skills`, `allow-llm-chat-with-status`,
      `allow-companion-overlay-ready`.
  - **Expected:** G-O1 one matching file; G-O2 `windows` exactly `["companion-overlay"]` (ordered)
    with no `webviews`; G-O3 the SEVEN permissions in ORDER (a same-set reorder is a failure,
    G-494); G-O4 no built-in capability matches; G-O5 no file spans both classes; G-O6 every
    non-installed / non-overlay pattern inside the built-in class; G-O7 `app-commands.json`
    unchanged; G-O8 the installed tier is the Spec #3502 re-cut named companion-host boundary (the
    ordered 8-entry set — the pre-widening "installed tier unchanged / one permission" assertion is
    superseded, never deleted).
  - **Control (FAIL):** an EIGHTH permission reddens G-O3 — the named example is a RE-ADDED
    `allow-llm-chat`, which has NO production caller (`apps/ui/src` reaches only `llmChatWithStatus`
    at `CompanionEntity.tsx:1713` and `llmChatWithSkills` at `:1869-1872`; `adapterBridge.llmChat` is
    registered at `main.tsx:36` and called only from tests). A MISSING `core:event:allow-unlisten`
    (the listener leak, #3120 ST-2-R5b) and an unordered comparison each read differently from the
    correct set.
  - **Edge (compare as a SEQUENCE):** `permissions` are compared against
    `OVERLAY_CAPABILITY_PERMISSIONS` as an ORDERED list, never as a set.
  - **Edge (why the two `core:event` entries are not a shipped-control violation):** the shipped
    `core:*` ban at `runtime/capability_guard.rs:219-226` — and its control C9 at `:504` — is scoped
    to the INSTALLED capability, and `every_other_capability_matches_no_installed_label`
    (`:403-429`) asserts installed-probe non-match plus window PATTERNS; its permission clauses say
    nothing about `core:*` on a non-installed capability (its pattern clause is exactly the shipped
    rule G-O6 re-cuts as "inside the built-in class OR the overlay class"). So the overlay's two
    `core:event` grants trip no shipped control, and the justification is the webview itself: the
    shipped transport IS a Tauri global event and `adapterBridge.listen` has no production
    `setListen`, so the call is `plugin:event|listen` and the host cannot receive on the webview's
    behalf — G-O3's ordered equality is what pins them.

- [ ] **F-21 [structural + live] (RE-CUT by Spec #3502) Nothing of Fredo's is injected into a third-party document.**
      **Structural:** an EMPTY diff over the named installed-tier sources —
      `git diff origin/main -- apps/tauri/src-tauri/src/applications/installed_apps/bootstrap.js
      apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs
      apps/tauri/src-tauri/capabilities/app-commands.json` — plus `capabilities/installed-app-commands.json`
      attributed: since Spec #3502 it carries the ordered 8-entry named companion-host re-cut (quote the
      diffstat and attribute the hunk — no hunk may add a script directive or inject anything into the
      document) — plus G-O7/G-O8, plus a COMMAND CONTROL: the same command over a path this spec DOES
      touch (`apps/tauri/src-tauri/capabilities/overlay-commands.json`) prints a NON-empty reading.
      **Live (named limitation since Spec #3502):** with the overlay drawn the installed window's region
      is captured natively — but the retired re-address leaves the overlay window with no production
      creator (F-1's named limitation), so this live leg is recorded `UNVERIFIED (no production creator
      since Spec #3502 — #3563)`, never a PASS by substitution.
  - **Expected:** the diff is empty over `bootstrap.js`, `scheme.rs` and `app-commands.json`;
    `installed-app-commands.json` shows ONLY the attributed Spec #3502 named-set re-cut; the command
    control prints a non-empty diff (so the instrument can see a change); the structural legs prove no
    script or directive is injected into the third-party document; the overlay is a SEPARATE window
    whose label is not `installed-*`.
  - **Control (FAIL):** any non-attributed diff over those paths reddens (G-374: an "unchanged" row is
    the confined-and-justified shape with an empty diff as the FAIL); a build that injects a script or
    a directive into the installed document also shows a companion INSIDE the third-party window.
  - **Edge:** the empty diff + command control is the CONSTRUCTION proof (G-544) — no second concurrent
    environment is needed or permitted. The instrument is a diff over NAMED paths, never a token grep
    (`installed-` legitimately appears on a correct tree — G-430).

- [ ] **F-22 [structural] The overlay label is not an application id and not a teleport destination.**
      C11: `is_known_window_label("companion-overlay")` and
      `app_id_for_label("companion-overlay")` on the tested tip, run through
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,companion_binding'`
      (a bare `cargo test` dies with `os error 32` while the app holds the shared target dir), with a
      NON-VACUITY close (`"app-wireframe"` still answers `true` / `Some`).
  - **Expected:** `false` / `None`, both functions byte-unchanged
    (`applications/companion_binding/state.rs:257-261`, `:270-285`), and the non-vacuity close green.
  - **Control (FAIL):** adding the label to either function makes the overlay addressable as an
    application (the masquerade Option A gave up) — the row reddens on the ADDITION; the non-vacuity
    close reddens on a function that returns `false`/`None` for everything.
  - **Edge:** the close is the point — two empty readings are equal (G-469).

- [ ] **F-23 [structural] Three-place lockstep for the ONE new command, and the host seam ABSENT from
      all three.**
      Run `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,command_manifest'`
      (the committed registration/grant assertion; the app is UP and holds the shared target dir, so a
      bare `cargo test` dies with `os error 32`) and quote its exit line. Then `read` the five named
      files — `runtime/command_manifest.rs`, `lib.rs` (its `generate_handler![]`),
      `capabilities/overlay-commands.json`, `permissions/app/default.toml` — and record what each
      contains for `companion_overlay_ready` and for the four host-seam names (`show_over_target`,
      `retrack`, `on_target_focus_changed`, `close_overlay`).
  - **Expected:** `companion_overlay_ready` appears in exactly those three places and nowhere else;
    the four host-seam names appear in NONE of them; the wrapper's run is green with its exit line and
    executed count quoted.
  - **Control (FAIL):** a registered-but-ungranted command reddens
    `every_registered_command_is_granted_to_the_built_in_windows` BY NAME (the #3293 defect G-587
    records) — that is the assertion the wrapper runs; a registered host seam is an IPC surface nobody
    may call and forces a grant.
  - **Edge:** the tester holds no search verb (no `grep`, no `git grep`), so this row's instrument is
    the committed assertion plus a `read` of the named files — a row prescribing a search is
    undrivable as written. State in the receipt that the `read` covered all five paths, by path.

- [ ] **F-24 [structural] + [live] The overlay's teleport gesture is disabled, its denial leaves no
      rejection, and its copy stops advertising it.**
      Three readings, none of them an injected script (the overlay's JS channel is wedged):
      (a) **structural** — `read` `FredoCompanion.tsx:334-340`: the gesture handler returns EARLY for
      `isCompanionOverlayWindow()`, so in the overlay it neither records a binding nor emits nor
      rejects; and `read` `CompanionEntity.tsx:2873-2877`: the avatar's `title` is
      `'Click to chat | Double-click to play Tic-Tac-Toe'` for the overlay and the shipped
      `… | Ctrl+right-click to teleport` form everywhere else;
      (b) **ACL** — the ordered capability list (F-20) carries no `core:event:allow-emit`;
      (c) **live** — a `Capture` of the overlay (`-Action Capture -WindowLabel companion-overlay
      -OutPath .opencode/tmp/3383/e2e/f24-chrome.png`) shows the avatar's chrome with no teleport
      affordance, and the round's `fredo::companion_overlay` log has NO refused-emit `warn!` line for
      the overlay (nothing was attempted).
  - **Expected:** the early return is present and names the overlay identity; the overlay's title omits
    the teleport clause while every other window keeps it; no `allow-emit` in the ACL; the capture shows
    no teleport affordance; no refused-emit warning.
  - **Control (FAIL):** a build that drops the identity gate from the gesture handler emits from the
    overlay (needing `allow-emit`, which §2 asserts absent) — the ACL row reddens and the log gains a
    refused-emit line; a build that leaves the teleport clause in the overlay's `title` advertises a
    control that does not exist there (G-475: copy describes the effect in the surface it sits in).
  - **Edge:** the GESTURE ITSELF is no longer drivable in the overlay (its JS channel is wedged, so no
    PointerEvent can be dispatched there) — the row's drive is the source read + the capture, and the
    behaviour it protects is covered by the ACL row. A row that still prescribes a dispatch in the
    overlay is undrivable as written.

- [ ] **F-25 [document] The named residual is DISCLOSED, never claimed solved.**
      Read the posted `## Triage Plan` and the round's `## Tests Runs` verdict for the residual
      statement.
  - **Expected:** both carry it — a NON-activating always-on-top foreign window (a tooltip, a
    notification) can cover the target while the target keeps focus, and the surface then stays
    visible — and NO row/verdict sentence claims "hidden whenever anything covers it".
  - **Control (FAIL):** a verdict sentence claiming the overlay hides whenever anything covers it
    reddens (false by construction); an omitted disclosure reddens (the plan must state it).
  - **Edge:** this is a DISCLOSURE row only. It never asserts the residual is handled and is never
    evidence for F-12.

## The pinned design and the perceptual a11y rows

- [ ] **F-27 [pin] The rendered overlay IS "Away Seat on Foreign Ground" — the shipped away surface in
      a transparent frame, not a redesigned one. Both halves are required: `[seam]` + `[live]`.**
      **`[seam]` half — the product's OWN measurement**, read from the `rendered=` summary on the
      `fredo::companion_overlay` lines in `telemetry_logs` (the READY line at first paint, the RESIZED
      line on a box change — its `width=`/`height=` are the measured box): the keys are
      `bodyBackground=` (the body's computed background), `bodyBgToken=` (the `--body-bg` token on
      `documentElement`), and `avatar=` (`x,y,w,h`, logical px). **`[live]` half — the `Capture`** of
      the overlay viewport (`-Action Capture -WindowLabel companion-overlay -OutPath
      .opencode/tmp/3383/e2e/f27-rest.png`, and a second with the composer open) showing what a user
      actually sees.
  - **Expected:** `bodyBackground === 'rgba(0, 0, 0, 0)'` (transparent — the third-party app shows
    through) WHILE `bodyBgToken` is NON-EMPTY (so `bg.surface` / `accent.border` still resolve inside
    the cards); `avatarRect` is an **80 × 80** box at the reported seat / 8 px gutter and the resting
    box is **96 × 96** (#3465 re-cut — was 80 × 100 / 96 × 116); the
    capture shows the avatar on transparency, the CLEAN composer card (#3465 — Calm Column: `md`
    radius, `dialog` shadow token, 13 px/18 px textarea, 11 px/16 px muted ticker, no context row/
    chip/badge/region toggle; the companion suite's #3465 pin row F-384 governs the current design,
    this row judges the overlay frame's transparency/no-launcher/no-toast) and the shipped bubble
    (`14px` radius, 12 px text), with NO launcher
    and NO toast chrome; the window's own show/hide is INSTANT (no frame animation in the capture
    pair).
  - **fails if:** the body paints `--body-bg` (an opaque rectangle covering the third-party app — the
    defect that passes every functional row in this file), or `bodyBgToken` is empty (transparent
    because the theme never loaded), or a card renders a default Chakra radius/shadow/font stack
    instead of the shipped values, or the resting box reads the 576 × 440 ceiling, or the avatar
    renders at a size other than 80 × 80, or the capture shows launcher/toast chrome.
  - **Edge:** the body paint is set at FOUR sites in `ThemeProvider.tsx` (`:409`, `:428`, `:459`,
    `:520`) — the report's `bodyBackground` is the computed value at those sites, so a build that gates
    only one of them shows up as a non-transparent reading. The two halves are INDEPENDENT assertions:
    a body left transparent because the theme failed to load passes the capture and fails
    `bodyBgToken`, which is why both are required. A `[seam]` green alone is never the pin (G-583).

- [ ] **A11Y-FOCUS (F-28) [live] — the VISIBILITY property rests on the capture; the shipped family pins
      focus PLACEMENT only, and the missing visibility pin is a NAMED SUITE GAP.** Judged on the
      overlay's interactive chrome (composer textarea, Send, Close, Undo, the avatar's click affordance)
      in BOTH shipped theme presets. The row DEFINITION is single-sourced in
      `playbooks/qa-expert.md` ("Perceptual a11y rows") and is not restated here.
      **`[live]` half (the deciding reading):** open the composer, move focus with REAL OS input
      (`overlay-evidence.ps1 -Action Key -Key Tab`, repeated), and `Capture` the overlay after each stop
      (`-OutPath .opencode/tmp/3383/e2e/f28-focus-<n>.png`) — the focus indicator is a RENDERED property,
      so the capture is the only channel that judges it.
      **Adjacent shipped pins (corroboration ONLY — they prove placement, never visibility):**
      `apps/ui/src/shared/components/companion/__tests__/CompanionComposer.test.tsx` —
      *"opens from a bridge request and focuses the input (no click)"*,
      *"a repeated open request re-focuses the input and keeps exactly one composer"*,
      *"Escape closes the box and returns focus to the app root, never body"*,
      *"an empty submit is a no-op and keeps focus in the input"*. Run them and quote their names; they
      do NOT assert a focus indicator, so a green on them is never evidence for this row (G-429).
  - **Expected:** every focus stop in the capture shows a visible indicator in BOTH presets.
  - **Control (FAIL):** a control with no visible indicator in either preset's capture; a build that
    drops the composer's focus ring because the surface is "floating".
  - **SUITE GAP (record it, do not invent a pin — G-429/G-499):** **no shipped test asserts a VISIBLE
    focus indicator on any composer control** (round-4 finding: the composer family pins focus
    placement/return only). The row therefore carries this gap by name: the visibility property is
    judged on the capture alone, and the verdict must record the gap rather than credit a phantom pin.
    Routing: a future spec adds the pin (a rendered `:focus-visible` assertion on the composer's
    controls); until then a green here is a CAPTURE green, stated as such.
  - **Edge:** the overlay's composer holds NO mic and NO region toggle (regression R-9) — do not judge
    controls that must not be there. If a `Tab` press reports `EVENTS_SENT` below `EXPECTED_EVENTS`
    (exit 3), the input was not delivered: record a FAILED DRIVE, not a missing ring.

- [ ] **A11Y-REDUCED-MOTION (F-29) [structural] + [live]** — judged on the overlay's arrival/leave and
      card motion under the `reduce` preference. Definition single-sourced in the playbook.
      **`[structural]` half (the deciding one):** the shipped reduced-motion unit-pin family —
      `CompanionComposer.reducedMotion.test.ts` and the sibling presentation pins — run and quoted by
      name with their exit line; the COMPUTED media query / animation properties are read THERE, not by
      injecting a script into the overlay. **`[live]` half:** a `Capture` pair of the overlay's arrival
      and resting state (`-OutPath .opencode/tmp/3383/e2e/f29-arrive.png` / `f29-rest.png`) showing the
      surface renders identically to the normal run.
  - **Expected:** the unit-pin run is green and NAMES the reduce-rule assertions; the capture pair shows
    no animation artefact between arrival and rest, and the window's own show/hide is INSTANT.
  - **Control (FAIL):** motion still running under reduce AND no owning pin; a unit-pin run whose names
    do not mention the reduce rule; a window-frame animation (reddens even outside the reduce case,
    UI/UX §1).
  - **Edge:** the live preference FLIP is undrivable (no media-emulation lever), so the `reduce` state
    itself is NOT observed live — say so in the receipt and let the unit pin carry it (G-538: the
    computed-style half is a pin, never an injected DOM read).

- [ ] **A11Y-TARGET-SIZE (F-30) [live] — the floor is measured from the capture; the shipped family pins
      LAYOUT, not control size, and the missing size pin is a NAMED SUITE GAP.** Measured on each
      rendered INTERACTIVE element in the overlay (Send, Close, Undo, the textarea, the avatar's click
      target), theme-independent. Definition single-sourced in the playbook.
      **`[live]` half (the deciding reading):** `Capture` the composer state and read each control's
      rendered size off the image using the composer's declared `COMPOSER_W` (400 CSS px) as the scale
      reference (image composer width in px / 400 = px per CSS px), reporting every control's CSS-px
      size and the scale factor used.
      **Adjacent shipped pins (corroboration ONLY — they prove placement and box growth, never a
      control's size):** `__tests__/replySurfaceLayout.composer.test.ts` —
      *"never intersects the avatar and always keeps >= 14 px clearance"*,
      *"grows the card with the textarea without changing the clearance"*,
      *"degrades by shrinking (never covering Fredo) when the region is tiny"* — run them and quote
      their names. They assert the CARD's layout against `COMPOSER_W`/`COMPOSER_H`, not the ≥ 24 × 24
      floor, so a green on them is never evidence for this row (G-429).
  - **Expected:** every interactive control measures ≥ 24 × 24 CSS px in the capture reading.
  - **Control (FAIL):** an interactive control under 24 × 24 (e.g. a 20 × 20 chip). **And the inverse
    control that MUST NOT fail:** a decorative, non-interactive element at the same size (the avatar's
    icon glyph, a bubble glyph) is not a failure.
  - **SUITE GAP (record it, do not invent a pin — G-429/G-499):** **no shipped test asserts a control's
    rendered size**, so the floor is a CAPTURE reading only. The verdict must record this gap; a future
    spec adds a size pin (a rendered box assertion on the composer's controls).
  - **Edge:** the composer is 400 px wide by design — measure the CONTROLS, not the card. State the
    scale factor the arithmetic used; a capture at a different zoom makes the raw pixel count
    meaningless.

## The window must disappear WITH the surface (UI/UX state 6)

- [ ] **F-31 [live] The auto-hidden surface hides the WINDOW with it.**
      Set Settings → Companion → idle timeout to 5 s and READ IT BACK
      (`invoke('get_setting', {key:'Fredo_companion_idle_timeout'})`); leave the overlay untouched for
      the configured value + 15 s; read the transition line, the report, and the window list.
  - **Expected:** the surface returns nothing AND the WINDOW is hidden — the transition line reads
    `hide` with the `auto-hidden (present:false)` reason, the last report carried `present:false` /
    no fresh `rendered=` line follows, and the window list shows the overlay no longer visible.
  - **Control (FAIL):** a build where the surface returns `null` but the transparent window stays
    SHOWN paints nothing and still blocks every click in that rectangle over the app — the defect
    UI/UX state 6 names, and one that passes every other functional row because the surface LOOKS
    auto-hidden. **Its reading is the ABSENCE of the hide line / a window still listed as visible — a
    capture cannot show it** (see the Edge).
  - **Edge:** a geometry read is not evidence (a hidden window keeps its rect), and **a capture is not
    a hide witness either**: the Toolsmith instrument returns the webview's LAST RENDERED FRAME of a
    hidden window, and a shell desktop capture STEALS the foreground — so no screenshot may be cited
    for this row. This leg is teleport-agnostic, so it does not depend on F-12's focus lever.

## The overlay's suppressed surfaces (no emit, no out-of-scope controls)

- [ ] **F-32 [live] + [structural] The overlay emits NO `companion-presence`, and its inability to emit
      leaves no unhandled rejection.**
      **`[live]` half:** install listeners FIRST, in `main` and in one other built-in window:
      `__TAURI__.event.listen('companion-presence', e => window.__qa3383.push(e.payload))` — record the
      installed listener count (a listener installed AFTER the drive sees nothing and reads as a false
      pass). Then drive four steps: arrival (F-1), hide (F-12's lever), show (F-13's lever), idle settle
      (F-31's configured timeout). Read both arrays and `tauri_read_logs(source="console")` after each,
      and `Capture` the overlay after the arrival (it is present and painted, so it is demonstrably
      running its bundle — the suppression is not "the overlay never mounted").
      **`[structural]` half:** `read` `CompanionContext.tsx:541-556` — `emitPresence` returns EARLY for
      `isCompanionOverlayWindow()` and the remaining emit path carries a `.catch` that LOGS a refused
      broadcast, so an attempted emit cannot become an unhandled rejection.
  - **Expected:** ZERO payloads whose `from` is `companion-overlay`; NO unhandled rejection on any of
    the four steps; the overlay IS painted in the capture (so absence of an emit is not absence of a
    window); every OTHER window still broadcasts — its own `from` entries DO appear (the non-vacuity
    close: the suppression is identity-scoped, not global).
  - **Control (FAIL):** a build that grants `core:event:allow-emit` (or broadcasts presence from the
    overlay) produces a payload with `from='companion-overlay'`; a build that suppresses the broadcast
    GLOBALLY reddens the close (no other-window entries at all) — the two defects read differently,
    which is why the close is mandatory; a build whose early return was removed logs a refused-broadcast
    warning instead of staying silent.
  - **Edge:** the architect adjudicated option (a) — the overlay does not emit. If a later PO amendment
    grants emit, this row is RE-CUT, never deleted (G-526).

- [ ] **F-33 [seam] + [structural] + [live] The overlay's composer renders NO region/screen-scope
      control and offers NO order Confirm (#3465 re-cut: the region control is retired from the
      composer EVERYWHERE; the mic + order-confirm gates stay identity-scoped, and the built-in
      non-vacuity close runs in `app-wireframe` — the away composer's DOM is readable there; `main` no
      longer hosts an away composer since home is not a teleport destination).**
      **`[seam]` half (the overlay's own report):** with the composer open and again in the reply state,
      read `regionControl=`, `micControl=` and `orderConfirm=` from the LATEST line carrying a
      `rendered=` summary in `telemetry_logs` (the READY line at first paint, the RESIZED line on a box
      change — opening the composer forces one). All three must be `false`; a `none` is **NOT
      MEASURED** (the surface did not report that fact), never a `false`.
      **`[structural]` half (the shipped gates):** `read` the remaining identity gates —
      `CompanionEntity.tsx:2775` (`voiceUsable={!isCompanionOverlayWindow() && …}`) and
      `:2825` (`isCompanionOverlayWindow() ? null : <OrderConfirmation …>`); record that the region
      control/props were REMOVED with the retired control (ST-3), while the region store/component
      unit suites stay green (not retired).
      **`[live]` NON-VACUITY close (a built-in window, where the DOM IS readable):** teleport Fredo to
      `app-wireframe` (allowed destination), open the away composer there, assert the mic affordance
      (`[data-testid="fredo-companion-composer-hint-sr"]`) renders when voice is usable; drive the
      order-shaped flow there
      (`tauri_ipc_emit_event` → `llm-skill-call { skill:'order', arguments:{ action:'wireframe.element.fill',
      arguments:{} } }`, the FALLBACK-F booking, `order-loop/smoke.md:10-12`, listener
      `useOrderSkillDispatch.ts:680`) and assert `[data-testid="fredo-order-confirmation"]` /
      `-confirm` render; assert NO `[data-testid="fredo-companion-composer-region"]` renders in ANY
      window. Add a `Capture` of the overlay's composer
      (`-OutPath .opencode/tmp/3383/e2e/f33-composer.png`) showing no region toggle and no mic.
  - **Expected:** the overlay's report reads `regionControl: false`, `micControl: false`,
    `orderConfirm: false`; the two source gates are present; the overlay's capture shows no region
    toggle and no mic; and in `app-wireframe` the mic affordance AND the order confirmation DO render —
    so the voice/confirm suppression is identity-scoped, not a global removal; the region control is
    absent everywhere (retired by #3465) with the region store/component suites green.
  - **Control (FAIL):** an overlay that renders the region toggle calls an ungranted command
    (`capture_screen_region`) — a refusal at click time; an overlay that renders Confirm offers an
    action it holds no grant to execute; a build that suppresses the mic/confirm GLOBALLY reddens the
    close (neither renders in `app-wireframe` either); a report that omits a boolean is a SUITE/NAME
    defect (see the header's provenance note), not a product FAIL.
  - **Edge:** if the order dialog does not appear in the built-in CONTROL leg either, the DRIVE failed
    (record it as such) — never the product. The `llm-skill-call` emit is the shipped execution channel,
    not a test-only seam. The overlay's three booleans come from the PRODUCT's report; the DOM read is
    performed only where the DOM is readable (a built-in app window).

- [ ] **F-34 [structural] A STALE `companion_overlay_ready` generation cannot open the show gate.**
      Run `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,companion_overlay'`
      and read the committed unit case for the gate (`apply_surface_report` / the show gate), quoting
      its name, the executed count and the exit line.
  - **Expected:** the stale case is green — a report carrying a generation OTHER than the current
    window's does NOT open the gate, AND a report carrying the CURRENT generation DOES (the non-vacuity
    close: a refuse-everything gate must redden).
  - **Control (FAIL):** a gate that opens on ANY ready reddens the stale case (a previous overlay
    instance's report would show a new, unpainted window — the flash G-584 records); a gate that
    refuses every report reddens the positive close (G-575: a one-sided row cannot tell a correct
    implementation from a refuse-everything one).
  - **Edge:** if the case does not exist at the tested tip, record it as an implementation gap against
    its owning sub-task — never a PASS and never a silent drop (G-531).

## The INPUT route: synthetic keystrokes into a RUNTIME-CREATED webview (#3389)

> **Seeded by Spec #3389** (QA Expert). Read base for this section: the planning tip `a29be334`.
> Row ids `F-35`…`F-48` are **PROVISIONAL** — re-read this file's tail at the tested tip before
> promoting them (G-549).
>
> **The instrument is the SAME fixture this file already ships** —
> `fixtures/overlay-evidence.ps1` with its `Turn` action EXTENDED (child-HWND locate + focus
> readback, the receiving-side UIA read, the `-WithholdDelivery` control arm, `-ReadbackTimeoutMs`).
> Its BINDING contract — invocation string, receipt keys, `REASON=` codes, exit codes, "what it
> will not do" — is the plan's `### API Contracts & Data Models`; these rows consume those names and
> invent none.
>
> **Two receipt keys are DATA, never expectations.** `CHILD_HWND_CLASS` is RECORDED (whichever
> Chromium child the click point resolved to — `Chrome_WidgetWin_0`, `Chrome_RenderWidgetHostHWND`,
> …): the route's premise is **R-1(b)′** — `FOCUS_TREE_ROOT` equal to `TOP_HWND` together with
> `KEYBOARD_FOCUS_ON_TARGET=true` (the focused HWND is the pointed-at child itself OR an ancestor of
> it strictly below `TOP_HWND`, never the bare top-level and never another window's widget) and
> `DELIVERED_TEXT` byte-equal, with **no focus force** (`FOCUS_ATTACH`/`SETFOCUS_RESULT`/`FOCUS_SET`
> all `skipped`) — so pinning a class prefix, or the raw-identity key `KEYBOARD_FOCUS_IS_CHILD`
> (which legitimately reads `false` in the ordinary measured case, because the click leaves the
> child's PARENT focused), would redden a correct implementation (G-271). **The literal
> `KEYBOARD_FOCUS_AFTER == CHILD_HWND` is DECLINED** by the Product Owner as a plan-added sub-clause
> stricter than AC-1 (`## Status` on #3389, 2026-12-12: R-1(b)′ accepted, AC-1 unchanged), so no row
> in this section asserts it. Likewise a row names WHICH `REASON=` code it expects; a
> different code is a different finding, not a near miss.
>
> **The read is read-only UI Automation, in the SAME process as the delivery** (`ValuePattern.Value`
> getter, `LegacyIAccessiblePattern.Value` fallback). No row may move it into
> `.opencode/scripts/window-a11y.ps1`: that file's #3244 reader contract bans `ValuePattern`,
> `SetFocus` and `SendInput` and is pinned at `test-scripts.ps1:14235-14253`.
>
> **Test data and its owner.** The drive runs over `installed-<id>` with the overlay shown and the
> composer open, in an isolated env (`dev-env.ps1 -Action Up -Spec 3389 -EnvId <id> -EnvSlot <n>
> -RequireIsolation` → `<env-root>/manifest.json`) [shipped script]. The app pid comes from
> `window-a11y.ps1 -List` [shipped script]. The composer point is
> `hosting_screen_rect{hostingId:'companion-overlay'}` + the report's `avatar=` rect × scale
> [shipped product]. `NONCE` is an **ALNUM-ONLY** literal of 4–32 chars, drawn fresh per round
> [ST-3 fixes the shape]: `-Mode Vk` REFUSES punctuation (self-test control 5's
> `Vk punct refused` arm), so a hyphenated nonce turns the Vk leg into an exit-2 usage refusal
> rather than a delivery reading. `-WithholdDelivery` and `-ReadbackTimeoutMs` are **ST-1**'s
> deliverables.

- [ ] **F-35 [live] The composer's receiving element is REACHABLE before any typing (the read-only pre-flight).**
      Resolve the app pid with `powershell -File .opencode/scripts/window-a11y.ps1 -List`, then with
      the overlay shown and the composer OPEN run
      `powershell -File .opencode/scripts/window-a11y.ps1 -ProcessId <app pid> -MaxNodes 1200`.
  - **Expected:** the walk prints `TRUNCATED=0` and carries a node line whose control type is `Edit`
    and whose name is exactly `Instruction for Fredo`; quote `NODES=` and the node line.
  - **Control (FAIL):** the DEFECT world (composer not open / the overlay never shown / the wrong
    pid) prints `NODES=<n>` with NO `Edit`+`Instruction for Fredo` line — and that must be recorded
    as **UNVERIFIED (receiving element not reachable)**, never as a PASS. A `TRUNCATED=1` walk is
    also a FAIL of this row: the node may sit beyond the cap, so its absence is not a reading.
  - **Edge:** this pre-flight settles the CHEAP half of the route (the tree exists) before any
    typing; it does NOT settle value exposure — F-43 owns that. Do not record F-35 as evidence that
    text can be read.

- [ ] **F-36 [live] The route proves its OWN premise WITHOUT moving the focus: the reading is ROOTED inside the targeted webview.**
      One process:
      `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn -X <cx> -Y <cy> -Text <NONCE>`
      where `<cx>,<cy>` is the composer point. The clause under test is **R-1(b)′** — the Product
      Owner's decision on #3389 (accepted; the literal `KEYBOARD_FOCUS_AFTER == CHILD_HWND` declined,
      AC-1 unchanged) — against the shipped fixture at the read base `spec/3389` @ `d2ae7a5`
      (`overlay-evidence.ps1:1782-1799`; the gate at `:1805`). Every bare `:NNN[-NNN]` reference in
      this row is into that fixture, never into this file.
  - **Expected:** `TOP_HWND=0x…` and `CHILD_HWND=0x…` are BOTH present and DIFFERENT;
    `CHILD_HWND_CLASS` is NON-EMPTY (recorded verbatim, never judged); `KEYBOARD_FOCUS_AFTER` is
    PRESENT (one of `0x…` / `none` / `unreadable`); `FOCUS_TREE_ROOT=0x…` EQUAL to `TOP_HWND`;
    `KEYBOARD_FOCUS_ON_TARGET=true`; `FOCUS_ATTACH=skipped`, `SETFOCUS_RESULT=skipped`,
    `FOCUS_SET=skipped` (the documented literal meaning **this route attempts no focus force** —
    `false`/`none` would read as a step that ran and failed); delivery byte-equal in the SAME block
    (`DELIVERED_TEXT=<NONCE>`, `DELIVERY_MATCH=true`), `RESULT=OK`, exit 0.
  - **Control (FAIL):** `KEYBOARD_FOCUS_ON_TARGET=false` with `FOCUS_TREE_ROOT` ≠ `TOP_HWND` (round 2's
    red world: the focus on a SIBLING webview's widget, e.g. `0x2F0592`/`0x690216` under root
    `0xA509B2`); **or** `KEYBOARD_FOCUS_AFTER` equal to `TOP_HWND` (the round-8 world of #3383: the
    bare top-level window held focus, 44 events were sent, nothing was typed — `TOP_HWND` is excluded
    from the ancestry set, so that world reads `off-target`); **or** `KEYBOARD_FOCUS_AFTER=unreadable`;
    **or** `CHILD_HWND=none` (the point resolved to the top-level window itself, `:789-794`); **or**
    any of the named keys omitted. Each of those is a FAILED DRIVE, never a pass with a
    plausible-looking receipt (G-476).
  - **Edge:** a receipt that OMITS any of `TOP_HWND`/`CHILD_HWND`/`CHILD_HWND_CLASS`/
    `KEYBOARD_FOCUS_AFTER`/`FOCUS_TREE_ROOT`/`KEYBOARD_FOCUS_ON_TARGET`/`FOCUS_ATTACH`/
    `SETFOCUS_RESULT`/`FOCUS_SET` is a CONTRACT break — record it as a finding against ST-3R-1, never
    as "the key was not applicable". `KEYBOARD_FOCUS_BEFORE` and `KEYBOARD_FOCUS_IS_CHILD` are
    RECORDED, not asserted: `KEYBOARD_FOCUS_IS_CHILD` is the RAW identity (does the focused HWND equal
    `CHILD_HWND`) and legitimately reads `false` on this build, because the click leaves the child's
    PARENT focused — asserting it `true` would redden a correct implementation (G-271).

- [ ] **F-37 [live] The delivered text is OBSERVED on the receiving side, byte-equal, in the same process.**
      The same single run as F-36 — one invocation prints both halves; read the whole receipt block.
  - **Expected:** `ACTION=Turn`, `TYPING_MODE=Unicode`, `EXPECTED_TEXT=<NONCE>`,
    `RECEIVING_ELEMENT=Instruction for Fredo`,
    `RECEIVING_VALUE_SOURCE=UIA.ValuePattern` (or the contract's `UIA.LegacyIAccessible`),
    `DELIVERED_TEXT=<NONCE>` (`-ceq`, case-sensitive, byte-equal), `DELIVERED_TEXT_LENGTH=<NONCE
    length>`, `DELIVERY_MATCH=true`, `RESULT=OK`, exit 0.
  - **Control (FAIL):** `DELIVERY_MATCH=true` while `DELIVERED_TEXT` is EMPTY (AC-2's literal
    non-vacuity clause — an empty observed value is non-delivery), a one-byte difference between
    `DELIVERED_TEXT` and `EXPECTED_TEXT` (a dropped/duplicated code unit reads differently from a
    wrong element only in this comparison), `RECEIVING_VALUE_SOURCE=absent` (then F-43's branch
    governs and the run MUST be exit 3), or `DELIVERY_MATCH=true` with `EXPECTED_TEXT` empty.
  - **Edge:** the read must sit BETWEEN the typing and the submit key in the SAME process. A read
    taken by a SECOND shell races the ~60 s auto-hide and reads `RECEIVING_ELEMENT=absent` on a
    correct build — record that as a FAILED DRIVE of the row, never as a product finding.

- [ ] **F-38 [live] The identity half comes from the PRODUCT's own report, from the SAME drive.**
      After F-36/F-37, read the overlay's log lines inside the run's own time window:
      `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT timestamp, level, message FROM telemetry_logs WHERE target = 'fredo::companion_overlay' ORDER BY timestamp DESC" -Manifest <env-root>/manifest.json`
  - **Expected:** the composer-open `resized` line (the box change that opening the composer forces)
    carries `activeElement=fredo-companion-composer-input`, AND the resting report line carries
    `activeElement=none` — **both from this one drive**, so a stuck constant reddens one side — AND
    one INFO line carries `reason="composer-focus"`.
  - **Control (FAIL):** `activeElement=none` on the composer-open line (no focus was handed to the
    input), or only the RESTING line carrying an `activeElement` value (the constant-defect world),
    or NO line inside the run window (a line from an earlier session is stale and is not evidence).
    A `reason="focus-unconfirmed"` WARN pair instead of `composer-focus` is the shipped REFUSED
    control — record it as the environment finding it is (F-5 already owns that lever).
  - **Edge:** the channel is the report, never an injected script — the overlay's JS channel is
    wedged (`tauri_webview_*` times out). Quote the line verbatim WITH its timestamp, because R-4
    binds this line to this drive.

- [ ] **F-39 [live] The `-Mode Vk` PAIRED control separates "wrong focused element" from "WebView2 drops Unicode".**
      A second process:
      `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn -X <cx> -Y <cy> -Text <NONCE> -Mode Vk`
  - **Expected:** `TYPING_MODE=Vk`; `EXPECTED_EVENTS` and `TYPED_EVENTS` are EQUAL and non-zero
    (self-test control 5 fixes the arithmetic: `Vk ab=4`, `Vk AB=8`, so `EXPECTED_EVENTS = 2 ×
    len(NONCE)` for a lowercase alnum nonce); `DELIVERED_TEXT=<NONCE>`, `DELIVERY_MATCH=true`,
    exit 0.
  - **Control (FAIL):** the Unicode run (F-37) is RED and this Vk run is GREEN → the cause was the
    Unicode event family, not the element; the Unicode run is GREEN and this one is RED with
    `TYPED_EVENTS` short → the Vk event plan (an anonymous-key world) is the cause; BOTH red →
    the cause is the focused element or the read, and neither typing mode is evidence of delivery.
    A run that exits 2 with `REASON=vk-mode-unsupported-char` is a TEST-DATA defect (the nonce
    carried punctuation), not a reading — re-draw an ALNUM nonce and re-run.
  - **Edge:** `TYPING_MODE` must be in the receipt, or the two runs are indistinguishable after the
    fact. `ProbeKey -Key Tab` is NOT a substitute for this row: it reads the virtual-key channel
    back from a hook and can be `MATCH` while nothing reaches the textarea.

- [ ] **F-40 [live] THE CONTROL — withholding the delivery must redden the SAME command, and must not press submit.**
      Immediately after F-37, with the composer open and the same point:
      `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn -X <cx> -Y <cy> -Text <NONCE> -WithholdDelivery`
  - **Expected:** `WITHHOLD_DELIVERY=true`, `DELIVERED_TEXT` EMPTY, `DELIVERED_TEXT_LENGTH=0`,
    `DELIVERY_MATCH=false`, `RESULT=FAILED_DRIVE`, `REASON=delivered-text-not-observed`, **exit 3**,
    AND the route's other half demonstrably still ran: `CLICK_EVENTS_SENT` equal to the planned click
    events (the shipped click plan is the two-event array at `overlay-evidence.ps1:583-599`, so `2`;
    every later bare `:NNN` reference in this row is into that fixture),
    `FOREGROUND_AFTER_CLICK=0x…` (NOT `none`) **rooted at `TOP_HWND`**, and
    `KEYBOARD_FOCUS_ON_TARGET=true`; AND **no `KEY_EVENTS_SENT=` line** — a failed read must never fire
    a turn. Quote the `FOREGROUND_AFTER_CLICK`, `TOP_HWND` and `KEYBOARD_FOCUS_ON_TARGET` lines beside
    the exit code; the two rooted/on-target halves are also EXECUTED by the shipped gate, because the
    arm reaching exit 3 at all proves them: `Assert-DeliveryPreconditions` (`:904-924`) refuses
    `foreground-not-target` / `focus-unreadable` / `focus-not-on-target` with **exit 2**, and it runs
    BEFORE the typing plan is built (`:1805`, typing plan at `:1812-1817`) — on BOTH arms.
  - **Control (FAIL):** `DELIVERY_MATCH=true`, `RESULT=OK`, exit 0, or a non-empty `DELIVERED_TEXT` —
    any of those means the instrument can pass without delivery (AC-2's failure). `REASON=` absent,
    or a different code, is a CONTRACT deviation, not the control. `FOREGROUND_AFTER_CLICK=none`
    with the click short is the control failing for the WRONG reason: record the failing half and
    re-run — a control that never reached the route it controls is vacuous (G-577). A
    `KEY_EVENTS_SENT=` line reddens even when everything else reads correctly. Exit **2** reddens this
    row: the gate refused to drive, so the arm never reached the delivery half it exists to control.
  - **Edge:** `-WithholdDelivery` skips ONLY the typing events; if it also skipped the click or the
    focus READ, the receipt shows it (`CLICK_EVENTS_SENT` short, or `KEYBOARD_FOCUS_ON_TARGET` absent —
    the focus block is printed on BOTH arms, `:1775-1799`) and the row records that as an ST-3R-1
    defect. One process, one run — the control is EXECUTED, never asserted from the source.

- [ ] **F-41 [structural] BOTH self-test controls exist and neither is vacuous — CONTROL 10 (judge, withhold arm, reason precedence, focus reading, focus on target, source absence) and CONTROL 11 (the CR/LF/tab sanitiser).**
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action SelfTest"`
  - **Expected:** `EXITCODE=0`; **both** `CONTROL 10: PASS` and `CONTROL 11: PASS`; `SELFTEST: PASS
    (11 controls passed)`; the CONTROL 10 text names its **SIX arm groups** — (1) judge, (2) withhold
    arm, (3) reason precedence, (4) focus reading, (5) focus on target, (6) source absence — with the
    judge's arms (byte-equal → true; one-byte, case, empty-expected, empty-observed and both-empty →
    false) and the focus-on-target arms (child+root==top → on-target, parent/ancestor+root==top →
    on-target, sibling in the same root → off-target, another window (root≠top) → off-target,
    top-level itself → off-target, failed read → unreadable) named inside them; and the CONTROL 11
    text names the sanitiser's reading (a value carrying CR, LF and TAB renders as ONE single-line
    `KEY=value` entry) with the forged-second-line value among its arms. The shipped CONTROL 10 line
    to match against (read base `spec/3389` @ `d2ae7a5`, `overlay-evidence.ps1:1328`; every later bare
    `:NNN` reference in this row is into that fixture), quoted in full:
    `CONTROL 10: PASS (judge: byte-equal -> true; one-byte, case, empty-expected,
    empty-observed and both-empty -> false - non-vacuous; withhold arm: withhold plan 10 -> 0,
    no-withhold plan 10 -> 10, withhold plan 1 -> 0 - non-vacuous; reason precedence: withhold ->
    delivered-text-not-observed, withhold with the element absent -> delivered-text-not-observed,
    element absent -> receiving-element-absent, source absent -> receiving-value-unreadable, mismatch
    -> delivered-text-not-observed, match -> none - non-vacuous;
    focus reading: ok+handle -> 0x123, ok+zero -> none, failed read -> unreadable - non-vacuous; focus
    on target: child+root==top -> on-target, parent/ancestor+root==top -> on-target, sibling in the
    same root -> off-target, another window (root!=top) -> off-target, top-level itself -> off-target,
    failed read -> unreadable - non-vacuous; source absence: no input-queue attach and no focus setter
    call in this file or in the Turn path region (0 file-wide, 0 in the region, the region carries the
    gate), a planted call of each name -> 2, a decoy getter -> 0 - non-vacuous)`. Quote BOTH control
    lines verbatim from the run.
  - **Control (FAIL):** the run reads `SELFTEST: PASS (9 controls passed)` **or** `SELFTEST: PASS
    (10 controls passed)` — a control is ABSENT, so the judge (or the sanitiser) has NO reddening
    control, every F-37 green is uncorroborated and the plan's `DELIVERY_MATCH` claim rests on an
    unexercised comparator — or `CONTROL 10:`/`CONTROL 11:` is missing from the output, `SELFTEST:
    FAIL`, or `EXITCODE≠0`. **Or the count reads 11 while CONTROL 10 names fewer than the six
    groups:** each group is a separate decision the control must drive, and the SOURCE-ABSENCE group
    is specifically the Product Owner's durability arm — without it the round-3 falsification (the
    focus force is gone, and stays gone) is narrative only (G-516), so its absence is a FAIL, not a
    disclosure. A judge that returns true for two empty strings is the specific defect the empty-arms
    exist to catch: an empty observed value would then PASS a withheld run. A sanitiser that lets a
    CR through is the defect CONTROL 11's forged-line arm catches: one receipt line becomes two, and
    a reader parses a `KEY=value` the instrument never emitted.
  - **Edge:** this row is `[structural]` and is NEVER evidence that delivery happened (G-583). It is
    the two controls' own proof; F-37/F-40 carry the behaviour and the sanitiser's behavioural half
    is CONTROL 11's reading, not this row's. The source-absence group reads THIS FILE's own text
    (`$PSCommandPath`, `:1305-1326`), which is how it can prove the force is absent with no live
    drive — but it proves only the ABSENCE of a call, never the live focus state (F-36 owns that).

- [ ] **F-42 [live] The `receiving-element-absent` branch is a NAMED reading — never a PASS and never a submit.**
      Induction lever: drive the SAME `Turn` at a point on the TARGET window instead of the
      overlay's composer (`hosting_screen_rect{hostingId:'installed-<id>'}` centre), with the
      overlay's composer CLOSED:
      `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn -X <tx> -Y <ty> -Text <NONCE>`
  - **Expected:** exit 3; `REASON=receiving-element-absent`; `RECEIVING_ELEMENT=absent`;
    `RECEIVING_VALUE_SOURCE=absent`; `DELIVERY_MATCH=false`; `RESULT=FAILED_DRIVE`; and NO
    `KEY_EVENTS_SENT=` line.
  - **Control (FAIL):** exit 0 with any `DELIVERY_MATCH=true` — in particular
    `DELIVERY_MATCH=true` produced by comparing an EMPTY observed value against an EMPTY expected
    one (the vacuity AC-2 forbids) — or `REASON=delivered-text-not-observed` (the wrong branch: the
    element was never found, so no value was ever read; the two codes name different worlds), or a
    submit line present (a turn fired on input the instrument never saw).
  - **Edge:** this is also the reading a read taken AFTER the ~60 s auto-hide produces on a correct
    build — so the code is a FAILED DRIVE of THAT drive, and the round's ruling on it depends on
    WHICH cause the receipt shows (`CURSOR_AT`, `CLICK_EVENTS_SENT`, `FOREGROUND_AFTER_CLICK` are
    all present in the same block). If the composer never opened at the click point, that is a
    premise failure of the row's setup, not this branch.

- [ ] **F-43 [live] The `receiving-value-unreadable` branch: absence is a READING, and the route never turns absence into a pass.**
      No in-repo lever manufactures "the tree is reachable but the value is not exposed" — this row
      reads whatever the BUILD under test exposes, from F-37's own receipt:
      `RECEIVING_VALUE_SOURCE=` and the exit code. **Row shape (re-cut, round 3):** this row binds the
      SOURCE fact and NOTHING else; the delivery OUTCOME is F-37's reading. A row that binds a
      value-source fact to a delivery outcome has no legal world when the source reads and the
      delivery fails — which is exactly the state round 2 measured.
  - **Expected — ONE of two named worlds, both honest:**
    (i) `RECEIVING_VALUE_SOURCE=UIA.ValuePattern` (or `UIA.LegacyIAccessible`) — **the value is
    EXPOSED on this build**; the delivery outcome is NOT part of this world and is read in F-37; or
    (ii) `RECEIVING_VALUE_SOURCE=absent` with `RECEIVING_ELEMENT=Instruction for Fredo`,
    `RESULT=FAILED_DRIVE`, `REASON=receiving-value-unreadable`, exit 3 — the tree is reachable and
    the VALUE is not. Shape (ii) is the plan's declared UNVERIFIED mechanism coming back NEGATIVE:
    record it, and the round states that the route falls through to the issue's declared fallback
    (the documented operator lever) as a PO-visible route change — never a silent PASS.
  - **Control (FAIL):** `RECEIVING_VALUE_SOURCE=absent` while `RESULT=OK`/exit 0/`DELIVERY_MATCH=true`
    — absence coerced to success, which is exactly the reading #3383's round 8 could not
    distinguish; `RECEIVING_ELEMENT=absent` together with a `RECEIVING_VALUE_SOURCE` that is NOT
    `absent` (no element was found, so no source can be named — a fabricated source); or a
    `DELIVERED_TEXT` that demonstrably came from another channel than the named source.
  - **Edge:** the two worlds are BOTH acceptable outcomes of the row and they are NOT
    interchangeable: (i) is the PASS of R-1's SOURCE half, (ii) is a FAILED DRIVE that must be
    recorded as such. World (i) arriving with a RED F-37 is a legal, coherent pair — record F-43 as
    PASS on the source fact and F-37 as the delivery finding, because the two rows assert different
    facts. A round that reports (ii) as "not applicable" has converted a negative mechanism fact
    into a missing measurement.

- [ ] **F-44 [structural] AC-3: the invocation is the SHIPPED form and `opencode.json` did not change.**
      `git diff --stat origin/main -- opencode.json` and read the tester's allow rule at
      `opencode.json:452`.
  - **Expected:** the diff over `opencode.json` is EMPTY; the rule is exactly
    `powershell -File .opencode/tests/*` (population: the tester's `.opencode/tests` shell rule —
    **one** rule, quoted, executed count 1); every command in this section is spelled
    `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 …`.
  - **Control (FAIL):** any non-empty diff over `opencode.json` (a permission addition rode the
    branch — AC-3 allows one only if DECLARED in the same change, and this plan declares none), or
    an invocation carrying `-NoProfile` between `powershell` and `-File` (that string is NOT
    covered by `powershell -File .opencode/tests/*`, so the row would be undrivable while looking
    runnable), or an invocation of the instrument from `.opencode/scripts/` (that tree is allowed
    script-BY-NAME only).
  - **Edge:** this row is the ALLOW-rule half. It proves the string matches — it does not prove
    the run succeeds; F-45 does, by running it.

- [ ] **F-45 [live] AC-3: the instrument IS runnable by the Tester as shipped — executed, not read off the allowlist.**
      Population: the two runs of this section's driving rows — F-37 (subject, exit 0) and F-40
      (control, exit 3), **2 runs**, each a `powershell -File .opencode/tests/…` invocation from the
      Tester's own shell.
  - **Expected:** both invocations ran with NO permission prompt and NO sandbox refusal; F-37
    exited 0 and F-40 exited 3; the receipt blocks are captured in the verdict.
  - **Control (FAIL):** either invocation is refused by the sandbox — then AC-3 is unmet: record the
    refusal VERBATIM (the exact command string and the refusal text) and re-cut the row, never a
    PASS by reading the rule. A denied `powershell -File .opencode/tests/*` under the tester's own
    role is an escalation, and the plan's zero-grant premise is falsified.
  - **Edge:** the Tester holds `powershell -File .opencode/scripts/run-exitcode.ps1*` for
    exit-code-bearing commands, but the instrument must ALSO be runnable in its bare form — a role
    that can only reach it through a wrapper has not shown AC-3's "as shipped". F-41 uses the
    wrapper (the self-test's exit code is the reading there); F-37/F-40 use the bare form.

- [ ] **F-46 [live] AC-4: the deferred AC-2 evidence is RECORDED for #3383 by the round's own verdict.**
      Read the POSTED `## Tests Runs` verdict for #3389 (a non-draft artifact).
  - **Expected:** the verdict quotes, for ONE drive: `DELIVERED_TEXT=<NONCE>`,
    `CHILD_HWND=0x…`, the focus fact as **`KEYBOARD_FOCUS_AFTER=0x…` PLUS `FOCUS_TREE_ROOT=0x…`
    (equal to that same drive's `TOP_HWND`) PLUS `KEYBOARD_FOCUS_ON_TARGET=true`**, and the
    `activeElement=fredo-companion-composer-input` log line WITH its timestamp from F-38 — and it
    names **#3383** as the consumer of that evidence. The third value is R-1(b)′'s TREE-ROOTED focus
    fact, not the declined `KEYBOARD_FOCUS_AFTER == CHILD_HWND` equality.
  - **Control (FAIL):** any of them quoted from a DIFFERENT drive (a timestamp outside the run
    window), the `activeElement` line quoted without its timestamp (unbindable to a drive), a focus
    fact quoted as a bare `KEYBOARD_FOCUS_AFTER` with no `FOCUS_TREE_ROOT`/`KEYBOARD_FOCUS_ON_TARGET`
    pair (a handle alone cannot be read as on-target), a drive whose `FOCUS_TREE_ROOT` ≠ `TOP_HWND` or
    whose `KEYBOARD_FOCUS_ON_TARGET=false` recorded as satisfying AC-4 (an off-target focus certified
    as the deferred evidence), a claim about REPLY text or `replyTextLength > 0` (the instrument stops
    at the submit key — that is #3383's own observable), or a verdict that still describes the typed
    turn as deferred/waived.
  - **Edge:** #3383 is NOT revised by #3389 (the PO recorded that explicitly), so this row writes
    NOTHING to #3383's timeline; the evidence lives in #3389's verdict by the PO's decision. A
    `## Status` comment on #3383 is not a route (that prefix is reserved for blockers/escalations).

- [ ] **F-47 [structural] The durable re-cut landed: F-5's deferral and the three exit-3 sentences cite THIS instrument.**
      Read this file at the TESTED tip: **F-5** (its amended-seam title and deferral clause at
      `:232-242`, and its re-cut statement at `:305-318`) and the three `FAILED_DRIVE` sentences with
      the second-instrument sentence each is paired with — the header's window-control read-back
      sentence `:29` (paired `:33-39`), **F-5**'s Edge `:330` (paired `:332-335`), **F-11**'s Edge
      `:426` (paired `:427-429`). Those line numbers were read at the tip `2fdb5df` and they are HINTS
      only: this file grows between rounds, so the ROW IDS are the binding target and a moved line is
      never a FAIL of this row. Every bare `:NNN` here is into THIS file (not a fixture).
  - **Expected:** F-5's `DEFERRED to #3389` clause is REWRITTEN (not annotated beside the old
    sentence) to point at this section's rows `F-36`…`F-43` and to say the mechanism is now
    MEASURED rather than waived; the three exit-3 sentences each name the SECOND instrument that
    emits `RESULT=FAILED_DRIVE` (`fixtures/overlay-evidence.ps1`) and the extended meaning (exit 3
    also covers "the delivered text was not OBSERVED", with its three new `REASON=` codes).
  - **Control (FAIL):** a sentence still reads `RESULT=FAILED_DRIVE`/exit 3 with only the
    sending-side meaning (the reader then treats an unobserved delivery as a product FAIL); F-5
    still reads `DEFERRED to #3389` with no pointer (an appended note beside the old sentence is an
    ANNOTATION, not a re-cut — G-555); or the re-cut claims the instrument proves the turn END-TO-END
    (it stops at the submit key).
  - **Edge:** the three sentences are about TWO different instruments — `window-control.ps1` also
    emits `RESULT=FAILED_DRIVE` (`:246`, `:298`, `:473`) and is deliberately untouched by this
    spec. The re-cut must say which instrument each sentence is about, or a future reader will
    "repair" the harness's own code meaning.

- [ ] **F-48 [structural] The instrument's FROZEN surface and its harness pins survive the extension.**
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/test-scripts.ps1"`
  - **Expected:** `EXITCODE=0`; the summary block's `Total:` and `Passed:` are EQUAL (population: the
    harness's whole script set — quote both numbers, G-524); `All pipeline scripts validated.` is
    printed; and the three `overlay-evidence:` pins are among the PASS lines — the self-test pin, the
    closed-action-set/seam pin (which pins the EXACT `ValidateSet` string, the four seam absences,
    the fixed `capture_native_screenshot` command and the `execute_js` absence) and the pointer-width
    / ABI pin (`Assert-InputLayout` at ≥ 5 call sites, `CONTROL 9:` present).
  - **Control (FAIL):** a failed pin (the harness names it), `Total:` ≠ `Passed:`, or a seam pin
    that now reddens — e.g. the extension adds a parameter named `$Command`/`$Script`/`$Expression`/
    `$Code`, or an `Invoke-Expression`/`Invoke-Command`/`Start-Process` call, or a new action (which
    breaks the pinned `ValidateSet` string). A `Start-Process` in particular would move the work into
    a SECOND shell and destroy the single-process premise F-37/F-40 depend on.
  - **Edge:** read the pin NAMES, not only the exit code: the harness's own population includes
    every role playbook and script, so a green over a changed population is not this row's claim —
    the claim is the three `overlay-evidence:` pins. The harness is the ONE instrument that evaluates
    them (G-571).

- [ ] **F-49 [live] The FAIL-CLOSED gate REFUSES before any typing event exists — its induction lever is `-FocusWaitMs 0`.**
      A third process, with the overlay shown and the composer open, at the SAME composer point:
      `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Turn -X <cx> -Y <cy> -Text <NONCE> -FocusWaitMs 0`
      The lever is a shipped parameter (`overlay-evidence.ps1:251`) whose documented meaning is
      "0 disables the wait": `Wait-Foreground` returns `IntPtr.Zero` **before reading anything** when
      the bound is ≤ 0 (`:730-732`), so the receipt deterministically reads
      `FOREGROUND_AFTER_CLICK=none` and `Assert-DeliveryPreconditions` refuses on its FIRST arm
      (`:911-913`). Read base `spec/3389` @ `d2ae7a5`; every bare `:NNN[-NNN]` reference in this row
      is into that fixture, never into this file.
  - **Expected:** `FOREGROUND_AFTER_CLICK=none`; `REASON=foreground-not-target`; a `STATE=` line
    naming that no non-console foreground window was read and that NO typing event was sent;
    `RESULT=REFUSED`; **exit 2**; and the click itself still ran — `CLICK_SENT=<cx>,<cy>` plus
    `CLICK_EVENTS_SENT=2` (the shipped click plan is the two-event array at `:583-599`, and the click
    precedes the wait at `:1734-1745`). The block must contain **NO** `TYPED_EVENTS=`, `EXPECTED_TEXT=`,
    `WITHHOLD_DELIVERY=`, `DELIVERED_TEXT=` or `KEY_EVENTS_SENT=` line — the refusal exits inside
    `Write-Refusal` (`:460-466`) before the typing plan is even built (`:1812-1817`).
  - **Control (FAIL):** exit 3 (a refusal reported as a failed drive — exit 3 means "delivered but not
    observed" and must never describe a route that typed nothing), any typing or submit line
    (`TYPED_EVENTS=`/`EXPECTED_TEXT=`/`DELIVERED_TEXT=`/`KEY_EVENTS_SENT=`), or `RESULT=OK`. A
    `REASON=focus-not-on-target`/`focus-unreadable` also reddens this row: those are the gate's THIRD
    and FOURTH arms, so the lever did not drive the foreground arm the row claims — record the code
    the run actually printed and re-run rather than restating the expected code.
  - **Edge:** this row proves the **RECEIPT SHAPE of the refusal and the CODE ORDER** (the gate at
    `:1805` precedes the typing plan at `:1812-1817`); it does **NOT** claim an observation of the
    composer's emptiness — the run typed into nothing anywhere, so "the composer stayed empty" is not
    this row's reading and must not be reported as one. The keys printed ABOVE the gate
    (`CLICK_*`, `TOP_HWND`, `CHILD_HWND`, `CHILD_HWND_CLASS`, `FOCUS_*`, `KEYBOARD_FOCUS_*`) are
    present in this block by construction: none of them is the row's premise, and `F-36` is the row
    that reads them on an actual drive. Re-draw the composer point before this run like every other
    drive (the ~60 s auto-hide bound is unchanged).

---

## #3465 extension — the stacked overlay box, 80×80 avatar and reported seat

> **Spec #3465** re-derives the overlay geometry: avatar 80×80 1:1, box floor 96×96, ceiling 576×440,
> stacked `overlayContentBox` (reply above / avatar / composer below), reply-aware
> `overlayAvatarSeat({reply})`, required `avatarSeatX`/`avatarSeatY` on `companion_overlay_ready`, and
> a `window_origin` derived from the REPORTED seat on both the resize and retrack paths. Row ids
> **F-50…F-52 PROVISIONAL** at planning tip `4eaabe55` (G-549). Plan QA rows: Q-13…Q-17, Q-27.
> **Tree condition:** served `spec/3465` build at the tested tip (live rows); tested commit
> (structural).

- [ ] **F-50 [structural] The stacked overlay box/seat contract holds across TS and Rust (with the re-derived constants).**
      Read `replySurfaceLayout.ts` (`overlayContentBox` stacked formula, `overlayAvatarSeat` reply-aware
      signature, `COMPOSER_SIDES` includes/prefers `below`, `COMPOSER_FACING_OFFSET`),
      `overlaySurfaceReport.ts` (stacked box + sends required `avatarSeatX`/`avatarSeatY`),
      `companion_overlay.rs` (`SurfaceReport`, `companion_overlay_ready` required `avatar_seat_x`/
      `avatar_seat_y`, `window_origin` uses the REPORTED seat in `apply_surface_report` and
      `retrack_once`, `OVERLAY_FLOOR_SIZE (96,96)`, `OVERLAY_CEILING_SIZE (576,440)`,
      `OVERLAY_AVATAR_HEIGHT 80`); run the ST-2 pins
      (`replySurfaceLayout.composer.test.ts`, `replySurfaceLayout.overlayBox.test.ts`,
      `fredoAvatarSizes.test.ts`, `CompanionComposer.overlayBox.test.tsx`,
      `FredoCompanion.overlayReport.test.tsx`) and the Rust module
      (`powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,companion_overlay'`).
  - **Expected:** `overlayContentBox` follows the declared stacked formula (resting 96×96;
    composer-only 416×174 at resting 64; reply-only 256×238; reply+composer 416×316; max 416×440;
    ceiling 576×440 — record measured vs declared, ±8 padding variance noted per F-3);
    `overlayAvatarSeat` reply-aware (no reply → `(8,8)`; 240×120 reply → `(8,150)`); the host receives
    REQUIRED seat fields (an absent/optional seat is a schema fail) and derives the origin from the
    reported seat on BOTH the resize and retrack paths; host constants equal the re-derived values;
    every pin green with a non-zero executed count and the exit line quoted.
  - **FAIL if:** the host still derives a bottom-left seat (`boxHeight − avatarH − gutter`), a seat
    field is optional, a constant is the old 96×116 / 576×314 / 100, or a pin still asserts the old
    side-union / 80×100 shape.
- [ ] **F-51 [live] The avatar's screen point is fixed while the stacked box grows (arrival → composer → reply).**
      **Recipe (Q-17 round-2 re-cut — the exact committed generator + install steps):** this row runs on the
      installed-target fixture built and installed by `## The fixture` above — the committed generator
      `pnpm exec node .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs` (or
      `powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1`), the
      `qa3147-lazy-trace` entry of `behaviour-fixtures.expected.json`, `installed_app_install {archivePath}` →
      the per-webview `refreshInstalledApps()` (Settings → Third-party apps pane entry check — `Fredo Setup` retired by #3468 — or the launcher
      installed section) → `installed_app_open {appId}` → the `companion_binding_teleport` command binding —
      exactly `companion-teleport-binding/functional.md:357-408` (F-17 steps (1)–(6)) and
      `companion-overlay/functional.md:95-115`. The per-webview refresh step is mandatory: a host-only
      install leaves the submitting window's mirror empty.
      On the installed-target path (F-1 fixture) at an anchor: read the overlay origin
      (`hosting_screen_rect{hostingId:'companion-overlay'}`), the latest READY/RESIZED `width=`/`height=`
      + `avatar=` rect, and a native Capture at (i) arrival (resting), (ii) composer open, (iii) a
      reply displayed if reachable; repeat after one target Move.
  - **Expected:** the avatar's screen top-left (origin + `avatar=` × scale) equals target origin +
    anchor × scale (±2 px) at every state — it does NOT jump when the box grows (the host origin
    follows the reported seat); the reported box grows to the stacked size (record exact numbers and
    the ±8 variance); the Capture shows the reply ABOVE the avatar and the composer BELOW; the box
    clamps inside the work area.
  - **FAIL if:** the avatar jumps on the composer/reply open (origin computed from a stale seat), the
    box is the old side-union shape, or the capture shows the composer above/beside the avatar.
- [ ] **F-52 [structural] This suite's #3465 re-cut landed — no LIVE row asserts 80×100, 96×116, 416×222, 576×314, a 400 ms teleport, or `main` as a destination.**
      Re-run the searches over `.opencode/tests/companion-overlay` for those literals (`80 × 100`,
      `96 × 116`, `416 × 222`, `576 × 314`, `400`, `main`) and disposition every hit: a historical
      PASS record / re-cut quoted old text / a control sentence / an unrelated meaning; a planted
      occurrence control; record the completed count (ripgrep `grep` or `git grep`).
  - **Expected:** NO live row asserts a retired literal; the re-cuts landed in place (F-1/F-3/F-5/F-7/
    F-27/F-33 and R-5/R-6 in this suite). **FAIL if:** a surviving live claim asserts the old
    geometry/destination, or the search did not complete.

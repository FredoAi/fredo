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
>
> **Every Rust leg runs through `cargo-isolated.ps1 -Verb test`** — the app is UP during the round and
> holds the shared target dir's DLL, so a bare `cargo test` dies with `os error 32`.

## The fixture (identical for every row)

1. Install the generated fixture app through the shipped path and open it — exactly
   `companion-teleport-binding/functional.md` F-17 steps (1)–(5): generated fixture →
   `installed_app_install{archivePath}` → the product's own per-webview refresh (Settings → Fredo
   Setup, or the launcher's installed section) → `installed_app_open{appId}`. Step (4) is not
   polish: the installed registry is a MODULE-SCOPED PER-WEBVIEW snapshot, so a host-only install
   leaves the turn's grounding unpopulated and the turn refuses `unknownApp`.
2. Record `<id>`, the window label `installed-<id>`, the target's rect
   (`hosting_screen_rect{hostingId:'installed-<id>'}`, physical px) and the scale factor.
3. Every row states which entry point it drove (the launcher lever or the IPC channel) — the two are
   separate rows on purpose (F-1/F-2).

## AC-2 — the companion is drawn over the target

- [ ] **F-1 [live] The shipped IPC channel re-addresses the arrival onto the overlay.**
      From `main`: `invoke('companion_binding_teleport', {targetLabel:'installed-<id>', appId:'<id>',
      anchorX:120, anchorY:80})` (`applications/companion_binding/commands.rs:139-145`). Then read
      FOUR channels: `tauri_manage_window action="list"`; `invoke('hosting_screen_rect',
      {hostingId:'installed-<id>'})` and `{hostingId:'companion-overlay'}`;
      `tauri_webview_dom_snapshot(windowId="companion-overlay")`; and `.fredo-companion-avatar` in
      every window.
  - **Expected:** the overlay window `companion-overlay` exists; the AVATAR's screen top-left —
    read INSIDE the overlay as `.fredo-companion-avatar`'s `getBoundingClientRect()` plus
    `window.screenX/screenY`, × `devicePixelRatio` (the recipe `region-order/functional.md:323`
    uses) — equals the target's origin + (120, 80) × scale (±2 px); the avatar is present in the
    overlay and in NO other window; `invoke('companion_binding_get')` reads
    `{appId:'<id>', hostingId:'installed-<id>'}`.
  - **Edge (bind the AVATAR, not the window origin):** the window's origin is
    `avatarTopLeft − seat` (UI/UX §1: the seat is `(8, 8)` resting, `(8, 206)` composer-open), so a
    row asserting "the window origin IS the anchor" would redden a correct implementation. The
    avatar's position is the user-observable and is invariant under either reading — see
    `## Discussion` for the coordination point the UI/UX section raises against the Architect's §E.3(c).
  - **Control (FAIL):** on the pre-change tree no overlay exists — the rect read is `null` and the
    avatar sits in `main`. **The defect this row exists for:** a build that re-addresses with a
    window-targeted emit instead of the global one leaves the source window's LEAVE branch unrun
    (`FredoCompanion.tsx:154-171`) → two avatars during; a build that creates the overlay at a
    default position passes "an overlay exists" and reddens the origin check.
  - **Edge:** a `null` rect while the window IS listed is a FAILED DRIVE (wrong label), never a PASS.
  - **Chain (G-583):** user action = the command surface a built-in window may call; chain =
    `companion_binding_teleport` → `resolve_teleport` → binding recorded → global re-addressed
    `companion-teleport` → the overlay's membership branch → `teleport()` + `setIsInThisWindow(true)`.

- [ ] **F-2 [live] The ONE user-facing lever reaches the same arrival.**
      In `main`, engage the launcher, find `[data-testid="launcher-installed-app"][data-app-id="<id>"]`
      (`LauncherInstalledAppsSection.tsx:168`) and activate its **"send Fredo over this app"**
      control BY ACCESSIBLE NAME (text-bearing; never icon-only). Read F-1's four channels.
  - **Expected:** the same arrival F-1 asserts, reached from a user gesture.
  - **Control (FAIL):** a build that ships only the IPC channel leaves the row without the action —
    record THIS row FAIL; never substitute F-1's channel (that substitution is exactly the G-583
    failure this pair exists to prevent).
  - **Edge:** the installed-app row's own `aria-label` masks its subtree (`:175`), so the new control
    must be a SIBLING of that `<button>` with its own name — a nested `<button>` is invalid
    interactive nesting and puts two actions on one hit target.

- [ ] **F-3 [live] The overlay is anchored at the requested point and its WINDOW BOX follows the
      painted content.**
      Drive F-1 twice with different anchors — (120, 80), then (300, 220) — and read in TWO surface
      states (avatar only; composer open). Per reading: the avatar's screen top-left, the window's
      inner box (`window.innerWidth`/`innerHeight`), and the target's client rect.
  - **Expected:** each arrival's AVATAR top-left tracks ITS anchor (±2 px). The window's inner box
    equals the painted union + the 8 px gutter and sits INSIDE `[96 × 116, 576 × 314]` — the resting
    state reads ~96 × 116, the composer-open state ~416 × 314, and it is NEVER fixed at the
    576 × 314 ceiling.
  - **Control (FAIL):** a window fixed at the declared ceiling passes "drawn over the target" and
    reddens this row — and it blocks every click in that rectangle over the third-party app while
    Fredo merely sits there (UI/UX §1 refuses it by name). A window sized to the TARGET's rect is the
    other forbidden shape (it swallows clicks meant for the app, contradicting R-2.2). An overlay
    pinned to a fixed screen position ignores the anchor: the SECOND arrival reads the FIRST anchor.
  - **Edge:** record all three readings. A scale-factor mistake reads a constant offset proportional
    to the anchor; a seat/frame mistake a constant offset independent of it.

- [ ] **F-4 [live] Exactly ONE companion, before / during / after.**
      Count `.fredo-companion-avatar` in `main`, in the target and in the overlay at three instants:
      before the teleport, immediately after the overlay paints, and after the arrival settles.
  - **Expected:** 1 / 1 / 1 — the source window's companion LEAVES as the overlay's ARRIVES.
  - **Control (FAIL):** the window-targeted-emit defect reads 2 during, 1 after; a build that clears
    the source without delivering to the overlay reads 0 during, 1 after (the companion vanished).
  - **Edge:** the window list witnesses WHICH window hosts it; a second `main`-labelled window is a
    different defect (identity), not this one.

- [ ] **F-5 [live] A turn addressed to the overlay returns its reply ON the overlay.**
      In the overlay: focus `[data-testid="fredo-companion-composer-input"]` (focus step disclosed —
      G-482), type a short prompt, activate `[data-testid="fredo-companion-composer-submit"]`; wait
      for the SETTLED observable — `[data-testid="fredo-companion-surface"]` carrying reply text —
      then read `data-companion-grounded-app` and the turn's `companion.injection` span.
  - **Expected:** the reply renders on the OVERLAY's surface (and `main` shows none);
    `data-companion-grounded-app` = the installed app id; the span carries
    `boundHostingId='installed-<id>'` (read through the `telemetry-query` skill).
  - **Control (FAIL):** an overlay capability missing `allow-llm-chat-with-skills` or
    `allow-llm-chat-with-status` refuses the turn (a permission error and an empty surface) — the
    defect world for the plan's `## API Contracts §2` entries **5-6**. **`allow-llm-chat` is
    deliberately ABSENT (no production caller — the companion reaches only `llmChatWithStatus` and
    `llmChatWithSkills`), so its absence is the CORRECT world and must never be read as a defect.**
    A build that renders the reply in `main` leaves the overlay surface empty.
  - **Edge:** read the reply at its SETTLED value, never at the submit call (G-528). The span is this
    row's live-telemetry receipt; the developer's unit pin is corroboration, never a substitute.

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

- [ ] **F-7 [live] The built-in in-window path is unchanged and creates no overlay.**
      Teleport to `app-wireframe`, to `terminal` and to `main` with the shipped global event (as
      `companion-teleport-binding` F-1/F-12 drive it); read the window list, the avatar location and
      the binding.
  - **Expected:** the companion appears in the addressed window exactly as today;
    `tauri_manage_window list` shows NO `companion-overlay`; the event path records no binding (only
    the gesture emitters call `recordTeleportBinding`).
  - **Control (FAIL):** a build that re-addresses EVERY teleport instead of only `installed-*`
    creates an overlay for an `app-*` destination — the companion renders in the overlay and the app
    window stays empty.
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

- [ ] **F-11 [live] Restore from minimize re-reads live geometry.**
      Minimize the target with the harness
      (`powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Minimize
      -TitleMatch "<target title>"` — exit 0 and `AFTER_ICONIC=True`), then restore it
      (`-Action Restore` — exit 0 and `AFTER_ICONIC=False`). Read both rects and the transition lines
      after each step.
  - **Expected:** while the target is minimized the overlay is hidden (a minimized target is not
    frontmost); on restore it is re-shown at the RESTORED geometry — not a cached rect — and the
    transition lines carry the two reasons.
  - **Control (FAIL):** a build that re-shows at a stale rect reads the pre-minimize origin after a
    restore that changed it (drive: minimize → move → restore, and assert the NEW anchor).
  - **Edge:** the harness refuses on an absent/ambiguous subject (exit 2) — a REFUSAL is a failed
    drive, never a PASS; `RESULT=FAILED_DRIVE` (exit 3) is a failed drive too, never a product
    finding. Record the harness's `TARGET_HWND`, `TARGET_TITLE` and exit code.

- [ ] **F-12 [live] The overlay HIDES when the target is no longer frontmost.**
      With the state live, activate another window over the target (open `app-wireframe`, or the
      Settings window — a newly opened window takes OS focus). Read THREE channels: the
      `fredo::companion_overlay` transition line, a NATIVE screenshot of the overlay's rect, and the
      window list.
  - **Expected:** the overlay is NOT painted over the covering window (the native screenshot shows
    the covering window where the overlay was); the transition line reads a HIDE carrying its reason
    (target lost focus); the companion does not move elsewhere and is not dimmed in place.
  - **Control (FAIL):** the pre-change tree has no overlay; the DEFECT world is a build that never
    hides — the screenshot shows the avatar floating over the WRONG application.
  - **Edge:** a geometry read is NOT evidence of hiding (a hidden window keeps its rect — G-520).
    Bind the screenshot + the transition line, and record the window list's visibility field only as
    CORROBORATION (do not assume the list carries one).

- [ ] **F-13 [live] The overlay RESTORES when the target returns to the front.**
      Hide (F-12), MOVE the target while hidden, then bring the target back with the sanctioned focus
      substitution (one-shot `SetForegroundWindow` on its handle, disclosed — G-482). Read the same
      three channels.
  - **Expected:** the overlay is painted again at the target's LIVE geometry (the NEW avatar anchor,
    not the stale one); the transition line reads a SHOW/restore with its reason; and NO arrival
    motion plays — the window was HIDDEN, not unmounted, so it re-paints the state it was in
    (UI/UX state 7).
  - **Control (FAIL):** a build that never restores leaves the surface unpainted; a build that
    re-shows at a CACHED anchor reads the pre-hide position after the move-while-hidden (the
    discriminating reading); a build that re-MOUNTS the surface replays the teleport-in animation —
    the reading that distinguishes state 7 from state 2.
  - **Edge:** `tauri_manage_window action="focus"` needs `tauri-plugin-mcp-bridge` 0.13 and
    `Cargo.toml:125` pins `0.12`, so the OS-level substitution is the expected path; disclose it
    verbatim. If neither the action nor the substitution is available, record UNVERIFIED-by-method
    with the refusal text — never a FAIL of the product (G-482: a lost-focus symptom is an
    ENVIRONMENT finding first).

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
      In the overlay read `document.querySelectorAll('[data-testid^="launcher-"]').length`,
      `document.querySelector('#fredo-launcher-grid')`, `.fredo-companion-avatar`, and
      `window.__TAURI_INTERNALS__.metadata.currentWebview.label`.
  - **Expected:** zero launcher nodes, no grid, the companion mounted, label exactly
    `companion-overlay`, and a DOM snapshot with no `Home` tree.
  - **Control (FAIL):** pre-change `Router.tsx` has no `overlay` branch and falls through to
    `<Home />` (`Router.tsx:24-27`) — the overlay renders the LAUNCHER inside a small transparent
    always-on-top box. The label read is the second discriminator: the identity resolver must not be
    bypassed.
  - **Edge:** `<Toaster />` (`main.tsx:69`) is now gated on the overlay-identity predicate (ST-4 owns
    `main.tsx`), so assert it POSITIVELY: identify the Toaster's root node in `main` (where it IS
    mounted — read the shipped component's rendered node once), then assert that node is ABSENT in the
    overlay with no visible toast chrome, while every OTHER window still mounts it. The close is that
    the gate is identity-scoped, not a global removal. The GATED-MOUNT form is the implemented
    contract (ST-4 owns `main.tsx`); a build that instead keeps the mount present-but-inert is a
    DIVERGENCE to report to the Orchestrator (G-463), not a silent pass.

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
    unchanged; G-O8 the installed tier unchanged.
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

- [ ] **F-21 [structural + live] Nothing of Fredo's is injected into a third-party document.**
      **Structural:** an EMPTY diff over the named installed-tier sources —
      `git diff origin/main -- apps/tauri/src-tauri/src/applications/installed_apps/bootstrap.js
      apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs
      apps/tauri/src-tauri/capabilities/installed-app-commands.json
      apps/tauri/src-tauri/capabilities/app-commands.json` — plus G-O7/G-O8, plus a COMMAND CONTROL:
      the same command over a path this spec DOES touch
      (`apps/tauri/src-tauri/capabilities/overlay-commands.json`) prints a NON-empty reading.
      **Live:** with the overlay drawn, capture the installed window's region natively.
  - **Expected:** the diff is empty over exactly those four paths; the command control prints a
    non-empty diff (so the instrument can see a change); the installed window's region shows NO
    companion and NO Fredo chrome; the overlay is a SEPARATE window whose label is not `installed-*`.
  - **Control (FAIL):** any non-empty diff over those four paths reddens (G-374: an "unchanged" row
    is the confined-and-justified shape with an empty diff as the FAIL); a build that injects a
    script or a directive into the installed document also shows a companion INSIDE the third-party
    window.
  - **Edge:** the empty diff + command control is the CONSTRUCTION proof (G-544) — no second
    concurrent environment is needed or permitted. The instrument is a diff over NAMED paths, never a
    token grep (`installed-` legitimately appears on a correct tree — G-430).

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

- [ ] **F-24 [live] The overlay's teleport gesture is disabled, its denial leaves a trace, and its
      copy stops advertising it.**
      In the overlay, dispatch the teleport gesture the shipped emitters use (Ctrl+pointerdown +
      contextmenu, as the companion suite drives it); read `tauri_read_logs(source="console")` and
      the transition log. Then read the avatar's `title` attribute in the overlay AND in `main`.
  - **Expected:** no `companion-teleport` is emitted from the overlay (it holds no
    `core:event:allow-emit`); NO unhandled rejection appears; a log/surface line records the refusal;
    the overlay's `title` carries the shipped `Click to chat` and `Double-click to play
    Tic-Tac-Toe` clauses and NOT the `Ctrl+right-click to teleport` clause, while every other window
    keeps the teleport clause.
  - **Control (FAIL):** a build that leaves the gesture active produces a denied-emit rejection with
    NO trace — the silent-suppression shape G-584 forbids; a build that lets the emit succeed
    reddens the ACL (it would need `allow-emit`, which §2 asserts absent); a build that leaves the
    teleport clause in the overlay's `title` advertises a control that does not exist there (G-475:
    copy describes the effect in the surface it sits in).
  - **Edge:** the gesture is a POINTER path — dispatch programmatic PointerEvents rather than
    `tauri_webview_interact` (G-021/G-482).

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
      a transparent frame, not a redesigned one.**
      With the overlay resting over the target, read INSIDE the overlay:
      `getComputedStyle(document.body).backgroundColor`;
      `getComputedStyle(document.documentElement).getPropertyValue('--body-bg')`;
      `.fredo-companion-avatar`'s rect; with the composer open, its card radius, the textarea's
      font-size/line-height and the chips' type; in the reply state, the bubble's radius and text
      size; any `[data-testid^="launcher-"]` node or visible toast chrome;
      `window.innerWidth`/`innerHeight`.
  - **Expected:** body background `rgba(0, 0, 0, 0)` (transparent — the third-party app shows
    through) WHILE `--body-bg` is NON-EMPTY on `documentElement` (so `bg.surface` / `accent.border`
    still resolve inside the cards); the avatar box 80 × 100 at an 8 px gutter (resting window box
    ~96 × 116); composer card `md` radius with 13 px/18 px textarea and 11 px/16 px chips; bubble
    `14px` radius with 12 px text; no launcher node and no visible toast chrome; the window's own
    show/hide INSTANT (no frame animation).
  - **fails if:** the body paints `--body-bg` (an opaque rectangle covering the third-party app — the
    defect that passes every functional row in this file), or a card renders a default Chakra
    radius/shadow/font stack instead of the shipped values, or the resting box reads the
    576 × 314 ceiling, or the avatar renders at a size other than 80 × 100.
  - **Edge:** the body paint is set at FOUR sites in `ThemeProvider.tsx` (`:409`, `:428`, `:459`,
    `:520`) — read the COMPUTED value, never the source. The two halves are independent assertions
    and BOTH are required: a body left transparent because the theme failed to load is not the pin.

- [ ] **A11Y-FOCUS (F-28) [live]** — judged on the overlay's interactive chrome (composer textarea,
      Send, Close, Undo, the avatar's click affordance) under keyboard focus, in BOTH shipped theme
      presets. The row DEFINITION is single-sourced in `playbooks/qa-expert.md` ("Perceptual a11y
      rows") and is not restated here.
  - **Expected:** every focusable control shows a visible focus indicator in BOTH presets.
  - **Control (FAIL):** a control with no visible indicator in either preset; a build that drops the
    composer's focus ring because the surface is "floating".
  - **Edge:** the overlay's composer holds NO mic and NO region toggle (regression R-9) — do not
    judge controls that must not be there.

- [ ] **A11Y-REDUCED-MOTION (F-29) [live]** — judged on the overlay's arrival/leave and card motion
      under the `reduce` preference, read from the loaded CSSOM plus
      `matchMedia('(prefers-reduced-motion: reduce)').matches` (the live FLIP is undrivable — no
      media-emulation lever). Definition single-sourced in the playbook.
  - **Expected:** no `animation`/`transition` runs on the overlay's surface under the reduce rule, AND
    the owning sub-task carries the static/unit pin (the shipped `CompanionComposer.reducedMotion.test.ts`
    family is the precedent).
  - **Control (FAIL):** motion still running under reduce AND no owning pin — the shipped
    reduced-motion presentation switch is PRESERVED, so a build that ignores it reddens.
  - **Edge:** the window's own show/hide must be INSTANT regardless (UI/UX §1) — a window-frame
    animation reddens even outside the reduce case.

- [ ] **A11Y-TARGET-SIZE (F-30) [live]** — measured once on each rendered INTERACTIVE element in the
      overlay (Send, Close, Undo, the textarea, the avatar's click target), theme-independent.
      Definition single-sourced in the playbook.
  - **Expected:** every interactive control measures ≥ 24 × 24 CSS px.
  - **Control (FAIL):** an interactive control under 24 × 24 (e.g. a 20 × 20 chip). **And the
    inverse control that MUST NOT fail:** a decorative, non-interactive element at the same size (the
    avatar's icon glyph, a bubble glyph) is not a failure.
  - **Edge:** the composer is 400 px wide by design — measure the CONTROLS, not the card.

## The window must disappear WITH the surface (UI/UX state 6)

- [ ] **F-31 [live] The auto-hidden surface hides the WINDOW with it.**
      Set Settings → Companion → idle timeout to 5 s and READ IT BACK
      (`invoke('get_setting', {key:'Fredo_companion_idle_timeout'})`); leave the overlay untouched for
      the configured value + 15 s; read the transition line, a NATIVE screenshot of the overlay's box,
      and the window list.
  - **Expected:** the surface returns nothing AND the WINDOW is hidden (transition line `hide` with
    the auto-hidden reason; the native screenshot shows the third-party app where the avatar was).
  - **Control (FAIL):** a build where the surface returns `null` but the transparent window stays
    SHOWN paints nothing and still blocks every click in that rectangle over the app — the defect
    UI/UX state 6 names, and one that passes every other functional row because the surface LOOKS
    auto-hidden.
  - **Edge:** a geometry read is not evidence (a hidden window keeps its rect); this leg is
    teleport-agnostic, so it does not depend on F-12's focus lever.

## The overlay's suppressed surfaces (no emit, no out-of-scope controls)

- [ ] **F-32 [live] The overlay emits NO `companion-presence`, and its inability to emit leaves no
      unhandled rejection.**
      Install listeners FIRST, in `main` and in one other built-in window:
      `__TAURI__.event.listen('companion-presence', e => window.__qa3383.push(e.payload))` — record the
      installed listener count (a listener installed AFTER the drive sees nothing and reads as a false
      pass). Then drive four steps: arrival (F-1), hide (F-12's lever), show (F-13's lever), idle settle
      (F-31's configured timeout). Read both arrays and `tauri_read_logs(source="console")` after each.
  - **Expected:** ZERO payloads whose `from` is `companion-overlay`; NO unhandled rejection on any of
    the four steps; every OTHER window still broadcasts — its own `from` entries DO appear (the
    non-vacuity close: the suppression is identity-scoped, not global).
  - **Control (FAIL):** a build that grants `core:event:allow-emit` (or broadcasts presence from the
    overlay) produces a payload with `from='companion-overlay'`; a build that suppresses the broadcast
    GLOBALLY reddens the close (no other-window entries at all) — the two defects read differently,
    which is why the close is mandatory.
  - **Edge:** the architect adjudicated option (a) — the overlay does not emit. If a later PO amendment
    grants emit, this row is RE-CUT, never deleted (G-526).

- [ ] **F-33 [live] The overlay's composer renders NO region/screen-scope control and offers NO order
      Confirm — while a built-in window renders BOTH.**
      (i) In the overlay with the composer open, read `[data-testid="fredo-companion-composer-region"]`,
      `-region-badge`, `-region-clear`, and the `Hold Space to speak` copy. (ii) Drive an order-shaped
      flow through the shipped channel — `tauri_ipc_emit_event` →
      `llm-skill-call { skill:'order', arguments:{ action:'wireframe.element.fill', arguments:{} } }`
      (the FALLBACK-F booking, `order-loop/smoke.md:10-12`; listener `useOrderSkillDispatch.ts:680`) —
      and read `[data-testid="fredo-order-confirmation"]` / `-confirm`. (iii) NON-VACUITY close: repeat
      (i)+(ii) in a built-in window that hosts the companion.
  - **Expected:** in the overlay — no region toggle, no region badge/clear, no mic copy, no order
    confirmation and no Confirm. In the built-in window — the region toggle AND the order confirmation
    DO render, so the suppression is identity-scoped, not a global removal.
  - **Control (FAIL):** an overlay that renders the region toggle calls an ungranted command
    (`capture_screen_region`) — a refusal at click time; an overlay that renders Confirm offers an
    action it holds no grant to execute; a build that suppresses GLOBALLY reddens the close.
  - **Edge:** if the order dialog does not appear in the built-in CONTROL leg either, the DRIVE failed
    (record it as such) — never the product. The `llm-skill-call` emit is the shipped execution channel,
    not a test-only seam.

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

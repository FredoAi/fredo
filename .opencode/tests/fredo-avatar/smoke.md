# fredo-avatar — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the avatar surface. Live policy —
> capture + console-clean at each step. Serving checkout: the spec branch on a running Fredo desktop
> app (`com.fredo.app`), captures under `.opencode/tmp/3210/e2e/`.

- [ ] S-AV-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`.
- [ ] S-AV-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-AV-3: The avatar renders on the launcher seat — with the companion OFF, the launcher seat
      shows ONE `[data-avatar-render]` (**160 × 160 ±1**, `#3284` re-cut — the seat is 1:1; the 80 × 100
      box is the away overlay, `functional.md` F-AV-39) with a painted figure (capture
      `smoke-seat.jpeg`); no `<svg>` inside the avatar root; console clean.
- [ ] S-AV-4: The companion renders — toggle the companion ON (Settings → Companion): exactly one
      Fredo at the centre seat (`.fredo-companion-avatar`), `[data-avatar-render]` present at
      **160 × 160** (the HOME seat — S-AV-3's pair must agree), the wrapper
      `aria-label="Fredo companion -- <state>"` set (capture `smoke-companion.jpeg`).
  - **`#3284` re-cut (old text, quoted):** *"`[data-avatar-render]` present at 80×100"*. The centre/home
    seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`).
- [ ] S-AV-5: The character animates — single-click the companion: `data-avatar-clip` becomes
      `talk`/`joking` during the reply and returns to the resting clip afterwards (capture
      `smoke-talk.jpeg`); console clean.
- [ ] S-AV-6: The accent reaches the character — change the accent in Settings → Appearance →
      Accent Colors (`input[aria-label="Primary color"]`): `data-avatar-body-color` changes with no
      reload (capture `smoke-accent.jpeg`).
- [ ] S-AV-7: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80,
      filePath=".opencode/tmp/3210/e2e/smoke.jpeg")` succeeds.

> **#3284 extension — the seat is square.** The Home seat is 160 × 160 at 1:1 from the declared per-seat
> aspect; the away/floating overlay keeps 80 × 100. Live policy — a measured box + a capture.

- [ ] S-AV-8: The two seats render their OWN boxes — with the companion ON at the home seat, read
      `.fredo-companion-avatar` `offsetWidth`/`offsetHeight` = **160 / 160 ±1** and capture
      `smoke-seat-square.jpeg`; then Ctrl+right-click teleport (away overlay) and, BEFORE the 5 s
      auto-return, read the same node at **80 / 100 ±1** and capture `smoke-overlay-portrait.jpeg`. The
      seat's painted figure is unclipped at its frame edges and the overlay renders unclipped too
      (the `clientWidth || 1` degenerate-measure hazard, `avatarRenderer.ts:365-366`);
      `tauri_webview_screenshot` succeeds; console clean of
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.

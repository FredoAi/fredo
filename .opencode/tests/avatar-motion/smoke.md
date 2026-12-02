# avatar-motion — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the avatar motion surface.
> Live policy — capture + console-clean at each step. Serving checkout: the spec branch on a running
> Fredo desktop app (`com.fredo.app`), captures under `.opencode/tmp/3283/e2e/`.

- [ ] S-AM-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`.
- [ ] S-AM-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no
      `Error:`/`Uncaught`/`Maximum update depth exceeded`.
- [ ] S-AM-3: The probe is present in the shipped bundle — `window.__fredoAvatarMotionProbe` is an object
      with `capacity === 600` and `count() > 0` on a live avatar (a `1`-sample read proves recording is on
      with no arm step). A `nil`/`undefined` global is a BLOCKING finding, not a smoke nit.
- [ ] S-AM-4: One animator on the live path — with the companion at rest and `data-avatar-render="live"`,
      the wrapper carries `data-avatar-anim="renderer"` and computed `animationName === 'none'`;
      `data-avatar-render`/`data-avatar-clip`/`data-avatar-motion` are all present on the inner root.
      Capture `smoke-one-animator`.
- [ ] S-AM-5: A state change looks continuous — single-click the companion: the character moves with no
      poster flash and no visible cut (capture `smoke-joke-transition`), then returns to the resting clip.
- [ ] S-AM-6: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80,
      filePath=".opencode/tmp/3283/e2e/smoke.jpeg")` succeeds.

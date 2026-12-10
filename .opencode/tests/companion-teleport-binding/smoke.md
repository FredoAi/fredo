# companion-teleport-binding — smoke

> Standard boilerplate (`.opencode/tests/README.md` §Smoke boilerplate) adapted to this feature's
> surface: the composer's bound-scope badge and the reply surface's grounded-app receipt, plus the
> windows a teleport can address. Run these FIRST in any round touching the companion binding, the
> window identity or the composer.

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` on `main` returns a
      non-empty `<body>`.
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded` in `main` AND in every app window opened for the round.
- [ ] **S-3: Feature surface reachable** — open the composer in the window hosting Fredo; the target chip
      (`data-testid="fredo-companion-composer-target"`) renders `for <App>` or
      `No app in front of Fredo`, and the context row renders at 24 px.
- [ ] **S-4: Telemetry Settings accessible** — gear/nav opens the settings dialog with sections visible;
      **Settings → Companion → idle timeout** is readable and settable to `5` (the auto-return lever this
      suite's live rows depend on). Read the persisted value BACK —
      `await window.__TAURI_INTERNALS__.invoke('get_setting', { key: 'Fredo_companion_idle_timeout' })`
      → `5` (F-7(a) derives its wait from this number, never from an assumed default).
- [ ] **S-5: Screenshot captured** —
      `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")`
      succeeds.
- [ ] **S-6: The binding surface is inert when unbound** — with no binding, the badge
      (`data-testid="fredo-companion-composer-bound"`) is ABSENT from the tree, `data-companion-bound-hosting`
      is an absent key, and the composer card's height equals the pre-change geometry (nothing claimed).
- [ ] **S-7: Two windows, two identities** — open `app-wireframe` and read its host label
      (`window.__TAURI_INTERNALS__.metadata.currentWebview.label`); it is NOT `main`.

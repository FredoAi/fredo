# companion-teleport-binding — smoke

> Standard boilerplate (`.opencode/tests/README.md` §Smoke boilerplate) adapted to this feature's
> surface: the host binding record, the clean away composer and the reply surface's grounded-app
> receipt, plus the ALLOWED teleport windows (a home/`main` request is inert/refused — #3465, it is
> not a destination). Run these FIRST in any round touching the companion binding, the window
> identity or the composer.

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` on `main` returns a
      non-empty `<body>`.
- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:` /
      `Uncaught` / `Maximum update depth exceeded` in `main` AND in every app window opened for the round.
- [ ] **S-3: Feature surface reachable (#3465 re-cut)** — open the composer in the window hosting
      Fredo; it is the CLEAN input surface — textarea (`fredo-companion-composer-input`), Send
      (`…-submit`), Close (`…-dismiss`) and the conditional order ticker — and NONE of the retired
      context-row controls (`…-target`, `…-bound`, `…-region`, `…-region-badge`, `…-region-clear`)
      renders in the composer subtree.
- [ ] **S-4: Telemetry Settings accessible** — gear/nav opens the settings dialog with sections visible;
      **Settings → Companion → idle timeout** is readable and settable to `5` (the auto-return lever this
      suite's live rows depend on). Read the persisted value BACK —
      `await window.__TAURI_INTERNALS__.invoke('get_setting', { key: 'Fredo_companion_idle_timeout' })`
      → `5` (F-7(a) derives its wait from this number, never from an assumed default).
- [ ] **S-5: Screenshot captured** —
      `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")`
      succeeds.
- [ ] **S-6: The binding surface is inert when unbound (#3465 re-cut)** — with no binding, the
      composer renders NO bound badge, target chip or region control (the badge and its
      `data-companion-bound-hosting` hook are retired by #3465), `companion_binding_get` reads
      `{binding:null}`, and the clean composer card's resting `data-composer-box` is `400x64`
      (nothing claimed; no context row).
- [ ] **S-7: Two windows, two identities** — open `app-wireframe` and read its host label
      (`window.__TAURI_INTERNALS__.metadata.currentWebview.label`); it is NOT `main`.

## #3465 extension — apps-only teleport + clean away composer quick paths

> Quick paths for Spec #3465. Full matrix: `functional.md` F-28…F-36 / `regression.md` R-18…R-22;
> plan QA Plan rows Q-1…Q-9, Q-27. Row ids **S-8…S-12 PROVISIONAL** at planning tip `4eaabe55`
> (G-549). **Verification policy: live.**

- [ ] **S-8: Home is not a teleport destination.** With Fredo at home in `main`, pre-install a
      `companion-teleport` listener in `main`, Ctrl+right-click in `main`, then emit
      `companion-teleport {toWindow:'main', x:120, y:80}`; wait ~1.2 s. **Expected:** the listener
      array stays EMPTY, Fredo stays at the home seat with no away mount/overlay, and
      `companion_binding_get` is unchanged (`{binding:null}`); console clean.
- [ ] **S-9: An allowed app destination still teleports and binds.** Open `app-wireframe`; Ctrl+right-click
      inside it. **Expected:** Fredo arrives in `app-wireframe`; `companion_binding_get` reads
      `{binding:{appId:'wireframe', hostingId:'app-wireframe'}}`; one Fredo globally; console clean.
- [ ] **S-10: The teleported composer is clean.** With Fredo away in `app-wireframe`, open the
      composer; read the root's `data-testid` set and text. **Expected:** the composer renders the
      textarea + Send + Close (and ticker when an order is in flight) only; NO `for <App>`/`bound to
      <App>`/`Point at an area` control or text, no `data-region-*` hooks; `data-composer-box="400x64"`
      at rest; screenshot succeeds; console clean.
- [ ] **S-11: Stacked layout + matching avatar ratio.** In the away view with a reply displayed and
      the composer open, read the rects of `.fredo-companion-avatar`, `[data-testid="fredo-reply-surface"]`
      and the composer in one `execute_js` task; read the home avatar rect in `main`. **Expected:**
      reply above the avatar, composer below (`data-composer-placement="below"`, clearance ≥ 14), no
      overlap with the avatar's resting rect; the away avatar is 80×80 and the home avatar 160×160
      (equal 1.0 ratios); screenshot succeeds.
- [ ] **S-12: Slower teleport + reduced motion rule present.** Drive an allowed teleport and read
      `ANIM_DURATION` / `TELEPORT_OUT_MS` / `TELEPORT_IN_MS` from source + the loaded CSSOM reduce
      block. **Expected:** both 800 ms; the CSS teleport rules and the `@media (prefers-reduced-motion:
      reduce)` fades read `800ms`; the +50 ms settle gap is preserved; a mid-flight screenshot shows
      the in-flight frame.

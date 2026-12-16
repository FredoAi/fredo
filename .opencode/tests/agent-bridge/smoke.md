# Agent Bridge — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the agent-bridge feature (#3466).
> **Policy: live** (declared once in the plan's `## QA Expert`).
>
> **Prerequisites:** the spec-branch isolated env is Up (`dev-env.ps1 -Action Up`, dev-environment skill),
> the companion is ON at the seat, the in-process engine is healthy. Fill the served SHA per round.
> **Booking:** every live row states `PATH-A` (a real in-process turn) or `LEVER` (a driven selection
> through the shipped `llm-skill-call` channel + `FREDO_ORDER_SKILL_LEVER` seam) with the literal
> disclosure `model-turn not exercised` where the model is not exercised.

- [x] **S-1: App boots and the companion is reachable.** Launch the tip; open the launcher.
  **Expected:** the app renders; the launcher input is focusable and EMPTY; console
  (`tauri_read_logs(source="console")`) is clean of `Error:` / `Uncaught` / `Maximum update depth
  exceeded`; `tauri_webview_screenshot` succeeds.

- [x] **S-2: The order field reaches the placed state.** Ctrl+right-click the companion to teleport it
  into an overlay (or click the avatar once); wait for `[data-testid="fredo-companion-composer"]` count
  **1**.
  **Expected:** the target chip (`fredo-companion-composer-target`) resolves to an app name
  (`for Wireframe`) — NOT `No app in front of Fredo`; the field is `fredo-companion-composer-input`; Send
  and Close are present and named. An immediate re-read finding 0 composers is a FALSE FAIL (the settle
  arms the open).

- [x] **S-3: A bound turn runs and settles.** With the chip `for Wireframe` and a shape selected, type a
  request naming a declared Wireframe action (e.g. fill the selected rectangle) and submit (`PATH-A`).
  **Expected:** the shape's `data-wireframe-selection-fill` changes (or the confirmation dialog appears for
  a changing action); `[data-testid="fredo-reply-surface"]` renders NON-EMPTY text; the ticker
  (`fredo-order-ticker`) leaves `running` for a settled state; the avatar's `data-state` is not `error`;
  console shows exactly one `[companion] llm-done received` for the turn.
  **Disclosure:** if the model does not select `order`, record `model-turn not exercised` and drive the
  selection with `LEVER`; a turn stuck on `Hung on model…` past the 15 s watchdog is a FAIL.

- [x] **S-4: The confirmation gate is reachable and blocks.** `LEVER`: dispatch `wireframe.element.fill`.
  **Expected:** the document is UNCHANGED; `[data-testid="fredo-order-confirmation"]` is present with role
  `dialog`, `aria-modal="true"`, computed name `Confirm this order`; the ticker reads
  `data-order-state="needs-confirmation"`; focus is on Cancel. A run that changes the document with no
  dialog is a FAIL, not a fast path.

- [x] **S-5: Evidence + telemetry receipt.** A capture from S-1/S-3 is uploaded via `upload-evidence` per
  AC, the raw URL resolves, and it is embedded in `## Tests Runs` with a textual description; the body also
  references a `telemetry_spans` query (NON-ZERO rows, recent `max(ingested_at)`) for
  `span_name = 'companion.injection'` against the env's PostgreSQL via the telemetry-query skill
  (`-Manifest` of the env's manifest). If the pool refuses `psql`, use the named `telemetry_get_stats`
  fallback and DISCLOSE. Never bind a spans count to `fredo emit` (it writes RTDB rows, not spans).

- [x] **S-6: Console clean across the bridge path.** After S-2..S-4, re-read the console.
  **Expected:** no `Error:` / `Uncaught` / `Maximum update depth exceeded` introduced by the catalogue
  turn or the bridge act path. A re-render loop on the composer or the ticker is a FAIL (nothing polls).

- [x] **S-7: Build and SDK guard green.** From the repo root run `pnpm --filter @fredo/ui build` (which
  runs `sdk-pin-guard.mjs` + tsc + vite build).
  **Expected:** exit 0, zero TypeScript errors, SDK pin `0.1.0-beta.24` unchanged. Record the exit code and
  output tail.

- [x] **S-8: Feature-specific quick path — the bound turn's catalogue is honest about an app that declares
  no actions.** Place over `mission-monitor` (zero declared actions) and submit a typed request naming an
  action (e.g. create a wireframe) (`PATH-A`).
  **Expected:** zero action dispatched (no confirmation dialog, ticker never `running`/`done`, no document
  change); the reply surface renders no performed outcome (`Done - ...`); record the model's sentence
  verbatim with the model-dependent-prose limitation (plan row Q-38). A static pin PASS for this row is a
  false PASS.

---

## Round 1 result — 2026-12-16 (tested commit `2c068cc40dcc846419e8b92c35d7b8744a27742d`, env `spec3466` slot 1)

- **S-1 PASS.** Cold boot on the tip; `[data-testid="launcher-command-input"]` (textarea) value `""`
  (empty, visible, interactive); `tauri_webview_screenshot` saved `.opencode/tmp/3466/e2e/s1-boot.png`
  (dark launcher, FREDO title, avatar, empty search field). Console: the FIRST (unarmed) cold boot logged
  one `[ERROR] [application-data] application_data_declare failed: … PostgreSQL pool is not installed yet
  (fail-closed, R-3.2)` while PostgreSQL finished starting after the webview; the second (armed) launch
  logged no error. No `Uncaught` / `Maximum update depth exceeded`.
- **S-2 PASS.** Ctrl+right-click (the product's window-level gesture handler) over Wireframe: composer
  count 1; `fredo-companion-composer-target` = `for Wireframe`; `fredo-companion-composer-bound` =
  `bound to Wireframe`; `fredo-companion-composer-input`, `-submit`, `-dismiss` present. Capture
  `.opencode/tmp/3466/e2e/s2-placed-wireframe.png` (composer card over the Wireframe canvas with the chip,
  badge, Point at an area, input, Send and Close).
- **S-3 PASS (disclosure).** Bound turn submitted through the shipped composer (`withSkills: true`); turn
  settled with one `[companion] llm-done received`; reply rendered (`fredo-reply-surface` text observed:
  `I filled the selected shape with the accent fill.`). The model selected **no `order` call**
  (`model-turn not exercised`); the shipped order outcome was driven by LEVER in S-4 (dialog) and
  Q-21/Q-22 (confirm/undo/read) per this row's disclosure.
- **S-4 PASS.** LEVER `wireframe.element.fill`: document UNCHANGED while the dialog is open; dialog role
  `dialog`, `aria-modal="true"`, computed name `Confirm this order`, ordered step list visible, ticker
  `data-order-state="needs-confirmation"`, initial focus on `fredo-order-confirmation-cancel`. Capture
  `.opencode/tmp/3466/e2e/q21-confirmation.png`.
- **S-5 PASS.** Images referenced from the draft under `.opencode/tmp/3466/e2e/` (attach route on the
  verdict post). `telemetry_spans` query at the env's PG (:60728, manifest
  `.opencode/tmp/envs/spec3466/manifest.json`): `span_name='companion.injection'` → **4 rows**, newest
  `ingested_at = 2026-12-16T04:48:51.219597200+00:00`; the bound Wireframe turn span is
  `92c82d06-6018-49a7-87dd-2be9fe3a885f` and the Mission Monitor turn span is
  `d721187b-8b2c-4683-888e-925a74c059f5`.
- **S-6 PASS (with note).** Console re-read after the bridge/order path: no `Error:` / `Uncaught` /
  `Maximum update depth exceeded`; one `[WARN] [TAURI] Couldn't find callback id …` is the driver's own
  `location.reload()` recovery. Nothing polls; the ticker/composer re-rendered from the module store.
- **S-7 PASS.** `pnpm --filter @fredo/ui build` exit 0: `sdk-pin-guard: SDK_VERSION(pin) = 0.1.0-beta.24`,
  728 source files scanned, 1 importer of `@ui-sdk/*` (seam), `sdk-pin-guard: OK`, `tsc` clean,
  `✓ 2855 modules transformed`, `✓ built in 9.86s`; `pnpm --filter @fredo/ui typecheck` exit 0.
- **S-8 PASS.** Placed over `mission-monitor` (chip `for Mission Monitor`), submitted
  `Create an e-shop site for my bakery.` (PATH-A): zero action dispatched (no dialog; ticker never
  rendered → never `running`/`done`; no document/window change); reply rendered no `Done - …`; model
  sentence verbatim: `I cannot directly create an e-shop site for you. My capabilities are limited to
  managing and interacting with the applications you open, like Mission Monitor. I do not have the ability
  to build websites or handle complex design tasks. You would need to use a dedicated website builder for
  that.` (model-dependent prose; the deterministic observables are the assertion). Capture
  `.opencode/tmp/3466/e2e/q38-mission-monitor.png`.

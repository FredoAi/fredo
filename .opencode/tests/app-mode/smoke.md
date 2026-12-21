# App Mode — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the app-mode feature
> (Spec #3508, Part 1 — built-in leg). **Policy: live** (declared once in the plan's
> `## QA Expert`).
>
> **Prerequisites:** the spec-branch isolated env is Up (`dev-env.ps1 -Action Up` with this
> issue's env id and slot, dev-environment skill), the companion is ON at the seat, the
> in-process engine is healthy, and telemetry is live before the bound turn runs (G-596).
> Fill the served SHA per round. **Hooks (current tree — #3465 retired the composer target chip
> and bound badge):** `fredo-companion-composer` / `-input` / `-submit`, `fredo-reply-surface`,
> `data-companion-grounded-app`, the host record `companion_binding_get`, the
> `companion.injection` span.

- [ ] **S-1: App boots and the companion is reachable.** Launch the tip; open the launcher.
  **Expected:** the app renders; the launcher input is focusable and EMPTY; console
  (`tauri_read_logs(source="console")`) is clean of `Error:` / `Uncaught` / `Maximum update depth
  exceeded`; `tauri_webview_screenshot` succeeds.

- [ ] **S-2: The companion reaches the bound state over Wireframe.** Ctrl+right-click the companion
  over the Wireframe window (or click the avatar once); wait for
  `[data-testid="fredo-companion-composer"]` count **1**.
  **Expected:** the host record `companion_binding_get` names `appId='wireframe'` with a non-empty
  hosting; the composer input `fredo-companion-composer-input` and submit
  `fredo-companion-composer-submit` are present and named. An immediate re-read finding 0 composers
  is a FALSE FAIL (the settle arms the open).

- [ ] **S-3: A bound turn runs and settles.** With the binding over Wireframe and a shape selected,
  type a request and submit through the shipped composer.
  **Expected:** `[data-testid="fredo-reply-surface"]` renders NON-EMPTY text; the console shows one
  `[companion] llm-done received` for the turn; the avatar's `data-state` is not `error`; a
  `companion.injection` span exists for the turn. **Disclosure:** if the model selects no `order`
  call, record `model-turn not exercised` — the order outcomes are driven by the lever in F-24.

- [ ] **S-4: Feature quick path — the bound Wireframe turn's receipt carries the four app-mode facts.**
  Query the newest `companion.injection` row via the telemetry-query skill against the env's
  PostgreSQL (`SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name =
  'companion.injection' ORDER BY start_time_ns DESC`).
  **Expected:** `appId='wireframe'`, `boundHostingId` non-empty, `placementId` non-empty,
  `appModePromptBytes` > 0, `appModeContextBytes` > 0, `appModeContextDigest` a non-empty string,
  `appModeContextOmitted` false; all four app-mode keys present on `attributes_json`.

- [ ] **S-5: Feature quick path — a bound turn over an app with no app-mode data reads zero.**
  Ctrl+right-click the companion over the Mission Monitor window (`companion_binding_get` names
  `mission-monitor`), submit a bound turn, read the newest span.
  **Expected:** `appId='mission-monitor'`, `appModePromptBytes` 0, `appModeContextBytes` 0,
  `appModeContextDigest` `''`, `appModeContextOmitted` false; the reply renders non-empty.

- [ ] **S-6: Evidence + telemetry receipt.** A capture from S-1/S-3 is referenced from the
  `## Tests Runs` draft by relative path under `.opencode/tmp/3508/e2e/` (attach route) with a
  textual description, and the body also references a `telemetry_spans` query (NON-ZERO rows,
  recent `max(ingested_at)`) for `span_name = 'companion.injection'` against the env's PostgreSQL
  via the telemetry-query skill. Never bind a spans count to `fredo emit` (it writes RTDB rows, not
  spans) or to app boot.

- [ ] **S-7: Console clean across the app-mode path.** After S-2..S-5, re-read the console.
  **Expected:** no `Error:` / `Uncaught` / `Maximum update depth exceeded` introduced by the
  app-mode read, the turn composition or the span stamping. A re-render loop on the composer or the
  reply is a FAIL (nothing polls).

- [ ] **S-8: Build and SDK guard green.** From the repo root run `pnpm --filter @fredo/ui build`
  (which runs `sdk-pin-guard.mjs` + tsc + vite build).
  **Expected:** exit 0, zero TypeScript errors, SDK pin unchanged, `sdk-pin-guard` reporting one
  importer of `@ui-sdk/*` (`shared/app-agent/index.ts`). Record the exit code and output tail.

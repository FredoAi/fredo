# App Mode — Smoke

> Standardized boilerplate (`.opencode/tests/README.md`) adapted to the app-mode feature
> (Spec #3508, Part 1 — built-in leg). **Policy: live** (declared once in the plan's
> `## QA Expert`). **Spec #3572 (Part 2 — third-party leg)** adds S-9 and S-10 below (the
> third-party app-mode fixture quick path and its no-app-mode control); S-1..S-8 stay the
> built-in smoke.
>
> **Prerequisites:** the spec-branch isolated env is Up (`dev-env.ps1 -Action Up` with this
> issue's env id and slot, dev-environment skill), the companion is ON at the seat, the
> in-process engine is healthy, and telemetry is live before the bound turn runs (G-596).
> Fill the served SHA per round. **Hooks (current tree — #3465 retired the composer target chip
> and bound badge):** `fredo-companion-composer` / `-input` / `-submit`, `fredo-reply-surface`,
> `data-companion-grounded-app`, the host record `companion_binding_get`, the
> `companion.injection` span.

- [x] **S-1: App boots and the companion is reachable.** Launch the tip; open the launcher.
  **Expected:** the app renders; the launcher input is focusable and EMPTY; console
  (`tauri_read_logs(source="console")`) is clean of `Error:` / `Uncaught` / `Maximum update depth
  exceeded`; `tauri_webview_screenshot` succeeds.

- [x] **S-2: The companion reaches the bound state over Wireframe.** Ctrl+right-click the companion
  over the Wireframe window (or click the avatar once); wait for
  `[data-testid="fredo-companion-composer"]` count **1**.
  **Expected:** the host record `companion_binding_get` names `appId='wireframe'` with a non-empty
  hosting; the composer input `fredo-companion-composer-input` and submit
  `fredo-companion-composer-submit` are present and named. An immediate re-read finding 0 composers
  is a FALSE FAIL (the settle arms the open).

- [x] **S-3: A bound turn runs and settles.** With the binding over Wireframe and a shape selected,
  type a request and submit through the shipped composer.
  **Expected:** `[data-testid="fredo-reply-surface"]` renders NON-EMPTY text; the console shows one
  `[companion] llm-done received` for the turn; the avatar's `data-state` is not `error`; a
  `companion.injection` span exists for the turn. **Disclosure:** if the model selects no `order`
  call, record `model-turn not exercised` — the order outcomes are driven by the lever in F-24.

- [x] **S-4: Feature quick path — the bound Wireframe turn's receipt carries the four app-mode facts.**
  Query the newest `companion.injection` row via the telemetry-query skill against the env's
  PostgreSQL (`SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name =
  'companion.injection' ORDER BY start_time_ns DESC`).
  **Expected:** `appId='wireframe'`, `boundHostingId` non-empty, `placementId` non-empty,
  `appModePromptBytes` > 0, `appModeContextBytes` > 0, `appModeContextDigest` a non-empty string,
  `appModeContextOmitted` false; all four app-mode keys present on `attributes_json`.

- [x] **S-5: Feature quick path — a bound turn over an app with no app-mode data reads zero.**
  Ctrl+right-click the companion over the Mission Monitor window (`companion_binding_get` names
  `mission-monitor`), submit a bound turn, read the newest span.
  **Expected:** `appId='mission-monitor'`, `appModePromptBytes` 0, `appModeContextBytes` 0,
  `appModeContextDigest` `''`, `appModeContextOmitted` false; the reply renders non-empty.

- [x] **S-6: Evidence + telemetry receipt.** A capture from S-1/S-3 is referenced from the
  `## Tests Runs` draft by relative path under `.opencode/tmp/3508/e2e/` (attach route) with a
  textual description, and the body also references a `telemetry_spans` query (NON-ZERO rows,
  recent `max(ingested_at)`) for `span_name = 'companion.injection'` against the env's PostgreSQL
  via the telemetry-query skill. Never bind a spans count to `fredo emit` (it writes RTDB rows, not
  spans) or to app boot.

- [x] **S-7: Console clean across the app-mode path.** After S-2..S-5, re-read the console.
  **Expected:** no `Error:` / `Uncaught` / `Maximum update depth exceeded` introduced by the
  app-mode read, the turn composition or the span stamping. A re-render loop on the composer or the
  reply is a FAIL (nothing polls).

- [x] **S-8: Build and SDK guard green.** From the repo root run `pnpm --filter @fredo/ui build`
  (which runs `sdk-pin-guard.mjs` + tsc + vite build).
  **Expected:** exit 0, zero TypeScript errors, SDK pin unchanged, `sdk-pin-guard` reporting one
  importer of `@ui-sdk/*` (`shared/app-agent/index.ts`). Record the exit code and output tail.

- [ ] **S-9: Feature quick path — a third-party installed app's app-mode data reaches a bound turn.** Build the fixture (`node .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs --out .opencode/tmp/3572/fixtures/packages`), install `qa3572-app-mode-1.0.0.zip` (`installed_app_install { archivePath, acknowledgement: "third-party-insecure-v1" }`), open it (`installed_app_open { appId: "qa3572-app-mode", acknowledge: true }`), teleport the companion into `installed-qa3572-app-mode` (`launcher-installed-app-send-over` in `main`), settle the population read, submit a bound turn (a prompt naming no app), read the newest `companion.injection` span via the telemetry-query skill and the host-window a11y tree via `window-a11y.ps1 -TitleLike "QA3572"`.
  **Expected:** `appId='qa3572-app-mode'`, `boundHostingId='installed-qa3572-app-mode'`, `appModePromptBytes` equal to the generator's printed prompt byte count (> 0), `appModeContextBytes` > 0, `appModeContextDigest` non-empty, `appModeContextOmitted` false; the reply surface is non-empty; the fixture mirror reads `QA3572-READS n=<k> value=read-<k>`; `orderSurfaceScope='host'` with `orderActionCount=1` (the fixture's declared `appmode.mark`).

- [ ] **S-10: Feature quick path — control: a third-party installed app with no app-mode provider reads zero app mode.** Build `qa3564-relay` (`node .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs --out .opencode/tmp/3572/fixtures/packages`), install + open it, teleport the companion into `installed-qa3564-relay`, submit a bound turn, read the newest span.
  **Expected:** `appId='qa3564-relay'`, `appModePromptBytes` 0, `appModeContextBytes` 0, `appModeContextDigest` `''`, `appModeContextOmitted` false; the turn settles (reply non-empty, no `Error:`/`Uncaught`); `orderSurfaceScope='host'`, `orderActionCount=1` (its registered `relay.mark`), `orderSurfaceDigest` non-empty.

---

## Tester run — round 1 (2026-12-21, tested commit fad8aee, env 3508)

| Case | Result | Evidence |
|---|---|---|
| S-1 | PASS | `main` window on `http://localhost:16040/` (`tauri_manage_window list`); launcher `[data-testid="launcher-command-input"]` present and empty (`value: ""`); `tauri_read_logs(source="console")` error filter empty in `main`, `app-wireframe`, `app-mission-monitor`; `tauri_webview_screenshot` saved the AC images (`e2e/ac1-wireframe-bound-turn.png`, `e2e/ac3-order-confirmation.png`, `e2e/ac5-mission-monitor-bound-turn.png`). |
| S-2 | PASS | Ctrl+right-click gesture in `app-wireframe` → `companion_binding_get` = `{"binding":{"appId":"wireframe","hostingId":"app-wireframe"}}`; `[data-testid="fredo-companion-composer"]` count 1; `-input` (TEXTAREA) and `-submit` ("Send instruction") present. |
| S-3 | PASS | Bound turn "What is on the canvas right now?" → reply surface non-empty (146 chars), `[companion] llm-done received`, avatar `data-state="idle"`, `data-companion-grounded-app="wireframe"`, `companion.injection` span `fb466979-…` written. Model selected no `order` call — `model-turn not exercised`; order outcomes driven by the lever in F-24. |
| S-4 | PASS | Newest `companion.injection` span (telemetry-query, `-Manifest .opencode/tmp/envs/3508/manifest.json`): `appId='wireframe'`, `boundHostingId='app-wireframe'`, `placementId='b0b53e98-…'`, `appModePromptBytes=363`, `appModeContextBytes=345`, `appModeContextDigest='13c40e59f29832'`, `appModeContextOmitted=false`; all four keys present. |
| S-5 | PASS | Bound turn over Mission Monitor (span `28ae7394-…`, boot 2 `a1cc00f8-…`): `appId='mission-monitor'`, 0 / 0 / `''` / false; reply non-empty (263 chars). |
| S-6 | PASS | The `## Tests Runs` draft references `e2e/ac1-wireframe-bound-turn.png`, `e2e/ac3-order-confirmation.png`, `e2e/ac5-mission-monitor-bound-turn.png` (relative, under the draft's directory) with textual descriptions, and carries the `telemetry_spans` query results for `span_name = 'companion.injection'`. |
| S-7 | PASS | Error-level console filter (`Error|Uncaught|Maximum update depth`) empty in all three windows after the app-mode path; no re-render loop observed. |
| S-8 | PASS | `pnpm --filter @fredo/ui build` exit 0: `sdk-pin-guard: scanned 770 source file(s) under apps/ui/src; 1 importer(s) of @ui-sdk/* (seam: 1, other: 0)`, tsc clean, vite build succeeded. |

*Authored by Tester (round 1)*

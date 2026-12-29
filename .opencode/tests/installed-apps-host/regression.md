# installed-apps-host — Regression Baseline

> The "must not change" baseline for **#3502** (a third-party app opens as a Fredo app with the
> companion usable in it). Run on every testing phase that touches the installed-apps host window,
> the installed-tier capability boundary, or the companion hosting surface. Every row below asserts
> a BEHAVIOUR (or a committed guard pin's outcome), never a byte comparison for its own sake (G-585).

## Invariants

- [ ] **R-1 — Built-in apps and their companion experience are unchanged (AC2).** Open the companion
  in `main`, teleport it to an `app-<id>` window and to `terminal`; avatar, speech bubbles, composer,
  the home seat and the away state behave as before; the `voiceUsable` hold-to-talk promise and the
  order-confirmation control render in built-in windows exactly as before; the `?view=app` route
  still renders `StandaloneAppWindow` and the `app-<id>` window still loads
  `index.html?view=app&id=<appId>`. FAIL if any built-in path differs, a host-window gate is true in a
  built-in window, or a built-in window gains the installed-app host route.

- [ ] **R-2 — The built-in capability surface is unchanged.** Read `capabilities/app-commands.json`
  (`windows: ["main","terminal","doom","app-*"]`, `permissions: ["default"]`), `capabilities/default.json`,
  `permissions/app/default.toml`'s permission list; `cargo test --lib --locked` green for
  `the_built_in_capability_still_targets_the_whole_built_in_class`. FAIL if a built-in capability gains
  or loses a window or permission.

- [ ] **R-3 — The overlay class is RETIRED (Spec #3563 — the #3502 claim "the overlay class stays
  shipped and untouched" is falsified by the retirement).** `capabilities/overlay-commands.json` is
  ABSENT and the capability directory holds exactly four files (`app-commands.json`, `default.json`,
  `installed-app-commands.json`, `mcp-bridge-dev.json`); the overlay host module, its UI surface and
  the `command_manifest.rs` overlay exemption are deleted; no overlay-class guard pin (G-O1..G-O5, the
  overlay branch of G-O6, C1..C7, `the_overlay_class_is_exactly_the_committed_third_class`) survives,
  and the replacement absence assertion is green. FAIL if the overlay capability or any class carrier
  survives, or a fifth capability file appears.

- [ ] **R-4 — The #3463 acknowledgement gate is unchanged.** `installed_app_open` on an unacknowledged
  app resolves `"acknowledgement_required"` and builds no window; the gate sits after record
  verification and before declaration materialisation, the local-backend step and the window build;
  the outcome strings, the `acknowledge` argument, the store version 1, the fail-closed read and the
  `third-party-insecure-v1` token are unchanged. FAIL if an unacknowledged open builds a window or the
  gate moved.

- [ ] **R-5 — The #3504 local-backend step and per-document CSP are unchanged.** The declaring fixture
  `qa3504-backend` still launches its backend on loopback with the bearer token before the window
  builds, stops on close and on the `Destroyed` hook, refuses without the token (`HTTP=401`), keeps
  the consent gate, and keeps `INSTALLED_APP_CSP` and `installed_app_csp_for` (baseline plus ONLY the
  exact `http://127.0.0.1:<port>` in `connect-src`). `cargo test --lib --locked` green for the five
  #3504 pins. FAIL if any of these regresses.

- [ ] **R-6 — The companion teleport/binding contract is unchanged.** `isTeleportDestinationLabel`
  admits `installed-*` (unchanged); the binding record shape `{appId, hostingId}` and the
  `companion-binding:changed` / `companion-binding:lost` broadcasts are unchanged; a teleport to
  `installed-<id>` mounts the companion in the destination window with no competing companion
  elsewhere. FAIL if the binding shape or the destination predicate changes.

- [ ] **R-7 — The companion surface in a host window is the shipped one.** Avatar, speech bubbles,
  composer, the single polite live region (`fredo-companion-live-region`), the reply surface
  (`fredo-reply-surface`), reduced-motion handling and the avatar accessible name are unchanged; the
  host route adds no chrome around the frame (no launcher, header or toaster). FAIL if the companion
  is redesigned or a second companion mounts.

- [ ] **R-8 — The installed-app window lifecycle is unchanged.** The window label is `installed-<id>`,
  the OS title is the `displayName` (with the `Development — ` prefix for a development build), the
  singleton focus and close path work, `installed_app_windows()` enumerates `installed-*` windows,
  `installed_app_screen_rect` returns the window's screen rect, and re-opening focuses the existing
  window. FAIL if the label, title, singleton or close path changes.

- [ ] **R-9 — The installed-app serving path is unchanged.** The `fredoapp` scheme serves each app
  from its registry install root or its addon-folder root; the third-party document's own CSP
  baseline is byte-unchanged (`INSTALLED_APP_CSP`); `installed_app_invoke` is still the framed
  document's one declared-action route. FAIL if the serve roots or the document CSP change beyond the
  per-document exact-port rule (#3504).

- [ ] **R-10 — No new command, permission id, or capability file.** `installed_app_open` remains the
  ONE async window-creating command with three parameters (`app`, `app_id`, `acknowledge`) and no
  `tokio::spawn`; `COMMAND_MANIFEST`, `DISPATCH_TABLE` (8 rows), `HOST_ONLY_CAPABILITIES` (1),
  `CapabilityId::ALL` (4) and the four shipped capability files (Spec #3563 retired the #3383
  `overlay-commands.json` third-class file) are unchanged in count; no new
  permission id is added to `permissions/app/default.toml`'s permission list; `allow-llm-chat-with-skills`
  is NOT added (no production caller). FAIL if a fifth capability file, a new command or a new
  permission id appears.

- [ ] **R-11 — The installed-apps security check and Settings surface are unchanged.** The advisory
  security check (`installed_app_security_check`), the Settings `Third-party apps` pane and the
  launcher's installed-apps section (apart from the re-cut stale re-address comment) behave as
  before. FAIL if the security check, the Settings pane or the launcher tile behaviour changes.

## Cross-suite re-cut notes (prior suites whose assertions #3502 deliberately supersedes)

> These prior-suite rows assert the PRE-WIDENING isolation. #3502 re-cuts them by design (AC3);
> a red on them is a **superseded pin**, not a regression — re-bind them to the new boundary and
> record the re-cut (G-555: a re-cut is a rewrite, never an annotation beside the falsified sentence).

- `.opencode/tests/installed-apps-disclosure/` — F-25 asserts the installed tier reaches exactly ONE
  permission `allow-installed-app-invoke` with no `core:*`, and the window guard pins
  `WebviewUrl::External` present / no `WebviewUrl::App`. SUPERSEDED by #3502 ST-3 (F-24/F-27 of this
  suite). The rest of the disclosure suite (the warning dialog, the ack store, the open gate) stays
  green and is this suite's R-4 control.
- `.opencode/tests/installable-apps/` — rows asserting the installed tier's reach is exactly one
  permission / no `core:*` (R-1.3, R-11.1, R-13.1) and that the window is built with
  `WebviewUrl::External` and renders the third-party document as the window's top-level document
  (R-4 / F-2.x's window-build pins) are SUPERSEDED by #3502 ST-1/ST-3. The install/addon/lifecycle
  rows stay green and are this suite's R-8/R-9 controls.
- `.opencode/tests/companion-overlay/` — R-2 ("the installed tier is byte-unchanged") and rows
  asserting that an arrival at `installed-*` creates a `companion-overlay` window are SUPERSEDED by
  #3502 ST-3/ST-4 (the capability widening and the retired re-address). Spec #3563 RETIRED that
  suite in place (its `RETIRED.md`; its shared fixtures `overlay-evidence.ps1` / `window-control.ps1`
  stay at their paths) and replaced it with `.opencode/tests/companion-overlay-retirement/`, which is
  this suite's R-3 control.
- `.opencode/tests/webview-security-boundary/` — F-9's CSP baseline reading gains the one appended
  `frame-src http://fredoapp.localhost fredoapp:` directive on both host policies (#3502 ST-3); every
  other directive stays byte-identical. Re-read and record the new baseline; the shell / bridge /
  `withGlobalTauri` rows stay green.
- `.opencode/tests/local-backend/` — no supersession: its rows (F-1..F-53) stay green and are this
  suite's R-5 control (the host window now frames the same served document; the mirror, listener and
  HTTP receipts are unchanged).
- `.opencode/tests/companion-teleport-binding/` — no supersession: the destination predicate and the
  binding record are unchanged (this suite's R-6 control).
- `.opencode/tests/app-window-presentation/`, `.opencode/tests/installed-apps-security-check/`,
  `.opencode/tests/installed-order/`, `.opencode/tests/companion/` — no supersession; re-run when
  their surface is touched (built-in app windows, advisory security check, order confirmation gate,
  companion surface).

## CI-parity baseline

- `pnpm --filter @fredo/ui build` -> exit 0, zero TypeScript errors.
- `cargo check --locked` (from `apps/tauri/src-tauri`) -> exit 0, zero `warning:` lines.
- `cargo test --lib --locked` (from `apps/tauri/src-tauri`) -> exit 0 (via `run-exitcode.ps1`).
- `pnpm --filter @fredo/ui test:run` -> exit 0.

## Expected outcome

R-1..R-11 PASS on the spec tip; the cross-suite notes are recorded as superseded pins (with the
re-cut rows named), never as regressions.

---

## Round 1 results — tester, 2026-12-21 (tip `aacc0155c61e8feeb8b563553cfcc0fe021da19c`)

> **HISTORICAL RECORD — SUPERSEDED by Spec #3563** (the #3383 `companion-overlay` window class is
> RETIRED): the "overlay class untouched / 5 capability files / overlay pins green" cells below are the
> historical #3502 reading, never a current expectation. See R-3 and
> `.opencode/tests/companion-overlay-retirement/`.

| Row | Verdict | Evidence |
|---|---|---|
| R-1 | PASS | Built-in companion path unchanged: main home seat avatar + companion surface present; teleport to `app-wireframe` mounted `Fredo companion -- idle` on-screen + composer + `Hold Space to speak` (voice on), a turn answered there (`Hi there! How can I help you with your wireframe today?`); teleport to `terminal` mounted on-screen; built-in capability files unchanged (diff empty). |
| R-2 | PASS | HISTORICAL #3502 reading (SUPERSEDED by Spec #3563: capability dir = FOUR files, `overlay-commands.json` retired): `capabilities/app-commands.json` `windows:["main","terminal","doom","app-*"]`, `permissions:["default"]`; `default.json`, `permissions/app/default.toml`, `mcp-bridge-dev.json` unchanged (git diff empty). Built-in pins green: `the_built_in_capability_still_targets_the_whole_built_in_class`, `every_other_capability_matches_no_installed_label` (capability_guard 23 passed). |
| R-3 | PASS | HISTORICAL #3502 reading (SUPERSEDED by Spec #3563: the overlay class is RETIRED — `overlay-commands.json`, `companion_overlay.rs`, `CompanionOverlayHost.tsx` and the `command_manifest.rs` exemption are deleted; the overlay pins are gone with the class). |
| R-4 | PASS | F-13 live: unacknowledged open → `acknowledgement_required`, no window, no serve line; decline opens nothing; acknowledged open → `opened` + ack recorded; F-14 pins green in `applications::installed_apps` (525 passed). |
| R-5 | PASS | F-15 live: backend launched before window, mirror `state=running port=55182 token=present`, `HTTP=401` without token, close → `LISTENERS=0`; consent-revoke reload (F-18) re-created the iframe and stopped the backend; F-16 pins green (capability_guard + scheme tests in the 525). |
| R-6 | PASS | Binding `{appId, hostingId}` shape observed (`qa3147-valid` → `installed-qa3147-valid`; `wireframe` → `app-wireframe`; `terminal`); `isTeleportDestinationLabel("installed-<id>")` true (vitest); teleports mounted in the destination only, main away. |
| R-7 | PASS | Host-window companion a11y shows the shipped surface (avatar group, composer input `Instruction for Fredo`, Send/Close buttons); host route adds no chrome around the frame (a11y tree = host document + framed document + companion nodes only); companion surface components unchanged except the two gates (CompanionEntity diff). |
| R-8 | PASS | label `installed-qa3147-valid`, OS title `QA3147 Valid`, close destroys the window (`installed_app_close` → window gone), re-open focuses the existing window (singleton: 5 windows before/after, existing focused). `window::tests::the_label_is_the_installed_prefix_plus_the_id`, `the_open_target_carries_the_display_name_as_the_title`, `closing_a_present_window_returns_true_and_closes_that_label`, `every_accepted_id_yields_a_label_tauri_accepts`, `the_rect_accessor_reads_physical_window_geometry_and_never_rescales` passed (installed_apps 525). |
| R-9 | PASS | `fredoapp` serve lines for `qa3147-valid` (package) and `qa3504-addon-backend` (folder) 200; `INSTALLED_APP_CSP`/`installed_app_csp_for` production lines unchanged (scheme.rs diff is tests only); `installed_app_invoke` still the framed document's declared-action route (capability 8-set). |
| R-10 | PASS | `lib.rs`, `command_manifest.rs`, `dispatch.rs`, `permissions/app/default.toml`, `Cargo.toml` unchanged (diff empty); 5 capability files; `installed_app_open` unchanged signature; `command_manifest` 2 passed, `the_module_owns_exactly_the_two_window_commands`, `the_dispatch_table_is_an_ordered_exact_set`, `the_capability_id_set_is_the_five_and_the_host_only_set_is_one` passed. |
| R-11 | PASS | `commands_security.rs`, `security_check.rs`, Settings `Third-party apps` pane unchanged (diff empty); launcher's installed-apps section changed only in the re-cut comment (F-31). |

Cross-suite re-cut notes: the prior suites' superseded pins were re-cut on the spec branch
(`.opencode/tests/*` diffs) as recorded above; no regression is recorded for a superseded pin.

---

## Round 2 results — tester, 2026-12-21 (tip `45c477b0d0dad358141a34c70cb64b12fd5aa3a1`)

Round-2 change is UI-only (4 files: `FredoCompanion.tsx`, `InstalledAppHost.tsx` + their tests); no Rust,
capability, CSP, permission, command or docs change (git diff aacc0155..45c477b: 4 files under `apps/ui/src`).
Re-run of the touched-surface rows: R-1 (built-in companion path: app-wireframe teleport landing 400,300 local =
512,435,80x80 offscreen=0; turn answered `Hi!`; `Hold Space to speak` offered), R-6 (binding shape + teleport
destinations unchanged), R-7 (host-window companion surface unchanged), R-8 (window lifecycle), R-9 (serve
lines), R-10/R-11 (no command/permission/capability change), F-3/F-5/F-7/F-12/F-20 (committed vitest + live
F-20 green-green) — all PASS. Filtered cargo pins (UI-only method): `capability_guard` 23, `applications::installed_apps`
525 (1 ignored), `companion_binding` 17, `command_manifest` 2, `infrastructure::app_window` 17 → 584 passed,
0 failed. `pnpm --filter @fredo/ui test:run` 368 files / 5745 tests; `pnpm build` exit 0; `cargo check` exit 0
zero warnings. No regression recorded.

---

## Spec #3564 — host→frame eval-seam relay: must-not-change baseline

> Added by the #3564 QA pass. Every row asserts a BEHAVIOUR (or a committed guard pin's outcome), never a
> byte comparison for its own sake (G-585); the byte/diff readings are CONTROLS. Run on the testing phase
> that touches the relay, the installed-apps serving path, the installed capability boundary, the host CSP
> or the companion read/act leg. The #3564 functional rows are F-38..F-59 in `functional.md`.

- [ ] **R-12 — Built-in apps and their theme path are unchanged.** A built-in app window (`app-<id>`,
  `?view=app&id=<appId>`) still renders `StandaloneAppWindow`, and its theme is mount-time/persisted
  (no cross-window theme subscription — `ThemeProvider.tsx` untouched by #3564): its painted
  `--body-bg` stays at its mount-time value across a theme change in `main`, and after close/reopen
  it reads the persisted theme. The companion teleports to `app-<id>` and `terminal` and answers a
  turn; the installed relay reaches ONLY `installed-*` windows (`broadcast_theme` enumerates
  `installed_app_windows`; the `theme_push.rs` pin
  `the_module_owns_exactly_one_command_and_one_apply_function` stays green). FAIL if a built-in
  window gains the installed-app host route, its theme path changes from the persisted/mount-time
  behaviour (it re-tints live across windows without a reopen, or a reopen does not read the
  persisted theme), or a non-`installed-*` window receives the installed relay statement.

- [ ] **R-13 — The #3502 host-window companion experience is unchanged.** With an installed app open in
  `installed-<id>`, the companion mounts ONCE in the host window (binding `{appId, hostingId}`), no
  `companion-overlay` window is created, the host route renders root `[data-testid="installed-app-host"]`
  + one full-viewport `[data-testid="installed-app-frame"]` with no new chrome/control/DOM hook added by
  the relay; the voice gate stays suppressed (no `Hold Space to speak` promise); the host window shows
  ZERO `fredo-order-confirmation` nodes when no installed-target run is pending, and a built-in-target
  confirmation request still renders null there (the #3502 fail-closed gate — the committed
  `CompanionEntity.installedAppHostGate.test.tsx` pin); an installed-target pending run's dialog in
  the host window is the AC2 act leg's safety gate (ST-6, F-44), and the host-window turn answers
  with a model reply (ST-5). FAIL if the relay adds a visible element, the companion mounts twice or
  in `main`, the voice gate flips, a built-in-target confirmation renders in the host window, or the
  host-window turn settles on the unavailable copy.

- [ ] **R-14 — The #3502 capability boundary is unchanged.** `capabilities/installed-app-commands.json` is
  byte-equal to `INSTALLED_CAPABILITY_FILE_LITERAL`; `INSTALLED_CAPABILITY_PERMISSIONS` is the ordered
  8-entry set; `every_other_capability_matches_no_installed_label`; the four widening controls
  (`the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`,
  `control_c9_the_installed_tier_widenings_still_redden_g_o8`) still fail closed; the generated schema
  lists the same 8 permissions. FAIL if a permission is added/reordered, a fifth capability file appears
  (Spec #3563 retired the third-class file, so the directory holds four), or a reddening control
  returns zero violations.

- [ ] **R-15 — The #3504 local-backend consent and per-document CSP are unchanged.** The declaring fixture
  `qa3504-backend` still launches its backend on loopback with the bearer token, stops on close and on
  revoke, refuses without the token (`HTTP=401`), keeps `INSTALLED_APP_CSP` and `installed_app_csp_for`
  (baseline plus ONLY the exact `http://127.0.0.1:<port>` in `connect-src`), and the consent-revoke reload
  still reloads the host window and re-creates the iframe. FAIL if any of these regresses.

- [ ] **R-16 — The beacon read/act contract, the nonce/timeout bounds, the refusal vocabulary and the
  ingress-row shapes: the read leg is unchanged; the act leg has its own window (RE-CUT by Spec
  #3507 round 2 / ST-5).** `BEACON_TIMEOUT_MS` 2000 (read leg, unchanged), `BEACON_NONCE_TTL_MS`
  2000 (read leg, unchanged — the read leg's nonce TTL is not moved),
  **`BEACON_RUN_TIMEOUT_MS` 6000** (the act leg's own correlation window, below the frontend's
  `INSTALLED_ORDER_RUN_TIMEOUT_MS` = 8000; a nonce minted for the act leg's window carries its own
  TTL — the nonce TTL follows the correlation that minted it), `BEACON_NONCE_STORE_CAP` 64,
  `BEACON_MAX_BYTES` 16384, `BEACON_MAX_NODES` 120, `RUN_REPORT_MAX_NODES` 24; the six
  `BeaconFailure` reasons (`timeout`, `not-open`, `eval-failed`, `invalid-report`, `invalid-app` +
  the `Oversize` reason `oversize`) and the eight outcome reasons unchanged; the `/__fredo/beacon`
  ingress and the `installed.beacon.ingress` span are the same route and span, and its attribute
  shapes are the shipped ones — **accepted** (raw ingress): `session_id=''`, NO `appId` key,
  `kind='agent-snapshot'`, `reason='accepted'`, `accepted=true`, `payloadBytes` greater than 0, real
  `nonceAgeMs`; **oversize** (raw ingress): `session_id=''`, NO `appId` key, NO `kind` key,
  `reason='oversize'`, `accepted=false`, `payloadBytes` greater than 16384, real `nonceAgeMs`;
  **not-open** (correlation branch): `appId` present, `session_id`=appId, `reason='not-open'`,
  `accepted=false`, `payloadBytes=0`, `nonceAgeMs=-1`, NO `kind` key; **timeout** (correlation
  branch): `appId` present, `session_id`=appId, `reason='timeout'`, `accepted=false`,
  `payloadBytes=0`, `kind='agent-snapshot'`, and **`nonceAgeMs` = the leg's own window** — a
  **read-leg** timeout (snapshot request, no `steps`) reads `nonceAgeMs=2000` (unchanged), an
  **act-leg** timeout (run request with `steps`) reads `nonceAgeMs=6000`; the reply shape
  (`outcomes`, `snapshotBound`, `agent_reply`) unchanged; the `fredo:installed-agent:request` /
  `fredo:installed-agent:reply` event pair unchanged. FAIL if the read-leg bounds move, the act-leg
  window is missing or outside `(2000, 8000)`, a token is renamed/added, the span/route/reply shape
  differs, or an accepted/oversize row carries an `appId` or a non-empty `session_id` (or the
  refusal rows lose their `appId`).
  **Reading note (ST-8/ST-9 — additive):** each installed host window mount now produces
  population-read ingress rows — **accepted** for the hosted app's snapshot leg (raw-ingress shape:
  `session_id=''`, NO `appId` key, `kind='agent-snapshot'`, `reason='accepted'`, `accepted=true`,
  `payloadBytes` greater than 0, real `nonceAgeMs`) and **not-open** for closed installed apps
  (correlation-branch shape: `appId` + `session_id`=appId, `reason='not-open'`, `accepted=false`,
  `payloadBytes=0`, `nonceAgeMs=-1`, NO `kind`). These are expected at every installed host window
  mount (the host route's `useInstalledOrderPopulation` read) and are NOT act-leg evidence —
  attribute act-leg rows by time relative to the confirm/emit: after the undeclared-action emit
  there must be zero NEW accepted rows (the mount's accepted row predates the emit); the silent /
  oversize fixtures answer the snapshot read normally (no `timeout`/`oversize` row from the
  population read — the drive's row is the one produced after the confirm click). FAIL if a mount's
  population-read rows carry a shape other than the two above, or an act-leg row is attributed to the
  mount read instead of to the confirm/emit.

- [ ] **R-17 — The frame-side seam globals and the served document markup are unchanged.** The served
  `fredoapp` document's markup gains NO script tag and NO config key (`render_document` byte-identity pin
  `render_document_leaves_a_released_build_byte_identical` stays green as a control);
  `window.__FREDO_APPLY_THEME__`, `window.__FREDO_REPORT_AGENT__`, `window.__FREDO_RUN_ORDER__`,
  `window.__FREDO_SIMPLIFY_DOM__` keep their shapes and are the only frame globals the relay calls; the
  `/__fredo/bootstrap.js` route is the same route with a composed body (bootstrap + projector + seam +
  relay, each once); the served-document theme is still inlined at serve time and the theme mirror write
  still happens before the broadcast. FAIL if a script tag/config key is added to the document markup, a
  seam global is renamed or its shape changes, or a second bootstrap route appears.

- [ ] **R-18 — No new Tauri command, event, permission, capability file or CSP directive.** The four
  capability files stay four (Spec #3563 retired the #3383 `overlay-commands.json` third-class file);
  `the_capability_id_set_is_the_five_and_the_host_only_set_is_one`,
  `the_dispatch_table_is_an_ordered_exact_set`, `every_registered_command_is_in_the_manifest` and
  `every_registered_command_is_granted_to_the_built_in_windows` stay green; `tauri.conf.json`'s
  `app.security.csp` and `app.security.devCsp` keep exactly `frame-src http://fredoapp.localhost fredoapp:`
  (the `audit_host_frame_src` five controls redden on each widening); `INSTALLED_APP_CSP` byte-identical;
  `permissions/app/default.toml` permission list unchanged. CONTROL (not the proof): `git diff` of the spec
  branch over `capabilities/`, `tauri.conf.json`, `permissions/app/default.toml` is empty. FAIL if a
  command/permission/capability file/CSP directive is added or changed.

## Cross-suite notes for #3564

- `.opencode/tests/installed-apps-host/functional.md` F-17/F-18 (Spec #3502) recorded the interim
  degradation as an ACCEPTED state (framed theme keeps its served theme; the beacon leg settles
  `timeout`). #3564 **supersedes those two rows' expectation**, and the re-cut is LANDED in this
  landing (the ST-7 QA pass rewrote F-17/F-18 in place to the relay world — G-555: a rewrite, never
  an annotation beside the falsified sentence; landed on `spec/3564` before the round-2 capture,
  G-357/G-554). The rest of the #3502 suite (F-1..F-16, F-19..F-37) stays green and is this suite's
  R-12..R-18 control.
- `.opencode/tests/installed-apps-disclosure/`, `.opencode/tests/installed-apps-security-check/`,
  `.opencode/tests/installable-apps/` — no supersession; the #3463 gate, the advisory security check and
  the install/addon paths stay green.
- `.opencode/tests/local-backend/` — no supersession; `qa3504-backend` and its probe are this suite's R-15
  control (the host window still frames the same served document; the consent-revoke reload is F-52).
- `.opencode/tests/installed-order/`, `.opencode/tests/order-run/`, `.opencode/tests/order-confirmation/`,
  `.opencode/tests/companion-teleport-binding/`, `.opencode/tests/companion/` — no supersession; the
  installed order surface, the run/confirmation gate, the binding record and the companion surface are
  this suite's R-13/R-16 controls; re-run when their surface is touched.

## CI-parity baseline (Spec #3564)

- `pnpm --filter @fredo/ui build` -> exit 0, zero TypeScript errors.
- `cargo check --locked` (from `apps/tauri/src-tauri`, or `cargo-isolated.ps1 -Verb check`) -> exit 0, zero
  `warning:` lines.
- `cargo test --lib --locked` -> exit 0 (via `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'`
  or `run-exitcode.ps1`; disclose a `cargo test` substitution for `nextest`, G-282).
- `pnpm --filter @fredo/ui test:run` -> exit 0.
- `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/installed-apps-host/fixtures/relay-seam-harness.mjs"`
  -> `RESULT: PASS`, `EXITCODE=0`.

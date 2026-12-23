# tscircuit-editor-app — Regression Test Cases

> The "must not change" baseline for Spec #3505 (Slice A), plus the prior suites whose surface
> overlaps this feature. A regression case asserts the BEHAVIOUR (the path still works); a byte
> comparison is a control beside it, never the proof (G-585).

## The no-change baseline

- [ ] **R-1 (NFR-1) — no host file changed; `apps/ui/**` is zero-diff; the slice edits only the
  take package JSON/JS/Markdown and three docs (RE-CUT by Spec #3587, Slice 2B-2).** `git diff
  origin/main HEAD --stat` over `apps/tauri/src-tauri/src/applications/installed_apps/`,
  `apps/tauri/src-tauri/capabilities/` and `apps/tauri/src-tauri/tauri.conf.json` is empty (zero
  changed host files), and the `apps/ui/` diff is **empty** too (the #3584 regenerated credits
  artifact is already on `origin/main`); the `docs/` diff is exactly `docs/ARCHITECTURE.md`,
  `docs/SECURITY.md` and `docs/FAQ.md`; `pnpm --filter @fredo/ui test:run` is green (the credits
  staleness gate). The slice adds no host capability, window, CSP or UI change.
  - FAIL IF: any host file changed; any `apps/ui` path changed (e.g. a per-document CSP allowance,
    a capability entry, or a settings/launcher edit for this app); a doc outside the three
    changed; or the credits gate is red.

- [ ] **R-2 — `INSTALLED_APP_CSP` is byte-identical.** Read
  `apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs` `INSTALLED_APP_CSP`; quote it;
  `cargo test --lib --locked` the constant pin and `the_csp_is_the_baseline_plus_one_exact_port`.
  - EXPECTED: the 8-directive baseline (`default-src 'none'; script-src 'self'; style-src 'self'
    'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc:
    http://ipc.localhost; base-uri 'none'; form-action 'none'`); `installed_app_csp_for(None) ==
    INSTALLED_APP_CSP`.
  - FAIL IF: the constant differs by a byte, or a non-declaring document gets a different policy.

- [ ] **R-3 — `capabilities/installed-app-commands.json` is the ordered 8-entry named set.** Read
  the file: `windows: ["installed-*"]`, no `webviews`, no `remote`, `permissions` exactly the
  ordered 8-entry named companion-host set (`core:event:allow-listen`,
  `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
  `allow-companion-binding-teleport`, `allow-installed-apps-list`,
  `allow-llm-chat-with-status`, `allow-installed-app-invoke`); `cargo test` the guard pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`).
  - FAIL IF: a permission outside the ordered set appears, a second capability matches an installed
    label, or a `core:*` outside the 3-entry `core:event` allowlist is accepted.

- [ ] **R-4 — `COMMAND_MANIFEST` and `permissions/app/default.toml` gain nothing.** Read both;
  `cargo test` `the_local_backend_adds_no_command_no_capability_no_permission` and
  `every_registered_command_is_in_the_manifest`.
  - FAIL IF: a new command, permission or capability appears for this app.

- [ ] **R-5 — `tauri.conf.json` is unchanged.** Both `app.security.csp` and `app.security.devCsp`
  still carry the one appended `frame-src http://fredoapp.localhost fredoapp:` (no wildcard, no
  `'self'`, no second origin) and `app.withGlobalTauri` is `false`; `cargo test`
  `the_host_csp_frames_only_the_fredoapp_origin`.
  - FAIL IF: a directive beyond the one appended `frame-src` changed, or `withGlobalTauri` changed.

- [ ] **R-6 (#3463) — the third-party warning + recorded acknowledgement gate is unchanged.** With
  an unacknowledged id, `installed_app_open { appId }` (no `acknowledge`) returns
  `acknowledgement_required` and builds no window; with `acknowledge: true` it records and opens;
  `installed_app_install` still requires `acknowledgement: "third-party-insecure-v1"`.
  - FAIL IF: the open proceeds without acknowledgement, or the install accepts another token.

- [ ] **R-7 (#3503) — the addon-folder discovery and serve rules are unchanged.** The addon folder
  reads direct subdirectories only; a symlinked subfolder is refused; a folder-sourced app's own
  `fredo-app.json` is never served; a relative traversal is refused; a folder app opens in the same
  `installed-<id>` host window as a package app. Read `addon_source.rs` / `scheme.rs` and run the
  addon-folder tests.
  - FAIL IF: a folder rule changed, or the declaration file is served.

- [ ] **R-8 (#3504) — the non-declaring document shape is unchanged.** A non-declaring app's
  document carries no `backend` key (`__fredo-config`), the open-time plan is `NotDeclared`, no
  `high-risk.local-backend` consent gate applies, and `installed_app_csp_for(None)` is the baseline.
  Read `scheme.rs:720-727`, `local_backend.rs:343-351` and the #3504 pins.
  - FAIL IF: a non-declaring app's document gains a `backend` key or a consent gate, or the
    non-declaring control's behaviour changes.

- [ ] **R-9 (#3491 / #3531) — the advisory companion security check is unchanged.**
  `installed_app_security_check` stays advisory, package-only, and its refusal order is
  byte-identical; a folder-sourced app is not offered it.
  - FAIL IF: the check blocks an install, is offered for a folder-sourced app, or its refusals change
    order.

- [ ] **R-10 (#3502) — the installed-app host window is unchanged.** A folder-sourced app opens in
  the `installed-<id>` host window at `index.html?view=installed-app&id=<id>` framing the
  `fredoapp` document; the unknown-app fallback is unchanged; the window label is
  `installed-tscircuit-editor`; singleton re-open focuses the one existing window.
  - FAIL IF: the host route, the frame, the fallback or the singleton behaviour changed.

- [ ] **R-11 — the guard pins stay green.** `cargo test --lib --locked` (via
  `cargo-isolated.ps1`) the installed-tier pins named in the plan:
  `exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`, `audit_installed_window_build`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`, `the_manifest_pin_is_recorded_and_verified`.
  - FAIL IF: any is red, deleted, or re-cut without a replacement assertion and a reddening control.

- [ ] **R-12 — the repo's existing docs are unchanged beyond the Slice 2B-2 re-cut (RE-CUT by
  Spec #3587).** `git diff origin/main HEAD --stat -- docs/` shows ONLY `docs/ARCHITECTURE.md`,
  `docs/SECURITY.md` and `docs/FAQ.md` (the seven-row / export-arm / inverted-absence-claim
  re-cut); `docs/THIRD_PARTY_NOTICES.md`, `docs/authoring-applications.md`, `docs/CLI_GUIDE.md`
  and `docs/SETUP.md` are zero-diff; the retained `docs/SECURITY.md` protections and route facts
  survive unedited except the additive declared-export-row sentence.
  - FAIL IF: another doc changed or a retained sentence was rewritten or removed.

- [ ] **R-13 — the prior suites' overlapping rows stay green.** The full runs named below are
  executed with this suite (or their named pins are executed inside `cargo test --lib` and
  `pnpm --filter @fredo/ui test:run`).

## Prior suites whose surface overlaps (run their regression.md too)

- `.opencode/tests/local-backend/regression.md` — the #3504 per-document CSP pins, the
  non-declaring document shape, `INSTALLED_APP_CSP`, the installed-tier guard pins.
- `.opencode/tests/installed-apps-host/regression.md` — the #3502 host-route window, the framed
  document, the `frame-src`, the companion-host capability set.
- `.opencode/tests/installed-apps-disclosure/regression.md` — the #3463 acknowledgement gate and
  the shared warning dialog.
- `.opencode/tests/installed-apps-security-check/regression.md` — the #3491/#3531 advisory security
  check.
- `.opencode/tests/installable-apps/regression.md` — the installed-tier boundary, the CSP constant,
  the addon-folder rules (#3146/#3147/#3503).
- `.opencode/tests/installed-order/regression.md` — the `manifestVersion` precedent and the
  installed-order pins.
- `.opencode/tests/app-intelligibility/regression.md` — the one-command claim and the
  `INSTALLED_APP_CSP` constant rows.
- `.opencode/tests/webview-security-boundary/regression.md` — the scheme handler's confinement and
  the child policy.
- `.opencode/tests/settings/regression.md` — the Third-party apps pane.
- `.opencode/tests/theming/regression.md` and `.opencode/tests/a11y-row-discipline/regression.md` —
  the theme tokens the shell paints from.
- `.opencode/tests/app-mode/regression.md` — the shipped #3508/#3572 app-mode seam: the bound-turn
  composition order, the four `companion.injection` facts, the installed app-mode carrier, the
  catalogue scope (`orderSurfaceScopeFor`).
- `.opencode/tests/installed-order/regression.md` — the installed order declaration + act leg
  (#3291/#3433): the `orders` reply key, `fredo-order-step` on `installed-app-root`, the one-shot
  `respond`, the outcome halt.
- `.opencode/tests/order-loop/regression.md`, `order-run/regression.md`,
  `order-run-model/regression.md`, `order-confirmation/regression.md`,
  `order-classification/regression.md` — the gate, the `order` offer schema, observe-only refusal
  and the closed risk vocabulary.
- `.opencode/tests/companion-teleport-binding/regression.md` — the companion teleport/binding leg
  the app-mode rides.

---

## Slice B (Spec #3568) — the "must not change" baseline

> The Slice B spec changes: the package (`fredo-app.json` declaration, `main.js` bridge, the
> regenerated `editor/**`), the std-only backend crate + its committed exe, the probe-conditional
> per-document CSP allowance in `scheme.rs` (+ the `capability_guard.rs` re-cut), and three product
> docs. Everything else is the no-change baseline below. A regression case asserts the BEHAVIOUR; a
> byte comparison is a control beside it, never the proof (G-585).

- [ ] **R-14 — the installed-tier baseline `INSTALLED_APP_CSP` is byte-identical.** Read
  `scheme.rs` `INSTALLED_APP_CSP` and `installed_app_csp_for(None)`; `cargo test --lib --locked` the
  constant pin and `the_csp_is_the_baseline_plus_one_exact_port`.
  - EXPECTED: the 8-directive baseline (`default-src 'none'; script-src 'self'; style-src 'self'
    'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc:
    http://ipc.localhost; base-uri 'none'; form-action 'none'`); `installed_app_csp_for(None) ==
    INSTALLED_APP_CSP`; a non-declaring / non-running document still gets the baseline (F-35).
  - FAIL IF: the baseline constant differs by a byte (e.g. `'unsafe-eval'` or a port-bearing
    `connect-src` added to the CONSTANT), or a non-declaring document gets a different policy.
- [ ] **R-15 — `capabilities/installed-app-commands.json` is the ordered 8-entry named set.** Read
  the file and `tauri.conf.json`; `cargo test` the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`).
  - EXPECTED: `windows: ["installed-*"]`, no `webviews`/`remote`, the ordered 8-entry permission set
    unchanged; both CSPs in `tauri.conf.json` carry the one appended `frame-src
    http://fredoapp.localhost fredoapp:`; `withGlobalTauri` false; no new command/capability/
    permission/event.
  - FAIL IF: a permission outside the ordered set appears, a second capability matches an installed
    label, a new command or capability is added, or `tauri.conf.json` changes.
- [ ] **R-16 — no `apps/ui` diff; notices/credits stay in step (the zero-dependency backend).**
  `git diff origin/main HEAD --stat -- apps/ui docs/THIRD_PARTY_NOTICES.md` empty; Read
  `scripts/tscircuit-app/backend/Cargo.toml` (no `[dependencies]`); `pnpm --filter @fredo/ui
  test:run` green (the credits staleness gate).
  - EXPECTED: zero changed `apps/ui` paths and `docs/THIRD_PARTY_NOTICES.md` unchanged (the crate
    adds no third-party dependency, so `NOTICE` and §8 are unchanged); the credits gate green.
  - FAIL IF: an `apps/ui` path or `docs/THIRD_PARTY_NOTICES.md` changed, a third-party dependency is
    added, or the credits gate is red.
- [ ] **R-17 — the shipped docs keep the retained baseline claims beyond the re-cut sentences
  (RE-CUT by Spec #3587).** Read `docs/SECURITY.md`, `docs/authoring-applications.md`,
  `docs/ARCHITECTURE.md`, `docs/FAQ.md`; quote the retained sentences (the declared local-backend
  contract, the no-OS-sandbox disclosure, the exact port / never `:*` / never a second origin rule,
  the declaration pin rule).
  - EXPECTED: the retained sentences survive unedited; the re-cut sentences (`docs/ARCHITECTURE.md`
    seven rows + export arm, `docs/FAQ.md` seven actions, `docs/SECURITY.md` additive export row)
    are rewritten in the same commit; `docs/authoring-applications.md` is byte-identical.
  - FAIL IF: a retained baseline sentence was removed or rewritten, or a falsified sentence
    survives.
- [ ] **R-18 — the prior durable suites' overlapping rows stay green.** Run the full suites named
  below (or their named pins inside `cargo test --lib` and `pnpm --filter @fredo/ui test:run`).
  - EXPECTED: `local-backend` F-16 (re-cut by #3568) green; `installed-order` F-16 (re-cut by
    #3568) green; the installed-tier pins green; the `webview-security-boundary` host-policy rows
    green; `settings` Third-party apps pane green; `theming`/`a11y-row-discipline` green.
  - FAIL IF: any prior suite's row reddens on the Slice B tip.
- [ ] **R-19 — the host lifecycle is unchanged for the new declaring app.** With the editor open
  and the backend running: the singleton re-open focuses the one window (no second instance); the
  acknowledgement gate (#3463) still applies; the folder declaration pin is recorded at consent
  grant and verified on open; revoke stops the backend and reloads into `consent_required`; the
  `Destroyed` hook pin (`the_destroyed_hook_stops_the_local_backend_on_the_built_window`) is green.
  - EXPECTED: the #3504/#3502/#3463 behaviours hold for `tscircuit-editor` exactly as for the
    fixture apps; no orphan on close/disable/remove/exit.
  - FAIL IF: a second window or instance is created, the acknowledgement gate is bypassed, the
    declaration pin is skipped, or a backend survives.
- [ ] **R-20 — the Slice A shell/provenance baseline holds where Slice B did not change it.** The
  entry document is CSP-clean (F-6); the package ships no background analytics/telemetry/CDN token
  (F-8 absence scan `HITS: 0`); the 40-hex upstream commit is one value across build script,
  `provenance.json`, `NOTICE`, §8 and the ST-1 record; the editor bundle still exports `mount`
  (F-42).
  - EXPECTED: every Slice A no-change row still reads green on the Slice B tip; the Slice B rows
    that supersede Slice A's "no capabilities key / no local backend / no editor mount" claims are
    the re-cut F-4/F-5/F-6/F-18/F-20.
  - FAIL IF: an external analytics/CDN token returns to the shipped package, the provenance commit
    drifts, or the Slice A re-cut rows still assert the retired absence copy.

---

## Slice 1 (Spec #3507) — the "must not change" baseline

> Slice 1 changes (round 2 — the **deliberate** host change set, re-cut by the Fix Plan round 2;
> the plan's "zero host diff" claim is SUPERSEDED): `third-party-apps/tscircuit-editor/fredo-app.json`
> (the two read rows in `capabilities.orderActions` as Slice 1 declared them — re-cut to the
> six-row set by Spec #3581, F-63), `main.js` (the app-mode declaration + the
> `fredo-order-step` handler), `scripts/tscircuit-app/upstream.patch` + the regenerated
> `third-party-apps/tscircuit-editor/editor/**` (the read-only editor control bridge as Slice 1
> shipped it, now wiring `RunFrame`'s `onRunCompleted` — superseded by the bridge **v2** write/undo
> half on Slice 2A, F-62), `third-party-apps/tscircuit-editor/README.md` (create),
> `docs/ARCHITECTURE.md`, and the **two deliberate host files**
> `apps/tauri/src-tauri/src/applications/installed_apps/order_actions.rs` (ST-4 — the order
> declaration read resolves the ONE published declaration source) and
> `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs` (ST-5 — the act-leg correlation
> window `BEACON_RUN_TIMEOUT_MS = 6_000` + the per-correlation nonce TTL) with their test modules.
> `apps/ui/**` and `apps/opencode-plugin/**` remain zero-diff; `capabilities/**`,
> `tauri.conf.json`, `scheme.rs` (the CSP), every command/permission/event file, the manifest
> schema/validator, `main.js`, `fredo-app.json`, `docs/SECURITY.md`,
> `docs/authoring-applications.md`, `docs/THIRD_PARTY_NOTICES.md`, `docs/FAQ.md`,
> `provenance.json`, `NOTICE` and `credits.generated.ts` are unchanged. Everything else is the
> no-change baseline below. A regression case asserts the BEHAVIOUR; a byte comparison is a
> control beside it, never the proof (G-585).

- [ ] **R-21 (ST-1, ST-2, ST-3) — RE-CUT by the round-2 Fix Plan, RE-CUT by Spec #3584 (Slice
  2B-1), RE-CUT by Spec #3587 (Slice 2B-2) — the deliberate two-file Slice 1 host change set;
  `apps/tauri/**` and `apps/opencode-plugin/**` and `apps/ui/**` zero-diff since; notices/credits
  artifacts carried on `origin/main` and unchanged here.** `git diff origin/main HEAD --stat --
  apps/tauri/** apps/opencode-plugin/** apps/ui/**` is EMPTY on the tested tip (the two Slice 1
  host files, `order_actions.rs` and `beacon.rs`, are already on `origin/main`; the #3584
  `credits.generated.ts` is already on `origin/main`); `git diff origin/main HEAD --stat --
  docs/THIRD_PARTY_NOTICES.md third-party-apps/tscircuit-editor/NOTICE
  apps/ui/src/applications/settings-app/credits/credits.generated.ts` is EMPTY; Read
  `docs/THIRD_PARTY_NOTICES.md` §8, `NOTICE` and the credits artifact; `pnpm --filter @fredo/ui
  test:run -- src/applications/settings-app/credits` (the credits staleness gate green).
  - EXPECTED: no `apps/tauri/**`, `apps/opencode-plugin/**` or `apps/ui/**` path changed; the
    notices/credits co-change is the 2B-1 converter co-change already on `origin/main` (F-97/F-98:
    converter entries + count sentences; hash-only credits); the credits gate green; the only
    product docs changed are the Slice 2B-2 paths (`docs/ARCHITECTURE.md`, `docs/SECURITY.md`,
    `docs/FAQ.md`).
  - FAIL IF: a path under `apps/tauri`, `apps/ui` or `apps/opencode-plugin` changed; a
    notice/credits artifact changed on this slice; or the credits gate is red. **Base note
    (G-550):** the exact-set diff is read at the tested commit against `origin/main`; the
    round-1/Slice-2B-1 readings are superseded (G-555).

- [ ] **R-22 (ST-1, ST-2, ST-4, ST-5) — RE-CUT by the round-2 Fix Plan — ACL / CSP / consent
  unchanged despite the deliberate host change; the editor stays behind #3463 and #3504.** Read
  `apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs` `INSTALLED_APP_CSP`,
  `apps/tauri/src-tauri/capabilities/installed-app-commands.json`,
  `apps/tauri/src-tauri/tauri.conf.json`; run the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`); re-run the #3463
  acknowledgement gate (F-2) and the #3504 consent gate (F-25).
  - EXPECTED: the two deliberate host files (`order_actions.rs`, `beacon.rs`) change no command,
    capability, permission, event or CSP — `scheme.rs` is byte-identical, `INSTALLED_APP_CSP` is
    byte-identical (the 8-directive baseline); the ordered 8-entry named permission set; both CSPs
    carry only the one appended `frame-src http://fredoapp.localhost fredoapp:`; `withGlobalTauri`
    false; the `capability_guard` pins green **with their reddening controls** (the ACL audit's
    widening legs, the CSP audit's widening legs); the editor opens only behind the
    acknowledgement and the `high-risk.local-backend` consent; no new command, capability, `core:*`
    grant, CSP change, consent scope, transport or file-write surface.
  - FAIL IF: a permission outside the ordered set appears; a second capability matches an installed
    label; a new command/capability/CSP directive appears; a pin is red/deleted/re-cut without a
    replacement assertion and a reddening control; or the editor opens without the
    acknowledgement/consent.

- [ ] **R-23 — the `order` offer schema, observe-only refusal, closed risk vocabulary and halt are
  unchanged.** Read `apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`; run the
  observe-only / offer pins (`useOrderSkillDispatch.test.tsx`, `orderDispatch.test.ts`,
  `orderScopeSeparation.test.ts`).
  - EXPECTED: the offer is exactly `action` plus optional `arguments` (no confirmation-shaped
    property); observe-only refuses every act (reads included) while permitting catalogue/
    observation reads; a run halts on the first failed/refused step and records later steps as
    not-run; the closed risk vocabulary is `read`/`changing`/`destructive` with `unknown`
    fail-closed; no second dispatch path or per-app companion skill.
  - FAIL IF: a confirmation-shaped property appears; an observe-only act is allowed; a read is
    exempted from the halt; a per-app skill or second dispatch path is added; or a risk class is
    widened/downgraded.

- [ ] **R-24 — the shipped app-mode seam (#3508/#3572) is unchanged.** Run the
  `.opencode/tests/app-mode/` regression rows (or their named pins): the bound-turn composition
  order, the four `companion.injection` facts (`appModePromptBytes`, `appModeContextBytes`,
  `appModeContextDigest`, `appModeContextOmitted`), the installed app-mode carrier, the catalogue
  scope (`orderSurfaceScopeFor`).
  - EXPECTED: the seam's rows stay green; the turn order `[grounding?, screen-context?, catalogue?,
    persona, app-mode?, user]`; the four facts; the `app-mode` reply key; the host-scope catalogue
    derivation.
  - FAIL IF: a seam row reddens on the Slice 1 tip, or the turn order / the four facts / the
    catalogue scope changed.

- [ ] **R-25 — the installed order-action carrier (#3291/#3433) is unchanged.** Run the
  `.opencode/tests/installed-order/` regression rows (or their named pins).
  - EXPECTED: the `orders` reply key, `fredo-order-step` dispatched on `installed-app-root`, the
    one-shot `respond`, the outcome halt and the `attemptedEntry` read-risk mapping stay green.
  - FAIL IF: a carrier row reddens on the Slice 1 tip, or a carrier behaviour changed.

- [ ] **R-26 — the editor package's Slice A/B behaviour is unchanged beyond the declared additions;
  and the revoke-while-open reload reading is decided by the QA-2 discrimination control (Fix Plan
  round 2).**
  Part A — re-run `.opencode/tests/tscircuit-editor-app/` rows F-1..F-42 (with the F-5 re-cut noted
  in `functional.md`).
  - EXPECTED: the honest states (F-4/F-20/F-25/F-33), the local backend lifecycle
    (F-21/F-28/F-29/F-31/F-32), the CSP allowance (F-35..F-40), the offline flow (F-26/F-34) and the
    provenance (F-42) stay green; F-5's current re-cut clauses (the seven `orderActions` rows, the app-mode /
    handler additions) read green; no other Slice A/B row reddens.
  - FAIL IF: any Slice A/B row reddens on the Slice 1 tip beyond the F-5 re-cut.

  Part B — **the QA-2 discrimination control (R-26 / F-31 revoke-while-open; authored by the QA
  Expert, executed LIVE by the Tester in the next `## Tests Runs`).** Round 1 observed: revoking
  `high-risk.local-backend` while the editor is open stops the backend and the host logs
  `reloaded the live installed-app window … label=installed-tscircuit-editor`, but the child kept
  the mounted editor (no new `installed-app serve` lines; the capture showed the edited code + PCB).
  The round-1 tested tree had a zero-diff host tree, so the reading was **unattributed** — it must
  NOT be re-labelled PASS without this control. Execute the three legs on the tested tip in this
  order and quote every reading:
  1. **Fixture control on the tip (the known-green control):** with the `qa3504-backend` fixture
     app open and its backend running (the shipped `local-backend` F-30/F-31 recipe: install
     `qa3504-backend`, grant `high-risk.local-backend`, open with `acknowledge: true`; child mirror
     via `window-a11y.ps1 -TitleLike "QA3504" -NamesOnly` reads `QA3504-MIRROR app=qa3504-backend
     declares=true mount=<id>` + `QA3504-CONFIG state=running port=P token=present`), revoke
     `high-risk.local-backend` while the window is open (`installed_app_consent_revoke { appId:
     "qa3504-backend", capability: "high-risk.local-backend" }`). EXPECTED: the host window reloads
     — a **new `mount=` id** (fresh `installed-app serve` lines for the re-created iframe) and the
     child mirror reads `state=consent_required`; `qa3504-backend-probe.ps1 -Action Listeners
     -ExeLike 'qa3504-backend\files\backend\server.exe'` → `LISTENERS=0`, `-Action Processes
     -ExeLike 'qa3504-backend'` → `PROCESSES=0`.
  2. **Editor revoke-while-open on the tip:** with `tscircuit-editor` open and its backend running
     (F-21), revoke `high-risk.local-backend` (`installed_app_consent_revoke { appId:
     "tscircuit-editor", capability: "high-risk.local-backend" }`). Read: the current-boot host log (`installed-app backend stopped` +
     `reloaded the live installed-app window … label=installed-tscircuit-editor` + any NEW
     `installed-app serve` lines for the re-created document), the probe (`-Action Listeners` →
     `LISTENERS=0`; `-Action Processes` → `PROCESSES=0`), the child UIA + native capture (the
     mounted editor or the `consent_required` shell), and the host-window state (new `mount=` id
     or not).
  3. **`origin/main` control for the same editor package (pre-Slice-1 host tree, same env recipe):**
     check out `origin/main` in a throwaway worktree/env (the same `dev-env.ps1` recipe, the same
     `<repo>/third-party-apps` addon folder — the package files are the pre-Slice-1 `main` ones),
     open `tscircuit-editor`, grant `high-risk.local-backend`, revoke while open, and record the
     SAME reading (host log serve lines / new `mount=` id / child state). Quote the tree SHA and
     the package files it served.
  - **DECISION RULE (written on the row — apply it mechanically, quote the three readings):**
    - **fixture GREEN on the tip AND editor RED identically on the tip and `origin/main`** →
      pre-existing host behaviour (the #3504 reload leg for the editor window), **not a Slice-1
      regression**: R-26 reads **PASS on the preservation reading** with the control quoted and the
      finding disclosed in the verdict (routed to the Orchestrator/PO as a pre-existing host defect
      — no new backlog issue is created from within the spec).
    - **editor GREEN on `origin/main` and RED on the tip** → **Slice-1 regression**: the round's
      verdict records **FAIL** and the developer owns the package-side fix in the next step (no
      product change is pre-authorized here on a guess).
    - **fixture RED on the tip** → **host regression from ST-4/ST-5** must be fixed before testing.
  - FAIL IF: R-26 is re-labelled PASS without all three readings quoted; a reading is taken on a
    tree that is not the tested commit (`origin/main` leg excepted, with its SHA quoted); or the
    decision rule is not applied to the readings taken. **Non-goals:** no speculative edit to
    `commands_consent.rs` / host reload code unless the control proves a Slice-1 regression.

- [ ] **R-27 — docs retention: the retained statements stay accurate (RE-CUT by Spec #3587,
  Slice 2B-2).** Read `docs/SECURITY.md` (`:65` app-mode-as-data; `:237,240,261` installed
  boundary; the companion-orders section), `docs/authoring-applications.md`
  §3.1/§3.1.4/§3.2, `docs/ARCHITECTURE.md`, `docs/FAQ.md`; `git diff origin/main HEAD --stat --
  docs/`.
  - EXPECTED: the retained sentences survive unedited; the `docs/` diff is only
    `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/FAQ.md` (the Slice 2B-2 re-cut);
    `docs/THIRD_PARTY_NOTICES.md` and `docs/authoring-applications.md` are unchanged.
  - FAIL IF: a retained sentence was removed or falsified; or an unexpected doc changed.

- [ ] **R-28 — the prior suites' overlapping rows stay green, with the round-2 re-cuts applied.**
  Run the suites named below (or their named pins inside `cargo test --lib` and `pnpm --filter
  @fredo/ui test:run`).
  - EXPECTED: `app-mode`, `installed-order`, `order-loop`, `order-run`, `order-run-model`,
    `order-confirmation`, `order-classification`, `local-backend`, `installed-apps-host`,
    `installed-apps-disclosure`, `installable-apps`, `companion-teleport-binding` regression rows
    green on the Slice 1 tip; and the round-2 QA re-cuts read green as re-cut:
    `installed-apps-host` **F-46** (silent fixture settles `step-timeout` at the act-leg bound
    `BEACON_RUN_TIMEOUT_MS = 6_000`, ingress `nonceAgeMs=6000`, still before the 8 000 ms
    backstop), **F-48** (read-leg bounds `BEACON_TIMEOUT_MS`/`BEACON_NONCE_TTL_MS` = 2 000
    unchanged; `BEACON_RUN_TIMEOUT_MS = 6_000` added), **R-16** (read/act timeout shapes:
    read-leg timeout `nonceAgeMs=2000`; act-leg timeout `nonceAgeMs=6000`); `installed-order`
    **F-18(c)** (read bound unchanged + the act-leg window + per-correlation nonce TTL);
    `order-run` **F-RUN-15** (withheld run settles at the act-leg bound `BEACON_RUN_TIMEOUT_MS =
    6_000`, `nonceAgeMs: 6000`); `app-intelligibility` read-leg fixtures unchanged and green (the
    read leg's `BEACON_TIMEOUT_MS` = `BEACON_NONCE_TTL_MS` = 2 000 is not moved).
  - FAIL IF: any prior suite's row reddens on the Slice 1 tip, or a prior-suite row still asserts
    the superseded 2 000 ms act-leg bound / canonical-only order read.

---

## Slice 2A (Spec #3581) — the "must not change" baseline

> Slice 2A changes: `third-party-apps/tscircuit-editor/{fredo-app.json, main.js, README.md}` (six
> rows, four editing handler arms, app-mode saved-design entries + prompt, backend/README re-cut),
> `scripts/tscircuit-app/backend/src/{main.rs,store.rs}` + the rebuilt staged
> `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` (saved-design library),
> `scripts/tscircuit-app/upstream.patch` + the regenerated `third-party-apps/tscircuit-editor/editor/**`
> (bridge v2 write/undo half), `apps/ui/src/shared/order/orderRun.ts` and
> `apps/ui/src/shared/components/companion/OrderConfirmation.tsx` (+ the two QA-owned suites), and
> `docs/ARCHITECTURE.md` + `docs/SECURITY.md`. Everything else is the no-change baseline below.
> A regression case asserts the BEHAVIOUR; a byte comparison is a control beside it (G-585).

- [ ] **R-29 — the Slice 2A boundary (RE-CUT by Spec #3584, Slice 2B-1; RE-CUT by Spec #3587,
  Slice 2B-2): no host/opencode-plugin/ui change; the one write surface is the contained export
  route; capabilities/CSP unchanged.** `git diff origin/main HEAD --stat -- apps/tauri/**
  apps/opencode-plugin/** apps/ui/**` is EMPTY; Read `INSTALLED_APP_CSP`,
  `capabilities/installed-app-commands.json`, `tauri.conf.json`; run the installed-tier pins with
  their reddening controls; re-run F-2/F-25.
  - EXPECTED: the `apps/**` diff is EMPTY (the #3584 credits artifact is already on
    `origin/main`); `INSTALLED_APP_CSP` the 8-directive baseline; the ordered 8-entry named
    permission set; both CSPs only the one appended `frame-src http://fredoapp.localhost
    fredoapp:`; `withGlobalTauri` false; the pins green; the editor opens only behind #3463 +
    #3504; no new command/capability/`core:*`/CSP/consent/transport/general file-write surface;
    the only write surface is the editor's local-backend `POST /api/exports/write` under its
    existing #3504 consent, writing only inside
    `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` with containment validation
    (F-80..F-84).
  - FAIL IF: any host, opencode-plugin or `apps/ui` path changed; a new
    capability/permission/CSP directive appears; a pin red/deleted without replacement; a write
    surface other than the contained export route appears; or the gates are bypassed.

- [ ] **R-30 — the shipped gate invariants are unchanged beyond the bounded `code` disclosure.**
  `git diff origin/main HEAD --stat -- apps/ui/src/shared/order/orderReply.ts
  apps/ui/src/shared/order/orderDispatch.ts apps/ui/src/shared/order/confirmGate.ts
  apps/ui/src/shared/order/actionRisk.ts apps/ui/src/shared/order/orderFlight.ts` EMPTY; Read
  `orderRun.ts` constants (`ORDER_RUN_MAX_STEPS = 8`, `ORDER_RUN_MAX_STEP_TEXT = 192`,
  `ORDER_RUN_PAYLOAD_ARG_NAME = 'text'`), `orderReply.ts` (`OrderRunUnrenderableCause` union, the
  refusal sentences), `apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`; run
  `pnpm --filter @fredo/ui test:run orderDispatch useOrderSkillDispatch orderScopeSeparation
  confirmGate` and the shipped offer pins.
  - EXPECTED: the five gate modules unchanged; the constants/cause union/sentences unchanged; the
    offer schema exactly `action` + optional `arguments`; observe-only refuses every act; grants
    user-minted single-use (`ORDER_GRANT_LIMIT = 20`, `ORDER_UNDO_DEPTH = 20`); one gate decision
    per run; halt on first failure with later `not-run`; `unknown` fail-closed; the shipped `text`
    payload branch and its assertions stay green unmodified (the only intended re-cut is the
    `_motionReduce` file-wide count for the backdrop clause).
  - FAIL IF: a listed module changed; a constant/sentence changed; a new cause or refusal code; an
    offer schema property; an observe-only act allowed; or an existing `text` payload assertion
    was edited.

- [ ] **R-31 — the shipped reads and the app-mode seam are unchanged; the saved-design context
  entry is additive.** Re-run the Slice 1 read rows (F-49/F-52/F-53/F-54) and the `.opencode/tests/
  app-mode/` regression rows; Read `main.js` app-mode declaration and the `fredo-order-step`
  listener.
  - EXPECTED: `tscircuit.design.read` / `tscircuit.preview.run` behave as before (declarations
    unchanged, handler arms unchanged, settle inside the act-leg `BEACON_RUN_TIMEOUT_MS = 6_000`
    window, one-shot respond); the app-mode turn order/facts/catalogue-scope rows stay green; the
    context keeps its Slice 1 keys/caps and only ADDS `design.saved`/`design.savedCount`; the one
    `fredo-order-step` listener on `document` is unchanged in shape.
  - FAIL IF: a read arm regresses (its `unchanged`/`failed`/`refused` outcomes change); an app-mode
    regression row reddens; a Slice 1 context key is removed or its cap changed; or a second
    listener/skill/dispatch path appears.

- [ ] **R-32 — save/load leave the existing data flow intact; notices/credits artifacts are
  carried on `origin/main` and zero-diff here (RE-CUT by Spec #3584, Slice 2B-1; RE-CUT by
  Spec #3587, Slice 2B-2).** Re-run F-28 (editor save/load via `/api/files/*`) and F-42; `git
  diff origin/main HEAD --stat -- third-party-apps/tscircuit-editor/provenance.json
  third-party-apps/tscircuit-editor/NOTICE docs/THIRD_PARTY_NOTICES.md
  apps/ui/src/applications/settings-app/credits/credits.generated.ts` EMPTY; run `pnpm --filter
  @fredo/ui test:run -- src/applications/settings-app/credits`; list the backend data dir; check
  `scripts/tscircuit-app/backend/Cargo.toml`.
  - EXPECTED: the existing editor save/list/get flow and `designs/default.json` shape unchanged;
    `designs/saved/<designId>.json` layout unchanged; the export route writes only under
    `exports/<designId>/<exportId>/` when an export is written (not on the save/load flow); the
    #3584 notices/credits co-change is already on `origin/main` and byte-identical on this slice
    (F-61), `provenance.json` byte-identical and the credits staleness gate green; the backend
    crate std-only; the 40-hex upstream commit one value across the five places.
  - FAIL IF: the `/api/files/*` flow regresses or `designs/default.json` changes shape; a write
    lands outside `exports/<designId>/<exportId>/` (or `designs/`); a notice/credits/provenance
    path changed on this slice; the credits gate is red; or a crate dependency is added.

- [ ] **R-33 — docs retention: the retained Slice 1/2A statements survive; `docs/authoring-applications.md`
  is unchanged (RE-CUT by Spec #3587, Slice 2B-2).** Read `docs/SECURITY.md` (`:65`
  app-mode-as-data, companion-orders section, installed boundary), `docs/authoring-applications.md`
  §3.1/§3.1.4/§3.2, `docs/ARCHITECTURE.md`, `docs/FAQ.md`; `git diff origin/main HEAD --stat --
  docs/`.
  - EXPECTED: the retained Slice 1/2A contract sentences survive (addon-folder/registry
    resolution, `BEACON_RUN_TIMEOUT_MS = 6_000` vs read-leg 2 000, the `runPreview()` error wiring,
    no new transport/capability/consent, the #3463/#3504 gates, the bounded `code` disclosure);
    the `docs/` diff is exactly `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/FAQ.md`
    (F-59/F-100..F-104); `docs/authoring-applications.md`, `docs/THIRD_PARTY_NOTICES.md`,
    `docs/CLI_GUIDE.md`, `docs/SETUP.md` unchanged.
  - FAIL IF: a retained sentence was removed or falsified; a superseded Slice 1/2A sentence
    survives as the present claim; or an unexpected doc changed.

- [ ] **R-34 — the prior suites' overlapping rows stay green with the Slice 2A re-cuts applied.**
  Run the named suites (or their named pins inside `pnpm --filter @fredo/ui test:run` and the
  committed sweep): `app-mode`, `installed-order`, `order-loop`, `order-run`, `order-run-model`,
  `order-confirmation`, `order-classification`, `terminal-order`, `local-backend`,
  `installed-apps-host`, `installable-apps`, `companion-teleport-binding`.
  - EXPECTED: their regression rows green on the Slice 2A tip; the QA re-cuts read green as
    re-cut: `order-confirmation` **F-CF-3** (the 192 bound covers non-`code` args; a second payload
    is `text` OR `code`; the code bound 16 384 bytes/16 385 refused), **F-CF-5** (code payload
    rendering unit row), its **A11Y-REDUCED-MOTION** row (both dialog slots); `order-run-model`
    **F-RM-3** (THREE declared bounds: 8 steps / 192 painted chars / 16 384 code bytes; payload
    step `text` OR `code`), **F-RM-6** (code-bound unit row); the re-cut `tscircuit-editor-app`
    rows F-5/F-43/F-44/F-46/F-51/F-55/F-57/F-58/F-59/F-60/F-61/F-62; `order-run` and
    `terminal-order` unchanged (the shipped `text` payload branch is the control); the purity sweep
    green with its positive control.
  - FAIL IF: any prior suite's row reddens on the Slice 2A tip; a prior row still asserts the
    superseded two-row/read-only/no-write-method world; or an unchanged suite unexpectedly reddens
    (route it to its owner, never edit it in the round).

---

## Slice 2B-1 (Spec #3584) — the "must not change" baseline

> Slice 2B-1 changes exactly the 8 landing-set files: `scripts/tscircuit-app/backend/src/main.rs`
> and `store.rs` (the `POST /api/exports/write` route + containment validation),
> `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` (rebuilt/staged),
> `scripts/tscircuit-app/upstream.patch` (bridge v3 `exportManufacture` + the bundled converters +
> `globalThis.tscircuitDynamicImportResolver` seam), the regenerated
> `third-party-apps/tscircuit-editor/editor/**`, `third-party-apps/tscircuit-editor/NOTICE`,
> `docs/THIRD_PARTY_NOTICES.md` §8 and the hash-only regenerated
> `apps/ui/src/applications/settings-app/credits/credits.generated.ts`. Everything else is the
> no-change baseline below. A regression case asserts the BEHAVIOUR; a byte comparison is a
> control beside it (G-585).

- [ ] **R-35 — the third-party boundary, ACL, CSP and consent model stay no wider than before
  (RE-CUT by Spec #3587, Slice 2B-2).** `git diff origin/main HEAD --stat -- apps/tauri/**
  apps/opencode-plugin/** apps/ui/**` EMPTY; Read `scheme.rs` `INSTALLED_APP_CSP`,
  `capabilities/installed-app-commands.json`, `tauri.conf.json`,
  `docs/authoring-applications.md`; run the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`); re-run F-2/F-25.
  - EXPECTED: zero `apps/**` diff; `INSTALLED_APP_CSP` the 8-directive baseline byte-identical;
    `installed-app-commands.json` the ordered 8-entry named set byte-identical; both CSPs carry
    only the one appended `frame-src http://fredoapp.localhost fredoapp:`; `withGlobalTauri`
    false; `docs/authoring-applications.md` byte-identical; every pin green with its reddening
    control; no new command, capability, `core:*` grant, CSP directive, consent scope or second
    dispatch path; the editor opens only behind #3463 + #3504; the seven declared rows are
    app-local.
  - FAIL IF: any `apps/**` path changed; a capability/permission/CSP directive/command is added; a
    pin is red/deleted/re-cut without a replacement assertion and a reddening control; or a gate
    is bypassed.

- [ ] **R-36 — the backend's existing routes, error envelope, auth gate, loopback bind and
  std-only crate are unchanged.** Re-run the harness's control cases (`health-*`, `preflight-*`,
  `refusals-*`) and F-75/F-80..F-84; Read `scripts/tscircuit-app/backend/Cargo.toml` (no
  `[dependencies]`), `main.rs` `route()` + `is_offline_family` (no `circuit-json-to-*` added), and
  `store.rs` (existing saved-design functions unchanged; new `write_export` / `EXPORTS_DIR` added);
  run `cargo check --manifest-path scripts/tscircuit-app/backend/Cargo.toml` (zero warnings) and
  the ST-3 build record.
  - EXPECTED: `GET /api/health` 200 with token / 401 without; all existing routes and their
    responses unchanged; the existing error envelope and error_code vocabulary (`unauthorized`,
    `invalid_request`, `not_found`, `offline_unavailable`, `payload_too_large`, `internal_error`)
    — no new error_code; `designs/default.json` + `designs/saved/<id>.json` + `/api/files/*` +
    `/api/designs/*` behaviour unchanged; bind `127.0.0.1:<port>`; crate std-only, zero warnings,
    no `#[allow]`; no new `is_offline_family` member.
  - FAIL IF: an existing route's status/body changed; a new error_code appears; a dependency or
    `#[allow]` is added; a non-loopback bind appears; or `is_offline_family` is widened.

- [ ] **R-37 — the declared order rows, the export handler arm, the catalogue and the order gate
  (RE-CUT by Spec #3587, Slice 2B-2).** Re-run the seam harness
  `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` then
  the subject run (`CASES=40 FAILED=0 EXITCODE=0`); re-run F-63/F-65/F-68/F-43/F-44/F-55/F-56/
  F-100..F-114; `git diff origin/main HEAD --stat --
  apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs apps/ui/src/shared/order
  apps/ui/src/shared/components/companion` EMPTY.
  - EXPECTED: the SEVEN-row manifest (`orderActionCount: 7`, incl. `tscircuit.export.manufacture`
    and the export handler arm); the six pre-existing rows and six pre-existing handler arms
    unchanged; `tscircuit.board.fabricate` refused `{status:'refused', detail:'action_not_declared'}`;
    the `order` offer schema, observe-only refusal, closed risk vocabulary, user-minted single-use
    grant, one gate decision per run and halt-with-`not-run` unchanged; the bounded `code`
    disclosure and its pins unchanged; the gate modules unchanged.
  - FAIL IF: the manifest or `main.js` regresses to six rows or loses the export arm; a
    catalogue/handler case reddens; or a gate invariant/pin changed. (The stale
    README/ARCHITECTURE/FAQ sentences are re-cut by this slice — F-59/F-60/F-100..F-104, not a
    FAIL on this row.)

- [ ] **R-38 — the notice lists, §8 field table, credit entries and credits generator are not
  corrupted; the #3584 converter co-change is carried on `origin/main` and zero-diff here
  (RE-CUT by Spec #3587, Slice 2B-2).** Read `third-party-apps/tscircuit-editor/NOTICE`,
  `docs/THIRD_PARTY_NOTICES.md` §§1–8, `apps/ui/src/applications/settings-app/credits/credits.generated.ts`;
  run `git diff origin/main HEAD --stat -- scripts/generate-credits.mjs
  apps/ui/src/applications/settings-app/credits/__tests__/creditsGenerator.test.ts
  apps/ui/src/applications/settings-app/credits/credits.generated.ts
  docs/THIRD_PARTY_NOTICES.md third-party-apps/tscircuit-editor/NOTICE` (EMPTY on this slice);
  run `pnpm --filter @fredo/ui test:run -- src/applications/settings-app/credits`.
  - EXPECTED: the existing 87 notice entries and §8's component/MIT field rows survive intact;
    the converter entries and count sentences are already on `origin/main` and byte-identical on
    this slice (F-61); §§1–7 are byte-identical; `CREDIT_ENTRIES` is still the exact six entries
    and `FREDO_LICENCE`/`DOOM_TRADEMARK` byte-identical; the generator and its test are unchanged;
    the credits suite is green.
  - FAIL IF: an existing notice line was edited/removed; the count sentence and list disagree; a
    §1–§7 hunk changed; a `CREDIT_ENTRIES` row changed/added; a notice/credits artifact changed on
    this slice; the generator/test changed; or the credits suite is red.

- [ ] **R-39 — the editor bundle rebuild and the backend staging scripts are unchanged and the
  artifacts stay identified.** `git diff origin/main HEAD --stat --
  scripts/tscircuit-app/build-tscircuit-app.mjs scripts/tscircuit-app/build-backend.ps1
  scripts/tscircuit-app/backend/Cargo.toml third-party-apps/tscircuit-editor/provenance.json`
  EMPTY; Read the posted `## Developer ST-2 — verification` and `## Developer ST-3 —
  verification` comments on issue **#3584** (the build records; this slice's own ST-2/ST-3 are the
  README/docs re-cut); run F-78/F-85.
  - EXPECTED: the build scripts, Cargo manifest and `provenance.json` are unchanged; the #3584
    ST-2 comment records exit 0, the pinned upstream commit, the bundle within 4,096 entries /
    256 MiB / 64 MiB per file, the absence scan 0 hits; the #3584 ST-3 comment records
    `EXE_SHA256` equal to the harness's `EXE_SHA256` and `RESULT=OK`/`ZIP_BUDGET_WITHIN`; the
    40-hex upstream commit is one value across the five places.
  - FAIL IF: a build script/manifest/provenance file changed; a build comment is absent or
    non-zero; the staged binary sha differs; or the bundle is over budget / hand-edited.

- [ ] **R-40 — the prior suites' overlapping rows stay green with the 2B-2 re-cuts applied
  (RE-CUT by Spec #3587, Slice 2B-2).**
  Run the named suites (or their named pins inside `cargo test --lib` and `pnpm --filter @fredo/ui
  test:run`): `local-backend`, `installed-apps-host`, `installable-apps`, `installed-order`,
  `app-mode`, `order-loop`, `order-run`, `order-run-model`, `order-confirmation`,
  `order-classification`, `terminal-order`, `companion-teleport-binding`, `settings`,
  `webview-security-boundary`, and this suite's `functional.md` / `smoke.md` / `regression.md`.
  - EXPECTED: their regression rows green on the Slice 2B-2 tip; the QA re-cuts read green as
    re-cut (`tscircuit-editor-app` F-5/F-43/F-44/F-51/F-55/F-57/F-58/F-59/F-60/F-61/F-62/F-63/
    F-65/F-66/F-68/F-76/F-77/F-78/F-93/F-95/F-DOC-4 and R-1/R-12/R-17/R-21/R-27/R-29/R-32/R-33/
    R-35/R-37/R-38, S-17/S-18/S-20/S-21/S-25, S-30..S-33, E-29, E-44..E-46); the unchanged suites
    (gate, app-mode, order loop, settings, theming, security boundary) stay green with their
    reddening controls.
  - FAIL IF: any prior suite's row reddens on the Slice 2B-2 tip; a row still asserts the
    superseded "six rows / no export action / bridge v2 only / notices byte-identical on the diff"
    world; or an unchanged suite unexpectedly reddens (route it to its owner, never edit it in the
    round).

---

## Slice 2B-2 (Spec #3587) — the "must not change" baseline

> Slice 2B-2 changes exactly the six landing-set files: `third-party-apps/tscircuit-editor/fredo-app.json`
> (seventh `orderActions` row), `third-party-apps/tscircuit-editor/main.js` (export arm, constants,
> extended token lists), `third-party-apps/tscircuit-editor/README.md`,
> `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/FAQ.md`. Everything else is the no-change
> baseline below. A regression case asserts the BEHAVIOUR; a byte comparison is a control beside
> it (G-585).

- [ ] **R-41 — the third-party boundary, ACL, CSP, consent and `docs/authoring-applications.md`
  stay unchanged.** `git diff origin/main HEAD --stat -- apps/tauri/** apps/opencode-plugin/**
  apps/ui/**` EMPTY; Read `scheme.rs` `INSTALLED_APP_CSP`,
  `capabilities/installed-app-commands.json`, `tauri.conf.json`; run the installed-tier pins
  (`exactly_one_capability_reaches_the_installed_tier`,
  `every_other_capability_matches_no_installed_label`,
  `the_host_csp_frames_only_the_fredoapp_origin`,
  `the_local_backend_adds_no_command_no_capability_no_permission`,
  `the_csp_is_the_baseline_plus_one_exact_port`,
  `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`); re-run F-2/F-25; `git diff
  origin/main HEAD --stat -- docs/authoring-applications.md` EMPTY.
  - EXPECTED: zero `apps/**` diff; `INSTALLED_APP_CSP` the 8-directive baseline byte-identical;
    `installed-app-commands.json` the ordered 8-entry named set byte-identical; both CSPs only
    the one appended `frame-src http://fredoapp.localhost fredoapp:`; `withGlobalTauri` false;
    `DISPATCH_TABLE` 8 rows; every pin green with its reddening control; `docs/authoring-applications.md`
    byte-identical; the editor opens only behind #3463 + #3504; the seven rows all app-local.
  - FAIL IF: any `apps/**` path or `docs/authoring-applications.md` changed; a new
    command/capability/permission/CSP directive/consent scope appears; a pin red/deleted without
    replacement; or a gate is bypassed.

- [ ] **R-42 — the six pre-existing order rows and handler arms are byte/behaviour-identical; the
  gate and the offer schema are unchanged.** Re-run the harness
  `node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest` then
  the subject run (`CASES=40 FAILED=0 EXITCODE=0`); read `fredo-app.json` rows 0..5 and `main.js`
  arms; `git diff origin/main HEAD --stat --
  apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs apps/ui/src/shared/order
  apps/ui/src/shared/components/companion` EMPTY; run `pnpm --filter @fredo/ui test:run
  orderDispatch useOrderSkillDispatch orderScopeSeparation confirmGate orderRun`.
  - EXPECTED: the six pre-existing rows unchanged (id/label/description/risk/undoable/args/
    consequence/order/no `hostAction`); the six pre-existing handler arms behave as before (the
    prior 34 harness cases green inside the 40); `order_offer.rs` and the gate modules unchanged;
    the `order` offer schema exactly `action` + optional `arguments`; observe-only refusal, closed
    risk vocabulary (`unknown` fail-closed), user-minted single-use grant, one gate decision per
    run, halt-with-`not-run`, the bounded `code` disclosure and its bound unchanged; the gate
    suites green with executed counts.
  - FAIL IF: a pre-existing row or arm regressed; a gate module/constant/sentence changed; an
    offer property appears; observe-only is bypassed; or a gate test reddens/skips.

- [ ] **R-43 — provenance, notices, credits, build scripts and the staged backend artifacts are
  untouched on this slice.** `git diff origin/main HEAD --stat --
  third-party-apps/tscircuit-editor/provenance.json third-party-apps/tscircuit-editor/NOTICE
  docs/THIRD_PARTY_NOTICES.md apps/ui/src/applications/settings-app/credits/credits.generated.ts
  scripts/generate-credits.mjs
  apps/ui/src/applications/settings-app/credits/__tests__/creditsGenerator.test.ts
  scripts/tscircuit-app/build-tscircuit-app.mjs scripts/tscircuit-app/build-backend.ps1
  scripts/tscircuit-app/backend/Cargo.toml
  third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe
  third-party-apps/tscircuit-editor/editor` EMPTY; run `pnpm --filter @fredo/ui test:run --
  src/applications/settings-app/credits`.
  - EXPECTED: zero diff on every listed artefact; the 40-hex upstream commit is one value across
    the build script, `provenance.json`, `NOTICE`, §8; the credits gate is green; the #3584 staged
    backend and regenerated editor bundle are byte-identical (no rebuild owed on this slice).
  - FAIL IF: any provenance/notice/credits/build/bundle path changed on this slice; the commit
    differs between places; or the credits gate is red.

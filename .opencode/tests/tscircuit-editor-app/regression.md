# tscircuit-editor-app — Regression Test Cases

> The "must not change" baseline for Spec #3505 (Slice A), plus the prior suites whose surface
> overlaps this feature. A regression case asserts the BEHAVIOUR (the path still works); a byte
> comparison is a control beside it, never the proof (G-585).

## The no-change baseline

- [ ] **R-1 (NFR-1) — no host file changed; the regenerated credits artifact is the one allowed
  `apps/ui` diff.** `git diff origin/main HEAD --stat` over
  `apps/tauri/src-tauri/src/applications/installed_apps/`, `apps/tauri/src-tauri/capabilities/` and
  `apps/tauri/src-tauri/tauri.conf.json` is empty (zero changed host files), and the `apps/ui/` diff
  is **exactly** `apps/ui/src/applications/settings-app/credits/credits.generated.ts` (the regenerated
  credits artifact co-changed with the `docs/THIRD_PARTY_NOTICES.md` §8 append). The artifact's
  header `sha256` value and `CREDITS_SOURCE.docSha256` equal the current EOL-normalised
  `docs/THIRD_PARTY_NOTICES.md` SHA-256, and `pnpm --filter @fredo/ui test:run` is green (the credits
  staleness gate). The plan adds a third-party app package, one product doc entry, and that one
  regenerated artifact only; no host capability, window, CSP or other UI change is owed.
  - FAIL IF: any host file changed; any `apps/ui` path other than `credits.generated.ts` changed
    (e.g. a per-document CSP allowance, a capability entry, or a settings/launcher edit for this
    app); the artifact hash does not match the current doc; or the credits gate is red.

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

- [ ] **R-12 — the repo's existing docs are unchanged beyond §8.** `git diff origin/main HEAD --stat -- docs/`
  shows only `docs/THIRD_PARTY_NOTICES.md` (the appended §8); no other product doc is edited; the
  retained `docs/SECURITY.md` / `docs/ARCHITECTURE.md` / `docs/authoring-applications.md` statements
  survive unedited.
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
- [ ] **R-17 — the shipped docs keep the retained baseline claims beyond the re-cut sentences.**
  Read `docs/SECURITY.md`, `docs/authoring-applications.md`, `docs/ARCHITECTURE.md`; quote the
  retained sentences (the declared local-backend contract, the no-OS-sandbox disclosure, the exact
  port / never `:*` / never a second origin rule, the declaration pin rule).
  - EXPECTED: the retained sentences survive unedited; the re-cut sentences (the "only `connect-src`
    changed" / "own entry document" claims) are rewritten in the same commit as the policy change
    (F-38); `docs/FAQ.md` unmodified.
  - FAIL IF: a retained baseline sentence was removed or rewritten, or a falsified sentence survives.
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

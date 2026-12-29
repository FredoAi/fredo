# local-backend — Regression Test Cases

> The "must not change" baseline for Spec #3504, plus the prior suites whose surface overlaps this
> feature. A regression case asserts the BEHAVIOUR (the path still works); a byte comparison is a
> control beside it, never the proof (G-585).

## The no-change baseline

- [ ] **R-1 (AC5) — `INSTALLED_APP_CSP` is byte-identical.** Read `apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs` `INSTALLED_APP_CSP`; quote it; `cargo test` the `scheme.rs` constant pin (`the_csp_string_is_the_plans…`) and `installed_app_csp_for(None) == INSTALLED_APP_CSP`.
  - FAIL IF: the constant differs by a byte, or `installed_app_csp_for(None)` differs from it.

- [ ] **R-2 (AC5; RE-CUT by Spec #3502) — `apps/tauri/src-tauri/tauri.conf.json` is changed by exactly ONE appended directive and nothing else.** Read `app.security.csp`, `app.security.devCsp` and `app.withGlobalTauri`; both host policies carry the one appended `frame-src http://fredoapp.localhost fredoapp:` (`INSTALLED_HOST_FRAME_SRC` — no wildcard, no `'self'`, no second origin), every other directive byte-identical to the pre-change shape, and `app.withGlobalTauri` is `false`.
  - FAIL IF: any directive beyond the one appended `frame-src` changed, a `frame-src` carries a wildcard / `'self'` / a second origin, or `withGlobalTauri` changed.

- [ ] **R-3 (AC4; RE-CUT by Spec #3502) — `capabilities/installed-app-commands.json` carries the ordered 8-entry named companion-host set, and the local backend adds nothing to it.** Read the file: `windows: ["installed-*"]`, no `webviews`, no `remote`, `permissions` exactly the ordered 8-entry named companion-host set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist) and no `local_backend` / `installed-app-backend` permission (`high-risk.local-backend` is host-only); `cargo test` `the_local_backend_adds_no_command_no_capability_no_permission` and `exactly_one_capability_reaches_the_installed_tier` green.
  - FAIL IF: a local-backend permission appears in the installed capability, a permission outside the ordered named set appears, or a second capability matches an installed label.

- [ ] **R-4 (AC4) — `COMMAND_MANIFEST` and `permissions/app/default.toml` gain nothing.** Read both; `cargo test` `the_local_backend_adds_no_command_no_capability_no_permission` and `every_registered_command_is_in_the_manifest`.
  - FAIL IF: a `local_backend` / `installed_app_backend_*` command appears, or a new grant appears.

- [ ] **R-5 (AC5) — `DISPATCH_TABLE` is the unchanged 8-row ordered set; `spawn_terminal_session` unchanged.** `cargo test` the dispatch-table test; read `dispatch.rs:91-100`.
  - FAIL IF: a row is added, removed or reordered, or the banned-action list changed.

- [ ] **R-6 (AC4) — the refusal vocabularies are frozen.** `CapabilityRefusalCode` six (ordered); `InstalledAppRefusalCode` 22; the `LocalBackendRefusalCode` four are a SEPARATE vocabulary reported only in the `backend` document.
  - FAIL IF: a code is added to either frozen set, or a local-backend refusal is reported as an `InstalledAppRefusalCode`.

- [ ] **R-7 (#3463) — the third-party warning + recorded acknowledgement gate is unchanged.** With an unacknowledged id, `installed_app_open { appId }` (no `acknowledge`) returns `acknowledgement_required` and builds no window; with `acknowledge: true` it records and opens; `installed_app_install` still requires `acknowledgement: "third-party-insecure-v1"`.
  - FAIL IF: the open proceeds without acknowledgement, or the install accepts another token.

- [ ] **R-8 (#3491 / #3531) — the advisory companion security check is unchanged.** `installed_app_security_check` stays advisory, package-only, and its refusal order (`validate_archive_for_install`) is byte-identical.
  - FAIL IF: the check blocks an install, is offered for a folder-sourced app, or its refusals change order.

- [ ] **R-9 (#3503; RE-CUT by Spec #3502) — the addon-folder discovery and serve rules are unchanged.** `installed_apps_addon_folder_set` on the staged `<out>/addon-root` reports `qa3504-addon-control` valid; a declaring folder app's own `fredo-app.json` is never served; a relative traversal is refused; a folder app's `installed-<id>` window holds the same ordered 8-entry named companion-host capability set as a package app's (Spec #3502 re-cut; everything outside the named set stays ACL-refused).
  - FAIL IF: a folder rule changed, or the declaration file is served.

- [ ] **R-10 — the guard pins stay green.** `cargo test`: `exactly_one_capability_reaches_the_installed_tier`, `every_other_capability_matches_no_installed_label`, `audit_folder_source_boundary`, `audit_installed_window_build` (re-cut by Spec #3502: exactly one `WebviewWindowBuilder::new` site, one `WebviewUrl::App(` carrying `installed_app_host_route(`, zero `WebviewUrl::External(`), `the_host_csp_frames_only_the_fredoapp_origin`, `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`, and the #3146/#3383/#3503 pins named in the plan.
  - FAIL IF: any is red, deleted, or re-cut without a replacement assertion and a reddening control.

- [ ] **R-11 — a legacy `record.json` without `manifestSha256` still lists and reads its manifest.** Remove `manifestSha256` from an installed non-declaring control's `record.json`; list installed apps; open it.
  - FAIL IF: the app stops listing or its manifest stops reading (a legacy record must not regress).

- [ ] **R-12 (AC5; RE-CUT by Spec #3502) — a non-declaring app is unchanged.** The controls (F-3) open with the baseline policy, no `backend` key, no note, no spawn; the installed tier still holds the ordered 8-entry named companion-host capability set (Spec #3502 re-cut).
  - FAIL IF: any of those appears.

- [ ] **R-13 (AC5) — in-build apps are unaffected.** Open an in-build app window; its config carries no `backend` key; the built-in window class keeps its permission set (`permissions/app/default.toml` gains nothing).
  - FAIL IF: an in-build app's config gains a `backend` key, or the built-in grant changes.

- [ ] **R-14 — the Settings consent shell is unchanged; the status line gains the per-capability fallback.** `InstalledAppsSettings.tsx` is NOT replaced and no new component or layout is added: the shell/row structure is unchanged, the new row is data-driven (`CAPABILITY_IDS` + `CAPABILITY_CONSENT_COPY`), the existing testids (`installed-apps-consent-section`, `installed-apps-consent-row`, `installed-apps-consent-grant`, `installed-apps-consent-revoke`) are reused unchanged. The ONE edit ST-6 makes in `InstalledAppsSettings.tsx` is the status-line fallback: `copy.grantedNote ?? CONSENT_ENABLED_LINE` (allowed) / `copy.blockedNote ?? CONSENT_BLOCKED_LINE` (not allowed), with the status line carrying `data-testid="installed-apps-consent-status"` and `data-status-source` of `capability` or `shared`.
  - FAIL IF: a new component or layout is added, an existing row's structure or testids change, the fallback is not the shipped `??` expression, or the status line lacks `installed-apps-consent-status` / `data-status-source`.

- [ ] **R-14a — the shipped shared status lines are byte-identical for a capability with no note (G-469 control).** Read the `installed-apps-consent-status` line on a no-note capability's row — `high-risk.database-query` on `qa3504-note-control` (F-41), and the shipped `high-risk.database-reset` / `high-risk.process-spawn` rows where installed — before and after Allow.
  - EXPECTED: `data-status-source="shared"`; before Allow the text is byte-identically `The application's requests for this are refused until you allow it.` (`CONSENT_BLOCKED_LINE`); after Allow it is byte-identically `The application can use this from its next request. No restart needed.` (`CONSENT_ENABLED_LINE`); no capability note leaks onto another capability's row.
  - FAIL IF: the shared line drifts by a character, a no-note row carries `data-status-source="capability"` or a note sentence, or `high-risk.local-backend`'s note appears on another row.

- [ ] **R-15 — `docs/FAQ.md` is retained.** No edit; its one-command and no-whole-file-pin answers stay true and point at SECURITY.md.
  - FAIL IF: the FAQ was edited or an answer is falsified.

- [ ] **R-16 — the retained doc sentences survive.** `docs/SECURITY.md:245` (`The precondition any file-writing capability must meet.`), `:231`, `:251`; `docs/ARCHITECTURE.md:1593`; `docs/authoring-applications.md` §1.6.
  - FAIL IF: a retained sentence was rewritten or removed.

- [ ] **R-17 — the run leaves no orphan and no stale port.** After the round's last close, `-Action Processes -ExeLike 'qa3504'` prints `PROCESSES=0` and `-Action Listeners -ExeLike 'qa3504'` prints `LISTENERS=0`.
  - FAIL IF: a fixture backend survives the round.

## Prior suites whose surface overlaps (run their regression.md too)

- `.opencode/tests/installable-apps/regression.md` — the installed-tier boundary, the CSP constant, the one-command pin, the addon-folder rules (#3146/#3147/#3503).
- `.opencode/tests/installed-apps-disclosure/regression.md` — the #3463 acknowledgement gate and the warning dialog.
- `.opencode/tests/installed-apps-security-check/regression.md` — the #3491/#3531 advisory security check.
- `.opencode/tests/installed-order/regression.md` — the `orderActions` declaration (the `manifestVersion` precedent) and the installed-order pins.
- `.opencode/tests/app-intelligibility/regression.md` — the one-command claim and the `INSTALLED_APP_CSP` constant rows.
- `.opencode/tests/companion-overlay-retirement/regression.md` — the retired #3383 `companion-overlay` window class (the third window class is gone; `INSTALLED_APP_CSP` is an unchanged shipped constant — R-5). The former `.opencode/tests/companion-overlay/` suite is RETIRED in place (see its `RETIRED.md`); its shared fixtures `overlay-evidence.ps1` / `window-control.ps1` stay at their paths.
- `.opencode/tests/webview-security-boundary/regression.md` — the scheme handler's confinement and the child policy.
- `.opencode/tests/settings/regression.md` and `.opencode/tests/settings-save/regression.md` — the Third-party apps pane's consent section.
- `.opencode/tests/theming/regression.md` and `.opencode/tests/a11y-row-discipline/regression.md` — the global `:focus-visible` rule and the Button recipe focus ring.

---

## Testing round 1 (spec/3504 @ f82d8ac99d82baa326b2ca84e3d245cdd0975f93) — results

> The overlapping prior suites' full runs were not re-executed this round; the surfaces #3504 touches are covered by the rows below (the prior suites' pins that the plan names are executed inside `cargo test --lib` and `pnpm --filter @fredo/ui test:run`, both recorded in the verdict).

- **R-1 PASS.** `INSTALLED_APP_CSP` quoted from `scheme.rs:98` — 8 directives, byte-identical to the pre-change literal; `installed_app_csp_for(None)` pin green (`the_csp_is_the_baseline_plus_one_exact_port`).
- **R-2 PASS.** `tauri.conf.json` unmodified (`git diff origin/main HEAD --stat -- apps/tauri/src-tauri/tauri.conf.json` empty); `app.security.csp` / `devCsp` / `withGlobalTauri:false` quoted.
- **R-3 PASS.** `capabilities/installed-app-commands.json` quoted (one permission `allow-installed-app-invoke`, `windows: ["installed-*"]`, no `core:*`, no `webviews`); `exactly_one_capability_reaches_the_installed_tier` green.
- **R-4 PASS.** `COMMAND_MANIFEST` and `permissions/app/default.toml`: 0 hits for `local_backend` / `installed_app_backend`; `the_local_backend_adds_no_command_no_capability_no_permission` + `every_registered_command_is_in_the_manifest` green.
- **R-5 PASS.** `DISPATCH_TABLE` 8-row ordered set (`dispatch.rs:91-100`); dispatch-table ordered-exact-set test green; banned-action list unchanged; `spawn_terminal_session` unchanged.
- **R-6 PASS.** `CapabilityRefusalCode::ALL` six (`authority.rs:205`, `len==6`); `InstalledAppRefusalCode` 22; `LocalBackendRefusalCode` four (separate vocabulary reported only in the `backend` document).
- **R-7 PASS.** The #3463 gate: installs used the literal `third-party-insecure-v1`; opens used `acknowledge: true`; the `acknowledgement_required` path is pinned by the existing tests (suite run green).
- **R-8 PASS.** `installed_app_security_check` untouched; `validate_archive_for_install` shared; existing tests green.
- **R-9 PASS.** `installed_apps_addon_folder_set` on the staged `<out>/addon-root` reports 2 valid apps (`conflicts:[]`, `invalidFolders:[]`); the declaration file is never served (per-route refusal pinned in `scheme.rs` tests); the folder app's window still reaches one command.
- **R-10 PASS.** The guard pins stay green (`exactly_one_capability_reaches_the_installed_tier`, `every_other_capability_matches_no_installed_label`, `audit_folder_source_boundary`, `audit_installed_window_build`, `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening`, the overlay-class controls).
- **R-11 PASS.** A legacy record with `manifestSha256` removed still lists (`installed_apps_list` shows displayName `QA3504 Backend`) and reads its manifest; the local-backend start refuses `manifest_not_pinned` (F-19).
- **R-12 PASS.** Non-declaring controls read the baseline (F-3); the installed tier reaches one command.
- **R-13 PASS.** In-build surfaces unaffected: the main document carries no `__fredo-config`/`backend` block (S-1 DOM); `permissions/app/default.toml` gains nothing (R-4).
- **R-14 PASS.** `InstalledAppsSettings.tsx` not replaced; the new row is data-driven (`CAPABILITY_IDS` + `CAPABILITY_CONSENT_COPY`); existing testids reused; the status-line fallback is `capabilityNote ?? (allowed ? CONSENT_ENABLED_LINE : CONSENT_BLOCKED_LINE)` with `data-testid="installed-apps-consent-status"` + `data-status-source` always present.
- **R-14a PASS.** No-note control `qa3504-note-control` (`high-risk.database-query`): `data-status-source="shared"`, before Allow `The application's requests for this are refused until you allow it.`, after Allow `The application can use this from its next request. No restart needed.` — byte-identical; no capability note leaks onto another row (the `high-risk.local-backend` row kept `data-status-source="capability"` beside it).
- **R-15 PASS.** `docs/FAQ.md` retained — `git diff origin/main HEAD --stat -- docs/FAQ.md` empty.
- **R-16 PASS.** Retained doc sentences present (F-55): `SECURITY.md:245`, `:231`, `:253`; `ARCHITECTURE.md:1594`; authoring §1.6.
- **R-17 PASS.** After the last close / quit: `-Action Processes -ExeLike 'qa3504'` → `PROCESSES=0`, `-Action Listeners -ExeLike 'qa3504'` → `LISTENERS=0`.

---

## Testing round 2 (spec/3504 @ 92a563d286f98f1a6793d449bfd0ea3ef4632ca2) — regression sweep of the fixed surface

> The rework touched ONLY `InstalledAppsSettings.tsx` (+3 lines: Spinner import, `_motionReduce`, `spinner=`) and `InstalledAppsSettings.test.tsx` (+67 lines: the pin); `git diff f82d8ac 92a563d2 --stat` = 9 files (those two + 7 suite/fixture files) — **no Rust source changed**, so the round-1 Rust rows (F-16, F-32..F-36) carry on byte-identical source (disclosed).

- **R-1 .. R-13 PASS (carried).** No product source outside `InstalledAppsSettings.tsx` changed; `INSTALLED_APP_CSP`, `capabilities/installed-app-commands.json`, `COMMAND_MANIFEST`, `permissions/app/default.toml`, `DISPATCH_TABLE`, `tauri.conf.json` and the docs are byte-identical to the round-1 tested tree (diff check above). Live re-checks: the non-declaring control still reads `state=absent keys=none global=absent` with `PROCESSES=0` (S-9); the declaring app still runs its backend end to end (S-8).
- **R-14 PASS (re-driven).** `InstalledAppsSettings.tsx` still computes `capabilityNote = allowed ? copy.grantedNote : copy.blockedNote` and `statusLine = capabilityNote ?? (allowed ? CONSENT_ENABLED_LINE : CONSENT_BLOCKED_LINE)` in the status-line slot carrying `data-testid="installed-apps-consent-status"` + `data-status-source`; the same-slot control swap re-observed live (Revoke ↔ Allow) in dark and light-default.
- **R-14a PASS (re-driven).** `qa3504-note-control` (`high-risk.database-query`): `data-status-source="shared"`, before Allow `The application's requests for this are refused until you allow it.`, after Allow `The application can use this from its next request. No restart needed.` — byte-identical; the `high-risk.local-backend` rows beside it keep `data-status-source="capability"`.
- **R-15 / R-16 PASS (carried).** `docs/FAQ.md` unmodified and the retained sentences present (unchanged tree).
- **R-17 PASS (re-driven).** After the round's last close: `PROCESSES=0`, `LISTENERS=0` for `qa3504`.

# installed-apps-disclosure — Regression Tests

What must NOT change when the third-party insecurity-warning and acknowledgement gate (#3463) lands.
The pre-existing installed-application suite `.opencode/tests/installable-apps/` covers the surface
this spec extends; run its `regression.md` alongside this file.

## No-change baseline

- [ ] **R-1 — The frozen refusal vocabulary is unchanged (22 codes).** Run `cargo test --lib --locked`
  from `apps/tauri/src-tauri` and read `apps/tauri/src-tauri/src/applications/installed_apps/mod.rs`'s
  count test + `apps/ui/src/shared/installed-apps/types.ts` `INSTALLED_APP_REFUSAL_CODES`: exactly 22
  entries; no new refusal code and no copy-map edit (`refusals.ts`).
  - FAIL IF: the code list length differs or a new code appears for the disclosure gate.

- [ ] **R-2 — Installed-tier capability isolation unchanged.** `capabilities/installed-app-commands.json`
  still declares `windows: ["installed-*"]` and `permissions: ["allow-installed-app-invoke"]` only (no
  `core:*`); `cargo test --lib --locked` passes
  `capability_guard::exactly_one_capability_reaches_the_installed_tier`,
  `capability_guard::every_other_capability_matches_no_installed_label` and
  `capability_guard::control_c9_the_installed_tier_widenings_still_redden_g_o8`.
  - FAIL IF: a second capability matches `installed-*`, the installed capability gains a permission, or
    any listed test fails.

- [ ] **R-3 — `window.rs` open-window contract unchanged.** `cargo test --lib --locked` passes
  `applications::installed_apps::window::tests::the_constants_are_the_plans_values` (exactly one
  `.build()` site; `WebviewUrl::External(` present; no `WebviewUrl::App(`), and the opened document URL
  is still `<fredoapp origin>/<id>/`.
  - FAIL IF: an `App` URL variant appears or the guard test changes/fails.

- [ ] **R-4 — No new Tauri command, permission or capability entry.** Read
  `apps/tauri/src-tauri/src/runtime/command_manifest.rs` and `lib.rs` registrations: the installed-app
  commands stay `installed_app_install`, `installed_app_install_development`, `installed_apps_list`,
  `installed_app_open`, `installed_app_close`, `installed_app_disable`, `installed_app_enable`,
  `installed_app_remove`, `installed_app_invoke` plus the consent commands; no acknowledgement-specific
  command is added.
  - FAIL IF: a new command/registration/permission/capability file appears for the gate.

- [ ] **R-5 — Existing install/open lifecycle still works with the new gate.** The
  `.opencode/tests/installable-apps/` smoke + regression suites still pass, with the install/open
  invocations carrying the new contract: `installed_app_install` / `_development` now require
  `acknowledgement: "third-party-insecure-v1"`, and `installed_app_open` returns the
  `"opened" | "acknowledgement_required"` outcome.
  - FAIL IF: a pre-existing install discovery/list route breaks, or an install refuses a valid
    acknowledgement-carrying call.

- [ ] **R-6 — Built-in apps and launcher/settings surfaces unchanged (re-cut by #3503: this surface's
  LABELS moved, its STRUCTURE did not).** Open the launcher and Settings:
  the seven built-in applications still register and open; the launcher installed-apps shelf still
  hides when empty, shows each entry with `own window`, and `Send Fredo over` accessible name is still
  `send Fredo over this app`; the Settings pane still has no Open control and its success/refusal/state
  slots are unchanged when no warning/decline occurred.
  - FAIL IF: a built-in app fails to open; the shelf STRUCTURE changes, or a retained id/testid moves
    (`launcher-installed-apps-section`, `installed-apps-pane`, `settings-nav-installed-apps`); or a shelf
    or Settings label changes OTHER than by #3503's own re-cut (the `| THIRD-PARTY APPS` heading, the
    `Third-party apps` region label, and each entry's composed class clause — re-cut by #3503); or a
    refused open no longer renders its existing refusal block.

- [ ] **R-7 — Existing consent and lifecycle stores unchanged.** The consent file
  `<app_data_dir>/installed-apps-consent.json` and lifecycle file
  `<app_data_dir>/installed-apps-state.json` keep their paths/versions; the new acknowledgement store
  is a sibling (`<app_data_dir>/installed-apps-acknowledgements.json`), never inside an `<id>/` tree.
  - FAIL IF: either existing store moved or the acknowledgement store lands inside `installed-apps/`.

## Related suites to run

- `.opencode/tests/installable-apps/` — the installed-applications domain (install validation, open/
  close lifecycle, capability matrix, order surface). Its invocations need the new acknowledgement
  token and outcome contract recorded in R-5.

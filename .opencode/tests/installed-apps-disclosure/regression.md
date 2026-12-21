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

- [ ] **R-2 — Installed-tier capability boundary is the #3502 re-cut named companion-host set (re-cut
  in place by Spec #3502; the pre-widening single-permission isolation is superseded, never deleted).**
  `capabilities/installed-app-commands.json` is the ONE capability matching `installed-*`
  (`windows: ["installed-*"]`, no `webviews`, no `remote`) and its `permissions` are exactly the
  ordered 8-entry named companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
  `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
  `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every
  `core:*` entry inside the 3-entry `core:event` allowlist; `cargo test --lib --locked` passes
  `capability_guard::exactly_one_capability_reaches_the_installed_tier`,
  `capability_guard::every_other_capability_matches_no_installed_label`,
  `capability_guard::the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` and
  `capability_guard::control_c9_the_installed_tier_widenings_still_redden_g_o8`.
  - FAIL IF: a second capability matches `installed-*`, the permission list is not the exact ordered
    8-entry set, a `core:*` outside the 3-entry allowlist is accepted, a `webviews` or `remote` entry
    appears, or any listed test fails.

- [ ] **R-3 — `window.rs` open-window contract is the #3502 host-route build (re-cut in place by Spec
  #3502; the former `WebviewUrl::External` build is retired, never silently dropped).**
  `cargo test --lib --locked` passes
  `applications::installed_apps::window::tests::the_constants_are_the_plans_values` (one
  `WebviewWindowBuilder::new(` site; zero `WebviewUrl::External(`; one `WebviewUrl::App(` whose
  argument is `installed_app_host_route(`),
  `applications::installed_apps::window::tests::the_host_route_is_the_installed_app_view_and_the_id`
  (the route is `index.html?view=installed-app&id=<id>` on the `installed-<id>` label) and
  `applications::installed_apps::window::tests::the_document_url_is_the_fredoapp_origin_and_never_the_host_origin`
  (the framed document URL is still `<fredoapp origin>/<id>/`).
  - FAIL IF: a `WebviewUrl::External(` build reappears in the installed-apps sources, the route
    literal differs, the document-URL helper now returns the host route, or the guard test fails.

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

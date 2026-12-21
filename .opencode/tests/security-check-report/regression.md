# security-check-report — Regression Tests

What must NOT change when the user-visible companion security-check report (#3531, ST-4..ST-7)
lands. The installed-applications domain, the #3463 disclosure gate and the #3491 backend check
already have durable suites on `main`; run them alongside this file:

- `.opencode/tests/installable-apps/` — the installed-applications domain (install pipeline,
  refusal matrix, capability/consent matrix, open/close lifecycle, window trust boundary). Its
  **F-1.1** and **F-8.4** rows were re-cut by this spec to include the warning acknowledge and
  the report dialog step (they previously clicked install and picked straight through).
- `.opencode/tests/installed-apps-disclosure/` — the #3463 warning dialog and recorded
  acknowledgement gate. Its **F-3** row was re-cut by this spec (the install wrapper is no
  longer called on acknowledge: the check runs first and the report's install action calls the
  wrapper). **F-1, F-4, F-31** remain true unchanged.
- `.opencode/tests/installed-apps-security-check/` — the #3491 backend contract suite
  (`installed_app_security_check`, report shapes, closed reasons, sanitizer, registration/ACL).
  Unchanged by this spec; its rows are the live control for the report value the dialog renders.

## No-change baseline

- [ ] **R-1 — The frozen refusal vocabulary is unchanged (22 codes), and the advisory result is not one of them.**
  `cargo test --lib --locked` from `apps/tauri/src-tauri`: quote the green
  `applications::installed_apps::tests::all_codes_are_exactly_the_frozen_set` and
  `applications::installed_apps::manifest::tests::the_frozen_refusal_vocabulary_gains_no_code`.
  Enumerate `InstalledAppRefusalCode::ALL` (`applications/installed_apps/mod.rs`) and the TS
  mirror `INSTALLED_APP_REFUSAL_CODES` (`apps/ui/src/shared/installed-apps/types.ts`): **22**
  entries each, identical wire strings; none of `pass`, `not_pass`, `could_not_complete` is a
  member; `InstalledAppSecurityResult` appears in neither `InstalledAppRefusalCode` nor
  `InstalledAppError`; no copy map entry was added for the advisory result.
  - FAIL IF: a count differs from 22, a wire string changed or appeared, the TS mirror moved, or
    the advisory vocabulary entered the refusal enum/error/copy map.

- [ ] **R-2 — The #3463 warning dialog is untouched.**
  Read `apps/ui/src/shared/installed-apps/ThirdPartyWarningDialog.tsx`: its six copy constants
  (`THIRD_PARTY_WARNING_TITLE`, `THIRD_PARTY_WARNING_BODY`,
  `THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL`, `THIRD_PARTY_WARNING_DECLINE_LABEL`,
  `THIRD_PARTY_INSTALL_DECLINED_SENTENCE`, `THIRD_PARTY_OPEN_DECLINED_SENTENCE`) and its test
  ids (`third-party-warning-dialog/-title/-body/-acknowledge/-decline`) are unchanged, and the
  file is not edited by ST-4..ST-7. `pnpm --filter @fredo/ui test:run` keeps
  `ThirdPartyWarningDialog.test.tsx` green and the launcher
  `LauncherInstalledAppsSection.ackGate.test.tsx` untouched.
  - FAIL IF: a warning copy constant, test id, role (`alertdialog`), focus contract or
    busy/Escape behaviour changed, or either suite fails.

- [ ] **R-3 — The warning-decline strip and sentence stay byte-identical, and the report-decline strip is a different member.**
  Read `InstalledAppsSettings.tsx`: the `installDeclined` verdict branch renders
  `installed-apps-install-declined` (`role="alert"`) with `THIRD_PARTY_INSTALL_DECLINED_SENTENCE`
  (`Nothing was installed — you declined the third-party app warning.`); the new report-decline
  member is `installed-apps-security-declined` with `SECURITY_REPORT_DECLINED_SENTENCE`
  (`Nothing was installed — you chose not to install this package.`); the two sentences are never
  interchanged. Live control: F-11 and F-13 in `functional.md`.
  - FAIL IF: the warning sentence or test id changed, the report-decline sentence renders on the
    warning-decline path (or vice versa), or two verdict members render at once.

- [ ] **R-4 — Existing install commands keep their exact command sets, arg shapes and behaviour.**
  `cargo test --lib --locked` passes
  `applications::installed_apps::commands_install::tests::the_module_owns_exactly_the_two_install_commands`
  (exactly 2 `#[tauri::command]` fns: `installed_app_install`, `installed_apps_list`; arg shape
  `archive_path: Option<String>` + `acknowledgement: InstallAcknowledgement`),
  the single-command guard in `commands_development.rs`, and the `installed_app_security_check`
  guard in `commands_security.rs`. `client.test.ts` keeps the two install wrappers invoking
  `installed_app_install` / `installed_app_install_development` with
  `acknowledgement: 'third-party-insecure-v1'` (and `archivePath` when supplied). No Rust,
  command, permission, capability, schema or manifest change is in this slice.
  - FAIL IF: any command module's command count or arg shape changes, a new command or
    permission is added, or a listed test fails or was renamed.

- [ ] **R-5 — Existing install refusals, success feedback and management surfaces are unchanged.**
  The `.opencode/tests/installable-apps/` refusal rows (F-3.x) still pass with the same codes,
  order and details; the success strip (`installed-apps-install-success`,
  `installSuccessSentence` / `installDevelopmentSuccessSentence`) still renders on a completed
  install; `installed-apps-refusal` (`data-refusal-code`) and `installed-apps-action-refusal`
  are unchanged; the installed-apps list, lifecycle toggle, removal, consent/grants and the
  addon-folder block are untouched. Live control: F-10, F-14 and the installable-apps suite.
  - FAIL IF: a refusal code/order/detail changes, a success sentence changes, or a management
    surface is altered.

- [ ] **R-6 — The installed tier's capability is the Spec #3502 re-cut ordered 8-entry named
  companion-host set, and no capability grants `allow-installed-app-security-check`.**
  Read `apps/tauri/src-tauri/capabilities/installed-app-commands.json`: `windows`
  `["installed-*"]`, no `webviews`, no `remote`, `permissions` exactly the ordered 8-entry named
  companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
  `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
  `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every
  `core:*` entry inside the 3-entry `core:event` allowlist; no capability file matching an `installed-*`
  label grants `allow-installed-app-security-check`. `cargo test --lib --locked` passes
  `runtime::capability_guard::exactly_one_capability_reaches_the_installed_tier`,
  `runtime::capability_guard::every_other_capability_matches_no_installed_label`,
  `runtime::capability_guard::the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` and
  `runtime::capability_guard::control_c9_the_installed_tier_widenings_still_redden_g_o8`.
  - FAIL IF: a second capability matches `installed-*`, the permission list is not the exact ordered
    8-entry set, a `core:*` outside the 3-entry allowlist or a `webviews`/`remote` entry appears,
    `allow-installed-app-security-check` is granted to an installed label, or a listed test fails.

- [ ] **R-7 — The #3491 backend check contract is consumed as published (no backend work).**
  `cargo test --lib --locked` keeps the `security_check.rs` module pins green
  (`SECURITY_CHECK_MAX_TOKENS == 320`, `SECURITY_CHECK_MAX_FINDINGS == 3`,
  `SECURITY_CHECK_MAX_FINDING_CHARS == 240`, `SECURITY_CHECK_SCHEMA_NAME ==
  "fredo_package_security_report"`, `SECURITY_CHECK_TIMEOUT == Duration::from_secs(60)`,
  `reason_for_one_shot_error` all four arms, the strict reply parser, the sanitizer) and the
  `.opencode/tests/installed-apps-security-check/` suite passes unchanged. No Rust file is in
  this slice's edit set.
  - FAIL IF: a backend contract constant, type or mapping changed, or the #3491 suite fails.

- [ ] **R-8 — No new event/RTDB/telemetry producer and no persistence.**
  The report lives only in the Settings pane's mount state (`useState`) and is cleared on
  close/unmount; no stored report, history or re-check store is added; no new emitter/event
  name/RTDB row/span is introduced (grep the changed `apps/ui` files for `emit`, `EventBus`,
  `telemetry`, `span!` — 0 new names). No file appears under `<env-root>/data/` because of a
  check alone (only the pre-existing install/acknowledgement/consent/state stores).
  - FAIL IF: a report/history store file appears, or a new emitter/event/row is added.

- [ ] **R-9 — Package format and author obligations are unchanged.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs` (not edited by this
  slice): no new manifest field, key or schema version for the security check
  (`SUPPORTED_MANIFEST_VERSIONS` unchanged); the pin
  `applications::installed_apps::manifest::tests::the_schema_carries_the_parser_vocabulary`
  passes unchanged. `docs/authoring-applications.md` S5-install records the flow but adds no new
  author obligation.
  - FAIL IF: a manifest key/version/format rule is added or changed, or that pin fails/was
    edited.

- [ ] **R-10 — No new global shortcut / chord; the Settings shell is untouched.**
  The dialog adds no keyboard chord and no global listener (plain `Escape`/`Tab` are the
  dialog's own native Chakra behaviour; the three platform chords are unchanged); the Settings
  surface shell (`SettingsSurface.tsx`, `settingsCatalog.ts`) is unchanged.
  - FAIL IF: a global key listener or chord is added, or the settings shell/catalogue changes.

## Related suites to run

- `.opencode/tests/installable-apps/` — install validation, refusal rows (F-3.x), capability
  matrix (F-7.x), window trust boundary; F-1.1 and F-8.4 re-cut by this spec.
- `.opencode/tests/installed-apps-disclosure/` — the #3463 disclosure gate; F-3 re-cut by this
  spec (F-1, F-4, F-31 unchanged).
- `.opencode/tests/installed-apps-security-check/` — the #3491 backend suite (unchanged).
- `.opencode/tests/webview-security-boundary/` — capability/ACL boundary pins (unchanged).
- `.opencode/tests/settings/` — the Settings section language and the settings surface (the
  pane's own shell; unchanged).

## Round 1 execution record — Spec #3531, tested commit `6e4e41f997b2c66081cbdc9cf4a9574d73b526ac`

- **R-1 PASS** — `InstalledAppRefusalCode::ALL` (`[Self; 22]`, mod.rs:301-324) and
  `INSTALLED_APP_REFUSAL_CODES` (types.ts:39-62) are the same 22 wire strings; none of `pass` /
  `not_pass` / `could_not_complete` is a member; `InstalledAppSecurityResult` appears in neither
  `InstalledAppRefusalCode` nor `InstalledAppError`; `all_codes_are_exactly_the_frozen_set` and
  `the_frozen_refusal_vocabulary_gains_no_code` green.
- **R-2 PASS** — `ThirdPartyWarningDialog.tsx` is not in either commit's diff (`git show --stat
  f501e1b`, `6e4e41f`); its six copy constants + five test ids read unchanged; its suite (16 tests)
  green in the full UI run.
- **R-3 PASS** — the `installDeclined` strip/sentence is unchanged (live F-13: exact sentence);
  the report-decline strip is the distinct `installed-apps-security-declined` (live F-11/F-12).
- **R-4 PASS** — no Rust file is in the slice's diff; `the_module_owns_exactly_the_two_install_commands`
  (and the single-command guards for `commands_development` / `commands_security`) green; `client.test.ts`
  keeps the install wrappers' wire args (33 tests green).
- **R-5 PASS** — live: success strip (F-2/F-10), refusal `already_installed` (F-14) and `no_manifest`
  (E-1); UI suite keeps the pane's refusal/success/management rows green (73 tests in
  `InstalledAppsSettings.test.tsx`). The full `installable-apps` durable suite's live rows were not
  re-driven in full this round — the re-cut rows F-1.1/F-8.4 are the flow driven live by QA-1/QA-2.
- **R-6 PASS** — `capabilities/installed-app-commands.json` = `windows ["installed-*"]`,
  `permissions ["allow-installed-app-invoke"]`; `app-commands.json` = `["main","terminal","doom","app-*"]`
  + `["default"]`; no capability matching `installed-*` names `allow-installed-app-security-check`;
  the capability_guard pins are green.
- **R-7 PASS** — `security_check.rs` pins + the `reason_for_one_shot_error` mapping green in
  `cargo test --lib --locked`; the slice's diff contains no Rust file.
- **R-8 PASS** — the four changed/created `apps/ui` files contain zero `EventBus` / `telemetry` /
  `emit_row` / `span!` / `emit(` hits; the report lives in pane `useState` only.
- **R-9 PASS** — `manifest.rs` is not in the slice's diff; the schema pin stays green.
- **R-10 PASS** — `SettingsSurface.tsx` / `settingsCatalog.ts` are not in the slice's diff; the dialog
  registers no global key listener or chord.

# installed-apps-security-check — Regression Tests

What must NOT change when the backend advisory companion security check (#3491, retained backend
slice ST-1..ST-3) lands. The installed-applications domain and the third-party disclosure gate
already have durable suites on `main`; run them alongside this file:

- `.opencode/tests/installable-apps/` — the installed-applications domain (install pipeline,
  refusal vocabulary, capability/consent matrix, open/close lifecycle, window trust boundary).
  Its install invocations now carry the #3463 `acknowledgement` token and its `installed_app_open`
  returns an outcome (see `.opencode/tests/installed-apps-disclosure/regression.md` R-5).
- `.opencode/tests/installed-apps-disclosure/` — the #3463 warning dialog and recorded
  acknowledgement gate. **Scope note for its R-4** ("No new Tauri command, permission or
  capability entry"): that row recorded that the *disclosure gate* added no command. #3491 does
  add exactly ONE command (`installed_app_security_check`, with its permission grant and
  manifest registration). Read disclosure R-4 as "the disclosure gate still adds none"; the new
  command is #3491's and this spec's R-2/R-3 below prove it reaches the built-in class only and
  leaves the installed tier untouched.

## No-change baseline

- [ ] **R-1 — The frozen refusal vocabulary is unchanged (22 codes), and the advisory result is not one of them.**
  `cargo test --lib --locked` from `apps/tauri/src-tauri`: quote the green
  `applications::installed_apps::tests::all_codes_are_exactly_the_frozen_set` and
  `applications::installed_apps::manifest::tests::the_frozen_refusal_vocabulary_gains_no_code`.
  Enumerate `InstalledAppRefusalCode::ALL` (`applications/installed_apps/mod.rs`) and the TS
  mirror `INSTALLED_APP_REFUSAL_CODES` (`apps/ui/src/shared/installed-apps/types.ts`): **22**
  entries each, identical wire strings; none of `pass`, `not_pass`, `could_not_complete` is a
  member; `InstalledAppSecurityResult` appears in neither `InstalledAppRefusalCode` nor
  `InstalledAppError`; no copy map (`apps/ui/src/shared/installed-apps/refusals.ts`) entry was
  added for the advisory result.
  - FAIL IF: a count differs from 22, a wire string changed or appeared, the TS mirror moved, or
    the advisory vocabulary entered the refusal enum/error/copy map.

- [ ] **R-2 — The installed tier's capability is the Spec #3502 re-cut ordered 8-entry named
  companion-host set, and no capability grants `allow-installed-app-security-check`.**
  Read `apps/tauri/src-tauri/capabilities/installed-app-commands.json`: `windows`
  `["installed-*"]`, no `webviews`, no `remote`, `permissions` exactly the ordered 8-entry named
  companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
  `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
  `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with
  every `core:*` entry inside the 3-entry `core:event` allowlist; the file is the ONE capability
  matching an `installed-*` label and no capability file matching an `installed-*` label grants
  `allow-installed-app-security-check`. `cargo test --lib --locked` passes
  `runtime::capability_guard::exactly_one_capability_reaches_the_installed_tier`,
  `runtime::capability_guard::every_other_capability_matches_no_installed_label`,
  `runtime::capability_guard::the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` and
  `runtime::capability_guard::control_c9_the_installed_tier_widenings_still_redden_g_o8`.
  - FAIL IF: a second capability matches `installed-*`, the permission list is not the exact ordered
    8-entry set, a `core:*` outside the 3-entry allowlist or a `webviews`/`remote` entry appears,
    `allow-installed-app-security-check` is granted to an installed label, or any listed test fails.

- [ ] **R-3 — Existing install/management commands keep their exact command sets, arg shapes and behaviour.**
  `cargo test --lib --locked` passes
  `applications::installed_apps::commands_install::tests::the_module_owns_exactly_the_two_install_commands`
  (exactly 2 `#[tauri::command]` fns: `installed_app_install`, `installed_apps_list`; arg shape
  `archive_path: Option<String>` + `acknowledgement: InstallAcknowledgement`),
  the single-command guard in `commands_development.rs` (quote its name from the committed
  source), and the manage/consent/window command-module guards unchanged. `store::install_archive`
  still delegates to `install_archive_with_mode` with `Released`
  (`store::tests::install_archive_is_the_released_delegation`). The new command lives ONLY in
  `apps/tauri/src-tauri/src/applications/installed_apps/commands_security.rs`; no existing
  commands module gains a command.
  - FAIL IF: any existing command module's command count or arg shape changes, a new command is
    added to an existing commands module, or any listed test fails or was renamed.

- [ ] **R-4 — The install refusals' order, codes, details and atomic staging are unchanged.**
  `cargo test --lib --locked` — the existing refusal tests stay green WITHOUT edits to their
  assertions: `a_package_without_a_manifest_is_no_manifest_and_installs_nothing`,
  `a_non_zip_file_is_not_a_zip_and_installs_nothing`,
  `an_unparseable_manifest_is_manifest_malformed_and_installs_nothing`,
  `an_unknown_manifest_key_is_manifest_unknown_field`,
  `an_unsupported_manifest_version_is_unsupported_and_installs_nothing`,
  `a_reserved_built_in_id_is_id_reserved`, `an_entry_naming_an_absent_file_is_entry_missing`,
  `a_zip_slip_entry_is_unsafe_path_and_installs_nothing`,
  `a_reserved_fredo_path_is_reserved_path_and_installs_nothing`,
  `an_incompatible_engines_range_is_host_incompatible_and_installs_nothing`,
  `a_star_engines_range_is_engines_range_invalid`,
  `a_second_install_of_the_same_id_is_already_installed_and_preserves_the_first` (all in
  `applications::installed_apps::store::tests`). The extraction of steps 1–4 into
  `validate_archive_for_install` / `ValidatedInstallSource` must preserve the same order (open →
  index → manifest → entry files → already-installed) and the same staging/atomic-rename tail.
  Live control: the `.opencode/tests/installable-apps/` refusal rows (F-3.x) still pass on the
  spec tip with the unchanged codes and reasons.
  - FAIL IF: a refusal code, order, detail sentence or atomicity changes; a listed test was
    renamed/relaxed; or a refusal now writes to the install root.

- [ ] **R-5 — No cross-application import: `installed_apps` never imports `llm_server`.**
  Grep `apps/tauri/src-tauri/src/applications/installed_apps/*.rs` for `applications::llm_server`
  and `llm_server::` — **0** hits. `EngineCompanionOneShot` is defined in
  `applications/llm_server/engine/stream.rs` and referenced by the composition root `lib.rs`
  only; the `CompanionOneShot` trait/state/request/error live in
  `infrastructure/companion/one_shot.rs` and are re-exported from
  `infrastructure/companion/mod.rs`. The Doom precedent (`infrastructure/companion/doom_decision.rs`,
  `DoomDecisionSourceState` wired only in `lib.rs`) is untouched.
  - FAIL IF: any `installed_apps` module names `llm_server`, the trait/holder lives outside
    `infrastructure/companion/`, or the Doom wiring changed.

- [ ] **R-6 — No startup work and no new startup cost.**
  Read `apps/tauri/src-tauri/src/lib.rs` setup closure: it constructs and `app.manage`s
  `CompanionOneShotState` only — no `one_shot_text` call, no `installed_app_security_check`
  call, no archive read, no engine start. A fresh boot's `get_llama_server_status` reads
  `running:false, healthy:false, starting:false` (live read in `main`). `installed_apps_list`
  remains the only reader of the install root and is still NOT called from setup.
  - FAIL IF: setup reads an archive, reads the install root, starts the engine or performs a
    companion turn; or a fresh boot reports the engine running/healthy with no user action.

- [ ] **R-7 — The engine request/stream contract and the Doom path are untouched.**
  `apps/tauri/src-tauri/src/applications/llm_server/engine/stream.rs` keeps the shipped
  `Chat`/`OneShot` arms and the existing `one_shot`/`run_one_shot` semantics; the edit adds the
  `EngineCompanionOneShot` adapter and the inert-when-unset `SECURITY_CHECK_TEST_REPLY_ENV`
  check only. `cargo test --lib --locked` green for the existing `llm_server` / `engine::stream`
  suites (quote the passing module test target), and `MAX_TOKENS = 1024`
  (`applications/llm_server/commands/chat.rs`) is unchanged.
  - FAIL IF: `Chat`/`OneShot` arm semantics change, `MAX_TOKENS` moves, or an existing
    `llm_server` test fails.

- [ ] **R-8 — No new emitted event names, no RTDB rows, no spans, no persistence.**
  No new event/emitter is named by this slice (`git`-free read: grep the three created/edited
  non-test files for `emit`, `EventBus`, `telemetry`, `span!` — 0 new event names); the check
  stores no report: no new file appears under `<FREDO_DATA_DIR>` from a check (only the
  pre-existing install/acknowledgement/consent/state stores may exist, and none changes).
  - FAIL IF: a new emitter/event name/row is introduced, or a report/history store file appears.

- [ ] **R-9 — Package format and author obligations are unchanged.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs`: no new manifest field,
  key or schema version for the security check (`SUPPORTED_MANIFEST_VERSIONS` unchanged; grep
  for `security` = 0 hits in the parser vocabulary); the pin
  `applications::installed_apps::manifest::tests::the_schema_carries_the_parser_vocabulary`
  passes unchanged; `manifest.rs` itself is unmodified by this slice (not in ST-1..ST-3's Files).
  - FAIL IF: a manifest key/version/format rule is added or changed, or that pin fails/was
    edited.

- [ ] **R-10 — The #3463 acknowledgement gate and the installed-apps surface still behave as today.**
  `.opencode/tests/installed-apps-disclosure/` regression baseline still passes: install
  commands require the literal `third-party-insecure-v1`; `installed_app_open` still returns
  `opened` / `acknowledgement_required`; the acknowledgement store path/version/semantics are
  unchanged; the Settings pane has no Open control. Live control: `installed_app_install` with
  the token still resolves; without it the IPC rejection is unchanged.
  - FAIL IF: the acknowledgement requirement/outcome, the store, or the existing disclosure
    behaviour moves because of the security check.

## Related suites to run

- `.opencode/tests/installable-apps/` — install validation, refusal rows (F-3.x), capability
  matrix (F-7.x), window trust boundary; the live control for R-4.
- `.opencode/tests/installed-apps-disclosure/` — the #3463 disclosure gate; the live control
  for R-10 (its R-4 scope note is recorded at the top of this file).
- `.opencode/tests/webview-security-boundary/` — capability/ACL boundary pins (unchanged).
- `.opencode/tests/settings-credits/` (R-5) and `.opencode/tests/resident-shell/` (RT-6) — the
  two other suites that pin the installed-tier capability file; they must stay green with the
  file byte-identical.

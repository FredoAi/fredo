# security-check-report — Functional Test Cases

> Durable functional suite for the **user-visible companion security-check report** (Spec
> **#3531** — the pre-install advisory report dialog, its legend and the install/decline
> decision on BOTH install paths). The backend half (`installed_app_security_check`) is
> #3491's and is covered by `.opencode/tests/installed-apps-security-check/`; this suite
> covers the UI disclosure that consumes it.
>
> Every case below is the executable form of the `## QA Expert` → `### QA Plan` table in the
> implementation plan (`F-n` mirrors `QA-n`). The plan declares ONE verification-policy line;
> these cases are executed under it. This feature ships **no OTLP producer of its own** — no
> `telemetry_spans` leg is bound to app boot or a CLI emit command; the live receipts are
> rendered-webview reads on `main` (`tauri_webview_execute_js`, `tauri_webview_dom_snapshot`,
> `tauri_webview_screenshot`, `tauri_webview_interact action="focus"`, `getComputedStyle`,
> `getBoundingClientRect`) attached to the posted `## Tests Runs` verdict.
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **ST-4** — TS mirrors + `checkInstalledAppSecurity` wrapper (`types.ts`, `client.ts`,
>   `client.test.ts`)
> - **ST-5** — `SecurityCheckReportDialog.tsx` + copy constants + `SecurityCheckReportDialog.test.tsx`
> - **ST-6** — `InstalledAppsSettings.tsx` check → report → decision flow, both paths, the
>   `installed-apps-security-declined` strip
> - **ST-7** — existing jsdom-suite alignment + `docs/ARCHITECTURE.md`, `docs/SECURITY.md`,
>   `docs/authoring-applications.md`; the QA-owned durable re-cuts (`installable-apps` F-1.1 /
>   F-8.4, `authoring-claims` C-08, `installed-apps-disclosure` F-3)

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3531 -EnvId <id> -EnvSlot <n> -RequireIsolation` — after `align-root`; never `-Action Restart` (G-328). ONE env lease for the round; every reply variant is a SEQUENTIAL boot of the same env (Down then Up, re-specifying the slot) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester); app data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for DOM/JS reads |
| Command invoke | `tauri_webview_execute_js` in `main`: `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>).then(r => JSON.stringify(r)).catch(e => JSON.stringify({ error: e }))` (the catch form is required so a rejection is readable) |
| Native picker driver | `powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -ArchivePath "<absolute path to the fixture zip>"` (picks) or `... -Dismiss` (Escape → `cancelled`). It reads the OS foreground and the dialog thread's keyboard focus first and REFUSES when either is wrong; exit 0 with `PICKER_CLOSED=true RESULT=OK`, 2 REFUSED, 3 FAILED_DRIVE. Self-test: `... -SelfTest` |
| Picker window read | `powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "Choose an application package"` (READ-ONLY; `MATCHED=1` = one picker, `MATCHED=0` = none) |
| Companion reply seam | `-EnvVar "FREDO_COMPANION_SECURITY_CHECK_TEST_REPLY=<one-line JSON>"` — `SECURITY_CHECK_TEST_REPLY_ENV` (`llm_server/engine/stream.rs:714`), read PER CALL (`:773-777`); non-blank value is returned as the literal reply instead of calling the engine; unset/blank is inert. A different reply needs a new boot (Down then Up). Reply shape: `{"result":"pass"|"not_pass","findings":[{"finding":"...","whyItMatters":"..."}]}` — unknown keys rejected, `not_pass` needs at least one valid finding, at most 3 findings, each field ≤ 240 chars |
| Trusted keyboard | `powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Escape` (requires the app booted with `-EnvVar "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334"`) |
| Fixture packages | `pnpm exec node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs --out .opencode/tmp/3531/fixtures/packages` — run once before the cases. Read ids/filenames/codes from `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json` at the tested commit: **`qa3147-valid`** (`qa3147-valid-1.0.0.zip`, displayName `QA3147 Valid`, version `1.0.0`), `qa3147-no-manifest-1.0.0.zip` (`no_manifest`), `qa3147-bad-manifest-1.0.0.zip` (`manifest_unknown_field`) |
| Install root | `<env-root>/data/installed-apps/` (directory listing before/after); `installed_apps_list` from `main` |
| UI unit suite | `pnpm --filter @fredo/ui test:run` (vitest) |
| Rust suite | `cargo test --lib --locked` from `apps/tauri/src-tauri` (disclose a `cargo test` substitution for `nextest`, G-282), wrapped by `run-exitcode.ps1` |

> **The report dialog sits behind the native picker.** Every live leg opens the report dialog by
> driving the picker with `pick-package.ps1` (no webview driver reaches an OS dialog, and
> `window.__TAURI_INTERNALS__.invoke` is non-writable/non-configurable so no IPC reply can be
> stubbed). A `pick-package.ps1` REFUSED/FAILED_DRIVE is a **failed drive** — record it as a
> named blocker on the row and carry that state on its committed seam row, never as a product FAIL.
>
> **Pre-state:** `<env-root>/data/installed-apps/` starts empty on a fresh env. Remove `qa3147-valid`
> between legs that install it (Settings remove, or `installed_app_remove { appId: 'qa3147-valid' }`).

---

## AC-1 / AC-2 — the check runs, the report renders before the decision, on both install paths

- [x] **F-1 (QA-1; R-1.1, R-1.2, R-1.3, R-2.1, R-2.4) [live]** — install path: acknowledge → check → pick a valid package → the report dialog renders BEFORE any install; a pass with zero findings.
  - **DRIVE:** boot with the seam `{"result":"pass","findings":[]}`. On `main`, open Settings → Third-party apps (`settings-nav-installed-apps` → `installed-apps-pane`); click `installed-apps-install-button`; on the warning click `third-party-warning-acknowledge`; wait for `window-a11y.ps1 -TitleLike "Choose an application package"` `MATCHED=1`; run `pick-package.ps1 -ArchivePath "<abs path to qa3147-valid-1.0.0.zip>"`; then read `main` (`tauri_webview_execute_js` / `dom_snapshot`).
  - **EXPECTED:** `security-report-dialog` renders with `role="dialog"` and `aria-modal="true"`; `security-report-title` text is `Security check report`; `security-report-result` is a real text node reading `Pass` with `data-result="pass"`; `security-report-package` reads `QA3147 Valid 1.0.0` (no path); `security-report-findings-empty` reads `The check found nothing of concern.` and there are zero `security-report-finding` nodes; `security-report-legend` reads `This is only a small-model security check, not a guarantee or a full audit. Whether to install is your decision.`; `installed_apps_list` does NOT list `qa3147-valid`; `<env-root>/data/installed-apps/qa3147-valid/` is absent; `installed-apps-install-success` is absent.
  - **FAIL IF:** the package is installed before the report (a `<id>/` dir or a success strip appears), no report dialog renders after the pick, or the result word is not a text node.
  - **EDGE:** the zero-findings line must not render when findings exist (F-4/F-5).

- [x] **F-2 (QA-2; R-5.6, R-1.1, R-1.2, R-3.2, R-5.3) [live]** — development path: the SAME check, report, result vocabulary and legend; only the install wrapper differs.
  - **DRIVE:** as F-1 but from `installed-apps-install-development-button`; after the report dialog renders, click `security-report-install`.
  - **EXPECTED:** the report dialog renders identically (same test ids, words, legend, findings); after `security-report-install`, `installed-apps-install-success` reads the development sentence (`installDevelopmentSuccessSentence('QA3147 Valid')`); the `installed_apps_list` entry carries `mode: "development"`; `<env-root>/data/installed-apps/qa3147-valid/development.json` exists; no second picker window (`window-a11y.ps1 -TitleLike "Choose an application package"` `MATCHED=0` after the click).
  - **FAIL IF:** the development path skips the report, shows a different result vocabulary or legend, or calls `installed_app_install` instead of `installed_app_install_development`.

- [x] **F-3 (QA-3; R-1.4) [live]** — a dismissed picker closes the flow silently.
  - **DRIVE:** acknowledge → picker opens → `pick-package.ps1 -Dismiss` (Escape) → read `main`.
  - **EXPECTED:** the picker closes; NO `security-report-dialog`, NO `installed-apps-install-declined`, NO `installed-apps-security-declined`, NO `installed-apps-refusal`; both install controls enabled and not loading (`disabled` absent, `aria-busy` absent); install root and `installed_apps_list` unchanged.
  - **FAIL IF:** a refusal renders (`io_error` — the install command's dismissed-picker branch), a decline strip renders, or the controls stay disabled.
  - **WHY discriminating:** the pre-change install path maps a dismissed picker to `io_error` and renders `InstalledAppRefusal`; the check maps it to `{kind:'cancelled'}` and closes silently.

- [x] **F-4 (QA-4; R-2.2, R-2.4, R-3.4) [live]** — a not_pass with three findings is advisory, never a gate.
  - **DRIVE:** boot seam `{"result":"not_pass","findings":[{"finding":"...","whyItMatters":"..."},{"finding":"...","whyItMatters":"..."},{"finding":"...","whyItMatters":"..."}]}`; F-1 steps.
  - **EXPECTED:** `security-report-result` text node `Not pass`, `data-result="not_pass"`; exactly 3 `security-report-finding` nodes with `data-index` 0, 1, 2; each `security-report-finding-what` equals its reply `finding` verbatim and each `security-report-finding-why` equals its `whyItMatters` verbatim; legend present; BOTH `security-report-install` and `security-report-decline` present, enabled (no `disabled`, no `aria-disabled`) and visible; no install yet.
  - **FAIL IF:** the install action is disabled or hidden for `not_pass`, a finding is dropped or altered, or the word is not `Not pass`.

- [x] **F-5 (QA-5; R-2.1, R-2.4) [live]** — a pass WITH one finding renders the findings list, not the empty line.
  - **DRIVE:** boot seam `{"result":"pass","findings":[{"finding":"Reads only the files it ships","whyItMatters":"It stays inside its own package."}]}`; F-1 steps.
  - **EXPECTED:** `security-report-result` `Pass`; exactly 1 `security-report-finding` node with both texts; `security-report-findings-empty` ABSENT; legend present; both actions enabled.
  - **FAIL IF:** the empty-findings line renders beside a finding, or the findings list is suppressed under `pass`.

- [ ] **F-6 (QA-6; R-4.1, R-4.3) [live]** — a companion that is not ready is honest: `Could not complete`, never a pass, never a block.
  - **ROUND 1 HISTORY (2026-12-19, env `spec3531` fresh no-seam boot — the premise it tested is RETIRED, see the re-cut below):** `get_llama_server_status` read `running:true, healthy:true, starting:false, modelId:"gemma-4-E2B-it-qat-UD-Q4_K_XL", backend:"gpu"` BEFORE any user action, so the plan's premise (no model files in the isolated env, `healthy:false`) does not hold on this machine: the model files resolve from the machine-global `{home}/fredo-models` (`infrastructure/companion/models.rs::resolve_models_dir`), not from the env-scoped companion dir (`FREDO_LLAMA_SERVER_COMPANION_DIR` holds only the engine log), and there is no env lever to make the env model-free. The no-seam flow therefore ran a REAL companion turn and reported `Pass` with one finding (E-9). Round-1 status: UNVERIFIED, named blocker: environment premise (non-model-free env), not a product defect; carried on the committed seam rows (`SecurityCheckReportDialog.test.tsx` per-reason `could_not_complete` rows + the `security_check.rs` `reason_for_one_shot_error` pin).
  - **DRIVE:** boot the isolated env with NO seam env (the reply seam is inert, so the engine path runs). From `main`, invoke the shipped stop command out-of-band with `tauri_webview_execute_js`: `window.__TAURI_INTERNALS__.invoke('stop_llama_server').then(r => JSON.stringify(r)).catch(e => JSON.stringify({ error: e }))` — the same command-invoke route F-14 uses for `installed_app_install` (it CALLS a command; it stubs no reply and needs none). Read `window.__TAURI_INTERNALS__.invoke('get_llama_server_status')` BEFORE the stop (record the payload) and AFTER it: `healthy:false` is this leg's precondition (`stop()` sets `slot.snapshot.loaded = false` synchronously — `applications/llm_server/engine/handle.rs:253-260` — and `LlamaServerStatus::from_slot` maps `healthy = snapshot.loaded`, `commands/mod.rs:120-126`). Then run the F-1 steps (acknowledge → picker → `pick-package.ps1 -ArchivePath "<abs path to qa3147-valid-1.0.0.zip>"`). Restore the engine afterwards: invoke `start_companion_engine` from `main`, or reboot the env (Down then Up).
  - **EXPECTED:** `security-report-result` text node `Could not complete`, `data-result="could_not_complete"`; `security-report-could-not-complete` present with `data-reason="companion_not_ready"` (the adapter refuses `NotReady` for an unhealthy engine without starting it — `llm_server/engine/stream.rs:781-783`; mapped by `reason_for_one_shot_error`, `security_check.rs:651-653`); the block reads `The security check could not be completed, so this package was not checked.` then `The companion engine is not ready to run the check yet.`; NO `security-report-finding` node and NO `security-report-findings-empty`; the word `Pass` does not appear in the dialog; legend present; both actions enabled; the install root and `installed_apps_list` unchanged (no install). Quote the post-stop `get_llama_server_status` payload (`healthy:false`) beside the row. Record which of `companion_not_ready` / `companion_unavailable` fires (the mapping must match the firing path).
  - **FAIL IF:** a pass word or a findings list renders, `data-reason` is absent or names another reason, or the install action is disabled.
  - **PRECONDITION / RETIRED PREMISE (round 2 re-cut):** the round-1 premise "a fresh no-seam boot is model-free, so `get_llama_server_status` reads `healthy:false`" is FALSE on this host — `resolve_models_dir` (`infrastructure/companion/models.rs:319-335`) falls back to the machine-global `{home}/fredo-models`, and the engine auto-starts at launch (`start_companion_engine_on_launch`, `lib.rs:525`), so the fresh boot reads `running:true, healthy:true` (round-1 E-9). The live lever is the shipped `stop_llama_server` command: handler `applications/llm_server/commands/engine.rs:104-110`, manifest `runtime/command_manifest.rs:108`, `allow-stop-llama-server` `permissions/app/default.toml:75`, granted to `main` by `capabilities/app-commands.json`. The pre-stop `healthy:true` → post-stop `healthy:false` pair is the lever's control; if `get_llama_server_status` still reads `healthy:true` after the stop returned ok, the launch auto-start was still settling — the `Stop` is processed by the engine thread after an in-flight `Start` — so re-read once after it settles; if it still reads `healthy:true`, record the payload as a failed drive of the lever (named blocker) — never take this leg on a healthy engine.
  - **EDGE:** the picked package must be valid (`qa3147-valid-1.0.0.zip`) so the shared preflight and the digest succeed and the one-shot actually runs — a dismissed picker is F-3 and an invalid pick is F-15. Restore the engine (`start_companion_engine`, or reboot) before the next leg, or every later leg on the same boot runs against an unhealthy engine.

- [x] **F-7 (QA-7; R-4.1) [live]** — unusable companion output is `Could not complete` / `unusable_output`.
  - **DRIVE:** boot seam `{not json`; F-1 steps.
  - **EXPECTED:** `data-result="could_not_complete"`; `data-reason="unusable_output"`; the block reads the not-checked line then `The check returned an answer that could not be used.`; no findings list; no `Pass`; legend present; both actions enabled.
  - **FAIL IF:** `Pass` or `Not pass` renders for a malformed reply, the reason is another value, or a findings list renders.

- [x] **F-8 (QA-8; R-4.1) [seam]** — the two non-live-inducible reasons render the same block (state matrix).
  - **DRIVE:** committed `SecurityCheckReportDialog.test.tsx` rows render the dialog with `result: 'could_not_complete'` and `reason: 'timed_out'` and `'companion_unavailable'`; plus the ST-2 module pin `reason_for_one_shot_error` (all four arms) and the adapter's bounded await.
  - **EXPECTED:** `Could not complete`; `security-report-could-not-complete` `data-reason` equals the reason; the block reads the not-checked line then `The check took too long and timed out.` / `The companion engine is not available on this computer.`; no findings list; no `Pass`; legend present; both actions enabled.
  - **NAMED LIMITATION (pre-authorized):** `timed_out` needs a >60 s companion turn (the seam returns immediately) and `companion_unavailable` needs an unresolved engine source the round cannot induce (the `NotReady` gate at `stream.rs:781-783` is checked before the source is resolved, and a healthy env's source resolves) — neither is inducible live; record them seam-class, never a live PASS.
  - **FAIL IF:** either reason copy differs from the literal, the block falls back to `Pass`, or the mapping pin is missing or red.

- [x] **F-9 (QA-9; R-3.1, R-3.4) [live]** — the legend is present in EVERY result and both actions stay equally reachable.
  - **POPULATION:** the three result boots F-1 (`pass`), F-4 (`not_pass`), F-6 (`could_not_complete`).
  - **EXPECTED:** in each boot `security-report-legend` exists and reads `This is only a small-model security check, not a guarantee or a full audit. Whether to install is your decision.` verbatim; in each boot both `security-report-install` and `security-report-decline` are present and enabled; the legend sits below the result/findings and directly above the action row.
  - **FAIL IF:** any of the three results lacks the legend, the text differs, or either action is disabled/hidden in any result.

- [x] **F-10 (QA-10; R-3.2, R-5.3) [live]** — install from the report after a not_pass installs for real with the report's path and no second picker.
  - **DRIVE:** from F-4's dialog click `security-report-install`.
  - **EXPECTED:** `installed_app_install` runs with `{ archivePath: report.archivePath, acknowledgement: 'third-party-insecure-v1' }`; NO second picker window (`window-a11y.ps1 -TitleLike "Choose an application package"` `MATCHED=0`); the dialog closes; `installed-apps-install-success` renders `installSuccessSentence('QA3147 Valid')`; `<id>/` exists; `installed_apps_list` lists `qa3147-valid`.
  - **FAIL IF:** a second picker opens, the install is refused/blocked because of the `not_pass`, or no success strip renders.

- [x] **F-11 (QA-11; R-3.3, R-5.9) [live]** — declining the report installs nothing and shows the report-decline strip.
  - **DRIVE:** from the dialog click `security-report-decline`.
  - **EXPECTED:** the dialog closes; `installed-apps-security-declined` renders as a direct pane child with `role="alert"` and text exactly `Nothing was installed — you chose not to install this package.`; `installed-apps-install-declined` is ABSENT and the warning sentence `Nothing was installed — you declined the third-party app warning.` is absent from the pane; install root unchanged; controls live.
  - **FAIL IF:** an install runs, the warning-decline sentence or strip renders, or nothing visible renders.

- [x] **F-12 (QA-12; R-3.3) [live]** — Escape and backdrop on the report route to the decline path.
  - **DRIVE:** open the report dialog (F-1 steps); press `Escape` with `keyboard-drive.ps1 -Action Press -Key Escape`; reopen and dispatch a backdrop `pointerdown` on the dialog backdrop.
  - **EXPECTED:** each path closes the dialog, invokes no install command, and renders `installed-apps-security-declined` (`role="alert"`, the exact sentence) with the install root unchanged; controls live.
  - **FAIL IF:** Escape or backdrop routes to install, closes with no strip, or invokes an install command.

---

## AC-5 — existing install behaviour survives and the disclosure composes with #3463's warning

- [x] **F-13 (QA-13; R-5.1, R-5.9) [live]** — declining the warning stays byte-identical and is a different strip.
  - **DRIVE:** click `installed-apps-install-button`; on the warning click `third-party-warning-decline`.
  - **EXPECTED:** `installed-apps-install-declined` `role="alert"` reads exactly `Nothing was installed — you declined the third-party app warning.`; `installed-apps-security-declined` is ABSENT; no picker window, no report dialog, no `installed_app_security_check` call, no install; install root unchanged.
  - **FAIL IF:** the warning-decline sentence or strip changed, the report-decline strip renders, or a picker/check runs.

- [x] **F-14 (QA-14; R-5.4) [live]** — an install refusal AFTER the user's install choice renders the existing refusal and leaves the pane live.
  - **DRIVE:** open the report for `qa3147-valid` (F-1 steps); from `main` invoke `installed_app_install { archivePath, acknowledgement: 'third-party-insecure-v1' }` so the id becomes installed out-of-band; then click `security-report-install`.
  - **EXPECTED:** `installed-apps-refusal` renders with `data-refusal-code="already_installed"`; no `installed-apps-install-success`; the dialog closes; both install controls enabled and not loading.
  - **FAIL IF:** the refusal is swallowed, the advisory result replaces the refusal verdict, or the controls stay disabled.

- [x] **F-15 (QA-15; R-5.2, R-4.2) [seam]** — a check REJECTION renders the existing refusal, opens no report and invokes no install.
  - **DRIVE:** committed `InstalledAppsSettings.test.tsx` rows with `clientMock.checkSecurity` rejecting `{ code: 'no_manifest', detail: '...' }` (and an `io_error` rejection); the aligned acknowledge→check→report→install rows.
  - **EXPECTED:** `installed-apps-refusal` renders with `data-refusal-code="no_manifest"` (and `"io_error"`), NO `security-report-dialog`, `installPackage` and `installDevelopmentPackage` mocks at 0 calls.
  - **LIVE CORROBORATION (exploratory E-1, disclosed non-discriminating vs the pre-change install path):** pick `qa3147-no-manifest-1.0.0.zip` live and read the same refusal.
  - **FAIL IF:** a report dialog opens for a rejected check, the refusal code differs, or an install wrapper is called.

- [x] **F-16 (QA-16; R-1.5, R-5.8) [live]** — the synchronous latch guards the CHECK step and the controls are live after every outcome.
  - **DRIVE:** double-click `third-party-warning-acknowledge`; then read the controls after F-3 (cancelled), F-11 (decline), F-10 (success), F-14 (install refusal).
  - **EXPECTED:** exactly ONE picker window (`window-a11y.ps1 -TitleLike "Choose an application package"` `MATCHED=1`); after each outcome both install controls are enabled and not loading; the install root shows at most one install.
  - **FAIL IF:** two pickers open, two checks start, or a control is wedged (disabled/loading) after an outcome.

- [x] **F-17 (QA-17; R-1.5, R-5.8) [seam]** — while the check is in flight the pane's install controls are busy and a second activation starts no second check.
  - **DRIVE:** committed `InstalledAppsSettings.test.tsx` row with a pending `clientMock.checkSecurity` promise; activate a control twice.
  - **EXPECTED:** both install buttons disabled and the active one loading while the promise is pending; `clientMock.checkSecurity` called exactly once; when the promise settles the controls return live.
  - **FAIL IF:** the controls stay live during the check, or a second `installed_app_security_check` call is made.

- [x] **F-18 (QA-18; R-5.5) [live]** — the pre-install disclosure is one coherent sequence: warning → check → report → install, warning shown once.
  - **DRIVE:** F-1 steps, reading after each step.
  - **EXPECTED:** after the install button: the warning renders and `window-a11y.ps1 -List` shows NO picker window and NO `security-report-dialog`; after acknowledge: the picker opens and the warning is GONE and NO report dialog exists yet; after the pick: the report dialog renders and the warning does not reappear; after install: the success strip. The report copy does not contradict the warning.
  - **FAIL IF:** a picker or report opens before acknowledge, the warning reappears, the report precedes the pick, or the warning is skipped.

- [x] **F-19 (QA-19; R-1.3) [live]** — the report shows only report fields; no raw reply, prompt or secret leaks.
  - **DRIVE:** boot seam `{"result":"not_pass","findings":[{"finding":"Writes API_KEY=sk-live-QA3531SECRET to a log","whyItMatters":"A leaked key could be misused."}]}`; F-1 steps; read the dialog's text.
  - **EXPECTED:** the dialog text contains `[redacted]` in place of the secret, no `sk-live-QA3531SECRET`, no `{"result"` raw reply, no 40-char run of `SECURITY_CHECK_SYSTEM_PROMPT`, and no `prompt`/`systemPrompt`/`rawReply` key; the dialog exposes only `displayName`, `version`, `result`, findings and (could-not-complete) `reason`.
  - **FAIL IF:** the secret token, the raw reply or any prompt text appears anywhere in the dialog DOM.

- [x] **F-20 (QA-20; R-5.7) [structural]** — the frozen 22-code refusal vocabulary is unchanged and the advisory result is outside it.
  - **POPULATION:** `InstalledAppRefusalCode::ALL` (Rust) and `INSTALLED_APP_REFUSAL_CODES` (TS), both enumerated.
  - **DRIVE:** `cargo test --lib --locked` from `apps/tauri/src-tauri`; read `applications/installed_apps/mod.rs` and `apps/ui/src/shared/installed-apps/types.ts`.
  - **EXPECTED:** both lists have exactly 22 entries, identical sorted wire strings; none of `pass`, `not_pass`, `could_not_complete` is a member of either; `InstalledAppSecurityResult` appears in neither `InstalledAppRefusalCode` nor `InstalledAppError`; `all_codes_are_exactly_the_frozen_set` and `the_frozen_refusal_vocabulary_gains_no_code` are green.
  - **FAIL IF:** a count differs from 22, a wire string changed, or an advisory word entered the refusal vocabulary.

- [x] **F-21 (QA-21; R-5.7) [structural]** — existing surfaces are untouched and the whole UI unit suite is green.
  - **POPULATION:** the full UI unit suite (`pnpm --filter @fredo/ui test:run`), quoting the reporter's Test Files and tests counts.
  - **DRIVE:** read `ThirdPartyWarningDialog.tsx`; run the full suite.
  - **EXPECTED:** `ThirdPartyWarningDialog.tsx` carries its six copy constants and five test ids unchanged (`THIRD_PARTY_WARNING_TITLE/BODY/ACKNOWLEDGE_LABEL/DECLINE_LABEL`, `THIRD_PARTY_INSTALL_DECLINED_SENTENCE`, `third-party-warning-dialog/-title/-body/-acknowledge/-decline`); the full suite is green with zero failed tests, including `ThirdPartyWarningDialog.test.tsx`, `client.test.ts`, `SecurityCheckReportDialog.test.tsx` and `InstalledAppsSettings.test.tsx`; `INSTALL_ACKNOWLEDGEMENT_TOKEN` is still `third-party-insecure-v1`.
  - **FAIL IF:** a warning-dialog copy constant or test id changed, or any UI unit test fails.

- [x] **F-22 (QA-22; R-1.2, R-2.1, R-3.1, R-4.1, R-5.6) [seam]** — the TS wire mirror, the client wrapper and the dialog copy contract (ST-4 + ST-5).
  - **POPULATION:** every constant in the UI/UX Final copy literals table and every wire outcome.
  - **DRIVE:** committed `client.test.ts` and `SecurityCheckReportDialog.test.tsx` rows.
  - **EXPECTED:** `checkInstalledAppSecurity()` invokes `installed_app_security_check` with `{}` when absent/blank and `{ archivePath }` when named; the three wire outcomes resolve (pass report with NO `reason` key; could-not-complete with each of the four reasons; `cancelled`); a rejection is a typed `InstalledAppsCommandError` with a frozen code; a `reason: null` boundary input does not crash; `SECURITY_REPORT_REASON_KEY_PIN === 'reason'`. The dialog: each result word is a text node; legend present in all three results; findings 0/1/3 render `finding` + `whyItMatters`; the no-findings line only on pass-with-zero; could-not-complete renders the not-checked line + reason copy, never `Pass`, no findings list; both actions enabled for every result; initial focus is decline; Escape/backdrop calls `onDecline`; `busy` disables both and ignores Escape/backdrop; `!open` or `report === null` renders nothing; every literal equals the UI/UX table verbatim.
  - **FAIL IF:** a literal differs from the Final copy literals table, a result word is missing as a text node, `reason` serializes as `null`, or the wrapper sends the wrong args.

- [x] **F-23 (QA-23; R-1.2, R-1.3) [seam]** — the dialog is pure presentation and `busy` is true only while the chosen install is in flight.
  - **DRIVE:** committed `SecurityCheckReportDialog.test.tsx` rows (props only) + a source read of the component.
  - **EXPECTED:** the component imports no client/command module and invokes no command; `busy` true disables both buttons, puts the install button in its loading state and ignores Escape/backdrop; `open` false or `report` null returns `null` with no DOM and no focus trap.
  - **FAIL IF:** the component calls any command, `busy` does not disable/ignore, or it renders DOM when closed.

---

## Perceptual a11y rows (definitions single-sourced in the QA playbook, referenced by id)

- [x] **F-24 (A11Y-FOCUS; R-3.1 / AC4) [live]** — focus visibility of `security-report-decline` and `security-report-install` in BOTH shipped presets (light + dark), driven with the explicit focus action (`tauri_webview_interact action="focus"`, not a Tab traversal; G-629).
  - **DRIVE:** open the report dialog (F-1 steps); preset `light-default` then `dark`; focus each control; read `getComputedStyle` outline/box-shadow + offset and `:focus-visible`.
  - **OBSERVED MECHANISM:** the recipe layer `theme.recipes.button.base.focusRingColor: 'accent.focusRing'` in `apps/ui/src/app/theme/system.ts:198` resolving to `var(--accent-strong)` (outranking the base-layer rule; G-640/G-365).
  - **EXPECTED:** each focused control shows a visible ring in both presets whose computed colour resolves the `accent.focusRing` token (the `--accent-strong` value, quoted) and is NOT the framework's stock `#a1a1aa`; quote the computed outline/box-shadow + offset per control per preset.
  - **FAIL IF:** no visible ring in either preset, the computed indicator is the stock gray `#a1a1aa`, or the row only reads the base-layer rule's declaration.

- [x] **F-25 (A11Y-REDUCED-MOTION; R-3.1 / AC4) [live]** — `prefers-reduced-motion` honoured on the dialog.
  - **DRIVE:** with the report dialog open (F-1 steps) read the loaded CSSOM for the `prefers-reduced-motion: reduce` suppression plus `matchMedia('(prefers-reduced-motion: reduce)').matches`; the live flip is undrivable (no media-emulation lever).
  - **EXPECTED:** the loaded CSSOM carries a `@media (prefers-reduced-motion: reduce)` suppression for the dialog's transition/animation, OR the ST-5 unit pin asserting the `_motionReduce={{ transition: 'none', animation: 'none' }}` prop on `Dialog.Content` is present and green (name the pin and quote its assertion).
  - **FAIL IF:** the surface's animation/transition still runs under the reduce rule AND ST-5 carries no unit pin on `_motionReduce`.

- [x] **F-26 (A11Y-TARGET-SIZE; R-3.1 / AC4) [live]** — minimum target size on the rendered controls `security-report-install` and `security-report-decline`, measured once per control with `getBoundingClientRect()`.
  - **DRIVE:** open the report dialog (F-1 steps); read width and height per control.
  - **EXPECTED:** each control measures at least 44 x 44 CSS px (the explicit `minH="44px"` / `minW="44px"` props); record the actual width x height.
  - **FAIL IF:** either control's measured bounding box is under 44 px in either dimension (and absolutely under 24 x 24).
  - **CONTROL:** the decorative element that MUST NOT fail is the aria-hidden status glyph (`boxSize="4"`, 16 px, `aria-hidden="true"`) — record which element was used.

- [x] **F-27 ([pin]; R-1.2, R-2.1, R-3.1) [live]** — the pinned design direction `Plain-Word Advisory Card` asserted trait-by-trait on the RENDERED `security-report-dialog` in light + dark presets (each NAMED trait — the Design choices' spacing/radius, typography and motion-or-state props — is an owned prop on the rendered element, never a framework default; G-644 applies to the traits the Design choices name, and the design record names no shadow trait).
  - **DRIVE:** open the report dialog (F-1 steps); read `getComputedStyle` per node; switch preset and repeat.
  - **EXPECTED:** `Dialog.Content` (`security-report-dialog`): computed padding 16px (`p={4}`), border-radius 6px (`borderRadius="md"` = 0.375rem), background resolving `bg.surface`, 1px `border.default` border. Both buttons: computed padding-left/right 16px (`px={4}`), border-radius 6px (`borderRadius="md"`), height >= 44px (`minH="44px"`), width >= 44px (`minW="44px"`). `security-report-title`: font-size the `md` token (16px at the default root), font-weight 600, colour `fg.default`. `security-report-result`: font-size `md`, font-weight 600, colour `fg.default` (status colour is a 10% `tint()` band + aria-hidden glyph only). `security-report-finding-what` / `-why`: font-size `sm` (14px), line-height resolving `short`. `security-report-legend`: font-size `xs` (12px), colour `fg.muted`. Quote every measured value per preset.
  - **FAIL IF:** any NAMED trait reads the Chakra stock recipe default instead of its named prop — a control or the content at the stock 4px radius (0.25rem) instead of 6px, the stock font stack, or an omitted prop rendering the framework default (the named traits are the Design choices' props: `Dialog.Content` `p={4}` + `borderRadius="md"` (6px), both `Button`s `px={4}` + `borderRadius="md"` + `minH`/`minW` 44px, title/result `md`/600/`fg.default`, findings `sm`/`short`, legend `xs`/`fg.muted`); or a value differs between light and dark. An unspecified Chakra Dialog recipe default `box-shadow` on `Dialog.Content` is NOT a named trait in the design record and is not this row's fail condition.

---

## Copy-contract rows

- [x] **F-28 (CC-TRUE-1; R-5.7 / AC5 docs) [structural]** — the product docs state the companion security check is advisory (install and decline remain available for every result), that a completed check reports `Pass` or `Not pass` as a text word with a small-model legend, and that a check that cannot run reports `Could not complete` and never a pass.
  - **DRIVE:** Read/Grep `docs/SECURITY.md` (the advisory-check item), `docs/ARCHITECTURE.md` (the security-check paragraph), `docs/authoring-applications.md` (S5-install) at the spec tip; quote each sentence read and judge its POLARITY (G-477/G-478). Tag every added/reworded sentence `[NEW]`, a retained one `[RETAINED]`.
  - **EXPECTED:** each of the three facts is stated in the docs and its sentence asserts it affirmatively: the check is advisory and never blocks an install (both actions available for every result); `Pass` / `Not pass` are the text-word results with the small-model legend; a check that cannot run is `Could not complete`, never a pass. Quote the sentence for each fact.
  - **FAIL IF:** any of the three facts is absent, stated only as a negative, or contradicted (quote the file text).

- [x] **F-29 (CC-FALSE-1; R-5.7 / AC5 docs) [structural]** — the product docs do NOT state or imply that the check is a guarantee or a full audit, that `Not pass` or `Could not complete` blocks installation, or that the user-visible report dialog is still a follow-up slice (#3531).
  - **DRIVE:** Grep the three docs for the retired follow-up sentence (`follow-up slice`), for `guarantee` / `full audit` / `certif` near the check, and for `blocks` / `prevents` near `not_pass` / `could_not_complete`; quote every hit and judge polarity (a sentence that negates the claim is compliance; G-478 dispositions).
  - **EXPECTED:** zero hits of the follow-up-slice sentence for the report dialog in the three docs; every `guarantee` / `audit` mention is a negation (`not a guarantee`, `not a full audit`); no sentence implies a `Not pass` or `Could not complete` blocks installation. Name any benign hit with its `file:line` and why it is benign.
  - **FAIL IF:** the follow-up-slice sentence survives in `docs/ARCHITECTURE.md`, or a sentence states or implies a guarantee, a full audit, or a block.

---

## Coverage map (plan row → this file)

| Plan row | REQ / AC | ST named | Durable case |
|---|---|---|---|
| QA-1 | R-1.1, R-1.2, R-1.3, R-2.1, R-2.4 | ST-4, ST-5, ST-6 | F-1 |
| QA-2 | R-5.6, R-1.1, R-1.2, R-3.2, R-5.3 | ST-5, ST-6 | F-2 |
| QA-3 | R-1.4 | ST-6 | F-3 |
| QA-4 | R-2.2, R-2.4, R-3.4 | ST-5, ST-6 | F-4 |
| QA-5 | R-2.1, R-2.4 | ST-5, ST-6 | F-5 |
| QA-6 | R-4.1, R-4.3 | ST-5, ST-6 | F-6 |
| QA-7 | R-4.1 | ST-5, ST-6 | F-7 |
| QA-8 | R-4.1 | ST-5 | F-8 |
| QA-9 | R-3.1, R-3.4 | ST-5, ST-6 | F-9 |
| QA-10 | R-3.2, R-5.3 | ST-6 | F-10 |
| QA-11 | R-3.3, R-5.9 | ST-5, ST-6 | F-11 |
| QA-12 | R-3.3 | ST-5, ST-6 | F-12 |
| QA-13 | R-5.1, R-5.9 | ST-6 | F-13 |
| QA-14 | R-5.4 | ST-6 | F-14 |
| QA-15 | R-5.2, R-4.2 | ST-6, ST-7 | F-15 |
| QA-16 | R-1.5, R-5.8 | ST-6 | F-16 |
| QA-17 | R-1.5, R-5.8 | ST-6 | F-17 |
| QA-18 | R-5.5 | ST-6 | F-18 |
| QA-19 | R-1.3 | ST-5 | F-19 |
| QA-20 | R-5.7 | — (unchanged modules) | F-20 |
| QA-21 | R-5.7 | ST-7 | F-21 |
| QA-22 | R-1.2, R-2.1, R-3.1, R-4.1, R-5.6 | ST-4, ST-5 | F-22 |
| QA-23 | R-1.2, R-1.3 | ST-5 | F-23 |
| A11Y-FOCUS | R-3.1 / AC4 | ST-5 | F-24 |
| A11Y-REDUCED-MOTION | R-3.1 / AC4 | ST-5 | F-25 |
| A11Y-TARGET-SIZE | R-3.1 / AC4 | ST-5 | F-26 |
| [pin] Plain-Word Advisory Card | R-1.2, R-2.1, R-3.1 | ST-5 | F-27 |
| CC-TRUE-1 | R-5.7 / AC5 docs | ST-7 | F-28 |
| CC-FALSE-1 | R-5.7 / AC5 docs | ST-7 | F-29 |

**Named limitations (pre-authorized, never a FAIL and never a PASS):**
- The native picker is an OS dialog no webview driver can operate; the live legs drive it with
  `pick-package.ps1` and a REFUSED/FAILED_DRIVE is a failed drive (named blocker), not a product FAIL.
- `timed_out` (60 s bound; the seam returns immediately) and `companion_unavailable` (an unresolved
  engine source the round cannot induce: the `NotReady` gate at `stream.rs:781-783` is checked before
  the source is resolved, and a healthy env's source resolves) are not live-inducible: F-8 is
  the seam row + the ST-2 mapping pin.
- The live flip of `prefers-reduced-motion` is undrivable (no media-emulation lever): F-25 carries the
  CSSOM read + the ST-5 `_motionReduce` pin.

## Round 1 execution record — Spec #3531, tested commit `6e4e41f997b2c66081cbdc9cf4a9574d73b526ac`

Isolated env `spec3531` (slot 1, `.opencode/tmp/envs/spec3531`, served commit `6e4e41f9`), seven sequential
boots of the same env (one companion reply per boot; `FREDO_COMPANION_SECURITY_CHECK_TEST_REPLY`). Live
receipts are rendered-webview reads on `main` (`tauri_webview_execute_js`, `dom_snapshot`, `screenshot`,
`interact action="focus"`, `getComputedStyle`, `getBoundingClientRect`) + the committed picker fixture.
The full verdict with per-AC evidence lives on issue #3531 (`## Tests Runs`, round 1).

| Row | Status | Evidence (round 1) |
|---|---|---|
| F-1 / QA-1 | PASS | `pass` seam boot: `security-report-dialog` role=dialog aria-modal=true; `security-report-result` text node `Pass` `data-result="pass"` (1 child, nodeType 3); `security-report-package` `QA3147 Valid 1.0.0`; `security-report-findings-empty` `The check found nothing of concern.`; 0 findings; legend verbatim; `installed_apps_list` `[]` and no `<id>/` dir before the install; no success strip. |
| F-2 / QA-2 | PASS | development path: identical dialog; after `security-report-install` the strip reads `installDevelopmentSuccessSentence('QA3147 Valid')`; list entry `mode:"development"`; `<id>/development.json` present; no second picker (window-a11y MATCHED=0). |
| F-3 / QA-3 | PASS | `pick-package.ps1 -Dismiss` → picker closed; no report, no decline strip, no refusal; controls enabled, no `data-loading`/`aria-busy`. |
| F-4 / QA-4 | PASS | `not_pass` ×3: text node `Not pass` `data-result="not_pass"`; 3 findings `data-index` 0,1,2; `finding`/`whyItMatters` verbatim; both actions present, enabled, visible. |
| F-5 / QA-5 | PASS | `pass` + 1 finding: `Pass`; 1 finding with both texts; `security-report-findings-empty` absent. |
| F-6 / QA-6 | UNVERIFIED | Named blocker: the isolated env is NOT model-free (`get_llama_server_status` `running:true, healthy:true` at fresh boot; models from machine-global `{home}/fredo-models`); the no-seam flow ran a real companion turn and reported `Pass` + 1 finding (E-9). Carried on the committed seam rows (ST-5 per-reason rows + ST-2 mapping pin). |
| F-7 / QA-7 | PASS | seam `{not json` → `could_not_complete` `data-reason="unusable_output"`; block reads the not-checked line + `The check returned an answer that could not be used.`; no findings; no `Pass`; legend; both actions enabled. |
| F-8 / QA-8 | PASS (seam) | `SecurityCheckReportDialog.test.tsx` per-reason rows (all four reasons) green; `security_check.rs` `reason_for_one_shot_error` pin green (`cargo test --lib --locked`). |
| F-9 / QA-9 | PASS | legend verbatim + both actions enabled in the `pass`, `not_pass` and `could_not_complete` boots. |
| F-10 / QA-10 | PASS | install from the `not_pass` dialog: success strip `installSuccessSentence('QA3147 Valid')`; `<id>/` created; list carries `qa3147-valid`; no second picker (MATCHED=0). |
| F-11 / QA-11 | PASS | decline: `installed-apps-security-declined` role=alert, exact sentence, direct pane child; `installed-apps-install-declined` absent; controls live. |
| F-12 / QA-12 | PASS | Escape via `keyboard-drive.ps1` (`CDP_PORT=9334`, 2/2 events) and a backdrop `pointerdown` both close the dialog and render the strip; no install. |
| F-13 / QA-13 | PASS | warning decline: `installed-apps-install-declined` role=alert exact sentence; `installed-apps-security-declined` absent; no picker (MATCHED=0), no report, no install. |
| F-14 / QA-14 | PASS | out-of-band `installed_app_install` then report install → `installed-apps-refusal` `data-refusal-code="already_installed"`; no success; dialog closed; controls live. |
| F-15 / QA-15 | PASS (seam) + live corroboration | `InstalledAppsSettings.test.tsx` `no_manifest` + `io_error` rejection rows green; E-1 live: picking `qa3147-no-manifest-1.0.0.zip` → `installed-apps-refusal` `data-refusal-code="no_manifest"`, no report dialog, list unchanged. |
| F-16 / QA-16 | PASS | double-click acknowledge → exactly ONE picker (MATCHED=1); controls live after cancelled, decline, success and refusal outcomes. |
| F-17 / QA-17 | PASS (seam) | `InstalledAppsSettings.test.tsx` pending-check row (both controls disabled, one check) green. |
| F-18 / QA-18 | PASS | warning first (no picker, no report) → acknowledge (picker opens, warning gone, no report) → pick (report dialog, warning not repeated) → install (success strip). |
| F-19 / QA-19 | PASS | leak probe: finding renders `Writes [redacted] to a log`; no `sk-live-QA3531SECRET`, no raw reply, no prompt/rawReply key in the dialog DOM. |
| F-20 / QA-20 | PASS (structural) | Rust `InstalledAppRefusalCode::ALL` `[Self; 22]` and TS `INSTALLED_APP_REFUSAL_CODES` (22 strings) identical; advisory words absent from both; `InstalledAppSecurityResult` not in `mod.rs`; `all_codes_are_exactly_the_frozen_set` + `the_frozen_refusal_vocabulary_gains_no_code` green. |
| F-21 / QA-21 | PASS (structural) | full UI unit suite: Test Files 366 passed (366), Tests 5705 passed (5705); `ThirdPartyWarningDialog.tsx` six copy constants + five test ids unchanged; `INSTALL_ACKNOWLEDGEMENT_TOKEN = 'third-party-insecure-v1'`. |
| F-22 / QA-22 | PASS (seam) | `client.test.ts` (33 tests) + `SecurityCheckReportDialog.test.tsx` (32 tests) green; wrapper args + wire outcomes + literals pinned. |
| F-23 / QA-23 | PASS (seam) | component source pin (no client import, no invoke, no command) + `busy` rows green. |
| F-24 / A11Y-FOCUS | PASS | explicit focus in `light-default` and `dark` presets: both controls show `outline: 2px solid` offset 2px in the resolved `--accent-strong` colour (light `color-mix(#00d1d1 55%, #0c1117 45%)` → computed `color(srgb 0.0211765 0.480784 0.491373)`; dark `color-mix(#00d1d1 55%, #e5e7eb 45%)` → `color(srgb 0.404118 0.858431 0.86549)`), never `#a1a1aa`. |
| F-25 / A11Y-REDUCED-MOTION | PASS | loaded CSSOM carries `@media (prefers-reduced-motion: reduce) { .css-1apqt2a { transition: none; animation: auto ease 0s 1 normal none running none; } }` for the dialog content class; ST-5 `_motionReduce` pin green. |
| F-26 / A11Y-TARGET-SIZE | PASS | `security-report-install` 71.97 × 44 px; `security-report-decline` 109.88 × 44 px; aria-hidden glyph svg 16 × 16 (must-not-fail control). |
| F-27 / [pin] | PASS | light/dark: content padding 16px, radius 6px, 1px border, bg `#f7f8fa`/`#151a21` (bg.surface); buttons px 16/16, radius 6px, 44px min; title/result 16px 600 fg.default (`#0c1117`/`#e5e7eb`); finding what 14px 600 / why 14px fg.muted, line-height 19.25px (`short`); legend 12px fg.muted. Disclosed: `Dialog.Content` also carries the Chakra Dialog recipe default box-shadow (`0 8px 16px rgba(24,24,27,0.1), 0 0 1px rgba(24,24,27,0.3)`), not a named trait in the design record. |
| F-28 / CC-TRUE-1 | PASS | docs quotes in the verdict: SECURITY.md:243, ARCHITECTURE.md:1637, authoring-applications.md:130-140 state the three facts affirmatively. |
| F-29 / CC-FALSE-1 | PASS | zero `follow-up slice` hits in the three docs; every `guarantee`/`full audit` mention is a negation; no sentence implies `Not pass`/`Could not complete` blocks an install. |

**Suite fixture fix (round 1, persisted by `tests-commit`):** `fixtures/pick-package.ps1` — the UIA Edit
probe picked the first Edit (a list-row `Name` edit) instead of the File name edit, so the click selected a
list row and the typed path was appended to that row's name (`File not found`); the script now selects the
bottom-most Edit and clears the File name box (Ctrl+A, Backspace) before typing. Self-test green.
`smoke.md` S-4 named the non-existent `qa3147-1.0.0.zip`; corrected to `qa3147-valid-1.0.0.zip` (stale durable
row, G-419).

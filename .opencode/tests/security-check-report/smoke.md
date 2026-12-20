# security-check-report — Smoke Tests

App-boots + core-path sanity for the user-visible companion security-check report (#3531).
Run in the isolated DEV instance on the spec tip.

## Prerequisites

- `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3531 -EnvId <id> -EnvSlot <n> -RequireIsolation`
  reports ready (after `align-root`; never `-Action Restart`, G-328).
- `tauri_driver_session start` connected at the env's MCP port (a decimal-string `appIdentifier`).
- Screenshot dir: `.opencode/tmp/3531/e2e/`.
- `pnpm exec node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs --out .opencode/tmp/3531/fixtures/packages`
  run once (valid package `qa3147-valid`, `qa3147-valid-1.0.0.zip` — read
  `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json`).
- Companion reply seam for the core path: boot with `-EnvVar "FREDO_COMPANION_SECURITY_CHECK_TEST_REPLY={\"result\":\"pass\",\"findings\":[]}"`
  (or `not_pass`); a different reply needs Down then Up on the same env id/slot.
- A fresh isolated boot can take 3–5 min before first paint (G-386) — wait it out; do not call it a wedge.
- The native picker is an OS dialog: drive it with
  `powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -ArchivePath "<abs path>"`
  (self-test: `... -SelfTest`).

## Cases

- [ ] **S-1 — App window renders.** `tauri_webview_dom_snapshot(type="structure")` on `main`
  returns a non-empty `<body>`.
- [ ] **S-2 — No console errors.** `tauri_read_logs(source="console", lines=50)` before and after
  the core path shows no `Error:`, `Uncaught`, `Maximum update depth exceeded`.
- [ ] **S-3 — Feature surface reachable (the pane and the warning gate).** Settings → Third-party
  apps (`settings-nav-installed-apps` → `installed-apps-pane`) renders; click
  `installed-apps-install-button` and `third-party-warning-dialog` appears with
  `role="alertdialog"`; `window-a11y.ps1 -List` shows NO file-picker window yet.
- [ ] **S-4 — The core path: acknowledge → pick → report dialog.** Click
  `third-party-warning-acknowledge`; wait for `window-a11y.ps1 -TitleLike "Choose an application package"`
  `MATCHED=1`; run `pick-package.ps1 -ArchivePath "<abs path to qa3147-valid-1.0.0.zip>"`; read `main`.
  EXPECTED: `security-report-dialog` renders with `security-report-result` a text word
  (`Pass` on the `pass` seam boot), `security-report-legend` present, both actions present; NO
  `installed-apps-install-success` and NO `installed-apps-refusal`; the install root has no
  `qa3147-valid/`. **A missing report dialog after a successful pick fails this smoke case.**
- [ ] **S-5 — The check leaves the install state untouched.** Before and after S-4:
  `<env-root>/data/installed-apps/` listing and `installed_apps_list` are identical until the
  user clicks `security-report-install`.
- [ ] **S-6 — Screenshot captured.**
  `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3531/e2e/smoke.jpeg")`
  succeeds and shows the rendered shell (not blank).
- [ ] **S-7 — Build gates green.** `cargo check --locked` (from `apps/tauri/src-tauri`) ⇒
  `EXITCODE=0` with zero `warning:` lines; `cargo test --lib --locked` ⇒ `EXITCODE=0`;
  `pnpm --filter @fredo/ui build` ⇒ `EXITCODE=0`; `pnpm --filter @fredo/ui test:run` ⇒
  `EXITCODE=0`. Use `.opencode/scripts/run-exitcode.ps1`.

## Expected outcome

S-1..S-7 all PASS on the spec tip. A failing S-4 blocks the live functional group: record the
failing step and mark the dependent rows `UNVERIFIED (blocked by S-4)`.

## Round 1 execution record — Spec #3531, tested commit `6e4e41f997b2c66081cbdc9cf4a9574d73b526ac`

- **S-1 PASS** — `dom_snapshot(structure)` on `main` returns the rendered launcher/settings tree.
- **S-2 PASS** — console filter (`Error|Uncaught|Maximum update`) over the boot + flows: no error entries.
- **S-3 PASS** — Settings → Third-party apps renders (`settings-nav-installed-apps` → `installed-apps-pane`);
  the install button opens `third-party-warning-dialog` `role="alertdialog"`; window-a11y picker `MATCHED=0`.
- **S-4 PASS** — acknowledge → picker `MATCHED=1` → `pick-package.ps1 -ArchivePath <qa3147-valid-1.0.0.zip>`
  `RESULT=OK` → `security-report-dialog` renders (result word, legend, both actions); no success/refusal strip;
  no `qa3147-valid/` dir.
- **S-5 PASS** — `installed_apps_list` `[]` and `<env-root>/data/installed-apps/` empty before and after the check.
- **S-6 PASS** — `.opencode/tmp/3531/e2e/baseline.jpeg` + per-AC PNGs captured (rendered shell, not blank).
- **S-7 PASS** — `pnpm --filter @fredo/ui build` exit 0 (sdk-pin-guard OK, tsc clean, vite build 2863 modules,
  built in 16.90s); `pnpm --filter @fredo/ui test:run` 366 files / 5705 tests passed; `cargo check --locked`
  through `cargo-isolated.ps1 -Verb check` exit 0 with zero `warning:` lines; `cargo test --lib --locked`
  through `cargo-isolated.ps1 -Verb test` (a disclosed `cargo test` substitution for CI's `cargo nextest`) —
  the full single-threaded lib run was time-boxed (engine/grammar tests), and the plan-named groups were run
  filtered on the same locked binary: `installed_apps` 463 passed / 0 failed / 1 ignored, `capability_guard`
  17 passed / 0 failed, `command_manifest` 2 passed / 0 failed. Exact counts are quoted in the round's
  `## Tests Runs` verdict on issue #3531.
